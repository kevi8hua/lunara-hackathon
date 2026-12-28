// The siege itself: one battlefield, one machine, seven crews. Owns time, hits, sound at the speed of sound, weather of battle.
import * as THREE from 'three';
import { Field, HOURS, SITES, LINE, START } from './field.js';
import { Titan, TYPES } from './titan.js';
import { Post, ORDER } from './posts.js';
import { Escorts } from './escorts.js';
import { Shots } from './shots.js';
import { Crew } from './crew.js';
import { Props } from '../shared/core/props.js';
import { Booms, sc, mixW } from '../shared/core/booms.js';
import { P, SWARM } from '../shared/core/particles.js';
import { Clock, clamp, damp, dist2, lerp, rand, chance, pick, smooth, TAU } from '../shared/core/util.js';

const V = THREE.Vector3, UP = new V(0, 1, 0), T1 = new V(), T2 = new V(), D = new V();
export const baseMods = () => ({ hp: 1, men: 0, reload: 1, slew: 1, dmg: 1, shield: 1, part: 1, core: 1, heat: 1, heavy: 1, cool: 1, hyd: 1, armor: .85, warn: 0, locks: 0, cp: 1, cpMax: 10, kneel: 1, ghost: false, crew: 1, splash: 1, free: 0 });
/** Difficulty. crew: damage of the guns you are not sitting in. */
export const DIFFS = {
  recruit: { n: '新兵', d: '来袭伤害低两成，闸门时机更宽', win: .6, taken: .62, crewTaken: .58, crew: .24, dmg: 1, pace: .82, esc: .75, escHp: 1, escSp: 1, hp: .88, shield: .88, speed: .88, focus: 1.1, k: .7 },
  regular: { n: '标准', d: '按设计的强度作战', win: .42, taken: .78, crewTaken: .66, crew: .20, dmg: 1, pace: 1, esc: 1, escHp: 1, escSp: 1, hp: 1, shield: 1, speed: 1, focus: 1.4, k: 1 },
  veteran: { n: '老兵', d: '装甲更厚，步伐更快，闸门时机更窄', win: .3, taken: .95, crewTaken: .78, crew: .19, dmg: 1.04, pace: 1.13, esc: 1.2, escHp: 1.15, escSp: 1.08, hp: 1.12, shield: 1.12, speed: 1.06, focus: 1.6, k: 1.5 },
};
export const ORDERS = {
  repair: { n: '工兵抢修', c: 3, d: '当前阵地恢复 45%，其余阵地恢复 18%' }, smoke: { n: '烟幕', c: 2, d: '9 秒内敌方弹着点偏离，受伤 −40%' }, focus: { n: '集中炮火', c: 2, d: '10 秒内友军炮组专打你瞄准的部位，射速加快' }, barrage: { n: '炮击支援', c: 4, d: '后方重炮向准星落点倾泻 14 发' }, flare: { n: '照明弹', c: 1, d: '照亮山谷 30 秒，全员伤害 +25%', dark: true },
};
const newStats = () => ({ time: 0, by: {}, dmg: 0, kills: {}, parts: 0, cuts: 0, downed: 0, myDowned: 0, perfect: 0, lost: 0, taken: 0, orders: 0 });

export class War {
  constructor({ engine, sky, ps, sw, fx, audio, set }) {
    Object.assign(this, { E: engine, sky, ps, sw, fx, audio, set: set || { shake: true } }); this.field = new Field(engine, fx, ps); this.clock = new Clock(); this.ear = new V(0, 40, 330); this.booms = new Booms({ engine, fx, ps, sw, world: this.field, audio: { play: (n, o) => this.sound(n, o.p, o) } }); this.props = new Props(engine); this.shots = new Shots(this); this.escorts = new Escorts(this); this.posts = []; this.crews = new Map(); this.titan = null; this.me = null; this.mods = baseMods(); this.o = { ...DIFFS.regular }; this.stats = newStats(); this.fires = []; this.drains = []; this.on = null; this.dist2 = dist2; this.ctl = null; this.hour = null; this._zero();
  }
  _zero() { this.t = 0; this.ts = 1; this.hushT = 0; this.hushK = 1; this.quakeV = 0; this.kickV = 0; this.kickS = 0; this.eye = 1; this.glare = 0; this.embers = 0; this.points = 0; this.frac = 0; this.smoke = 0; this.focusT = 0; this.focusOn = null; this.flare = 0; this.over = null; this.runs = true; this.quiet = false; this.lastBy = null; this.flareP = null; for (const l of this.lampL || []) l.free(); this.lampL = []; if (this.flareL) { this.flareL.free(); this.flareL = null; } }
  emit(type, d) { this.on && this.on(type, d); }

