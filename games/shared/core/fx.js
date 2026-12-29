// Pooled effect primitives: beams, ground rings, walls, spheres, slashes, lightning, ribbons, light cones, wings, bolts.
// Each primitive has several shading styles; skills combine them with their own choreography.
import * as THREE from 'three';
import { fxMat, G } from './materials.js';
import { TAU, clamp, rand } from './util.js';

const V = THREE.Vector3;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _x = new V(), _y = new V(), _z = new V(), _up = new V(0, 1, 0), _t = new V();
const col3 = c => (Array.isArray(c) ? c : [c.r, c.g, c.b]);

/** Orient `obj` so +Z points along dir. */
export function aimZ(obj, dir, up = _up) {
  _z.copy(dir).normalize(); if (Math.abs(_z.dot(up)) > .995) _x.set(1, 0, 0); else _x.crossVectors(up, _z).normalize(); _y.crossVectors(_z, _x); _m.makeBasis(_x, _y, _z); obj.quaternion.setFromRotationMatrix(_m); return obj;
}

class Pool {
  constructor(scene, max, geo, make, order = 10) { this.scene = scene; this.max = max; this.geo = geo; this.make = make; this.order = order; this.items = []; }
  take(life = 1) {
    let it = this.items.find(i => !i.live);
    if (!it && this.items.length < this.max) { const { mat, u } = this.make(); const mesh = new THREE.Mesh(this.geo, mat); mesh.frustumCulled = false; mesh.renderOrder = this.order; this.scene.add(mesh); it = { mesh, u, gen: 0 }; this.items.push(it); }
    if (!it) it = this.items.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    it.live = true; it.t = 0; it.life = life; it.tick = null; it.end = 0; it.gen++; it.mesh.visible = true; it.mesh.scale.setScalar(1); it.mesh.quaternion.identity(); it.mesh.position.set(0, 0, 0);
    const gen = it.gen; it.stop = (f = .2) => { if (it.gen === gen && it.live && !it.end) { it.end = f; it.ek = f; } }; it.alive = () => it.live && it.gen === gen; return it;
  }
  update(dt) {
    for (const it of this.items) { if (!it.live) continue; it.t += dt; let k = it.life === Infinity ? 0 : clamp(it.t / it.life, 0, 1); let f = 1; if (it.end) { it.ek -= dt; f = Math.max(0, it.ek / it.end); }
      it.u.k.value = k; it.u.f.value = f; if (it.tick && it.tick(it, dt, k) === false) f = 0; if (k >= 1 || f <= 0) { it.live = false; it.mesh.visible = false; } }
  }
  clear() { for (const it of this.items) { it.live = false; it.mesh.visible = false; it.gen++; } }
}
const baseU = extra => ({ k: { value: 0 }, f: { value: 1 }, style: { value: 0 }, seed: { value: 0 }, c0: { value: new THREE.Color(1, 1, 1) }, c1: { value: new THREE.Color(1, 1, 1) }, uHeight: HM.tex, uHM: HM.info, ...extra });
/** Height map shared by every ground-hugging effect. */
export const HM = { tex: { value: null }, info: { value: new THREE.Vector4(0, 0, 0, 0) } };
const HGLSL = 'uniform sampler2D uHeight; uniform vec4 uHM; float gh(vec2 p){ if (uHM.z <= 0.) return uHM.w; vec2 q = clamp(p / uHM.z + .5, 0., 1.); return texture2D(uHeight, q).r; }';

/* ---------- geometry ---------- */
function grid(nu, nv) { // u along x, v along y, both 0..1
  const p = [], ix = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(i / nu, j / nv, 0);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; ix.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}
function beamGeo() { // layer 0 core, 1 halo, 2..4 helix strands
  const p = [], ix = []; const tube = (L, seg, h) => { const b = p.length / 3; for (let j = 0; j <= h; j++) for (let i = 0; i <= seg; i++) p.push(i / seg, j / h, L); for (let j = 0; j < h; j++) for (let i = 0; i < seg; i++) { const a = b + j * (seg + 1) + i; ix.push(a, a + 1, a + seg + 2, a, a + seg + 2, a + seg + 1); } };
  tube(0, 10, 16); tube(1, 14, 16); for (let s = 0; s < 3; s++) tube(2 + s, 1, 72);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}

/* ---------- shaders ---------- */
const BEAM_V = /* glsl */`uniform float rad, len, grow, style, uTime, seed, strands; varying vec3 vP; varying float vF, vL, vZ; varying vec3 vW;
void main(){ float a = position.x * 6.2831853, z = position.y, L = position.z; vP = vec3(position.x, z, L); vL = L; float zz = z * min(1., grow); vZ = zz * len; vec3 n = vec3(cos(a), sin(a), 0.); vec3 p;
  if (L < 1.5) { float r = rad * (L < .5 ? .40 : 1.); r *= smoothstep(-.02, .03, zz) * (1. + .1 * sin(vZ * 1.1 - uTime * 34. + seed)); if (style == 3.) r *= .75 + zz * .8; p = n * r + vec3(0., 0., vZ); }
  else { float q = (L - 2.) * 2.0943951 + vZ * .55 - uTime * 13.; float on = step(L - 1.5, strands); float R = rad * (1.05 + .22 * sin(vZ * .21 + L * 2.)) * on * smoothstep(0., .06, zz); vec3 c = vec3(cos(q), sin(q), 0.); p = c * (R + (position.x - .5) * rad * .34 * on) + vec3(0., 0., vZ); n = c; }
  vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; vec3 N = normalize(mat3(modelMatrix) * n); vF = abs(dot(N, normalize(cameraPosition - vW))); gl_Position = projectionMatrix * viewMatrix * w; }`;
const BEAM_F = /* glsl */`uniform vec3 c0, c1; uniform float k, f, style, len, rad, seed, strands; varying vec3 vP; varying float vF, vL, vZ; varying vec3 vW;
void main(){ float tip = smoothstep(1., .965, vP.y); float n = texture2D(uNoise, vec2(vP.x * 1. + seed, vZ * .035 - uTime * 1.9)).r; float n2 = texture2D(uNoise, vec2(vP.x * 2. - seed, vZ * .09 - uTime * 3.1)).g; vec3 c; float a;
  if (vL < .5) { a = smoothstep(.05, .6, vF); c = mix(c1, c0, a * a) * (.62 + n * .35); if (style == 2.) c *= .55 + .9 * smoothstep(.55, .9, sin(vZ * 2.1 - uTime * 42.) * .5 + .5); }
  else if (vL < 1.5) { a = pow01(vF, 2.2) * .46; c = c1 * (.45 + 1.4 * n2 * n2);
    if (style == 1.) { float e = smoothstep(.42, .75, n + vF * .25); c = mix(c1 * .5, c0, e * e) * (.6 + e); a *= .35 + e * 1.1; }
    if (style == 2.) { float r = smoothstep(.72, .98, sin(vZ * 2.1 - uTime * 42.) * .5 + .5); a = pow01(vF, 1.4) * .22 + r * .8 * smoothstep(0., .3, vF); }
    if (style == 3.) { float e = smoothstep(.35, .8, n2 + n * .4); c = mix(c1, c0, e); a = pow01(vF, 1.5) * e; }
    if (style == 4.) { float e = smoothstep(.86, .99, 1. - abs(fract(n * 3. + vP.x * 2.) - .5) * 2.); c = c1 * .5 + c0 * e * 2.; a = pow01(vF, 2.) * .4 + e * .7; } }
  else { a = .85 * smoothstep(.5, .05, abs(vP.x - .5)) * smoothstep(0., .1, vP.y) * (.45 + .8 * n); c = mix(c1, c0, .30) * 1.1; }
  a *= tip * f * smoothstep(0., .04, k + step(k, 0.)) * (1. - smoothstep(.72, 1., k)) * (1. - fogAmt(vW) * .85); if (a < .003) discard; gl_FragColor = vec4(c * a, 0.); }`;

