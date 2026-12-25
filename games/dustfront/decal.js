// Unit badge and number, projected onto the shoulder and chest armour of a machine.
import * as THREE from 'three';
import { J } from '../shared/core/rig.js';
import { BADGES } from './icons.js';

const sheet = (o) => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'), col = '#' + (o.color ?? 0xf2ead8).toString(16).padStart(6, '0'); g.fillStyle = col; g.strokeStyle = o.dark ? 'rgba(242,234,216,.7)' : 'rgba(16,18,17,.75)'; g.lineJoin = 'round';
  if (BADGES[o.badge]) { g.save(); g.translate(128, 128); g.scale(4.4, 4.4); const p = new Path2D(BADGES[o.badge]); g.lineWidth = 3; g.stroke(p); g.fill(p, 'evenodd'); g.restore(); }
  if (o.num) { g.font = '700 190px "Saira Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 14; g.strokeText(o.num, 384, 138); g.fillText(o.num, 384, 138); }
  g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260 * (o.wear ?? .35) + 20; i++) { g.globalAlpha = Math.random() * .8; g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 256, 1 + Math.random() * 7, 1 + Math.random() * 3, Math.random() * 3, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

/** Triangles of one bone that face `dir`, given planar coordinates; the sheet is empty outside each half. */
function project(geo, bone, dir, size, half, up = new THREE.Vector3(0, 1, 0)) {
  const P = geo.attributes.position, N = geo.attributes.normal, B = geo.attributes.skinIndex, I = geo.index.array, d = dir.clone().normalize(), r = new THREE.Vector3().crossVectors(up, d).normalize(), u = new THREE.Vector3().crossVectors(d, r), a = new THREE.Vector3(), n = new THREE.Vector3(); let top = -1e9; const c = new THREE.Vector3(); let w = 0;
  const tri = []; for (let i = 0; i < I.length; i += 3) { if (B.getX(I[i]) !== bone) continue; n.fromBufferAttribute(N, I[i]); if (n.dot(d) < .55) continue; const q = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(P, I[i + k])), ar = a.subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[2], q[0])).length(); tri.push(q); for (const v of q) { c.addScaledVector(v, ar); w += ar; } top = Math.max(top, ...q.map(v => v.dot(d))); }
  if (!w) return null; c.multiplyScalar(1 / w); const pos = [], uv = [], nor = []; for (const q of tri) { if (Math.max(...q.map(v => v.dot(d))) < top - .3) continue; const m = q.map(v => { a.subVectors(v, c); return [a.dot(r) / size + .5, a.dot(u) / size + .5]; }); if (m.every(k => k[0] < 0) || m.every(k => k[0] > 1) || m.every(k => k[1] < 0) || m.every(k => k[1] > 1)) continue; for (let k = 0; k < 3; k++) { pos.push(q[k].x + d.x * .012, q[k].y + d.y * .012, q[k].z + d.z * .012); uv.push(m[k][0], m[k][1]); nor.push(d.x, d.y, d.z); } }
  if (!pos.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.userData.half = half; return g;
}

/** Attach to a rig; call update() after the rig has moved. */
export class Decals {
  constructor(scene, rig, o) {
    this.scene = scene; this.rig = rig; this.items = []; this.tex = sheet(o); const geo = rig.model.geo, s = 1, mk = (bone, dir, size, half) => { const g = project(geo, bone, dir, size * s, half); if (!g) return; const m = new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, roughness: .75, metalness: 0 }); m.onBeforeCompile = q => { q.fragmentShader = q.fragmentShader.replace('#include <map_fragment>', `if (vMapUv.x < 0. || vMapUv.x > 1. || vMapUv.y < 0. || vMapUv.y > 1.) discard; diffuseColor *= texture2D(map, vec2(vMapUv.x * .5 + ${half ? '.5' : '0.'}, vMapUv.y));`); }; m.customProgramCacheKey = () => 'decal' + half; const h = new THREE.Mesh(g, m); h.matrixAutoUpdate = false; h.frustumCulled = false; h.renderOrder = 2; scene.add(h); this.items.push({ h, bone }); };
    if (o.badge && o.badge !== 'none') mk(J.padL, new THREE.Vector3(1, .05, .1), .5, 0); if (o.num) { mk(J.padR, new THREE.Vector3(-1, .05, .1), .56, 1); mk(J.back, new THREE.Vector3(0, .1, -1), .5, 1); } this.update();
  }
  update() { const v = this.rig.mesh.visible && !this.rig.broken; for (const { h, bone } of this.items) { h.visible = v; if (v) { h.matrix.copy(this.rig.w[bone]); h.matrixWorldNeedsUpdate = true; h.material.opacity = 1 - Math.min(1, this.rig.u.ghost.value * 1.4); } } }
  free() { for (const { h } of this.items) { this.scene.remove(h); h.geometry.dispose(); h.material.dispose(); } this.items = []; this.tex.dispose(); }
}
