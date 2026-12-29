// Procedural character rig: rigid joints, planted-foot gait, two-bone IK, hand goals and pose clips.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, easeOut, easeInOut, angleTo, turnToward, TAU, rand, wrapAngle } from './util.js';
import { armorMat } from './kit.js';
import { G, FOG_GLSL } from './materials.js';

/** Joint indices. +X is the unit's left, +Z its front. */
export const J = { pelvis: 0, torso: 1, head: 2, armL: 3, foreL: 4, handL: 5, armR: 6, foreR: 7, handR: 8, thighL: 9, shinL: 10, footL: 11, thighR: 12, shinR: 13, footR: 14, back: 15, wingL: 16, wingR: 17, padL: 18, padR: 19, skirtL: 20, skirtR: 21, spin: 22, extra: 23 };
export const NJ = 24;
const V = THREE.Vector3; const Q = THREE.Quaternion, M = THREE.Matrix4, EU = THREE.Euler;
const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V(), v5 = new V(), v6 = new V(), q1 = new Q(), q2 = new Q(), m1 = new M(), one = new V(1, 1, 1), e1 = new EU(0, 0, 0, 'YXZ'), UP = new V(0, 1, 0);

/** Default proportions; models override what they need. */
export const PROPS = { hip: 2.02, hipX: .42, torsoY: .30, headY: 1.22, headZ: .06, shX: .96, shY: .84, up: .70, fore: .68, thigh: .98, shin: .98, ankle: .30, backY: .55, backZ: -.5, stance: .46, stride: 2.4, scale: 1 };