const RING_V = /* glsl */`${HGLSL} uniform float r0, r1, arc, rot, lift, flat_; varying vec2 vU; varying vec2 vQ; varying vec3 vW; varying float vR;
void main(){ float a = (position.x - .5) * arc + rot; float r = mix(r0, r1, position.y); vU = position.xy; vR = r; vQ = vec2(sin(position.x * 6.2831853), cos(position.x * 6.2831853)) * position.y; vec3 p = vec3(sin(a) * r, 0., cos(a) * r); vec4 w = modelMatrix * vec4(p, 1.); if (flat_ < .5) w.y = max(gh(w.xz), modelMatrix[3].y - 3.) + lift; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z -= .0006 * gl_Position.w; }`;
const RING_F = /* glsl */`uniform vec3 c0, c1; uniform float k, f, style, seed, r0, r1, arc, fill, spin; varying vec2 vU; varying vec2 vQ; varying vec3 vW; varying float vR;
float ln(float d, float w){ return smoothstep(w, 0., abs(d)); }
float sg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
void main(){ float v = vU.y, u = vU.x, a = 0.; vec3 c = c0; float fade = 1. - smoothstep(.55, 1., k); float R = max(r1, .001); float px = fwidth(v) + .0015; float ang = u * 6.2831853;
  if (style < .5) { a = pow01(v, 3.) * smoothstep(1., .93, v); float n = texture2D(uNoise, vec2(u * 6., v * .4 + seed)).r; a *= .45 + n; c = mix(c1, c0, pow01(v, 5.)); fade = pow(1. - k, 1.4); }
  else if (style < 1.5) { float s = ang + uTime * .6 * spin; a = ln(v - .97, .012 + px) + ln(v - .72, .008 + px) * .7 + ln(v - .30, .010 + px); a += step(.5, fract(s * 9.549)) * ln(v - .91, .022 + px) * .9; a += step(.34, fract(-s * .955 + .2)) * ln(v - .80, .03 + px) * .5; a += step(.96, fract(s * 1.9099)) * step(.36, v) * step(v, .7) * .8; a += .07 * v; a *= smoothstep(0., .18, k + step(k, 0.) ); c = mix(c1, c0, a); }
  else if (style < 2.5) { vec2 p = vQ * R * 1.15, s = vec2(1., 1.7320508); vec4 hc = floor(vec4(p, p - vec2(.5, 1.)) / s.xyxy) + .5; vec4 h = vec4(p - hc.xy * s, p - (hc.zw + .5) * s); vec2 q = abs(dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw); float e = .5 - max(dot(q, s * .5), q.x); float w = smoothstep(.34, 0., abs(v - k * 1.15)); a = (smoothstep(.09, .02, e) + .22) * w + smoothstep(.06, .01, e) * .12 * step(v, k * 1.15); c = mix(c1, c0, w); }
  else if (style < 3.5) { float cr = texture2D(uNoise, vW.xz * .055 + seed).b; float n = texture2D(uNoise, vW.xz * .02 + seed * 3.).r; float w = max(1e-4, .16 * (1. - v) * smoothstep(0., .12, k + step(k, 0.))); a = smoothstep(w, w * .15, cr) * smoothstep(1., .35, v + (n - .5) * .9); c = mix(c0, c1, smoothstep(0., .8, k)); a *= 1. - .55 * k; }
  else if (style < 4.5) { float best = 9.; for (int i = 0; i < 7; i++) { float q = float(i) * 6.2831853 / 7. + uTime * .5 * spin; float q2 = q + 3. * 6.2831853 / 7.; best = min(best, sg(vQ, vec2(cos(q), sin(q)) * .92, vec2(cos(q2), sin(q2)) * .92)); } a = smoothstep(.022 + px, 0., best) * smoothstep(0., .02, k * 1.6 - (1. - v) * .6 + .02) + .25 * exp(-best * 26.) + ln(v - .95, .014 + px) + ln(v - .36, .010 + px) * .6; c = mix(c1, c0, smoothstep(.05, .0, best)); }
  else if (style < 5.5) { float lg = log(max(v, 0.) + .02), w = fract(lg * 2.2 + uTime * 1.5 * spin); float sp = fract(ang * .4775 + lg * 1.4 + uTime * .8 * spin); a = (smoothstep(.72, 1., w) * .75 + smoothstep(.86, 1., sp) * .8) * smoothstep(1., .7, v) * smoothstep(.05, .2, v); c = mix(c1, c0, 1. - v); }
  else if (style < 6.5) { a = ln(v - .97, .018 + px) + .045 + (.09 + .10 * step(.5, fract((vQ.x + vQ.y) * 5.5))) * step(v, fill); a += ln(v - fill, .02 + px) * .8; vec2 q = abs(vQ); a += (step(min(q.x, q.y), .012) * step(.55, v) * .8); a *= .75 + .25 * sin(uTime * 18.); fade = 1.; }
  else if (style < 7.5) { float e = min(u, 1. - u) * arc * vR; a = smoothstep(.16, .0, e) + .13 + .25 * step(v, fill) + ln(v - fill, .015 + px) + ln(v - .985, .012 + px); a += .10 * step(.5, fract((v * R - uTime * 7.) * .5)); a *= .75 + .25 * sin(uTime * 16.); fade = 1.; }
  else if (style < 8.5) { float w = 0.; for (int i = 0; i < 3; i++) { float q = fract(k * 1.4 + float(i) * .22); w += ln(v - q, .03) * (1. - q); } a = w; c = mix(c1, c0, .5); }
  else if (style > 9.5) { float q = ang * .159155; float r1 = texture2D(uNoise, vec2(q * 3. + uTime * .05 * spin, v * .22 - uTime * .22)).r, r2 = texture2D(uNoise, vec2(q * 9. - uTime * .08 * spin, v * .5 - uTime * .5)).g; float ray = pow(smoothstep(.25, .8, r1 * .6 + r2 * .5), 1.6); a = (ray * 1.5 + .12) * pow(max(0., 1. - v), 1.5) * smoothstep(.10, .30, v) * 1.8; c = mix(c1, c0, ray * (1. - v)); fade = 1.; }
  else { float s = ang - uTime * 2.2 * spin; float t = fract(s * .159155 * 12.); float g = smoothstep(.93, .90, v + step(.5, t) * .09) * smoothstep(.70, .74, v); a = g * .8 + ln(v - .58, .02) + step(.7, fract(s * .4775)) * ln(v - .48, .05) * .7; c = mix(c1, c0, g); }
  float hz = 1. - fogAmt(vW) * .9; a *= fade * f * hz; if (a < .003) discard; /* warnings darken the ground beneath them, so they read on any colour of soil */ float ink = style > 5.5 && style < 7.5 ? .50 * smoothstep(1., .975, v) : style > .5 && style < 1.5 ? .16 * smoothstep(1., .96, v) : 0.; gl_FragColor = vec4(c * a, ink * f * hz * fade); }`;

const WALL_V = /* glsl */`${HGLSL} uniform float r0, r1, hgt, style, uTime, bulge, ground; varying vec2 vU; varying float vF; varying vec3 vW;
void main(){ float a = position.x * 6.2831853, v = position.y; vU = position.xy; float r = mix(r0, r1, pow(v, style == 2. ? 1.7 : 1.)) + sin(v * 3.1416) * bulge; vec2 o = style == 2. ? vec2(sin(uTime * 2.3 + v * 3.), cos(uTime * 1.9 + v * 2.6)) * v * r1 * .28 : vec2(0.); vec4 w = modelMatrix * vec4(sin(a) * r + o.x, v * hgt, cos(a) * r + o.y, 1.); if (ground > .5) w.y += gh(w.xz) - modelMatrix[3].y - .2; vW = w.xyz; vF = abs(dot(normalize(vec3(sin(a), 0., cos(a))), normalize(cameraPosition - vW))); gl_Position = projectionMatrix * viewMatrix * w; }`;
const WALL_F = /* glsl */`uniform vec3 c0, c1; uniform float k, f, style, seed, hgt; varying vec2 vU; varying float vF; varying vec3 vW;
void main(){ float u = vU.x, v = vU.y, w = clamp(1. - v, 0., 1.), a, cov = 0.; vec3 c; float n = texture2D(uNoise, vec2(u * 4. + seed, v * .35 - uTime * .55)).r, n2 = texture2D(uNoise, vec2(u * 9. - seed, v * .7 - uTime * .9)).r; float edge = smoothstep(0., .35, vF);
  if (style < .5) { a = pow(w, 2.2) * (.35 + n * 1.1); c = mix(c1, c0, pow(w, 4.)); }
  else if (style < 1.5) { float d = smoothstep(.32, .75, n * .6 + n2 * .45 + (1. - v) * .42 - .12 - k * .42); a = d * smoothstep(1., .55, v) * smoothstep(0., .06, v + .02) * edge; c = mix(c1, c0, n2); a *= .8; gl_FragColor = vec4(applyFog(c, vW) * a * f, a * f); if (a < .01) discard; return; }
  else if (style < 2.5) { float s = fract(u * 3. + v * 1.9 - uTime * 1.6); float b = smoothstep(.35, 1., s) * (.4 + n2 * 1.2); a = b * edge * smoothstep(0., .1, v) * smoothstep(1., .72, v); c = mix(c1, c0, b); }
  else if (style < 3.5) { float t = texture2D(uNoise, vec2(u * 5. + seed, v * .5 - uTime * 1.35)).r + texture2D(uNoise, vec2(u * 11., v * .9 - uTime * 2.2)).r * .5; float e = t * 1.15 - v * 1.05; a = smoothstep(.10, .42, e) * edge; c = mix(c1, c0, smoothstep(.25, .75, e)); }
  else if (style < 4.5) { vec2 p = vec2(u * 26., v * hgt * 1.4), s = vec2(1., 1.7320508); vec4 hc = floor(vec4(p, p - vec2(.5, 1.)) / s.xyxy) + .5; vec4 h = vec4(p - hc.xy * s, p - (hc.zw + .5) * s); vec2 q = abs(dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw); float e = .5 - max(dot(q, s * .5), q.x); a = (smoothstep(.10, .02, e) + .14) * w * (.4 + n); c = mix(c1, c0, smoothstep(.1, .0, e)); }
  else if (style < 5.5) { float g = step(.5, fract(u * 30.)) * step(.35, fract(u * 7. + floor(v * 6.) * .37 + uTime * .1)) * step(.25, fract(v * 6.)); a = (g * .8 + .12) * smoothstep(1., .5, v) * smoothstep(0., .08, v); c = mix(c1, c0, g); }
  else { a = pow01(vF, 1.6) * (.55 + n * .7) * smoothstep(1., .6, v); c = mix(c1, c0, pow01(vF, 3.)); }
  a *= f * (1. - smoothstep(.6, 1., k)) * (1. - fogAmt(vW) * .85); if (a < .003) discard; gl_FragColor = vec4(c * a, cov); }`;

