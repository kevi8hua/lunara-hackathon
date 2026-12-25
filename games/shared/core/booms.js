// Impact vocabulary: each damage type has its own layered explosion, muzzle flash and hit spark.
import * as THREE from 'three';
import { P } from './particles.js';
import { SWARM } from './particles.js';
import { rand, TAU, clamp } from './util.js';

const V = THREE.Vector3; const lum = c => Math.max(c[0], c[1], c[2]); const sc = (c, k) => [c[0] * k, c[1] * k, c[2] * k]; const mixW = (c, k) => { const m = lum(c), hot = c[0] === m && c[1] < m * .42 && c[2] < m * .42, g = hot ? m * .50 : m, b = hot ? m * .30 : m; return [c[0] + (m - c[0]) * k, c[1] + (g - c[1]) * k, c[2] + (b - c[2]) * k]; }; /* reds heat through orange, not pink */
const hexOf = c => { const m = lum(c) || 1; return new THREE.Color(c[0] / m, c[1] / m, c[2] / m); };
export { sc, mixW, hexOf };

export class Booms {
  constructor({ engine, fx, ps, sw, world, audio }) { Object.assign(this, { E: engine, fx, ps, sw, world, audio }); this.q = { low: .5, mid: .8, high: 1 }[engine.tierId] || .8; }
  n(k) { return Math.max(1, Math.round(k * this.q)); }
  floor(p, r) { return this.world ? p.y - this.world.height(p.x, p.z) < r * .7 : true; }
  /** kinds: he, plasma, ion, photon, crystal, nano, fire, emp, dirt, anti, sonic */
  go(kind, p, r = 3, c = [2.6, 1.2, .3], o = {}) { (this[kind] || this.he).call(this, p, r, c, o); }

