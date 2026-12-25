// Three projected shields: an ion membrane, a bell's standing wave and a hexed bulwark. Each remembers where it was struck.
import * as THREE from 'three';
import { fxMat } from '../shared/core/materials.js';
import { HM } from '../shared/core/fx.js';
import { damp, clamp } from '../shared/core/util.js';

const FR = /* glsl */`
uniform vec3 c0, c1, ctr, fwd; uniform float R, up, hurt, kind, uK; uniform vec4 hits[10]; uniform sampler2D uHgt; uniform vec4 uHM; varying vec3 vD, vW;
vec2 hexg(vec2 p){ vec2 s = vec2(1., 1.7320508); vec4 hc = floor(vec4(p, p - vec2(.5, 1.)) / s.xyxy) + .5; vec4 h = vec4(p - hc.xy * s, p - (hc.zw + .5) * s); bool b = dot(h.xy, h.xy) < dot(h.zw, h.zw); vec2 q = abs(b ? h.xy : h.zw), id = b ? hc.xy : hc.zw + .5; return vec2(.5 - max(dot(q, s * .5), q.x), fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5)); }
void main(){
  vec3 N = normalize(vD), V = normalize(cameraPosition - vW); float fr = 1. - abs(dot(N, V)); float rim = pow(fr, 7.) * 1.5 + pow(fr, 2.4) * .16;
  vec2 q = abs(N.y) > .78 ? N.xz * 1.7 : vec2(atan(N.z, N.x) * 1.1, N.y * 1.9); vec4 n = texture2D(uNoise, q * .55 + vec2(uTime * .006, -uTime * .010)), m = texture2D(uNoise, q * 1.9 - vec2(uTime * .012, 0.));
  float g = texture2D(uHgt, vW.xz / uHM.z + .5).r, dy = vW.y - g; if (dy < -.5) discard; float foot = exp(-abs(dy) * .42) * (.35 + .65 * m.r);
  vec3 col = vec3(0.); float al = 0.;
  if (kind < .5) { float crack = smoothstep(.10, .0, n.b), fl = smoothstep(.46, .74, m.r * .55 + n.g * .5); col = c0 * rim * (.30 + 1.25 * fl) + c1 * crack * (rim * 1.1 + .016) + c1 * (.018 + .030 * n.r) * (.4 + fr); col += c0 * foot * .55; al = .02 + rim * .22 + foot * .10; }
  else if (kind < 1.5) { float y = vW.y - ctr.y; float wv = sin(y * .55 + uTime * 3.4 + n.r * 5.) ; float band = pow(.5 + .5 * wv, 10.); col = c0 * rim * (.5 + band * 1.3) + c1 * band * (.03 + fr * .22) + c1 * .014; col += c0 * foot * .5; al = .015 + rim * .16 + band * .02; }
  else { float f = dot(normalize(N * vec3(1., .55, 1.)), fwd); float edge = smoothstep(.30, .42, f) * smoothstep(.86, .74, N.y); if (edge <= .0) discard; vec2 hx = hexg(vec2(atan(dot(N, cross(vec3(0., 1., 0.), fwd)), dot(N, fwd)), N.y) * vec2(9.5, 10.5)); float line = smoothstep(.07, .02, hx.x), pl = .4 + .6 * hx.y, fl = pow(.5 + .5 * sin(uTime * 1.7 + hx.y * 50.), 12.); float lip = 1. - smoothstep(.0, .30, abs(edge - .5)); col = c0 * line * (.045 + rim * .7 + lip * 1.2) + c1 * pl * (.010 + fl * .05 + rim * .24) + c0 * lip * .40; col += c0 * foot * .5 * edge; al = (.012 + .018 * pl + rim * .10) * edge; }
  vec3 acc = vec3(0.); float aa = 0.; for (int i = 0; i < 10; i++) { vec4 h = hits[i]; if (h.w > 3.) continue; float a = acos(clamp(dot(N, h.xyz), -1., 1.)) * R, t = h.w; float rr = t * 46., w = 1.6 + t * 6.; float ring = exp(-pow((a - rr) / w, 2.)) + .55 * exp(-pow((a - rr * .62) / (w * .8), 2.)) + .3 * exp(-pow((a - rr * .34) / (w * .7), 2.)); float core = exp(-a * a * .11) * exp(-t * 6.); float k = exp(-t * 1.7); float web = smoothstep(.16, .0, n.b + (m.r - .5) * .12); acc += c0 * ring * k * (.12 + .50 * web) + mix(c0, vec3(1.6), .4) * core * 1.1; aa += ring * k * .05 + core * .14; }
  float lum = dot(acc, vec3(.33)); col += acc / (1. + lum * 2.6); al += aa / (1. + aa * 3.);
  col *= mix(vec3(1.), vec3(1.5, .62, .55), hurt * (.55 + .45 * sin(uTime * 13. + n.r * 9.)));
  float ds = n.r * .55 + m.r * .45; float k = smoothstep(ds - .06, ds + .02, up * 1.12 - .04); float burn = k * (1. - smoothstep(ds + .02, ds + .12, up * 1.12 - .04)); col = col * k + c0 * burn * 1.8; al *= k;
  gl_FragColor = vec4(col * uK, clamp(al, 0., .6));
}`;