const BALL_V = /* glsl */`uniform float style, uTime, seed, disp, k; uniform sampler2D uNoise; varying vec3 vO, vN, vW;
void main(){ vO = position; vec3 p = position; if (disp > 0.) { float n = texture2D(uNoise, p.xy * .6 + uTime * .16 + seed).r + texture2D(uNoise, p.yz * .7 - uTime * .13).r - 1.; p *= 1. + n * disp * (1. + k * 1.6); } vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * position); gl_Position = projectionMatrix * viewMatrix * w; }`;
const BALL_F = /* glsl */`uniform vec3 c0, c1; uniform float k, f, style, seed, dens, reveal; uniform vec4 hit[4]; varying vec3 vO, vN, vW;
vec2 hx(vec2 p){ vec2 s = vec2(1., 1.7320508); vec4 hc = floor(vec4(p, p - vec2(.5, 1.)) / s.xyxy) + .5; vec4 h = vec4(p - hc.xy * s, p - (hc.zw + .5) * s); bool b = dot(h.xy, h.xy) < dot(h.zw, h.zw); vec2 q = abs(b ? h.xy : h.zw); vec2 id = b ? hc.xy : hc.zw + .5; return vec2(.5 - max(dot(q, s * .5), q.x), fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5)); }
vec2 hexS(vec3 n, float d){ vec3 a = abs(n); vec2 p = a.x > a.y && a.x > a.z ? n.yz / a.x : a.y > a.z ? n.xz / a.y : n.xy / a.z; return hx(p * d); }
void main(){ vec3 V = normalize(cameraPosition - vW), N = normalize(vN), O = normalize(vO); float fr = pow01(1. - abs(dot(N, V)), 2.4); float a = 0., cov = 0.; vec3 c = c0; float rv = smoothstep(reveal * 2.2 - 1.1 + .12, reveal * 2.2 - 1.1, -O.y * -1.); float h = 0.;
  for (int i = 0; i < 4; i++) { vec4 q = hit[i]; if (q.w <= 0.) continue; float d = acos(clamp(dot(O, q.xyz), -1., 1.)); float w = (1. - q.w), e = (d - w * 1.5) * 7.; h += exp(-e * e) * q.w * 1.6 + exp(-d * d * 22.) * q.w * q.w * 2.; }
  float n = texture2D(uNoise, O.xy * .45 + O.z * .3 + seed + uTime * .03).r;
  if (style < .5) { vec2 e = hexS(O, dens); float L = smoothstep(.085, .015, e.x); float fl = pow01(.5 + .5 * sin(uTime * 2.2 + e.y * 40.), 6.); a = fr * .75 + L * (.20 + fr * .9 + h) + fl * .10 + h * .45 * (.4 + .6 * step(.4, e.y)); c = mix(c1, c0, clamp(L * .7 + h + fr * .3, 0., 1.)); }
  else if (style < 1.5) { vec3 an = abs(O); vec2 tp = (an.x > an.y && an.x > an.z ? O.yz / an.x : an.y > an.z ? O.xz / an.y : O.xy / an.z) * dens; float l1 = abs(fract(tp.y * 1.1547) - .5), l2 = abs(fract(tp.x + tp.y * .57735) - .5), l3 = abs(fract(tp.x - tp.y * .57735) - .5); float L = smoothstep(.43, .49, max(l1, max(l2, l3))); float fc = fract(sin(floor(tp.y * 1.1547) * 12.9 + floor(tp.x + tp.y * .57735) * 78.2 + floor(tp.x - tp.y * .57735) * 37.7) * 43758.5); h += pow01(.5 + .5 * sin(uTime * 1.7 + fc * 50.), 8.) * .22; float cr = texture2D(uNoise, O.xy * 1.3 + O.z).b; a = fr * 1.1 + L * .5 + smoothstep(.10, .0, cr) * .4 + h; c = mix(c1, c0, L + h); }
  else if (style < 2.5) { a = fr * 1.35 + .03 + h; float t = fr * 5. + n * 2.6 + uTime * .25; c = mix(mix(c0, c1, .5 + .5 * sin(t)), c0, h); a *= .7 + .6 * n; }
  else if (style < 3.5) { float t = texture2D(uNoise, O.xy * .7 + vec2(uTime * .22, -uTime * .3) + seed).r * .55 + texture2D(uNoise, O.yz * 1.5 - uTime * .35 + seed).g * .34 + texture2D(uNoise, O.zx * 3.1 + seed * 2.).b * .22; float al = smoothstep(k * .95 - .10, k * .95 + .16, t) * (1. - smoothstep(.22, .80, fr + (t - .5) * .55)); float ht = clamp(t * 1.2 + (1. - fr) * .30 - k * .95, 0., 1.); c = mix(vec3(.05, .038, .03), c1, smoothstep(.08, .40, ht)); c = mix(c, c0, smoothstep(.45, .92, ht)) * (.4 + 1.15 * ht); a = al; cov = al * .92; }
  else if (style < 4.5) { cov = 1.; a = pow(fr, 2.2) * 1.7; c = c0; gl_FragColor = vec4(c * a * f, f); return; }
  else if (style < 5.5) { float t = texture2D(uNoise, O.xy * .62 + O.z * .3 + seed).r * .55 + texture2D(uNoise, O.yz * 1.5 - O.x * .4 + seed * 2. + uTime * .2).g * .55; float bn = smoothstep(k * .95 + .02, k * .95 + .32, t); float d = pow(1. - k, 1.5); a = (pow(fr, 1.2) * .75 * bn + (.18 + .85 * bn * t) * (1. - fr * .6) * (1. - k * .5)) * d * 1.7; c = mix(c1, c0, clamp(bn * (1. - k) * 1.1 - fr * .3, 0., 1.)); cov = bn * d * .35; }
  else if (style < 6.5) { float la = asin(clamp(O.y, -1., 1.)), lo = atan(O.x, O.z); float g = max(smoothstep(.94, 1., cos(lo * dens)), smoothstep(.94, 1., cos(la * dens * 1.2 + uTime))); a = g * (.45 + fr) + fr * .35 + h; c = mix(c1, c0, g); }
  else if (style < 7.5) { float s = O.y * dens * 3. - uTime * 6.; float g = smoothstep(.6, 1., sin(s)); a = fr * .9 + g * .35 * (.4 + fr); c = mix(c1, c0, g); }
  else if (style < 8.5) { float an = atan(O.x, O.z) * 1.9099; float row = floor(O.y * 4.); float t = abs(fract(an + row * .5) - .5) * 2.; float pl = step(t, .9) * step(.08, fract(O.y * 4.)) ; float eg = pl - step(t, .82) * step(.14, fract(O.y * 4.)) * step(fract(O.y * 4.), .94); a = eg * .9 + pl * (.10 + fr * .4) + h * .8; c = mix(c1, c0, eg + h); }
  else if (style < 9.5) { a = fr * .5 + pow(max(0., n - .42) * 2.6, 2.) * .9; c = mix(c1, c0, n); }
  else { a = pow(fr, 1.5) * (1. - k) * (1. - k) * 1.5; c = mix(c1, c0, fr); }
  float ed = style > 4.5 && style < 5.5 ? 1. : 1. - smoothstep(.85, 1., k); cov *= ed; a *= rv * f * ed; float fo = 1. - fogAmt(vW) * .85; if (a < .003 && cov < .01) discard; gl_FragColor = vec4(c * a * fo, cov * rv * f); }`;

