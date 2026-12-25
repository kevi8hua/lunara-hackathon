// The machine as an opponent: hit volumes, shield, breakable parts, attack scripts, kneeling, crushing and the fall.
import * as THREE from 'three';
import { Walker } from './walker.js';
import { Shield } from './shield.js';
import { BN } from './colossi.js';
import { LINE, START } from './field.js';
import { Flow, wait, until } from '../shared/core/flow.js';
import { P, SWARM } from '../shared/core/particles.js';
import { sc, mixW } from '../shared/core/booms.js';
import { clamp, damp, lerp, rand, randInt, pick, chance, smooth, easeInOut, wrapAngle, TAU } from '../shared/core/util.js';

const V = THREE.Vector3, M = THREE.Matrix4, Q = THREE.Quaternion, UP = new V(0, 1, 0);
const A = new V(), B = new V(), D = new V(), O = new V(), C = new V(), T1 = new V(), T2 = new V();
/** Damage families: against the shield, against a part, against plain armour. */
export const TYPES = { kin: [1, 1, .10], ap: [.8, 1.3, .12], rail: [1, 1.2, .12], he: [.9, 1, .12], small: [.48, .46, .03], beam: [1.5, 1, .10], rocket: [.8, 1.25, .12], blast: [.8, 1, .06], burn: [.6, 1, .05] };

/* ---------- ray tests in bone space; t runs 0..1 along a->b ---------- */
function raySphere(a, b, x, y, z, r) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, ox = a.x - x, oy = a.y - y, oz = a.z - z, k = dx * dx + dy * dy + dz * dz, q = ox * dx + oy * dy + oz * dz, c = ox * ox + oy * oy + oz * oz - r * r; if (c <= 0) return 0; const h = q * q - k * c; if (h < 0 || k < 1e-9) return null; const t = (-q - Math.sqrt(h)) / k; return t >= 0 && t <= 1 ? t : null; }
function rayBox(a, b, x, y, z, hx, hy, hz) { let lo = 0, hi = 1; for (const [o, d, c, h] of [[a.x, b.x - a.x, x, hx], [a.y, b.y - a.y, y, hy], [a.z, b.z - a.z, z, hz]]) { if (Math.abs(d) < 1e-9) { if (Math.abs(o - c) > h) return null; continue; } let t0 = (c - h - o) / d, t1 = (c + h - o) / d; if (t0 > t1) [t0, t1] = [t1, t0]; if (t0 > lo) lo = t0; if (t1 < hi) hi = t1; if (lo > hi) return null; } return lo; }
function rayCapsule(a, b, x0, y0, z0, x1, y1, z1, r) {
  const L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); if (L < 1e-6) return null; const rx = (b.x - a.x) / L, ry = (b.y - a.y) / L, rz = (b.z - a.z) / L, bx = x1 - x0, by = y1 - y0, bz = z1 - z0, ox = a.x - x0, oy = a.y - y0, oz = a.z - z0;
  const bb = bx * bx + by * by + bz * bz, bd = bx * rx + by * ry + bz * rz, bo = bx * ox + by * oy + bz * oz, od = rx * ox + ry * oy + rz * oz, oo = ox * ox + oy * oy + oz * oz; const s0 = clamp(bo / bb, 0, 1); if (Math.hypot(ox - bx * s0, oy - by * s0, oz - bz * s0) <= r) return 0;
  const k = bb - bd * bd, h0 = bb * od - bo * bd, c0 = bb * oo - bo * bo - r * r * bb; let h = h0 * h0 - k * c0; if (h < 0) return null; let t = k > 1e-6 ? (-h0 - Math.sqrt(h)) / k : -1, y = bo + t * bd; if (k > 1e-6 && y > 0 && y < bb) return t >= 0 && t <= L ? t / L : null;
  const ex = y <= 0 ? ox : a.x - x1, ey = y <= 0 ? oy : a.y - y1, ez = y <= 0 ? oz : a.z - z1, q = rx * ex + ry * ey + rz * ez; h = q * q - (ex * ex + ey * ey + ez * ez - r * r); if (h < 0) return null; t = -q - Math.sqrt(h); return t >= 0 && t <= L ? t / L : null;
}
const hitVol = (v, a, b, pad) => { const n = v.n; return v.k === 's' ? raySphere(a, b, n[0], n[1], n[2], n[3] + pad) : v.k === 'b' ? rayBox(a, b, n[0], n[1], n[2], n[3] + pad, n[4] + pad, n[5] + pad) : rayCapsule(a, b, n[0], n[1], n[2], n[3], n[4], n[5], n[6] + pad); };
const midVol = (v, o) => { const n = v.n; return v.k === 'c' ? o.set((n[0] + n[3]) / 2, (n[1] + n[4]) / 2, (n[2] + n[5]) / 2) : o.set(n[0], n[1], n[2]); };

/** Rigid wreckage: a part that has torn loose and falls at true scale. */
class Loose {
  constructor(T, p, v, w) { this.T = T; this.part = p; this.meshes = [p.w.mesh, p.w.spin].filter(Boolean); const g = p.w.mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); this.c = g.boundingSphere.center.clone(); this.r = Math.min(9, g.boundingSphere.radius * .45); this.p = this.c.clone().applyMatrix4(p.w.mesh.matrix); this.q = new Q().setFromRotationMatrix(p.w.mesh.matrix); this.v = v; this.w = w; this.rest = false; this.t = 0; p.w.loose = true; }
  update(dt) {
    this.t += dt; if (this.rest) return; const W = this.T.W; this.v.y -= 11 * dt; this.p.addScaledVector(this.v, dt); const a = this.w.length(); if (a > 1e-4) this.q.premultiply(_dq.setFromAxisAngle(T1.copy(this.w).divideScalar(a), a * dt)); const g = W.field.height(this.p.x, this.p.z);
    if (this.p.y < g + this.r * .55) { this.p.y = g + this.r * .55; const k = -this.v.y; if (k > 5) { W.booms.dirt(T1.set(this.p.x, g + .4, this.p.z), Math.min(9, this.r * 1.3), [1, .6, .3], { quiet: true, crater: .16 }); W.sound('crumble', this.p, { v: 1.1 }); W.quake(this.p, .5); this.v.set(this.v.x * .4, k * .16, this.v.z * .4); this.w.multiplyScalar(.45); } else { this.rest = true; W.fires.push({ p: this.p.clone(), k: Math.min(1, this.r / 5), t: 40 }); } }
    _mm.compose(this.p, this.q, _s1).multiply(_m2.makeTranslation(-this.c.x, -this.c.y, -this.c.z)); for (const m of this.meshes) { m.matrix.copy(_mm); m.matrixWorldNeedsUpdate = true; }
  }
}
const _dq = new Q(), _mm = new M(), _m2 = new M(), _s1 = new V(1, 1, 1);

export const BEAMC = { matins: [[1.3, 2.7, 2.9], [.22, .95, 1.15]], cathedral: [[2.0, 1.6, 3.5], [.55, .30, 2.3]] };
/** Hit points in the machine tables are relative; these set how long a fight lasts. */
const TOUGH = { shield: 3.9, part: 2.6, knee: 3.0, core: 8.2 };
const FALL = { matins: 'side', anvil: 'sink', cathedral: 'forward' };

