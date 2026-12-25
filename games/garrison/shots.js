// Everything in flight: our shells, darts, rounds, missiles and bombs; their mortar bombs, tracer and rockets.
import * as THREE from 'three';
import { Props } from '../shared/core/props.js';
import { P } from '../shared/core/particles.js';
import { sc, mixW } from '../shared/core/booms.js';
import { segPoint, clamp, damp, rand, chance, TAU } from '../shared/core/util.js';

const V = THREE.Vector3, D = new V(), T1 = new V(), T2 = new V();
export const G0 = 9.8;
/** Launch velocity that lands on b after T seconds under gravity g. */
export const lobV = (a, b, T, g, o = new V()) => o.set((b.x - a.x) / T, (b.y - a.y) / T + .5 * g * T, (b.z - a.z) / T);
/** Straight shot with the drop already taken out. */
export const flatV = (a, b, speed, g, o = new V()) => { const T = a.distanceTo(b) / speed; return lobV(a, b, Math.max(T, .02), g, o); };

export class Shots {
  constructor(W) { this.W = W; this.L = []; }
  clear() { for (const s of this.L) this._end(s); this.L = []; }
  _end(s) { if (s.trail) this.W.fx.ribbons.end(s.trail); if (s.h) s.h.free(); s.dead = true; }
  get incoming() { return this.L.filter(s => s.own && s.hp > 0); }
  /** Fields: kind, p, v, g, life, dmg, type, splash, by, own, hp, r, on(hit), end(), steer(dt) */
  add(s) { s.t = 0; s.q = s.p.clone(); s.d = s.v.clone().normalize(); s.life ??= 4; s.g ??= 0; this.L.push(s); if (this.L.length > 420) this._end(this.L.shift()); return s; }
  /** Enemy lob: exact flight time, optional hit points so it can be shot down. */
  lob({ kind, a, b, T, dmg, r, hp = 0, c, post, g = kind === 'bombard' ? 26 : 30 }) {
    const W = this.W, big = kind === 'bombard'; const s = this.add({ kind, own: 1, p: a.clone(), v: lobV(a, b, T, g), g, life: T, dmg, r, hp, maxHp: hp, c, to: b.clone(), post, size: big ? 5 : 2 }); s.trail = W.fx.ribbons.make({ kind: 1, color: big ? [.30, .24, .20] : [.26, .23, .21], width: big ? 3.4 : 1.1, grow: big ? 9 : 4.2, step: big ? 4 : 5, life: big ? 3.4 : 1.6 }); if (big) s.h = W.props.take('siegeshell'); W.later(Math.max(.05, T - (big ? 2.4 : 1.5)), () => { if (!s.dead) W.sound('whistle', b, { v: big ? 1.4 : .8, r: big ? .55 : 1 }); });
    if (W.living().some(p => W.dist2(p.pos, b) < r + 14)) W.fx.ring(T1.copy(b).setY(b.y + .3), r, T, { style: 6, c0: [2.2, .55, .3], c1: [.8, .16, .08], tick: () => !s.dead }); return s;
  }
  /** Enemy tracer: flies straight, hurts whatever crew is next to where it lands. */
  tracer(a, b, dmg, o = {}) { const sp = o.speed ?? 380, T = a.distanceTo(b) / sp; return this.add({ kind: 'tracer', own: 1, p: a.clone(), v: D.copy(b).sub(a).divideScalar(T).clone(), life: T, dmg, r: o.r ?? 6.5, c: o.c || [4, 1.5, .5], to: b.clone(), src: o.src || 'rotary' }); }
  /** Escort shell or rocket. */
  hostile(a, b, dmg, o = {}) { const g = o.g ?? 14, T = a.distanceTo(b) / (o.speed ?? 150); const s = this.add({ kind: o.kind || 'eshell', own: 1, p: a.clone(), v: lobV(a, b, T, g), g, life: T, dmg, r: o.r ?? 7, c: o.c || [3.4, 1.5, .5], to: b.clone(), hp: o.hp ?? 0, maxHp: o.hp, src: 'escort' }); if (o.trail !== false) s.trail = this.W.fx.ribbons.make({ kind: 1, color: [.24, .22, .21], width: .6, grow: 2.2, step: 4, life: 1 }); return s; }