/* Pose keys: hand position and rotation in torso space, plus body twists. [x,y,z, rx,ry,rz] */
const P0 = { R: [-.62, .30, .92, 0, 0, 0], L: [.66, .22, .82, 0, -.15, 0], t: [0, 0, 0], y: 0, spin: 0 };
export const POSES = {
  aim: P0,
  dual: { R: [-.72, .34, .95, 0, 0, 0], L: [.72, .34, .95, 0, 0, 0], t: [.05, 0, 0] },
  shoulder: { R: [-.5, .72, .72, 0, 0, 0], L: [.18, .52, 1.12, 0, -.3, 0], t: [.02, .12, 0] },
  hip: { R: [-.86, -.10, .50, 0, 0, 0], L: [.86, -.10, .50, 0, 0, 0], t: [.16, 0, 0], y: -.18 },
  ready: { R: [-.95, -.02, .25, -.5, -.35, -.3], L: [.7, .15, .7, 0, -.2, 0], t: [.08, -.28, 0] },
  guard: { R: [-.80, .05, .30, .1, 0, 0], L: [.28, .55, 1.0, -.1, 0, 0], t: [.12, -.25, 0], y: -.12 },
  up: { R: [-.42, 1.75, .15, -1.45, 0, 0], L: [.5, .2, .6, 0, 0, 0], t: [-.1, 0, 0] },
  bothUp: { R: [-.55, 1.72, .25, -1.4, 0, .15], L: [.55, 1.72, .25, -1.4, 0, -.15], t: [-.12, 0, 0] },
  spread: { R: [-1.35, .75, .2, 0, -1.2, 0], L: [1.35, .75, .2, 0, 1.2, 0], t: [-.12, 0, 0], y: .05 },
  palm: { R: [-.28, .72, 1.34, 0, .05, 0], L: [.85, .0, -.05, .4, .4, 0], t: [.14, .42, 0], y: -.1 },
  gather: { R: [-.55, .42, .55, 0, .9, 0], L: [.55, .42, .55, 0, -.9, 0], t: [.12, 0, 0], y: -.2 },
  thrust: { R: [-.22, .55, 1.40, 0, .06, 0], L: [.8, .05, -.2, .4, .5, 0], t: [.2, .5, 0], y: -.22 },
  drop: { R: [-.25, -.05, 1.0, .75, .05, 0], L: [.35, -.02, .95, .7, 0, 0], t: [.45, 0, 0], y: -.42 },
  kneel: { R: [-.7, -.35, .5, .8, 0, 0], L: [.7, -.35, .5, .8, 0, 0], t: [.55, 0, 0], y: -.75 },
};
const K = (at, R, L, t, o = {}) => ({ at, R, L, t, ...o });
/** Attack clips: hit marks the damage moment (seconds). */
export const CLIPS = {
  slash1: { len: .46, hit: .15, keys: [K(0, [-1.05, .75, -.15, -.25, -1.9, .3], [.7, .1, .55, 0, 0, 0], [.02, -.75, 0]), K(.11, [-1.0, .80, .1, -.2, -1.7, .3], [.75, .1, .4, 0, 0, 0], [.06, -.85, 0]), K(.23, [.55, .15, 1.05, .18, 1.25, .2], [.85, -.05, -.15, .4, .4, 0], [.2, .75, 0], { y: -.18 }), K(.46, [.62, .05, .75, .3, 1.7, .2], [.85, -.05, -.1, .4, .4, 0], [.12, .55, 0])] },
  slash2: { len: .46, hit: .15, keys: [K(0, [.62, .1, .75, .3, 1.8, .2], [.85, -.05, -.1, .4, .4, 0], [.1, .7, 0]), K(.10, [.66, .25, .7, .1, 1.95, .1], [.85, 0, -.1, .4, .4, 0], [.06, .82, 0]), K(.23, [-1.15, .85, .45, -.35, -1.2, -.2], [.55, .2, .75, 0, -.3, 0], [.08, -.7, 0], { y: -.12 }), K(.46, [-1.2, .8, .05, -.4, -1.7, -.2], [.6, .2, .7, 0, -.3, 0], [.04, -.6, 0])] },
  smash: { len: .72, hit: .30, keys: [K(0, [-.5, 1.55, -.05, -1.7, 0, 0], [-.05, 1.35, .1, -1.6, 0, 0], [-.2, -.1, 0], { y: .05 }), K(.20, [-.42, 1.75, -.25, -2.1, 0, 0], [-.02, 1.5, -.05, -1.9, 0, 0], [-.34, -.1, 0], { y: .22 }), K(.33, [-.22, -.05, 1.15, .62, 0, 0], [.18, .0, 1.0, .6, 0, 0], [.55, .1, 0], { y: -.5 }), K(.72, [-.3, -.1, .95, .5, 0, 0], [.2, 0, .8, .5, 0, 0], [.35, .05, 0], { y: -.35 })] },
  thrust: { len: .5, hit: .18, keys: [K(0, [-.95, .35, -.45, 0, .1, 0], [.5, .4, .95, 0, 0, 0], [.02, -.7, 0], { y: -.1 }), K(.13, [-.98, .35, -.6, 0, .12, 0], [.5, .4, 1.0, 0, 0, 0], [.04, -.82, 0], { y: -.2 }), K(.21, [-.12, .55, 1.45, 0, .02, 0], [.85, .05, -.2, .4, .4, 0], [.24, .62, 0], { y: -.28 }), K(.5, [-.2, .5, 1.2, 0, 0, 0], [.8, .1, .1, .3, .3, 0], [.16, .4, 0], { y: -.15 })] },
  spin: { len: .62, hit: .16, keys: [K(0, [-1.2, .5, .1, 0, -1.4, 0], [1.2, .5, .1, 0, 1.4, 0], [.06, -.3, 0], { y: -.1 }), K(.10, [-1.35, .55, .15, 0, -1.4, 0], [1.35, .55, .15, 0, 1.4, 0], [.1, -.4, 0], { spin: 0, y: -.25 }), K(.50, [-1.35, .55, .15, 0, -1.4, 0], [1.35, .55, .15, 0, 1.4, 0], [.1, 0, 0], { spin: TAU, y: -.2 }), K(.62, [-.9, .3, .5, 0, -.6, 0], [.9, .3, .5, 0, .6, 0], [.05, 0, 0], { spin: TAU })] },
  upper: { len: .62, hit: .18, keys: [K(0, [-.7, -.45, .35, .9, 0, 0], [.6, .4, .8, 0, 0, 0], [.4, -.4, 0], { y: -.55 }), K(.12, [-.7, -.5, .3, 1.0, 0, 0], [.6, .4, .8, 0, 0, 0], [.42, -.5, 0], { y: -.6 }), K(.26, [-.2, 1.85, .55, -1.35, 0, 0], [.8, 0, -.2, .4, 0, 0], [-.25, .45, 0], { y: .3 }), K(.62, [-.3, 1.6, .5, -1.2, 0, 0], [.8, 0, -.1, .4, 0, 0], [-.15, .3, 0], { y: .1 })] },
  jab: { len: .30, hit: .09, keys: [K(0, [-.75, .45, -.1, 0, .1, 0], [.45, .5, .9, 0, 0, 0], [.05, -.55, 0]), K(.10, [-.12, .55, 1.42, 0, 0, 0], [.6, .3, .1, 0, .2, 0], [.2, .6, 0], { y: -.12 }), K(.30, [-.4, .45, .9, 0, 0, 0], [.5, .4, .5, 0, 0, 0], [.1, .2, 0])] },
  jabL: { len: .30, hit: .09, keys: [K(0, [-.45, .5, .9, 0, 0, 0], [.75, .45, -.1, 0, -.1, 0], [.05, .55, 0]), K(.10, [-.6, .3, .1, 0, -.2, 0], [.12, .55, 1.42, 0, 0, 0], [.2, -.6, 0], { y: -.12 }), K(.30, [-.5, .4, .5, 0, 0, 0], [.4, .45, .9, 0, 0, 0], [.1, -.2, 0])] },
  throw: { len: .52, hit: .2, keys: [K(0, [-1.0, 1.0, -.5, -.4, -.7, 0], [.6, .4, .9, 0, 0, 0], [-.1, -.8, 0]), K(.14, [-1.05, 1.1, -.6, -.5, -.8, 0], [.6, .4, .9, 0, 0, 0], [-.12, -.95, 0]), K(.24, [.1, .6, 1.4, .1, .5, 0], [.8, 0, -.2, .4, .4, 0], [.25, .75, 0], { y: -.2 }), K(.52, [-.2, .3, 1.0, .1, .3, 0], [.7, .1, .4, .2, .2, 0], [.12, .35, 0])] },
};

