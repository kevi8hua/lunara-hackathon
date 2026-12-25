// Enemy minds. A Brain senses, steers and runs scripted attacks that stop the moment it is interrupted.
import * as THREE from 'three';
import { Unit, vec, dirOf, P, J, sc, mixW, SWARM } from './battle.js';
import { FOES } from './foes.js';
import { marker, lob, gather, N } from './skillkit.js';
import { rand, chance, clamp, damp, dist2, yawOf, angleTo, TAU, smooth, easeOut, pick } from '../shared/core/util.js';

const UP = vec(0, 1, 0);
export const hdr = (h, k = 2.4) => { const c = new THREE.Color(h); return [c.r * k + .06, c.g * k + .06, c.b * k + .06]; };
const RED = [2.7, .32, .16], AMBER = [2.7, 1.5, .45], VIOLET = [1.7, .55, 2.7], CYAN = [.35, 2.3, 2.1], GREEN = [.45, 2.4, .8];

/** Only a few heavy attacks may wind up together, so every warning stays readable. */
export function token(B, n = 2, gap = 1.1) { const a = B.heavy = (B.heavy || []).filter(t => B.time - t < gap); if (a.length >= n) return false; a.push(B.time); return true; }
/** Where a target will be after t seconds, kept on the field. */
export function ahead(B, t, sec, k = .7) { const p = vec(t.pos.x + t.vel.x * sec * k, 0, t.pos.z + t.vel.z * sec * k), d = Math.hypot(p.x, p.z), R = B.world.radius - 3; if (d > R) p.multiplyScalar(R / d); p.y = B.world.height(p.x, p.z); return p; }

export class Brain extends Unit {
  constructor(B, def, o = {}) { super(B, def, { team: 1, ...o }); this.cd = rand(1, 2.2); this.busy = 0; this.sid = 0; this.undo = []; this.tgt = null; this.see = false; this.side = chance(.5) ? 1 : -1; this.dmg = (def.dmg || 10) * (o.dmgK || 1); this.leadK = .62; this.speed *= o.spK || 1; this.keep = rand(12, 18); this.turnK = 5; this.dtk = 1 / 60; }
  /** Begin an attack. Everything scheduled through the returned object dies when the attack is cancelled. */
  script(t) {
    this.cancel(); const id = this.sid, u = this, live = () => u.sid === id && u.alive; if (t) this.busy = t;
    return { live, after: (s, f) => u.after(s, () => live() && f()), every: (s, n, f, d = 0) => { for (let i = 0; i < n; i++) u.after(d + s * i, () => live() && f(i)); }, tween: (s, f, end) => u.tween(s, (k, dt) => (live() ? f(k, dt) : false), () => live() && end && end()), undo: f => { u.undo.push(f); return f; } };
  }
  cancel() { this.sid++; const a = this.undo; this.undo = []; for (const f of a) f(); this.busy = 0; }
  cleanup() { this.cancel(); super.cleanup(); }

