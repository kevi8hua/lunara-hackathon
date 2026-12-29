// GPU particles. The CPU writes a particle once; its whole flight is solved in the vertex shader.
import * as THREE from 'three';
import { fxMat, blit, passMat, once, G } from './materials.js';
import { TAU, rand, clamp } from './util.js';

/** Atlas cells (4x4). */
export const P = { dot: 0, streak: 1, smokeA: 2, smokeB: 3, ring: 4, shard: 5, ember: 6, star: 7, smokeC: 8, dust: 9, hex: 10, drop: 11, zap: 12, moth: 13, chip: 14, wisp: 15 };

function makeAtlas(renderer) {
  const rt = new THREE.WebGLRenderTarget(1024, 1024, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false });
  once(() => { const m = passMat(/* glsl */`uniform sampler2D n;
    float N(vec2 p){ return texture2D(n, p).r; }
    float seg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
    vec3 puff(vec2 p, float s, float rough){ float r = length(p); float f = N(p * .16 + s) * .62 + N(p * .42 + s * 1.7) * .38; float body = 1. - r * 1.12 + (f - .5) * rough; float a = smoothstep(0., .42, body);
      vec2 e = vec2(.03, 0.); float hx = N((p + e.xy) * .16 + s) - N((p - e.xy) * .16 + s), hy = N((p + e.yx) * .16 + s) - N((p - e.yx) * .16 + s); vec3 nn = normalize(vec3(p * .75 - vec2(hx, hy) * 3.4, .75)); float l = clamp(dot(nn, normalize(vec3(-.35, .8, .5))) * .62 + .42, 0., 1.);
      return vec3(a * smoothstep(1., .72, r), l * (.72 + f * .5), clamp(f * 1.35 - .12 + (1. - r) * .3, 0., 1.)); }
    void main(){ vec2 g = vUv * 4.; float id = floor(g.x) + floor(g.y) * 4.; vec2 p = fract(g) * 2. - 1.; float r = length(p); vec3 o = vec3(0., 1., .5); float ed = smoothstep(1., .9, max(abs(p.x), abs(p.y)));
      if (id < .5) { o.x = exp(-r * r * 7.) * .75 + exp(-r * r * 60.); }
      else if (id < 1.5) { float x = abs(p.x); o.x = (exp(-p.y * p.y * 90. / (1.02 - x * x)) + .35 * exp(-p.y * p.y * 14.)) * pow(max(0., 1. - x), .7); }
      else if (id < 2.5) o = puff(p, .13, 1.15);
      else if (id < 3.5) o = puff(p, .57, 1.35);
      else if (id < 4.5) o.x = exp(-(r - .78) * (r - .78) * 169.) + .22 * smoothstep(.8, .2, abs(r - .5)) * step(r, .8);
      else if (id < 5.5) { float a = max(dot(p, vec2(.86, .5)), max(dot(p, vec2(-.95, .3)), -p.y - p.x * .2)); o.x = smoothstep(.46, .40, a); o.y = .5 + p.y * .7 + p.x * .4; }
      else if (id < 6.5) { float a = atan(p.y, p.x); o.x = smoothstep(.62, .2, r + (N(vec2(a * .3, .3)) - .5) * .5); }
      else if (id < 7.5) { vec2 q = abs(p); o.x = exp(-r * r * 40.) * 1.2 + exp(-q.y * 38.) * pow(max(0., 1. - q.x), 2.2) + exp(-q.x * 38.) * pow(max(0., 1. - q.y), 2.2) * .8 + exp(-r * 5.) * .18; }
      else if (id < 8.5) o = puff(p, .81, 1.6);
      else if (id < 9.5) { o = puff(p * vec2(.92, 1.25), .34, 1.9); o.x *= .8; }
      else if (id < 10.5) { vec2 q = abs(p); float h = max(q.x * .866 + q.y * .5, q.y); o.x = smoothstep(.05, .0, abs(h - .74)) + .25 * step(h, .74); }
      else if (id < 11.5) { o.x = smoothstep(.75, .6, r) * (.25 + .9 * smoothstep(.3, .75, r)) + exp(-dot(p - vec2(-.25, .3), p - vec2(-.25, .3)) * 60.); }
      else if (id < 12.5) { float y = (N(vec2(p.x * .35, .2)) - .5) * 1.7 * (1. - abs(p.x)); float y2 = (N(vec2(p.x * .5 + .4, .7)) - .5) * 2. * (1. - abs(p.x)); o.x = (exp(-abs(p.y - y) * 26.) + .6 * exp(-abs(p.y - y2) * 34.)) * smoothstep(1., .7, abs(p.x)); }
      else if (id < 13.5) { vec2 q = vec2(abs(p.x), p.y); float w = length((q - vec2(.42, .22)) * vec2(1., 1.15) * mat2(.8, -.6, .6, .8)) ; float w2 = length((q - vec2(.30, -.30)) * vec2(1.25, 1.)); o.x = max(smoothstep(.42, .36, w), smoothstep(.27, .22, w2)) * (.45 + .55 * smoothstep(.1, .4, w)) + smoothstep(.06, .02, seg(p, vec2(0, .3), vec2(0, -.35))); }
      else if (id < 14.5) { o.x = step(max(abs(p.x), abs(p.y) * 1.6), .7); o.y = .55 + .45 * p.y; }
      else { float f = N(p * vec2(.10, .3) + .2) * .6 + N(p * vec2(.3, .6)) * .4; o.x = smoothstep(.35, .85, f + .32 - r * .72) * .85; o.z = f; }
      gl_FragColor = vec4(clamp(o, 0., 1.) * vec3(ed, 1., 1.), 1.); }`, { n: G.uNoise }); blit(renderer, m, rt); renderer.setRenderTarget(null); m.dispose(); });
  return rt.texture;
}

