// A pilot for any of the 22 machines: flies rivals in the arena, the demo behind the title, and the automated tests.
import { vec, dirOf } from './battle.js';
import { rand, chance, clamp, damp, dist2, yawOf, TAU } from '../shared/core/util.js';

/** lv 0..1 sets reaction time, dodge and parry odds, and how quickly skills are chained. */
export class Pilot {
  constructor(u, { lv = .7, calm = 0 } = {}) { this.u = u; this.lv = lv; this.calm = calm; this.t = 0; this.side = chance(.5) ? 1 : -1; this.flip = 2; this.next = rand(.8, 1.6); this.dodgeCd = 0; this.off = 0; this.tw = 0; this.fe = 0; this.see = false; this.seeT = 0; this.jumpCd = rand(3, 6); this.dir = vec(); this.used = new Set(); }
  /** Fill the unit's intent for one frame. */
  think(dt) {
    const u = this.u, B = u.B, I = u.I; I.mx = I.mz = 0; I.fire = I.boost = I.up = false; I.yaw = null; I.p = null; I.manual = false; if (!u.alive) return; this.t += dt; for (const k of ['flip', 'next', 'dodgeCd', 'jumpCd', 'seeT']) this[k] -= dt;
    let t = u.lock && u.lock.alive && !u.lock.phantom ? u.lock : null; if (!t || this.t - (this.pick || -9) > 1) { this.pick = this.t; const n = this.choose(); if (n) t = n; u.lock = t; }
    if (!t) { const q = this.goal || vec(0, 0, 0); this.walk(q.x, q.z, .8, dt); return; }
    if (!u.autoAim) { I.yaw = yawOf(t.pos.x - u.pos.x, t.pos.z - u.pos.z); I.tgt = t; }
    const d = dist2(t.pos, u.pos) - t.r, melee = !!u.prim.melee, reach = Math.min(u.prim.range || 30, 60); if (this.seeT <= 0) { this.seeT = .2; this.see = B.los(u.mid(), t.mid()); }
    const low = u.hp < u.max * .32, keep = melee ? 2.2 : clamp(reach * .46, 9, 22) + (low ? 6 : 0); if (this.flip <= 0) { this.flip = rand(1.4, 3.4); if (chance(.5)) this.side *= -1; }
    if (melee && d > 3.4 || !melee && (d > keep * 1.5 || !this.see)) { this.walk(t.pos.x, t.pos.z, 1, dt); I.boost = d > 16 && u.en > 50; } else { const a = yawOf(u.pos.x - t.pos.x, u.pos.z - t.pos.z) + this.side * (melee ? .8 : .5); this.walk(t.pos.x + Math.sin(a) * keep, t.pos.z + Math.cos(a) * keep, melee ? .7 : .95, dt); }
    I.fire = melee ? d < 5.4 + (u.reachK || 1) : this.see && d < reach + 4;
    this.survive(dt, t, d); if (this.next <= 0) this.act(t, d);
    if (this.jumpCd <= 0) { this.jumpCd = rand(4, 9); if (chance(.5) && u.en > 45) I.jump = true; } if (!u.ground && u.en > 60 && chance(.7)) I.up = true;
  }
  /** Hostiles as this pilot sees them: bait passes for the real thing until it is seen through, sooner at a higher level. */
  foes() { const B = this.u.B, n = 1 - this.u.team; if (!B.decoys.length) return B.T[n]; if (this.t > (this.doubt || 0)) { this.doubt = this.t + 1.5; this.fooled = chance(1 - this.lv * .5); } return this.fooled ? B.prey(n) : B.T[n]; }
  choose() { const u = this.u; let b = null, s = 1e9; for (const x of this.foes()) { if (!x.alive || x.phantom || x.untouchable || x.has('cloak')) continue; let q = dist2(x.pos, u.pos) - (x.decoy ? 8 : 0) + (x.structure ? 14 + (x.hurtK < .2 ? 60 : 0) : 0) - (x.boss ? 4 : 0) + (x.hp / Math.max(1, x.max)) * 5; if (x.fly && u.prim.melee) q += 16; if (q < s) { s = q; b = x; } } return b; }
  walk(x, z, k, dt) {
    const u = this.u, B = u.B, R = B.world.radius - 6, q = Math.hypot(x, z); if (q > R) { x *= R / q; z *= R / q; } let dx = x - u.pos.x, dz = z - u.pos.z; const L = Math.hypot(dx, dz); if (L < .8) return; let yaw = yawOf(dx, dz); this.fe -= dt; if (this.fe <= 0) { this.fe = .13; const a = vec(u.pos.x, u.pos.y + 1.3, u.pos.z), e = vec(), look = Math.min(L, 9), open = o => { e.set(u.pos.x + Math.sin(yaw + o) * look, u.pos.y + 1.3, u.pos.z + Math.cos(yaw + o) * look); return Math.hypot(e.x, e.z) < R + 3 && !B.world.ray(a, e, u.r + .2) && !B.hot.some(h => dist2(h.p, e) < h.r && dist2(h.p, u.pos) > h.r); }; this.tw = 0; if (!open(0)) for (const o of [.5, .95, 1.45, 2.1]) { if (open(o * this.side)) { this.tw = o * this.side; break; } if (open(-o * this.side)) { this.tw = -o * this.side; this.side *= -1; break; } } }
    this.off = damp(this.off, this.tw, 12, dt); yaw += this.off; u.I.mx = Math.sin(yaw) * k; u.I.mz = Math.cos(yaw) * k;
  }
  /** Step out of red circles, dash heavy shots, answer gold strikes with steel. */
  survive(dt, t, d) {
    const u = this.u, B = u.B, I = u.I, lv = this.lv; for (const h of B.hot) { const q = dist2(h.p, u.pos); if (q > h.r + u.r + .4) continue; const left = h.end - B.time, a = q > .3 ? yawOf(u.pos.x - h.p.x, u.pos.z - h.p.z) : rand(TAU); I.mx = Math.sin(a); I.mz = Math.cos(a); if (left < .34 && this.dodgeCd <= 0 && chance(.25 + lv * .6)) this.dash(I.mx, I.mz); break; }
    for (const m of B.marks) { if (m.u.team === u.team || m.seen) continue; const left = m.life - m.t, q = dist2(m.u.pos, u.pos); if (left > .14 || q > 26) continue; m.seen = true; if (m.gold && chance(lv)) { const T = rand(.10, .30); u.after(T, () => { I.melee = true; }); u.after(T + .33, () => { if (chance(lv)) I.melee = true; }); } else if (!m.gold && this.dodgeCd <= 0 && chance(lv * .8)) { const s = dirOf(yawOf(m.u.pos.x - u.pos.x, m.u.pos.z - u.pos.z) + Math.PI / 2 * this.side); u.after(rand(.05, .2), () => u.alive && this.dash(s.x, s.z)); } }
    if (this.dodgeCd <= 0) { const m = u.mid(); for (const s of B.shots) { if (s.team === u.team || s.dmg < 14 || !s.p || !s.d) continue; const w = m.clone().sub(s.p), L = w.length(); if (L > 11 || L < 1 || w.dot(s.d) < L * .94) continue; if (chance(lv * .5)) this.dash(s.d.z * this.side, -s.d.x * this.side); else this.dodgeCd = .35; break; } }
    if (d < 4.2 && !u.prim.melee && chance(dt * (1.2 + lv))) I.melee = true; if (u.prim.melee && t.boss && chance(dt * .6 * lv) && u.en > 40) I.dash = true;
  }
  dash(x, z) { const I = this.u.I; if (this.dodgeCd > 0) return; I.dash = true; I.dashDir = { x, z }; this.dodgeCd = rand(.7, 1.3) + (1 - this.lv); this.u.after(.05, () => { I.dashDir = null; }); }
  act(t, d) {
    const u = this.u; this.next = rand(.5, 1.2) + (1 - this.lv) * 1.6 + this.calm; if (u.fury >= 100 && d < 26 && !(u.awake > 0)) { u.I.ult = true; return; } if (u.busy > .1) { this.next = .2; return; }
    const L = u.slots.map((s, i) => ({ s, i })).filter(({ s }) => s.sk && !s.sk.passive && s.cd <= 0 && u.en >= (s.sk.en ?? 20) + 8).filter(({ s }) => { const k = s.sk, r = k.range || 0; if (k.stealth) return d < 24 && u.hp < u.max * .8; if (s.id === 'repair') return u.hp < u.max * .6; if (s.id === 'lowfly' || s.id === 'blink' || s.id === 'airblink') return d > 14; if (k.aim === 'self') return r < 1 || d < Math.max(5, r * .8); return d < r * .95 && (k.aim === 'area' || this.see); }); if (!L.length) { this.next = .4; return; }
    const o = L.sort((a, b) => (this.used.has(a.s.id) ? 1 : 0) - (this.used.has(b.s.id) ? 1 : 0) + rand(-.4, .4))[0]; this.used.add(o.s.id); if (this.used.size >= u.slots.length - 1) this.used.clear(); u.I.use.push([o.i, undefined]); this.last = o.s.id;
  }
}
/** Hand a machine to the computer. */
export function autopilot(u, o) { const p = new Pilot(u, o), f = u.think.bind(u); u.pilot = p; u.think = dt => { if (u.alive && !u.entering && !u.frozen) p.think(dt); f(dt); }; return p; }
