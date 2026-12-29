// Shared uniforms, analytic height fog, tiling noise and the material factory.
import * as THREE from 'three';

/** Uniform objects shared by reference across every material in the game. */
export const G = {
  uTime: { value: 0 },
  uNoise: { value: null },
  uFogCol: { value: new THREE.Color(0x0a0d12) },
  uFogSun: { value: new THREE.Color(0x1a2230) },
  uSunDir: { value: new THREE.Vector3(.4, .7, .3).normalize() },
  uFog: { value: new THREE.Vector4(.008, .05, 0, 1) }, // density, height falloff, base height, max opacity
};

export const FOG_GLSL = /* glsl */`
uniform vec3 uFogCol, uFogSun, uSunDir; uniform vec4 uFog;
float fogAmt(vec3 w){
  vec3 d = w - cameraPosition; float L = length(d); float k = d.y / max(L, 1e-3) * uFog.y;
  float it = abs(k) < 1e-4 ? L : (1. - exp(-L * k)) / k;
  return min(uFog.w, 1. - exp(-uFog.x * exp(-uFog.y * (cameraPosition.y - uFog.z)) * it));
}
vec3 applyFog(vec3 c, vec3 w){
  vec3 r = normalize(w - cameraPosition);
  return mix(c, mix(uFogCol, uFogSun, pow(max(dot(r, uSunDir), 0.), 5.)), fogAmt(w));
}`;

const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif';
C.fog_vertex = `#ifdef USE_FOG
  vec4 fw_ = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
    fw_ = instanceMatrix * fw_;
  #endif
  vFogW = (modelMatrix * fw_).xyz;
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vFogW;\n${FOG_GLSL}\n#endif`;
C.fog_fragment = '#ifdef USE_FOG\n#ifdef FOG_K\ngl_FragColor.rgb = mix(gl_FragColor.rgb, applyFog(gl_FragColor.rgb, vFogW), fogK);\n#else\ngl_FragColor.rgb = applyFog(gl_FragColor.rgb, vFogW);\n#endif\n#endif';
// Every rigged model here is rigid-skinned: one bone per vertex, so skip the 4-bone blend.
C.skinbase_vertex = '#ifdef USE_SKINNING\nmat4 boneMatX = getBoneMatrix(skinIndex.x);\n#endif';
C.skinnormal_vertex = '#ifdef USE_SKINNING\nobjectNormal = mat3(boneMatX) * objectNormal;\n#endif';
C.skinning_vertex = '#ifdef USE_SKINNING\ntransformed = (boneMatX * vec4(transformed, 1.)).xyz;\n#endif';

/**
 * Attach shader edits to a built-in material. `vert`/`frag` are [find, replace] pairs.
 * Materials with the same key share one GPU program, so clones are cheap.
 */
export function patch(mat, key, { uniforms = {}, vert = [], frag = [] } = {}) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, G, uniforms);
    for (const [a, b] of vert) { if (!sh.vertexShader.includes(a)) throw new Error(`${key}: vertex hook missing ${a}`); sh.vertexShader = sh.vertexShader.replace(a, b); }
    for (const [a, b] of frag) { if (!sh.fragmentShader.includes(a)) throw new Error(`${key}: fragment hook missing ${a}`); sh.fragmentShader = sh.fragmentShader.replace(a, b); }
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/* With multisampling the card works a pixel out at its middle, even where that middle lies just outside the triangle: a varying that runs from 0 to 1 then arrives as -.01 or 1.02. A power of a negative number is not a number, and one such pixel ends up as a black dot in a white glow. So whatever goes into pow, log, sqrt, asin or acos is held inside its range first; powers of 0..1 values take this function. */
const POW01 = 'float pow01(float x, float y){ return pow(clamp(x, 0., 1.), y); }';

/** Unlit HDR effect material. Premultiplied output: alpha 0 adds light, alpha 1 covers. */
export function fxMat({ vert, frag, uniforms = {}, side = THREE.DoubleSide, depthTest = true, depthWrite = false, defines }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...G, ...uniforms }, ...(defines ? { defines } : {}),
    vertexShader: vert, fragmentShader: `${FOG_GLSL}\nuniform float uTime; uniform sampler2D uNoise;\n${POW01}\n${frag}`,
    transparent: true, depthWrite, depthTest, side,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
}

/* Pictures the graphics card draws once and only reads afterwards. A lost graphics context takes them along, so each is kept as a recipe and drawn again in the same order. */
const recipes = [];
export function once(draw) { recipes.push(draw); draw(); }
export const redraw = () => { for (const f of recipes) f(); };

const FSQ_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
let fsq;
/** Draw a full-screen quad with `mat` into `target`. */
export function blit(renderer, mat, target, clear = false) {
  if (!fsq) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    fsq = { mesh: new THREE.Mesh(g), scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
    fsq.mesh.frustumCulled = false; fsq.scene.add(fsq.mesh); fsq.scene.matrixWorldAutoUpdate = false;
  }
  fsq.mesh.material = mat;
  renderer.setRenderTarget(target);
  if (clear) renderer.clear();
  renderer.render(fsq.scene, fsq.cam);
}
export const passMat = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({
  uniforms, vertexShader: FSQ_VERT, fragmentShader: `varying vec2 vUv;\n${frag}`, depthTest: false, depthWrite: false, ...extra,
});

/** 512² tiling noise: R soft fbm, G ridged fbm, B cellular cracks, A fine grain. */
export function makeNoise(renderer, size = 512) {
  const rt = new THREE.WebGLRenderTarget(size, size, {
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    generateMipmaps: true, depthBuffer: false, anisotropy: 4,
  });
  once(() => { const m = passMat(/* glsl */`
    vec2 h2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
    float gn(vec2 p, float per){ vec2 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.);
      #define GR(o) dot(h2(mod(i + o, per)) * 2. - 1., f - o)
      return mix(mix(GR(vec2(0,0)), GR(vec2(1,0)), u.x), mix(GR(vec2(0,1)), GR(vec2(1,1)), u.x), u.y); }
    float fbm(vec2 p, float per){ float a = .5, s = 0.; for(int i = 0; i < 6; i++){ s += a * gn(p, per); p *= 2.; per *= 2.; a *= .52; } return s; }
    float ridge(vec2 p, float per){ float a = .5, s = 0., w = 1.; for(int i = 0; i < 5; i++){ float n = 1. - abs(gn(p, per) * 1.7); n *= n * w; w = clamp(n * 1.6, 0., 1.); s += a * n; p *= 2.; per *= 2.; a *= .5; } return s; }
    float cell(vec2 p, float per){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.;
      for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++){ vec2 g = vec2(x, y); vec2 o = h2(mod(i + g, per)); float d = length(g + o - f); if(d < a){ b = a; a = d; } else if(d < b) b = d; }
      return b - a; }
    void main(){
      float r = fbm(vUv * 5., 5.) * 1.15 + .5, g = ridge(vUv * 6. + .5, 6.) * .95, b = cell(vUv * 9., 9.);
      float a = h2(floor(vUv * ${size}.)).x;
      gl_FragColor = vec4(clamp(r, 0., 1.), clamp(g, 0., 1.), clamp(b * 1.4, 0., 1.), a);
    }`, {}); blit(renderer, m, rt); renderer.setRenderTarget(null); m.dispose(); });
  G.uNoise.value = rt.texture;
  return rt.texture;
}