const STRIDE = 20;
const VERT = /* glsl */`
attribute vec4 a0, a1, a2, a3, a4; uniform float uT; uniform sampler2D uHeight; uniform vec4 uHM;
varying vec2 vUv; varying vec4 vC; varying vec4 vM; varying vec3 vW;
void main(){
  float age = uT - a0.w, k = age / a1.w; vUv = uv; vM = vec4(0.); vC = vec4(0.); vW = a0.xyz;
  if (k < 0. || k >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float drag = a2.z, e = exp(-drag * age); vec3 p = a0.xyz + a1.xyz * (drag > .001 ? (1. - e) / drag : age); p.y -= .5 * a2.w * age * age;
  vec3 vel = a1.xyz * e; vel.y -= a2.w * age;
  float cell = mod(a3.w, 32.), st = floor(a3.w / 32.); float lit = step(1., a4.w), op = fract(a4.w);
  float h = fract(sin(dot(a0.xyz, vec3(12.9, 78.2, 37.7)) + a0.w) * 43758.5453);
  float size = mix(a2.x, a2.y, 1. - (1. - k) * (1. - k));
  if (st > 0. || lit > .5) { float gy = uHM.w; if (uHM.z > 0.) { vec2 q = p.xz / uHM.z + .5; if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) gy = max(gy, texture2D(uHeight, q).r); } if (p.y < gy + .05) { p.y = gy + .05; if (a2.w > 0.) vel.y = 0.; } }
  float fade = lit > .5 ? smoothstep(0., .1, k) * (1. - smoothstep(.45, 1., k)) : min(1., k * 24.) * (1. - k * k * k);
  vC = vec4(mix(a3.rgb, a4.rgb, smoothstep(0., .62, k)), op / .99 * fade); vM = vec4(cell, lit, k, max(floor(a4.w) - 1., 0.) * .125 * exp(-k * 3.4));
  vec4 mv = viewMatrix * vec4(p, 1.); vec2 c = position.xy; vC.a *= smoothstep(size * .6 + 1., size * 1.6 + 4., -mv.z);
  if (st > 0.) { vec3 vv = mat3(viewMatrix) * vel; float L = length(vv); vec2 d = L > .01 ? normalize(vv.xy + 1e-5) : vec2(1., 0.); float len = size * (1. + min(L * .028 * st, 14.)); float w = size * .5; mv.xy += d * c.x * len + vec2(-d.y, d.x) * c.y * w; }
  else { float a = h * 6.283 + (h - .5) * age * (lit > .5 ? .9 : 5.); if (cell == 7.) a = 0.; if (cell == 13.) c.x *= .35 + .65 * abs(sin(uT * 14. + h * 40.)); float s = sin(a), co = cos(a); vec2 o = mat2(co, s, -s, co) * c * size; mv.xy += o; p += vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * o.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * o.y; }
  vW = p; gl_Position = projectionMatrix * mv; vUv = (vec2(mod(cell, 4.), floor(cell / 4.)) + uv * .98 + .01) * .25;
}`;
const FRAG = /* glsl */`
uniform sampler2D uAtlas, uHeight; uniform vec4 uHM; uniform vec3 uAmb; varying vec2 vUv; varying vec4 vC; varying vec4 vM; varying vec3 vW;
void main(){
  vec4 t = texture2D(uAtlas, vUv); float fa = 1. - fogAmt(vW);
  if (vM.y > .5) { float a = t.r * smoothstep(vM.z * .85, vM.z * .85 + .28, t.b) * vC.a; vec2 hq = vW.xz / max(uHM.z, 1.) + .5; float gy = uHM.w; if (uHM.z > 0. && hq.x > 0. && hq.x < 1. && hq.y > 0. && hq.y < 1.) gy = max(gy, texture2D(uHeight, hq).r); a *= smoothstep(-.02, .95, vW.y - gy); if (a < .004) discard; float T = vM.w * (1.5 - t.g * 1.15); vec3 fire = vec3(1., .27, .035) * smoothstep(.10, .85, T) * 2.5 + vec3(.9, .72, .26) * smoothstep(.70, 1.7, T) * 2.4; vec3 am = mix(vec3(dot(uAmb, vec3(.36, .42, .22))), uAmb, .6); vec3 c = min(vC.rgb, vec3(1.)) * am * (.35 + t.g * 1.25) + fire; gl_FragColor = vec4(applyFog(c, vW) * a, a); }
  else { float a = t.r * vC.a * fa; if (a < .003) discard; gl_FragColor = vec4(vC.rgb * a * (.6 + .4 * t.g), 0.); }
}`;

