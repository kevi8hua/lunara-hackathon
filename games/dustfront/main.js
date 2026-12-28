// Start-up, the frame loop and the glue between battle, modes, interface and profile.
import * as THREE from 'three';
import { Engine, guessTier } from '../shared/core/engine.js';
import { Sky } from '../shared/core/sky.js';
import { Particles, Swarms } from '../shared/core/particles.js';
import { FX } from '../shared/core/fx.js';
import { Audio } from '../shared/core/audio.js';
import { Input } from '../shared/core/input.js';
import { Battle } from './battle.js';
import * as Modes from './modes.js';
import { HUD, $ } from './hud.js';
import { Menu } from './menu.js';
import { Bay } from './bay.js';
import { Decals } from './decal.js';
import { paletteOf } from './mechs.js';
import { Profile, MEDALS, KEY } from './profile.js';
import { synergies } from './upgrades.js';
import { autopilot } from './pilot.js';
import { bootFailed, noPicture } from '../shared/core/util.js';

const stage = $('stage'), say = (t, k) => { $('boot-t').textContent = t; window.booting = true; $('boot-b').firstElementChild.style.width = 50 + k * 50 + '%'; }, beat = () => new Promise(r => setTimeout(r, 0));

class Game {
  constructor() { this.profile = new Profile(Modes.savedRun); this.bot = 0; this.paused = false; this.mode = null; this.last = 0; this.next = null; this.inBattle = false; }
  async boot(hot = {}) {
    const s = this.profile.set, q = new URLSearchParams(location.search), tier = q.get('q') || (s.q === 'auto' ? guessTier() : s.q); say('搭建引擎', .1); await beat(); const E = this.engine = new Engine($('gl'), { tier, fov: 38 }); E.onLost = on => { noPicture(on, this.inBattle ? '战斗已经暂停。' : ''); if (on) this.askPause(); }; this.input = new Input(stage); if (!this.profile.seen.dev) { this.profile.seen.dev = true; if (!this.input.touch) this.profile.modules = ['blink', 'repair']; if (matchMedia('(prefers-reduced-motion: reduce)').matches) { s.calm = true; s.shake = false; } this.profile.save(); }
    say('点燃粒子', .3); await beat(); const sky = new Sky(E), ps = new Particles(E), sw = new Swarms(E); await beat(); const fx = new FX(E, ps, sw); this.audio = new Audio(); this.bset = { shake: true, calm: false, zoom: 1 }; say('铺开战场', .5); await beat(); this.B = new Battle({ engine: E, sky, ps, sw, fx, audio: this.audio, settings: this.bset }); this.ui = new HUD(this); this.menu = new Menu(this); this.bay = new Bay(this); this.applySettings(); this.profile.keep.onFail = () => this.ui.toast('进度存不进这个浏览器了'); addEventListener('storage', e => { if (e.key !== KEY || this.inBattle || !this.profile.pull()) return; this.applySettings(); if (this.bay.on) this.bay.show(); if (this.menu.page) this.menu.render(); });
    this.input.onResize = (w, h) => { E.resize(w, h); this.ui.fit(); this.menu.page && this.menu.frameBay(); }; this.input.fit(); say('预热着色器', .7); await beat(); this.menu.open(typeof this.menu['_' + hot.page] === 'function' ? hot.page : 'title'); this.step(1 / 60); await E.warm(); say('就绪', 1);
    const wake = () => { this.audio.unlock(); this.mood && this.mood(); }; for (const n of ['pointerdown', 'keydown']) addEventListener(n, wake, { capture: true }); addEventListener('pointerdown', e => { const t = e.pointerType === 'touch'; if (t !== this.wasTouch) { this.wasTouch = t; this.input.touch = t; this.ui.fit(); } }, true); addEventListener('keydown', () => { if (this.wasTouch) { this.wasTouch = false; this.ui.fit(); } });
    this.input.grab = () => this.inBattle && !this.paused && !$('modal').innerHTML; this.input.onKey = (c, dn) => { if (!dn || !this.inBattle) return; if (c === 'Escape' || c === 'KeyP') { if (!this.paused) this.askPause(); else if (!this.menu.page && !this.input.early) $('modal').querySelector('.esc')?.click(); } else if (c === 'KeyV' && !this.paused) this.ui.view(); }; this.input.onAway = () => this.askPause(); /* Escape in the chase view only gives the mouse back, the page never hears of the key: that means a pause, too */ document.addEventListener('pointerlockchange', () => { const on = !!document.pointerLockElement; if (!on && this.locked && this.ui.wantsLock) this.askPause(); this.locked = on; }); document.addEventListener('visibilitychange', () => { if (document.hidden && this.inBattle && !this.paused) this.askPause(); }); $('gl').addEventListener('click', () => this.ui.lockPointer()); if (this.input.rot) { const t = $('turn'); t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 4200); }
    $('boot').classList.add('done'); setTimeout(() => $('boot').remove(), 600); this.last = performance.now(); requestAnimationFrame(t => this.loop(t)); window.claude?.hot?.snapshot?.(() => ({ page: this.menu.page || 'title' }));
  }
  applySettings() { const s = this.profile.set, a = this.audio, b = this.bset; a.volume('master', s.master); a.volume('sfx', s.sfx); a.volume('music', s.music); b.calm = s.calm || !s.shake; b.zoom = s.zoom; this.engine.fx.calm = s.calm; this.input.haptic = s.haptic; this.ui.fit(); }

  /* ----- frame ----- */
  loop(t) { requestAnimationFrame(q => this.loop(q)); if (this.manual) { this.last = t; return; } const ms = Math.min(250, t - this.last); this.last = t; if (document.hidden || this.engine.lost) return; this.engine.pace(ms); this.step(Math.min(.05, ms / 1000)); this.engine.render(); }
  /** One frame of game time without drawing; tests call this directly. */
  step(dt) {
    const B = this.B, m = this.mode, d = this.paused ? 0 : dt; if (m && !m.over) { if (d > 0 && this.inBattle && B.player) this.ui.read(B.player, d); m.update(d); } if (d > 0) B.step(d); else B.engine.tick(dt, 0); if (this.inBattle) this.ui.frame(d); else if (this.ui.dirty) this.ui.frame(0); this.input.flush();
  }

  /* ----- sessions ----- */
  start(name, o = {}, home = 'war') { this.stopMode(); this.menu.close(); this.home = home; this.lastRun = [name, o, home]; this.inBattle = true; this.paused = false; this.next = null; if (this.input.touch) this.wide(); if (!o.resume) o = { ...o, load: o.same || null }; const m = this.mode = new Modes[name](this, o); m.tally = { ...m.totals, time: m.time }; /* a resumed run was already counted up to its checkpoint */ if (o.relics && !o.resume) m.relics = o.relics.slice(); m.start(); if (name !== 'Range' && name !== 'Arena') this.ui.teach(); }
  stopMode() { if (this.mode) { this.count(this.mode); this.mode.stop(); this.mode = null; } this.inBattle = false; this.paused = false; this.ui.hud(false); this.ui.coach = null; $('coach').classList.remove('on'); this.ui.clear(); $('modal').innerHTML = ''; this.engine.fx.danger = 0; this.audio.music(null); }
  /** The mode finished: show the way back, or run it again. */
  exit() { const [n, o, h] = this.lastRun || [], again = this.next === 'again' && { ...o, resume: null, ...(this.mode && this.mode.fresh ? this.mode.fresh() : null) }; this.stopMode(); this.B.reset(); this.profile.save(); if (again) this.start(n, again, h); else this.menu.open(h || 'war', 'title'); }
  demo() { if (this.mode && this.mode.name === 'demo' && !this.mode.over) return; this.inBattle = false; this.mode = new Modes.Demo(this, {}); this.mode.start(); this.audio.music('menu', 1); this.mood = () => { if (!this.inBattle) this.audio.music('menu', 1); this.mood = null; }; }
  pause(on) { this.paused = on; if (on) this.ui.resetInput(); else { this.last = performance.now(); this.input.flush(); /* the key that answered the page is not a key of the fight */ } }
  askPause(again) { if (!this.inBattle || (this.paused && !again) || !this.mode) return; this.pause(true); this.ui.pause(this.mode, k => { if (k === 'quit') { const h = this.home; this.stopMode(); this.B.reset(); this.profile.save(); this.menu.open(h, 'title'); } else if (k === 'set') this.menu.open('set', 'battle'); else { this.pause(false); this.ui.lockPointer(); } }); }
  /** Full screen and landscape where the browser allows it; the stage turns itself where it does not. */
  wide() { try { const e = document.documentElement; if (!document.fullscreenElement && e.requestFullscreen) e.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); } catch { /* the page stays as it is */ } }

  /* ----- what modes ask of us ----- */
  saveProfile() { this.count(this.mode); this.profile.save(); }
  loadout() { const p = this.profile; return { mech: p.mech, paint: { ...p.livery() }, modules: p.modules.slice() }; }
  dress(P) { const l = P.paint; if (P.decals) { P.decals.free(); P.decals = null; } if (!l || typeof l !== 'object') return; P.rig.u.wear.value = .25 + l.wear * 1.1; const a = paletteOf(P.mech, l)[0], dark = ((a >> 16) * .3 + (a >> 8 & 255) * .59 + (a & 255) * .11) > 138; P.decals = new Decals(this.engine.scene, P.rig, { badge: l.badge, num: l.num, wear: l.wear, dark, color: dark ? 0x272a2c : 0xf2ead8 }); }
  onPlayer(P) { if (this.inBattle) this.ui.setMech(P); if (this.bot && this.inBattle) autopilot(P, { lv: this.bot }); }
  /** Add this session's running totals to the lifetime numbers, never twice. */
  count(m) { if (!m || !m.tally || m.name === 'range' || m.name === 'demo') return; const n = this.profile.n, s = this.B.stats || {}; for (const k of ['kills', 'parry', 'perfect', 'rocks']) { const v = (m.totals[k] || 0) + (s[k] || 0), d = v - (m.tally[k] || 0); if (d > 0) { n[k] = (n[k] || 0) + d; m.tally[k] = v; } } const t = (m.time || 0) - (m.tally.time || 0); if (t > 0) { n.time = (n.time || 0) + t; m.tally.time = m.time; } }
  event(kind, d = {}) { const p = this.profile, m = d.mode || this.mode; if (!this.inBattle) return; this.count(m); d.taken ??= this.B.stats.taken || 0; const id = m?.o?.load?.mech || p.mech; if (kind === 'sector' || kind === 'sortie' || kind === 'rush' || (kind === 'arena' && d.win)) p.n.wins[id] = (p.n.wins[id] || 0) + 1; if (kind === 'arena' && d.win) p.n.duel[d.foe] = 1; if (kind === 'relic' && !p.relics.includes(d.id)) p.relics.push(d.id); if (kind === 'synergy') d.count = synergies(m.have).length; for (const q of MEDALS) if (!p.medals[q.id] && q.got(p, kind, d)) { p.medals[q.id] = Date.now(); setTimeout(() => { this.ui.toast('勋章 · ' + q.n); this.audio.play('awaken', { v: .4, r: 1.3 }); }, 300); } p.save(); }
}

const start = async d => { try { const game = new Game(); window.DF = { game, THREE, Modes }; await game.boot(d || {}); } catch (e) { bootFailed(e, KEY); } }; if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