  sense(dt) {
    const B = this.B, m = this.mem; m.sc = (m.sc || 0) - dt; if (m.sc <= 0 || !this.tgt || !this.tgt.alive || this.tgt.has('cloak')) {
      m.sc = rand(.28, .5); let b = null, s = 1e9; for (const d of B.decoys) if (d.alive && d.team !== this.team) { const q = dist2(d.pos, this.pos) - 16; if (q < s) { s = q; b = d; } }
      for (const t of B.T[1 - this.team]) { if (!t.alive || t.phantom || t.has('cloak') || t.untouchable) continue; const q = dist2(t.pos, this.pos) - (t === B.player ? 4 : 0) + (t.structure ? 8 : 0); if (q < s) { s = q; b = t; } } this.tgt = b; this.see = !!b && B.los(this.mid(), b.mid()) && !(B.wx && B.wx.foeR < 1 && !this.boss && dist2(b.pos, this.pos) > Math.max(14, (this.def.range || 30) * B.wx.foeR)); if (b) m.last = b.pos.clone();
    } this.lock = this.tgt; return this.tgt;
  }
  turn(t, dt, rate = this.turnK) { this.face(yawOf(t.pos.x - this.pos.x, t.pos.z - this.pos.z), rate, dt); const d = Math.max(4, dist2(t.pos, this.pos)), h = (t.pos.y + t.h * .5) - (this.pos.y + this.h * .55); this.rig.pitch = damp(this.rig.pitch, clamp(-Math.atan2(h, d), -.8, .8), 8, dt); }
  /** Walk toward a point, sliding round rocks and giving teammates room. Returns true on arrival. */
  go(x, z, k = 1) {
    const p = this.pos, B = this.B, m = this.mem, R = B.world.radius - 5, q = Math.hypot(x, z); if (q > R) { x *= R / q; z *= R / q; } let dx = x - p.x, dz = z - p.z; const L = Math.hypot(dx, dz); if (L < .9) { this.want.set(0, 0, 0); return true; } let yaw = yawOf(dx, dz);
    if (!this.fly) { m.fe = (m.fe || 0) - this.dtk; if (m.fe <= 0) { m.fe = rand(.12, .18); const a = vec(p.x, p.y + 1.3, p.z), e = vec(), look = Math.min(L, 8), open = o => { e.set(p.x + Math.sin(yaw + o) * look, p.y + 1.3, p.z + Math.cos(yaw + o) * look); return Math.hypot(e.x, e.z) < R + 3 && !B.world.ray(a, e, this.r); }; m.tw = 0; if (!open(0)) { const s = m.sd || (m.sd = this.side); for (const o of [.5, .95, 1.45, 2.1]) { if (open(o * s)) { m.tw = o * s; break; } if (open(-o * s)) { m.tw = -o * s; m.sd = -s; break; } } } } m.off = damp(m.off || 0, m.tw || 0, 10, this.dtk); yaw += m.off; }
    dx = Math.sin(yaw); dz = Math.cos(yaw); for (const o of B.T[this.team]) { if (o === this || !o.alive || o.phantom || !!o.fly !== !!this.fly) continue; const ex = p.x - o.pos.x, ez = p.z - o.pos.z, e = Math.hypot(ex, ez); if (e < 4.2 && e > .01) { const f = (4.2 - e) / 4.2 / e * 1.1; dx += ex * f; dz += ez * f; } } const l = Math.hypot(dx, dz) || 1; k *= Math.min(1, L / 2.4); this.want.set(dx / l * k, 0, dz / l * k); return false;
  }
  /** Circle a target at a comfortable distance. */
  orbit(t, d, keep, k = 1, step = .55) { const m = this.mem; m.flip = (m.flip ?? rand(1.5, 4)) - this.dtk; if (m.flip <= 0) { m.flip = rand(1.8, 4.6); if (chance(.55)) this.side *= -1; } const a = yawOf(this.pos.x - t.pos.x, this.pos.z - t.pos.z) + this.side * (d < keep * 1.7 ? step : .2); return this.go(t.pos.x + Math.sin(a) * keep, t.pos.z + Math.cos(a) * keep, k); }
  flee(t, k = 1) { const a = yawOf(this.pos.x - t.pos.x, this.pos.z - t.pos.z) + this.side * .4; this.go(this.pos.x + Math.sin(a) * 12, this.pos.z + Math.cos(a) * 12, k); }
  /** Lost the player: check the last known spot, scanning as it goes. */
  idle(dt) { const m = this.mem; if (this.busy > 0) return; if (m.last && this.go(m.last.x + Math.sin(this.t * .3 + this.side) * 5, m.last.z + Math.cos(this.t * .3) * 5, .45)) m.last = m.last.clone().add(vec(rand(-9, 9), 0, rand(-9, 9))); this.aim += Math.sin(this.t * 1.3) * dt * .8; this.rig.pitch = damp(this.rig.pitch, 0, 4, dt); }
  /** Boost jets at the back. */
  jets(k = 1) { const d = this.rig.dir(J.back, 0, -.3, -1); for (const v of this.model.vents || [[J.back, .3, 0, -.4], [J.back, -.3, 0, -.4]]) this.B.ps.jet(this.rig.at(v[0], v[1], v[2], v[3]), d, .8 * k, sc(this.def.glow, 1), sc(this.def.glow, .3), 1); }
}

/* ---------- weapons shared by line units ---------- */
export const tracer = (u, B, o = {}) => { const p = o.at || u.muzzle(o.i || 0), d = o.dir || u.shotDir(p, o.v || 46, o.sp ?? .035); B.shoot(u, { p, d, v: 46, dmg: u.dmg, shape: 3, len: 1.15, wid: .16, c: AMBER, type: 'shell', life: 1, hitK: 'armor', ...o }); B.boom.muzzle(o.mk || 'shell', p, d, o.mk ? o.c : null, o.mz ?? .55); u.rig.recoil = o.rc ?? .22; B.audio.play(o.snd || 'burst', { p, v: o.vol ?? .32, r: rand(.92, 1.08) }); return d; };
/** Lobbed explosive with a countdown marker where it will land. */
export function toss(u, B, from, q, T, { g = 26, r = 3.2, dmg = 30, prop = 'shell', size = 1, kind = 'he', c = RED, trail, onEnd, tell = true, snd = 'mortar', spin, crater } = {}) { if (tell) marker(B, q, r, T, c); const s = B.shoot(u, { p: from, d: UP, prop, shape: -1, size, grav: g, life: T + 1, boom: r, dmg, kind, type: 'shell', red: true, spinP: spin, crater, trail: trail ?? { kind: 1, color: [.42, .40, .38], width: .12, grow: .55, step: .8, life: .7 }, onEnd }); s.V.copy(lob(from, q, T, g)); B.audio.play(snd, { p: from, v: .6 }); return s; }
/** Wind-up, boost and a blade strike. Gold strikes can be parried. */
export function lunge(u, B, t, { wind = .5, sp = 44, dmg = 20, clip = 'slash1', gold = true, style = 1, range = 3.9, arc = 2.5, push = 10, c, stop = 2.1, speed = 1.1, rec = .75, max = 20 } = {}) {
  const S = u.script(wind + 1.3), col = c || u.def.glow; u.want.set(0, 0, 0); B.tell(u, wind, gold); u.pose('ready', wind + .3); B.audio.play('gather', { p: u.pos, v: .5, r: 1.4 });
  S.tween(wind, (k, dt) => { u.want.set(0, 0, 0); u.turn(t, dt, 11 * (1 - k * .75)); if (k > .4) u.jets(k); }, () => { const D = clamp(dist2(u.pos, t.pos) - stop, 0, max), T = clamp(D / sp, .05, .42), d = dirOf(u.aim); u.dash(d, D / T, T, .1); B.audio.play('dash', { p: u.pos, v: .7 }); if (u.ground) B.ps.dust(u.pos, 7, { r: .5, out: 5, up: .8 }); S.every(.05, Math.ceil(T / .05), () => { u.jets(1.4); B.ghosts.spawn(u.rig, sc(col, .4), .24, { k: .7 }); });
    S.after(Math.max(.02, T - .10), () => { const h = B.strike(u, clip, { range, arc, dmg, gold, red: !gold, style, c: col, push, speed, snd: 'swing' }); u.busy = h + rec; }); }); return S;
}
const zap = (B, a, b, c, w = .1, life = .16) => B.fx.arcs.add(a, b, c, { w, life, amp: 1.4 });