  /** High explosive: flash, rolling fireball, black smoke, steel fragments, dirt collar. */
  he(p, r, c, { quiet, crater = .2, smoke = 1 } = {}) {
    const { ps, fx, E, world: w } = this, g = this.floor(p, r); ps.flare(p, r * 1.7, [4.4, 3.2, 1.6], .11); fx.ball(p, r * .34, .40 + r * .02, { style: 3, c0: [3.0, 1.55, .42], c1: [1.5, .32, .05], expand: r * .92, disp: .36 });
    ps.smoke(p, this.n((5 + r * 2.2) * smoke), { r: r * .4, up: 2 + r * .3, out: r * 1.6, life: 1.4 + r * .12, s0: r * .34, s1: r * 1.05, heat: 1.5, op: .62 }); ps.sparks(p, this.n(10 + r * 5), { speed: 11 + r * 4, life: .55 + r * .03, size: .07 + r * .015 });
    for (let i = this.n(5 + r); i--;) { const a = rand(TAU), v = rand(5, 12) + r; ps.put(p.x, p.y + .3, p.z, Math.cos(a) * v, rand(5, 13), Math.sin(a) * v, rand(.7, 1.3), .10 + r * .035, .08 + r * .03, .3, 22, [.10, .09, .08], [.05, .05, .05], P.shard, 0, .95, 1); }
    if (g) { const d = ps.dustCol || [.4, .35, .3]; fx.wall(p, r * .5, r * .6, r * .42, .6, { style: 1, c0: d, c1: sc(d, .6), expand: r * 2.0, sink: true, ground: true }); if (w) { if (crater) w.crater(p, r * .75, r * crater); w.stamp(p.x, p.z, r * 1.15, 0, .75); w.stamp(p.x, p.z, r * .5, 1, .7); } }
    fx.ring(p, r * 1.9, .34, { expand: true, c0: [1.8, 1.1, .5], c1: [.7, .25, .08], width: .3 }); E.pulse(p, 0xffa050, 30 + r * 30, r * 6 + 8, .4); if (r > 2.4) E.shock(p, .04 * r, Math.min(.09, .022 + .006 * r), .5); if (!quiet) this.audio?.play(r > 6 ? 'boomL' : r > 2.2 ? 'boom' : 'boomS', { p, v: clamp(.45 + r * .08, .4, 1.2) });
  }
  /** Beam-class burst: clean bright shell, ionised motes, glowing glass on the ground. */
  plasma(p, r, c, { quiet } = {}) {
    const { ps, fx, E, world: w } = this; ps.flare(p, r * 1.5, mixW(sc(c, 1.5), .5), .10); fx.ball(p, r * .3, .34, { style: 10, c0: mixW(sc(c, .5), .4), c1: sc(c, .35), expand: r * 1.0 }); fx.ring(p, r * 1.7, .42, { expand: true, c0: mixW(c, .3), c1: sc(c, .6), width: .22 });
    for (let i = this.n(12 + r * 5); i--;) { const a = rand(TAU), e = rand(-.2, 1.1), v = rand(3, 8) * (1 + r * .3); ps.put(p.x, p.y, p.z, Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(a) * Math.cos(e) * v, rand(.3, .75), .09 + r * .03, .02, 3.2, -1, mixW(sc(c, 1.3), .4), sc(c, .5), P.dot, .6); }
    if (this.floor(p, r) && w) { w.stamp(p.x, p.z, r * .8, 1, .85); w.stamp(p.x, p.z, r * .9, 0, .4); } E.pulse(p, hexOf(c), 26 + r * 24, r * 6 + 7, .34); if (r > 3) E.shock(p, .035 * r, .03, .4); if (!quiet) this.audio?.play(r > 3.5 ? 'boom' : 'boomS', { p, r: 1.35, v: .5 + r * .06 });
  }
  /** Electric discharge: forked arcs run out along the ground. */
  ion(p, r, c, { quiet } = {}) {
    const { ps, fx, E, world: w } = this, h = new V(), k = this.n(5 + r); for (let i = 0; i < k; i++) { const a = i / k * TAU + rand(.6), d = r * rand(.6, 1.15); h.set(p.x + Math.cos(a) * d, p.y, p.z + Math.sin(a) * d); if (w) h.y = w.height(h.x, h.z) + .15; fx.arcs.add(p, h, mixW(c, .25), { w: .10 + r * .02, life: rand(.16, .34), amp: 1.4 }); if (w && i % 2) w.stamp(h.x, h.z, .35, 1, .7); }
    fx.ball(p, r * .25, .26, { style: 2, c0: c, c1: sc(c, .5), expand: r * .8, disp: .1 }); ps.motes(p, this.n(8 + r * 3), { r: r * .4, h: r * .5, up: 3, out: 9, life: .4, size: .20 + r * .03, size1: .05, c0: mixW(c, .4), c1: c, cell: P.zap, drag: 4 }); ps.flare(p, r * 1.3, mixW(sc(c, 1.4), .5), .09); E.pulse(p, hexOf(c), 40 + r * 20, r * 6 + 8, .22); if (!quiet) this.audio?.play('arc', { p, v: .8 });
  }
  /** Light collapse: motes fall inward for a beat, then a nova. */
  photon(p, r, c, { quiet } = {}) {
    const { fx, sw, ps, E, world: w } = this, q = p.clone(); fx.ball(q, r * .16, .5, { style: 2, c0: mixW(sc(c, 1.2), .6), c1: c, expand: r * .5 }); sw.spawn(SWARM.nova, { pos: q, count: 900 + r * 500, dur: .8, rad: r * 1.5, aux: .8, size: .05 + r * .006, streak: 1.2, colors: [mixW(sc(c, .9), .5), sc(c, .8), sc(c, .4)] });
    fx.ring(q, r * 1.6, .55, { style: 8, c0: mixW(c, .4), c1: sc(c, .5), r0: r * .1 }); ps.flare(q, r * 2.0, mixW(sc(c, 1.2), .7), .16); E.shock(q, .05 * r, .05, .6); E.pulse(q, hexOf(c), 50 + r * 26, r * 7, .5); if (w && this.floor(p, r)) w.stamp(p.x, p.z, r * .7, 1, .6); if (!quiet) this.audio?.play('ionboom', { p, v: .9 });
  }
  /** Lattice shatter: plates and hex chips with a hard glassy ring. */
  crystal(p, r, c, { quiet } = {}) {
    const { fx, ps, E } = this; fx.ball(p, r * .5, .36, { style: 8, c0: c, c1: sc(c, .5), expand: r * 1.05, dens: 5 }); for (let i = this.n(10 + r * 6); i--;) { const a = rand(TAU), v = rand(3, 9) + r; ps.put(p.x, p.y, p.z, Math.cos(a) * v, rand(-1, 9), Math.sin(a) * v, rand(.5, 1.1), .16 + r * .03, .05, 1.4, 14, mixW(c, .35), sc(c, .4), i % 3 ? P.shard : P.hex, 0, 1); } ps.flare(p, r * 1.3, mixW(sc(c, 1.2), .6), .09); E.pulse(p, hexOf(c), 30 + r * 16, r * 5 + 8, .3); if (!quiet) this.audio?.play('crystal', { p, v: .8 });
  }
  /** Nanite decay: metal turns to drifting flakes. */
  nano(p, r, c, { quiet } = {}) { const { fx, ps, E } = this; fx.ball(p, r * .4, .7, { style: 9, c0: c, c1: sc(c, .4), expand: r }); ps.motes(p, this.n(16 + r * 8), { r: r * .7, h: r, up: 2.4, out: 3, life: 1.5, size: .15, size1: .04, c0: mixW(c, .2), c1: [c[2] * .7, c[0] * .5, c[1]], cell: P.moth, drag: 1.2 }); ps.motes(p, this.n(12 + r * 5), { r: r * .6, h: r * .8, up: 1.4, out: 4, life: 1.2, size: .10, size1: .02, c0: sc(c, .8), c1: sc(c, .3), cell: P.chip, grav: 3 }); E.pulse(p, hexOf(c), 24 + r * 12, r * 5 + 6, .5); if (!quiet) this.audio?.play('ionboom', { p, r: 1.4, v: .5 }); }
  /** Burning burst that keeps a flame crown. */
  fire(p, r, c, { quiet } = {}) { const { fx, ps, E, world: w } = this; fx.wall(p, r * .35, r * .5, r * 1.3, .8, { style: 3, c0: [2.8, 1.35, .3], c1: [1.7, .28, .04], expand: r, ground: true }); ps.smoke(p, this.n(4 + r), { r: r * .5, up: 4, out: r, life: 1.2, s0: r * .3, s1: r * .9, heat: 1.8, op: .5 }); ps.motes(p, this.n(14 + r * 5), { r: r * .7, h: r * .6, up: 7, out: 3, life: 1.2, size: .12, c0: [3.4, 1.7, .4], c1: [1.6, .2, .02], cell: P.ember }); if (w) { w.stamp(p.x, p.z, r, 1, .9); w.stamp(p.x, p.z, r, 0, .5); } E.pulse(p, 0xff7a30, 40 + r * 20, r * 6 + 6, .7); if (!quiet) this.audio?.play('boomS', { p, r: .7, v: .8 }); }
  /** Electromagnetic pulse: hex front, dead air. */
  emp(p, r, c, { quiet } = {}) { const { fx, E } = this; fx.ring(p, r * 1.1, .8, { style: 2, expand: true, c0: mixW(c, .2), c1: sc(c, .4), width: .55 }); fx.ball(p, r * .2, .7, { style: 1, c0: sc(c, .8), c1: sc(c, .3), expand: r, dens: 7 }); this.ion(p, r * .6, c, { quiet: true }); E.fx.ca = Math.max(E.fx.ca, .5); E.shock(p, .05 * r, .03, .6); if (!quiet) this.audio?.play('emp', { p, v: .9 }); }
  /** Earth thrown by a kinetic blow. */
  dirt(p, r, c, { quiet, crater = .24 } = {}) { const { fx, ps, E, world: w } = this, d = ps.dustCol || [.4, .35, .3]; fx.wall(p, r * .3, r * .7, r * 1.0, .75, { style: 1, c0: d, c1: sc(d, .6), expand: r * 1.7, ground: true, sink: true }); ps.dust(p, this.n(12 + r * 4), { r: r * .5, out: r * 2.6, up: 5, s0: r * .3, s1: r * 1.1, life: 1.5, op: .5 }); fx.ring(p, r * 1.5, .9, { style: 3, c0: [1.6, .7, .2], c1: d }); if (w) { if (crater) w.crater(p, r * .8, r * crater); w.chunks(p, this.n(6 + r * 2), .12 + r * .05, 7 + r, null, r * .5); w.stamp(p.x, p.z, r, 0, .4); } E.shock(p, .045 * r, .05, .45); if (!quiet) this.audio?.play(r > 4 ? 'boom' : 'hitheavy', { p, r: .8 }); }
  /** Matter annihilation: the picture inverts for a frame and space snaps shut. */
  anti(p, r, c, { quiet } = {}) { const { fx, sw, ps, E, world: w } = this, q = p.clone(); fx.ball(q, r * 1.0, .30, { style: 4, c0: c, c1: sc(c, .5), expand: .1 }); sw.spawn(SWARM.nova, { pos: q, count: 700 + r * 300, dur: .7, rad: r * 1.7, aux: .25, size: .06, streak: 2.2, colors: [[1.2, 1.2, 1.4], c, sc(c, .5)] }); fx.ring(q, r * 2, .5, { expand: true, c0: [1.6, 1.6, 2], c1: c, width: .12 }); ps.flare(q, r * 2.2, [2.4, 2.4, 3], .12); E.fx.invert = Math.max(E.fx.invert, .35); E.shock(q, .06 * r, -.06, .5); E.pulse(q, hexOf(c), 60 + r * 20, r * 7, .3); if (w && this.floor(p, r)) { w.stamp(p.x, p.z, r, 0, .8); w.crater(p, r * .7, r * .16); } if (!quiet) this.audio?.play('ionboom', { p, r: .7 }); }
  /** Shock of a body breaking the sound barrier. */
  sonic(p, r, c, { dir, quiet } = {}) { const { fx, ps, E } = this; if (dir) for (let i = 0; i < 3; i++) fx.ring(p.clone().addScaledVector(dir, -i * r * .22), r * (1 - i * .2), .34 + i * .05, { expand: true, flat: true, dir, c0: mixW(sc(c, .7), .6), c1: sc(c, .3), width: .16, lift: 0 }); fx.ball(p, r * .2, .34, { style: 10, c0: mixW(sc(c, .8), .5), c1: sc(c, .4), expand: r * 1.15 }); ps.motes(p, this.n(8 + r * 2), { r: r * .4, h: r * .4, up: .4, out: 8, life: .5, size: r * .10, size1: r * .24, c0: [.20, .21, .22], c1: [.05, .05, .06], cell: P.smokeA, drag: 3, op: .5 }); E.shock(p, .04 * r, .055, .4); if (!quiet) this.audio?.play('boomS', { p, r: 1.7, v: .7 }); }