export class Shield {
  constructor(engine, cfg) {
    this.E = engine; this.r = cfg.r; this.kind = { sphere: 0, wave: 1, wall: 2 }[cfg.kind]; this.u = { c0: { value: new THREE.Color(...cfg.c0) }, c1: { value: new THREE.Color(...cfg.c1) }, ctr: { value: new THREE.Vector3() }, fwd: { value: new THREE.Vector3(0, 0, 1) }, R: { value: cfg.r }, up: { value: 0 }, hurt: { value: 0 }, kind: { value: this.kind }, uK: { value: 1 }, hits: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 1, 0, 9)) }, uHgt: HM.tex, uHM: HM.info };
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 72, 48), fxMat({ vert: 'varying vec3 vD, vW; void main(){ vD = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', frag: FR, uniforms: this.u })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.scale.setScalar(cfg.r); engine.scene.add(this.mesh); this.i = 0; this.up = 0; this.want = 1;
  }
  get on() { return this.want > 0 && this.up > .6; }
  /** Segment a->b crossing the shell from outside. Returns the parameter or null. */
  cross(a, b) { const c = this.mesh.position, r = this.r; const ax = a.x - c.x, ay = a.y - c.y, az = a.z - c.z, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const A = dx * dx + dy * dy + dz * dz, B = ax * dx + ay * dy + az * dz, C = ax * ax + ay * ay + az * az - r * r; if (C <= 0) return null; const D = B * B - A * C; if (D < 0 || A < 1e-9) return null; const t = (-B - Math.sqrt(D)) / A; if (t < 0 || t > 1) return null; if (this.kind === 2) { const nx = (ax + dx * t) / r, ny = (ay + dy * t) / r, nz = (az + dz * t) / r, f = this.u.fwd.value, l = Math.hypot(nx, ny * .55, nz) || 1; if ((nx * f.x + nz * f.z) / l < .34 || ny > .80) return null; } return t; }
  hit(p) { const c = this.mesh.position, h = this.u.hits.value[this.i = (this.i + 1) % 10]; h.set(p.x - c.x, p.y - c.y, p.z - c.z, 0); const l = Math.hypot(h.x, h.y, h.z) || 1; h.x /= l; h.y /= l; h.z /= l; }
  update(dt, x, y, z, yaw, k) { this.mesh.position.set(x, y, z); this.u.ctr.value.set(x, y, z); this.u.fwd.value.set(Math.sin(yaw), 0, Math.cos(yaw)); this.up = damp(this.up, this.want, this.want ? 1.1 : 3.2, dt); this.u.up.value = this.up; this.u.hurt.value = clamp((.4 - k) * 2.2, 0, 1) * (this.want ? 1 : 0); for (const h of this.u.hits.value) h.w += dt; this.mesh.visible = this.up > .02; }
  dispose() { this.E.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