/* ---------- behaviours ---------- */
export const AI = {
  /** Squads that hug cover, fire short bursts and lob the odd grenade. */
  rifle: { tick(u, B, t, d) {
    const m = u.mem; if (u.busy > 0) { u.want.multiplyScalar(.9); return; } m.cvT = (m.cvT ?? rand(2)) - u.dtk; if (m.cvT <= 0) { m.cvT = rand(4, 7); m.cv = null; if (chance(.65)) { let b = null, s = 15; for (const k of B.world.solids) { if (k.h < 2.2 || k.r < 1.1) continue; const q = Math.hypot(k.x - u.pos.x, k.z - u.pos.z), e = Math.hypot(k.x - t.pos.x, k.z - t.pos.z); if (q < s && e > 9 && e < 24) { s = q; b = k; } } if (b) { const a = yawOf(b.x - t.pos.x, b.z - t.pos.z) + u.side * 1.15; m.cv = vec(b.x + Math.sin(a) * (b.r + 1.3), 0, b.z + Math.cos(a) * (b.r + 1.3)); } } }
    if (m.cv && d > 7) u.go(m.cv.x, m.cv.z, .85); else u.orbit(t, d, u.keep, .7); if (u.cd > 0 || !u.see || d > 27) return; u.cd = rand(1.9, 3.1); if (d > 9 && d < 24 && chance(.22) && token(B, 2)) { const S = u.script(.8); u.rig.play('throw', .9); S.after(.22, () => { const q = ahead(B, t, 1.1, .8); toss(u, B, u.hand(false), q, 1.1, { prop: 'mine', size: .42, r: 3.3, dmg: u.dmg * 3, g: 24, spin: .3, snd: 'swing' }); }); return; } const S = u.script(.5); S.every(.10, 4, i => tracer(u, B, { sp: .02 + i * .012 }));
  } },
  /** Skirts the edge of the fight, then commits to one parryable cut. */
  rush: { tick(u, B, t, d) {
    if (u.busy > 0) return; u.boosting = u.cd > 0 && d > 6; if (u.cd > 0) { if (d < 6.5) u.flee(t, 1); else u.orbit(t, d, 11, 1, .9); if (u.boosting && chance(.3)) u.jets(.8); return; } if (d > 15 || !u.see) { u.go(t.pos.x, t.pos.z, 1.35); u.boosting = true; return; } if (t.pos.y - B.world.height(t.pos.x, t.pos.z) > 4.5 || !token(B, 2, .8)) { u.orbit(t, d, 10, 1, .9); return; } u.boosting = false; u.cd = rand(2.2, 3.6); lunge(u, B, t, { dmg: u.dmg * 1.5, clip: pick(['slash1', 'slash2', 'smash']), style: 1, c: [2.8, .55, .18] });
  } },
  /** Plants its feet and throws a slow violet shell; scatters pellets when crowded. */
  heavy: { tick(u, B, t, d) {
    if (u.busy > 0) { u.want.multiplyScalar(.8); return; } u.orbit(t, d, 19, .8, .35); if (u.cd > 0 || !u.see || d > 30) return; if (d < 8) { u.cd = 2.4; const S = u.script(.9); B.tell(u, .4, false); u.pose('hip', .8); S.after(.4, () => { const p = u.muzzle(0), e = u.shotDir(p); for (let i = -3; i <= 3; i++) B.shoot(u, { p, d: vec(Math.sin(yawOf(e.x, e.z) + i * .12), e.y, Math.cos(yawOf(e.x, e.z) + i * .12)), v: 48, dmg: u.dmg * .45, shape: 1, len: .9, wid: .34, c: VIOLET, life: .32, push: 6 }); B.boom.muzzle('beam', p, e, VIOLET, 1.6); B.audio.play('scatter', { p }); u.rig.recoil = .7; }); return; }
    if (!token(B, 2)) return; u.cd = rand(3.2, 4.4); const S = u.script(1.5); u.pose('shoulder', 1.5); gather(u, B, () => u.muzzle(0), .85, { c: VIOLET, count: 700, rad: 2.6, grow: .55, size: .06 }); B.tell(u, .85, false); S.tween(.85, (k, dt) => { u.want.set(0, 0, 0); u.turn(t, dt, 3.4); }, () => { const p = u.muzzle(0), e = u.shotDir(p, 32); B.shoot(u, { p, d: e, v: 32, dmg: u.dmg * 1.5, shape: 1, len: 1.7, wid: 1.0, r: .5, c: VIOLET, life: 1.6, boom: 3.5, kind: 'plasma', red: true, push: 8, trail: { color: [.7, .22, 1.3], width: .5, life: .4, step: .8 } }); B.boom.muzzle('beam', p, e, VIOLET, 1.8); u.rig.recoil = .9; u.shove(e, -5); B.audio.play('heavy', { p }); });
  } },
  /** Paints the target with a thin line, goes white, then fires. */
  sniper: { tick(u, B, t, d) {
    const m = u.mem; if (u.busy > 0) return; if (d < 17) { u.flee(t, 1.25); u.boosting = true; if (chance(.4)) u.jets(.7); } else { u.boosting = false; if (!m.nest || m.nt < u.t) { m.nt = u.t + rand(4, 7); const a = yawOf(u.pos.x - t.pos.x, u.pos.z - t.pos.z) + rand(-.9, .9); m.nest = vec(t.pos.x + Math.sin(a) * 34, 0, t.pos.z + Math.cos(a) * 34); } u.go(m.nest.x, m.nest.z, .8); } if (u.cd > 0 || !u.see || d > 52 || d < 12 || !token(B, 2, 1.4)) return;
    u.cd = rand(4, 5.6); m.nt = 0; const S = u.script(2); u.pose('aim', 2); const b = B.fx.beam(u.muzzle(0), dirOf(u.aim), 1, .03, Infinity, { style: 0, c0: [2.6, .3, .2], c1: [1.8, .12, .1] }); S.undo(() => b.stop(.05)); const e = vec(); let k0 = 0; B.audio.play('lock', { p: u.pos, v: .7 });
    S.tween(1.25, (k, dt) => { u.want.set(0, 0, 0); if (k < .76) { u.turn(t, dt, 6); e.copy(u.shotDir(u.muzzle(0), 160)); } else if (!k0) { k0 = 1; B.tell(u, .3, false); } const p = u.muzzle(0), h = B.cast(p, e, 64, .1, u.team, { land: true }); b.set(p, e, h.L, k < .76 ? .035 + .02 * Math.sin(u.t * 30) : .09); if (k >= .76) b.u.c0.value.setRGB(3, 2.6, 2.4); }, () => { const p = u.muzzle(0); const h = B.line(u, p, e, 66, .35, u.dmg * 1.6, { type: 'shell', red: true, push: 12, c: RED, pierce: false }); B.fx.beam(p, e, h.L, .16, .34, { style: 0, c0: [3, 2.2, 1.8], c1: RED }); B.ps.sparks(p, 8, { dir: e, spread: .3, speed: 26, life: .3, size: .07 }); B.boom.muzzle('rail', p, e, RED, 1.4); u.rig.recoil = 1; u.shove(e, -4); B.audio.play('sniper', { p, v: .9 }); });
  } },
  /** Walks behind a wall that stops everything from the front. Flank it, break it or parry the bash. */
  shield: { init(u) { u.guard = true; u.guardArc = 1.05; u.guardC = [2.6, 1.6, .4]; u.pose0 = u.rig.base = 'guard'; u.turnK = 2.1; u.guardMax = 210; u.onGuard = n => { u.mem.g = (u.mem.g || 0) + n; if (u.mem.g > u.guardMax && u.guard) u.dropGuard(3.4); }; u.dropGuard = s => { const B = u.B; u.guard = false; u.mem.g = 0; u.cancel(); u.give('stun', 1.5); u.pose0 = u.rig.base = 'aim'; B.audio.play('shieldbreak', { p: u.pos }); B.boom.spark('shield', u.mid().addScaledVector(dirOf(u.aim), 1.2), null, [2.6, 1.6, .4], 3); B.pop(u, '破盾', 1); u.after(s, () => { u.guard = true; u.pose0 = u.rig.base = 'guard'; B.audio.play('shieldup', { p: u.pos, v: .5 }); }); }; u.onParried = () => u.dropGuard(4.5); },
    tick(u, B, t, d) { if (u.busy > 0) return; u.orbit(t, d, 6.5, .8, .12); if (u.cd > 0 || !u.see) return; if (d < 6.5 && u.guard) { if (!token(B, 2, .8)) return; u.cd = rand(2.4, 3.4); const S = u.script(1.5); B.tell(u, .5, true); S.tween(.5, (k, dt) => { u.want.set(0, 0, 0); u.turn(t, dt, 5); }, () => { const e = dirOf(u.aim); u.dash(e, 26, .2, .1); u.jets(1.5); S.after(.08, () => { B.sweep(u, { range: 3.8, arc: 1.7, dmg: u.dmg * 1.8, gold: true, push: 24, up: 4, c: [2.6, 1.6, .4], spark: 'shield' }); B.fx.wall(u.mid().addScaledVector(e, 1.6), 1.9, 2.6, 2.6, .3, { style: 0, c0: [2.6, 1.6, .4], c1: [1, .5, .1], ground: false }); B.audio.play('clash', { p: u.pos, v: .8 }); }); }); return; } if (d < 20) { u.cd = rand(2, 3); const S = u.script(.4); S.every(.11, 3, () => tracer(u, B, { v: 42, c: [2.6, 1.8, .5] })); } } },
  /** Keeps its distance and empties shoulder pods in a rising fan. */
  missile: { tick(u, B, t, d) {
    if (u.busy > 0) { u.want.multiplyScalar(.9); return; } if (d < 15) u.flee(t, 1.15); else u.orbit(t, d, 25, .75, .3); if (u.cd > 0 || d > 40 || !token(B, 2, .9)) return; u.cd = rand(4.2, 5.8); const S = u.script(1.3); u.pose('spread', 1.2); B.tell(u, .4, false); B.audio.play('lock', { p: u.pos, v: .5 });
    S.every(.09, 6, i => { const s = i % 2 ? 1 : -1, p = u.rig.at(s > 0 ? J.padL : J.padR, 0, .55, .1), f = dirOf(u.aim), e = vec(f.x * .5 + f.z * s * .55, 1.25, f.z * .5 - f.x * s * .55); B.missile(u, { p, d: e, tgt: t, seek: 0, home: 2.3, homeUp: 1.4, lag: .28, v: 15, vMax: 33, acc: 26, life: 4, dmg: u.dmg, boom: 2.0, size: .8, red: true, flame: [2.8, 1.1, .3] }); B.boom.muzzle('missile', p, e, null, .7); B.audio.play('missile', { p, v: .45, r: 1.2 }); }, .4);
  } },
  /** Drives a firing line and stops to put a heavy shell where you are heading. */
  tank: { tick(u, B, t, d) {
    if (u.busy > 0) { u.want.multiplyScalar(.85); return; } u.orbit(t, d, 22, .9, .5); if (u.cd > 0 || !u.see || d > 34 || !token(B, 3, .7)) return; u.cd = rand(2.6, 3.8); const S = u.script(1); const b = B.fx.beam(u.muzzle(0), dirOf(u.aim), 1, .02, Infinity, { style: 0, c0: [1.6, .7, .2], c1: [.9, .3, .1] }); S.undo(() => b.stop(.05)); S.tween(.55, (k, dt) => { u.turn(t, dt, 4); const p = u.muzzle(0), e = u.shotDir(p, 52); b.set(p, e, 7 + 14 * k, .02 + k * .03); }, () => { b.stop(.05); const p = u.muzzle(0), e = u.shotDir(p, 52); B.shoot(u, { p, d: e, v: 52, dmg: u.dmg, r: .4, shape: 3, len: 1.6, wid: .42, c: [2.8, 1.3, .35], type: 'shell', life: 1.2, boom: 2.6, kind: 'dirt', crater: .12, push: 10, trail: { kind: 1, color: [.40, .38, .36], width: .1, grow: .6, step: 1.2, life: .5 } }); B.boom.muzzle('shell', p, e, null, 1.9); B.ps.dust(u.pos, 9, { r: 1.2, out: 6, up: .8 }); u.rig.recoil = 1; u.shove(e, -6); B.audio.play('cannon', { p, v: .8 }); });
  } },
  /** Parks far away and walks a rocket carpet over the player's route. */
  barrage: { init(u) { u.onDying = () => { const p = u.mid(); u.B.after(.12, () => { u.B.blast(p, 6, 55, null, { kind: 'he', all: true, by: null }); for (let i = 0; i < 6; i++) u.B.ps.sparks(p, 5, { dir: vec(rand(-1, 1), rand(.6, 1.4), rand(-1, 1)), spread: .2, speed: 24, life: .8, size: .1 }); }); }; },
    tick(u, B, t, d) { if (u.busy > 0) { u.want.multiplyScalar(.8); return; } if (d < 24) u.flee(t, 1); else u.orbit(t, d, 38, .7, .2); if (u.cd > 0 || d > 56 || !token(B, 1, 1.6)) return; u.cd = rand(6, 8); const S = u.script(1.8); B.tell(u, .5, false); B.audio.play('alarm', { p: u.pos, v: .35 }); const c = ahead(B, t, 1.6, .9), a = yawOf(t.vel.x, t.vel.z) + (Math.hypot(t.vel.x, t.vel.z) < 2 ? rand(TAU) : 0); S.every(.11, 8, i => { const k = i - 3.5, q = vec(c.x + Math.sin(a) * k * 2.6 + rand(-1.8, 1.8), 0, c.z + Math.cos(a) * k * 2.6 + rand(-1.8, 1.8)); q.y = B.world.height(q.x, q.z); const p = u.muzzle(i), T = 1.7; toss(u, B, p, q, T, { g: 34, r: 2.9, dmg: u.dmg, prop: 'missile', snd: 'missile', trail: { kind: 1, color: [.55, .5, .46], width: .16, grow: .9, step: .8, life: 1 } }); B.boom.muzzle('missile', p, vec(0, .8, 0), null, .8); u.rig.recoil = .4; }, .5); } },
  /** Squats and drops shells on your head; stamps when you come close. */
  mortar: { tick(u, B, t, d) {
    if (u.busy > 0) { u.want.multiplyScalar(.8); return; } u.orbit(t, d, 27, .7, .3); if (u.cd > 0) return; if (d < 6.5) { u.cd = rand(2.6, 3.4); const S = u.script(1.5); B.tell(u, .6, false); marker(B, u.pos, 7, .6, RED); u.rig.squash = -.25; S.after(.6, () => { u.rig.squash = .7; B.blast(u.mid().setY(u.pos.y + .4), 7, u.dmg, u, { noFx: true, push: 20, up: 6, red: true }); B.fx.ring(u.pos, 7.4, .5, { style: 3, c0: [2, 1.1, .5], c1: [.6, .25, .1] }); B.ps.dust(u.pos, 22, { r: 1.4, out: 13, up: 2 }); B.world.crater(u.pos, 3, .4); B.world.chunks(u.pos, 8, .5, 9); B.shake(.3); B.audio.play('stepbig', { p: u.pos }); }); return; }
    if (d > 46 || !token(B, 2)) return; u.cd = rand(4, 5.4); const S = u.script(1.7); B.tell(u, .4, false); S.every(.42, 2, i => { const T = 1.5, q = ahead(B, t, T, i ? .3 : .85), p = u.muzzle(0); toss(u, B, p, q, T, { g: 40, r: 4.4, dmg: u.dmg, size: 1.7, kind: 'dirt', crater: .3 }); B.boom.muzzle('shell', p, vec(0, 1, .2), null, 2); B.ps.dust(u.pos, 10, { r: 1.2, out: 6, up: .8 }); u.rig.squash = .45; }, .4);
  } },
  /** Skitters round the player pouring out cyan bolts, and hops when pressed. */
  strafe: { tick(u, B, t, d) {
    const m = u.mem; u.orbit(t, d, 14, 1.25, 1); m.hop = (m.hop ?? rand(2, 4)) - u.dtk; if (m.hop <= 0 && u.ground && u.last < 1.2) { m.hop = rand(2.6, 4.4); const e = dirOf(u.aim + u.side * 1.5); u.jump(10); u.dash(e, 22, .32, .5); B.audio.play('jump', { p: u.pos, v: .5 }); B.ps.dust(u.pos, 7, { r: .8, out: 5, up: 1 }); } if (u.busy > 0 || u.cd > 0 || !u.see || d > 24) return; u.cd = rand(1.8, 2.8); const S = u.script(.95); S.every(.075, 11, i => { const p = u.muzzle(i), e = u.shotDir(p, 50, .05); B.shoot(u, { p, d: e, v: 50, dmg: u.dmg * .62, shape: 1, len: .9, wid: .26, c: CYAN, life: .6 }); B.boom.muzzle('beam', p, e, CYAN, .5); u.rig.recoil = .1; if (i % 2 === 0) B.audio.play('pulse', { p, v: .32, r: 1.35 }); });
  } },
  /** Hovers in a loose ring; damaged ones dive. */
  drone: { init(u) { u.keep = rand(8, 13); u.alt = rand(-1, 1.6); }, tick(u, B, t, d, dt) {
    const m = u.mem; if (m.dive) return; if (u.hp < u.max * .5 && d < 18 && u.see && chance(dt * .8) && token(B, 2, .6)) { m.dive = 1; u.cancel(); B.tell(u, .5, false); const S = u.script(3); S.tween(.5, (k, e) => { u.turn(t, e, 10); u.alt = k * 2; }, () => { const a = u.pos.clone(), q = ahead(B, t, .45, .8), T = .5, b = vec(q.x, q.y + 1.4, q.z); u.ghostWalk = true; marker(B, q, 2.8, T, RED); u.hover = true; const f0 = u.fly; u.fly = 0; S.undo(() => { u.fly = f0; }); B.audio.play('missile', { p: a, r: 1.6, v: .6 }); S.tween(T, k => { u.pos.lerpVectors(a, b, k * k); u.vel.set(0, 0, 0); u.vy = 0; B.ps.motes(u.pos, 2, { r: .3, h: .2, up: .5, out: 1, life: .4, size: .16, c0: [3, 1.4, .3], c1: [1.5, .2, .02], cell: P.ember }); }, () => { B.blast(b, 3.1, u.dmg * 3.2, u, { kind: 'he', red: true, push: 8 }); B.kill(u, null); }); }); return; }
    u.orbit(t, d, u.keep, 1, .9); u.alt = damp(u.alt, Math.sin(u.t * .7 + u.side) * 1.2, 1.5, dt); if (u.busy > 0 || u.cd > 0 || !u.see || d > 18) return; u.cd = rand(1.7, 2.9); const S = u.script(.4); S.every(.09, 3, i => tracer(u, B, { i, v: 44, len: .8, wid: .12, snd: 'burst', vol: .2, c: [2.7, 1.7, .5] }));
  } },
  /** Flies straight attack runs, raking the ground and dropping a stick of bombs. */
  gunship: { init(u) { u.turnK = 1.9; }, tick(u, B, t, d, dt) {
    const m = u.mem; if (!m.run) { const a = yawOf(t.pos.x - u.pos.x, t.pos.z - u.pos.z) + u.side * .12; m.run = { d: dirOf(a), t: 0, bomb: chance(.5), n: 0 }; } const r = m.run; r.t += dt; const past = (u.pos.x - t.pos.x) * r.d.x + (u.pos.z - t.pos.z) * r.d.z, edge = Math.hypot(u.pos.x, u.pos.z) > B.world.radius - 10 && r.t > 1.5; if (past > 20 || r.t > 9 || edge) { u.side *= -1; m.run = null; u.go(t.pos.x, t.pos.z, 1); return; }
    u.want.set(r.d.x, 0, r.d.z).multiplyScalar(d < 26 && past < 6 ? .95 : 1.35); u.face(yawOf(r.d.x, r.d.z), 2.2, dt); u.alt = damp(u.alt || 0, past > -24 && past < 4 ? -1.6 : 1.4, 1.4, dt); u.rig.pitch = damp(u.rig.pitch, .35, 3, dt); if (u.busy > 0) return; const f = Math.abs(angleTo(u.aim, yawOf(t.pos.x - u.pos.x, t.pos.z - u.pos.z)));
    if (r.bomb && past > -9 && past < 0 && token(B, 2)) { r.bomb = false; const S = u.script(.8); S.every(.16, 4, () => { const p = u.mid(), q = B.floor(p.x + r.d.x * 5, p.z + r.d.z * 5); toss(u, B, p, q, .95, { g: 20, r: 3.1, dmg: u.dmg * 2.2, size: 1.2, snd: 'missile' }); }); return; } if (u.cd > 0 || f > .75 || past > -5 || d > 30) return; u.cd = rand(.9, 1.5); const S = u.script(1); B.audio.play('gat', { p: u.pos, v: .6, r: .8 }); S.every(.055, 14, i => { const p = u.muzzle(i), e = u.shotDir(p, 62, .06); B.shoot(u, { p, d: e, v: 62, dmg: u.dmg * .55, shape: 3, len: 1.7, wid: .17, c: [2.8, .9, .3], type: 'shell', life: .7, hitK: 'armor' }); B.boom.muzzle('shell', p, e, null, .6); });
  } },
  /** Runs a repair beam to the most damaged ally and hides behind it. */
  medic: { tick(u, B, t, d, dt) {
    const m = u.mem; let a = m.a; m.at = (m.at || 0) - dt; if (m.at <= 0 || !a || !a.alive) { m.at = .6; a = null; let s = 1e9; for (const o of B.T[u.team]) { if (o === u || !o.alive || o.structure || o.boss || o.def.ai === 'medic') continue; const q = o.hp / o.max * 40 + dist2(o.pos, u.pos) * .6; if (q < s) { s = q; a = o; } } m.a = a; }
    if (!a) { if (d < 14) u.flee(t, 1.1); else u.orbit(t, d, 20, .7); if (u.cd <= 0 && u.see && d < 20) { u.cd = 2.4; const S = u.script(.4); S.every(.12, 3, () => tracer(u, B, { v: 40, c: GREEN, shape: 0, mk: 'beam', type: 'beam' })); } if (m.b) { m.b.stop(.1); m.b = null; } return; }
    const w = vec(a.pos.x - t.pos.x, 0, a.pos.z - t.pos.z).normalize(); u.go(a.pos.x + w.x * 5.5, a.pos.z + w.z * 5.5, 1.1); const q = dist2(a.pos, u.pos), on = q < 12 && a.hp < a.max; if (on) { u.aim = yawOf(a.pos.x - u.pos.x, a.pos.z - u.pos.z); const p = u.muzzle(0), e = a.mid().sub(p), L = e.length(); e.normalize(); if (!m.b) { m.b = B.fx.beam(p, e, L, .16, Infinity, { style: 2, strands: 2, c0: [1.2, 2.6, 1.4], c1: GREEN }); B.audio.play('heal', { p: u.pos, v: .4 }); u.clean = () => { m.b && m.b.stop(.1); m.b = null; }; } m.b.set(p, e, L, .16); a.hp = Math.min(a.max, a.hp + (18 + a.max * .035) * dt); if (chance(dt * 12)) B.ps.motes(a.mid(), 1, { r: a.r, h: 2, up: 2, life: .7, size: .14, c0: GREEN, c1: [.1, .8, .3] }); } else if (m.b) { m.b.stop(.12); m.b = null; }
  } },
};
void zap; void smooth; void easeOut; void mixW; void SWARM; void N;

