// Architectural vocabulary for the walking citadels: lancets, rose windows, pinnacles, buttresses, organ pipes.
// Everything is in metres and drawn with a Kit, facing +Z unless noted.
import * as THREE from 'three';
import { Kit, S } from '../shared/core/kit.js';
import { TAU } from '../shared/core/util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Mason extends Kit {
  /** Repeatable random number, so a machine looks the same every time it is built. */
  roll() { this._r = ((this._r ?? 9173) * 16807) % 2147483647; return this._r / 2147483647; }
  /** Plain block, no chamfer: for small or distant pieces. Origin at its centre. */
  brick(w, h, d, { t = 1, tz = t } = {}) {
    const x = w / 2, y = h / 2, z = d / 2, a = x * t, c = z * tz; const p = [V(-x, -y, z), V(x, -y, z), V(a, y, c), V(-a, y, c), V(-x, -y, -z), V(x, -y, -z), V(a, y, -c), V(-a, y, -c)];
    this.poly([p[0], p[1], p[2], p[3]]); this.poly([p[5], p[4], p[7], p[6]]); this.poly([p[1], p[5], p[6], p[2]]); this.poly([p[4], p[0], p[3], p[7]]); this.poly([p[3], p[2], p[6], p[7]]); return this.poly([p[4], p[5], p[1], p[0]]);
  }
  /** Block standing on y = 0. */
  stand(w, h, d, o) { return this.at(0, h / 2, 0, k => k.brick(w, h, d, o)); }
  /** Four-sided roof or pyramid standing on y = 0; ridge > 0 stretches it along Z. */
  roof(w, d, h, ridge = 0) { const x = w / 2, z = d / 2, r = ridge / 2, a = V(-x, 0, z), b = V(x, 0, z), c = V(x, 0, -z), e = V(-x, 0, -z), t = V(0, h, r), u = V(0, h, -r); if (!ridge) { this.poly([a, b, t]); this.poly([b, c, t]); this.poly([c, e, t]); return this.poly([e, a, t]); } this.poly([a, b, t]); this.poly([c, e, u]); this.poly([b, c, u, t]); return this.poly([e, a, t, u]); }
  /** Do something on each of n faces of a prism whose flats are `ap` from the axis. */
  sides(n, ap, fn, only) { for (let i = 0; i < n; i++) { if (only && !only.includes(i)) continue; this.push(0, 0, 0, 0, i / n * TAU, 0); this.push(0, 0, ap); fn(this, i); this.pop(); this.pop(); } return this; }
  /** Prism with flats facing the axes; rings are [flat distance, y]. */
  prism(rings, n, o) { const c = 1 / Math.cos(Math.PI / n); return this.lathe(rings.map(([r, y]) => [r * c, y]), n, { off: .5, ...o }); }

  /** Pointed-arch outline, counter-clockwise, base at y = 0. */
  static arch(w, h, n = 3) { const s = Math.max(h * .3, h - w * .87), L = [[w / 2, 0], [w / 2, s]], H = h - s; for (let i = 1; i <= n; i++) { const a = i / n * Math.PI / 3; L.push([-w / 2 + w * Math.cos(a), s + H * Math.sin(a) / .866]); } for (let i = n - 1; i >= 0; i--) { const a = i / n * Math.PI / 3; L.push([w / 2 - w * Math.cos(a), s + H * Math.sin(a) / .866]); } L.push([-w / 2, 0]); return L; }
  /** Leaded window: raised stone frame, sunken lit glass, one mullion. Base at y = 0. */
  lancet(w, h, { f = w * .16, d = w * .2, lit = S.glow, mull = true, n = 3, hood = false } = {}) {
    if (lit === S.glow) { const r = this.roll(); lit = r < .30 ? S.black : r < .72 ? S.glow : r < .86 ? S.glassA : S.glassB; }
    const s0 = this._slot, I = Mason.arch(w, h, n), O = Mason.arch(w + f * 2, h + f * 1.5, n), m = I.length; const fr = d * .7; for (let i = 0; i < m - 1; i++) { const a = I[i], b = I[i + 1], A = O[i], B = O[i + 1]; this.poly([V(A[0], A[1], fr), V(B[0], B[1], fr), V(b[0], b[1], fr), V(a[0], a[1], fr)], .6); this.poly([V(a[0], a[1], fr), V(b[0], b[1], fr), V(b[0], b[1], 0), V(a[0], a[1], 0)]); this.poly([V(A[0], A[1], 0), V(B[0], B[1], 0), V(B[0], B[1], fr), V(A[0], A[1], fr)]); }
    this.slot(lit).poly(I.map(p => V(p[0], p[1], .02))); this.slot(S.black); if (mull) { const q = w * .055; this.poly([V(-q, 0, .05), V(q, 0, .05), V(q, h * .96, .05), V(-q, h * .96, .05)]); for (let i = 1; i < 4; i++) { const y = h * i * .2; this.poly([V(-w / 2, y - q * .6, .045), V(w / 2, y - q * .6, .045), V(w / 2, y + q * .6, .045), V(-w / 2, y + q * .6, .045)]); } }
    this.slot(s0); if (hood) this.at(0, h * .99, fr, k => k.roof(w * .5, w * .4, w * .55)); this.at(0, -f * .5, d * .5, k => k.brick(w + f * 3, f, d * 1.5)); return this;
  }
  /** Round window with radial tracery. Centre at the origin. */
  rose(r, { seg = 24, petals = 12, lit = S.glow, d = r * .12, dark = false } = {}) {
    const s0 = this._slot, ring = (a, b, z0, z1, sl) => { this.slot(sl); for (let i = 0; i < seg; i++) { const p = i / seg * TAU, q = (i + 1) / seg * TAU, c = Math.cos(p), s = Math.sin(p), C = Math.cos(q), Q = Math.sin(q); this.poly([V(c * a, s * a, z1), V(c * b, s * b, z1), V(C * b, Q * b, z1), V(C * a, Q * a, z1)], .7); this.poly([V(c * a, s * a, z0), V(c * a, s * a, z1), V(C * a, Q * a, z1), V(C * a, Q * a, z0)]); this.poly([V(c * b, s * b, z1), V(c * b, s * b, z0), V(C * b, Q * b, z0), V(C * b, Q * b, z1)]); } };
    ring(r, r * 1.16, 0, d, s0); ring(r * .5, r * .57, 0, d * .7, S.accent); ring(r * .16, r * .22, 0, d * .8, S.accent);
    if (!dark) { const C = [S.glassA, S.glow, S.glassB, S.glow], n = petals * 2; for (const [a, b, sh] of [[0, r * .2, 0], [r * .2, r * .52, 1], [r * .52, r * .78, 2], [r * .78, r, 3]]) for (let i = 0; i < n; i++) { const p = i / n * TAU, q = (i + 1) / n * TAU; this.slot(a ? (sh === 3 ? [S.glassC, S.glassA][i & 1] : C[((i >> 1) + sh) % 4]) : lit); const P = (R, t) => V(Math.cos(t) * R, Math.sin(t) * R, .02); if (a) this.poly([P(a, p), P(b, p), P(b, q), P(a, q)]); else this.poly([V(0, 0, .02), P(b, p), P(b, q)]); } } this.slot(s0); const bar = (a, r0, r1, w, z) => { const c = Math.cos(a), s = Math.sin(a), n = [-s * w, c * w]; this.poly([V(c * r0 - n[0], s * r0 - n[1], z), V(c * r1 - n[0], s * r1 - n[1], z), V(c * r1 + n[0], s * r1 + n[1], z), V(c * r0 + n[0], s * r0 + n[1], z)], .4); };
    for (let i = 0; i < petals; i++) { const a = i / petals * TAU; bar(a, r * .2, r, r * .022, d * .6); const m = a + Math.PI / petals; for (let j = 0; j < 6; j++) { const p = j / 6 * Math.PI - Math.PI / 2, q = (j + 1) / 6 * Math.PI - Math.PI / 2, R = r * .80, w = r * .80 * Math.sin(Math.PI / petals) * .92; const P = t => [Math.cos(m) * (R + Math.cos(t) * w * .9) - Math.sin(m) * Math.sin(t) * w, Math.sin(m) * (R + Math.cos(t) * w * .9) + Math.cos(m) * Math.sin(t) * w]; const A = P(p), B = P(q), k = 1 - .05; this.poly([V(A[0], A[1], d * .55), V(B[0], B[1], d * .55), V(B[0] * k, B[1] * k, d * .55), V(A[0] * k, A[1] * k, d * .55)]); } } return this.slot(s0);
  }
  /** Small gabled turret with a needle roof, standing on y = 0. */
  pinnacle(w, h, { gold = true } = {}) { const s = this._slot, b = h * .34; this.stand(w, b, w); this.at(0, b, 0, k => { k.stand(w * 1.24, h * .035, w * 1.24); k.sides(4, w * .5, q => { q.poly([V(-w * .5, h * .035, .02), V(w * .5, h * .035, .02), V(0, h * .17, .02)]); }); k.at(0, h * .035, 0, q => q.roof(w * .92, w * .92, h * .58)); }); this.slot(gold ? S.accent : s).at(0, h * .985, 0, k => { k.brick(w * .16, h * .06, w * .16); k.at(0, h * .035, 0, q => q.brick(w * .34, h * .022, w * .34)); }); return this.slot(s); }
  /** Tall spire of n sides with crockets along the ribs and a sun-disc finial. */
  spire(w, h, n = 8, { crockets = 5, disc = true } = {}) { const s = this._slot, ap = w / 2; this.prism([[ap * 1.1, 0], [ap * 1.1, h * .03], [ap * .94, h * .05], [ap * .06, h * .93], [0, h * .94]], n, { cap: false }); const c = 1 / Math.cos(Math.PI / n); this.slot(S.accent); for (let i = 0; i < n; i++) { const a = (i + .5) / n * TAU; for (let j = 1; j <= crockets; j++) { const t = j / (crockets + 1), r = ap * .94 * c * (1 - t) + ap * .06 * t; this.at(Math.cos(a) * r * 1.03, h * (.05 + .88 * t), Math.sin(a) * r * 1.03, 0, -a, .5, k => k.brick(w * .07, w * .045, w * .045)); } } this.at(0, h * .94, 0, k => { k.stand(w * .05, h * .08, w * .05); if (disc) k.at(0, h * .07, 0, q => { q.sun(w * .16); }); }); return this.slot(s); }
  /** Eight-rayed disc: the garrison's enemy carries it on every spire. */
  sun(r) { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, l = i % 2 ? r * .75 : r * 1.25; this.at(0, 0, 0, 0, 0, a, k => k.at(0, l * .5, 0, q => q.brick(r * .22, l, r * .18, { t: .2 }))); } return this.at(0, 0, 0, Math.PI / 2, 0, 0, k => k.cyl(r * .5, r * .22, 10)); }
  /** Row of merlons along X, standing on y = 0. */
  merlons(w, n, h, d) { const s = w / n; for (let i = 0; i < n; i++) this.at(-w / 2 + s * (i + .5), 0, 0, k => k.stand(s * .56, h, d)); return this; }
  /** Rail with posts along X. */
  rail(w, n, h, t = .12) { this.at(0, h, 0, k => k.brick(w, t * 1.4, t * 1.6)); for (let i = 0; i <= n; i++) this.at(-w / 2 + w * i / n, 0, 0, k => k.stand(t, h, t)); return this; }
  /** Flying buttress: pier at z = out, arched strut back to the wall at z = 0. */
  flyer(h, out, w = 1) { const s = this._slot; this.at(0, 0, out, k => { k.stand(w * 1.2, h * .72, w * 1.5, { t: .86 }); k.at(0, h * .72, 0, q => q.pinnacle(w * .95, h * .5)); }); const L = []; for (let i = 0; i <= 6; i++) { const t = i / 6, z = out * (1 - t), y = h * .5 + h * .42 * Math.sin(t * Math.PI / 2); L.push([z, y]); } for (let i = 0; i < 6; i++) { const a = L[i], b = L[i + 1], u = w * .3, th = h * .085, A = V(-u, a[1] - th, a[0]), B = V(u, a[1] - th, a[0]), C = V(u, b[1] - th, b[0]), D = V(-u, b[1] - th, b[0]), E = V(-u, a[1] + th, a[0]), F = V(u, a[1] + th, a[0]), G = V(u, b[1] + th, b[0]), H = V(-u, b[1] + th, b[0]); this.poly([E, F, G, H], .5); this.poly([B, A, D, C]); this.poly([F, B, C, G]); this.poly([A, E, H, D]); } return this.slot(s); }
  /** Tower of n sides, standing on y = 0. rows: [y, w, h, lit]. */
  tower(w, h, n = 8, { rows = [], top = 'merlon', sp = h * .7, slot = S.armor, trim = S.second, shafts = true, only } = {}) {
    const ap = w / 2, c = 1 / Math.cos(Math.PI / n), fw = 2 * ap * Math.tan(Math.PI / n); this.slot(slot).prism([[ap * 1.14, 0], [ap * 1.14, h * .035], [ap, h * .07], [ap, h * .94], [ap * 1.16, h * .97], [ap * 1.16, h]], n); this.slot(trim); if (shafts) for (let i = 0; i < n; i++) { const a = (i + .5) / n * TAU; this.at(Math.cos(a) * ap * c, h * .5, Math.sin(a) * ap * c, 0, -a, 0, k => k.brick(w * .07, h * .9, w * .07)); }
    for (const [y, ww, hh, lit] of rows) { this.at(0, y - hh * .10, 0, k => k.prism([[ap * 1.05, -w * .018], [ap * 1.05, w * .018]], n)); this.sides(n, ap, k => k.at(0, y, 0, q => q.lancet(Math.min(ww, fw * .62), hh, { lit: lit ?? S.glow })), only); }
    if (top === 'merlon') this.sides(n, ap * 1.10, k => k.at(0, h, 0, q => q.merlons(fw * 1.12, Math.max(2, Math.round(fw / 1.1)), w * .10, w * .06))); else if (top === 'spire') { this.slot(trim); for (let i = 0; i < n; i += n > 4 ? 2 : 1) { const a = (i + .5) / n * TAU; this.at(Math.cos(a) * ap * c, h, Math.sin(a) * ap * c, 0, -a, 0, k => k.pinnacle(w * .13, sp * .34)); } this.slot(slot).at(0, h, 0, k => k.spire(w * .92, sp, n)); } return this;
  }
  /** Upright flue pipes in a fan. */
  pipes(n, w, h0, h1, r) { const s = this._slot; for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0, x = (t - .5) * w, h = h0 + (h1 - h0) * t; this.at(x, 0, 0, k => { k.slot(S.accent).lathe([[r * .35, 0], [r, h * .12], [r, h * .955], [r * 1.18, h * .96], [r * 1.18, h], [r * .82, h], [r * .82, h * .97], [0, h * .97]], 9, { cap: false }); k.slot(S.black).at(0, h * .16, r * .96, q => q.brick(r * 1.05, h * .045, r * .16)); }); } return this.slot(s); }
  /** Toothed wheel around Z. */
  gear(r, t, d, n = 16) { const L = []; for (let i = 0; i < n; i++) for (const [q, k] of [[0, r], [.28, r], [.36, r + t], [.64, r + t], [.72, r]]) { const a = (i + q) / n * TAU; L.push([Math.cos(a) * k, Math.sin(a) * k]); } return this.ext(L, d, .06); }
  /** Arched doorway with steps, standing on y = 0. */
  door(w, h, lit = S.black) { this.lancet(w, h, { lit, mull: false, f: w * .22, d: w * .3 }); for (let i = 0; i < 3; i++) this.at(0, -.22 * (i + .5) - w * .1, w * .3 + i * .35, k => k.brick(w * (1.7 + i * .3), .22, .7)); return this; }
  /** Slab with a pointed lower edge, like a shield or banner of iron. */
  plate(w, h, d, b = .12) { return this.ext([[w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h * .18], [0, -h / 2], [w / 2, -h * .18]], d, b); }
}
export { S };
