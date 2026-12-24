// Shared stagecraft for skills: drones, markers, charges, teleports, wires, big props.
import * as THREE from 'three';
import { vec, dirOf, P, SWARM, sc, mixW } from './battle.js';
import { Props } from '../shared/core/props.js';
import { rand, TAU, clamp, dist2, smooth, yawOf, damp } from '../shared/core/util.js';

export const UP = vec(0, 1, 0); export const N = (B, n) => Math.max(1, Math.round(n * ({ low: .5, mid: .8, high: 1 }[B.engine.tierId] || .8)));
export const at = (u, d, k, y = 0) => vec(u.pos.x + d.x * k, u.pos.y + y, u.pos.z + d.z * k);
/** Particles pulled into a moving point while a weapon charges. */
export function gather(u, B, from, dur, { c, count = 3000, rad = 5, size = .05, grow = 1.2 } = {}) { const q = from().clone(); const col = c || u.def.glow; B.sw.spawn(SWARM.converge, { pos: q, count, dur: dur + .1, rad, speed: 1.1, aux: 2.4, size, streak: 1.4, fade: .12, colors: (q => [mixW(sc(col, .9 * q), .5), sc(col, q), sc(col, .5 * q)])(clamp(Math.sqrt(2600 / count), .34, 1)), follow: q }); const b = B.fx.ball(q, .1, dur, { style: 2, c0: mixW(sc(col, 1.1), .5), c1: col, disp: .12 }); u.tween(dur, k => { q.copy(from()); b.mesh.position.copy(q); b.mesh.scale.setScalar(.1 + grow * k * k); if (Math.random() < .5) B.ps.flare(q, (.6 + k) * grow, col, .07); }); B.audio.play(dur > .8 ? 'charge' : 'gather', { p: u.pos, r: dur > .8 ? 1 : .8 / dur }); return q; }
/** Ground strike marker with a countdown fill. */
export const marker = (B, p, r, t, c = [2.4, .5, .2], style = 6) => { if (c[0] > 1.8 && c[1] < 1.6) B.hot.push({ p: p.clone(), r, end: B.time + t }); return B.fx.ring(p, r, t, { style, c0: c, c1: sc(c, .4), lift: .2, tick: (it, dt, k) => { it.u.fill.value = k; } }); };
/** Launch velocity that lands on q after t seconds under gravity g. */
export const lob = (p, q, t, g) => vec((q.x - p.x) / t, (q.y - p.y) / t + g * t / 2, (q.z - p.z) / t);
/** Instant relocation with ghosts at both ends. */
export function blinkTo(u, B, q, c, { quiet, streak = true } = {}) { const a = u.mid(); B.ghosts.spawn(u.rig, sc(c, .7), .45, { k: 1.1 }); const dy = u.pos.y - B.world.height(u.pos.x, u.pos.z); u.pos.x = q.x; u.pos.z = q.z; if (!u.ghostWalk) B.world.resolve(u.pos, u.r); u.pos.y = q.y !== undefined && q.air ? q.y : B.world.height(u.pos.x, u.pos.z) + (u.ground ? 0 : dy); u.vel.multiplyScalar(.2); u.rig.snapFeet = true; const b = u.mid(); if (streak) for (let i = 0, n = N(B, 9); i < n; i++) { const p = a.clone().lerp(b, i / n); B.ps.put(p.x, p.y + rand(-1, 1), p.z, rand(-1, 1), rand(-1, 1), rand(-1, 1), .35, .12, .02, 2, 0, mixW(c, .4), c, P.dot, 1.5); } B.ps.flare(b, 2.6, mixW(c, .4), .12); if (!quiet) B.audio.play('blink', { p: u.pos }); }
/** Drone group. want(b, t) gives the resting place, act(b, dt) its attack. */
export function bits(u, B, { n = 6, kind = 'drone', dur = 8, size = 1, tint, want, act, end, k = 6, fade = true }) {
  const list = Array.from({ length: n }, (_, i) => { const h = B.props.take(kind); const p = u.rig.at(15, 0, .2, -.6); h.p.copy(p); h.s = .01; if (tint) h.c = tint; return { h, i, n, p: h.p, v: vec(), cd: .4 + i * .13, f: vec(0, 0, 1), t: 0, rib: null, s: size }; });
  return B.zone({ p: u.pos, team: u.team, dur, bits: list, tick(z, dt) { if (!u.alive) return false; for (const b of list) { if (b.h.dead) continue; b.t += dt; const out = fade ? clamp((z.dur - z.t) / .35, 0, 1) : 1; b.h.s = b.s * Math.min(1, b.t * 4) * out; if (act && act(b, dt, z) === true) { Props.aim(b.h.q, b.f, b.roll || 0); continue; } const w = want(b, z.t); b.p.x = damp(b.p.x, w.x, k, dt); b.p.y = damp(b.p.y, w.y, k, dt); b.p.z = damp(b.p.z, w.z, k, dt); if (b.look) b.f.copy(b.look).sub(b.p).normalize(); Props.aim(b.h.q, b.f, b.roll || 0); } }, end(z) { for (const b of list) { if (b.rib) B.fx.ribbons.end(b.rib); b.h.free(); } end && end(z); } });
}
/** Chain or wire drawn with link props between two moving points. */
export function chain(B, n, kind = 'link', size = 2.1, tint) { const L = Array.from({ length: n }, () => { const h = B.props.take(kind); h.s = size; if (tint) h.c = tint; return h; }); const d = vec(); return { set(a, b, sag = .5) { d.copy(b).sub(a); for (let i = 0; i < n; i++) { const k = (i + .5) / n; L[i].p.copy(a).addScaledVector(d, k); L[i].p.y -= Math.sin(k * Math.PI) * sag; Props.aim(L[i].q, d, i % 2 ? 0 : Math.PI / 2); } }, free() { for (const h of L) h.free(); } }; }
/** Points of a star polygon around p. */
export const star = (B, p, r, n, rot = 0) => Array.from({ length: n }, (_, i) => { const a = rot + i / n * TAU; const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; return vec(x, B.world.height(x, z), z); });
/** Break every rock within w of the ground line a-b. */
export function carve(B, a, b, w, dmg, dir) { const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1; for (const s of B.world.solids.slice()) { const t = clamp(((s.x - a.x) * dx + (s.z - a.z) * dz) / L2, 0, 1); if (Math.hypot(s.x - a.x - dx * t, s.z - a.z - dz * t) < w + s.r) B.world.hurt(s, dmg, vec(s.x, s.y + s.h * .4, s.z), dir); } }
/** Pull (k>0) or push units of the other team around a point. */
export function draw(B, p, r, k, team, dt, min = 1) { for (const t of B.T[1 - team]) { if (!t.alive) continue; const dx = p.x - t.pos.x, dz = p.z - t.pos.z, d = Math.hypot(dx, dz); if (d > r || d < min) continue; const f = k * (1 - d / r * .55) * (t.boss ? .22 : t.kind === 'tank' ? .7 : 1) * dt / d; t.pos.x += dx * f; t.pos.z += dz * f; } }
/** Spectrum colour in HDR. */
export const hue = (h, k = 2.4) => { const c = new THREE.Color().setHSL(h % 1, 1, .5); return [c.r * k + .15, c.g * k + .15, c.b * k + .15]; };
export const segs = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n));
/** A stretched shock body in front of a charging machine. */
export function ram(u, B, dur, { c0, c1, style = 5, r = 2.6, len = 5.4, ahead = 1.2 } = {}) { return B.fx.ball(u.mid(), 1, dur, { style, c0, c1, disp: style === 3 ? .4 : 0, tick: it => { const d = u.dashV.lengthSq() > .1 ? vec(u.dashV.x, u.vy || 0, u.dashV.z).normalize() : dirOf(u.aim); it.mesh.position.copy(u.mid()).addScaledVector(d, ahead); Props.aim(it.mesh.quaternion, d); it.mesh.scale.set(r, r, len); } }); }
export { Props, TAU, dist2, smooth, yawOf }; void THREE;
