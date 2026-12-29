// Hard-surface modelling kit. Everything is chamfered so edges catch light, and merged into one
// geometry whose vertices carry a bone index, a palette slot and surface data.
import * as THREE from 'three';
import { patch, G, blit, passMat, once } from './materials.js';
import { TAU, rng } from './util.js';

/** Palette slots. Paint schemes only rewrite these colours. */
export const S = { armor: 0, second: 1, accent: 2, frame: 3, metal: 4, glow: 5, hot: 6, black: 7, warn: 8, sensor: 9, glassA: 10, glassB: 11, glassC: 12 };
// roughness, metalness, emissive, edge-wear for each slot
const SURF = [[.46, .35, 0, 1], [.5, .4, 0, .9], [.42, .3, 0, .8], [.62, .75, 0, .35], [.3, .95, 0, .5], [.3, 0, 1, 0], [.5, .2, .85, 0], [.8, .2, 0, .2], [.55, .2, 0, .8], [.12, .2, 1, 0], [.25, 0, 1, 0], [.25, 0, 1, 0], [.25, 0, 1, 0]];

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(); // scratch

export class Kit {
  constructor() { this.P = []; this.N = []; this.UV = []; this.SL = []; this.B = []; this.E = []; this.I = []; this._bone = 0; this._slot = 0; this.m = new THREE.Matrix4(); this.stack = []; this.flip = 1; this.mirrorBones = null; }
  /** Following parts belong to this bone (coordinates are bone-local). */
  bone(i) { this._bone = i; this.m.identity(); this.stack.length = 0; return this; }
  slot(s) { this._slot = s; return this; }
  push(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) { this.stack.push(this.m.clone()); const e = new THREE.Euler(rx, ry, rz, 'YXZ'); this.m.multiply(new THREE.Matrix4().compose(_v.set(x, y, z).clone(), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(s, s, s))); return this; }
  pop() { this.m.copy(this.stack.pop()); return this; }
  at(x, y, z, rx, ry, rz, fn) { if (typeof rx === 'function') { fn = rx; rx = ry = rz = 0; } this.push(x, y, z, rx, ry, rz); fn(this); return this.pop(); }
  /** Run fn twice, mirrored across x. */
  mirror(fn) { fn(1); const f = this.flip; this.flip = -f; fn(-1); this.flip = f; return this; }