/* ---------- line units ---------- */
const DEFS = {};
export const foeDef = id => DEFS[id] ||= { ...FOES[id], id, glow: hdr(FOES[id].r.pal[5], 2.5) };
export const AFFIX = {
  aegis: { n: '护盾', c: [.5, 1.4, 2.6], on(u) { u.barrier = u.barrierMax = u.max * .6; } }, fury: { n: '狂躁', c: [2.7, .4, .2], on(u) { u.speed *= 1.3; u.dmgK *= 1.25; u.mem.cdk = 1.5; } },
  volatile: { n: '殉爆', c: [2.8, 1.3, .2], on(u) { const f = u.onDying; u.onDying = (a, b) => { const p = u.mid(), B = u.B; marker(B, u.pos, 5, .7, [2.8, 1, .2]); B.after(.7, () => B.blast(p, 5, 42, null, { kind: 'fire', all: true, by: null, burn: 2 })); return f && f(a, b); }; } }, mend: { n: '自愈', c: [.5, 2.5, .9], on(u) { u.mem.regen = .03; } },
};
export class Foe extends Brain {
  constructor(B, id, o = {}) { const d = foeDef(id); super(B, d, { ...o, hp: d.hp * (o.hpK || 1), key: id, palette: o.palette }); this.id = id; this.ai = AI[d.ai]; this.ai.init && this.ai.init(this); this.rig.u.tint.value.setRGB(...d.glow); this.rig.u.tintK.value = .07; if (o.elite) { this.elite = AFFIX[o.elite]; this.max = this.hp = this.max * 1.8; this.elite.on(this); this.rig.u.tint.value.setRGB(...this.elite.c); this.rig.u.tintK.value = .5; } }
  think(dt) {
    this.dtk = dt; const m = this.mem; if (this.busy > 0) this.busy -= dt; if (this.cd > 0) this.cd -= dt * (m.cdk || 1); if (m.regen && this.last > 1.5) this.hp = Math.min(this.max, this.hp + this.max * m.regen * dt); if (this.entering) return; if (!this.free) { this.want.set(0, 0, 0); this.boosting = false; if (!m.stunned) { m.stunned = true; this.cancel(); } return; } m.stunned = false; const t = this.sense(dt); if (!t) { this.boosting = false; return this.idle(dt); } const d = dist2(t.pos, this.pos) - t.r; if (this.busy <= 0 && this.ai !== AI.gunship) this.turn(t, dt); this.ai.tick(this, this.B, t, d, dt); if (this.boosting && chance(.35)) this.jets(.6);
  }
}
/** Bring a unit in: drop pod, rising from the ground, data warp, or flying in from the edge. */
export function enter(u, how) {
  const B = u.B, w = B.world, p = u.pos, g = w.height(p.x, p.z); u.entering = true; const done = () => { u.entering = false; u.drop('inv'); }; u.give('inv', 3);
  if (how === 'fly') { const a = yawOf(p.x, p.z), e = p.clone(); p.set(Math.sin(a) * 86, w.height(Math.sin(a) * 86, Math.cos(a) * 86) + u.fly + 16, Math.cos(a) * 86); u.aim = u.yaw = a + Math.PI; u.alt = 16; u.tween(1.3, k => { u.alt = 16 * (1 - k); u.want.set(e.x - p.x, 0, e.z - p.z).normalize().multiplyScalar(2.2); }, done); return u; }
  if (how === 'rise') { u.liftH = -5.4 * u.s; p.y = g - 5.4 * u.s; u.give('lift', 1.15); u.rig.snapFeet = true; B.ps.dust(p.clone().setY(g), 16, { r: 1.4, out: 5, up: 3, s1: 3 }); w.crater(p, 2.4, .35); B.audio.play('rock', { p, v: .6 }); u.tween(1.1, k => { u.liftH = -5.4 * u.s * (1 - easeOut(k)) || -.001; p.y = g + u.liftH; if (chance(.3)) w.chunks(vec(p.x, g + .3, p.z), 1, .3, 6); }, () => { u.drop('lift'); u.liftH = 0; u.rig.snapFeet = true; done(); }); return u; }
  if (how === 'warp') { const c = u.def.glow; B.fx.wall(p, 1.5, 1.2, 9, 1.1, { style: 4, c0: mixW(c, .3), c1: c }); B.audio.play('blink', { p, v: .5, r: .7 }); u.rig.u.tint.value.setRGB(...c); u.tween(1, k => { u.rig.u.ghost.value = 1 - k; }, () => { u.rig.u.ghost.value = 0; u.rig.u.tint.value.setRGB(...(u.elite ? u.elite.c : c)); done(); }); return u; }
  if (how === 'walk') { u.after(.4, done); return u; }
  const H = B.ceiling ? B.ceiling - 5 : 46, V = B.ceiling ? 14 : 40; p.y = g + H; u.ground = false; u.hover = true; u.vy = -V; const T = H / V; marker(B, vec(p.x, g, p.z), 2.2, T, sc(u.def.glow, .7), 1); u.tween(T, () => { u.vy = -V; const d = vec(0, -1, 0); for (const x of [-.3, .3]) B.ps.jet(u.rig.at(J.pelvis, x, -.5, -.3), d, 1.8, [2.8, 1.6, .7], [1.4, .4, .1], 1); if (chance(.5)) B.ps.smoke(u.mid(), 1, { r: .4, up: 6, life: 1, s0: .5, s1: 1.6, op: .3 }); }); const l = u.onLand; u.onLand = v => { u.hover = false; u.onLand = l; done(); l && l(v); }; u.after(T + .5, () => { if (u.entering) { u.hover = false; done(); } }); return u;
}
export const entryFor = (B, u) => (u.fly ? 'fly' : { cavern: 'rise', zero: 'warp', abyss: chance(.5) ? 'rise' : 'warp' }[B.sector.id] || 'drop');
export function spawnFoe(B, id, o = {}) { const u = new Foe(B, id, o); if (o.yaw === undefined && B.player) u.yaw = u.aim = u.rig.yaw = u.rig.aim = yawOf(B.player.pos.x - u.pos.x, B.player.pos.z - u.pos.z); B.add(u); if (o.enter !== null) enter(u, o.enter || entryFor(B, u)); return u; }
