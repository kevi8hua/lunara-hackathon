// Start-up, the frame loop, and the glue between the siege, the seat, the interface and the record book.
import * as THREE from 'three';
import { Engine, guessTier } from '../shared/core/engine.js';
import { Sky } from '../shared/core/sky.js';
import { Particles, Swarms } from '../shared/core/particles.js';
import { FX } from '../shared/core/fx.js';
import { Audio } from '../shared/core/audio.js';
import { Input } from '../shared/core/input.js';
import './sounds.js';
import { War, DIFFS } from './war.js';
import { Gunner } from './gunner.js';
import { Crew } from './crew.js';
import { HUD, $ } from './hud.js';
import { Pages } from './menu.js';
import * as Modes from './modes.js';
import { Profile, MEDALS, KEY } from './profile.js';
import { ORDER } from './posts.js';
import { clamp, damp, lerp, smooth, bootFailed, noPicture } from '../shared/core/util.js';

const V = THREE.Vector3, A = new V(), B = new V(), say = (t, k) => { $('boot-t').textContent = t; window.booting = true; $('boot-b').firstElementChild.style.width = 50 + k * 50 + '%'; }, beat = () => new Promise(r => setTimeout(r, 0));

class Game {
  constructor() { this.profile = new Profile(Modes.savedRun); this.mode = null; this.paused = false; this.bot = 0; this.coach = true; this.fresh = []; this.ended = false; this.scene = null; this.ang = .5; this.tilt = .06; this.vt = new V(0, 34, 0); this.vd = 120; this.waveN = 0; this.inBattle = false; }
  async boot(hot = {}) {
    const s = this.profile.set, q = new URLSearchParams(location.search), tier = q.get('q') || (s.q === 'auto' ? guessTier() : s.q); say('校准光学镜', .08); await beat(); const E = this.engine = new Engine($('gl'), { tier, fov: 40, near: .25, far: 3200, soft: 60 }); E.setShadowSpan(62, 320); E.onLost = on => { noPicture(on, this.inBattle ? '战斗已经暂停。' : ''); if (on) this.askPause(); }; this.input = new Input($('stage')); if (!this.profile.seen.dev) { this.profile.seen.dev = 1; if (matchMedia('(prefers-reduced-motion: reduce)').matches) { s.calm = true; s.shake = false; s.slow = false; } this.profile.save(); }
    say('搬运弹药', .25); await beat(); const sky = new Sky(E), ps = new Particles(E), sw = new Swarms(E); await beat(); const fx = new FX(E, ps, sw); this.audio = new Audio(); say('架设七门火炮', .45); await beat(); this.wset = { shake: true, slow: true }; const W = this.W = new War({ engine: E, sky, ps, sw, fx, audio: this.audio, set: this.wset }); W.on = (t, d) => this.event(t, d); this.gun = new Gunner(W, this.wset); this.ui = new HUD(this); this.pages = new Pages(this); this.applySettings(); this.profile.keep.onFail = () => this.pages.say('进度存不进这个浏览器了，关掉网页就会丢'); addEventListener('storage', e => { if (e.key !== KEY || this.inBattle || !this.profile.pull()) return; this.applySettings(); this.pages.redraw(); });
    this.input.onResize = (w, h) => { E.resize(w, h); this.ui.fit(); this.pages.refit(); }; this.input.fit(); say('等第一台巨像走近', .7); await beat(); this.pages.open(hot.page && this.pages[hot.page] ? hot.page : 'title'); this.step(1 / 60); await beat(); await E.warm(); say('就绪', 1);
    const wake = () => { this.audio.unlock(); if (!this.inBattle && this.audio.theme !== 'vigil') this.audio.music('vigil', 1); }; for (const n of ['pointerdown', 'keydown']) addEventListener(n, wake, { capture: true }); addEventListener('pointerdown', e => { const t = e.pointerType === 'touch'; if (t !== this.wasTouch) { this.wasTouch = t; this.input.touch = t; this.ui.fit(); } this.tap = true; }, true); addEventListener('keydown', () => { this.tap = true; if (this.wasTouch) { this.wasTouch = false; this.ui.fit(); } });
    { const kb = on => () => document.documentElement.classList.toggle('kb', on); addEventListener('keydown', kb(true), true); addEventListener('pointerdown', kb(false), true); } // focus rings only for people who steer by keyboard
    this.input.grab = () => this.inBattle && !this.paused && !$('modal').innerHTML; this.input.onKey = (c, dn) => { if (!dn) return; if (c === 'Escape' || c === 'KeyP') { if (this.inBattle && !this.paused) this.askPause(); else if (this.pages.page) { if (this.pages.page !== 'title') this.pages.act('back'); } else if (!this.input.early) $('modal').querySelector('.esc')?.click(); } }; this.input.onAway = () => this.askPause(); document.addEventListener('visibilitychange', () => { if (document.hidden && this.inBattle && !this.paused) this.askPause(); }); document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.locked && this.inBattle && !this.paused && !this.gun.cine && !this.input.touch) this.askPause(); this.locked = !!document.pointerLockElement; }); $('gl').addEventListener('click', () => this.lock()); this._orbit();
    if (this.input.rot) { const t = $('turn'); t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 4200); } $('boot').classList.add('done'); setTimeout(() => $('boot').remove(), 600); this.last = performance.now(); requestAnimationFrame(t => this.loop(t)); window.claude?.hot?.snapshot?.(() => ({ page: this.pages.page || 'title' }));
  }
  applySettings() { const s = this.profile.set, a = this.audio; a.volume('master', s.master); a.volume('sfx', s.sfx); a.volume('music', s.music); this.wset.shake = s.shake; this.wset.slow = s.slow; this.engine.fx.calm = s.calm; this.input.haptic = s.haptic; this.ui.fit(); }

  /* ----- frame ----- */
  loop(t) { requestAnimationFrame(q => this.loop(q)); if (this.manual) { this.last = t; return; } const ms = Math.min(250, t - this.last); this.last = t; if (document.hidden || this.engine.lost) return; this.engine.pace(ms); this.step(Math.min(.05, ms / 1000)); this.engine.render(); }
  /** One frame of game time without drawing; tests call this directly. */
  step(dt) {
    const { W, gun, ui } = this, d = this.paused ? 0 : dt; if (this.mode && d > 0) this.mode.update(d);
    if (d > 0) {
      if (this.inBattle && W.me) { const p = W.me, r = ui.read(d); if (this.bot && p.alive && !gun.cine) this._pilot(d, p); else { W.ctl = gun.ctl; if (r.fire) { ui.shots += d; if (ui.shots > 1.2) ui.done('aim'); } if (gun.cine) this._freeze(r); gun.update(d, r); } } else if (gun.cine) gun.update(d, ui.r); else this._scene(d); W.step(d); if (W.titan) this.engine.focusSun(W.titan.pos); this._mood(d);
    } else this.engine.tick(dt, 0); if (this.inBattle) ui.frame(d); this.input.flush(); this.tap = false;
  }
  _freeze(r) { r.dx = r.dy = 0; r.fire = r.heavy = r.shut = r.zoom = r.zoomHeld = false; }
  _pilot(d, p) { const W = this.W, G = this.gun; if (!this.pc || this.pc.p !== p) this.pc = new Crew(W, p, this.bot); const c = this.pc.drive(d), q = c.target, e = this.engine.camera.position; this._freeze(this.ui.r); G.update(d, this.ui.r); G.yaw = Math.atan2(-(q.x - e.x), -(q.z - e.z)); G.pitch = Math.atan2(q.y - e.y, Math.hypot(q.x - e.x, q.z - e.z)); W.ctl = c; if (Math.random() < d * .22) { const id = ['repair', 'focus', 'barrage', 'smoke', 'flare'][Math.random() * 5 | 0]; if (W.can(id) && (id !== 'repair' || p.hp < p.max * .6)) W.order(id, c.look); } }
  _mood(d) { if (!this.inBattle || !this.mode || !this.mode.live) return; const W = this.W, T = W.titan; this.mt = (this.mt || 0) - d; if (this.mt > 0 || !T) return; this.mt = 1; const few = W.living().length <= 2 || T.siege; this.audio.music(few ? 'laststand' : 'siege', clamp((T.sh.want > 0 ? 1 : 2) + (T.rage ? 1 : 0), 1, 3)); }

  /* ----- the valley behind the menus ----- */
  _demo(o = {}) { const W = this.W, a = o.act || { hour: 'dawn', titan: 'cathedral' }; W.start({ hour: a.hour, titan: a.titan, diff: { ...DIFFS.regular, hp: 1e5, shield: 1e4, speed: .5 }, passive: true, vanguard: false, z: o.z ?? 6, x: 0 }); W.me = null; for (const p of W.posts) p.silence(); W.runs = false; this.scene = 'march'; this.sceneT = 0; this.engine.fx.danger = 0; }
  onPage(page) { const W = this.W; if (this.inBattle) return; if (page === 'codex') { W.quiet = true; this.view(...this.pages.pickd.codex); return; } if (this.scene !== 'march') { if (!W.titan || this.scene === null || W.titan.dead) { const r = this.profile.run; this._demo({ act: r ? Modes.ACTS[r.act] : null }); } this.scene = 'march'; W.quiet = false; } }
  _scene(d) {
    const W = this.W, c = this.engine.camera, T = W.titan; if (!T) return; this.sceneT += d; const F = W.field; if (this.scene === 'march') {
      const t = this.sceneT, I = this.input, wide = I.W / I.H, title = this.pages.page === 'title'; if (T.pos.z > 150) { this._demo({ act: null, z: -40 }); return; } A.set(46 + Math.sin(t * .05) * 9, 0, T.pos.z + 176 + Math.sin(t * .037) * 6); A.y = F.height(A.x, A.z) + 6.5 + Math.sin(t * .07) * 1.2; const off = title ? lerp(0, -20, smooth((wide - 1) / .8)) : -34; B.set(T.pos.x + off, T.D.height * (I.H < 520 ? .30 : .42), T.pos.z); c.position.copy(A); c.fov = I.H < 520 ? 33 : 34; c.lookAt(B); c.rotation.z += Math.sin(t * .3) * .002;
    } else {
      this.ang += (this.drag ? 0 : d * .10); const D = T.D, gun = this.scene === 'gun', em = gun ? W.post(this.vid).em : null, want = gun ? B.copy(em.P).add(A.set(0, .5, 0)) : this.vpart ? T.center(this.vpart, B) : B.set(T.pos.x, T.pos.y + D.height * .47, T.pos.z), dist = gun ? this.vr : this.vpart ? D.height * .85 : D.height * 1.75; if (this.snap) { this.vt.copy(want); this.vd = dist; this.snap = false; } this.vt.lerp(want, 1 - Math.exp(-d * 3.4)); this.vd = damp(this.vd, dist, 3.4, d); const off = Math.min(.24, .13 * this.input.W / this.input.H) * this.vd; const s = Math.sin(this.ang), k = Math.cos(this.ang), ct = Math.cos(this.tilt); c.position.set(this.vt.x + s * ct * this.vd, this.vt.y + Math.sin(this.tilt) * this.vd, this.vt.z + k * ct * this.vd); c.position.y = Math.max(c.position.y, F.height(c.position.x, c.position.z) + 1.6); c.fov = 34; A.set(this.vt.x + k * off, this.vt.y, this.vt.z - s * off); c.lookAt(A);
      for (const p of T.parts) p.w.u.tintK.value = damp(p.w.u.tintK.value, p === this.vpart ? .85 + .35 * Math.sin(this.sceneT * 5) : 0, 6, d);
    } c.updateProjectionMatrix(); c.updateMatrixWorld(); W.ear.copy(c.position);
  }
  view(kind, id) { const W = this.W; if (kind === 'titan') { if (!W.titan || W.titan.id !== id || W.titan.dead || this.scene === null) W.swapTitan(id, { passive: true, hp: 1e5, shield: 1e4 }); const T = W.titan; T.w.walk = false; if (T.sh.want > 0) { T.sh.want = 0; T.shHp = 0; T.shT = 1e9; } this.ang = .45; this.tilt = .02; } else { this.vid = id; const r = { hammer: 21, spike: 19, hive: 24, stitch: 13, granny: 26, beacon: 24, trench: 11 }[id]; this.vr = r; this.ang = Math.PI + .7; this.tilt = .24; } this.vpart = null; this.scene = kind; this.snap = true; }
  viewPart(id) { const p = this.W.titan.by[id]; this.vpart = this.vpart === p ? null : p; if (this.vpart) this.vpart.w.u.tint.value.setRGB(1.5, .62, .2); }
  _orbit() { const m = $('menu'); let id = null, x = 0, y = 0; m.addEventListener('pointerdown', e => { if (this.pages.page !== 'codex' || e.target.closest('button,.glass')) return; id = e.pointerId; [x, y] = this.input.map(e.clientX, e.clientY); this.drag = true; try { m.setPointerCapture(id); } catch { /* pointer already gone */ } }); m.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const [a, b] = this.input.map(e.clientX, e.clientY); this.ang -= (a - x) * .008; this.tilt = clamp(this.tilt + (b - y) * .005, -.10, .9); x = a; y = b; }); const end = e => { if (e.pointerId === id) { id = null; this.drag = false; } }; for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) m.addEventListener(n, end); }

  /* ----- sessions ----- */
  start(name, o = {}) { this.lastRun = [name, o]; this.pages.close(); this.inBattle = true; this.paused = false; this.coach = name !== 'Range'; this.ended = false; this.fresh = []; if (this.input.touch) this.wide(); const m = this.mode = new Modes[name](this, o); m.start(); }
  /** The menu scene steps aside for a battle. */
  settle() { this.scene = null; this.gun.cine = null; this.ended = false; this.pc = null; this.ui.reset(); $('lab').className = 'off'; $('stage').classList.remove('inlab'); }
  leave(m) { if (this.mode !== m) return; const again = m.next === 'again'; this.quit(); if (again) this.start(...this.lastRun); }
  quit() { this.mode = null; this.inBattle = false; this.paused = false; this.scene = null; this.gun.cine = null; if (document.pointerLockElement) document.exitPointerLock(); this.ui.closeSheet(); this.ui.cine(false); this.ui.show(false); this.ui.clear(); this.ui.veil(false); $('lab').className = 'off'; $('stage').classList.remove('inlab'); this.audio.stopLoops(); this.audio.music('vigil', 1); this.profile.save(); this.pages.open('title'); }
  askPause(again) { if (!this.inBattle || !this.mode || (this.paused && !again) || $('modal').innerHTML) return; if (!this.mode.live && !again) return; this.paused = true; this.ui.reset(); if (document.pointerLockElement) document.exitPointerLock(); this.pages.pause(this.mode, k => { this.ui.closeSheet(); if (k === 'quit') { this.mode.giveUp && this.mode.giveUp(); this.quit(); } else if (k === 'set') this.pages.open('set', 'battle'); else { this.paused = false; this.last = performance.now(); this.input.flush(); /* the key that answered the page is not a key of the fight */ this.lock(); } }); }
  skipped() { return this.tap && !this.paused; }
  lock() { if (this.input.touch || !this.inBattle || this.paused || document.pointerLockElement || $('modal').innerHTML) return; try { const p = $('gl').requestPointerLock(); p && p.catch && p.catch(() => { /* the frame forbids it: edge steering takes over */ }); } catch { /* same */ } }
  /** Full screen and landscape where the browser allows it; the stage turns itself where it does not. */
  wide() { try { const e = document.documentElement; if (!document.fullscreenElement && e.requestFullscreen) e.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); } catch { /* the page stays as it is */ } }

  /* ----- the seat ----- */
  swap(id) { const W = this.W; if (!this.inBattle || this.paused || this.gun.cine || !W.me) return; const L = W.living(); let p = id ? W.post(id) : null; if (!id) { const i = ORDER.indexOf((this.linking ? this.linkP : W.me).id); for (let k = 1; k < 7 && !p; k++) { const q = W.post(ORDER[(i + k) % 7]); if (q.alive) p = q; } } if (!p || !p.alive || p === W.me || !L.length) return W.no(); if (!W.me.alive) { this.nextP = p; this.ui.next(p); return; } if (this.linking) { if (p !== this.linkP) this.ui.relink(this.linkP = p); return; } /* a second thought while the line is being changed: the last one counts */ W.swap(p); }
  order(id) { if (!this.inBattle || this.paused || this.gun.cine || !this.W.me) return; if (!this.W.me.alive) return this.W.no(); this.W.order(id, this.gun.look && this.gun.look.p ? this.gun.look : this.gun.soft); }
  event(t, d) {
    if (t === 'reset') { this.linking = false; this.nextP = null; return; } /* the change of position that was under way went with everything else that was waiting on the battle's clock */
    const W = this.W; if (!this.inBattle) return; if (t === 'take') this.gun.attach(d.post); if (t === 'swap') { this.ui.done('swap'); this.linking = true; this.ui.relink(this.linkP = d.post); W.later(.16, () => { this.linking = false; const q = [this.linkP, d.post].find(q => q.alive); if (q) W.take(q); }); }
    if (t === 'lost' && d.me) { const near = () => W.living().sort((a, b) => a.pos.distanceTo(d.post.pos) - b.pos.distanceTo(d.post.pos))[0]; this.nextP = near(); this.linking = false; this.gun.zoomOn = false; this.ui.lost(d.post, this.nextP); this.ui.hint('swap'); W.later(1.9, () => { const n = this.nextP && this.nextP.alive ? this.nextP : near(); if (n && W.me === d.post) { W.take(n); this.audio.play('radio', { v: .8 }); } }); } if (t === 'fallen') this.ended = true; if (t === 'strike' && d.post === W.me) W.kick(d.kind === 'stomp' ? 2 : .8, Math.random() < .5 ? -1 : 1); this.ui.event(t, d);
  }

  /* ----- the record book ----- */
  record(r, m) { const p = this.profile, n = p.n; if (m.name === '靶场') return; n.time += r.time; n.fights++; if (r.win) n.wins++; for (const k of ['parts', 'cuts', 'perfect', 'downed', 'kills']) n[k] += r[k]; const pt = { '—': 0, C: 1, B: 2, A: 3, S: 4, 'S+': 5 }, o = p.best.act[r.titan]; if (r.win && (!o || pt[o] < pt[r.rank])) p.best.act[r.titan] = r.rank; this.feat(r.win ? 'win' : 'loss', r); p.save(); }
  feat(k, d = {}) { const p = this.profile; for (const m of MEDALS) if (!p.medals[m.id] && m.got(p, k, d)) { p.medals[m.id] = Date.now(); this.fresh.push(m.id); this.ui.note('勋章：' + m.n, 'green'); this.audio.play('awaken', { v: .4, r: 1.3 }); } }
}
const start = async d => { try { const game = new Game(); window.GR = { game, THREE, Modes }; await game.boot(d || {}); } catch (e) { bootFailed(e, KEY); } }; if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