export class Particles {
  constructor(engine) {
    this.engine = engine; this.cap = engine.tier.particles; this.t = 0; this.head = 0; this.from = -1; this.count = 0;
    this.atlas = makeAtlas(engine.renderer);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(this.cap * STRIDE), STRIDE); this.buf.setUsage(THREE.DynamicDrawUsage);
    this.data = this.buf.array; for (let i = 0; i < this.cap; i++) { this.data[i * STRIDE + 3] = -99; this.data[i * STRIDE + 7] = .01; }
    for (let i = 0; i < 5; i++) g.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)); g.instanceCount = this.cap;
    this.u = { uT: { value: 0 }, uAtlas: { value: this.atlas }, uAmb: { value: new THREE.Color(.5, .5, .55) }, uHeight: { value: null }, uHM: { value: new THREE.Vector4(0, 0, 0, -50) } };
    this.mesh = new THREE.Mesh(g, fxMat({ vert: VERT, frag: FRAG, uniforms: this.u })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; engine.scene.add(this.mesh);
    this._a = new THREE.Color(); this._b = new THREE.Color();
  }
  /** Raw write. c0/c1 are [r,g,b] HDR; lit particles are shaded smoke, others add light. */
  put(x, y, z, vx, vy, vz, life, s0, s1, drag, grav, c0, c1, cell, stretch = 0, op = 1, lit = 0) {
    const i = this.head * STRIDE, d = this.data; if (this.from < 0) this.from = this.head;
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = this.t; d[i + 4] = vx; d[i + 5] = vy; d[i + 6] = vz; d[i + 7] = life; d[i + 8] = s0; d[i + 9] = s1; d[i + 10] = drag; d[i + 11] = grav;
    d[i + 12] = c0[0]; d[i + 13] = c0[1]; d[i + 14] = c0[2]; d[i + 15] = cell + stretch * 32; d[i + 16] = c1[0]; d[i + 17] = c1[1]; d[i + 18] = c1[2]; d[i + 19] = clamp(op, 0, 1) * .99 + lit;
    this.head = (this.head + 1) % this.cap; this.count++;
  }
  /** Delay the birth of the particle just written. */
  delay(sec) { const i = ((this.head - 1 + this.cap) % this.cap) * STRIDE; this.data[i + 3] += sec; }

  sparks(p, n, { dir, spread = 1, speed = 14, life = .5, size = .16, c0 = [6, 3.6, 1.4], c1 = [2.4, .5, .08], grav = 16, drag = 1.6, stretch = 2 } = {}) {
    for (let i = 0; i < n; i++) { const a = rand(TAU), u = rand(-1, 1), s = Math.sqrt(1 - u * u); let x = s * Math.cos(a), y = u, z = s * Math.sin(a); if (dir) { x = dir.x + x * spread; y = dir.y + y * spread; z = dir.z + z * spread; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; } else y = Math.abs(y); const v = speed * rand(.25, 1.1);
      this.put(p.x, p.y, p.z, x * v, y * v, z * v, life * rand(.5, 1.2), size * rand(.6, 1.2), size * .3, drag, grav, c0, c1, P.streak, stretch); }
  }
  smoke(p, n, { r = .6, up = 1.6, out = 1.4, life = 1.8, s0 = .7, s1 = 2.6, c0 = [.25, .225, .20], c1 = [.10, .095, .09], op = .55, drag = 1.2, heat = 0, vx = 0, vz = 0 } = {}) {
    for (let i = 0; i < n; i++) { const a = rand(TAU), q = Math.sqrt(Math.random()) * r; const hot = heat ? 1 + Math.round(Math.min(3.5, heat * rand(.55, 1.15)) * 8) : 1, h = c0;
      this.put(p.x + Math.cos(a) * q, p.y + rand(r * .5), p.z + Math.sin(a) * q, Math.cos(a) * out * rand(.3, 1) + vx, up * rand(.5, 1.2), Math.sin(a) * out * rand(.3, 1) + vz, life * rand(.7, 1.3), s0 * rand(.7, 1.2), s1 * rand(.7, 1.3), drag, 0, h, c1, [P.smokeA, P.smokeB, P.smokeC][i % 3], 0, op, hot); }
  }
  /** Ground dust kicked outward, tinted by the sector. */
  dust(p, n, { r = .5, out = 4, up = 1, life = 1.4, s0 = .6, s1 = 2.4, op = .4, col } = {}) {
    const c = col || this.dustCol || [.42, .36, .3];
    for (let i = 0; i < n; i++) { const a = rand(TAU); this.put(p.x + Math.cos(a) * r, p.y + .15, p.z + Math.sin(a) * r, Math.cos(a) * out * rand(.4, 1), up * rand(.2, 1), Math.sin(a) * out * rand(.4, 1), life * rand(.7, 1.3), s0, s1 * rand(.7, 1.2), 2.4, 0, c, c, P.dust, 0, op, 1); }
  }
  /** Soft motes: embers, energy motes, petals and so on. */
  motes(p, n, { r = 1, h = r, up = 1, out = .6, life = 1.2, size = .12, size1 = 0, c0 = [3, 2, 1], c1 = c0, cell = P.dot, grav = 0, drag = .8, op = 1 } = {}) {
    for (let i = 0; i < n; i++) { const a = rand(TAU), q = Math.sqrt(Math.random()) * r; this.put(p.x + Math.cos(a) * q, p.y + rand(h), p.z + Math.sin(a) * q, Math.cos(a) * out * rand(-.3, 1), up * rand(.3, 1.2), Math.sin(a) * out * rand(-.3, 1), life * rand(.5, 1.3), size * rand(.6, 1.3), size1, drag, grav, c0, c1, cell, 0, op); }
  }
  flare(p, size, c, life = .16, cell = P.star) { this.put(p.x, p.y, p.z, 0, 0, 0, life, size, size * .5, 0, 0, c, c, cell); }
  /** Thruster plume along dir (unit vector). */
  jet(p, dir, k = 1, c0 = [2.2, 3.6, 6], c1 = [.3, .5, 1.6], n = 2) {
    for (let i = 0; i < n; i++) { const v = 16 * k * rand(.7, 1.1); this.put(p.x, p.y, p.z, dir.x * v + rand(-1, 1) * k, dir.y * v + rand(-1, 1) * k, dir.z * v + rand(-1, 1) * k, .16 * rand(.7, 1.3), .34 * k, .08 * k, 5, 0, c0, c1, P.dot, 1, .9); }
  }

  update(dt) {
    this.t += dt; this.u.uT.value = this.t; if (this.from < 0) return; const b = this.buf; // ranges pile up until the renderer uploads them: several steps may share one frame
    if (this.count >= this.cap || b.updateRanges.length > 30) { b.clearUpdateRanges(); b.addUpdateRange(0, this.cap * STRIDE); } else if (this.head > this.from) b.addUpdateRange(this.from * STRIDE, (this.head - this.from) * STRIDE); else { b.addUpdateRange(this.from * STRIDE, (this.cap - this.from) * STRIDE); if (this.head) b.addUpdateRange(0, this.head * STRIDE); }
    b.needsUpdate = true; this.from = -1; this.count = 0;
  }
  clear() { for (let i = 0; i < this.cap; i++) this.data[i * STRIDE + 3] = -99; this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.cap * STRIDE); this.buf.needsUpdate = true; this.from = -1; this.count = 0; }
  /** A flat raised floor (hangar deck, bunker) that smoke rests on; null goes back to bare terrain. */
  setFloor(y) { this.u.uHM.value.w = y ?? -50; }
  setHeight(tex, size) { this.u.uHeight.value = tex; this.u.uHM.value.z = tex ? size : 0; }
}

