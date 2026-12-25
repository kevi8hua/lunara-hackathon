// The valley of Greyrock: ridge, gun sites, approach, skies for the three hours, wreckage, trench line.
import * as THREE from 'three';
import { World, noise2, fbm2, ridge2, rockGeo } from '../shared/core/world.js';
import { G } from '../shared/core/materials.js';
import { armorMat } from '../shared/core/kit.js';
import { Mason, S } from './masonry.js';
import { clamp, lerp, smooth, rng, TAU } from '../shared/core/util.js';

export const SIZE = 980, START = -14, LINE = 262; // the machine starts at z = START; at z = LINE its feet are on the ridge
/** Gun sites from left to right as the gunner sees them (looking down -Z). */
export const SITES = {
  hive: { x: -158, z: 352, y: 41, r: 19 }, hammer: { x: -66, z: 330, y: 29, r: 17 }, beacon: { x: -8, z: 366, y: 45, r: 20 },
  stitch: { x: 40, z: 318, y: 23, r: 14 }, granny: { x: 92, z: 376, y: 36, r: 19 }, spike: { x: 150, z: 338, y: 53, r: 15 }, trench: { x: -20, z: 283, y: 8, r: 13 },
};
const ridgeZ = x => 296 + noise2(x * .011, 3.7, 5) * 16 + noise2(x * .04, 1.1, 9) * 4;
export function heightAt(x, z) {
  const path = smooth(clamp(1 - (Math.abs(x) - 34) / 60, 0, 1)); let h = 1.5 + fbm2(x * .0055, z * .0055, 3, 4) * lerp(15, 4, path) + fbm2(x * .035, z * .035, 8, 3) * lerp(4.2, 1.3, path);
  const side = clamp((Math.abs(x) - 150 - noise2(z * .006, x > 0 ? 9 : 2, 4) * 46) / 190, 0, 1); h += smooth(side) * (62 + fbm2(x * .008, z * .008, 21, 3) * 50) + side * Math.max(0, ridge2(x * .014, z * .014, 31, 4)) * 34;
  const t = smooth(clamp((z - ridgeZ(x)) / 32, 0, 1)); if (t > 0) h = lerp(h, 25 + Math.max(0, z - 330) * .10 + fbm2(x * .013, z * .013, 14, 3) * 15 + ridge2(x * .03, z * .03, 6, 3) * 4 + side * 50, t);
  for (const s of Object.values(SITES)) { const d = Math.hypot(x - s.x, z - s.z) / s.r; if (d < 1.9) h = lerp(s.y, h, smooth(clamp((d - .82) / 1.08, 0, 1))); }
  return h;
}

/* Hours of the campaign. */
export const HOURS = {
  dawn: { name: '黎明', sub: '灰雾', sun: [0xffe6d2, 1.75, [-.62, .42, -.50]], hemi: [0xb7aeba, 0x423733, 1.12], fog: [0x9f959c, 0xcdbcb6, .00205, .0105, 0, .985], sky: { top: 0x787078, mid: 0x978d95, hor: 0xaaa0a6, sun: 0xffe9d6, sunK: .55, sunGlow: 9, sunHalo: .55, sunDisc: .99985, sunDiscK: 0, clouds: .82, cloudSoft: .5, cloud: 0x7b737c, cloudLit: 0xc2b6b8, cloudSpeed: 3, cloudOp: .85, envI: .62, ground: 0x2a2421 }, ground: [0x4b413c, 0x352d2a, 0x2b2523], dust: 0x6f645f, rock: 0x4c433f, rockTop: 0x5d534d, wet: .9, glow: .75, exp: 1.02, lamp: 0, sat: .92, vig: .36 },
  dusk: { name: '黄昏', sub: '雷暴', sun: [0xffa878, 1.85, [.34, .17, -.93]], hemi: [0x6a6884, 0x2c2224, 1.0], fog: [0x453e4a, 0x84605a, .00165, .0118, 0, .97], sky: { top: 0x1b1c26, mid: 0x39343f, hor: 0x6d5458, sun: 0xffa06a, sunK: .8, sunGlow: 60, sunHalo: .26, sunDisc: .99955, sunDiscK: 5, clouds: .78, cloudSoft: .32, cloud: 0x25232d, cloudLit: 0x8a6a68, cloudSpeed: 9, cloudOp: .95, storm: .8, envI: .5, ground: 0x1c1616 }, ground: [0x443734, 0x302625, 0x25201f], dust: 0x65504a, rock: 0x453a37, rockTop: 0x584a45, wet: .5, glow: 1.2, exp: 1.06, lamp: .4, sat: .90, vig: .4 },
  night: { name: '午夜', sub: '无月', sun: [0x8fa6d8, .42, [-.45, .62, -.42]], hemi: [0x3b465e, 0x17171b, .62], fog: [0x141a24, 0x242c3c, .0019, .0135, 0, .98], sky: { top: 0x06080e, mid: 0x0d131d, hor: 0x1b2330, sun: 0x9fb4e0, sunK: .10, sunGlow: 30, sunHalo: .25, sunDisc: .9999, sunDiscK: 0, clouds: .62, cloudSoft: .4, cloud: 0x0b0f16, cloudLit: 0x2a3444, cloudSpeed: 4, cloudOp: .9, stars: .9, envI: .34, ground: 0x0a0a0c }, ground: [0x39383a, 0x272729, 0x1d1d20], dust: 0x4a4a50, rock: 0x36363a, rockTop: 0x434348, wet: .8, glow: 1.9, exp: 1.18, lamp: 1, sat: .95, vig: .42 },
};