const ease3 = (a, b, k, o) => { for (let i = 0; i < a.length; i++) o[i] = a[i] + (b[i] - a[i]) * k; return o; };

/** Build an oriented joint matrix from an origin, a bone axis (-Y runs along the bone) and a forward hint. */
function basis(m, o, y, fwd, s) { v4.crossVectors(y, fwd); if (v4.lengthSq() < 1e-6) v4.set(1, 0, 0); v4.normalize(); v5.crossVectors(v4, y).normalize(); const e = m.elements; e[0] = v4.x * s; e[1] = v4.y * s; e[2] = v4.z * s; e[4] = y.x * s; e[5] = y.y * s; e[6] = y.z * s; e[8] = v5.x * s; e[9] = v5.y * s; e[10] = v5.z * s; e[12] = o.x; e[13] = o.y; e[14] = o.z; e[3] = e[7] = e[11] = 0; e[15] = 1; }

export class Rig {
  constructor(engine, model) {
    this.engine = engine; this.model = model; const p = this.p = { ...PROPS, ...model.props }; this.s = p.scale; this.kind = model.kind || 'biped';
    this.mat = armorMat(engine.renderer); this.u = this.mat.userData.u; this.w = Array.from({ length: NJ }, () => new M());
    const bones = Array.from({ length: NJ }, () => new THREE.Bone()); this.sk = new THREE.Skeleton(bones, bones.map(() => new M())); this.sk.update = () => { if (!this.sk.boneTexture) this.sk.computeBoneTexture(); const a = this.sk.boneMatrices; for (let i = 0; i < NJ; i++) this.w[i].toArray(a, i * 16); this.sk.boneTexture.needsUpdate = true; };
    this.mesh = new THREE.SkinnedMesh(model.geo, this.mat); this.mesh.bindMode = 'detached'; this.mesh.skeleton = this.sk; this.mesh.bindMatrix.identity(); this.mesh.bindMatrixInverse.identity(); this.mesh.matrixAutoUpdate = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.boundingSphere = new THREE.Sphere(new V(), 5 * this.s); engine.scene.add(this.mesh);
    this.pos = new V(); this.yaw = 0; this.aim = 0; this.pitch = 0; this.vel = new V(); this.ground = 0; this.air = 0; this.boost = 0; this.phase = rand(1); this.lean = new V(); this.bob = 0; this.recoil = 0; this.spinA = 0; this.spinV = 0; this.wing = 0; this.wingT = 0; this.squash = 0; this.fullspin = 0; this.breathe = rand(9); this.time = 0; this.extra = [0, 0, 0]; this.broken = null; this.floor = null; this.kick = 0; this.tilt = 0;
    this.base = 'aim'; this.clip = null; this.cur = { R: P0.R.slice(), L: P0.L.slice(), t: [0, 0, 0], y: 0 };
    this.feet = [{ x: 1, off: 0, p: new V(), from: new V(), planted: true, lift: 0 }, { x: -1, off: .5, p: new V(), from: new V(), planted: true, lift: 0 }];
    if (this.kind === 'quad') this.feet = [[1, 1, 0, 9, 10], [-1, 1, .5, 12, 13], [1, -1, .5, 3, 4], [-1, -1, 0, 6, 7]].map(([x, z, off, a, b]) => ({ x, z, off, a, b, p: new V(), from: new V(), planted: true, lift: 0 }));
    this.onStep = null; this.snapFeet = true;
  }
  /** Return a wreck to factory state so the same skeleton can be spawned again. */
  reset() { this.broken = null; this.clip = null; this.fullspin = 0; this.snapFeet = true; this.base = 'aim'; this.vel.set(0, 0, 0); this.lean.set(0, 0, 0); this.air = this.boost = this.recoil = this.squash = this.wing = this.wingT = this.pitch = this.spinV = this.kick = this.tilt = 0; this.onStep = null; this.extra = [0, 0, 0]; const u = this.u; u.hit.value = u.heat.value = u.tintK.value = u.ghost.value = 0; u.glowK.value = 2.2; this.mesh.visible = true; }
  dispose() { this.engine.scene.remove(this.mesh); this.sk.dispose(); this.mat.dispose(); }
  set visible(v) { this.mesh.visible = v; }
  play(name, speed = 1) { const c = CLIPS[name]; if (!c) return 0; this.clip = { c, t: 0, speed, from: { R: this.cur.R.slice(), L: this.cur.L.slice(), t: this.cur.t.slice(), y: this.cur.y } }; this.fullspin = 0; return c.hit / speed; }
  stopClip() { this.clip = null; this.fullspin = 0; }
  /** World position of a joint-local point. */
  at(j, x = 0, y = 0, z = 0, out = new V()) { return out.set(x, y, z).applyMatrix4(this.w[j]); }
  dir(j, x, y, z, out = new V()) { return out.set(x, y, z).transformDirection(this.w[j]); }
  muzzle(i = 0, out = new V()) { const m = this.model.muzzles[i % this.model.muzzles.length]; return this.at(m[0], m[1], m[2], m[3], out); }