/* ------------------------------------------------------------------ */
/* Procedural swarms: tens of thousands of particles with no CPU data. */

export const SWARM = { stream: 0, field: 1, converge: 2, nova: 3, vortex: 4, helix: 5, fountain: 6, flock: 7, shell: 8, column: 9, trailcone: 10 };
const SV = /* glsl */`
uniform float t, dur, k, seed, speed, len, rad, aux, sz, streak; uniform int mode; uniform vec3 org, dir, c0, c1, c2; uniform float uTime; uniform sampler2D uNoise;
varying vec2 vUv; varying vec3 vC; varying vec3 vW;
vec4 H(float n){ vec4 p = fract(vec4(n) * vec4(.1031, .1030, .0973, .1099) + seed); p += dot(p, p.wzxy + 33.33); return fract((p.xxyz + p.yzzw) * p.zywx); }
vec3 rt, up2; float bright;
vec3 pos(float i, float T, vec4 h, vec4 g){
  float a = h.x * 6.2831853, r = sqrt(h.y); bright = 1.;
  if (mode == 0) { float d = h.z * dur * .62; float s = T - d; if (s < 0.) { bright = 0.; return org; } float z = s * speed * (.82 + .36 * g.x); float w = rad * (.16 + .84 * z / len); a += z * .05 * (g.y - .5); bright = smoothstep(len, len * .72, z) * mix(.10, 1., smoothstep(0., .45, z / len)); return org + dir * z + (rt * cos(a) + up2 * sin(a) * .62) * r * w + up2 * sin(z * .7 + g.z * 6.) * .05; }
  if (mode == 1) { float g0 = smoothstep(0., 1., clamp(T * 1.7 - h.w * .5, 0., 1.)); float ang = (h.x - .5) * aux; vec3 d = dir * cos(ang) + rt * sin(ang); float R = rad + (h.y - .5) * len; vec3 p = org + d * mix(1., R, g0) + vec3(0., h.z * h.z * 4.4 + .1, 0.); vec3 n = texture2D(uNoise, p.xz * .03 + T * .012).rgb - .45; p += vec3(n.x, sin(T * 1.4 + g.x * 40.) * .16, n.y) * 1.5 + vec3(sin(T * .9 + g.y * 40.), cos(T * .7 + g.z * 40.), sin(T * .8 + g.x * 30.)) * .28; bright = (.35 + .65 * pow(max(0., .5 + .5 * sin(T * 5. + g.w * 90.)), 3.)) * smoothstep(dur, dur - 1.2, T); return p; }
  if (mode == 2) { float ph = fract(h.w + T * speed * (.7 + .6 * g.x)); float R = rad * pow(1. - ph, 1.6); float u = h.z * 2. - 1.; float s = sqrt(1. - u * u); a += ph * aux + T * 1.5; vec3 q = vec3(cos(a) * s, u, sin(a) * s) * R; bright = smoothstep(0., .25, ph) * (.5 + ph * 1.1) * (1. - smoothstep(.52, .97, ph)); return org + q; }
  if (mode == 3) { float u = h.z * 2. - 1.; float s = sqrt(1. - u * u); float R = rad * (1. - pow(1. - clamp(T / dur, 0., 1.), 2.6)) * (.55 + .5 * pow(g.x, .35)); vec3 q = vec3(cos(a) * s, u * aux, sin(a) * s) * R; bright = pow(max(0., 1. - T / dur), 1.1); return org + q + vec3(0., aux < .4 ? abs(q.y) : 0., 0.); }
  if (mode == 4) { float ph = fract(h.w - T * .16 * speed); float R = rad * (.22 + .95 * pow(ph, 1.25)); a += T * 5.5 * speed / pow(R / rad + .12, 1.35) * .5 + log(R + .1) * 2.2; vec3 q = vec3(cos(a) * R, (g.x - .5) * .16 * R, sin(a) * R); float c = cos(aux), s = sin(aux); q.yz = mat2(c, s, -s, c) * q.yz; bright = smoothstep(1., .72, ph) * smoothstep(.02, .30, ph) * (.35 + .8 * (1. - ph)); return org + q; }
  if (mode == 5) { float y = fract(h.w + T * speed * .22); float arm = floor(g.x * 3.) / 3. * 6.2831853; float R = rad * (aux > 0. ? mix(.35, 1.1, pow(y, .7)) : (1.15 - y * .75)) * (.8 + .32 * h.y); a = arm + y * 9. - T * speed * 5. + (g.y - .5) * .7; bright = smoothstep(0., .08, y) * smoothstep(1., .7, y); return org + rt * cos(a) * R + dir * sin(a) * R + vec3(0., 1., 0.) * y * len; }
  if (mode == 6) { float s = T - h.w * .12; if (s < 0.) { bright = 0.; return org; } vec3 v = vec3(cos(a) * r, .5 + g.x * 1.1, sin(a) * r) * speed * (.35 + .65 * g.y) + dir * speed * aux; vec3 p = org + v * (1. - exp(-1.1 * s)) / 1.1 - vec3(0., 11. * s * s * .5, 0.); if (p.y < org.y - .3) p.y = org.y - .3 + .04 * g.z; bright = pow(max(0., 1. - T / dur), .8); return p; }
  if (mode == 7) { float s = T * speed * (.75 + .5 * g.x) - h.w * len * .35; if (s < 0.) { bright = 0.; return org; } float z = min(s, len); vec3 n = texture2D(uNoise, vec2(z * .02 + h.x, h.y + T * .05)).rgb - .45; vec3 p = org + dir * z + rt * ((h.x - .5) * 2. * rad * (.15 + z / len) + n.x * 5.) + vec3(0., (h.y - .3) * 4.6 * (.3 + z / len) + sin(T * 7. + g.y * 50.) * .3 + n.y * 2., 0.); bright = smoothstep(len, len * .7, z) * smoothstep(dur, dur * .75, T); return p; }
  if (mode == 8) { float u = h.z * 2. - 1.; float s = sqrt(1. - u * u); a += T * .4; vec3 q = vec3(cos(a) * s, u, sin(a) * s); float br = pow(max(0., .5 + .5 * sin(T * 4. + h.w * 60.)), 6.); bright = br * smoothstep(0., .15, T) * smoothstep(dur, dur * .8, T); return org + q * rad * (1. + .05 * sin(T * 3. + g.x * 9.)); }
  if (mode == 9) { float y = fract(h.w + T * speed * (.5 + g.x)); float R = rad * r * (1. + .4 * y * aux); bright = smoothstep(0., .1, y) * smoothstep(1., .5, y); return org + vec3(cos(a) * R, y * len, sin(a) * R); }
  float ph = fract(h.w + T * speed); bright = (1. - ph) * smoothstep(0., .06, ph); return org - dir * ph * len + (rt * cos(a) + up2 * sin(a)) * r * rad * (1. + ph * aux);
}
void main(){
  float i = float(gl_InstanceID); vec4 h = H(i + 1.), g = H(i + 7919.); vUv = position.xy;
  rt = normalize(cross(vec3(0., 1., 0.), dir) + vec3(1e-5, 0., 0.)); up2 = cross(dir, rt);
  vec3 p = pos(i, t, h, g); float b = bright * k; vec3 q = streak > 0. ? pos(i, max(0., t - .02), h, g) : p; bright = b;
  vC = mix(c0, mix(c1, c2, g.w), h.w) * b; vW = p; float s = sz * (.5 + g.y * .9);
  if (b < .01) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec4 mv = viewMatrix * vec4(p, 1.); vec2 c = position.xy;
  if (streak > 0.) { vec2 v = (mat3(viewMatrix) * (p - q)).xy; float L = length(v); vec2 d = L > 1e-4 ? v / L : vec2(1., 0.); mv.xy += d * c.x * (s + min(L * streak, 3.)) + vec2(-d.y, d.x) * c.y * s; }
  else mv.xy += c * s;
  gl_Position = projectionMatrix * mv;
}`;
const SF = 'varying vec2 vUv; varying vec3 vC; varying vec3 vW; void main(){ float r = dot(vUv, vUv); if (r > 1.) discard; float a = (1. - r); a = a * a; gl_FragColor = vec4(vC * (a + pow(a, 6.) * 1.5) * (1. - fogAmt(vW)), 0.); }';

