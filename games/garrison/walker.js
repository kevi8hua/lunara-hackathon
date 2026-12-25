// Skeleton, weight and gait of a walking citadel: planted feet, solved knees, lagging masonry, breakable parts.
import * as THREE from 'three';
import { armorMat } from '../shared/core/kit.js';
import { patch } from '../shared/core/materials.js';
import { clamp, damp, lerp, smooth, easeInOut, wrapAngle, TAU, rand } from '../shared/core/util.js';
import { colossusGeo, BN, NB } from './colossi.js';

const V = THREE.Vector3, M = THREE.Matrix4, Q = THREE.Quaternion;
const _p = new V(), _q = new Q(), _q2 = new Q(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new M(), _one = new V(1, 1, 1), a = new V(), b = new V(), c = new V(), d = new V(), f = new V();
/** Joint matrix from an origin and a bone axis: +Y points back up the bone, +Z follows the hint. */
function joint(m, o, up, fwd, s = 1) { a.copy(up).normalize(); b.crossVectors(a, fwd); if (b.lengthSq() < 1e-6) b.set(1, 0, 0); b.normalize(); c.crossVectors(b, a).normalize(); const e = m.elements; e[0] = b.x * s; e[1] = b.y * s; e[2] = b.z * s; e[4] = a.x * s; e[5] = a.y * s; e[6] = a.z * s; e[8] = c.x * s; e[9] = c.y * s; e[10] = c.z * s; e[12] = o.x; e[13] = o.y; e[14] = o.z; e[3] = e[7] = e[11] = 0; e[15] = 1; if (m.determinant() < 0) { e[0] *= -1; e[1] *= -1; e[2] *= -1; } }

/** Cloth: hangs from its top edge, stirs with the wind and lags behind the machine. */
const clothTex = {}; function cloth([A, B2, Au]) {
  if (clothTex[A]) return clothTex[A]; const c = document.createElement('canvas'); c.width = 128; c.height = 384; const x = c.getContext('2d'); x.fillStyle = A; x.fillRect(0, 0, 128, 384); x.fillStyle = B2; for (let i = 0; i < 128; i += 8) x.fillRect(i, 0, 3, 384); x.strokeStyle = Au; x.lineWidth = 7; x.strokeRect(9, -20, 110, 372); x.save(); x.translate(64, 120); x.fillStyle = Au; for (let i = 0; i < 8; i++) { x.rotate(Math.PI / 4); x.beginPath(); x.moveTo(-6, -14); x.lineTo(0, i % 2 ? -34 : -48); x.lineTo(6, -14); x.fill(); } x.beginPath(); x.arc(0, 0, 17, 0, 7); x.fill(); x.fillStyle = B2; x.beginPath(); x.arc(0, 0, 9, 0, 7); x.fill(); x.restore(); x.fillStyle = Au; for (const y of [212, 232, 252]) x.fillRect(34, y, 60, 7);
  x.globalCompositeOperation = 'destination-out'; for (let i = 0; i <= 8; i++) { x.beginPath(); x.moveTo(i * 16 - 9, 384); x.lineTo(i * 16, 352 - (i * 37 % 23)); x.lineTo(i * 16 + 9, 384); x.fill(); } for (const [a, b, r] of [[30, 300, 9], [92, 184, 6], [70, 330, 7]]) { x.beginPath(); x.ellipse(a, b, r * .6, r, .4, 0, 7); x.fill(); } const t = clothTex[A] = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const clothMat = C => patch(new THREE.MeshStandardMaterial({ map: cloth(C), side: THREE.DoubleSide, alphaTest: .5, roughness: .95, envMapIntensity: .4 }), 'banner', { vert: [['#include <common>', '#include <common>\nuniform float uTime;'], ['#include <begin_vertex>', 'vec3 transformed = position; { float h = -position.y; float ph = instanceMatrix[3][0] * .3 + uTime * 1.5; transformed.z += (sin(h * 4.2 - ph * 1.6 + position.x * 2.) * .05 + sin(h * 2.1 - ph) * .08 + .05) * h; transformed.x += sin(h * 3. - ph * .8) * .02 * h; }']] });

export class Walker {
  constructor(engine, id) {
    this.E = engine; const g = this.g = colossusGeo(id), D = this.D = g.D, R = this.R = D.rig; this.id = id; this.w = Array.from({ length: NB }, () => new M());
    this.mat = armorMat(engine.renderer); this.u = this.mat.userData.u; this._look(this.u);
    const bones = Array.from({ length: NB }, () => new THREE.Bone()); this.sk = new THREE.Skeleton(bones, bones.map(() => new M())); this.sk.update = () => { if (!this.sk.boneTexture) this.sk.computeBoneTexture(); const o = this.sk.boneMatrices; for (let i = 0; i < NB; i++) this.w[i].toArray(o, i * 16); this.sk.boneTexture.needsUpdate = true; };
    const m = this.mesh = new THREE.SkinnedMesh(g.body, this.mat); m.bindMode = 'detached'; m.skeleton = this.sk; m.bindMatrix.identity(); m.bindMatrixInverse.identity(); m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(new V(), 90); this.group = new THREE.Group(); this.group.add(m); engine.scene.add(this.group);
    this.parts = {}; for (const p of D.parts) { const mat = armorMat(engine.renderer, { skinned: false }), u = mat.userData.u; this._look(u); const mk = geo => { const q = new THREE.Mesh(geo, mat); q.matrixAutoUpdate = false; q.castShadow = q.receiveShadow = true; q.frustumCulled = false; this.group.add(q); return q; }; this.parts[p.id] = { id: p.id, def: p, u, mat, mesh: mk(g.parts[p.id]), spin: g.spin[p.id] ? mk(g.spin[p.id]) : null, alive: true }; }
    const bn = D.banners || []; if (bn.length) { const pg = new THREE.PlaneGeometry(1, 1, 5, 12); pg.translate(0, -.5, 0); this.flags = new THREE.InstancedMesh(pg, clothMat(D.cloth), bn.length); this.flags.frustumCulled = false; this.flags.castShadow = true; this.group.add(this.flags); this.flagM = bn.map(([b, x, y, z, ry, w2, h2]) => [b, new M().compose(new V(x, y, z), new Q().setFromEuler(new THREE.Euler(-.04, ry, 0, 'YXZ')), new V(w2, h2, h2))]); }
    this.pos = new V(); this.yaw = 0; this.hipY = R.hip; this.crouch = 0; this.sway = new V(); this.leanX = 0; this.leanZ = 0; this.aim = 0; this.pitch = 0; this.headYaw = 0; this.headPitch = 0; this.cit = { x: 0, z: 0, vx: 0, vz: 0 }; this.gun = { R: { y: 0, p: -.06, ty: null, tp: 0, kick: 0 }, L: { y: 0, p: -.06, ty: null, tp: 0, kick: 0 } }; this.spinA = 0; this.spinV = 0; this.open = 0; this.openT = 0; this.bell = 0; this.bellV = 0; this.quake = 0;
    this.legs = R.legs.map((l, i) => ({ ...l, i, p: new V(), from: new V(), to: new V(), k: 1, T: 1, lift: 0, planted: true, kneel: 0, hip: new V(), knee3: new V(), ankle: new V(), pitch: 0 })); this.next = 0; this.rest = 0; this.walk = false; this.goal = new V(0, 0, 1e4); this.speed = 1; this.H = () => 0; this.time = 0; this.dead = false; this.fallK = 0;
  }
  _look(u) { u.pscale.value = .16; u.glowK.value = 1.0; u.wear.value = .5; u.fill.value = .10; u.dustK.value = .5; u.dust.value.setRGB(.22, .19, .18); u.fogK.value = .52; }
  dispose() { this.E.scene.remove(this.group); if (this.flags) { this.flags.geometry.dispose(); this.flags.material.dispose(); this.flags.dispose(); } this.sk.dispose(); this.mat.dispose(); for (const p of Object.values(this.parts)) p.mat.dispose(); }
  each(fn) { fn(this.u); for (const p of Object.values(this.parts)) fn(p.u); }

  /** Stand at a point with both feet planted. */
  place(x, z, yaw = 0) { this.pos.set(x, this.H(x, z), z); this.yaw = this.aim = yaw; for (const l of this.legs) { this.home(l, l.p); l.p.y = this.H(l.p.x, l.p.z); l.planted = true; l.k = 1; } this.rest = .6; this.gun.R.y = this.gun.L.y = yaw; this._solve(0); }
  home(l, o, ahead = 0) { const s = Math.sin(this.yaw), k = Math.cos(this.yaw), z = l.z + ahead; return o.set(this.pos.x + l.x * k + z * s, 0, this.pos.z - l.x * s + z * k); }
  at(bone, x, y, z, o = new V()) { return o.set(x, y, z).applyMatrix4(this.w[bone]); }
  dir(bone, x, y, z, o = new V()) { return o.set(x, y, z).transformDirection(this.w[bone]); }

  /** Swing one leg to a ground point. */
  step(l, x, z, T, lift, slam = 0) { l.from.copy(l.p); l.to.set(x, this.H(x, z), z); l.k = 0; l.T = T; l.lift = lift; l.planted = false; l.slam = slam; this.swing = l; }
  _gait(dt) {
    const R = this.R; let busy = null; for (const l of this.legs) if (!l.planted) busy = l;
    if (busy) { const l = busy; l.k = Math.min(1, l.k + dt / l.T * this.speed); const e = l.slam ? (l.k < .62 ? easeInOut(l.k / .62) : 1) : easeInOut(clamp((l.k - .10) / .82, 0, 1)); l.p.x = lerp(l.from.x, l.to.x, e); l.p.z = lerp(l.from.z, l.to.z, e); const g = this.H(l.p.x, l.p.z), up = l.slam ? (l.k < .62 ? smooth(l.k / .5) : l.k < .86 ? 1 + .05 * Math.sin(l.k * 60) * 0 : 1 - Math.pow((l.k - .86) / .14, 2)) : Math.pow(Math.sin(Math.PI * clamp(l.k, 0, 1)), .8); l.p.y = Math.max(g, lerp(l.from.y, l.to.y, e)) + up * l.lift; l.pitch = l.slam ? up * .18 : (l.k < .3 ? .34 * smooth(l.k / .3) : .34 * (1 - smooth((l.k - .3) / .5))) - .12 * smooth((l.k - .72) / .2) * (1 - smooth((l.k - .92) / .08));
      if (l.k >= 1) { l.p.copy(l.to); l.p.y = this.H(l.p.x, l.p.z); l.planted = true; l.pitch = 0; this.rest = this.speed ? (l.slam ? 1.0 : .34) / this.speed : .4; this.quake = l.slam ? 1.6 : 1; this.onStep && this.onStep(l.p, l, l.slam); } return; }
    this.rest -= dt; if (this.rest > 0 || !this.walk || this.dead) return;
    const dx = this.goal.x - this.pos.x, dz = this.goal.z - this.pos.z, D = Math.hypot(dx, dz); if (D < 2.5) { this.walk = false; this.onArrive && this.onArrive(); return; }
    const want = Math.atan2(dx, dz); this.yaw += clamp(wrapAngle(want - this.yaw), -.10, .10); const n = this.legs.length, order = n > 2 ? [0, 3, 1, 2] : [0, 1], l = this.legs[order[this.next % n]]; this.next++; const len = Math.min(R.stride * .5, D); this.home(l, _p, len + (n > 2 ? 0 : 0)); this.step(l, _p.x, _p.z, R.cycle / n * .82, R.lift);
  }

  update(dt) {
    this.time += dt; const R = this.R; if (!this.dead) this._gait(dt);
    // The body rides on its feet: mean of the soles, leaning over whichever leg carries it.
    let x = 0, y = 0, z = 0, sx = 0, sz = 0, n = 0; for (const l of this.legs) { x += l.p.x; z += l.p.z; const g = l.planted ? l.p.y : l.p.y - (l.p.y - this.H(l.p.x, l.p.z)); y += g; if (l.planted) { sx += l.p.x; sz += l.p.z; n++; } } const N = this.legs.length; x /= N; y /= N; z /= N; if (n && n < N) { sx = sx / n - x; sz = sz / n - z; } else sx = sz = 0;
    const kz = N > 2 ? .30 : .34; this.sway.x = damp(this.sway.x, sx * kz, 2.0, dt); this.sway.z = damp(this.sway.z, sz * kz * .5, 2.0, dt); const s = Math.sin(this.yaw), k = Math.cos(this.yaw); let cx = 0, cz = 0; for (const l of this.legs) { cx += l.x * k + l.z * s; cz += -l.x * s + l.z * k; } this.pos.x = damp(this.pos.x, x - cx / N, 3.2, dt); this.pos.z = damp(this.pos.z, z - cz / N, 3.2, dt); this.pos.y = damp(this.pos.y, y, 2.4, dt);
    const lat = this.sway.x * k - this.sway.z * s; this.leanZ = damp(this.leanZ, clamp(-lat * .012, -.07, .07), 2.4, dt); this.leanX = damp(this.leanX, (this.walk ? .035 : 0) + this.crouch * .10, 1.6, dt); this.quake = damp(this.quake, 0, 3.4, dt);
    const drop = this.quake * .55 * Math.exp(-0) ; this.hipY = R.hip - drop - this.crouch * R.hip * .46 + Math.sin(this.time * .9) * .10; this._solve(dt);
  }

  _solve(dt) {
    const R = this.R, w = this.w, P = w[BN.pelvis]; _p.set(this.pos.x + this.sway.x, this.pos.y + this.hipY, this.pos.z + this.sway.z); if (this.off) _p.add(this.off); _q.setFromEuler(_e.set(this.leanX * .5 + (this.fallX || 0), this.yaw, this.leanZ + (this.fallZ || 0))); P.compose(_p, _q, _one);
    /* legs */
    f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); for (const l of this.legs) { const hip = l.hip.set(l.x, -.4, l.z).applyMatrix4(P), an = l.ankle.set(l.p.x, l.p.y + R.ankle, l.p.z); if (l.kneel > 0) { const K = l.kneel; an.x += lerp(0, -f.x * R.shin * .82, K); an.z += lerp(0, -f.z * R.shin * .82, K); an.y -= K * .9; }
      const A = R.thigh, B = R.shin; d.subVectors(an, hip); let L = d.length(); if (L > (A + B) * .997) { if (l.kneel > 0 || this.dead) an.copy(hip).addScaledVector(d, (A + B) * .997 / L); L = (A + B) * .997; } d.normalize(); const q = (A * A - B * B + L * L) / (2 * L), h = Math.sqrt(Math.max(0, A * A - q * q)); const s = Math.sin(this.yaw), k = Math.cos(this.yaw), bow = l.bow * Math.sign(l.x); const hint = c.set(f.x * l.knee + k * bow, 0, f.z * l.knee - s * bow).normalize(); b.copy(hint).addScaledVector(d, -hint.dot(d)).normalize(); const kn = l.knee3.copy(hip).addScaledVector(d, q).addScaledVector(b, h);
      const t = BN.leg + l.i * 3, fw = new V(f.x, 0, f.z); joint(w[t], hip, _p.subVectors(hip, kn).clone(), fw); joint(w[t + 1], kn, _p.subVectors(kn, an).clone(), fw); _q.setFromEuler(_e.set(l.pitch + l.kneel * 1.1, this.yaw + l.bow * .8 * Math.sign(l.x), 0)); w[t + 2].compose(an, _q, _one); }
    /* hull, head, citadel */
    const H = w[BN.hull]; _m.compose(_p.set(...R.hull), _q.setFromEuler(_e.set(this.pitch + this.leanX * .6, wrapAngle(this.aim - this.yaw), -this.leanZ * .6)), _one); H.multiplyMatrices(P, _m);
    const C = this.cit; if (dt) { const ax = -this.leanX * 2 - (this.quake > .4 ? .02 : 0), az = -this.leanZ * 1.4; C.vx += ((ax * .5 - C.x) * 14 - C.vx * 2.6) * dt; C.vz += ((az * .5 - C.z) * 14 - C.vz * 2.6) * dt; C.x += C.vx * dt; C.z += C.vz * dt; } _m.compose(_p.set(...R.citadel), _q.setFromEuler(_e.set(C.x * .35, 0, C.z * .35)), _one); w[BN.citadel].multiplyMatrices(H, _m);
    _m.compose(_p.set(...R.head), _q.setFromEuler(_e.set(this.headPitch, this.headYaw, 0)), _one); w[BN.head].multiplyMatrices(H, _m);
    if (R.bell) { _m.compose(_p.set(...R.bell), _q.setFromEuler(_e.set(this.bell, 0, 0)), _one); w[BN.bell].multiplyMatrices(w[BN.citadel], _m); }
    for (const [n, sg] of [['doorL', 1], ['doorR', -1]]) if (R[n]) { _m.compose(_p.set(...R[n]), _q.setFromEuler(_e.set(0, sg * this.open * 2.05, 0)), _one); w[BN[n]].multiplyMatrices(H, _m); }
    /* arms: shoulders ride the hull, guns hold their own world bearing */
    for (const [n, ar, gu] of [['R', 'armR', 'gunR'], ['L', 'armL', 'gunL']]) { if (!R[ar]) continue; const G = this.gun[n]; _m.compose(_p.set(...R[ar]), _q.setFromEuler(_e.set(-this.pitch * .5 + Math.sin(this.time * .7 + (n === 'R' ? 0 : 2)) * .015 - G.kick * .06, 0, 0)), _one); w[BN[ar]].multiplyMatrices(H, _m); if (dt) { const ty = G.ty ?? this.aim, tp = G.ty === null ? -.05 : G.tp; const m = 1 - Math.exp(-dt * 1.7); G.y += clamp(wrapAngle(ty - G.y) * m, -.5 * dt, .5 * dt); G.p += clamp((tp - G.p) * m, -.4 * dt, .4 * dt); G.kick = damp(G.kick, 0, 2.6, dt); } const o = this.at(BN[ar], ...R[gu], new V()); _q2.setFromEuler(_e.set(-G.p, G.y, 0)); o.addScaledVector(_p.set(0, 0, -1).applyQuaternion(_q2), G.kick * 2.2); w[BN[gu]].compose(o, _q2, _one); }
    if (R.spin) { this.spinV = damp(this.spinV, 0, 1.1, dt); this.spinA = (this.spinA + this.spinV * dt) % TAU; _m.compose(_p.set(...R.spin), _q.setFromEuler(_e.set(0, 0, this.spinA)), _one); w[BN.spin].multiplyMatrices(w[BN.gunL], _m); }
    for (const p of Object.values(this.parts)) if (p.alive && !p.loose) { p.mesh.matrix.copy(w[p.def.b]); p.mesh.matrixWorldNeedsUpdate = true; if (p.spin) { p.spin.matrix.copy(w[BN.spin]); p.spin.matrixWorldNeedsUpdate = true; } }
    if (this.flags) { this.flagM.forEach(([b2, l], i) => { _m.multiplyMatrices(w[b2], l); this.flags.setMatrixAt(i, _m); }); this.flags.instanceMatrix.needsUpdate = true; }
    this.open = damp(this.open, this.openT, 1.8, dt); this.each(u => { u.footY.value = this.pos.y; });
  }
}
void rand;