export class Titan {
  /** o: hp, shield, dmg, pace (shorter gaps), charge, speed, passive */
  constructor(W, id, o = {}) {
    this.W = W; this.id = id; this.o = o = { hp: 1, shield: 1, dmg: 1, pace: 1, speed: 1, ...o }; const w = this.w = new Walker(W.E, id), D_ = this.D = w.D; w.H = (x, z) => W.field.height(x, z); w.speed = o.speed; w.onStep = (p, l, slam) => this.footfall(p, l, slam);
    this.sh = new Shield(W.E, D_.shield); this.shMax = this.shHp = D_.shield.hp * o.shield * TOUGH.shield; this.shT = 0; this.shCalm = 0;
    const HK = d => o.hp * (d.core ? TOUGH.core : d.knee !== undefined ? TOUGH.knee : TOUGH.part); this.parts = D_.parts.map(d => ({ id: d.id, def: d, hp: d.hp * HK(d), max: d.hp * HK(d), alive: true, w: w.parts[d.id], mark: 0, hurtT: 9 })); this.by = Object.fromEntries(this.parts.map(p => [p.id, p])); this.core = this.by.core || this.by.bell;
    this.vols = [...this.parts.flatMap(p => p.def.vol.map(v => ({ b: p.def.b, k: v[0], n: v.slice(1), part: p }))), ...D_.vol.map(v => ({ b: v[0], k: v[1], n: v.slice(2), part: null }))]; this.inv = {}; this.frame = 0;
    this.loose = []; this.dead = false; this.gone = false; this.busy = null; this.cd = {}; this.t = 0; this.vent = 0; this.rage = false; this.immobile = false; this.limp = 1; this.siege = false; this.flow = null; this.bloom = 0; this.lastPost = null; this.coilHit = 0; this.hornHit = 0; this.bellHit = 0; this.liftHit = 0; this.wrathN = 0; this.kneelT = 0; this.stunT = 0; this.puff = 0; this.charge = 0; this.look = new V();
  }
  place(x, z, yaw = 0) { this.w.place(x, z, yaw); this.w.goal.set(x * .4, 0, 1e4); this.w.walk = true; this.flow = this.o.passive ? null : new Flow(this.brain()); this.tick(0); return this; }
  dispose() { this.stopFx(); this.w.dispose(); this.sh.dispose(); }
  get pos() { return this.w.pos; }
  get dist() { return Math.max(0, LINE - this.w.pos.z); }
  get coreK() { return clamp(this.core.hp / this.core.max, 0, 1); }
  get shieldK() { return clamp(this.shHp / this.shMax, 0, 1); }
  get coils() { return this.parts.filter(p => p.def.on === 'beam' && p.alive); }
  get emitters() { return this.parts.filter(p => p.def.emit && p.alive); }
  get guards() { return this.parts.filter(p => p.def.guard && p.alive); }
  get exposed() { return !this.sh.on && (!this.guards.length || this.w.open > .4); }
  get(id) { const p = this.by[id]; return p && p.alive ? p : null; }
  center(p, o = new V()) { const v = p.def.vol, a = { k: v[0][0], n: v[0].slice(1) }; if (p.w.loose) return o.copy(p.w.mesh.geometry.boundingSphere.center).applyMatrix4(p.w.mesh.matrix); return midVol(a, o).applyMatrix4(this.w.w[p.def.b]); }
  at(q, o = new V()) { return this.w.at(q[0], q[1], q[2], q[3], o); }
  chest(o = new V()) { return this.w.at(BN.hull, 0, 7 * this.D.scale, 0, o); }

  /* ---------- being shot at ---------- */
  _inv(b) { let e = this.inv[b]; if (!e) e = this.inv[b] = { f: -1, m: new M() }; if (e.f !== this.frame) { e.m.copy(this.w.w[b]).invert(); e.f = this.frame; } return e.m; }
  /** First armour or part along a segment. */
  trace(a, b, pad = 0, skip) {
    if (this.gone) return null; const c = O.copy(this.w.pos); c.y += this.D.height * .5; if (raySphere(a, b, c.x, c.y, c.z, this.D.height * .72 + pad) === null) return null; let bt = 2, best = null; for (const v of this.vols) { if (v.part && (!v.part.alive && !v.part.def.knee || v.part.w.loose)) continue; if (skip && v.part && skip.has(v.part)) continue; const m = this._inv(v.b), t = hitVol(v, A.copy(a).applyMatrix4(m), B.copy(b).applyMatrix4(m), pad); if (t !== null && (t < bt || (t === bt && v.part && !best.part))) { bt = t; best = v; } }
    if (!best) return null; const p = best.part; return { t: bt, p: a.clone().lerp(b, bt), kind: p && p.alive ? 'part' : 'body', part: p && p.alive ? p : null };
  }
  _guardOf(p, at) { let g = null, d = 1e9; for (const q of this.guards) { if (q.def.guard !== p.id) continue; const k = at ? this.center(q, C).distanceTo(at) : 0; if (k < d) { d = k; g = q; } } return g; }
  /** Returns damage really dealt. o: type, p, by, mult, top */
  hurt(part, dmg, o = {}) {
    if (this.dead || !part || !part.alive) return 0; const ty = TYPES[o.type] || TYPES.kin; if (part.def.core && this.w.open < .35) { const g = this._guardOf(part, o.p); if (g) part = g; } if (part.def.shell) { let c = null, d = 1e9; for (const q of this.coils) { const k = o.p ? this.center(q, C).distanceTo(o.p) : 0; if (k < d) { d = k; c = q; } } if (!c) return this.chip(dmg, o); dmg *= .4; part = c; }
    let k = ty[1] * (o.mult ?? 1) * (part.mark > 0 ? 1.4 : 1) * this.W.share(o.by); if (o.top && part.def.top) k *= 1.6; if (part.def.on === 'beam' && this.vent > 0) k *= 1.35; if (part.def.core) k *= this.W.mods.core; k *= this.W.mods.part; const d = Math.min(part.hp, dmg * k); part.hp -= d; part.hurtT = 0; part.w.u.hit.value = Math.min(1, part.w.u.hit.value + .25 + d / 400);
    if (part.def.on === 'beam') this.coilHit += d; if (part.id === 'organ') this.hornHit += d; if (part.def.core && this.id === 'matins') { this.bellHit += d; if (d > 60) { this.W.sound('clang', this.center(part, C), { v: .9 }); this.w.bellV += .4 * Math.sign(this.w.bellV || 1); } } if (part.def.knee !== undefined) this.liftHit += d; this.W.tally(d, o.by); if (part.hp <= .5) this.wreck(part, o); return d;
  }
  /** Fire on bare armour: a fraction still reaches the core. */
  chip(dmg, o = {}) { if (this.dead) return 0; const ty = TYPES[o.type] || TYPES.kin, c = this.core, d = Math.min(c.hp - 1, dmg * ty[2] * (o.mult ?? 1) * this.W.share(o.by)); if (d <= 0) return 0; c.hp -= d; this.W.tally(d, o.by); return d; }
  hurtShield(dmg, p, o = {}) {
    if (this.dead) return 0; const ty = TYPES[o.type] || TYPES.kin, d = Math.min(this.shHp, dmg * ty[0] * (o.mult ?? 1) * this.W.mods.shield * this.W.share(o.by)); this.shHp -= d; this.shCalm = 0; if (p) this.sh.hit(p); this.W.tally(d, o.by); if (this.shHp <= 0 && this.sh.want) this.dropShield(); return d;
  }
  dropShield() {
    const W = this.W, c = this.sh.mesh.position.clone(), r = this.sh.r, C0 = this.D.shield.c0; this.sh.want = 0; this.shHp = 0; const n = this.emitters.length; this.shT = n ? (n > 1 ? 30 : 46) * (this.o.reshield ?? 1) : 1e9; W.sound('shieldbreak', c, { v: 1.3, r: .55 }); W.sound('glass', c, { v: 1 }); W.sound('ionboom', c, { v: 1.2, r: .5 }); W.sw.spawn(SWARM.shell, { pos: c, count: 2600, dur: 1.5, rad: r * 1.12, aux: .3, size: .55, streak: 2.0, colors: [sc(C0, 1.6), sc(C0, .9), sc(C0, .4)] });
    for (let i = 0; i < W.n(90); i++) { D.randomDirection(); if (D.y < -.1) D.y *= -1; W.ps.put(c.x + D.x * r, c.y + D.y * r, c.z + D.z * r, D.x * rand(2, 14), D.y * rand(0, 10), D.z * rand(2, 14), rand(1.2, 3), rand(.6, 1.5), .2, .4, 7, sc(C0, 1.5), sc(C0, .4), i % 3 ? P.shard : P.hex, 0, 1); } W.fx.ring(T1.set(c.x, W.field.height(c.x, c.z) + 1, c.z), r * 2.4, 1.3, { expand: true, c0: sc(C0, 1.4), c1: sc(C0, .4), width: .16 }); W.E.shock(c, .16, .05, .9); W.emit('shield', { up: false }); W.cp(2); this.stagger(3.4);
  }
  raiseShield(k) { if (this.dead) return; this.sh.want = 1; this.shHp = Math.max(this.shHp, this.shMax * k); this.shT = 0; this.W.sound('shieldup', this.pos, { v: 1.3, r: .45 }); this.W.emit('shield', { up: true }); }
  /** Blast around a point: every part whose volume is within reach takes a share. */
  splash(p, r, dmg, o = {}) {
    if (this.dead || this.sh.on && this.inside(p) === false) return 0; let sum = 0; for (const q of this.parts) { if (!q.alive || q === o.skip || q.def.shell) continue; if (q.def.core && this.w.open < .35 && this._guardOf(q)) continue; const d = Math.max(0, this.center(q, C).distanceTo(p) - this._rad(q)); if (d < r) sum += this.hurt(q, dmg * (1 - d / r) * .7, o); } return sum;
  }
  _rad(q) { const v = q.def.vol[0]; return v[0] === 'b' ? Math.max(v[4], v[5]) * .7 : v[v.length - 1] + (v[0] === 'c' ? Math.hypot(v[4] - v[1], v[5] - v[2], v[6] - v[3]) * .3 : 0); }
  inside(p) { return this.sh.mesh.position.distanceTo(p) < this.sh.r + .5; }