  _pose(dt) {
    const c = this.cur; let tgt, k, spin = 0;
    if (this.clip) {
      const q = this.clip; q.t += dt * q.speed; const ks = q.c.keys; if (q.t >= q.c.len) { this.clip = null; this.fullspin = 0; }
      else { let i = 0; while (i < ks.length - 1 && q.t > ks[i + 1].at) i++; const a = ks[i], b = ks[Math.min(i + 1, ks.length - 1)]; const f = b.at > a.at ? clamp((q.t - a.at) / (b.at - a.at), 0, 1) : 1; const e = i === 1 ? easeOut(f) : smooth(f); ease3(a.R, b.R, e, c.R); ease3(a.L, b.L, e, c.L); ease3(a.t, b.t, e, c.t); c.y = lerp(a.y || 0, b.y || 0, e); spin = lerp(a.spin || 0, b.spin || 0, e);
        const inb = clamp(q.t / .07, 0, 1); if (inb < 1) { ease3(q.from.R, c.R, inb, c.R); ease3(q.from.L, c.L, inb, c.L); ease3(q.from.t, c.t, inb, c.t); } this.fullspin = spin; return; }
    }
    tgt = POSES[this.base] || P0; k = 1 - Math.exp(-13 * dt); ease3(c.R, tgt.R, k, c.R); ease3(c.L, tgt.L, k, c.L); ease3(c.t, tgt.t, k, c.t); c.y += ((tgt.y || 0) - c.y) * k;
  }