export class Swarms {
  constructor(engine, n = 8) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.engine = engine; this.pool = Array.from({ length: n }, () => {
      const u = { t: { value: 0 }, dur: { value: 1 }, k: { value: 1 }, seed: { value: 0 }, speed: { value: 1 }, len: { value: 1 }, rad: { value: 1 }, aux: { value: 0 }, sz: { value: .05 }, streak: { value: 0 }, mode: { value: 0 }, org: { value: new THREE.Vector3() }, dir: { value: new THREE.Vector3(0, 0, 1) }, c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() } };
      const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', g.attributes.position); geo.setIndex(g.index); geo.instanceCount = 0;
      const m = new THREE.Mesh(geo, fxMat({ vert: SV, frag: SF, uniforms: u })); m.frustumCulled = false; m.visible = false; m.renderOrder = 21; engine.scene.add(m); return { m, u, geo, live: false, fade: 0 };
    });
  }
  /** mode from SWARM; count is scaled by the quality tier. Returns a handle: move it, stop() it early. */
  spawn(mode, o) {
    const s = this.pool.find(q => !q.live) || this.pool.reduce((a, b) => (a.u.t.value / a.u.dur.value > b.u.t.value / b.u.dur.value ? a : b)); const u = s.u;
    s.live = true; s.ending = 0; s.follow = o.follow || null; s.tick = o.tick || null; s.fade = o.fade ?? .25; s.gen = (s.gen || 0) + 1; u.mode.value = mode; u.t.value = 0; u.dur.value = o.dur ?? 1; u.k.value = 1; u.seed.value = Math.random(); u.speed.value = o.speed ?? 1; u.len.value = o.len ?? 1; u.rad.value = o.rad ?? 1; u.aux.value = o.aux ?? 0; u.sz.value = o.size ?? .06; u.streak.value = o.streak ?? 0;
    u.org.value.copy(o.pos); if (o.dir) u.dir.value.copy(o.dir).normalize(); else u.dir.value.set(0, 0, 1); const c = o.colors; u.c0.value.setRGB(...c[0]); u.c1.value.setRGB(...(c[1] || c[0])); u.c2.value.setRGB(...(c[2] || c[1] || c[0]));
    s.geo.instanceCount = Math.max(40, Math.round((o.count ?? 4000) * this.engine.tier.burst)); s.m.visible = true; const gen = s.gen;
    return { pos: u.org.value, dir: u.dir.value, u, stop: (f = .3) => { if (s.gen === gen && s.live && !s.ending) { s.ending = f; s.ek = f; } }, get live() { return s.live && s.gen === gen; } };
  }
  update(dt) {
    for (const s of this.pool) { if (!s.live) continue; const u = s.u; u.t.value += dt; if (s.follow) u.org.value.copy(s.follow); if (s.tick && s.tick(u, dt) === false && !s.ending) { s.ending = .3; s.ek = .3; }
      let k = Math.min(1, (u.dur.value - u.t.value) / Math.max(.01, s.fade)); if (s.ending) { s.ek -= dt; k = Math.min(k, s.ek / s.ending); } u.k.value = Math.max(0, k); if (k <= 0) { s.live = false; s.m.visible = false; } }
  }
  clear() { for (const s of this.pool) { s.live = false; s.m.visible = false; } }
}
