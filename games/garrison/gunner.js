// The seat: what the player sees. Aim, zoom, recoil, shutters, soft lock, and the camera cuts for arrivals and falls.
import * as THREE from 'three';
import { Mason, S } from './masonry.js';
import { armorMat } from '../shared/core/kit.js';
import { noise2 } from '../shared/core/world.js';
import { clamp, damp, lerp, smooth, easeInOut, wrapAngle } from '../shared/core/util.js';

const V = THREE.Vector3, T1 = new V(), T2 = new V(), D = new V(), UP = new V(0, 1, 0), SHIELD = new Set(['shield']), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const PLATE = [0x4a4c46, 0x37383a, 0x9a835a, 0x26282a, 0x7d7f7c, 0xffd9a0, 0xff8a3a, 0x0c0d0d, 0xb98f52, 0xffd9a0, 0, 0, 0];
const deg = Math.PI / 180;
/** Speed of what a gun throws, for aiming ahead; the others hit at once, or find their own way. */
const FLY = { hammer: 420, stitch: 950, trench: 175 };
/** For how long (in seconds) a tap on the trigger stands: one press, one round, also when it comes a little early. The rotary gun needs that time to spin up to a short burst; the beam lasts as long as the finger. */
const ONE = { hammer: .3, spike: .3, hive: .3, stitch: .2, granny: .3, trench: .3 };
/** For how long (in seconds) a trigger that was let go while the gun could not fire (shutter, shock) still counts. */
const LET = .35;

export class Gunner {
  constructor(W, set) {
    this.W = W; this.set = set; this.yaw = 0; this.pitch = 0; this.z = 0; this.zoomOn = false; this.look = null; this.soft = null; this.far = 900; this.cine = null; this.fired = false; this.roll = 0; this.t = 0; this.hv = this.tapT = this.letT = this.cd = this.shots = 0; this.due = this.bar = false; this.on = this.meet = null; this.vy = this.vp = this.lead = 0; this.ctl = W.ctl = { target: new V(0, 30, 0), fire: false, tap: false, release: false, heavy: false, shut: false, look: null, hand: true, held: false, let: false };
    const k = new Mason(); k.bone(0); k.slot(S.armor).box(2.9, .62, .12, { b: .03 }); k.slot(S.second).at(0, -.27, -.01, q => q.box(2.9, .09, .17, { b: .02 })); k.slot(S.warn); for (let i = -14; i < 15; i++) { const x = i * .10; k.push(x, -.272, .0785); k.poly([[-.040, -.036], [.006, -.036], [.040, .036], [-.006, .036]].map(([x, y]) => ({ x, y, z: 0 }))); k.pop(); } k.slot(S.metal); for (let i = -8; i < 9; i++) for (const y of [.02, .2]) k.at(i * .17, y, .062, Math.PI / 2, 0, 0, q => q.cyl(.012, .012, 6)); k.slot(S.frame); for (const x of [-.8, 0, .8]) k.at(x, .1, .07, q => q.box(.07, .40, .03, { b: .008 })); const g = k.build(PLATE), m = armorMat(W.E.renderer, { skinned: false }), u = m.userData.u; u.pscale.value = .7; u.fill.value = .5; u.dustK.value = 0; u.wear.value = .35; this.pu = u; this.plates = [0, 1].map(() => { const q = new THREE.Mesh(g, m); q.matrixAutoUpdate = false; q.frustumCulled = false; q.visible = false; q.receiveShadow = false; W.E.scene.add(q); return q; }); this.hotP = 0;
  }
  attach(post) { this.yaw = post.yaw ?? post.base; const T = this.W.titan; if (T) { const c = T.chest(T1), p = post.pos; this.yaw = clamp(Math.atan2(-(c.x - p.x), -(c.z - p.z)), -1.25, 1.25); this.pitch = clamp(Math.atan2(c.y - p.y - 3, Math.hypot(c.x - p.x, c.z - p.z)), -.2, .6); } else this.pitch = .02; this.z = 0; this.zoomOn = false; this.cine = null; post.by = this.yaw; post.bp = this.pitch; this.look = this.soft = this.on = this.meet = null; this.hv = this.tapT = this.letT = 0; this.due = false; this.cd = post.cd; }
  /** The hands are off for a moment that has nothing to do with the trigger: a pause, a camera cut. */
  rest() { this.fired = this.due = false; this.hv = this.tapT = this.letT = 0; }
  get fov() { const d = this.W.me ? this.W.me.def : { fov: 46, zoom: 15 }; return lerp(d.fov, d.zoom, easeInOut(this.z)); }
  /** How much a drag should turn the head at the present magnification. */
  get gain() { return Math.tan(this.fov * deg / 2) / Math.tan(23 * deg); }
  play(dur, fn, done) { this.cine = { t: 0, dur, fn, done }; }
  skip() { if (this.cine) { const c = this.cine; this.cine = null; c.done && c.done(); } }

