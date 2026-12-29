// Procedural sky dome plus the reflection environment derived from it.
import * as THREE from 'three';
import { G, FOG_GLSL, once } from './materials.js';

const FRAG = /* glsl */`
uniform vec3 top, mid, hor, sunCol, cloudCol, cloudLit, auroraA, auroraB, planetCol; uniform vec4 planet; uniform vec4 sunP; uniform vec4 cl; uniform float stars, aurora, grid, uTime, storm;
uniform sampler2D uNoise; varying vec3 vD;
${FOG_GLSL}
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main(){
  vec3 d = normalize(vD); float y = d.y;
  vec3 c = mix(hor, mid, smoothstep(0., .22, y)); c = mix(c, top, smoothstep(.16, .85, y));
  float sd = max(dot(d, uSunDir), 0.);
  if (stars > 0.) { vec3 g = d * 170.; vec3 i = floor(g); float s = h3(i); if (s > .985) { vec3 f = fract(g) - .5; float m = exp(-dot(f, f) * 26.); c += m * stars * (.4 + 3. * pow(max(0., s - .985) / .015, 6.)) * mix(vec3(1., .82, .65), vec3(.7, .85, 1.), h3(i + 3.)) * (.75 + .25 * sin(uTime * 3. + s * 900.)) * smoothstep(-.02, .2, y); } }
  if (planet.w > 0.) { vec3 pd = normalize(planet.xyz); float a = acos(clamp(dot(d, pd), -1., 1.)) / planet.w; vec3 u = normalize(cross(vec3(0, 1, 0), pd)), v = cross(pd, u); vec2 q = vec2(dot(d, u), dot(d, v)) / planet.w;
    if (a < 1.) { vec3 n = normalize(vec3(q, sqrt(max(0., 1. - dot(q, q))))); float l = max(0., dot(n, normalize(vec3(-.7, .45, .35)))); float b = texture2D(uNoise, vec2(q.x * .18 + .3, q.y * .9 + texture2D(uNoise, q * .4).r * .12)).r; c = mix(c, planetCol * (.35 + 1.1 * b) * (l * 1.35 + .02) + planetCol * pow(max(0., 1. - n.z), 3.) * .5 * l, smoothstep(1., .985, a)); } else c += planetCol * .14 * exp(-(a - 1.) * 9.);
    float ry = q.y * 3.3 + q.x * .9; float rr = length(vec2(q.x, ry)); float ring = smoothstep(1.35, 1.42, rr) * smoothstep(2.25, 2.1, rr) * (.35 + .65 * texture2D(uNoise, vec2(rr * .9, .5)).r); if (a > 1. || ry < 0.) c += planetCol * ring * .55; }
  c += sunCol * (pow(sd, sunP.x) * sunP.y + smoothstep(sunP.z, sunP.z + .0006, sd) * sunP.w);
  if (y > -.02 && cl.x > 0.) { vec2 p = d.xz / (max(y, 0.) + .13); vec2 w = vec2(uTime * .0016 * cl.z, uTime * .0007 * cl.z);
    float n = texture2D(uNoise, p * .045 + w).r * .68 + texture2D(uNoise, p * .14 - w * 1.7).r * .32; float e = smoothstep(1. - cl.x, 1. - cl.x + cl.y, n);
    vec2 so = normalize(uSunDir.xz + 1e-4) * .035; float n2 = texture2D(uNoise, (p + so * 6.) * .045 + w).r * .68 + texture2D(uNoise, (p + so * 6.) * .14 - w * 1.7).r * .32;
    float lit = clamp((n - n2) * 5. + .45, 0., 1.) + pow(sd, 6.) * .8; vec3 cc = mix(cloudCol, cloudLit, lit);
    float bolt = storm * step(.93, h3(vec3(floor(uTime * 7.), 3., 1.))) * exp(-distance(p, vec2(sin(floor(uTime * 1.3) * 7.) * 5., cos(floor(uTime * 1.3) * 11.) * 5.)) * .5);
    c = mix(c, cc + vec3(.55, .7, 1.) * bolt * 3., e * smoothstep(0., .14, y) * cl.w); }
  if (aurora > 0. && y > 0.) { vec2 p = d.xz / (y + .25); float s = 0.; for (int i = 0; i < 4; i++) { float fi = float(i); float x = p.x * 1.3 + fi * .8 + (texture2D(uNoise, vec2(p.y * .05 + fi * .3, uTime * .004)).r - .5) * 7.; s += exp(-abs(sin(x * .55)) * 11.) * (.35 + .65 * texture2D(uNoise, vec2(p.x * .5 + fi, uTime * .01)).r) * (1. - fi * .18); } c += mix(auroraA, auroraB, smoothstep(.15, .7, y)) * s * aurora * smoothstep(.02, .22, y) * smoothstep(1., .45, y); }
  if (grid > 0.) { vec2 p = d.xz / (abs(y) + .2) * 6.; vec2 s = vec2(1., 1.7320508); vec4 hc = floor(vec4(p, p - vec2(.5, 1.)) / s.xyxy) + .5; vec4 h = vec4(p - hc.xy * s, p - (hc.zw + .5) * s); vec2 q = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw; q = abs(q); float e = .5 - max(dot(q, s * .5), q.x);
    vec2 id = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? hc.xy : hc.zw; float fl = pow(max(0., .5 + .5 * sin(uTime * 1.4 + h3(vec3(id, 1.)) * 40.)), 8.); c += sunCol * grid * (smoothstep(.05, .0, e) * .5 + fl * .22) * smoothstep(0., .25, abs(y)); }
  c = mix(c, mix(uFogCol, uFogSun, pow(sd, 5.)), smoothstep(.10, -.03, y));
  gl_FragColor = vec4(c, 1.);
}`;