  /* ---------- setting up ---------- */
  setHour(id) { if (this.hour === id && !this.dirty) return; this.hour = id; this.field.hour(id, this.sky); this.dirty = false; }
  get dark() { return this.hour === 'night'; }
  /** cfg: hour, titan, diff object, mods, keep {id: hp share}, first, passive, z */
  start(cfg) {
    this.reset(); this.o = { ...DIFFS.regular, ...cfg.diff }; this.mods = { ...baseMods(), ...cfg.mods }; this.dirty = true; this.setHour(cfg.hour); this.exp = HOURS[cfg.hour].exp; const o = this.o; if (!this.posts.length) this.posts = ORDER.map(id => new Post(this, id)); for (const p of this.posts) { const k = cfg.keep ? cfg.keep[p.id] : 1; p.dealt = 0; p.reset(k > 0 ? k : 1); if (cfg.keep && !(k > 0)) { p.alive = false; p.hp = 0; p.em.destroy(); this.fires.push({ p: p.pos.clone(), k: .7, t: 1e9, site: p.id }); } p.em.u.glowK.value = HOURS[cfg.hour].glow; this.crews.set(p.id, new Crew(this, p)); }
    if (cfg.titan) { this.titan = new Titan(this, cfg.titan, { hp: o.hp, shield: o.shield, dmg: o.dmg, pace: o.pace, speed: o.speed, focus: o.focus, passive: cfg.passive, ...cfg.titanO }); this.titan.w.each(u => { u.glowK.value = HOURS[cfg.hour].glow; }); this.titan.place(cfg.x ?? 0, cfg.z ?? START, 0); if (cfg.vanguard !== false && !cfg.passive) this.escorts.vanguard(cfg.titan); } this.points = cfg.points ?? 4 + this.mods.free; this.me = null; const f = this.posts.find(p => p.id === cfg.first && p.alive) || this.living()[0]; if (f) this.take(f, true); if (this.dark) this._lamps(); this.runs = true;
  }
  /** Put another machine on the same ground (archive). */
  swapTitan(id, o = {}) { const p = this.titan ? this.titan.pos.clone() : new V(0, 0, 60); if (this.titan) this.titan.dispose(); this.shots.clear(); this.escorts.clear(); this.fires = this.fires.filter(f => f.site); this.titan = new Titan(this, id, o); this.titan.w.each(u => { u.glowK.value = HOURS[this.hour].glow; }); this.titan.place(p.x, p.z, 0); return this.titan; }
  reset() { this.clock.clear(); this.shots.clear(); this.escorts.clear(); for (const p of this.posts) p.silence(); if (this.titan) { this.titan.dispose(); this.titan = null; } this.fx.clear(); this.sw.clear(); this.ps.clear(); this.props.clear && this.props.clear(); this.audio.stopLoops(); this.fires = []; this.drains = []; this.stats = newStats(); this._zero(); this.me = null; this.E.fx.danger = 0; this.emit('reset'); }
  dispose() { this.reset(); for (const p of this.posts) p.dispose(); this.posts = []; }
  _lamps() { this.lampL = [this.E.holdLight(0xcfe0ff, 5200, 210), this.E.holdLight(0xcfe0ff, 3600, 190)].filter(Boolean); }