  /** Where a target of _aim() is at this moment, and how large it is. */
  _at(s, o) { const T = this.W.titan; if (s.part) { if (!T || T.dead || !s.part.alive || !T.parts.includes(s.part)) return 0; T.center(s.part, o); return T._rad(s.part); } if (s.esc) { const e = s.esc; if (!e.alive) return 0; o.set(e.p.x, e.p.y + e.d.y, e.p.z); return e.d.r; } if (s.shot.dead) return 0; o.copy(s.shot.p); return 3; }
  /** What the marked target does: where it stands now, through which angle it has moved since the last frame, and how fast it crosses the view. `meet` is where to aim so that a slow shell and a moving escort arrive together. */
  _follow(dt, eye) {
    const s = this.soft, q = s && dt > 0 && this._at(s, T1), ref = q ? s.part || s.esc || s.shot : null, now = ref === this.on; this.on = ref; this.lead = 0; this.meet = null; if (!ref) return null;
    const y0 = Math.atan2(eye.x - s.p.x, eye.z - s.p.z), h0 = Math.atan2(s.p.y - eye.y, Math.hypot(s.p.x - eye.x, s.p.z - eye.z)), y = Math.atan2(eye.x - T1.x, eye.z - T1.z), h = Math.atan2(T1.y - eye.y, Math.hypot(T1.x - eye.x, T1.z - eye.z)), top = .7 * dt, dy = clamp(wrapAngle(y - y0), -top, top), dh = clamp(h - h0, -top, top), k = now ? 1 - Math.exp(-dt * 7) : 1; this.vy += (dy / dt - this.vy) * k; this.vp += (dh / dt - this.vp) * k;
    const id = this.W.me.id, v = FLY[id], t = v ? s.dist / v : 0; if (s.esc && v && id !== 'stitch' && Math.hypot(this.vy, this.vp) * t > .010) /* the rotary gun has marks of its own */ this.meet = { y: y + this.vy * t, h: h + this.vp * t, l: s.dist }; return { y, h, dy, dh, t, size: Math.atan(q / s.dist) };
  }
  /** Help for thumbs: near a target the view turns more slowly, but not in a flick, and while a finger is on the glass it goes along with the target's own movement. With the trigger held and the finger at rest it settles on the target, or for what flies on the place where shell and target will meet; the gun itself trails the view by a ninth of a second. Returns the factor for the player's own turning. */
  _assist(dt, r, f, gain) {
    const s = this.soft, free = 1 - r.fast, wide = .35 + .65 * gain, at = (a, b) => 1 - smooth((s.ang - a) / (b - a)); if (r.hand) { const k = lerp(.5, .85, r.still) * free * at(f.size + .045 * wide, f.size + .10 * wide); this.yaw += f.dy * k; this.pitch += f.dh * k; }
    if (r.fire && r.still > 0) { const t = s.part || this.W.me.id === 'hive' ? 0 : f.t + .11, ly = clamp(this.vy * t, -.10, .10), lh = clamp(this.vp * t, -.10, .10), ey = wrapAngle(f.y + ly - this.yaw), eh = f.h + lh - this.pitch; this.lead = Math.hypot(ly, lh); if (Math.min(s.ang, Math.hypot(ey, eh)) < .07 * wide) { const k = Math.min(1, dt * 1.8) * r.still; this.yaw += ey * k; this.pitch += eh * k; } }
    return 1 - .40 * free * at(f.size * .8, f.size + .030 * wide + .006);
  }