  /** Flat convex polygon, counter-clockwise seen from outside. Vertices are shared inside the face only. */
  poly(pts, edge = 0) {
    const f = this.flip < 0, m = f ? mirrorMat(_flipM.copy(this.m)) : this.m, base = this.P.length / 3, n = pts.length;
    _a.copy(pts[1]).sub(pts[0]); _b.copy(pts[2]).sub(pts[0]); _a.cross(_b); if (_a.lengthSq() < 1e-14 && n > 3) { _a.copy(pts[2]).sub(pts[1]); _b.copy(pts[3]).sub(pts[1]); _a.cross(_b); }
    const ax = Math.abs(_a.x), ay = Math.abs(_a.y), az = Math.abs(_a.z), mode = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2; if (f) _a.x *= -1; _n.copy(_a).transformDirection(m);
    for (const p of pts) { const u = mode === 0 ? p.z * .42 + p.x * .1 : p.x * .42 + p.z * .1, v = mode === 1 ? p.z * .42 + p.y * .1 : p.y * .42; _v.copy(p); if (f) _v.x *= -1; _v.applyMatrix4(m); this.P.push(_v.x, _v.y, _v.z); this.N.push(_n.x, _n.y, _n.z); this.UV.push(u, v); this.SL.push(this._slot); this.B.push(this._bone); this.E.push(edge); }
    for (let i = 1; i < n - 1; i++) f ? this.I.push(base, base + i + 1, base + i) : this.I.push(base, base + i, base + i + 1); return this;
  }
  /** Chamfered box with optional taper and shear of the top face: t=[sx,sz], sh=[dx,dz]. */
  box(w, h, d, o = {}) {
    const x = w / 2, y = h / 2, z = d / 2, [tx, tz] = o.t || [1, 1], [sx, sz] = o.sh || [0, 0]; const b = Math.min(o.b ?? .035, x * .6 * Math.min(1, tx || .2), y * .6, z * .6 * Math.min(1, tz || .2));
    const V = (i, j, k, dx, dy, dz) => { const top = j > 0; const X = (x - 0) * (top ? tx : 1), Z = z * (top ? tz : 1); return new THREE.Vector3(i * (X - (dx ? 0 : b)) + (top ? sx : 0), j * (y - (dy ? 0 : b)), k * (Z - (dz ? 0 : b)) + (top ? sz : 0)); };
    // corner points on each face plane
    const F = (i, j, k, ax) => V(i, j, k, ax === 0, ax === 1, ax === 2);
    const quad = (a, e, c, f, edge) => { this.poly([a, e, c, f], edge); };
    for (const s of [1, -1]) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; const o2 = s > 0 ? q : q.slice().reverse();
      quad(...o2.map(([u, v]) => F(s, v, -u, 0)), 0); quad(...o2.map(([u, v]) => F(u, s, -v, 1)), 0); quad(...o2.map(([u, v]) => F(u, v, s, 2)), 0);
    }
    for (const i of [1, -1]) for (const j of [1, -1]) { const f = i * j > 0; const a = F(i, j, -1, 0), e = F(i, j, 1, 0), c = F(i, j, 1, 1), g = F(i, j, -1, 1); f ? quad(a, g, c, e, 1) : quad(a, e, c, g, 1); }
    for (const i of [1, -1]) for (const k of [1, -1]) { const f = i * k > 0; const a = F(i, -1, k, 0), e = F(i, 1, k, 0), c = F(i, 1, k, 2), g = F(i, -1, k, 2); f ? quad(a, e, c, g, 1) : quad(a, g, c, e, 1); }
    for (const j of [1, -1]) for (const k of [1, -1]) { const f = j * k > 0; const a = F(-1, j, k, 1), e = F(1, j, k, 1), c = F(1, j, k, 2), g = F(-1, j, k, 2); f ? quad(a, g, c, e, 1) : quad(a, e, c, g, 1); }
    for (const i of [1, -1]) for (const j of [1, -1]) for (const k of [1, -1]) { const a = F(i, j, k, 0), e = F(i, j, k, 1), c = F(i, j, k, 2); i * j * k > 0 ? this.poly([a, e, c], 1) : this.poly([a, c, e], 1); }
    return this;
  }
  /** Lathe-like tube along +Y: rings are [radius, y]. */
  lathe(rings, seg = 12, o = {}) {
    const cap = o.cap ?? true, off = o.off ?? 0; const R = rings.map(([r, y]) => Array.from({ length: seg }, (_, i) => { const a = (i + off) / seg * TAU; return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); }));
    for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < seg; i++) { const n = (i + 1) % seg; const thin = Math.abs(rings[j + 1][1] - rings[j][1]) < .06 ? 1 : 0; if (rings[j][0] < 1e-4) this.poly([R[j][i], R[j + 1][i], R[j + 1][n]], thin); else if (rings[j + 1][0] < 1e-4) this.poly([R[j][i], R[j + 1][i], R[j][n]], thin); else this.poly([R[j][i], R[j + 1][i], R[j + 1][n], R[j][n]], thin); }
    if (cap) { if (rings[0][0] > 1e-4) this.poly(R[0].slice(), 0); const L = R[R.length - 1]; if (rings[rings.length - 1][0] > 1e-4) this.poly(L.slice().reverse(), 0); } return this;
  }
  /** Cylinder along +Y with chamfered rims. */
  cyl(r, h, seg = 12, r2 = r, b = .03) { const k = Math.min(b, h * .3, r * .5, Math.max(r2 * .5, .001)); return this.lathe([[r - k, -h / 2], [r, -h / 2 + k], [r2, h / 2 - k], [Math.max(0, r2 - k), h / 2]], seg); }
  /** Cylinder along +Z (barrels, thrusters). */
  rod(r, len, seg = 10, r2 = r) { this.push(0, 0, 0, Math.PI / 2, 0, 0); this.cyl(r, len, seg, r2, .02); return this.pop(); }
  /** Extruded outline (points in XY, counter-clockwise) along Z with chamfered front and back. */
  ext(pts, d, b = .03) {
    const n = pts.length, z = d / 2, c = pts.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]); const inset = pts.map((p, i) => { const q = pts[(i + n - 1) % n], r = pts[(i + 1) % n]; const e1 = norm(p[0] - q[0], p[1] - q[1]), e2 = norm(r[0] - p[0], r[1] - p[1]); const nx = -(e1[1] + e2[1]), ny = e1[0] + e2[0], l = Math.hypot(nx, ny) || 1; const m = Math.min(2.2, 2 / l); return [p[0] + nx / l * b * m * 1, p[1] + ny / l * b * m]; });
    const V = (p, zz) => new THREE.Vector3(p[0], p[1], zz); const tris = THREE.ShapeUtils.triangulateShape(inset.map(p => new THREE.Vector2(p[0], p[1])), []);
    for (const t of tris) { const [i, j, k] = t; this.poly([V(inset[i], z), V(inset[j], z), V(inset[k], z)]); this.poly([V(inset[k], -z), V(inset[j], -z), V(inset[i], -z)]); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.poly([V(pts[i], -z + b), V(pts[j], -z + b), V(pts[j], z - b), V(pts[i], z - b)]); this.poly([V(pts[i], z - b), V(pts[j], z - b), V(inset[j], z), V(inset[i], z)], 1); this.poly([V(inset[i], -z), V(inset[j], -z), V(pts[j], -z + b), V(pts[i], -z + b)], 1); }
    return this;
  }
  sphere(r, seg = 12, rows = 8, sy = 1) { const R = []; for (let j = 0; j <= rows; j++) { const a = -Math.PI / 2 + Math.PI * j / rows; R.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * sy]); } return this.lathe(R, seg, { cap: false }); }
  /** Louvred vent facing +Z. */
  vent(w, h, n = 4) { const s = this._slot; this.slot(S.black).box(w, h, .05, { b: .01 }); this.slot(S.frame); for (let i = 0; i < n; i++) this.at(0, -h / 2 + h * (i + .5) / n, .03, .5, 0, 0, k => k.box(w * .9, h / n * .5, .03, { b: .006 })); return this.slot(s); }
  /** Thruster bell pointing along -Z with a hot throat. */
  bell(r, l = r * 1.2) { const s = this._slot; this.push(0, 0, 0, -Math.PI / 2, 0, 0); this.slot(S.frame).lathe([[r * .55, -l * .5], [r * .7, -l * .1], [r, l * .5], [r * .86, l * .5], [r * .5, -l * .05], [0, -l * .1]], 12, { cap: false }); this.slot(S.hot).lathe([[r * .48, -l * .02], [0, -l * .02]], 10, { cap: false }); this.pop(); return this.slot(s); }
  /** Hydraulic piston between two points. */
  piston(a, b, r = .05) { const s = this._slot; const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), L = d.length(); this.stack.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().compose(p.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); this.slot(S.metal).cyl(r * .6, L, 8); this.at(0, -L * .2, 0, k => k.slot(S.frame).cyl(r, L * .55, 8)); this.pop(); return this.slot(s); }

  /** Bake to a geometry. palette is an array of hex colours by slot. */
  build(palette) {
    const g = new THREE.BufferGeometry(), n = this.P.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.UV, 2));
    const si = new Uint8Array(n * 4), sf = new Float32Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = this.B[i]; const q = SURF[this.SL[i]]; sf[i * 4] = q[0]; sf[i * 4 + 1] = q[1]; sf[i * 4 + 2] = q[2]; sf[i * 4 + 3] = this.E[i] * q[3]; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('surf', new THREE.BufferAttribute(sf, 4)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setIndex(this.I); g.userData.slots = Uint8Array.from(this.SL); paint(g, palette); return g;
  }
  get tris() { return this.I.length / 3; }
}
const norm = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
const _flipM = new THREE.Matrix4();
// Conjugate by a mirror in x, so a part placed at +x lands at -x with the matching rotation.
function mirrorMat(m) { const e = m.elements; e[4] *= -1; e[8] *= -1; e[12] *= -1; e[1] *= -1; e[2] *= -1; return m; }