  /* ---------- losing parts ---------- */
  wreck(p, o = {}) {
    const W = this.W, c = this.center(p), d = p.def; p.alive = false; p.hp = 0; if (d.core) { this.die(c); return; } W.emit('part', { part: p, by: o.by }); W.cp(d.knee !== undefined ? 3 : 2); W.stats.parts++; W.hush(.32, .5);
    if (d.knee !== undefined) { p.w.u.tint.value.setRGB(0, 0, 0); p.w.u.wear.value = 1; p.w.u.heat.value = .9; p.w.u.glowK.value = 0; W.booms.he(c, 9, null, { crater: 0 }); W.sound('groan', c, { v: 1.4 }); for (let i = 0; i < 3; i++) W.later(rand(.1, .7), () => W.booms.ion(this.center(p), 5, [1.4, 1.2, 2.4], { quiet: true })); this.kneel(d.knee); return; }
    W.booms.he(c, d.guard ? 10 : 9, null, { crater: 0 }); W.sound('crumble', c, { v: 1.1 }); this.chunks(c, 16); const out = T2.copy(c).sub(this.chest(T1)).setY(0).normalize(); this.throw(p, out.multiplyScalar(rand(5, 10)).setY(rand(3, 9)).clone());
    if (d.emit) { W.booms.emp(c, 14, sc(this.D.shield.c0, 1.6)); if (!this.emitters.length) { this.shT = 1e9; W.emit('emit', {}); if (this.sh.on) this.hurtShield(this.shMax * .35, c, {}); } else if (this.shT) this.shT += 14; }
    if (d.on === 'beam') { W.booms.ion(c, 11, BEAMC[this.id]?.[0] || [1.5, 1.3, 2.8]); if (!this.coils.length) this.dropArm(); } if (d.id === 'organ') W.sound('hornfail', c, { v: 1.2 }); if (d.guard && !this.guards.length) W.emit('bare', {}); if (d.id === 'rotary' || d.id === 'bombard') this.stagger(2.4);
  }
  throw(p, v) { this.loose.push(new Loose(this, p, v, new V(rand(-1, 1), rand(-.6, .6), rand(-1, 1)))); }
  dropArm() { const p = this.by.beam; if (!p || !p.alive) return; p.alive = false; const c = this.center(p), W = this.W; W.booms.plasma(c, 14, BEAMC[this.id][0]); W.booms.he(c, 12, null, { crater: 0 }); W.sound('groan', c, { v: 1.5 }); this.throw(p, new V(rand(-3, 3), 1, 5)); W.emit('part', { part: p, arm: true }); W.cp(3); this.stagger(4.2); }
  chunks(c, n) { for (let i = 0; i < this.W.n(n); i++) this.W.ps.put(c.x + rand(-3, 3), c.y + rand(-3, 3), c.z + rand(-3, 3), rand(-13, 13), rand(-2, 16), rand(-13, 13), rand(2, 4.4), rand(.5, 1.5), .4, .12, 11, [.20, .17, .15], [.08, .07, .06], P.shard, 0, 1, 1); }