const SLASH_V = /* glsl */`uniform float r0, r1, arc, lift, taper; varying vec2 vU; varying vec3 vW;
void main(){ float u = position.x, v = position.y; vU = position.xy; float a = (u - .5) * arc; float th = pow(max(0., sin(clamp(u * 1.0, 0., 1.) * 3.14159)), taper); float r = mix(mix(r1, r0, th), r1, v); vec4 w = modelMatrix * vec4(sin(a) * r, (u - .5) * lift, cos(a) * r, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SLASH_F = /* glsl */`uniform vec3 c0, c1; uniform float k, f, style, seed, sweep; varying vec2 vU; varying vec3 vW;
void main(){ float u = vU.x, v = clamp(vU.y, 0., 1.); float head = sweep > 0. ? min(1.25, k * sweep) : 1.3; float vis = smoothstep(0., .07, head - u) ; float age = clamp((head - u) * 1.2, 0., 1.); float n = texture2D(uNoise, vec2(u * .7 - uTime * .5 + seed, vU.y * .55 + seed)).r, st = texture2D(uNoise, vec2(u * .16 + seed, vU.y * 2.3)).g; float a; vec3 c; float cov = 0.;
  float edge = smoothstep(.84, .975, v) * smoothstep(1., .988, v); float body = pow(v, 1.8); float sk = texture2D(uNoise, vec2(u * .22 + seed * 3., vU.y * 3.4 + seed)).r; float sk2 = texture2D(uNoise, vec2(u * .5 - k * .4 + seed, vU.y * 7.)).b; float streak = smoothstep(.34, .78, sk * .65 + sk2 * .5);
  if (style < .5) { a = edge * 1.7 + body * (.10 + 1.0 * streak) * (1. - age * .75); c = mix(c1, c0, clamp(edge + body * streak * streak * .55, 0., 1.)); cov = body * .28 * (1. - age); }
  else if (style < 1.5) { float t = texture2D(uNoise, vec2(u * 1.6 - uTime * 1.4, vU.y * .8 + seed)).r; float e = smoothstep(.28, .8, t + v * .55 - age * .45); a = e * 1.1 + edge * .6; c = mix(c1, c0, e * v); }
  else if (style < 2.5) { float z = abs(fract(texture2D(uNoise, vec2(u * 1.2 + floor(uTime * 22.) * .37, vU.y * .5)).r * 5.) - .5) * 2.; a = pow(1. - z, 7.) * 1.6 * smoothstep(.1, .5, v) + edge + body * .16; c = mix(c1, c0, pow(1. - z, 5.)); }
  else if (style < 3.5) { float d = abs(v - .5) * 2.; a = pow(max(0., 1. - d), 9.) * 2.6 + pow(max(0., 1. - d), 2.) * .22; c = mix(c1, c0, pow(max(0., 1. - d), 5.)); }
  else if (style < 4.5) { float b2 = pow(v, 2.4); a = edge * 2.0 + b2 * (.10 + 1.15 * streak) + pow(max(0., v - .55) * 2.2, 3.) * .5; c = mix(c1, c0, clamp(edge + pow(v, 5.) * streak, 0., 1.)); cov = b2 * .42 * (.5 + .5 * streak); vis = 1.; }
  else if (style < 5.5) { float e = smoothstep(.36, .74, n * .45 + sk2 * .4 + v * .42 - age * .4); a = e * (.35 + .75 * streak) + edge * .9; c = mix(c1, c0, clamp(edge + v * streak * .7, 0., 1.)); cov = e * .35; }
  else if (style < 6.5) { float e = smoothstep(.24, .6, sk * .5 + sk2 * .4 + v * .45 - age * .35); cov = e * .92; a = edge * 2.2 + e * (.06 + .5 * smoothstep(.55, .9, sk2) * v); c = mix(c1, c0, edge); }
  else { float seg = smoothstep(.12, .2, fract(u * 9.)) ; a = (edge * 1.5 + body * (.2 + .6 * streak)) * seg; c = mix(c1, c0, edge); cov = body * .25 * seg; }
  float fd = pow(1. - smoothstep(.35, 1., k), 1.3) * f; float ends = smoothstep(0., .05, u) * smoothstep(1., .95, u); a *= vis * fd * ends; cov *= vis * fd * ends; a *= 1. - fogAmt(vW) * .85; if (a < .003) discard; gl_FragColor = vec4(c * a, cov); }`;

const WING_V = /* glsl */`uniform float style, span, uTime, open, seed; uniform sampler2D uNoise; varying vec2 vU; varying float vS; varying vec3 vW;
attribute float feather; varying float vFe;
void main(){ float u = position.x, v = position.y - .5; float s = position.z; vS = s; vU = vec2(u, v + .5); vFe = feather; float o = open; vec3 p; float fl = texture2D(uNoise, vec2(u * .25 - uTime * .35, seed + feather * .13)).r - .5;
  if (style < .5) { float ang = (feather < .5 ? .62 : -.20) + fl * .22; float L = span * (feather < .5 ? 1. : .72) * o; float w = .85 * (1. - u * .55) * (feather < .5 ? 1. : .8); if (feather > 1.5) { p = vec3(0.); w = 0.; } else p = vec3(s * (cos(ang) * u * L * .82 + v * w * -sin(ang)), sin(ang) * u * L * .8 + v * w * cos(ang) + fl * u * 1.6, -u * L * .75 - v * .2); }
  else if (style < 1.5) { float q = feather / 6.; float ang = mix(1.05, -.55, q) * (.55 + .45 * o); float L = span * o * (.62 + .38 * sin((q * .75 + .25) * 3.1416)); float w = .34 * sin(clamp(u * 1.06, 0., 1.) * 3.1416) + .03; p = vec3(s * (cos(ang) * u * L + .25), sin(ang) * u * L + v * w * 1.6, -u * L * (.42 + q * .22) + v * w); p.y += fl * u * .7; }
  else if (style < 2.5) { float q = feather < 3. ? 0. : 1.; if (mod(feather, 3.) > .5) { p = vec3(0.); } else { float ang = q < .5 ? .72 : -.42; float L = span * (q < .5 ? 1. : .7) * o; float w = L * (q < .5 ? .62 : .72) * sin(pow(u, .72) * 3.1416) ; float flap = sin(uTime * 2.4 + q) * .16; p = vec3(s * (cos(ang + flap) * u * L - sin(ang) * v * w), sin(ang + flap) * u * L + cos(ang) * v * w, -u * L * .34 - abs(v) * .3); } }
  else { float q = feather / 6.; float ang = mix(1.2, -1.0, q); float L = span * o * (.8 + .2 * sin(uTime * 9. + feather * 2.)); float j = (texture2D(uNoise, vec2(u * 1.4 + feather * .3, floor(uTime * 24.) * .13)).r - .5) * 1.5 * u; float w = .07 * (1. - u); p = vec3(s * (cos(ang) * u * L + .2), sin(ang) * u * L + j + v * w * 2.6, -u * L * .5 + j * .5); }
  vec4 w4 = modelMatrix * vec4(p, 1.); vW = w4.xyz; gl_Position = projectionMatrix * viewMatrix * w4; }`;
const WING_F = /* glsl */`uniform vec3 c0, c1; uniform float k, f, style, seed; varying vec2 vU; varying float vS; varying vec3 vW; varying float vFe;
void main(){ float u = vU.x, v = vU.y, d = abs(v - .5) * 2.; float n = texture2D(uNoise, vec2(u * .5 - uTime * .9, v * .4 + vFe * .2 + seed)).r; float a; vec3 c;
  if (style < .5) { float e = smoothstep(.95, .1, d + u * .5 * n); a = e * (.35 + n * 1.1) * smoothstep(1., .5, u) + smoothstep(.35, 0., d) * (1. - u) * .9; c = mix(c1, c0, smoothstep(.7, 0., d) * (1. - u * .7)); }
  else if (style < 1.5) { a = smoothstep(1., .55, d) * (.55 + .5 * n) * smoothstep(0., .08, u) * (1. - u * .45) + smoothstep(.16, 0., d) * .9; c = mix(c1, c0, smoothstep(.4, 0., d)); }
  else if (style < 2.5) { float vein = smoothstep(.12, .0, texture2D(uNoise, vec2(u * .6, v * .5) + seed).b); float rim = smoothstep(.82, .98, d); vec3 ir = .5 + .5 * cos(6.2831 * (u * .9 + d * .5 + uTime * .12 + vec3(0., .33, .67))); a = smoothstep(1., .96, d) * (.22 + vein * .7 + rim * .7 + pow(n, 3.) * 1.6); c = mix(c1, c0, vein) * (.45 + ir * 1.1); }
  else { a = smoothstep(1., .1, d) * (1. - u * .4) * 1.4; c = mix(c1, c0, smoothstep(.6, 0., d)); }
  a *= f * (1. - fogAmt(vW) * .85); if (a < .003) discard; gl_FragColor = vec4(c * a, 0.); }`;
function wingGeo() { const p = [], fe = [], ix = [], nu = 18, nv = 4; for (const s of [-1, 1]) for (let q = 0; q < 7; q++) { const b = p.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.push(i / nu, j / nv, s); fe.push(q); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i; ix.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('feather', new THREE.Float32BufferAttribute(fe, 1)); g.setIndex(ix); return g; }

/* A black hole drawn by bending light: every pixel integrates a photon path past the horizon and collects the disc it crosses. Neighbouring pixels leave the loop at different steps, so a texture read inside it may come back as anything: those reads are held in 0..1. */
const HOLE_V = /* glsl */`uniform float rs, rout; varying vec3 vP, vC; varying vec2 vQ;
void main(){ vC = modelMatrix[3].xyz; vQ = position.xy; vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); float S = rs * rout * 1.45; vP = vC + (r * position.x + u * position.y) * S; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); vec4 n = projectionMatrix * viewMatrix * vec4(vC + normalize(cameraPosition - vC) * S * .9, 1.); gl_Position.z = n.z / n.w * gl_Position.w; }`;
const HOLE_F = /* glsl */`uniform vec3 c0, c1, axis; uniform float k, f, rs, rout, seed; varying vec3 vP, vC; varying vec2 vQ;
void main(){ vec3 ro = (cameraPosition - vC) / rs, v = normalize(vP - cameraPosition); float b = dot(ro, v), R = rout * 1.42, D = b * b - dot(ro, ro) + R * R; if (D < 0.) discard; vec3 p = ro + v * (-b - sqrt(max(D, 0.))); vec3 hv = cross(p, v); float h2 = dot(hv, hv), tr = 1., hor = 0., mr = 99.; vec3 col = vec3(0.), N = normalize(axis), X = normalize(cross(N, vec3(.02, .01, 1.))), Z = cross(X, N); float d0 = dot(p, N);
  for (int i = 0; i < 46; i++) { float r2 = dot(p, p), r = sqrt(r2); mr = min(mr, r); if (r < 1.03) { hor = 1.; break; } float dt = clamp((r - .86) * .21, .045, 1.1); v -= 1.5 * h2 * p / (r2 * r2 * r) * dt; vec3 q = p + v * dt; float d1 = dot(q, N);
    if (d0 * d1 < 0. && tr > .03) { vec3 m = mix(p, q, d0 / (d0 - d1)); float rr = length(m); if (rr > 1.9 && rr < rout) { float t = clamp((rr - 1.9) / (rout - 1.9), 0., 1.), an = atan(dot(m, Z), dot(m, X)) * .1591549; float sp = log(rr) * .42; float n1 = clamp(texture2D(uNoise, vec2(an * 2. - sp + uTime * .42, rr * .085 + seed)).r, 0., 1.), n2 = clamp(texture2D(uNoise, vec2(an * 3. - sp * 1.5 + uTime * .75, rr * .34 - seed)).g, 0., 1.), n3 = clamp(texture2D(uNoise, vec2(an - sp + uTime * .2, rr * .9)).r, 0., 1.); float de = smoothstep(0., .07, t) * pow(1. - t, 1.25) * (.04 + 3.4 * pow(smoothstep(.22, .78, n1), 1.6) * (.18 + 1.2 * n2 * n2) * (.35 + n3)); vec3 vd = cross(N, m) / rr; float be = pow(max(.12, 1. - .52 * dot(vd, normalize(v))), 2.6); vec3 hc = mix(c1 * mix(1., .35, t), c0, pow(1. - t, 3.2) * (.45 + .7 * n1)); col += tr * hc * de * be * .70; tr *= 1. - clamp(de * 1.25, 0., .93); } }
    if (r > R * 1.03 && dot(p, v) > 0.) break; p = q; d0 = d1; }
  float edge = smoothstep(1., .72, length(vQ)); float sh = hor > .5 ? 1. : smoothstep(3.6, 1.5, mr) * .72, mq = (mr - 1.52) * 5.5; col += c0 * exp(-mq * mq) * (1. - hor) * .32 * tr; float cov = 1. - tr * (1. - sh); gl_FragColor = vec4(col * edge * f, cov * mix(edge, 1., hor) * f); }`;

/* ---------- batched primitives: one draw call each ---------- */
class Bolts { // projectile bodies
  constructor(scene, cap) {
    this.cap = cap; this.n = 0; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.b = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 12), 12).setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 3; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.b, 4, i * 4)); g.instanceCount = 0; this.g = g;
    this.mesh = new THREE.Mesh(g, fxMat({
      vert: `attribute vec4 i0, i1, i2; varying vec2 vU; varying vec4 vC; varying vec3 vW; varying float vA; uniform float uTime; void main(){ vU = position.xy; vC = i2; vW = i0.xyz; vec4 mv = viewMatrix * vec4(i0.xyz, 1.); vec3 d = mat3(viewMatrix) * i1.xyz; float sh = floor(i2.w); vec2 c = position.xy; float L = i0.w, W = i1.w; vec2 dd = length(d.xy) > 1e-3 ? normalize(d.xy) : vec2(1., 0.); float fs = mix(.25, 1., length(d.xy)); vA = L / W;
        if (sh == 1. || sh == 6. || sh == 7. || sh == 8.) { float a = (sh == 7. ? uTime * 26. : sh == 8. ? uTime * 3. : 0.); mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a)); mv.xy += m * c * W; } else mv.xyz += vec3(dd * c.x * L * fs, d.z * c.x * L * (1. - fs)) + vec3(vec2(-dd.y, dd.x) * c.y * W, 0.);
        gl_Position = projectionMatrix * mv; }`,
      frag: `varying vec2 vU; varying vec4 vC; varying vec3 vW; varying float vA; void main(){ float sh = floor(vC.w), r = length(vU), a = 0., h = 0., cov = 0.; vec2 p = vU;
        if (sh < .5) { vec2 q = vec2(max(0., abs(p.x) - max(0., 1. - 1. / vA)) * vA, p.y); float d = length(q); h = smoothstep(.42, .12, d) * smoothstep(-1., .3, p.x); a = exp(-d * d * 4.5) * .55 * smoothstep(-1.05, .6, p.x); }
        else if (sh < 1.5) { float n = texture2D(uNoise, p * .35 + uTime * .8).r; h = smoothstep(.52, .2, r + n * .18); a = exp(-r * r * 4.) * (.5 + n * .7); }
        else if (sh < 2.5) { h = exp(-p.y * p.y * 70.) * smoothstep(1., .75, abs(p.x)); a = exp(-p.y * p.y * 9.) * .45 * smoothstep(-1., .8, p.x); a += .5 * smoothstep(.75, .95, sin(p.x * 16. - uTime * 60.)) * exp(-p.y * p.y * 7.) * smoothstep(1., .6, abs(p.x)); }
        else if (sh < 3.5) { float d = length(vec2(max(0., p.x - .55) * 2.2, p.y)); h = smoothstep(.40, .22, d) * step(-.1, p.x); a = exp(-p.y * p.y * 10.) * smoothstep(-1., .9, p.x) * .6; }
        else if (sh < 4.5) { float d = length(p - vec2(-.62, 0.)) - 1.28; float d2 = length(p - vec2(-1.02, 0.)) - 1.45; float m = smoothstep(.06, -.04, d) * smoothstep(-.10, .05, d2); h = m * smoothstep(-.2, .02, d); a = m * .7 + exp(-abs(d) * 9.) * .3 * smoothstep(1., .4, abs(p.y)) * step(-.2, p.x); }
        else if (sh < 5.5) { float w = max(1e-3, .36 * (1. - pow(abs(p.x), 1.5))); h = smoothstep(w, w * .4, abs(p.y)); a = exp(-p.y * p.y * 7.) * smoothstep(1., .2, abs(p.x)) * .5; }
        else if (sh < 6.5) { float q = r - .62; h = exp(-q * q * 144.); a = exp(-q * q * 16.) * .5; }
        else if (sh < 7.5) { float an = atan(p.y, p.x); float R = .55 + .38 * pow(abs(sin(an * 1.5)), 3.); h = smoothstep(R, R - .12, r) * smoothstep(.14, .22, r); a = exp(-r * r * 3.) * .5; }
        else if (sh < 8.5) { h = exp(-r * r * 30.) + exp(-abs(p.y) * 26.) * max(0., 1. - abs(p.x)) + exp(-abs(p.x) * 26.) * max(0., 1. - abs(p.y)); a = exp(-r * 4.) * .7; }
        else { float n = texture2D(uNoise, vec2(p.x * .3 - uTime * 1.8, p.y * .4 + vW.x * .1)).r; float d = length(vec2(p.x * .8 - .25, p.y * (1.1 + max(0., -p.x)))); h = smoothstep(.55, .1, d + n * .35); a = smoothstep(1., .2, d + n * .5) * .7; }
        vec3 c = vC.rgb * a + (vC.rgb * .45 + vec3(max(vC.r, max(vC.g, vC.b))) * .75) * h; c *= 1. - fogAmt(vW) * .8; if (a + h < .01) discard; gl_FragColor = vec4(c, cov); }`,
    })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 15; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  /** shape: 0 bolt 1 plasma 2 rail 3 shell 4 crescent 5 blade 6 halo 7 disc 8 torpedo 9 flame */
  add(p, d, len, wid, c, shape = 0) { if (this.n >= this.cap) return; const a = this.b.array, i = this.n++ * 12; a[i] = p.x; a[i + 1] = p.y; a[i + 2] = p.z; a[i + 3] = len; a[i + 4] = d.x; a[i + 5] = d.y; a[i + 6] = d.z; a[i + 7] = wid; a[i + 8] = c[0]; a[i + 9] = c[1]; a[i + 10] = c[2]; a[i + 11] = shape + .1; }
  end() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.b.clearUpdateRanges(); this.b.addUpdateRange(0, this.n * 12); this.b.needsUpdate = true; } }
}

class Arcs { // lightning
  constructor(scene, cap = 90) {
    this.cap = cap; this.head = 0; this.t = 0; const seg = 18, p = [], ix = []; for (let i = 0; i <= seg; i++) p.push(i / seg, -1, 0, i / seg, 1, 0); for (let i = 0; i < seg; i++) { const a = i * 2; ix.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); this.b = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 16), 16).setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 4; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.b, 4, i * 4)); g.instanceCount = cap; for (let i = 0; i < cap; i++) this.b.array[i * 16 + 11] = -9;
    this.u = { T: { value: 0 } };
    this.mesh = new THREE.Mesh(g, fxMat({ uniforms: this.u,
      vert: `attribute vec4 i0, i1, i2, i3; uniform float T; varying vec3 vC; varying float vV; varying vec3 vW; float h(float n){ return fract(sin(n * 91.3458) * 47453.5453); }
        void main(){ float age = T - i2.w, k = age / i3.x; vV = position.y; vC = vec3(0.); vW = i0.xyz; if (k < 0. || k >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; } float u = position.x; vec3 d = i1.xyz - i0.xyz; float L = length(d); vec3 n = d / max(L, 1e-3); vec3 s = normalize(cross(n, abs(n.y) > .9 ? vec3(1., 0., 0.) : vec3(0., 1., 0.))), t = cross(n, s); float sd = i0.w + floor(T * 20.) * 3.17; float env = sin(u * 3.14159); float amp = min(L * .13, 2.4) * i3.y;
          float fi = floor(u * 18. + .5); float a = (h(fi + sd) - .5) + (h(floor(fi / 4.) * 7. + sd) - .5) * 1.6, b = (h(fi * 1.7 + sd + 9.) - .5) + (h(floor(fi / 4.) * 5. + sd + 4.) - .5) * 1.6; vec3 p = i0.xyz + d * u + (s * a + t * b) * amp * env; p.y += env * i3.z * L; vW = p; vec4 mv = viewMatrix * vec4(p, 1.); vec2 sd2 = normalize((mat3(viewMatrix) * n).xy + 1e-4); mv.xy += vec2(-sd2.y, sd2.x) * position.y * i1.w * (1. - k * .6); gl_Position = projectionMatrix * mv; vC = i2.rgb * (1. - k) * (.6 + .6 * h(sd)); }`,
      frag: 'varying vec3 vC; varying float vV; varying vec3 vW; void main(){ float d = abs(vV); float a = exp(-d * d * 5.) * .5 + smoothstep(.24, .08, d) * 1.6; gl_FragColor = vec4(vC * a * (1. - fogAmt(vW) * .8), 0.); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 18; scene.add(this.mesh);
  }
  add(a, b, c, { w = .22, life = .22, amp = 1, sag = 0 } = {}) { const i = this.head * 16, d = this.b.array; d[i] = a.x; d[i + 1] = a.y; d[i + 2] = a.z; d[i + 3] = Math.random() * 99; d[i + 4] = b.x; d[i + 5] = b.y; d[i + 6] = b.z; d[i + 7] = w; d[i + 8] = c[0]; d[i + 9] = c[1]; d[i + 10] = c[2]; d[i + 11] = this.t; d[i + 12] = life; d[i + 13] = amp; d[i + 14] = sag; this.head = (this.head + 1) % this.cap; this.dirty = true; }
  update(dt) { this.t += dt; this.u.T.value = this.t; if (this.dirty) { this.b.needsUpdate = true; this.dirty = false; } }
  clear() { for (let i = 0; i < this.cap; i++) this.b.array[i * 16 + 11] = -9; this.b.needsUpdate = true; }
}

class Ribbons { // missile smoke, tracer tails and blade trails
  constructor(scene, cap = 72, n = 30) {
    this.cap = cap; this.n = n; this.list = []; const g = new THREE.BufferGeometry(); const v = cap * n * 2; this.p = new THREE.BufferAttribute(new Float32Array(v * 3), 3).setUsage(THREE.DynamicDrawUsage); this.c = new THREE.BufferAttribute(new Float32Array(v * 4), 4).setUsage(THREE.DynamicDrawUsage); this.uv = new THREE.BufferAttribute(new Float32Array(v * 2), 2); const ix = [];
    for (let r = 0; r < cap; r++) for (let i = 0; i < n; i++) { const b = (r * n + i) * 2; this.uv.setXY(b, i / (n - 1), 0); this.uv.setXY(b + 1, i / (n - 1), 1); if (i < n - 1) ix.push(b, b + 1, b + 3, b, b + 3, b + 2); }
    g.setAttribute('position', this.p); g.setAttribute('col', this.c); g.setAttribute('uv', this.uv); g.setIndex(ix); this.g = g;
    this.mesh = new THREE.Mesh(g, fxMat({ /* kind and opacity share one number: taken apart here at the corners, because just past the end of a trail it would read as the kind below at full strength */ vert: 'attribute vec4 col; varying vec4 vC; varying vec3 vU; varying vec3 vW; void main(){ float m = floor(col.a); vC = vec4(col.rgb, (col.a - m) / .99); vU = vec3(uv, m); vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      frag: `varying vec4 vC; varying vec3 vU; varying vec3 vW; void main(){ float m = vU.z, op = clamp(vC.a, 0., 1.); float d = abs(vU.y - .5) * 2.; float n = texture2D(uNoise, vW.xz * .09 + vW.y * .07 + uTime * .02).r; float a; float fo = 1. - fogAmt(vW) * .85;
        if (m < .5) { a = pow(max(0., 1. - d), 1.6) * op; gl_FragColor = vec4(vC.rgb * a * fo * (1. + 1.2 * smoothstep(.35, 0., d)), 0.); }
        else if (m < 1.5) { a = smoothstep(1., .2, d + n * .7 - .1) * op; gl_FragColor = vec4(applyFog(vC.rgb * (.6 + n * .8), vW) * a, a); }
        else { float e = smoothstep(.72, .98, vU.y); a = (e * 1.1 + pow01(vU.y, 2.6) * (.12 + n * .55)) * op; gl_FragColor = vec4(vC.rgb * a * fo, 0.); } if (a < .004) discard; }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 14; scene.add(this.mesh);
  }
  /** kind 0 glow, 1 smoke, 2 blade (push base and tip). Returns null when full. */
  make({ kind = 0, color = [2, 2, 2], width = .2, grow = 0, step = .3, life = .5 } = {}) { if (this.list.length >= this.cap) return null; const r = { kind, color, width, grow, step, life, pts: [], dead: false, k: 1 }; this.list.push(r); return r; }
  push(r, p, q) { const a = r.pts, L = a[a.length - 1]; if (a.length > 1 && !q) { const b = a[a.length - 2]; if (Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) < r.step) { L.x = p.x; L.y = p.y; L.z = p.z; L.t = 0; return; } } if (q && L) { const D = Math.hypot(q.x - L.X, q.y - L.Y, q.z - L.Z), m = Math.min(6, Math.ceil(D / .35)); if (m > 1 && D < 9) { const o = r.pivot; const pol = (x, z) => [Math.atan2(x - o.x, z - o.z), Math.hypot(x - o.x, z - o.z)]; const t0 = o ? pol(L.X, L.Z) : 0, t1 = o ? pol(q.x, q.z) : 0, b0 = o ? pol(L.x, L.z) : 0, b1 = o ? pol(p.x, p.z) : 0; const mixP = (u, v, k) => { let d = v[0] - u[0]; d -= Math.round(d / TAU) * TAU; const A = u[0] + d * k, R = u[1] + (v[1] - u[1]) * k; return [o.x + Math.sin(A) * R, o.z + Math.cos(A) * R]; }; const tt = L.t; for (let i = 1; i < m; i++) { const k = i / m; const P = o ? mixP(b0, b1, k) : [L.x + (p.x - L.x) * k, L.z + (p.z - L.z) * k], Q = o ? mixP(t0, t1, k) : [L.X + (q.x - L.X) * k, L.Z + (q.z - L.Z) * k]; a.push({ x: P[0], y: L.y + (p.y - L.y) * k, z: P[1], X: Q[0], Y: L.Y + (q.y - L.Y) * k, Z: Q[1], t: tt * (1 - k) }); if (a.length > this.n) a.shift(); } } } a.push(q ? { x: p.x, y: p.y, z: p.z, X: q.x, Y: q.y, Z: q.z, t: 0 } : { x: p.x, y: p.y, z: p.z, t: 0 }); if (a.length > this.n) a.shift(); }
  end(r) { if (r) r.dead = true; }
  update(dt, cam) {
    const P = this.p.array, C = this.c.array, n = this.n; let w = 0;
    for (const r of this.list) { const a = r.pts; for (const s of a) s.t += dt; while (a.length && a[0].t > r.life) a.shift(); }
    this.list = this.list.filter(r => !(r.dead && r.pts.length < 2));
    for (const r of this.list) { const a = r.pts, m = a.length; if (m < 2) continue; const cl = r.color;
      for (let i = 0; i < n; i++) { const j = Math.min(i, m - 1), s = a[j], b = (w * n + i) * 2, o = b * 3, c = b * 4; const f = clamp(1 - s.t / r.life, 0, 1), op = (r.kind === 1 ? .6 * f * Math.min(1, j / 2 + .2) : f * f * (r.kind === 2 ? 1 : (j + 1) / m)) * r.k * .985 + r.kind + .001;
        if (r.kind === 2) { P[o] = s.x; P[o + 1] = s.y; P[o + 2] = s.z; P[o + 3] = s.X; P[o + 4] = s.Y; P[o + 5] = s.Z; }
        else { const e = a[Math.min(m - 1, j + 1)], h = a[Math.max(0, j - 1)]; let dx = e.x - h.x, dy = e.y - h.y, dz = e.z - h.z; const vx = cam.x - s.x, vy = cam.y - s.y, vz = cam.z - s.z; let x = dy * vz - dz * vy, y = dz * vx - dx * vz, z = dx * vy - dy * vx; const l = Math.hypot(x, y, z) || 1, g = (r.width + r.grow * s.t) / l; x *= g; y *= g; z *= g; P[o] = s.x - x; P[o + 1] = s.y - y; P[o + 2] = s.z - z; P[o + 3] = s.x + x; P[o + 4] = s.y + y; P[o + 5] = s.z + z; }
        C[c] = C[c + 4] = cl[0]; C[c + 1] = C[c + 5] = cl[1]; C[c + 2] = C[c + 6] = cl[2]; C[c + 3] = C[c + 7] = op; }
      w++; }
    this.g.setDrawRange(0, w * (n - 1) * 6); this.mesh.visible = w > 0; if (w) { this.p.clearUpdateRanges(); this.p.addUpdateRange(0, w * n * 6); this.p.needsUpdate = true; this.c.clearUpdateRanges(); this.c.addUpdateRange(0, w * n * 8); this.c.needsUpdate = true; }
  }
  clear() { this.list = []; this.mesh.visible = false; }
}

