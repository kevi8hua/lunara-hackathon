// Renderer, HDR post chain (bloom, grading, lensing, cuts), light pool, quality tiers and frame pacing.
import * as THREE from 'three';
import { G, blit, passMat, makeNoise, redraw } from './materials.js';
import { clamp, damp, isTouch } from './util.js';

export const TIERS = {
  low: { name: '流畅', msaa: 0, maxPx: 1, shadow: 1024, lights: 4, particles: 5000, burst: .35, terrain: 112, bloom: 4 },
  mid: { name: '均衡', msaa: 2, maxPx: 1.35, shadow: 1536, lights: 6, particles: 9000, burst: .6, terrain: 144, bloom: 5 },
  high: { name: '高清', msaa: 4, maxPx: 1.75, shadow: 2048, lights: 8, particles: 16000, burst: 1, terrain: 192, bloom: 6 },
};

/* One pixel that is not a number, or endless, must not reach the player: the bloom would blow it up to a white halo and the last pass would make it a black dot. The bits are looked at because comparisons and isnan() may be optimised away. */
const BROKEN = 'bool broken(vec3 c){ return (floatBitsToUint(c.r + c.g + c.b) & 0x7fffffffu) >= 0x7f800000u; }';

export function guessTier() {
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  if (isTouch()) return cores >= 8 && mem >= 6 ? 'mid' : 'low';
  return cores >= 6 ? 'high' : 'mid';
}