  /** groundAt(x,z) gives terrain height under a point. */
  update(dt, groundAt) {
    this.time += dt; if (this.broken) return this._debris(dt, groundAt); this._pose(dt);
    const p = this.p, s = this.s, sp = Math.hypot(this.vel.x, this.vel.z); const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); const local = v1.set(this.vel.x * fz - this.vel.z * fx, 0, this.vel.x * fx + this.vel.z * fz);
    this.lean.x = damp(this.lean.x, clamp(local.z * .016 * (1 + this.boost * .9), -.34, .42), 7, dt); this.lean.z = damp(this.lean.z, clamp(-local.x * .014 * (1 + this.boost), -.36, .36), 7, dt);
    this.recoil = damp(this.recoil, 0, 13, dt); this.squash = damp(this.squash, 0, 8, dt); this.wing = damp(this.wing, this.wingT, 7, dt); this.spinV = damp(this.spinV, 0, 2.2, dt); this.spinA += this.spinV * dt; this.breathe += dt;
    this.mesh.boundingSphere.center.set(this.pos.x, this.pos.y + 2.4 * s, this.pos.z); this.u.footY.value = this.pos.y;
    if (this.kind === 'biped') this._biped(dt, groundAt, sp); else if (this.kind === 'quad') this._quad(dt, groundAt, sp); else if (this.kind === 'tank') this._tank(dt, groundAt, sp); else this._flyer(dt);
  }

  _gait(dt, groundAt, sp, homeOf) {
    const p = this.p, s = this.s, fly = this.air > .5 || this.boost > .55; const T = clamp(p.stride * s / Math.max(sp, .01), .34, 1.15), duty = .60; const walking = sp > .7 && !fly; if (walking) this.phase = (this.phase + dt / T) % 1;
    for (const f of this.feet) {
      const home = homeOf(f, v2);
      if (this.snapFeet) { f.p.copy(home); f.p.y = groundAt(home.x, home.z); f.planted = true; continue; }
      if (fly) { const g = groundAt(home.x, home.z); home.y = this.pos.y + (this.air > .5 ? .1 : .12) * s; const tr = this.air > .5 ? .55 : .75; home.x -= this.vel.x * .035 * tr * (f.x > 0 ? 1 : 1.5); home.z -= this.vel.z * .035 * tr * (f.x > 0 ? 1 : 1.5); if (home.y < g + .06) home.y = g + .06; const k = 1 - Math.exp(-14 * dt); f.p.lerp(home, k); f.planted = false; f.from.copy(f.p); f.lift = .3; f.sw = 0; continue; }
      if (walking) {
        const c = (this.phase + f.off) % 1;
        if (c < duty) { if (!f.planted) { f.planted = true; f.lift = 0; f.p.y = groundAt(f.p.x, f.p.z); this.onStep && this.onStep(f.p, sp); } }
        else { const k = (c - duty) / (1 - duty); if (f.planted) { f.planted = false; f.from.copy(f.p); } const lead = (1 - k) * (1 - duty) * T + duty * T * .5; home.x += this.vel.x * lead; home.z += this.vel.z * lead; const e = smooth(k); f.p.x = lerp(f.from.x, home.x, e); f.p.z = lerp(f.from.z, home.z, e); f.lift = Math.sin(k * Math.PI) * (.34 + Math.min(.25, sp * .02)) * s; f.p.y = lerp(f.from.y, groundAt(f.p.x, f.p.z), e) + f.lift; }
      } else { // idle: shuffle one foot at a time back under the hips
        const d = Math.hypot(home.x - f.p.x, home.z - f.p.z); if (f.planted && d > .34 * s && !this.feet.some(q => !q.planted)) { f.planted = false; f.from.copy(f.p); f.sw = 0; } if (!f.planted) { f.sw = Math.min(1, (f.sw || 0) + dt / .24); const e = smooth(f.sw); f.p.x = lerp(f.from.x, home.x, e); f.p.z = lerp(f.from.z, home.z, e); f.lift = Math.sin(f.sw * Math.PI) * .22 * s; f.p.y = lerp(f.from.y, groundAt(f.p.x, f.p.z), e) + f.lift; if (f.sw >= 1) { f.planted = true; f.lift = 0; f.sw = 0; this.onStep && this.onStep(f.p, 1); } }
      }
    }
    this.snapFeet = false; return walking;
  }

  /** Two-bone solve; writes joints a and b, returns the knee in v3. */
  _limb(a, b, root, end, l1, l2, pole) {
    v6.copy(end).sub(root); let d = v6.length(); const max = (l1 + l2) * .999; if (d > max) { v6.multiplyScalar(max / d); d = max; end.copy(root).add(v6); } d = Math.max(d, Math.abs(l1 - l2) + .02); const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); v6.normalize();
    v3.copy(pole).addScaledVector(v6, -pole.dot(v6)); if (v3.lengthSq() < 1e-6) v3.set(0, 0, 1); v3.normalize().multiplyScalar(h).addScaledVector(v6, x).add(root);
    basis(this.w[a], root, v1.copy(root).sub(v3).normalize(), pole, this.s); basis(this.w[b], v3, v1.copy(v3).sub(end).normalize(), pole, this.s); return v3;
  }

  _biped(dt, groundAt, sp) {
    const p = this.p, s = this.s, w = this.w, c = this.cur, yaw = this.yaw + this.fullspin;
    const walking = this._gait(dt, groundAt, sp, (f, o) => { const x = f.x * p.stance * s, z = (f.x > 0 ? .10 : -.10) * s; return o.set(this.pos.x + Math.cos(this.yaw) * x + Math.sin(this.yaw) * z, this.pos.y, this.pos.z - Math.sin(this.yaw) * x + Math.cos(this.yaw) * z); });
    const a = this.phase * TAU; const bob = walking ? -Math.abs(Math.sin(a)) * .10 + .03 : Math.sin(this.breathe * 1.7) * .018; this.bob = damp(this.bob, bob, 16, dt);
    const fl = Math.min(this.feet[0].p.y - this.feet[0].lift, this.feet[1].p.y - this.feet[1].lift); const base = this.air > .5 ? this.pos.y : Math.max(this.pos.y, Math.min(fl + .5 * s, this.pos.y + .3));
    // pelvis
    e1.set(this.lean.x + this.tilt, yaw, this.lean.z + (walking ? Math.sin(a) * .035 : 0)); q1.setFromEuler(e1); v1.set(this.pos.x, base + (p.hip * .955 + this.bob + c.y - this.squash - this.boost * .16) * s, this.pos.z); if (walking) { v1.x += Math.cos(this.yaw) * Math.sin(a) * .05 * s; v1.z -= Math.sin(this.yaw) * Math.sin(a) * .05 * s; } w[0].compose(v1, q1, v2.set(s, s, s));
    // torso follows the aim, hips follow the movement
    const twist = clamp(angleTo(this.yaw, this.aim), -1.9, 1.9); e1.set(c.t[0] + this.lean.x * .25 - this.recoil * .12 + this.pitch * .35 + Math.sin(this.breathe * 1.7) * .012, twist + c.t[1], -this.lean.z * .5 + c.t[2]); this._set(1, 0, 0, p.torsoY, 0, e1);
    e1.set(clamp(this.pitch * .5 - c.t[0] * .8, -.6, .6), -c.t[1] * .85, 0); this._set(2, 1, 0, p.headY, p.headZ, e1);
    this._set(15, 1, 0, p.backY, p.backZ, e1.set(0, 0, 0)); const wg = this.wing; this._set(16, 15, .34, .22, -.12, e1.set(-.15 + wg * .1, .35 - wg * .55, -.55 + wg * .75)); this._set(17, 15, -.34, .22, -.12, e1.set(-.15 + wg * .1, -.35 + wg * .55, .55 - wg * .75));
    this._arm(3, 4, 5, 18, 1, c.L); this._arm(6, 7, 8, 19, -1, c.R);
    this._set(22, this.model.spinOn ?? 8, ...(this.model.spinAt || [0, 0, .5]), e1.set(0, 0, this.spinA)); this._set(23, this.model.extraOn ?? 15, ...(this.model.extraAt || [0, .4, -.2]), e1.set(...this.extra));
    // legs
    const pole = _pole;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], a0 = i ? 12 : 9; pole.set(Math.sin(yaw) + Math.cos(yaw) * f.x * .16, .12, Math.cos(yaw) - Math.sin(yaw) * f.x * .16); const hip = this.at(0, f.x * p.hipX, -.06, 0, _hip); const pitch = f.planted ? 0 : clamp((f.lift / s) * .9, 0, .6) + (this.boost > .5 || this.air > .5 ? .35 : 0); const end = _end.copy(f.p); if (this.fullspin) { const dx = end.x - this.pos.x, dz = end.z - this.pos.z, cs = Math.cos(this.fullspin), sn = Math.sin(this.fullspin); end.x = this.pos.x + dx * cs + dz * sn; end.z = this.pos.z - dx * sn + dz * cs; } if (this.kick > .01) { const q = this.kick, d = i ? 1.75 : -.35, y = i ? -.35 : -.9; end.x += (hip.x + Math.sin(yaw) * d * s - end.x) * q; end.y += (hip.y + y * s - end.y) * q; end.z += (hip.z + Math.cos(yaw) * d * s - end.z) * q; } end.y += (p.ankle + pitch * .18) * s;
      this._limb(a0, a0 + 1, hip, end, p.thigh * s, p.shin * s, pole); e1.set(pitch, yaw + f.x * .10, 0); w[a0 + 2].compose(end, q1.setFromEuler(e1), v2.set(s, s, s));
      const tq = w[a0].elements; const lift = Math.asin(clamp(-(tq[4] * Math.sin(yaw) + tq[6] * Math.cos(yaw)) / s, -1, 1)); this._set(20 + i, 0, f.x * p.hipX, -.02, .26, e1.set(clamp(-Math.max(0, lift) * .72, -1.1, 0), f.x * .06, f.x * .05));
    }
  }
  _set(j, parent, x, y, z, e) { m1.compose(v2.set(x, y, z), q1.setFromEuler(e), one); this.w[j].multiplyMatrices(this.w[parent], m1); }
  _arm(a, b, h, pad, side, g) {
    const p = this.p, s = this.s; const root = this.at(1, side * p.shX, p.shY, 0, _hip); const cp = Math.cos(this.pitch * .65), sn = Math.sin(this.pitch * .65); const gy = g[1] - p.shY, gz = g[2]; const rc = this.recoil * (side < 0 || this.model.dualRecoil ? .22 : .05);
    const end = this.at(1, g[0] * (p.shX / .96), p.shY + gy * cp - (gz - rc) * sn, gy * sn + (gz - rc) * cp, _end); const pole = this.dir(1, side * .75, -.75, -.45, v5).clone(); this._limb(a, b, root, end, p.up * s, p.fore * s, pole);
    e1.set(g[3] + this.pitch * .65 - this.recoil * .1, g[4], g[5]); m1.compose(v2.set(0, 0, 0), q1.setFromEuler(e1), one); this.w[h].multiplyMatrices(this.w[1], m1); this.w[h].setPosition(end);
    // pauldron: rides the shoulder and tips a little with the upper arm
    const e = this.w[a].elements; q1.setFromRotationMatrix(m1.extractRotation(this.w[1])); q2.setFromRotationMatrix(m1.extractRotation(this.w[a])); q1.slerp(q2, .32); this.w[pad].compose(root, q1, v2.set(s, s, s)); void e;
  }
  _quad(dt, groundAt, sp) {
    const p = this.p, s = this.s, w = this.w; const walking = this._gait(dt, groundAt, sp, (f, o) => { const x = f.x * p.stance * s, z = f.z * (p.stanceZ ?? .9) * s; return o.set(this.pos.x + Math.cos(this.yaw) * x + Math.sin(this.yaw) * z, this.pos.y, this.pos.z - Math.sin(this.yaw) * x + Math.cos(this.yaw) * z); });
    let y = 0; for (const f of this.feet) y += (f.p.y - f.lift) / 4; const a = this.phase * TAU * 2; e1.set(this.lean.x * .6, this.yaw, this.lean.z * .6); w[0].compose(v1.set(this.pos.x, Math.max(y, this.pos.y) + (p.hip + (walking ? Math.sin(a) * .04 : Math.sin(this.breathe * 1.5) * .02) - this.squash) * s, this.pos.z), q1.setFromEuler(e1), v2.set(s, s, s));
    e1.set(this.pitch * .8 - this.recoil * .1, angleTo(this.yaw, this.aim), 0); this._set(1, 0, 0, p.torsoY, 0, e1); this._set(2, 1, 0, p.headY, p.headZ, e1.set(0, 0, 0)); this._rest();
    for (const f of this.feet) { const hip = this.at(0, f.x * p.hipX, 0, f.z * (p.hipZ ?? .5), _hip); const pole = _pole.set(Math.cos(this.yaw) * f.x + Math.sin(this.yaw) * f.z * .7, 1.7, -Math.sin(this.yaw) * f.x + Math.cos(this.yaw) * f.z * .7); const end = _end.copy(f.p); end.y += p.ankle * s; this._limb(f.a, f.b, hip, end, p.thigh * s, p.shin * s, pole); }
  }
  _tank(dt, groundAt, sp) {
    const s = this.s, k = 1.2 * s, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); const h = (a, b) => groundAt(this.pos.x + fx * a + fz * b, this.pos.z + fz * a - fx * b); const pi = Math.atan2(h(-k, 0) - h(k, 0), 2 * k), ro = Math.atan2(h(0, k) - h(0, -k), 2 * k); this.tp = damp(this.tp || 0, pi, 8, dt); this.tr = damp(this.tr || 0, ro, 8, dt);
    e1.set(this.tp + this.lean.x * -.3, this.yaw, this.tr); this.w[0].compose(v1.set(this.pos.x, this.pos.y + this.p.hip * s + (sp > .5 ? Math.sin(this.time * 31) * .012 : 0), this.pos.z), q1.setFromEuler(e1), v2.set(s, s, s)); e1.set(0, angleTo(this.yaw, this.aim), 0); this._set(1, 0, 0, this.p.torsoY, 0, e1); e1.set(this.pitch, 0, 0); this._set(2, 1, 0, this.p.headY, this.p.headZ, e1); this._rest();
  }
  _flyer(dt) { const s = this.s; e1.set(this.lean.x * 1.5 + this.pitch * .2, this.yaw, this.lean.z * 2); this.w[0].compose(v1.set(this.pos.x, this.pos.y + Math.sin(this.breathe * 2.1) * .12, this.pos.z), q1.setFromEuler(e1), v2.set(s, s, s)); this._set(1, 0, 0, this.p.torsoY, 0, e1.set(this.pitch - this.lean.x, angleTo(this.yaw, this.aim), 0)); this._set(2, 1, 0, this.p.headY, this.p.headZ, e1.set(0, 0, 0)); this._rest(); this.spinA += dt * 24; }
  _rest() { this._set(15, 1, 0, this.p.backY, this.p.backZ, e1.set(0, 0, 0)); this._set(16, 0, this.p.shX, .1, 0, e1.set(0, 0, this.wing * .4)); this._set(17, 0, -this.p.shX, .1, 0, e1.set(0, 0, -this.wing * .4)); this._set(8, 1, 0, 0, 0, e1.set(0, 0, 0)); this._set(5, 1, 0, 0, 0, e1.set(0, 0, 0)); this._set(22, this.model.spinOn ?? 1, ...(this.model.spinAt || [0, 0, .5]), this.kind === 'flyer' ? e1.set(0, this.spinA, 0) : e1.set(0, 0, this.spinA)); this._set(23, this.model.extraOn ?? 1, ...(this.model.extraAt || [0, 0, 0]), e1.set(...this.extra)); for (const j of [11, 14, 18, 19, 20, 21]) this.w[j].copy(this.w[0]); if (this.kind !== 'quad') for (const j of [3, 4, 6, 7, 9, 10, 12, 13]) this.w[j].copy(this.w[0]); }

  /** Blow the unit into its joints; every part becomes a tumbling wreck with no extra draw calls. */
  shatter(force = 9, from) {
    this.broken = { t: 0, parts: this.w.map((m, i) => { const pos = new V(), q = new Q(), sc = new V(); m.decompose(pos, q, sc); const d = pos.clone().sub(from || v1.copy(this.pos).setY(this.pos.y + 1.2 * this.s)); d.y = Math.abs(d.y) + .6; d.normalize(); const f = force * rand(.45, 1.15); return { pos, q, sc, v: new V(d.x * f + rand(-2, 2), d.y * f * .9 + rand(1, 4), d.z * f + rand(-2, 2)), w: new V(rand(-7, 7), rand(-7, 7), rand(-7, 7)), i }; }) }; this.u.glowK.value = .15;
  }
  _debris(dt, groundAt) {
    const b = this.broken; b.t += dt; const sink = Math.max(0, b.t - 2.6);
    for (const p of b.parts) { p.v.y -= 20 * dt; p.pos.addScaledVector(p.v, dt); const g = groundAt(p.pos.x, p.pos.z) + .25 * this.s - sink * 1.4; if (p.pos.y < g) { p.pos.y = g; if (p.v.y < 0) p.v.y *= -.32; p.v.x *= Math.exp(-6 * dt); p.v.z *= Math.exp(-6 * dt); p.w.multiplyScalar(Math.exp(-7 * dt)); } const l = p.w.length(); if (l > .01) { q1.setFromAxisAngle(v1.copy(p.w).multiplyScalar(1 / l), l * dt); p.q.premultiply(q1); } this.w[p.i].compose(p.pos, p.q, p.sc); }
    this.u.heat.value = Math.max(0, .8 - b.t * .35); return b.t > 3.8;
  }
}
const _hip = new V(), _end = new V(), _pole = new V();