const _col = new THREE.Color();
/** Rewrite vertex colours from a palette. */
export function paint(g, palette) { const c = g.attributes.color, s = g.userData.slots; const lut = palette.map(h => { _col.set(h ?? 0x888888); return [_col.r, _col.g, _col.b]; }); for (let i = 0; i < s.length; i++) { const q = lut[s[i]] || lut[0]; c.array[i * 3] = q[0]; c.array[i * 3 + 1] = q[1]; c.array[i * 3 + 2] = q[2]; } c.needsUpdate = true; return g; }

/* ---------- panel-line detail map shared by all armour ---------- */
let panelTex;
/** R panel lines, G roughness variation, BA tangent normal. Drawn once at start-up. */
export function panelMap(renderer) {
  if (panelTex) return panelTex; const N = 1024, rt = new THREE.WebGLRenderTarget(N, N, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, depthBuffer: false }); once(() => _panels(renderer, rt, N)); panelTex = rt.texture; return panelTex;
}
function _panels(renderer, rt, N) {
  const cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d'), R = rng(77); c.fillStyle = '#808080'; c.fillRect(0, 0, N, N);
  const cells = []; const split = (x, y, w, h, d) => { if (d <= 0 || (w < 110 && h < 110) || (d < 3 && R() < .22)) { cells.push([x, y, w, h]); return; } const k = R.range(.34, .66); if (w > h) { split(x, y, w * k, h, d - 1); split(x + w * k, y, w * (1 - k), h, d - 1); } else { split(x, y, w, h * k, d - 1); split(x, y + h * k, w, h * (1 - k), d - 1); } }; split(0, 0, N, N, 6);
  for (const [x, y, w, h] of cells) {
    const g = 128 + R.range(-7, 7) | 0; c.fillStyle = `rgb(${g},${g},${g})`; c.fillRect(x, y, w, h); c.strokeStyle = '#2a2a2a'; c.lineWidth = 3; const cut = R() < .5 ? Math.min(w, h) * .18 : 0; c.beginPath(); c.moveTo(x + cut, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h - cut); c.lineTo(x + w - cut, y + h); c.lineTo(x, y + h); c.lineTo(x, y + cut); c.closePath(); c.stroke();
    if (R() < .55) for (const [a, b] of [[12, 12], [w - 12, 12], [12, h - 12], [w - 12, h - 12]]) { if (w < 60 || h < 60) break; c.fillStyle = '#4a4a4a'; c.beginPath(); c.arc(x + a, y + b, 3.4, 0, 7); c.fill(); c.fillStyle = '#a8a8a8'; c.beginPath(); c.arc(x + a - .8, y + b - .8, 1.8, 0, 7); c.fill(); }
    const t = R(); if (t < .20 && w > 80 && h > 60) { const n = R.int(3, 5); for (let i = 0; i < n; i++) { c.fillStyle = '#303030'; c.fillRect(x + w * .25, y + h * .3 + i * 9, w * .5, 4); } } else if (t < .36 && w > 70 && h > 70) { c.fillStyle = '#9a9a9a'; c.fillRect(x + w * .3, y + h * .3, w * .4, h * .4); c.strokeStyle = '#333'; c.lineWidth = 2; c.strokeRect(x + w * .3, y + h * .3, w * .4, h * .4); } else if (t < .5) { c.strokeStyle = '#3c3c3c'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + w * .5, y); c.lineTo(x + w * .5, y + h * .4); c.lineTo(x + w * .78, y + h * .62); c.lineTo(x + w * .78, y + h); c.stroke(); }
  }
  const src = new THREE.CanvasTexture(cv); src.wrapS = src.wrapT = THREE.RepeatWrapping; src.minFilter = THREE.LinearFilter; src.generateMipmaps = false;
  const m = passMat(`uniform sampler2D t, n; void main(){ vec2 e = vec2(1. / ${N}., 0.); float h = texture2D(t, vUv).r; float x = texture2D(t, vUv + e.xy).r - texture2D(t, vUv - e.xy).r, y = texture2D(t, vUv + e.yx).r - texture2D(t, vUv - e.yx).r; vec4 g = texture2D(n, vUv * 3.); gl_FragColor = vec4(h, clamp(g.r * .6 + g.g * .4, 0., 1.), .5 - x * .55, .5 - y * .55); }`, { t: { value: src }, n: G.uNoise });
  blit(renderer, m, rt); renderer.setRenderTarget(null); m.dispose(); src.dispose();
}