  /* ---------- posture ---------- */
  stagger(sec) { if (this.dead || this.kneelT > 0) return; this.cancel(); this.stunT = Math.max(this.stunT, sec); this.w.walk = false; this.W.sound('groan', this.pos, { v: 1.1 }); this.W.emit('stagger', { t: sec }); this.flow = this.o.passive ? null : new Flow(this.recover(sec)); }
  *recover(sec) { let t = 0; yield dt => { t += dt; const k = Math.sin(Math.min(1, t / sec) * Math.PI); this.w.pitch = -.10 * k * Math.sin(t * 2.2 + 1); this.w.headPitch = .35 * k; this.w.crouch = Math.max(this.w.crouch, .10 * k); return t >= sec; }; this.w.pitch = 0; this.w.headPitch = 0; this.w.crouch = this.immobile ? .8 : 0; this.stunT = 0; yield* this.brain(1.2); }
  kneel(i) {
    const W = this.W, n = this.w.legs.length, broken = this.parts.filter(p => p.def.knee !== undefined && !p.alive).length; this.cancel(); this.limp *= n > 2 ? .80 : .62; W.emit('kneel', { leg: i, all: broken === n }); W.sound('collapse', this.pos, { v: .9, r: 1.25 }); if (broken === n) this.immobile = true; this.flow = this.o.passive ? null : new Flow(this.kneeling(i, n > 2 ? .42 : .92)); if (this.o.passive) { this.w.legs[i].kneel = 1; this.w.crouch = n > 2 ? .4 : .9; }
  }
  *kneeling(i, deep) {
    const w = this.w, l = w.legs[i], T = 11 * (this.W.mods.kneel ?? 1); this.kneelT = T; w.walk = false; if (this.guards.length || this.D.rig.doorL) w.openT = 1; yield until(() => w.legs.every(q => q.planted), 2.2); let t = 0, hit = false; yield dt => { t += dt; const k = Math.pow(Math.min(1, t / 1.15), 2); w.crouch = deep * k; l.kneel = k; w.pitch = .13 * k; if (k >= 1 && !hit) { hit = true; this.footfall(l.p, l, 1); this.W.quake(this.pos, 1.3); } return t > 1.4; };
    yield dt => (this.kneelT -= dt) <= 0; if (this.immobile) { this.kneelT = 0; w.pitch = 0; w.openT = this.guards.length ? 0 : 1; yield* this.brain(2); return; } t = 0; this.W.sound('groan', this.pos, { v: 1.2, r: .8 }); yield dt => { t += dt; const k = 1 - smooth(t / 2.6); w.crouch = deep * k; l.kneel = k; w.pitch = .13 * k; return t > 2.6; }; l.kneel = 0; this.kneelT = 0; w.openT = 0; w.crouch = 0; yield* this.brain(1);
  }
  footfall(p, l, slam) {
    const W = this.W, R = 7.5 * this.D.scale * (this.w.legs.length > 2 ? .8 : 1); for (const s of W.field.solids.slice()) if (Math.hypot(s.x - p.x, s.z - p.z) < R + s.r * .5) W.field.hurt(s, 5000, p); W.field.crater(p, R * .95, .85); W.field.stamp(p.x, p.z, R * .85, 2, .9, this.w.yaw, 2, R * 1.2); W.field.stamp(p.x, p.z, R * 1.5, 0, .22); const q = T1.set(p.x, p.y + .6, p.z), dc = W.ps.dustCol; W.fx.wall(q, R * .7, R * .9, R * .5, 1.5, { style: 1, c0: dc, c1: sc(dc, .6), expand: R * 2.6, ground: true, sink: true }); W.ps.dust(q, W.n(slam ? 46 : 26), { r: R * .9, out: R * 1.7, up: 4, s0: 2.6, s1: slam ? 12 : 8, life: 3.4, op: .42 }); W.field.chunks(q, W.n(slam ? 14 : 7), .8, 9, null, R * .8);
    W.sound('titanstep', p, { v: slam ? 1.5 : 1.15, r: this.id === 'anvil' ? .9 : 1 }); W.quake(p, slam ? 1.9 : 1); for (let i = 0; i < W.n(8); i++) { const c = this.chest(T2); W.ps.put(c.x + rand(-9, 9), c.y + rand(4, 12), c.z + rand(-9, 9), rand(-1, 1), rand(-1, 0), rand(-1, 1), rand(2, 3.5), rand(.8, 1.6), 3.4, .3, 1.6, [.20, .18, .17], [.09, .08, .08], P.smokeB, 0, .3); } this.stompHit && slam && this.stompHit(p);
  }

  /* ---------- thinking ---------- */
  aimPost(kind) { const W = this.W, L = W.living(); if (!L.length) return null; const o = L.map(p => { let k = p === W.me ? (this.o.focus ?? 1.5) : 1; if (p.id === 'trench') k *= L.length > 1 ? .12 : 1; if (p === this.lastPost) k *= .45; if (kind === 'beam' && p.hp < 420) k *= 1.2; return [p, k]; }); let s = rand(o.reduce((a, b) => a + b[1], 0)); for (const [p, k] of o) if ((s -= k) <= 0) return this.lastPost = p; return this.lastPost = o[0][0]; }
  gap() { return (this.rage ? 2.6 : 4.4) / this.o.pace; }
  menu() {
    const m = []; const add = (id, k, cd) => { if ((this.cd[id] ?? 0) <= this.t) m.push([id, k, cd]); }; const near = this.dist < 120;
    if (this.id === 'matins') { if (this.coils.length) add('beam', 3, 15); if (this.get('candle')) add('mortar', 3, 9); add('toll', 2.4, 17); add('call', 1.6, 42); }
    else if (this.id === 'anvil') { if (this.get('bombard')) add('bombard', 3, 18); if (this.D.mortars.some(q => this.get(q[4]))) add('mortar', 3, 12); add('sortie', 2.8, 32); add('tremor', near ? 2.2 : .9, 26); }
    else { if (this.coils.length) add('beam', 3.2, 14); if (this.D.mortars.some(q => this.get(q[4]))) add('mortar', 2.6, 10); if (this.get('rotary')) add('rotary', 2.8, 11); if (this.get('organ')) add('horn', 2.2, 38); else add('call', 1.4, 44); }
    return m;
  }
  *brain(first) {
    yield wait(first ?? this.o.first ?? 5); while (!this.dead) {
      if (!this.W.living().length) { this.w.walk = false; yield wait(1); continue; } this.w.walk = !this.immobile; if (this.id === 'cathedral' && this.coils.length && ((this.coreK < .55 && this.wrathN < 1) || (this.coreK < .24 && this.wrathN < 2))) { this.wrathN++; yield* this.wrath(); yield wait(3); continue; }
      if (this.dist < 26 && !this.immobile) { this.siege = true; const r = yield* this.crush(); if (r) { yield wait(this.gap() * .8); continue; } }
      const m = this.menu(); if (!m.length) { yield wait(.8); continue; } let s = rand(m.reduce((a, b) => a + b[1], 0)), a = m[0]; for (const q of m) if ((s -= q[1]) <= 0) { a = q; break; } this.cd[a[0]] = this.t + a[2] / this.o.pace; this.busy = a[0]; yield* this[a[0]](); this.busy = null; this.w.walk = !this.immobile; yield wait(this.gap());
    }
  }
  cancel() { this.stopFx(); this.busy = null; this.w.gun.R.ty = this.w.gun.L.ty = null; this.charge = 0; this.vent = Math.max(this.vent, 0); if (!this.kneelT) this.w.openT = this.guards.length ? 0 : this.D.rig.doorL && this.id !== 'matins' ? 1 : 0; this.W.emit('cancel', {}); for (const p of this.W.posts) p.mark = null; }
  stopFx() { for (const f of this.fxs || []) { try { f.stop ? f.stop(.25) : f.free && f.free(); } catch { /* already gone */ } } this.fxs = []; }
  keep(...f) { for (const q of f) if (q) (this.fxs ||= []).push(q); return f[0]; }
  /** Turn an arm so that its muzzle bears on a point. */
  bear(side, p) { const G = this.w.gun[side], b = this.w.at(BN[side === 'R' ? 'gunR' : 'gunL'], 0, 0, 0, T1), dx = p.x - b.x, dy = p.y - b.y, dz = p.z - b.z; G.ty = Math.atan2(dx, dz); G.tp = Math.atan2(dy, Math.hypot(dx, dz)); }