/** Holographic pose copies: afterimages, decoys and dash streaks. */
export class Ghosts {
  constructor(engine, n = 12) {
    this.pool = Array.from({ length: n }, () => {
      const u = { c: { value: new THREE.Color(1, 1, 1) }, a: { value: 0 }, mode: { value: 0 } }; const bones = Array.from({ length: NJ }, () => new THREE.Bone()); const sk = new THREE.Skeleton(bones, bones.map(() => new M())); sk.update = () => { }; sk.computeBoneTexture();
      const mat = new THREE.ShaderMaterial({ uniforms: { ...G, ...u }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: '#include <common>\n#include <skinning_pars_vertex>\nvarying vec3 vN, vW; void main(){ vec3 transformed = position, objectNormal = normal; #include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <skinning_vertex>\n vN = objectNormal; vW = transformed; gl_Position = projectionMatrix * viewMatrix * vec4(transformed, 1.); }'.replace(/ #include/g, '\n#include'), fragmentShader: `${FOG_GLSL}\nuniform vec3 c; uniform float a, mode, uTime; varying vec3 vN, vW; void main(){ float f = pow(max(0., 1. - abs(dot(normalize(vN), normalize(cameraPosition - vW)))), 1.8); float l = .6 + .4 * step(.5, fract(vW.y * 6. - uTime * 3.)); float k = (f * 1.3 + .16 * l) * a * (1. - fogAmt(vW)); gl_FragColor = vec4(c * k, mode * a * .55); }` });
      const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), mat); mesh.bindMode = 'detached'; mesh.skeleton = sk; mesh.bindMatrix.identity(); mesh.bindMatrixInverse.identity(); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.boundingSphere = new THREE.Sphere(new V(), 4); mesh.visible = false; mesh.renderOrder = 9; engine.scene.add(mesh); return { mesh, sk, u, t: 0, life: 1, live: false };
    });
  }
  /** Freeze the rig's pose. offset shifts the copy; solid gives a darker, more opaque body. */
  spawn(rig, color, life = .35, { k = 1, offset, solid = 0 } = {}) { const g = this.pool.find(q => !q.live) || this.pool.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b)); g.mesh.geometry = rig.model.geo; for (let i = 0; i < NJ; i++) { rig.w[i].toArray(g.sk.boneMatrices, i * 16); if (!i) { g.mesh.boundingSphere.center.copy(rig.pos); if (offset) g.mesh.boundingSphere.center.add(offset); } if (offset) { g.sk.boneMatrices[i * 16 + 12] += offset.x; g.sk.boneMatrices[i * 16 + 13] += offset.y; g.sk.boneMatrices[i * 16 + 14] += offset.z; } } g.sk.boneTexture.needsUpdate = true; g.u.c.value.setRGB(...color); g.u.mode.value = solid; g.k = k; g.t = 0; g.life = life; g.live = true; g.mesh.visible = true; return g; }
  update(dt) { for (const g of this.pool) { if (!g.live) continue; g.t += dt; const f = 1 - g.t / g.life; if (f <= 0) { g.live = false; g.mesh.visible = false; } else g.u.a.value = f * f * g.k; } }
  clear() { for (const g of this.pool) { g.live = false; g.mesh.visible = false; } }
}
void easeInOut; void turnToward; void wrapAngle;