  /** r: dx, dy in radians, fire, heavy, shut, zoom (toggle edge) or zoomHeld, assist, and for it: hand (a finger is aiming), fast (0 to 1: turning on purpose), still (0 to 1: at rest) */
  update(dt, r) {
    const W = this.W, cam = W.E.camera; this.t += dt; if (this.cine) { const c = this.cine; c.t += dt; c.fn(cam, Math.min(1, c.t / c.dur), c.t); this._quake(cam, dt, .6); cam.updateMatrixWorld(); W.ear.copy(cam.position); for (const q of this.plates) q.visible = false; W.me && (W.me.em.root.visible = true); this._idle(); if (c.t >= c.dur) { this.cine = null; c.done && c.done(); } return; }
    const p = W.me; if (!p) return this._idle(); if (r.zoom) this.zoomOn = !this.zoomOn; const want = (r.zoomHeld || this.zoomOn) && p.alive; this.z = clamp(this.z + (want ? dt / .22 : -dt / .18), 0, 1); const gain = this.gain, f0 = this._follow(dt, cam.position), sl = r.assist && f0 ? this._assist(dt, r, f0, gain) : 1;
    this.yaw = clamp(this.yaw + r.dx * gain * sl, -1.3, 1.3); this.pitch = clamp(this.pitch + r.dy * gain * sl, -.44, 1.15);
    const e = easeInOut(this.z); p.em.eye(this.yaw, this.pitch, cam.position); if (e > 0) { D.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); T2.copy(p.em.P).addScaledVector(UP, p.def === undefined ? 1 : p.em.D.small ? .25 : 1.9).addScaledVector(D, p.em.D.small ? .2 : 1.4); cam.position.lerp(T2, e); } const hide = e > .6 && !p.em.D.small; if (p.alive) p.em.root.visible = !hide; if (p.id === 'trench') cam.position.y -= p.shut * 1.25;
    const calm = this.set.shake === false ? .2 : 1, kv = W.kickV * calm * (.35 + .65 * gain); _e.set(this.pitch + kv * .017, this.yaw + Math.sin(this.t * .7) * .0009 * gain, 0, 'YXZ'); cam.rotation.copy(_e); cam.rotation.z = W.kickS * kv * .005; D.set(0, 0, 1).applyQuaternion(cam.quaternion); cam.position.addScaledVector(D, W.kickV * .10 * calm); cam.fov = this.fov * (1 + W.kickV * .012); this._quake(cam, dt, gain); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); W.ear.copy(cam.position); this._plates(p, cam, dt); this._aim(p, cam);
    /* how long an early press stands is counted on the battle's own clock, which runs slowly in the great moments */ const bt = dt * W.ts, c = this.ctl, f = !!r.fire && p.alive; c.tap = f && !this.fired; c.release = !f && this.fired; if (c.tap) { this.tapT = ONE[p.id] || 0; this.due = true; this.bar = false; } if (p.cd > this.cd + .05) this.tapT = 0; if (p.cd > this.cd + .05 || p.n !== this.shots || p.beams) this.due = false; this.cd = p.cd; this.shots = p.n; c.fire = f || this.tapT > 0; if (!(this.tapT > 0 && p.shut > .05 && !r.shut)) this.tapT -= bt; /* while the shutter opens, the tap waits */ this.fired = f; if (r.shut && !this.shutOn && p.alive && p.jam) W.no(p.pos); this.shutOn = !!r.shut; c.shut = !!r.shut && p.alive; this.letT = f ? 0 : c.release ? LET : this.letT - bt; c.held = f; c.let = this.letT > 0; if (this.due) { /* a pull that has come to nothing because the gun could not fire: it says so */ this.bar ||= p.stun > 0 || p.hot || p.shut > .05; if (!c.fire && this.letT <= (p.id === 'spike' || p.id === 'hive' ? 0 : LET - .15)) { this.due = false; if (p.alive && (this.bar || p.cd > .5)) W.no(p.pos); } }
    /* a heavy round called for up to half a second early (still cooling, shutter not yet open, crew shaken) goes off as soon as the gun can; much too early, the gun says no at once; when the time runs out (the shutter is held down), it says no then */ c.heavy = false; if (r.heavy) { this.hv = .5; c.heavy = p.q > .5 * (W.mods.cool ?? 1); } if (this.hv > 0) { this.hv -= bt * (c.shut ? 2 : 1); if (c.heavy) this.hv = 0; else if (p.q <= 0 && !(p.stun > 0) && !c.shut && p.shut <= bt / .28 + .05) { c.heavy = true; this.hv = 0; } else if (this.hv <= 0) W.no(p.pos); } c.look = this.look && (this.look.part || this.look.esc) ? this.look : this.soft && !this.soft.shot && this.soft.ang < .05 * (.4 + gain * .6) ? this.soft : null;
  }
  _idle() { const c = this.ctl; c.fire = c.tap = c.release = c.heavy = c.shut = c.held = c.let = false; this.rest(); c.look = null; }
  _quake(cam, dt, gain) { const W = this.W, q = W.quakeV * (this.set.shake === false ? .18 : 1), a = q * .0052 * (.45 + .55 * Math.min(1, gain)); if (q < .004) return; const n = s => noise2(this.t * (6 + q * 3) + s * 17.3, s * 3.1, 7); cam.rotation.x += n(1) * a * 1.5; cam.rotation.y += n(2) * a; cam.rotation.z += n(3) * a * 1.1; cam.position.y += n(4) * q * .05; cam.position.x += n(5) * q * .035; void dt; }
  _plates(p, cam, dt) { const s = p.id === 'trench' ? 0 : easeInOut(p.shut), on = s > .01; this.hotP = damp(this.hotP, 0, .9, dt); this.pu.heat.value = this.hotP; for (let i = 0; i < 2; i++) { const q = this.plates[i], sg = i ? -1 : 1; q.visible = on; if (!on) continue; const j = noise2(this.t * 9, i * 5 + 1, 3) * .004 * Math.min(1, this.W.quakeV); q.matrix.makeTranslation(0, sg * lerp(1.06, .334, s) + j, -.92); if (i) q.matrix.multiply(_rz); q.matrix.premultiply(cam.matrixWorld); q.matrixWorldNeedsUpdate = true; } }
  /** What lies under the crosshair, and what is close enough to count. */
  _aim(p, cam) {
    const W = this.W, a = cam.position, d = cam.getWorldDirection(D).clone(), b = T2.copy(a).addScaledVector(d, 1300).clone(), T = W.titan; let h = W.trace(a, b, { pierce: SHIELD }); let sh = null; if (T && !T.dead && T.sh.on) { const t = T.sh.cross(a, b); if (t !== null) sh = a.clone().lerp(b, t); } if (!h && sh) h = { kind: 'shield', p: sh, t: 0 }; this.look = h ? { ...h, shield: !!sh } : null; if (h) this.far = a.distanceTo(h.p); else this.far = damp(this.far, 700, .2, .1);
    let best = null; const lim = .16; const tryP = (q, pt) => { T1.copy(pt).sub(a); const l = T1.length(), an = Math.acos(clamp(T1.dot(d) / l, -1, 1)), w = this.lead && (q.part || q.esc || q.shot) === this.on ? Math.max(0, an - this.lead) : an; /* aiming ahead of a target is still aiming at it */ if (an < lim && (!best || w < best.w)) best = { ...q, w, ang: an, p: pt.clone(), dist: l }; }; if (T && !T.dead) for (const q of T.parts) if (q.alive && !q.def.shell && !(q.def.core && !T.exposed)) tryP({ part: q }, T.center(q, _c)); for (const e of W.escorts.list) if (e.alive && e.type !== 'man') tryP({ esc: e }, _c.set(e.p.x, e.p.y + e.d.y, e.p.z)); if (p.id === 'stitch') for (const s of W.shots.incoming) tryP({ shot: s }, s.p); this.soft = best;
    const R = h ? this.far : best && best.ang < .04 + this.lead ? best.dist : 700; this.ctl.target.copy(a).addScaledVector(d, R); if (h) this.ctl.target.copy(h.p);
  }

  /* ---------- camera cuts ---------- */
  /** Boots, then spires: the first sight of the machine. */
  arrive(T, done) { const s = Math.random() < .5 ? 1 : -1, H = T.D.height; this.play(7.2, (cam, k) => { const p = T.w.pos, e = smooth(k), g = this.W.field; cam.position.set(p.x + s * lerp(34, 46, e), 0, p.z + lerp(52, 92, e)); cam.position.y = g.height(cam.position.x, cam.position.z) + lerp(2.2, 7.5, e); cam.fov = lerp(52, 44, e); cam.updateProjectionMatrix(); cam.lookAt(T1.set(p.x, p.y + lerp(4, H * .56, smooth(k * 1.35)), p.z)); }, done); }
  /** Pull out of the seat and watch it come down. */
  fall(T, dur = 13.5) { const s = T.pos.x > 0 ? -1 : 1, W = this.W, p0 = T.pos.clone(), H = T.D.height; this.play(dur, (cam, k, t) => { const e = smooth(t / 9), a = lerp(.95, .42, e) * s, R = lerp(H * 1.75, H * 2.55, e); cam.position.set(p0.x + Math.sin(a) * R, 0, p0.z + Math.cos(a) * R + 10); cam.position.y = Math.max(W.field.height(cam.position.x, cam.position.z) + 4, p0.y + lerp(H * .16, H * .34, e)); cam.fov = 48; cam.updateProjectionMatrix(); const c = T.at([1, 0, 8, 0], T1); cam.lookAt(T2.set(lerp(p0.x, c.x, .5), Math.max(p0.y + 6, c.y * .9 + 3), lerp(p0.z, c.z, .5))); }); }
  /** The ridge after the last gun has gone quiet. */
  ruin(dur = 9) { const W = this.W, T = W.titan; this.play(dur, (cam, k) => { const e = smooth(k); cam.position.set(lerp(-40, 26, e), 0, lerp(425, 408, e)); cam.position.y = W.field.height(cam.position.x, cam.position.z) + lerp(8, 24, e); cam.fov = 46; cam.updateProjectionMatrix(); const c = T ? T.chest(T1) : T1.set(0, 40, 100); cam.lookAt(c.x * .6, c.y * .8, c.z); }); }
  dispose() { for (const q of this.plates) this.W.E.scene.remove(q); }
}
const _c = new V(), _rz = new THREE.Matrix4().makeRotationZ(Math.PI);