/** Grid spacing: fine on our ridge and down the approach, coarse on the flanks. */
const grid = tier => ({ n: { low: 150, mid: 200, high: 256 }[tier], at: (t, ax) => { const u = t * 2 - 1; return ax ? lerp(-.5, .5, 1 - Math.pow(1 - t, 1.5)) * SIZE : Math.sign(u) * Math.pow(Math.abs(u), 1.45) * SIZE * .5; } });

export class Field extends World {
  constructor(engine, fx, ps) { super(engine, fx, ps, { size: SIZE, radius: SIZE * .47, n: { low: 192, mid: 256, high: 288 }[engine.tierId], grid: grid(engine.tierId), he: 3.2 }); this.maxDig = 9; this.wrecks = []; }
  hour(id, sky) {
    const h = this.h_ = HOURS[id], E = this.engine; this.hourId = id; E.setSun(new THREE.Vector3(...h.sun[2]), h.sun[0], h.sun[1]); E.hemi.color.set(h.hemi[0]); E.hemi.groundColor.set(h.hemi[1]); E.hemi.intensity = h.hemi[2]; G.uFogCol.value.set(h.fog[0]); G.uFogSun.value.set(h.fog[1]); G.uFog.value.set(h.fog[2], h.fog[3], h.fog[4], h.fog[5]); E.fx.exposure = E.fx.exposureBase = h.exp; E.fx.sat = E.fx.satBase = h.sat; E.fx.vignette = h.vig; sky.set(h.sky);
    this.load({ seed: 11, height: heightAt, kind: 9, ground: h.ground, dust: h.dust, rock: h.rock, rockTop: h.rockTop, rockTopK: .35, rockRough: .62, rough: .9, wet: h.wet, g: .75, far: (x, z, r) => heightAt(clamp(x, -SIZE * .5, SIZE * .5), clamp(z, -SIZE * .5, SIZE * .5)) * .6 + Math.max(0, r - SIZE * .5) * .07 + Math.max(0, ridge2(x * .0022, z * .0022, 5, 4)) * Math.max(0, r - SIZE * .46) * .20 - (Math.abs(x) < 260 && z < 0 ? Math.max(0, r - SIZE * .5) * .05 : 0), place: (w, R) => this.dress(R) });
  }
  _pebbles() { }
  dress(R) {
    const lo = this.engine.tierId === 'low' ? .55 : 1; this.kind('bA', rockGeo('boulder', 7), 170); this.kind('bB', rockGeo('boulder', 23), 170); this.kind('slab', rockGeo('mesa', 12), 60); this.kind('spur', rockGeo('spire', 5), 46);
    const free = (x, z, m) => !Object.values(SITES).some(s => Math.hypot(x - s.x, z - s.z) < s.r * m);
    // our own crest: big wet boulders framing every view
    for (let i = 0; i < 150 * lo; i++) { const x = R.range(-300, 300), z = ridgeZ(x) + R.range(4, 74), s = R.range(1.6, 5.6) * (R() < .12 ? 1.8 : 1); if (!free(x, z, .92)) continue; this.put(R() < .5 ? 'bA' : 'bB', x, z, { r: s, h: s * R.range(.6, 1.05), rot: R() * TAU, tilt: R.range(-.25, .25), sink: s * .34, solid: false }); }
    // valley floor: scattered rock the machine can crush underfoot
    for (let i = 0; i < 110 * lo; i++) { const z = R.range(-300, 280), x = R.range(-1, 1) * lerp(150, 120, (z + 300) / 580), s = R.range(1.4, 5.5); if (Math.abs(x) < 16 && s > 2.4) continue; this.put(R() < .5 ? 'bA' : 'bB', x, z, { r: s, h: s * R.range(.5, .95), rot: R() * TAU, sink: s * .4, hp: 60 * s, cr: .7 }); }
    for (let i = 0; i < 26; i++) { const sd = i % 2 ? 1 : -1, z = R.range(-330, 110), x = sd * R.range(96, 160), s = R.range(9, 19); this.put('slab', x, z, { r: s, h: s * R.range(.7, 1.6), rot: R() * TAU, sink: 2, hp: 1400, cr: .8 }); }
    for (let i = 0; i < 22; i++) { const sd = i % 2 ? 1 : -1, z = R.range(-300, 240), x = sd * R.range(60, 170), s = R.range(3, 7); this.put('spur', x, z, { r: s, h: s * R.range(1.6, 3), rot: R() * TAU, sink: 1, hp: 500 }); }
    this.junk(R); if (this.engine.tierId === 'low') for (const k of Object.values(this.kinds)) k.m.castShadow = false; // on phones only the machine and the guns throw shadows
  }
  /** Burnt-out vehicles, tank traps and wire: the last attack that failed here. */
  junk(R) {
    const mk = (key, n, pal, draw) => { const k = new Mason(); k.bone(0); draw(k); const g = k.build(pal); g.setAttribute('inst', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); const m = armorMat(this.engine.renderer, { skinned: false, instanced: true }); const u = m.userData.u; u.wear.value = .9; u.dustK.value = .8; u.glowK.value = 0; this.kind(key, g, n, m); }; const P = [0x3a322d, 0x2a2422, 0x5a3a28, 0x1c1918, 0x544c46, 0, 0, 0x0c0a0a, 0x4a2a1c, 0, 0, 0, 0];
    mk('trap', 90, P, k => { k.slot(S.frame); for (const [a, b] of [[.9, 0], [-.9, 0], [0, .9]]) k.at(0, .62, 0, a, .6, b, q => q.brick(.22, 2.3, .22)); });
    mk('hulk', 14, P, k => { k.slot(S.armor).at(0, 1.1, 0, q => q.box(3.4, 1.1, 6.4, { t: [.86, .84], b: .12 })); k.slot(S.frame); for (const s of [1, -1]) k.at(s * 1.75, .62, 0, q => q.box(.9, 1.2, 6.6, { t: [1, .8], b: .2 })); k.slot(S.second).at(.3, 2.0, -.5, .10, .5, .12, q => { q.box(2.3, .9, 2.8, { t: [.8, .8], b: .12 }); q.slot(S.metal).at(.3, 0, 2.9, .22, 0, 0, z => z.rod(.14, 3.8, 8)); }); });
    mk('post', 130, P, k => { k.slot(S.metal).at(0, .6, 0, .12, 0, .1, q => q.brick(.10, 1.5, .10)); k.slot(S.frame); for (const y of [.35, .75, 1.1]) k.at(1.4, y, 0, 0, 0, .05 * (y - .7), q => q.brick(2.9, .035, .035)); });
    for (let i = 0; i < 84; i++) { const x = R.range(-150, 150), z = 232 + (i % 3) * 7 + R.range(-2, 2) + noise2(x * .02, 0, 3) * 6; this.put('trap', x, z, { r: 1.25, h: 1.25, rot: R() * TAU, sink: .1, solid: false }); }
    for (let i = 0; i < 12; i++) { const z = R.range(-160, 205), x = R.range(-1, 1) * 92; this.put('hulk', x, z, { r: 1.25, h: 1.25, rot: R() * TAU, tilt: R.range(-.12, .12), sink: .4, hp: 200, cr: 2.2 }); }
    for (let i = 0; i < 120; i++) { const x = -150 + (i % 60) * 5.0, row = i < 60 ? 0 : 1; this.put('post', x, 252 + row * 4 + noise2(x * .03, row, 8) * 4, { r: 1.7, h: 1.4, rot: R.range(-.2, .2), sink: .1, solid: false }); }
  }
}