/**
 * Armour material. Every unit gets its own instance (own uniforms) but all of them share one program.
 * uniforms: hit (damage flash), heat (red-hot), tint/tintK (state glow), ghost (stealth 0..1), glowK, wear, dissolve
 */
export function armorMat(renderer, { skinned = true, instanced = false, extra = {} } = {}) {
  const u = { panel: { value: panelMap(renderer) }, hit: { value: 0 }, heat: { value: 0 }, tint: { value: new THREE.Color(0, 0, 0) }, tintK: { value: 0 }, ghost: { value: 0 }, fill: { value: .16 }, glowK: { value: 2.2 }, wear: { value: .55 }, dust: { value: new THREE.Color(.36, .3, .24) }, dustK: { value: .35 }, footY: { value: 0 }, pscale: { value: 1 }, fogK: { value: 1 }, heatZ: { value: new THREE.Vector2(-9001, -9000) }, cut: { value: new THREE.Vector2(0, 0) }, ...extra };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: 1 }); m.userData.u = u;
  patch(m, `armor${skinned ? 's' : ''}${instanced ? 'i' : ''}`, {
    uniforms: u,
    vert: [['#include <common>', '#include <common>\nattribute vec4 surf; varying vec4 vS; varying vec2 vPU; varying vec3 vWN; varying float vLZ;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvS = surf; vPU = uv; vLZ = position.z;'], ['#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvWN = inverseTransformDirection(transformedNormal, viewMatrix);']],
    frag: [['#include <common>', `#include <common>
      varying vec4 vS; varying vec2 vPU; varying vec3 vWN; varying float vLZ; uniform vec2 cut, heatZ; uniform sampler2D panel, uNoise; uniform float hit, heat, tintK, ghost, fill, glowK, wear, uTime, dustK, footY, pscale, fogK; uniform vec3 tint, dust;\n#define FOG_K`],
    ['#include <color_fragment>', `#include <color_fragment>
      if (cut.x != 0. && (vLZ - cut.y + (texture2D(uNoise, vPU * .7).r - .5) * 5.) * cut.x < 0.) discard; vec4 pn = texture2D(panel, vPU * pscale); float emis = vS.z; float solid = 1. - step(.5, emis); float line = mix(1., smoothstep(.12, .42, pn.r), solid * .8); vec4 gn = texture2D(uNoise, vPU * .55 * pscale);
      float scr = smoothstep(.52, .74, gn.g * .55 + pn.g * .35 + vS.w * .42) * wear * solid; vec3 bare = vec3(.42, .41, .40);
      diffuseColor.rgb *= line * (.86 + .28 * pn.g) * mix(1., .80, solid); diffuseColor.rgb = mix(diffuseColor.rgb, bare, scr * clamp(vS.w * .75 + .12, 0., 1.));
      float dk = dustK * solid * smoothstep(3.4, 0., vFogW.y - footY) * smoothstep(.3, .75, gn.r + max(vWN.y, 0.) * .3); diffuseColor.rgb = mix(diffuseColor.rgb, dust, dk * .7);`],
    ['#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vS.x + (pn.g - .5) * .34 + dk * .4 - scr * .12, .08, 1.);'],
    ['#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(mix(vS.y, .9, scr) - dk * .3, 0., 1.);'],
    ['#include <normal_fragment_maps>', `vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vPU), s1 = dFdy(vPU); vec3 T = q0 * s1.y - q1 * s0.y, Bt = -q0 * s1.x + q1 * s0.x; float il = inversesqrt(max(max(dot(T, T), dot(Bt, Bt)), 1e-12)); vec2 nd = (pn.ba - .5) * 2.6 * solid; normal = normalize(normal + (T * nd.x + Bt * nd.y) * il);`],
    ['#include <emissivemap_fragment>', `totalEmissiveRadiance = diffuseColor.rgb * step(.5, emis) * emis * glowK; vec3 Vd = normalize(vViewPosition); float rim = pow(max(0., 1. - abs(dot(normal, Vd))), 2.6);
      totalEmissiveRadiance += diffuseColor.rgb * fill * (.7 + .5 * vWN.y) * solid + (uFogSun * .55 + .06) * rim * fill * 1.6 + tint * tintK * (rim * 1.6 + .10) + vec3(1., .95, .88) * hit * (.14 + rim * 1.1) + vec3(1.7, .36, .05) * heat * smoothstep(heatZ.x, heatZ.y, vLZ) * (.05 + rim * .55 + smoothstep(.42, .80, gn.g) * 1.15);`],
    ['#include <opaque_fragment>', `if (ghost > 0.) { float sc = fract(vFogW.y * 5. - uTime * 1.2); float gr = texture2D(uNoise, gl_FragCoord.xy / 512.).a; if (gr < ghost * (.86 - rim * .9)) discard; outgoingLight = mix(outgoingLight, tint * (rim * 1.8 + .12 + .25 * step(.86, sc)), ghost); }
      #include <opaque_fragment>`]],
  }); return m;
}