class Cones { // volumetric lamp shafts; the light runs out towards the outline (vE: 0 there, the same all along a line from lamp to rim) and where it meets the ground, so that no edge shows
  constructor(scene, cap = 40) {
    this.cap = cap; this.n = 0; const seg = 28, p = [], ix = []; for (let j = 0; j <= 3; j++) for (let i = 0; i <= seg; i++) p.push(i / seg, j / 3, 0); for (let j = 0; j < 3; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i; ix.push(a, a + 1, a + seg + 2, a, a + seg + 2, a + seg + 1); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); this.b = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 12), 12).setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 3; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.b, 4, i * 4)); g.instanceCount = 0; this.g = g;
    this.mesh = new THREE.Mesh(g, fxMat({ side: THREE.DoubleSide, uniforms: { uHeight: HM.tex, uHM: HM.info },
      vert: 'attribute vec4 i0, i1, i2; varying vec3 vC, vW; varying float vZ, vF, vE, vR; void main(){ float a = position.x * 6.2831853, z = position.y; vec3 d = normalize(i1.xyz); vec3 s = normalize(cross(vec3(0., 1., 0.), d) + vec3(1e-4, 0., 0.)), t = cross(d, s); vec3 n = s * cos(a) + t * sin(a); float L = i0.w; vR = .05 + z * L * i1.w; vec3 p = i0.xyz + d * z * L + n * vR; vW = p; vZ = z; vF = abs(dot(n, normalize(cameraPosition - p))); vec3 c = cameraPosition - i0.xyz + d * (.05 / i1.w); float h = dot(c, d), q = i1.w * h; vE = (dot(n, c) - q) / max(length(c - d * h) + abs(q), 1e-4); vC = i2.rgb; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
      frag: HGLSL + 'varying vec3 vC, vW; varying float vZ, vF, vE, vR; void main(){ float n = texture2D(uNoise, vW.xz * .05 + vec2(uTime * .03, vW.y * .06)).r; float a = pow01(vF, 2.4) * pow01(1. - vZ, 2.1) * (.35 + n * 1.1) * smoothstep(0., .02, vZ) * smoothstep(.12, .5, abs(vE)) * smoothstep(0., max(.6 * vR, .02), vW.y - gh(vW.xz)); if (a < .002) discard; gl_FragColor = vec4(vC * a, 0.); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 12; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(p, d, len, spread, c) { if (this.n >= this.cap) return; const a = this.b.array, i = this.n++ * 12; a[i] = p.x; a[i + 1] = p.y; a[i + 2] = p.z; a[i + 3] = len; a[i + 4] = d.x; a[i + 5] = d.y; a[i + 6] = d.z; a[i + 7] = spread; a[i + 8] = c[0]; a[i + 9] = c[1]; a[i + 10] = c[2]; }
  end() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.b.clearUpdateRanges(); this.b.addUpdateRange(0, this.n * 12); this.b.needsUpdate = true; } }
}