  /* ---------- attacks ---------- */
  /** Main cannon: a long charge the crews can break through the coils, then a ploughing cut across the ridge. */
  *beam() {
    const W = this.W, w = this.w, post = this.aimPost('beam'); if (!post) return; const T = (this.o.charge ?? (this.id === 'matins' ? 4.0 : 3.7)) * (this.rage ? .88 : 1) + W.mods.warn, [c0, c1] = BEAMC[this.id], mz = this.D.muzzleR, lim = 380 * this.o.hp; w.walk = false; this.coilHit = 0; const goal = post.pos.clone(); if (W.smoke > 0) goal.add(D.set(rand(-1, 1), 0, rand(-.4, .4)).normalize().multiplyScalar(16)); goal.y = post.pos.y + 1.5; post.mark = { kind: 'beam', t: T, T }; W.emit('aim', { post, kind: 'beam', t: T }); W.sound('alarm', post.pos, { v: post === W.me ? 1 : .3 }); W.sound('charge', this.pos, { v: 1.3, r: 1.3 / T });
    if (this.id === 'cathedral' && this.guards.length) w.openT = .9; const lamp = this.keep(W.E.holdLight(this.id === 'matins' ? 0x7fe6ff : 0x9a7cff, 0, 130)), hum = this.keep(W.loop('gravity', .1)), sw = this.keep(W.sw.spawn(SWARM.converge, { pos: this.at(mz), count: 1500, dur: T, rad: 24, size: .34, streak: 1.6, colors: [c0, sc(c0, .6), c1] })); let t = 0, z = 0;
    const r = yield dt => {
      t += dt; const k = this.charge = Math.min(1, t / T); this.bear('R', goal); const m = this.at(mz, T2).clone(); lamp && lamp.set(m, 9000 * k * k); hum.set(.2 + k * .8, .7 + k * .9); w.crouch = .10 * k; sw && sw.pos.copy(m); post.mark && (post.mark.t = T - t); z -= dt; const cs = this.coils; if (z <= 0) { z = lerp(.16, .045, k); const a = this.center(cs.length ? pick(cs) : this.by.beam, new V()), b = a.clone().add(D.randomDirection().multiplyScalar(rand(4, 9) * (.6 + k))); W.fx.arcs.add(a, chance(.5) ? m : b, mixW(c0, .15), { w: .5 + k * .5, life: rand(.1, .22), amp: 3.2 }); W.ps.flare(m, 3 + k * 9, sc(c0, .5 + k), .12); }
      for (const c of cs) c.w.u.heat.value = k * .8; if (this.by.beam) this.by.beam.w.u.heat.value = k * .5; if (this.coilHit > lim || !cs.length) return 'cut'; if (!post.alive) return 'lost'; return t >= T ? 'fire' : false;
    };
    this.stopFx(); if (r !== 'fire') post.mark = null; for (const c of this.parts) if (c.def.on === 'beam' || c.def.shell) c.w.u.heat.value = .2; this.charge = 0; if (r === 'cut') { const p = this.center(this.coils[0] || this.by.beam); W.booms.ion(p, 13, c0); W.booms.plasma(p, 10, c0); W.emit('cut', {}); W.cp(2); W.stats.cuts++; this.stagger(4.4); return; } if (r === 'lost') { w.gun.R.ty = null; w.openT = this.guards.length ? 0 : w.openT; return; }
    yield* this.lance([{ post, goal }], c0, c1); post.mark = null; w.gun.R.ty = null; yield wait(2.6); if (this.id === 'cathedral' && this.guards.length) w.openT = 0;
  }
  /** Fire the cannon along a list of aim points. */
  *lance(list, c0, c1, sweep = false) {
    const W = this.W, w = this.w, mz = this.D.muzzleR, from = this.at(mz).clone(), dmg = 760 * this.o.dmg; W.sound('bigbeam', from, { v: 1.6, r: .55 }); W.sound('boomL', from, { v: 1.1, r: .7 }); w.gun.R.kick = 1.6; const roar = this.keep(W.loop('scream', .9)), lamp = this.keep(W.E.holdLight(this.id === 'matins' ? 0xa0f0ff : 0xb49cff, 16000, 170)), lamp2 = this.keep(W.E.holdLight(0xffc9a0, 9000, 120));
    const mk = (rad, st, a, b) => this.keep(W.fx.beam(from, D.set(0, 0, 1), 10, rad, 12, { style: st, c0: a, c1: b, strands: st === 4 ? 4 : 0 })); const L = [mk(1.5, 0, mixW(sc(c0, 1.5), .55), sc(c0, 1.2)), mk(4.2, 1, c0, c1), mk(6.5, 4, sc(c0, .9), sc(c1, .8))]; W.adapt(1);
    const run = (pt, dt) => { const a = this.at(mz, T1).clone(), d = D.copy(pt).sub(a), l = d.length(); d.divideScalar(l); for (const b of L) b.set(a, d, l); lamp && lamp.set(a, rand(12000, 17000)); lamp2 && lamp2.set(T2.set(pt.x, pt.y + 8, pt.z), rand(7000, 10000)); this.bear('R', pt); this.z = (this.z ?? 0) - dt; if (this.z <= 0) { this.z = .05; W.scar(pt, c0); } W.quakeV = Math.max(W.quakeV, .35); };
    let last = null; for (const { post, goal } of list) {
      const a = last ? last.clone() : goal.clone().lerp(this.pos, .30).setY(0); if (!last) a.y = W.field.height(a.x, a.z); let t = 0; const T = sweep ? .62 : 1.05, pt = new V(); yield dt => { t += dt; const k = Math.min(1, t / T); pt.copy(a).lerp(goal, k); pt.y = Math.max(W.field.height(pt.x, pt.z), lerp(a.y, goal.y, k * k)); run(pt, dt); return k >= 1; };
      let u = 0, n = 0; const U = sweep ? .34 : .8, N = sweep ? 4 : 9; W.strike(post, 'beam'); yield dt => { u += dt; pt.copy(goal).add(D.set(Math.sin(u * 23), 0, Math.cos(u * 19)).multiplyScalar(1.4)); const q = pt.clone(); run(q, dt); while (n < N && u >= (n + .5) * U / N) { n++; if (W.dist2(post.pos, goal) < 9) post.hurt(dmg * (sweep ? .8 : 1) / N, 'beam'); else post.hurt(dmg * .3 / N, 'beam'); } return u >= U; }; last = goal;
    }
    for (const b of L) b.stop(.35); this.stopFx(); W.adapt(-1); this.vent = 5; W.sound('unslam', this.pos, { v: 1.2, r: .6 });
  }
  /** Lobbed salvo from every mortar still standing. Each shell can be shot out of the air. */
  *mortar() {
    const W = this.W, post = this.aimPost('mortar'); if (!post) return; const M_ = this.D.mortars.filter(q => this.get(q[4])), each = this.id === 'matins' ? 7 : this.id === 'anvil' ? 2 : 4; W.emit('aim', { post, kind: 'mortar', t: 6 }); const n = Math.round(each * (this.rage ? 1.3 : 1)); for (let i = 0; i < n; i++) { for (const q of M_) { if (!this.get(q[4])) continue; const a = this.at(q), sp = (W.smoke > 0 ? 34 : 11), b = new V(post.pos.x + rand(-1, 1) * sp, 0, post.pos.z + rand(-1, 1) * sp * .8); if (i === 0) b.set(post.pos.x, 0, post.pos.z); b.y = W.field.height(b.x, b.z); W.shots.lob({ kind: 'mortar', a, b, T: rand(5.4, 6.4), dmg: 105 * this.o.dmg, r: 11, hp: 26, c: this.id === 'matins' ? [2.6, 1.7, .6] : [3.2, 1.3, .4] }); W.booms.muzzle('missile', a, UP, [2.4, 1.4, .6], 3); W.ps.smoke(a, W.n(5), { r: 1, up: 9, out: 3, life: 2.4, s0: 1.8, s1: 6, op: .45 }); W.sound('mortar', a, { v: 1.2, r: .7 }); } yield wait(M_.length > 2 ? .5 : .36); }
  }
  /** Spinning gun: a stitched line of tracer that walks over a position. */
  *rotary() {
    const W = this.W, w = this.w, post = this.aimPost('rotary'); if (!post) return; W.emit('aim', { post, kind: 'rotary', t: 1.5 }); post.mark = { kind: 'rotary', t: 1.5, T: 1.5 }; const lp = this.keep(W.loop('spin', .4)); let t = 0; yield dt => { t += dt; w.spinV = 26 * Math.min(1, t / 1.4); this.bear('L', post.pos); lp.set(.3 + t * .5, .5 + t * .7); return t > 1.6 || !this.get('rotary'); }; post.mark = null; const gun = this.keep(W.loop('brrt', .8)); const s = chance(.5) ? 1 : -1, N = 62; let n = 0; t = 0; const aim = new V();
    yield dt => { t += dt; w.spinV = 26; const k = t / 3.5; aim.set(post.pos.x + s * lerp(-30, 30, k), 0, post.pos.z + Math.sin(k * 9) * 6 - 5); aim.y = W.field.height(aim.x, aim.z) + 1; this.bear('L', aim); while (n < N && t >= n * 3.5 / N) { n++; const a = this.at(this.D.muzzleL), sp = W.smoke > 0 ? 11 : 4.2; W.shots.tracer(a, T2.set(aim.x + rand(-sp, sp), aim.y + rand(-1, 3), aim.z + rand(-sp, sp)), 9.5 * this.o.dmg); W.ps.flare(a, rand(3, 5.5), [3.4, 1.9, .7], .05); w.gun.L.kick = Math.min(.5, w.gun.L.kick + .12); if (n % 3 === 0) W.E.pulse(a, 0xffa050, 2600, 60, .07); } return k >= 1 || !this.get('rotary'); }; this.stopFx(); w.gun.L.ty = null;
  }
  /** War horn: friendly crews freeze, the shield swells, the escort is called up. */
  *horn() {
    const W = this.W, w = this.w; this.hornHit = 0; W.emit('horn', { t: 5 }); W.sound('warhorn', this.at(this.D.horn), { v: 1.5 }); let t = 0, z = 0, done = false; w.walk = false; const r = yield dt => { t += dt; z -= dt; w.headPitch = -.25 * Math.min(1, t); w.pitch = -.05 * Math.min(1, t); if (z <= 0) { z = .24; const h = this.at(this.D.horn); W.fx.ring(h, 34 + t * 9, 1.5, { expand: true, flat: true, dir: w.dir(BN.citadel, 0, 0, 1, new V()), c0: [.95, .85, .7], c1: [.3, .25, .2], width: .07, lift: 0 }); for (const s of [1, -1]) W.ps.put(h.x + s * 6, h.y + 4, h.z, s * rand(2, 6), rand(12, 22), rand(4, 12), rand(1.6, 2.6), 2, 9, 1.1, -1, [.55, .52, .5], [.22, .21, .2], P.smokeB, 0, .5); } if (t > 1.4 && !done) { done = true; W.stunCrews(5.5); if (this.sh.on) this.shHp = Math.min(this.shMax, this.shHp + this.shMax * .25); } if (this.by.organ && this.hornHit > 420 * this.o.hp) return 'cut'; return t > 5; };
    w.headPitch = 0; w.pitch = 0; if (r === 'cut') { W.sound('hornfail', this.pos, { v: 1.3 }); W.emit('cut', { horn: true }); W.cp(1); this.stagger(2.4); return; } W.escorts.wave(this.id, this.rage);
  }
  *call() { const W = this.W; W.sound('warhorn', this.at(this.D.horn), { v: 1.1, r: 1.35 }); W.emit('call', {}); yield wait(3); W.escorts.wave(this.id, this.rage); }
  /** The great bell: three rings of pressure roll up the valley. A hard enough blow on the bell jams it. */
  *toll() {
    const W = this.W, w = this.w; this.bellHit = 0; W.emit('aim', { all: true, kind: 'toll', t: 2.6 }); let t = 0, n = 0; const w0 = 2.05; const r = yield dt => { t += dt; const a = Math.min(1, t / 2.4) * .62; w.bell = Math.sin(t * w0) * a; const next = (n + 1.5) * Math.PI / w0 + .6; if (n < 3 && t >= next) { n++; this._ring(); } if (this.bellHit > 520 * this.o.hp) return 'cut'; return n >= 3 && t > next + .6; };
    if (r === 'cut') { const c = this.center(this.core); W.sound('clang', c, { v: 1.6, r: .7 }); W.booms.sonic(c, 16, [.8, 1.6, 1.7]); W.emit('cut', { bell: true }); W.cp(2); W.stats.cuts++; this.stagger(5); } t = 0; const b0 = w.bell; yield dt => { t += dt; w.bell = b0 * Math.exp(-t * 1.4) * Math.cos(t * 2); return t > 2; }; w.bell = 0;
  }
  _ring() {
    const W = this.W, c = this.center(this.core).clone(), sp = 200; W.sound('toll', c, { v: 1.7 }); W.fx.ball(c, 8, 2.4, { style: 10, c0: [.55, 1.05, 1.1], c1: [.18, .42, .46], expand: 230 }); W.E.shock(c, .14, .04, .9); const g = T1.set(c.x, W.field.height(c.x, c.z) + 1, c.z); W.fx.ring(g, 430, 2.3, { expand: true, c0: [.7, 1.3, 1.35], c1: [.2, .5, .55], width: .05 }); W.fx.wall(g, 6, 7, 6, 2.2, { style: 1, c0: W.ps.dustCol, c1: sc(W.ps.dustCol, .6), expand: 400, ground: true, sink: true });
    for (const p of W.living()) { const T = p.pos.distanceTo(c) / sp; p.wave = { kind: 'toll', at: W.clock.t + T }; W.later(T, () => { if (p.alive) { W.strike(p, 'toll'); p.hurt(64 * this.o.dmg, 'toll'); } }); }
  }
  /** One enormous shell. It can be broken up in flight. */
  *bombard() {
    const W = this.W, w = this.w, post = this.aimPost('bombard'); if (!post) return; w.walk = false; W.emit('aim', { post, kind: 'bombard', t: 9 }); post.mark = { kind: 'bombard', t: 3, T: 3 }; const T = 6.6, b = post.pos.clone(); if (W.smoke > 0) b.add(D.set(rand(-24, 24), 0, rand(-18, 18))); b.y = W.field.height(b.x, b.z); let t = 0; const G = w.gun.R; W.sound('breech', this.pos, { v: 1.4, r: .5 }); yield dt => { t += dt; this.bear('R', b); G.tp = .92; if (this.by.bombard) this.by.bombard.w.u.heat.value = Math.min(1, t / 3); w.crouch = .14 * Math.min(1, t / 2); return t > 3 || !this.get('bombard'); }; if (!this.get('bombard')) return;
    const a = this.at(this.D.muzzleR); W.sound('howitzer', a, { v: 1.7, r: .7 }); W.booms.muzzle('shell', a, w.dir(BN.gunR, 0, 0, 1, new V()), [3.4, 1.7, .5], 9); W.ps.smoke(a, W.n(26), { r: 4, up: 9, out: 13, life: 4, s0: 4, s1: 15, op: .6, heat: 1 }); W.E.pulse(a, 0xffa050, 16000, 160, .4); G.kick = 2.4; w.quake = 1.3; W.quake(a, .8); W.shots.lob({ kind: 'bombard', a, b, T, dmg: 580 * this.o.dmg, r: 24, hp: 340 * this.o.hp, c: [3.4, 1.4, .3], post }); post.mark = { kind: 'bombard', t: T, T }; W.later(T, () => { if (post.mark && post.mark.kind === 'bombard') post.mark = null; }); this.by.bombard.w.u.heat.value = .2; yield wait(1.6); G.ty = null; yield wait(1.2);
  }
  /** Gates open: armour rolls out and the furnace stands bare. */
  *sortie() { const W = this.W, w = this.w; w.walk = false; W.emit('gate', { t: 9 }); W.sound('unslam', this.pos, { v: 1.5, r: .5 }); let t = 0; yield dt => { t += dt; w.crouch = .34 * smooth(t / 1.6); if (this.guards.length) w.openT = 1; return t > 1.8; }; const g = this.at(this.D.gate); W.escorts.wave('anvil', this.rage, g); yield wait(7); t = 0; if (this.guards.length) { w.openT = 0; W.sound('slam', this.pos, { v: 1.4, r: .5 }); } yield dt => { t += dt; w.crouch = .34 * (1 - smooth(t / 1.6)); return t > 1.6; }; }
  /** All four feet hammer the ground: rockfall along the ridge. */
  *tremor() { const W = this.W, w = this.w; w.walk = false; yield until(() => w.legs.every(l => l.planted), 3); for (let i = 0; i < 3; i++) { let t = 0; W.emit('aim', { all: true, kind: 'tremor', t: 1.4 }); yield dt => { t += dt; w.crouch = -.10 * Math.sin(Math.min(1, t / 1.0) * Math.PI); return t > 1; }; w.quake = 2.2; for (const l of w.legs) { this.footfall(l.p, l, 1); } W.fx.wall(T1.set(this.pos.x, this.pos.y + 1, this.pos.z), 14, 16, 9, 2.4, { style: 1, c0: W.ps.dustCol, c1: sc(W.ps.dustCol, .6), expand: 260, ground: true, sink: true }); W.later(clamp(this.dist / 260, .1, 1.6), () => { for (const p of W.living()) { W.strike(p, 'tremor'); p.hurt(30 * this.o.dmg, 'tremor'); } W.rockfall(); }); yield wait(.7); } }
  /** The cathedral's judgement: one cut across the whole ridge. */
  *wrath() {
    const W = this.W, w = this.w, [c0, c1] = BEAMC.cathedral; w.walk = false; this.coilHit = 0; const T = 5.6, L = W.living().slice().sort((a, b) => a.pos.x - b.pos.x); if (chance(.5)) L.reverse(); L.forEach((p, i) => { p.mark = { kind: 'beam', t: T + (i + 1) * .62 + i * .34 - 1.05, T }; }); W.emit('wrath', { t: T, list: L }); W.sound('warhorn', this.pos, { v: 1.4, r: 1.1 }); W.sound('toll', this.pos, { v: 1, r: .7 }); w.openT = 1; const lamp = this.keep(W.E.holdLight(0x9a7cff, 0, 170)), hum = this.keep(W.loop('gravity', .3)); this.keep(W.sw.spawn(SWARM.vortex, { pos: this.chest(), count: 2600, dur: T, rad: 44, aux: .3, size: .42, streak: 1.6, colors: [c0, sc(c0, .5), c1] })); let t = 0, z = 0;
    const r = yield dt => { t += dt; const k = this.charge = t / T; this.bear('R', L[0].pos); const m = this.at(this.D.muzzleR); lamp && lamp.set(m, 14000 * k * k); hum.set(.4 + k, .6 + k); z -= dt; if (z <= 0) { z = .05; W.fx.arcs.add(this.center(pick(this.coils.length ? this.coils : [this.by.core]), new V()), this.at([BN.citadel, rand(-12, 12), rand(8, 26), rand(-6, 8)]), mixW(c0, .2), { w: .7, life: .2, amp: 4 }); } this.w.u.heat.value = k * .25; return !this.coils.length || this.coilHit > 900 * this.o.hp ? 'cut' : t >= T; }; this.stopFx(); this.w.u.heat.value = 0; this.charge = 0; if (r === 'cut') { W.emit('cut', {}); W.cp(3); W.stats.cuts++; W.booms.ion(this.at(this.D.muzzleR), 16, c0); this.stagger(6); return; } yield* this.lance(L.map(post => ({ post, goal: post.pos.clone().setY(post.pos.y + 1.5) })), c0, c1, true); w.gun.R.ty = null; yield wait(4); w.openT = this.guards.length ? 0 : 1;
  }
  /** On the ridge: walk to the nearest crew and bring a foot down on it. Enough fire on the raised leg and it stumbles. */
  *crush() {
    const W = this.W, w = this.w; const L = W.living().slice().sort((a, b) => (Math.abs(a.pos.x - w.pos.x) + Math.abs(a.pos.z - w.pos.z) * .5 + (a.id === 'trench' ? 200 : 0)) - (Math.abs(b.pos.x - w.pos.x) + Math.abs(b.pos.z - w.pos.z) * .5 + (b.id === 'trench' ? 200 : 0))), post = L[0]; if (!post) return true; const legs = w.legs.filter(l => l.z >= 0), leg = legs[w.next % legs.length], sc_ = Math.sin(w.yaw), back = 15; const gx = post.pos.x - leg.x * .9, gz = post.pos.z - back; w.goal.set(gx, 0, gz); w.walk = true; if (this.post_ !== post) { this.post_ = post; W.emit('march', { post }); } void sc_;
    const r = yield until(() => Math.hypot(w.pos.x - gx, w.pos.z - gz) < 7.5 ? 'near' : !post.alive ? 'gone' : false, 9); if (r !== 'near') return r === 'gone'; w.walk = false; yield until(() => w.legs.every(l => l.planted), 3); if (!post.alive) return true; const T = 3.6; post.mark = { kind: 'stomp', t: T, T }; W.emit('aim', { post, kind: 'stomp', t: T }); this.liftHit = 0; const from = leg.p.clone(); this.stompHit = p => { if (post.alive && W.dist2(p, post.pos) < 12) { W.strike(post, 'stomp'); post.hurt(9999, 'stomp'); } }; w.step(leg, post.pos.x, post.pos.z, T, 21, 1); let t = 0;
    const q = yield dt => { t += dt; if (post.mark) post.mark.t = T - t; if (this.liftHit > 700 * this.o.hp && leg.k < .82) return 'trip'; return leg.planted; }; post.mark = null; if (q === 'trip') { this.stompHit = null; w.step(leg, from.x, from.z - 6, 1.1, 3, 0); W.emit('cut', { trip: true }); W.cp(3); W.stats.cuts++; this.stagger(5); return true; } this.stompHit = null; w.goal.set(w.pos.x, 0, w.pos.z - 1); yield wait(1.4); return true;
  }