  /** Muzzle flash by weapon family. */
  muzzle(kind, p, d, c, k = 1) {
    const { ps, E } = this, q = new V().copy(p).addScaledVector(d, .3 * k); if (kind === 'shell') { ps.flare(q, 1.1 * k, [3.6, 2.4, 1.0], .06); ps.put(q.x, q.y, q.z, d.x * 10, d.y * 10, d.z * 10, .07, .55 * k, .2 * k, 0, 0, [3.6, 2.0, .7], [2, .7, .1], P.dot, 2.2); if (Math.random() < .6) ps.smoke(q, 1, { r: .1, up: .8, out: .5, life: .8, s0: .25 * k, s1: .9 * k, op: .3, vx: d.x * 3, vz: d.z * 3 }); E.pulse(q, 0xffb060, 26 * k, 11, .08); }
    else if (kind === 'beam') { ps.flare(q, 1.25 * k, mixW(sc(c, 1.3), .5), .08); ps.put(q.x, q.y, q.z, 0, 0, 0, .12, .3 * k, .9 * k, 0, 0, c, sc(c, .3), P.ring); for (let i = 0; i < 3; i++) ps.put(q.x, q.y, q.z, d.x * 7 + rand(-3, 3), rand(-2, 3), d.z * 7 + rand(-3, 3), .22, .10 * k, .02, 4, 0, mixW(c, .4), c, P.dot, .8); E.pulse(q, hexOf(c), 24 * k, 11, .10); }
    else if (kind === 'rail') { ps.flare(q, 1.9 * k, mixW(sc(c, 1.3), .5), .10); for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1; ps.put(q.x, q.y, q.z, d.z * s * rand(5, 12) - d.x * 3, rand(-1, 3), -d.x * s * rand(5, 12) - d.z * 3, .25, .14 * k, .05, 5, 0, mixW(c, .3), c, P.zap); } ps.smoke(q, this.n(3), { r: .2, up: .7, out: 1.4, life: .9, s0: .3 * k, s1: 1.2 * k, op: .3 }); E.pulse(q, hexOf(c), 44 * k, 14, .14); }
    else if (kind === 'missile') { ps.smoke(q, 2, { r: .15, up: 1, out: 1.2, life: 1, s0: .3 * k, s1: 1.3 * k, heat: 1.2, op: .45, vx: -d.x * 4, vz: -d.z * 4 }); ps.flare(q, .9 * k, [3, 1.7, .6], .07); }
  }
  /** Hit spark by material: armour, energy, rock or shield. */
  spark(kind, p, d, c = [2.6, 1.5, .5], k = 1) {
    const { ps, E } = this; if (kind === 'armor') { ps.sparks(p, this.n(5 * k), { dir: d ? { x: -d.x * .6, y: .5, z: -d.z * .6 } : null, spread: .8, speed: 11, life: .32, size: .06 * Math.sqrt(k), c0: [3.4, 2.2, .9], c1: [1.5, .4, .08] }); ps.flare(p, .65 * Math.sqrt(k), mixW(c, .5), .07); }
    else if (kind === 'energy') { ps.flare(p, .95 * Math.sqrt(k), mixW(sc(c, 1.2), .4), .09); for (let i = this.n(4 * k); i--;) ps.put(p.x, p.y, p.z, rand(-7, 7), rand(0, 7), rand(-7, 7), rand(.15, .35), .09, .02, 5, 0, mixW(c, .3), sc(c, .5), P.dot, .9); }
    else if (kind === 'rock') { const o = ps.dustCol || [.4, .35, .3]; ps.dust(p, this.n(3 * k), { r: .15, out: 2.4, up: 2, life: .8, s0: .25, s1: .9, op: .4 }); for (let i = this.n(3 * k); i--;) ps.put(p.x, p.y, p.z, rand(-5, 5), rand(2, 8), rand(-5, 5), .7, .09, .07, .4, 20, sc(o, .6), sc(o, .4), P.shard, 0, .95, 1); if (c) ps.flare(p, .5 * Math.sqrt(k), sc(c, .8), .06); }
    else if (kind === 'shield') { ps.put(p.x, p.y, p.z, 0, 0, 0, .22, .4 * k, 1.5 * k, 0, 0, c, sc(c, .2), P.hex); ps.flare(p, .8 * k, mixW(c, .4), .08); for (let i = this.n(3); i--;) ps.put(p.x, p.y, p.z, rand(-5, 5), rand(-1, 5), rand(-5, 5), .3, .12, .04, 4, 0, c, sc(c, .4), P.hex); }
    else if (kind === 'cut') { ps.sparks(p, this.n(9 * k), { dir: d, spread: .45, speed: 19, life: .30, size: .07, c0: mixW(sc(c, 1.3), .5), c1: sc(c, .5), grav: 10 }); ps.flare(p, 1.2 * Math.sqrt(k), mixW(sc(c, 1.2), .5), .08); }
    if (k > 1.6 && c) E.pulse(p, hexOf(c), 16 * k, 9, .12);
  }
}