/* ---------- facade ---------- */
export class FX {
  constructor(engine, particles, swarms) {
    this.engine = engine; this.ps = particles; this.sw = swarms; const s = engine.scene; const num = v => ({ value: v });
    const mk = (vert, frag, extra) => () => { const u = baseU(extra()); return { u, mat: fxMat({ vert, frag, uniforms: u }) }; };
    this.pBeam = new Pool(s, 26, beamGeo(), mk(BEAM_V, BEAM_F, () => ({ rad: num(1), len: num(1), grow: num(1), strands: num(0) })), 16);
    this.pRing = new Pool(s, 40, grid(72, 8), mk(RING_V, RING_F, () => ({ r0: num(0), r1: num(1), arc: num(TAU), rot: num(0), lift: num(.14), flat_: num(0), fill: num(0), spin: num(1) })), 8);
    this.pWall = new Pool(s, 16, grid(48, 8), mk(WALL_V, WALL_F, () => ({ r0: num(1), r1: num(1), hgt: num(1), bulge: num(0), ground: num(0) })), 11);
    this.pBall = new Pool(s, 24, new THREE.SphereGeometry(1, 40, 28), mk(BALL_V, BALL_F, () => ({ disp: num(0), dens: num(6), reveal: num(1), hit: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) } })), 13);
    this.pSlash = new Pool(s, 34, grid(40, 5), mk(SLASH_V, SLASH_F, () => ({ r0: num(1), r1: num(2), arc: num(2), lift: num(0), taper: num(.8), sweep: num(3) })), 17);
    this.pWing = new Pool(s, 5, wingGeo(), mk(WING_V, WING_F, () => ({ span: num(4), open: num(1) })), 14);
    const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.pHole = new Pool(s, 3, quad, mk(HOLE_V, HOLE_F, () => ({ rs: num(1), rout: num(5), axis: { value: new THREE.Vector3(.22, 1, .12) } })), 23);
    this.pools = [this.pBeam, this.pRing, this.pWall, this.pBall, this.pSlash, this.pWing, this.pHole];
    this.bolts = new Bolts(s, 700); this.arcs = new Arcs(s); this.ribbons = new Ribbons(s); this.cones = new Cones(s);
  }
  _col(it, o) { it.u.c0.value.setRGB(...col3(o.c0 || [4, 4, 4])); it.u.c1.value.setRGB(...col3(o.c1 || o.c0 || [1, 1, 2])); it.u.style.value = o.style ?? 0; it.u.seed.value = Math.random(); it.tick = o.tick || null; it.u.k.value = 0; it.u.f.value = 1; }

  /** Beam from a along dir. styles 0 clean 1 turbulent 2 pulsed rings 3 fire 4 electric. Live handle: set(a, dir, len, rad). */
  beam(a, dir, len, rad, life, o = {}) {
    const it = this.pBeam.take(life); this._col(it, o); it.u.rad.value = rad; it.u.len.value = len; it.u.grow.value = o.grow ? 0 : 1; it.u.strands.value = o.strands ?? 0; it.mesh.position.copy(a); aimZ(it.mesh, dir); it.growT = o.grow || 0;
    const user = o.tick; it.tick = (q, dt, k) => { if (q.growT) q.u.grow.value = Math.min(1, q.t / q.growT); return user ? user(q, dt, k) : undefined; };
    it.set = (p, d, L, r) => { it.mesh.position.copy(p); if (d) aimZ(it.mesh, d); if (L !== undefined) it.u.len.value = L; if (r !== undefined) it.u.rad.value = r; }; return it;
  }
  /** Ground ring. styles 0 shock 1 tactical 2 hex 3 cracks 4 seven-star 5 gravity 6 strike marker 7 wedge 8 ripples 9 gear */
  ring(p, r, life, o = {}) {
    const it = this.pRing.take(life); this._col(it, o); const u = it.u; u.r0.value = o.r0 ?? 0; u.r1.value = r; u.arc.value = o.arc ?? TAU; u.rot.value = o.rot ?? 0; u.lift.value = o.lift ?? .16; u.flat_.value = o.flat ? 1 : 0; u.fill.value = 0; u.spin.value = o.spin ?? 1; it.mesh.position.copy(p); if (o.quat) it.mesh.quaternion.copy(o.quat); if (o.dir) { aimZ(it.mesh, o.dir); it.mesh.rotateX(Math.PI / 2); }
    if (o.expand) { const a = o.from ?? .2, b = r, w = o.width ?? .45, user = o.tick; it.tick = (q, dt, k) => { const e = 1 - Math.pow(1 - k, 2.6); q.u.r1.value = a + (b - a) * e; q.u.r0.value = q.u.r1.value * (1 - w * (1 - k * .5)); return user ? user(q, dt, k) : undefined; }; it.tick(it, 0, 0); } return it;
  }
  /** Vertical band. styles 0 energy 1 dust 2 funnel 3 flame 4 hex curtain 5 runes 6 light shaft */
  wall(p, r0, r1, h, life, o = {}) { const it = this.pWall.take(life); this._col(it, o); it.u.r0.value = r0; it.u.r1.value = r1; it.u.hgt.value = h; it.u.bulge.value = o.bulge ?? 0; it.u.ground.value = o.ground ? 1 : 0; it.mesh.position.copy(p); if (o.expand) { const R = o.expand; const user = o.tick; it.tick = (q, dt, k) => { const e = 1 - Math.pow(1 - k, 2.4); q.u.r0.value = r0 + (R - r0) * e; q.u.r1.value = r1 + (R * 1.06 - r1) * e; if (o.sink) q.u.hgt.value = h * (1 - k * .7); return user ? user(q, dt, k) : undefined; }; } return it; }
  /** Sphere. styles 0 hex shield 1 lattice 2 bubble 3 fireball 4 black hole 5 shock shell 6 cage 7 repulse 8 plates 9 veil */
  ball(p, r, life, o = {}) { const it = this.pBall.take(life); this._col(it, o); it.u.disp.value = o.disp ?? 0; it.u.dens.value = o.dens ?? 6; it.u.reveal.value = 1; for (const h of it.u.hit.value) h.w = 0; it.mesh.position.copy(p); it.mesh.scale.setScalar(r); it.hits = 0; const user = o.tick;
    it.hit = dir => { const q = it.u.hit.value[it.hits++ & 3]; q.set(dir.x, dir.y, dir.z, 1); }; it.tick = (q, dt, k) => { for (const h of q.u.hit.value) if (h.w > 0) h.w = Math.max(0, h.w - dt * 1.9); if (o.expand) q.mesh.scale.setScalar(r + (o.expand - r) * (1 - Math.pow(1 - k, 2.4))); if (o.open) q.u.reveal.value = Math.min(1, q.t / o.open); return user ? user(q, dt, k) : undefined; }; return it; }
  /** Black hole with an accretion disc; r is the horizon radius, o.rout the disc edge in horizon radii, o.axis the disc normal. u.rs and u.rout can be driven live. */
  hole(p, r, life, o = {}) { const it = this.pHole.take(life); this._col(it, o); it.u.rs.value = r; it.u.rout.value = o.rout ?? 5; if (o.axis) it.u.axis.value.copy(o.axis); else it.u.axis.value.set(.30, 1, .16); it.mesh.position.copy(p); return it; }
  /** Slash arc in the plane whose forward is `yaw`; roll tilts it. styles 0 plasma 1 flame 2 volt 3 hairline 4 wave 5 air 6 ink 7 segmented */
  slash(p, yaw, o = {}) { const it = this.pSlash.take(o.life ?? .32); this._col(it, o); const u = it.u; u.r0.value = o.r0 ?? 1.2; u.r1.value = o.r1 ?? 3.4; u.arc.value = o.arc ?? 2.4; u.lift.value = o.lift ?? 0; u.taper.value = o.taper ?? .8; u.sweep.value = o.sweep ?? 3.2; it.mesh.position.copy(p); it.mesh.rotation.set(o.pitch ?? 0, yaw, o.roll ?? 0, 'YXZ'); if (o.flip) it.mesh.scale.x = -1; return it; }
  /** Energy wings; the caller keeps the transform on the mech's back. styles 0 light V 1 feathers 2 butterfly 3 lightning */
  wing(o = {}) { const it = this.pWing.take(o.life ?? Infinity); this._col(it, o); it.u.span.value = o.span ?? 5; it.u.open.value = 0; const user = o.tick; it.tick = (q, dt, k) => { q.u.open.value += (1 - q.u.open.value) * Math.min(1, dt * 7); return user ? user(q, dt, k) : undefined; }; return it; }

  update(dt, camPos) { for (const p of this.pools) p.update(dt); this.arcs.update(dt); this.ribbons.update(dt, camPos); }
  clear() { for (const p of this.pools) p.clear(); this.arcs.clear(); this.ribbons.clear(); }
}