  /* ---------- the end ---------- */
  die(c) { if (this.dead) return; this.cancel(); this.dead = true; this.sh.want = 0; this.w.walk = false; this.W.emit('dying', {}); this.W.hush(.22, 1.6); this.flow = new Flow(this.collapse(c.clone(), FALL[this.id])); }
  *collapse(c, how) {
    const W = this.W, w = this.w, core = this.core, cc = this.D.shield.c0, H = this.D.height; core.w.u.heat.value = 1; W.booms.he(c, 14, null, { crater: 0 }); W.booms.plasma(c, 16, sc(cc, 2)); W.sound('glass', c, { v: 1.3 }); if (this.id === 'matins') W.sound('toll', c, { v: 1.8, r: .6 }); const lamp = this.keep(W.E.holdLight(0xffb070, 0, 160)); let t = 0, z = 0;
    yield dt => { t += dt; const k = t / 3; lamp && lamp.set(this.chest(T1), 12000 * k * (.7 + .3 * Math.sin(t * 40))); z -= dt; if (z <= 0) { z = lerp(.34, .13, k); const p = this.at([BN.hull, rand(-10, 10), rand(0, 16), rand(-6, 9)]); W.booms.he(p, rand(4, 8), null, { crater: 0 }); W.fx.beam(p, D.randomDirection().setY(Math.abs(D.y)).normalize().clone(), rand(30, 60), rand(1.4, 2.6), .7, { style: 0, c0: [2.2, 1.5, .8], c1: [.8, .35, .1] }); } w.each(u => { u.glowK.value = 1 + k * 3; u.heat.value = k * .35; }); w.pitch = Math.sin(t * 9) * .012; w.crouch = .12 * k; return t > 3; };
    for (const p of this.parts) if (p.alive && !p.def.knee && p.def.b !== BN.leg && !p.def.core && chance(.6)) { p.alive = false; W.booms.he(this.center(p), 6, null, { crater: 0, quiet: true }); this.throw(p, new V(rand(-8, 8), rand(3, 9), rand(-2, 9))); } w.dead = true; w.off = new V(); W.sound('collapse', this.pos, { v: 1.8 }); W.sound('groan', this.pos, { v: 1.4, r: .7 }); const T = how === 'sink' ? 2.6 : 4.2, s = Math.sin(w.yaw), k0 = Math.cos(w.yaw), side = chance(.5) ? 1 : -1; t = 0; z = 0; let half = false;
    yield dt => {
      t += dt; const k = Math.min(1, t / T), e = Math.pow(k, 2.4); if (how === 'sink') { w.crouch = lerp(.12, 1.65, e); w.fallX = -.05 * e; w.fallZ = side * .06 * e; } else if (how === 'side') { w.crouch = .12 + .5 * smooth(k * 2); w.fallZ = side * 1.30 * e; w.off.set(-side * k0 * 20 * e, -this.D.rig.hip * .72 * e, side * s * 20 * e); w.bell += dt * 2 * Math.sin(t * 6) * k; } else { w.crouch = .12 + .75 * smooth(k * 2.2); w.fallX = 1.22 * e; w.off.set(s * 18 * e, -this.D.rig.hip * .60 * e, k0 * 18 * e); }
      z -= dt; if (z <= 0) { z = .16; const p = this.at([BN.citadel, rand(-10, 10), rand(0, 18), rand(-8, 8)]); W.booms.he(p, rand(4, 7), null, { crater: 0, quiet: chance(.6) }); this.chunks(p, 10); W.ps.smoke(p, W.n(5), { r: 5, up: 4, out: 6, life: 3, s0: 4, s1: 12, op: .6 }); } if (!half && k > .55) { half = true; W.sound('crumble', this.pos, { v: 1.4 }); } return k >= 1;
    };
    const g = this.at([BN.hull, 0, 8, 0]); g.y = W.field.height(g.x, g.z) + 2; W.quake(g, 3.2); W.sound('boomL', g, { v: 1.8, r: .55 }); W.sound('titanstep', g, { v: 1.8, r: .7 }); W.field.crater(g, 26, 2.4); for (const [r, h, l] of [[18, 16, 3.4], [26, 9, 4.6]]) W.fx.wall(g, r, r + 2, h, l, { style: 1, c0: W.ps.dustCol, c1: sc(W.ps.dustCol, .6), expand: 190, ground: true, sink: true }); W.ps.dust(g, W.n(110), { r: 26, out: 34, up: 12, s0: 6, s1: 26, life: 6, op: .5 }); this.stopFx(); yield wait(.55);
    W.adapt(1); W.hush(.18, 1.1); W.booms.photon(g.clone().setY(g.y + 6), 30, sc(cc, 1.4), { quiet: true }); W.booms.he(g.clone().setY(g.y + 5), 26, null, { crater: .1 }); W.fx.wall(g, 9, 13, 190, 3.4, { style: 6, c0: [2.4, 1.7, 1.0], c1: [.7, .3, .12] }); W.sw.spawn(SWARM.column, { pos: g, count: 3000, dur: 3.6, rad: 22, len: 120, size: .5, streak: 1.4, colors: [[2.6, 1.6, .7], [1.8, .7, .2], sc(cc, .8)] }); W.fx.ring(g, 210, 2.6, { expand: true, c0: [2.2, 1.5, .9], c1: [.7, .3, .1], width: .1 }); W.sound('boomL', g, { v: 2, r: .4 }); W.sound('implode', g, { v: 1.4, r: .7 }); W.quake(g, 3.4); W.E.shock(g, .28, .07, 1.3); W.adapt(-1); w.each(u => { u.glowK.value = 0; u.heat.value = .55; u.wear.value = 1; u.dustK.value = 1; }); this.core.w.mesh.visible = false; W.escorts.rout(); for (let i = 0; i < 9; i++) W.fires.push({ p: this.at([BN.hull, rand(-14, 14), rand(-4, 16), rand(-12, 12)]), k: rand(.6, 1.2), t: 90 }); W.emit('fallen', { p: g.clone() }); t = 0; yield dt => { t += dt; w.each(u => { u.heat.value = .55 * Math.max(.12, 1 - t / 26); }); return t > 26; };
    void H; void easeInOut; void randInt;
  }