  /* ---------- small services ---------- */
  n(k) { return this.booms.n(k); }
  /** The seat you occupy does the real work; the other crews add a share of theirs. */
  share(by) { return !by || by === 'support' || !this.me || by === this.me.id ? 1 : this.o.crew * this.mods.crew; }
  living() { return this.posts.filter(p => p.alive); }
  post(id) { return this.posts.find(p => p.id === id); }
  later(s, f) { return this.clock.after(s, f); }
  /** Sound reaches the crew after the light does. */
  sound(name, p, { v = 1, r = 1 } = {}) { if (!p) return this.audio.play(name, { v, r }); const d = p.distanceTo ? p.distanceTo(this.ear) : this.ear.distanceTo(p); if (d < 45) return this.audio.play(name, { v, r }); const q = { x: p.x, z: p.z }; this.clock.after(Math.min(1.9, d / 340) * this.ts, () => this.audio.play(name, { p: q, v: v * 1.25, r })); }
  loop(name, v) { return this.audio.loop(name, v); }
  quake(p, k) { const d = p.distanceTo ? p.distanceTo(this.ear) : 0; this.quakeV = Math.min(3.2, this.quakeV + k * Math.pow(clamp(1 - d / 720, .06, 1), 1.6) * 1.35); }
  kick(k, side = 0) { this.kickV = Math.min(2.4, this.kickV + k); this.kickS = side; this.emit('kick', { k }); }
  hush(k, sec) { if (this.set.slow === false) return; this.hushK = k; this.hushT = Math.max(this.hushT, sec); }
  /** Eyes: +1 while the glare lasts, −1 once it goes out, a fraction for a single flash. */
  adapt(k) { if (k === 1) { this.glare++; } else if (k === -1) { this.glare = Math.max(0, this.glare - 1); this.eye = .42; this.embers = 6; } else { this.eye = Math.min(this.eye, 1 - k * .5); this.E.flash(k * .28, 0xffe6c8); } }
  tally(d, by) { if (!by) return; this.lastBy = by; this.stats.dmg += d; this.stats.by[by] = (this.stats.by[by] || 0) + d; }
  cp(n) { const b = Math.floor(this.points); this.points = Math.min(this.mods.cpMax, this.points + n * this.mods.cp); if (Math.floor(this.points) > b) this.emit('cp', { n: this.points }); }
  cpFrac(k) { this.frac += k; if (this.frac >= 1) { this.frac -= 1; this.cp(1); } }
  stunCrews(t) { for (const p of this.living()) if (p !== this.me) p.stun = t; this.quakeV = Math.max(this.quakeV, .9); this.emit('stun', { t }); }
  /** An attack lands on a position: let whoever watches know. */
  strike(post, kind) { this.emit('strike', { post, kind }); }
  sparksIn(src) { const c = this.E.camera, d = c.getWorldDirection(D); for (let i = 0; i < this.n(src === 'beam' ? 7 : 4); i++) { T1.set(rand(-1, 1), rand(-.05, .05), -1.1).applyMatrix4(c.matrixWorld); this.ps.put(T1.x, T1.y, T1.z, -d.x * rand(1, 4) + rand(-1, 1), rand(0, 2.4), -d.z * rand(1, 4) + rand(-1, 1), rand(.25, .6), .022, .006, 1, 9, [4.4, 2.8, 1.2], [2, .6, .1], P.streak, 1.4); } }
  /** The cannon's cut across the ground. */
  scar(p, c) { const F = this.field, y = F.height(p.x, p.z); if (p.y < y + 6) { F.stamp(p.x, p.z, 5.5, 1, 1); F.stamp(p.x, p.z, 8, 0, .5); F.crater(T1.set(p.x, y, p.z), 5.5, .42); F.chunks(T1, 2, .5, 13, null, 2); } this.ps.sparks(p, this.n(12), { dir: UP, spread: .9, speed: 32, life: 1.0, size: .34, c0: mixW(sc(c, 1.2), .5), c1: [2, .6, .15], grav: 16 }); this.ps.smoke(p, this.n(3), { r: 3, up: 7, out: 7, life: 2.4, s0: 2.4, s1: 9, heat: 1.4, op: .5 }); this.ps.flare(p, rand(12, 19), sc(c, .8), .08); if (chance(.3)) this.fx.ring(T1.set(p.x, y + .5, p.z), 15, .4, { expand: true, c0: c, c1: sc(c, .3), width: .25 }); for (const s of F.solids) if (dist2(s, p) < s.r + 6) { F.hurt(s, 500, p); break; } if (chance(.25)) this.sound('boom', p, { v: .8, r: .8 }); }
  rockfall() { this.quakeV = Math.max(this.quakeV, .8); const c = this.me ? this.me.pos : this.ear; for (let i = 0; i < this.n(20); i++) this.ps.put(c.x + rand(-9, 9), c.y + rand(7, 12), c.z - rand(3, 12), rand(-1, 1), rand(-3, 0), rand(-1, 1), rand(1.4, 2.2), rand(.12, .5), .1, .1, 13, [.22, .19, .17], [.12, .1, .09], P.shard, 0, 1, 1); this.ps.dust(c, this.n(12), { r: 8, out: 5, up: 1, s0: 1, s1: 5, life: 2.6, op: .3 }); this.sound('rock', null, { v: .7 }); }