export class Sky {
  constructor(engine) {
    this.engine = engine;
    const C = h => ({ value: new THREE.Color(h) });
    this.u = { top: C(0), mid: C(0), hor: C(0), sunCol: C(0xffffff), cloudCol: C(0), cloudLit: C(0), auroraA: C(0x22ff99), auroraB: C(0xff3377), planetCol: C(0xffffff), planet: { value: new THREE.Vector4(0, 0, 0, 0) }, sunP: { value: new THREE.Vector4(300, .4, .9995, 6) }, cl: { value: new THREE.Vector4(0, .4, 1, 1) }, stars: { value: 0 }, aurora: { value: 0 }, grid: { value: 0 }, storm: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: { ...G, ...this.u }, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }', fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = -100; engine.scene.add(this.mesh); this.cfg = null; this.sunAt = new THREE.Vector3(); once(() => { if (!this.cfg) return; const d = G.uSunDir.value, now = d.clone(); d.copy(this.sunAt); this.bake(this.cfg); d.copy(now); /* the hangar turns the sun after the reflections were made */ });
  }
  /** cfg colours are hex; see sector data for examples. */
  set(c) {
    const u = this.u; u.top.value.set(c.top); u.mid.value.set(c.mid); u.hor.value.set(c.hor); u.sunCol.value.set(c.sun ?? 0xffffff).multiplyScalar(c.sunK ?? 1);
    u.sunP.value.set(c.sunGlow ?? 60, c.sunHalo ?? .35, c.sunDisc ?? .9994, c.sunDiscK ?? 8);
    u.cloudCol.value.set(c.cloud ?? c.mid); u.cloudLit.value.set(c.cloudLit ?? c.hor); u.cl.value.set(c.clouds ?? 0, c.cloudSoft ?? .4, c.cloudSpeed ?? 1, c.cloudOp ?? 1);
    u.stars.value = c.stars ?? 0; u.aurora.value = c.aurora ?? 0; u.auroraA.value.set(c.auroraA ?? 0x22ff99); u.auroraB.value.set(c.auroraB ?? 0xff3377); u.grid.value = c.grid ?? 0; u.storm.value = c.storm ?? 0;
    if (c.planet) { u.planet.value.set(...c.planet); u.planetCol.value.set(c.planetCol ?? 0xffffff); } else u.planet.value.w = 0;
    this.cfg = c; this.sunAt.copy(G.uSunDir.value); this.bake(c);
  }
  /** Render the sky plus a few soft panels into a filtered cube so metal has something to reflect. */
  bake(c) {
    const r = this.engine.renderer, s = new THREE.Scene(); s.add(new THREE.Mesh(this.mesh.geometry, this.mat)); s.children[0].frustumCulled = false;
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(c.ground ?? 0x15110d) })); ground.rotation.x = -Math.PI / 2; ground.position.y = -5; s.add(ground);
    const panel = (col, k, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    const d = G.uSunDir.value; panel(c.sun ?? 0xffffff, (c.envK ?? 1) * 7, d.x * 30, Math.max(8, d.y * 30), d.z * 30, 16, 16); panel(c.rim ?? 0x88bbff, (c.envK ?? 1) * 2.4, -d.x * 30, 9, -d.z * 30, 34, 5);
    const pm = new THREE.PMREMGenerator(r); const far = this.engine.camera.far; const rt = pm.fromScene(s, .02, .1, Math.max(200, far));
    this.rt?.dispose(); this.rt = rt; this.engine.scene.environment = rt.texture; this.engine.scene.environmentIntensity = c.envI ?? .6; pm.dispose();
    s.traverse(o => { if (o.isMesh && o.material !== this.mat) { o.geometry.dispose(); o.material.dispose(); } }); r.setRenderTarget(null);
  }
}