  update(dt) {
    const W = this.W, B = W.fx.bolts, cam = W.E.camera.position; const foes = this.L.filter(s => s.own && s.hp > 0);
    for (const s of this.L.slice()) {
      if (s.dead) continue; s.t += dt; s.q.copy(s.p); if (s.steer) s.steer(s, dt); if (s.g) s.v.y -= s.g * dt; s.p.addScaledVector(s.v, dt); s.d.copy(s.v).normalize(); let gone = false;
      if (!s.own) {
        if (s.anti && foes.length) for (const f of foes) { if (f.dead) continue; const k = segPoint(s.q, s.p, f.p); if (k.d < s.anti + f.size) { f.hp -= s.dmg * (s.kind === 'round' ? 1.6 : 1); W.ps.flare(f.p, 2.5, [3.2, 2.2, 1], .08); if (f.hp <= 0) this.kill(f, s.by); if (s.kind === 'round') { gone = true; break; } } }
        if (!gone && s.solid !== false) { const h = W.trace(s.q, s.p, s); if (h) { s.p.copy(h.p); if (s.on(h, s) !== true) gone = true; } } if (!gone && s.t >= s.life) { s.end && s.end(s); gone = true; }
      } else if (s.t >= s.life) { this.land(s); gone = true; } else if (s.v.y < 0 && s.kind !== 'tracer' && s.t > .5 && s.p.y < W.field.height(s.p.x, s.p.z)) { this.land(s); gone = true; }
      if (gone) { this._end(s); continue; } const far = 1 + s.p.distanceTo(cam) / 150; this.draw(s, B, far, dt);
    }
    this.L = this.L.filter(s => !s.dead);
  }
  draw(s, B, k, dt) {
    const { ps, fx } = this.W; switch (s.kind) {
      case 'shell': B.add(s.p, s.d, 7 * k, .42 * k, [4.6, 2.5, .9], 3); break;
      case 'dart': B.add(s.p, s.d, 16 * k, .34 * k, [4.4, 3.9, 3.0], 2); if (chance(.7)) ps.put(s.p.x, s.p.y, s.p.z, 0, 0, 0, .5, .8, 2.2, 0, 0, [.4, .36, .32], [.1, .1, .1], P.smokeA, 0, .25); break;
      case 'round': B.add(s.p, s.d, 9 * k, .17 * k, s.n % 4 ? [3.4, 1.9, .7] : [4.8, 3.4, 1.6], 0); break;
      case 'flak': B.add(s.p, s.d, 6 * k, .26 * k, [3.2, 2.6, 1.6], 3); break;
      case 'missile': case 'buster': { const b = s.kind === 'buster'; s.h.p.copy(s.p); Props.aim(s.h.q, s.d, s.t * (b ? .8 : 5)); s.h.s = b ? 3.6 : 4.2; fx.ribbons.push(s.trail, s.p); T1.copy(s.d).negate(); T2.copy(s.p).addScaledVector(s.d, b ? -4.4 : -2); B.add(T2, T1, (b ? 9 : 3.6) * Math.sqrt(k), (b ? 1.6 : .7) * Math.sqrt(k), b ? [4.4, 2.6, 1.1] : [4.0, 2.2, .8], 9); if (b) ps.smoke(T2, 1, { r: .5, up: .4, out: 1, life: 1.6, s0: 1.2, s1: 4.4, heat: .8, op: .4 }); break; }
      case 'howl': case 'thermo': s.h.p.copy(s.p); Props.aim(s.h.q, s.d, s.t * 9); s.h.s = 1 + k * .22; B.add(T2.copy(s.p).addScaledVector(s.d, -2.2), T1.copy(s.d).negate(), 4.5 * k, .5 * k, s.kind === 'howl' ? [4.2, 2.0, .6] : [3.2, 1.0, 2.6], 9); s.trail && fx.ribbons.push(s.trail, s.p); break;
      case 'harpoon': B.add(s.p, s.d, 6 * k, .5 * k, [1.2, 2.2, 4.4], 5); fx.ribbons.push(s.trail, s.p); break;
      case 'rocket': { const a = s.t * 16; T1.set(Math.cos(a), Math.sin(a), 0).multiplyScalar(.5 + s.t * .5).add(s.p); s.h.p.copy(T1); Props.aim(s.h.q, s.d, a); s.h.s = 2.0; fx.ribbons.push(s.trail, T1); B.add(T2.copy(T1).addScaledVector(s.d, -1.1), D.copy(s.d).negate(), 3 * Math.sqrt(k), .45 * Math.sqrt(k), [4.4, 2.6, .9], 9); break; }
      case 'satchel': s.h.p.copy(s.p); s.h.q.setFromAxisAngle(T1.set(1, .3, 0).normalize(), s.t * 7); s.h.s = 1.6; if (Math.sin(s.t * 26) > 0) ps.flare(s.p, 1.1, [4, .8, .5], .05); break;
      case 'mortar': B.add(s.p, s.d, 6 * k, .62 * k, s.c, 3); fx.ribbons.push(s.trail, s.p); if (s.v.y < 0) ps.flare(s.p, 1.1 * k, sc(s.c, .5), .06); break;
      case 'bombard': s.h.p.copy(s.p); Props.aim(s.h.q, s.d, s.t * 1.4); s.h.s = 1.5 + k * .25; fx.ribbons.push(s.trail, s.p); B.add(T2.copy(s.p).addScaledVector(s.d, -4), T1.copy(s.d).negate(), 13 * Math.sqrt(k), 3.0 * Math.sqrt(k), [4.2, 1.9, .5], 9); if (chance(.8)) ps.put(s.p.x + rand(-2, 2), s.p.y + rand(-2, 2), s.p.z + rand(-2, 2), rand(-4, 4), rand(-3, 3), rand(-4, 4), rand(.6, 1.4), .7, .1, .5, 4, [3.6, 1.6, .4], [1.4, .25, .03], P.ember); s.h.c[0] = s.h.c[1] = s.h.c[2] = 1 + (1 - s.hp / s.maxHp) * 2; break;
      case 'tracer': B.add(s.p, s.d, 11 * k, .26 * k, s.c, 0); break;
      case 'eshell': B.add(s.p, s.d, 4.5 * k, .4 * k, s.c, 3); s.trail && fx.ribbons.push(s.trail, s.p); break;
    }
    void dt;
  }
  /** An enemy round reaches the ground. */
  land(s) {
    const W = this.W, p = s.p.copy(s.to); p.y = W.field.height(p.x, p.z) + .4; const near = W.living().filter(q => W.dist2(q.pos, p) < s.r + q.site.r * .45);
    if (s.kind === 'tracer') { W.booms.spark('rock', p, null, [2.4, 1.2, .4], 3); if (chance(.2)) W.sound('hit', p, { v: .5 }); for (const q of near) q.hurt(s.dmg, s.src); return; }
    const big = s.kind === 'bombard'; W.booms.go('he', p, big ? 22 : s.r * .72, null, { crater: big ? .10 : .13, smoke: W.me && W.dist2(W.me.pos, p) < 34 ? .3 : 1 }); if (big) { W.booms.dirt(p, 18, [1, .6, .3], { crater: 0 }); W.quake(p, 1.6); W.fx.wall(p, 6, 8, 60, 1.6, { style: 6, c0: [2, 1.1, .5], c1: [.6, .2, .06] }); W.adapt(.6); } else W.quake(p, .3);
    for (const q of near) { const d = Math.max(0, W.dist2(q.pos, p) - q.site.r * .45); q.hurt(s.dmg * clamp(1.15 - d / s.r, .25, 1), s.src || s.kind); if (q.mark && q.mark.kind === 'bombard') q.mark = null; }
  }
  /** Shot down before it could land. */
  kill(s, by) { const W = this.W; if (s.dead) return; s.dead = true; this._end(s); if (s.kind === 'bombard') { W.booms.he(s.p, 16, null, { crater: 0 }); W.booms.fire(s.p, 9, null, { quiet: true }); if (s.post && s.post.mark) s.post.mark = null; W.emit('downed', { big: true, by }); W.cp(2); } else { W.booms.he(s.p, 5, null, { crater: 0 }); W.emit('downed', { by }); } W.stats.downed++; if (by === (W.me && W.me.id)) W.stats.myDowned++; W.cpFrac(.2); }
}
void damp; void mixW; void TAU;