  /* ---------- hits ---------- */
  groundRay(a, b) { const F = this.field, L = a.distanceTo(b), n = Math.max(1, Math.ceil(L / 9)); let p = 0; for (let i = 1; i <= n; i++) { const t = i / n, x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), z = lerp(a.z, b.z, t); if (y < F.height(x, z)) { let lo = p, hi = t; for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (lerp(a.y, b.y, m) < F.height(lerp(a.x, b.x, m), lerp(a.z, b.z, m))) hi = m; else lo = m; } return hi; } p = t; if (y > 230 && b.y >= y) break; } return null; }
  /** Nearest thing along a segment. s.pierce is a set of parts, units or 'shield' to ignore. */
  trace(a, b, s = {}) {
    let best = null; const skip = s.pierce, T = this.titan, take = h => { if (h && (!best || h.t < best.t)) best = h; }; if (T && !T.dead && T.sh.on && !(skip && skip.has('shield'))) { const t = T.sh.cross(a, b); if (t !== null) take({ t, p: a.clone().lerp(b, t), kind: 'shield' }); } if (T) take(T.trace(a, b, 0, skip)); take(this.escorts.trace(a, b, s.pad || 0, skip)); const e = best ? best.p : b; if (Math.min(a.y, e.y) < 90) { const t = this.groundRay(a, e); if (t !== null) { const k = best ? t * best.t : t; best = { t: k, p: a.clone().lerp(b, k), kind: 'ground' }; } const r = this.field.ray(a, best ? best.p : b, .2); if (r && r.s) { const k = best ? r.t * best.t : r.t; best = { t: k, p: a.clone().lerp(b, k), kind: 'rock', solid: r.s }; } } return best;
  }
  impact(h, o) {
    const T = this.titan, p = h.p; let d = 0; const ty = TYPES[o.type] || TYPES.kin; o.p = p; switch (h.kind) {
      case 'shield': d = T.hurtShield(o.dmg, p, o); if (!o.soft) this.sound(o.type === 'small' ? 'tick' : 'shieldhit', p, { v: o.type === 'small' ? .3 : 1.1, r: .7 }); break; case 'part': d = T.hurt(h.part, o.dmg, o); break; case 'body': d = T.chip(o.dmg, o); break;
      case 'esc': d = this.escorts.hurt(h.esc, o.dmg * (o.type === 'small' ? (h.esc.d.air ? 1.7 : .8) : ty[1]), o); break; case 'rock': this.field.hurt(h.solid, o.dmg, p, o.d); break; }
    if (o.splash) { const r = o.splash * this.mods.splash; if (T && h.kind !== 'shield' && !T.dead) d += T.splash(p, r, o.dmg, { ...o, skip: h.part }); this.escorts.splash(p, r, o.dmg * .8, o); } this.hitFx(h, o); if (o.by && this.me && o.by === this.me.id && !o.quiet) this.emit('hit', { p: p.clone(), d, kind: h.kind, part: h.part, esc: h.esc, crit: o.crit || (h.part && h.part.def.core), type: o.type, soft: o.soft }); return d;
  }
  /** Each weapon leaves its own mark on each kind of surface. */
  hitFx(h, o) {
    const { ps, fx, booms: B } = this, p = h.p, k = 1 + p.distanceTo(this.ear) / 700, C0 = this.titan ? this.titan.D.shield.c0 : [1, 1, 1], sh = h.kind === 'shield', gr = h.kind === 'ground' || h.kind === 'rock'; if (gr) p.y += .3;
    switch (o.fx) {
      case 'round': if (sh) { ps.flare(p, 1.7 * k, sc(C0, 1.2), .08); if (chance(.3)) ps.put(p.x, p.y, p.z, 0, 0, 0, .3, .8, 3 * k, 0, 0, C0, sc(C0, .2), P.hex); } else if (gr) { B.spark('rock', p, null, [2, 1.2, .5], 2.4 * k); } else { ps.sparks(p, this.n(3), { dir: o.d ? { x: -o.d.x, y: .6, z: -o.d.z } : null, spread: .8, speed: 17, life: .45, size: .16 * k }); ps.flare(p, 1.5 * k, [3.4, 2.2, 1], .06); } if (chance(.12)) this.sound('hit', p, { v: .8 }); break;
      case 'he': case 'howl': { const r = (o.fx === 'howl' ? 10 : o.splash > 6 ? 5.4 : 6) * k; if (sh) { ps.flare(p, r * 1.1, sc(C0, 1.1), .10); B.he(p, r * .34, null, { crater: 0, smoke: .12 }); } else { B.he(p, r * .8, null, { crater: gr ? .14 : 0, smoke: gr ? .6 : .35 }); if (gr && o.fx === 'howl') B.dirt(p, 9 * k, [1, .6, .3], { quiet: true }); if (!gr) this.debris(p, o.fx === 'howl' ? 12 : 6); } break; }
      case 'dart': { ps.flare(p, 11 * k, [4.4, 3.6, 2.6], .12); B.spark('cut', p, o.d, [4, 2.6, 1.2], 5); ps.sparks(p, this.n(34), { dir: o.d ? { x: -o.d.x, y: .4, z: -o.d.z } : null, spread: .5, speed: 46, life: .8, size: .34 * k, grav: 9 }); fx.ring(p, 11 * k, .26, { expand: true, flat: true, dir: o.d, c0: [3, 2.2, 1.2], c1: [1, .4, .1], width: .12, lift: 0 }); if (gr) B.dirt(p, 6, [1, .6, .3], {}); else { B.he(p, 4.4 * k, null, { crater: 0, quiet: true }); this.debris(p, 10); } this.sound('hitheavy', p, { v: 1.3 }); break; }
      case 'rail': { const c = o.crit ? [2.4, 3.4, 4.4] : [1.2, 2.2, 4.2]; ps.flare(p, 10 * k, mixW(sc(c, 1.2), .5), .13); ps.sparks(p, this.n(26), { dir: o.d ? { x: -o.d.x, y: .3, z: -o.d.z } : null, spread: .4, speed: 52, life: .7, size: .30 * k, c0: mixW(c, .5), c1: sc(c, .4), grav: 7 }); B.ion(p, 6 * k, c, { quiet: true }); if (gr) B.dirt(p, 6, c, {}); this.sound(sh ? 'shieldhit' : 'hitheavy', p, { v: 1.3, r: 1.2 }); break; }
      case 'beam': { const f = o.k || 0; ps.flare(p, (3 + f * 5) * k, sh ? sc(C0, 1.4) : [2.8, 2.2, 2.6], .13); if (!sh) { ps.sparks(p, this.n(3 + f * 5), { dir: UP, spread: 1, speed: 13 + f * 12, life: .9, size: .24 * k, c0: [4.2, 2.6, 1.2], c1: [2, .45, .08], grav: 13 }); if (gr) { this.field.stamp(p.x, p.z, 2.4, 1, .9); } else if (h.part) h.part.w.u.heat.value = Math.min(.8, h.part.w.u.heat.value + .08 * f); } if (chance(.4)) this.E.pulse(p, 0xd7c8ff, 1600 + f * 2600, 60, .2); break; }
      case 'buster': B.he(p, 15 * k, null, { crater: .12 }); B.fire(p, 9, null, { quiet: true }); fx.wall(p, 4, 6, 40, .9, { style: 6, c0: [3, 1.8, .7], c1: [.9, .3, .08] }); this.quake(p, .7); this.debris(p, 24); this.hush(.45, .22); if (gr) B.dirt(p, 13, [1, .6, .3], { quiet: true }); break; case 'thermo0': break; default: ps.flare(p, 4, [3, 2, 1], .1);
    }
  }
  debris(p, n) { for (let i = 0; i < this.n(n); i++) this.ps.put(p.x, p.y, p.z, rand(-11, 11), rand(-2, 13), rand(-2, 15), rand(1.4, 3), rand(.3, .9), .3, .15, 12, [.20, .17, .15], [.09, .08, .07], P.shard, 0, 1, 1); }
  /** The grounding spike bites: it empties a shield or opens a wound in the plate. */
  drain(h, post) { const T = this.titan, p = h.p.clone(); this.sound('emp', p, { v: 1.1 }); this.booms.ion(p, 9, [1.0, 2.0, 4.0], { quiet: true }); if (h.kind === 'shield') { this.emit('hit', { p, d: 0, kind: 'shield' }); this.drains.push({ off: p.clone().sub(T.pos), t: 4, by: post.id, z: 0, k: post.dmgK }); } else if (h.kind === 'part' || h.kind === 'body') { const q = h.part || T.parts.filter(x => x.alive && !x.def.shell).sort((a, b) => T.center(a, T1).distanceTo(p) - T.center(b, T2).distanceTo(p))[0]; if (q) { T.hurt(q, 240 * post.dmgK, { type: 'rail', by: post.id, p }); q.mark = 9; this.emit('mark', { part: q }); } } else if (h.kind === 'esc') this.escorts.hurt(h.esc, 400, { by: post.id }); }
  /** Fuel cloud, a held breath, then all of it at once. */
  thermo(p, post) {
    const g = this.field.height(p.x, p.z), c = p.clone(); c.y = Math.max(c.y, g + 6); this.sound('missile', c, { v: 1, r: .7 }); this.ps.motes(c, this.n(110), { r: 15, h: 9, up: 1, out: 14, life: 1.5, size: 2.6, size1: 6.5, c0: [.62, .50, .34], c1: [.30, .22, .14], cell: P.smokeB, drag: 2.6, op: .5 }); this.ps.motes(c, this.n(90), { r: 14, h: 9, up: 0, out: 18, life: 1.0, size: .4, c0: [2.2, 1.6, .8], c1: [.8, .4, .1], cell: P.dust, drag: 2 });
    this.later(.85, () => { const T = this.titan; this.fx.ball(c, 8, 1.1, { style: 3, c0: [3.0, 1.7, .5], c1: [1.7, .34, .05], expand: 34, disp: .5 }); this.fx.ball(c, 6, .6, { style: 10, c0: [2, 1.4, .9], c1: [.7, .3, .1], expand: 58 }); this.booms.fire(T1.set(c.x, g + 1, c.z), 22, null, { quiet: true }); this.booms.he(c, 14, null, { crater: 0 }); for (let i = 0; i < this.n(60); i++) { const a = rand(TAU), r = rand(4, 24); this.ps.put(c.x + Math.cos(a) * r, c.y + rand(-6, 9), c.z + Math.sin(a) * r, Math.cos(a) * 9, rand(4, 16), Math.sin(a) * 9, rand(1.4, 3), rand(3, 5), rand(9, 14), 1.2, -1.2, [2.6, 1.1, .3], [.10, .08, .07], pick([P.smokeA, P.smokeB]), 0, .6); } this.sound('boomL', c, { v: 1.6, r: .75 }); this.quake(c, 1.1); this.adapt(.35); this.E.shock(c, .2, .06, .8); this.E.pulse(c, 0xff9a40, 12000, 160, .8);
      const k = post.dmgK, by = post.id; if (T && !T.dead) { const s = T.sh; let d = 0; if (s.on && s.mesh.position.distanceTo(c) < s.r + 26) d = T.hurtShield(900 * k, c, { type: 'burn', by, mult: 1.6 }); else if (!s.on) d = T.splash(c, 36, 620 * k, { type: 'burn', by, top: true }) + T.chip(900 * k, { type: 'burn', by }); if (this.me === post) this.emit('hit', { p: c, d, kind: s.on ? 'shield' : 'part' }); } this.escorts.splash(c, 38, 700 * k, { by }); });
  }

  /* ---------- orders ---------- */
  can(id) { const o = ORDERS[id]; return o && this.points >= o.c && !this.over && !(o.dark && !this.dark) && this.titan && !this.titan.dead; }
  /** This cannot be done now: the player hears and feels it. */
  no(p) { this.sound('deny', p); this.emit('deny', {}); return false; }
  order(id, look) {
    if (!this.can(id)) return this.no(); this.points -= ORDERS[id].c; this.stats.orders++; this.sound('order'); this.emit('order', { id }); const aim = look && look.p ? look.p.clone() : this.titan.chest(new V());
    if (id === 'repair') { for (const p of this.living()) { const k = p === this.me ? .45 : .18; for (let i = 0; i < 6; i++) this.later(i * .8, () => { p.repair(k / 6); if (p !== this.me) this.ps.sparks(p.pos, 4, { speed: 5, life: .5, size: .1 }); }); } this.sound('heal'); } else if (id === 'smoke') { this.smoke = 9; this.sound('mortar', null, { v: .8 }); for (let i = 0; i < 16; i++) this.later(i * .05, () => { const x = -190 + i * 25 + rand(-8, 8), z = 268 + rand(-10, 14); this._puff(x, z, 1); }); } else if (id === 'focus') { this.focusT = 10; this.focusOn = look && (look.part || look.esc) ? look : null; }
    else if (id === 'barrage') { this.sound('siren', null, { v: .35, r: 1.4 }); this.fx.ring(T1.copy(aim).setY(this.field.height(aim.x, aim.z) + .5), 26, 4.6, { style: 1, c0: [1.8, 1.4, .8], c1: [.6, .4, .2] }); for (let i = 0; i < 14; i++) this.later(1.9 + i * .21 + rand(.08), () => { const T = this.titan, q = look && look.part && look.part.alive && T ? T.center(look.part, new V()) : aim.clone(); q.x += rand(-9, 9); q.z += rand(-9, 9); const a = q.clone().add(D.set(rand(-20, 20), 300, 170)), v = q.clone().sub(a).normalize().multiplyScalar(260); if (i % 3 === 0) this.sound('whistle', q, { v: .8, r: 1.3 }); this.shots.add({ kind: 'howl', own: 0, p: a, v, g: 0, life: 3, by: 'support', top: true, h: this.props.take('bigshell'), trail: null, on: h => this.impact(h, { dmg: 210 * this.mods.dmg, type: 'he', splash: 11, top: true, by: 'support', fx: 'howl' }) }); }); }
    else if (id === 'flare') { this.flare = 30; this.flareP = new V(rand(-20, 20), 210, clamp(this.titan.pos.z + 40, -200, 220)); this.sound('mortar', null, { v: .8, r: 1.4 }); if (!this.flareL) this.flareL = this.E.holdLight(0xffe2b4, 0, 620); } return true;
  }
  _puff(x, z, k) { if (this.me && Math.abs(x - this.me.pos.x) < 24 && this.me.pos.z - z < 40) k *= .35; const y = this.field.height(x, z), q = { dawn: 1, dusk: .62, night: .34 }[this.hour] || 1; for (let i = 0; i < this.n(5 * k); i++) this.ps.put(x + rand(-9, 9), y + rand(1, 7), z + rand(-7, 7), rand(-1.4, 1.4), rand(.3, 1.8), rand(-1, 1), rand(5, 8), rand(5, 8), rand(15, 21), .5, -.04, sc([.42, .40, .40], q), sc([.30, .28, .29], q), pick([P.smokeA, P.smokeB, P.smokeC]), 0, .40, .5); }

  /* ---------- who sits where ---------- */
  take(post, quiet) { const old = this.me; if (old === post) return; this.me = post; if (old) { old.silence(); old.ch = 0; old.holding = false; old.locks = []; } post.silence(); this.crews.get(post.id)?.idle(); if (!quiet) this.emit('take', { post, from: old }); }
  /** Voluntary transfer. */
  swap(post) { if (!post || !post.alive || post === this.me || this.over || this.points < 1) return this.no(); this.points -= 1; this.emit('swap', { post, from: this.me }); return true; }
  lostPost(p, src) { this.emit('lost', { post: p, src, me: p === this.me }); if (!this.living().length) { this.finish(false); } }
  finish(win) { if (this.over) return; this.over = { win, t: 0 }; this.emit('over', { win }); }

  /* ---------- every frame ---------- */
  step(real) {
    const tier = this.E; if (this.hushT > 0) { this.hushT -= real; this.ts = damp(this.ts, this.hushK, 16, real); } else this.ts = damp(this.ts, 1, 4, real); const dt = Math.min(real, .05) * this.ts, { fx } = this; tier.tick(real, dt); this.t += dt; if (!this.over) this.stats.time += dt; else this.over.t += real; this.clock.update(dt); fx.bolts.begin(); fx.cones.begin();
    this.smoke = Math.max(0, this.smoke - dt); if (this.smoke > 1 && chance(dt * 5)) this._puff(rand(-190, 190), 268 + rand(-10, 14), 1); this.focusT = Math.max(0, this.focusT - dt); if (this.titan && !this.titan.dead && !this.over && this.runs) this.cp(dt / 11);
    if (this.titan) this.titan.tick(dt); this.escorts.update(dt); for (const p of this.posts) { const c = p === this.me ? this.ctl : p.alive && !this.quiet ? this.crews.get(p.id).drive(dt) : null; p.update(dt, c || this._still(p)); } this.shots.update(dt); this._drains(dt); this._fires(dt); this._air(dt); this.props.update(); this.field.update(dt); fx.cones.end(); fx.bolts.end(); this.ps.update(dt); this.sw.update(dt); fx.update(dt, this.E.camera.position);
    this.quakeV = damp(this.quakeV, 0, 2.3, real); this.kickV = damp(this.kickV, 0, 6.5, real); const g = this.glare > 0; this.eye = damp(this.eye, g ? .66 : 1, g ? 5 : .75, real); this.E.fx.exposureBase = (this.exp || 1) * this.eye * (this.flare > 0 ? 1.08 : 1); this.audio.listen(this.ear.x, this.ear.z, 900); return dt;
  }
  _still(p) { return p._idle ||= { target: new V(p.pos.x * .3, 30, 40) }; }
  _drains(dt) { for (const d of this.drains) { d.t -= dt; d.z -= dt; const T = this.titan; if (!T || T.dead || !T.sh.want) { d.t = 0; continue; } const c = T1.copy(d.off).add(T.pos), r = T.sh.mesh.position; c.sub(r).normalize().multiplyScalar(T.sh.r).add(r); T.hurtShield(300 * d.k * dt, null, { by: d.by, type: 'kin' }); if (d.z <= 0) { d.z = .07; const p = c.clone(), g = p.clone().add(D.set(rand(-26, 26), 0, rand(-6, 26))); g.y = this.field.height(g.x, g.z); this.fx.arcs.add(p, g, [1.2, 2.2, 4.2], { w: .7, life: .18, amp: 5 }); this.fx.arcs.add(p, p.clone().add(D.randomDirection().multiplyScalar(14)), [1.4, 2.4, 4], { w: .4, life: .12, amp: 3 }); T.sh.hit(p); this.ps.flare(p, 7, [1.4, 2.6, 4.4], .08); this.field.stamp(g.x, g.z, 1.6, 1, .8); if (chance(.25)) this.sound('arc', p, { v: 1, r: .8 }); } } this.drains = this.drains.filter(d => d.t > 0); }
  _fires(dt) { let n = 0; for (const f of this.fires) { f.t -= dt; if (n++ > 16) continue; const k = f.k; if (chance(dt * 9 * k)) this.ps.put(f.p.x + rand(-2, 2) * k, f.p.y + rand(0, 2), f.p.z + rand(-2, 2) * k, rand(-.5, .5) + 1.4, rand(5, 9) * (.6 + k * .4), rand(-.5, .5), rand(4, 7), rand(1.6, 2.8) * k, rand(9, 15) * k, .3, -.35, chance(.4) ? [.5, .17, .05] : [.10, .09, .09], [.035, .033, .035], pick([P.smokeA, P.smokeB, P.smokeC]), 0, .5); if (chance(dt * 7 * k)) this.ps.put(f.p.x + rand(-3, 3) * k, f.p.y, f.p.z + rand(-3, 3) * k, rand(-1, 1) + 1, rand(3, 9), rand(-1, 1), rand(1, 2.4), rand(.12, .26), .02, .4, -.6, [3.4, 1.5, .4], [1.4, .2, .02], P.ember); if (chance(dt * 1.4)) this.E.pulse(T1.copy(f.p).setY(f.p.y + 3), 0xff8a40, 420 * k, 34, .8); } this.fires = this.fires.filter(f => f.t > 0).slice(-26); }
  /** Searchlights, star shells, embers on the wind. */
  _air(dt) {
    const C = this.fx.cones, T = this.titan, H = HOURS[this.hour]; if (H && H.lamp > 0 && T) { const q = T.chest(T2), L = this.living(), a = H.lamp * (this.flare > 0 ? .35 : 1); L.forEach((p, i) => { if (p === this.me || p.id === 'trench') return; const s = T1.copy(p.pos).add(D.set(5, 5, 2)), w = this.t * .5 + i * 2; D.set(q.x + Math.sin(w) * 13, q.y + Math.sin(w * 1.3) * 15 + 3, q.z).sub(s); const l = D.length(); C.add(s, D.divideScalar(l), l * 1.12, .030, sc([.42, .47, .58], .22 * a)); }); this.lampL.forEach((l, i) => l.set(D.set(q.x + (i ? 34 : -34) + Math.sin(this.t * .4 + i) * 9, q.y + 16 + Math.sin(this.t * .6 + i * 2) * 8, q.z + 46), (i ? 3600 : 5200) * a)); }
    if (this.flare > 0) { this.flare -= dt; const f = this.flareP; f.y -= dt * 3.4; f.x += dt * 1.2; const k = smooth(this.flare / 2) * smooth((30 - this.flare) / 1.2) * (.9 + .1 * Math.sin(this.t * 23)); this.flareL && this.flareL.set(f, 52000 * k); this.ps.flare(f, 15 * k, [4.4, 3.6, 2.4], .07); if (chance(dt * 20)) this.ps.put(f.x, f.y, f.z, rand(-1, 1), rand(1, 3), rand(-1, 1), 3, .7, 4, .4, -.2, [.5, .45, .38], [.12, .11, .10], P.smokeA, 0, .3); if (chance(dt * 30)) this.ps.put(f.x, f.y, f.z, rand(-3, 3), rand(-6, 0), rand(-3, 3), rand(.8, 1.8), .5, .05, .5, 7, [4, 2.8, 1.4], [2, .7, .1], P.ember); if (this.flare <= 0 && this.flareL) { this.flareL.free(); this.flareL = null; } }
    if (this.embers > 0) { this.embers -= dt; const c = this.E.camera.position; for (let i = 0; i < 2; i++) if (chance(dt * 34 * Math.min(1, this.embers / 3))) this.ps.put(c.x + rand(-16, 16), c.y + rand(-4, 8), c.z - rand(4, 26), rand(1, 4), rand(-1.4, .8), rand(-1, 2), rand(2, 4), rand(.03, .08), .01, .2, .1, [3.4, 1.4, .4], [1.4, .2, .02], P.ember); } const d = clamp(T && !T.dead ? 1 - (LINE - T.pos.z) / 90 : 0, 0, 1); void d;
  }
}
export { SITES, LINE, START, HOURS }; void SWARM; void lerp;