export class Engine {
  constructor(canvas, { tier, fov = 40, near = .3, far = 900, soft = 0 } = {}) {
    // Point lights with a body: `soft` flattens the falloff close in, so a blast beside a rock lights it instead of bleaching it.
    if (soft) THREE.ShaderChunk.lights_pars_begin = THREE.ShaderChunk.lights_pars_begin.replace('1.0 / max( pow( lightDistance, decayExponent ), 0.01 )', `1.0 / ( pow( lightDistance, decayExponent ) + ${soft.toFixed(1)} )`);
    this.tierId = TIERS[tier] ? tier : guessTier(); this.tier = TIERS[this.tierId];
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; r.autoClear = false;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.FogExp2(0x000000, .01);
    this.camera = new THREE.PerspectiveCamera(fov, 1, near, far);
    this.w = 1; this.h = 1; this.scale = 1; this.px = 1;
    makeNoise(r);
    // Post state. Games push values in; they relax back to rest on their own.
    this.fx = { flash: 0, flashCol: new THREE.Color(1, 1, 1), ca: 0, radial: 0, radialC: new THREE.Vector2(.5, .5), sat: 1, satBase: 1, invert: 0, exposure: 1, exposureBase: 1, vignette: .32, bloom: 1, tint: new THREE.Color(1, 1, 1), lift: new THREE.Color(0, 0, 0), contrast: 1.06, dark: 0, danger: 0 };
    this.shocks = []; this.cut = { on: 0, x: .5, y: .5, a: 0, w: 0 }; this.hole = null;
    this._mats(); this._sun(); this._pool();
    // A phone can take the graphics memory away at any time. Nothing is drawn until it comes back; then the pictures that were made only once are made again. three.js heard the event first and has already set itself up anew.
    this.lost = false; this.onLost = null; canvas.addEventListener('webglcontextlost', () => { this.lost = true; this.onLost && this.onLost(true); }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; redraw(); this.onLost && this.onLost(false); });
    this._acc = 0; this._n = 0; this._cool = 0; this.fps = 60; this.auto = true;
  }

  _mats() {
    this.down = passMat(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float first; ${BROKEN}
      vec3 S(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; return broken(c) ? vec3(0.) : min(c, vec3(14.)); }
      float K(vec3 c){ return 1. / (1. + max(c.r, max(c.g, c.b)) * .35 * first); }
      void main(){
        vec3 a=S(vec2(-2,2)),b=S(vec2(0,2)),c=S(vec2(2,2)),d=S(vec2(-2,0)),e=S(vec2(0)),f=S(vec2(2,0)),g=S(vec2(-2,-2)),h=S(vec2(0,-2)),i=S(vec2(2,-2)),j=S(vec2(-1,1)),k=S(vec2(1,1)),l=S(vec2(-1,-1)),m=S(vec2(1,-1));
        vec3 q0=(j+k+l+m)*.25,q1=(a+b+d+e)*.25,q2=(b+c+e+f)*.25,q3=(d+e+g+h)*.25,q4=(e+f+h+i)*.25;
        float w0=K(q0)*.5,w1=K(q1)*.125,w2=K(q2)*.125,w3=K(q3)*.125,w4=K(q4)*.125;
        vec3 r=(q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4);
        if(first>.5){ float L=max(r.r,max(r.g,r.b)); r*=smoothstep(.95,2.3,L); }
        gl_FragColor=vec4(r,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = passMat(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float k;
      vec3 S(float x,float y){ return texture2D(t, vUv + vec2(x,y) * px).rgb; }
      void main(){ vec3 c=S(0.,0.)*4.+(S(-1.,0.)+S(1.,0.)+S(0.,1.)+S(0.,-1.))*2.+S(-1.,-1.)+S(1.,-1.)+S(-1.,1.)+S(1.,1.); gl_FragColor=vec4(c/16.*k,1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } },
      { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.final = passMat(/* glsl */`
      uniform sampler2D t, b, uNoise; uniform vec2 res; uniform float time, flash, ca, radial, sat, invert, exposure, vig, bloom, contrast, dark, danger, aa;
      uniform vec3 flashCol, tint, lift; uniform vec2 radialC; uniform vec4 shock[4]; uniform vec4 hole; uniform vec4 cut; uniform float cutW;
      ${BROKEN}
      vec3 mend(vec2 p){ // what the whole pixels around a broken one show
        ivec2 z = textureSize(t, 0) - 1, i = ivec2(p * vec2(z + 1)); vec4 s = vec4(0.);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 n = texelFetch(t, clamp(i + ivec2(x, y), ivec2(0), z), 0).rgb; if (!broken(n)) s += vec4(n, 1.); }
        return s.rgb / max(s.a, 1.); }
      float curve(float x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      vec3 tone(vec3 x){ // compress by the brightest channel so coloured light stays coloured; only the hottest cores bleach
        x = max(x, 0.); float m = max(x.r, max(x.g, x.b)), t = curve(m); vec3 hue = x / max(m, 1e-4) * t, per = vec3(curve(x.r), curve(x.g), curve(x.b));
        return mix(mix(hue, per, .38), vec3(t), smoothstep(3.5, 16., m) * .72); }
      void main(){
        float asp = res.x / res.y; vec2 uv = vUv; float seam = 0.;
        if (cutW > 0.) { vec2 n = vec2(-sin(cut.z), cos(cut.z)); float sd = dot((uv - cut.xy) * vec2(asp, 1.), n); uv += vec2(cos(cut.z) / asp, sin(cut.z)) * sign(sd) * cut.w; seam = exp(-abs(sd) / (.0022 * cutW + 1e-5)) * cutW; }
        for (int i = 0; i < 4; i++) { vec4 s = shock[i]; if (s.w == 0.) continue; vec2 d = (uv - s.xy) * vec2(asp, 1.); float r = length(d); float k = (r - s.z) / .045; uv -= d / max(r, 1e-3) / vec2(asp, 1.) * s.w * k * exp(-k * k); }
        float hk = 0.;
        if (hole.w > 0.) { vec2 d = (uv - hole.xy) * vec2(asp, 1.); float r = length(d) + 1e-4; float R = hole.z; float w = hole.w * smoothstep(R * .62, R * 1.02, r) * exp(-max(0., r - R) / (R * .9)); vec2 bd = min(uv, 1. - uv); w *= smoothstep(0., .10, min(bd.x, bd.y)); float a = w * .55, c = cos(a), s = sin(a); d = mat2(c, -s, s, c) * d * (1. - w * .30); uv = hole.xy + d / vec2(asp, 1.); }
        vec3 c; vec2 dir = uv - radialC;
        if (radial > .001) { vec4 s = vec4(0.); for (int i = 0; i < 8; i++) { vec3 n = texture2D(t, uv - dir * radial * float(i) / 8.).rgb; if (!broken(n)) s += vec4(n, 1.); } c = s.a > 0. ? s.rgb / s.a : mend(uv); }
        else if (ca > .0005) { vec2 o = (uv - .5) * ca; c = vec3(texture2D(t, uv + o).r, texture2D(t, uv).g, texture2D(t, uv - o).b); }
        else if (aa > .5) { vec2 p = 1. / res; vec3 m = texture2D(t, uv).rgb, n = texture2D(t, uv + vec2(0, p.y)).rgb, s = texture2D(t, uv - vec2(0, p.y)).rgb, e = texture2D(t, uv + vec2(p.x, 0)).rgb, w = texture2D(t, uv - vec2(p.x, 0)).rgb;
          vec3 W = vec3(.3, .59, .11); float lm = dot(m, W), ln = dot(n, W), ls = dot(s, W), le = dot(e, W), lw = dot(w, W); float mx = max(lm, max(max(ln, ls), max(le, lw))), mn = min(lm, min(min(ln, ls), min(le, lw)));
          float k = clamp((mx - mn) / (mx + .05) * 1.4 - .15, 0., .7); c = mix(m, (n + s + e + w) * .25, k); }
        else c = texture2D(t, uv).rgb;
        if (broken(c)) c = mend(uv);
        c += texture2D(b, uv).rgb * bloom; c *= exposure * tint;
        c += seam * vec3(4., 4.6, 5.2);
        float L = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(L), c, sat), 0.);
        c = tone(c); c = pow(c, vec3(1. / 2.2)); c = clamp((c - .5) * contrast + .5 + lift, 0., 1.);
        vec2 q = vUv - .5; float v = dot(q, q); c *= 1. - vig * smoothstep(.12, .62, v * 1.25); c *= 1. - dark;
        c = mix(c, vec3(.62, .04, .03) * (.5 + c), danger * smoothstep(.22, .72, v * 1.3) * .8);
        c = mix(c, 1. - c, smoothstep(.38, .52, invert)); c = mix(c, flashCol, clamp(flash, 0., 1.));
        c += (texture2D(uNoise, vUv * res / 512. + fract(time * vec2(3.7, 5.3))).a - .5) * .022;
        gl_FragColor = vec4(c, 1.); }`, {
      t: { value: null }, b: { value: null }, uNoise: G.uNoise, res: { value: new THREE.Vector2() }, time: { value: 0 }, flash: { value: 0 }, ca: { value: 0 }, radial: { value: 0 }, sat: { value: 1 }, invert: { value: 0 }, exposure: { value: 1 }, vig: { value: .3 }, bloom: { value: .8 }, contrast: { value: 1 }, dark: { value: 0 }, danger: { value: 0 }, aa: { value: 0 },
      flashCol: { value: new THREE.Color() }, tint: { value: new THREE.Color() }, lift: { value: new THREE.Color() }, radialC: { value: new THREE.Vector2(.5, .5) }, shock: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, hole: { value: new THREE.Vector4() }, cut: { value: new THREE.Vector4() }, cutW: { value: 0 },
    });
  }

  _sun() {
    const s = this.sun = new THREE.DirectionalLight(0xffffff, 2); s.castShadow = true; s.shadow.mapSize.setScalar(this.tier.shadow);
    s.shadow.bias = -.0006; s.shadow.normalBias = .05; s.shadow.radius = 2.2; this.scene.add(s, s.target);
    this.hemi = new THREE.HemisphereLight(0x8899bb, 0x332a22, .5); this.scene.add(this.hemi);
    this.setShadowSpan(46);
  }
  /** Compile every material in the scene for the real render target, so nothing hitches on first use. */
  async warm() { const r = this.renderer; r.setRenderTarget(this.rt); try { if (r.compileAsync) await Promise.race([r.compileAsync(this.scene, this.camera), new Promise(q => setTimeout(q, 9000))]); else r.compile(this.scene, this.camera); } finally { r.setRenderTarget(null); } }
  /** Half-width of the shadowed square that follows the camera focus. */
  setShadowSpan(k, depth = 160) { const c = this.sun.shadow.camera; c.left = -k; c.right = k; c.top = k; c.bottom = -k; c.near = 1; c.far = depth; c.updateProjectionMatrix(); this.span = k; this.sunDist = depth * .5; }
  setSun(dir, color, intensity) { G.uSunDir.value.copy(dir).normalize(); this.sun.color.set(color); this.sun.intensity = intensity; }
  /** Keep the shadow box centred on `p`, snapped to texels so edges do not crawl. */
  focusSun(p) {
    const d = G.uSunDir.value, t = this.span * 2 / this.tier.shadow * 4;
    const x = Math.round(p.x / t) * t, z = Math.round(p.z / t) * t;
    this.sun.target.position.set(x, 0, z); this.sun.position.set(x + d.x * this.sunDist, d.y * this.sunDist, z + d.z * this.sunDist);
  }

  /** Fixed set of point lights: count never changes, so shaders never recompile in play. */
  _pool() {
    this.lights = Array.from({ length: this.tier.lights }, () => { const l = new THREE.PointLight(0xffffff, 0, 20, 1.7); this.scene.add(l); return { l, t: 0, life: 1, k: 0, hold: null }; });
  }
  /** Short light pulse. The dimmest running light is recycled when the pool is full. */
  pulse(p, color, k = 60, range = 22, life = .35) {
    let best = null, low = 1e9;
    for (const s of this.lights) { if (s.hold) continue; const v = s.t <= 0 ? -1 : s.l.intensity; if (v < low) { low = v; best = s; } }
    if (!best || low > k) return;
    best.l.position.copy(p); best.l.position.y += .6; best.l.color.set(color); best.l.distance = range; best.k = k; best.t = best.life = life;
  }
  /** Reserve a light for something long-lived; returns a handle with set()/free(), or null when none are left. */
  holdLight(color, k, range) {
    if (this.lights.filter(s => s.hold).length >= this.lights.length - 2) return null;
    const s = this.lights.find(q => !q.hold && q.t <= 0) || this.lights.find(q => !q.hold); if (!s) return null;
    s.hold = true; s.l.color.set(color); s.l.distance = range; s.l.intensity = k;
    return { light: s.l, set: (p, i) => { s.l.position.copy(p); if (i !== undefined) s.l.intensity = i; }, free: () => { s.hold = null; s.t = 0; s.l.intensity = 0; } };
  }

  resize(w, h) {
    this.w = Math.max(2, Math.round(w)); this.h = Math.max(2, Math.round(h));
    this.px = Math.min(devicePixelRatio || 1, this.tier.maxPx); this._alloc();
    this.camera.aspect = this.w / this.h; this.camera.updateProjectionMatrix();
  }
  _alloc() {
    const r = this.renderer, W = Math.max(2, Math.round(this.w * this.px * this.scale)), H = Math.max(2, Math.round(this.h * this.px * this.scale));
    r.setPixelRatio(1); r.setSize(Math.round(this.w * this.px), Math.round(this.h * this.px), false);
    this.rt?.dispose(); this.mips?.forEach(m => m.dispose());
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
    this.rt = new THREE.WebGLRenderTarget(W, H, { ...o, samples: this.tier.msaa, depthBuffer: true });
    this.mips = []; let w = W, h = H;
    for (let i = 0; i < this.tier.bloom; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); this.mips.push(new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: false })); }
  }

  /** World position to 0..1 screen space (y up). z > 1 means behind the camera. */
  project(p, out = new THREE.Vector3()) { out.copy(p).project(this.camera); out.x = out.x * .5 + .5; out.y = out.y * .5 + .5; return out; }
  shock(p, size = .5, k = .05, life = .55) { if (this.shocks.length > 3) this.shocks.shift(); this.shocks.push({ p: p.clone ? p.clone() : new THREE.Vector3(p.x, p.y, p.z), size, k, life, t: 0 }); }
  flash(k, color = 0xffffff) { if (this.fx.calm) k *= .2; this.fx.flash = Math.max(this.fx.flash, k); this.fx.flashCol.set(color); }
  /** Slice the picture along a line through world point p: used by the iaido cuts. */
  slice(p, angle, w = .02) { const s = this.project(p); this.cut.x = s.x; this.cut.y = s.y; this.cut.a = angle; this.cut.w = w; this.cut.on = 1; }

  tick(dt, gdt = dt) {
    G.uTime.value = (G.uTime.value + gdt) % 3600;
    const f = this.fx; f.flash = damp(f.flash, 0, 9, dt); if (f.flash < .004) f.flash = 0; f.ca = damp(f.ca, 0, 6, dt); f.radial = damp(f.radial, 0, 7, dt); f.invert = damp(f.invert, 0, 16, dt); f.sat = damp(f.sat, f.satBase, 4, dt); f.exposure = damp(f.exposure, f.exposureBase, 4, dt); f.dark = damp(f.dark, 0, 4, dt);
    this.cut.on = Math.max(0, this.cut.on - dt * 2.6);
    for (const s of this.shocks) s.t += dt; if (this.shocks.some(s => s.t >= s.life)) this.shocks = this.shocks.filter(s => s.t < s.life);
    for (const s of this.lights) if (!s.hold) { s.t = Math.max(0, s.t - dt); const k = s.t / s.life; s.l.intensity = s.k * k * k; }
  }

  render() {
    if (this.lost) return; const r = this.renderer, u = this.final.uniforms, f = this.fx; r.info.reset();
    r.setRenderTarget(this.rt); r.setClearColor(G.uFogCol.value, 1); r.clear(); r.render(this.scene, this.camera);
    let src = this.rt; const n = this.mips.length;
    for (let i = 0; i < n; i++) { const m = this.down.uniforms; m.t.value = src.texture; m.px.value.set(1 / src.width, 1 / src.height); m.first.value = i === 0 ? 1 : 0; blit(r, this.down, this.mips[i]); src = this.mips[i]; }
    for (let i = n - 1; i > 0; i--) { const m = this.up.uniforms; m.t.value = this.mips[i].texture; m.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); m.k.value = i === n - 1 ? .9 : .95; blit(r, this.up, this.mips[i - 1]); }
    u.t.value = this.rt.texture; u.b.value = this.mips[0].texture; u.res.value.set(this.rt.width, this.rt.height); u.time.value = G.uTime.value; u.aa.value = this.tier.msaa ? 0 : 1;
    u.flash.value = f.flash; u.flashCol.value.copy(f.flashCol); u.ca.value = Math.min(.0065, f.ca); u.radial.value = f.radial; u.radialC.value.copy(f.radialC); u.sat.value = f.sat; u.invert.value = f.invert; u.exposure.value = f.exposure; u.vig.value = f.vignette; u.bloom.value = f.bloom / n; u.contrast.value = f.contrast; u.dark.value = f.dark; u.danger.value = f.danger; u.tint.value.copy(f.tint); u.lift.value.copy(f.lift);
    const v = _v; for (let i = 0; i < 4; i++) { const s = this.shocks[i], q = u.shock.value[i]; if (!s) { q.set(0, 0, 0, 0); continue; } const k = s.t / s.life; this.project(s.p, v); q.set(v.x, v.y, s.size * (1 - Math.pow(1 - k, 2.4)), v.z > 1 ? 0 : s.k * (1 - k) * (1 - k)); }
    if (this.hole && this.hole.k > 0) { this.project(this.hole.p, v); const e = _e.copy(this.hole.p); e.y += this.hole.r; this.project(e, e); u.hole.value.set(v.x, v.y, Math.max(.004, Math.hypot((e.x - v.x) * this.w / this.h, e.y - v.y)), v.z > 1 ? 0 : this.hole.k); } else u.hole.value.w = 0;
    u.cut.value.set(this.cut.x, this.cut.y, this.cut.a, this.cut.w * Math.pow(this.cut.on, 1.6)); u.cutW.value = this.cut.on;
    blit(r, this.final, null);
  }

  /** Dynamic resolution: trade pixels for frame rate, slowly and in coarse steps. */
  pace(ms) {
    if (this.lost) return; this._acc += ms; this._n++; this._cool -= ms / 1000;
    if (this._n < 45) return; const avg = this._acc / this._n; this.fps = 1000 / avg; this._acc = this._n = 0;
    if (!this.auto || this._cool > 0) return;
    let s = this.scale; if (avg > 21) s -= avg > 30 ? .18 : .1; else if (avg < 15.5) s += .06;
    s = clamp(Math.round(s * 50) / 50, .55, 1); if (Math.abs(s - this.scale) >= .05) { this.scale = s; this._cool = 2.5; this._alloc(); }
  }
}
const _v = new THREE.Vector3(), _e = new THREE.Vector3();