  /* ---------- every frame ---------- */
  tick(dt) {
    const W = this.W, w = this.w; this.t += dt; this.frame++; if (this.flow) this.flow.update(dt); w.speed = this.o.speed * this.limp * (this.rage ? 1.12 : 1); if (!this.rage && !this.dead && this.coreK < .45) { this.rage = true; W.emit('rage', {}); w.each(u => { u.glowK.value *= 1.5; }); }
    this.vent = Math.max(0, this.vent - dt); this.shCalm += dt; if (this.shT > 0 && this.shT < 1e8 && !this.dead && !(this.kneelT > 0)) { this.shT -= dt; if (this.shT <= 0 && this.emitters.length) this.raiseShield(this.emitters.length > 1 ? .62 : .36); } if (this.sh.on && this.shCalm > 9 && !this.dead) this.shHp = Math.min(this.shMax, this.shHp + this.shMax * .012 * dt);
    const T = W.me && W.me.alive ? W.me.pos : null; if (!this.dead && T) { const want = Math.atan2(T.x - w.pos.x, T.z - w.pos.z), rel = clamp(wrapAngle(want - w.yaw), -.62, .62); w.aim = damp(w.aim, w.yaw + rel * .55, .8, dt); w.headYaw = damp(w.headYaw, clamp(wrapAngle(want - w.aim), -.7, .7), 1.4, dt); if (!this.stunT && this.busy !== 'horn') w.headPitch = damp(w.headPitch, clamp(-Math.atan2(T.y - (w.pos.y + this.D.rig.hip + 14), W.dist2(T, w.pos)), -.3, .5), 1.2, dt); }
    w.update(dt); const o = this.sh.mesh, y = this.D.shield.y * (1 - w.crouch * .35); this.sh.update(dt, w.pos.x + w.sway.x * .5, w.pos.y + y, w.pos.z + w.sway.z * .5, w.aim, this.shieldK); void o; for (const p of this.parts) { p.mark = Math.max(0, p.mark - dt); p.hurtT += dt; const u = p.w.u; u.hit.value = damp(u.hit.value, 0, 7, dt); if (p.alive && p.hp < p.max * .5 && !p.def.shell && chance(dt * 2.4)) { const c = this.center(p, T1); W.ps.put(c.x, c.y, c.z, rand(-1, 1), rand(4, 8), rand(-1, 1), rand(1.6, 3), 1.4, 6, .6, -.4, [.10, .09, .09], [.03, .03, .03], P.smokeA, 0, .5); if (chance(.4)) W.ps.sparks(c, 4, { speed: 9, life: .8, size: .22 }); } }
    for (const l of this.loose) l.update(dt); this.puff -= dt; if (this.puff <= 0 && !this.gone) { this.puff = this.dead ? .5 : .16; for (const s of this.D.stacks) if (chance(this.rage ? .8 : .5)) { const p = this.at(s, T1); W.ps.put(p.x, p.y, p.z, rand(-.6, .6) + 1.6, rand(5, 8), rand(-.6, .6), rand(4, 6.5), rand(1.6, 2.4), rand(9, 14), .35, -.3, this.rage ? [.16, .10, .08] : [.13, .12, .125], [.05, .045, .05], pick([P.smokeA, P.smokeB, P.smokeC]), 0, .42); } } this.gone = false;
  }
}
export { START, LINE };
