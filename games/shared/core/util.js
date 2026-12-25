// Small math and pooling helpers shared by both games.
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp01((v - a) / (b - a));
/** Frame-rate independent exponential approach. */
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
export const easeOut = t => 1 - Math.pow(1 - clamp01(t), 3);
export const easeIn = t => Math.pow(clamp01(t), 3);
export const easeInOut = t => { t = clamp01(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const easeBack = t => { t = clamp01(t); const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const chance = p => Math.random() < p;
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** Seeded RNG so generated maps and models are stable between visits. */
export function rng(seed) {
  let s = seed >>> 0;
  const f = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (a, b) => a + f() * (b - a);
  f.int = (a, b) => Math.floor(a + f() * (b - a + 1));
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  return f;
}

export const wrapAngle = a => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
export const angleTo = (from, to) => wrapAngle(to - from);
/** Turn `a` toward `b` by at most `step` radians. */
export const turnToward = (a, b, step) => { const d = angleTo(a, b); return a + clamp(d, -step, step); };
/** Yaw 0 looks down +Z, positive yaw turns toward +X. */
export const yawOf = (dx, dz) => Math.atan2(dx, dz);

export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _ring = Array.from({ length: 64 }, () => new THREE.Vector3());
let _ri = 0;
/** Scratch vector: valid only until ~64 more calls. Never store it. */
export const tmp = (x = 0, y = 0, z = 0) => _ring[_ri = (_ri + 1) & 63].set(x, y, z);

export const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Closest approach of segment p0->p1 to point c. Returns {d, t}. */
const _seg = { d: 0, t: 0 };
export function segPoint(p0, p1, c) {
  const dx = p1.x - p0.x, dy = p1.y - p0.y, dz = p1.z - p0.z;
  const l = dx * dx + dy * dy + dz * dz;
  const t = l > 1e-9 ? clamp01(((c.x - p0.x) * dx + (c.y - p0.y) * dy + (c.z - p0.z) * dz) / l) : 0;
  _seg.t = t; _seg.d = Math.hypot(p0.x + dx * t - c.x, p0.y + dy * t - c.y, p0.z + dz * t - c.z);
  return _seg;
}
/** Distance between segment p0->p1 and a vertical capsule (base y0, top y1) at x,z. */
export function segCapsule(p0, p1, x, y0, y1, z) {
  let best = 1e9, bt = 0;
  for (let i = 0; i <= 4; i++) {
    const c = tmp(x, y0 + (y1 - y0) * i / 4, z);
    const s = segPoint(p0, p1, c);
    if (s.d < best) { best = s.d; bt = s.t; }
  }
  _seg.d = best; _seg.t = bt;
  return _seg;
}

export const hex = h => new THREE.Color(h);
/** HDR colour: a hue multiplied past 1.0 so bloom picks it up. */
export const glow = (h, k = 2) => { const c = new THREE.Color(h); return c.multiplyScalar(k); };

/** Surface a fault without losing the frame that hit it. */
export const report = e => (globalThis.reportError || console.error)(e);

/** Timed callbacks driven by game time, so pausing or restarting can never fire a stale one. A job that throws is dropped, the rest go on. */
export class Clock {
  constructor() { this.jobs = []; this.t = 0; }
  after(sec, fn) { const j = { at: this.t + sec, fn, dead: false }; this.jobs.push(j); return j; }
  every(step, times, fn, delay = 0) { for (let i = 0; i < times; i++) this.after(delay + step * i, () => fn(i)); }
  /** Calls fn(k 0..1, dt) every tick for `sec` seconds, then done(). */
  tween(sec, fn, done) { const j = { at: 0, dur: sec, el: 0, tick: fn, done, dead: false }; this.jobs.push(j); return j; }
  update(dt) {
    this.t += dt;
    const n = this.jobs.length;
    for (let i = 0; i < n; i++) {
      const j = this.jobs[i];
      if (j.dead) continue;
      try {
        if (j.tick) {
          j.el += dt; const k = clamp01(j.el / j.dur);
          if (j.tick(k, dt) === false) { j.dead = true; continue; }
          if (k >= 1) { j.dead = true; j.done && j.done(); }
        } else if (this.t >= j.at) { j.dead = true; j.fn(); }
      } catch (e) { j.dead = true; report(e); }
    }
    if (this.jobs.some(j => j.dead)) this.jobs = this.jobs.filter(j => !j.dead);
  }
  clear() { for (const j of this.jobs) j.dead = true; this.jobs = []; }
}

/** localStorage that never throws; falls back to memory inside locked-down frames. */
const mem = {};
export const store = {
  get(k, def) { try { const s = localStorage.getItem(k); if (s != null) return JSON.parse(s); } catch { /* storage blocked */ } return k in mem ? mem[k] : def; },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked: kept in memory */ } },
  drop(k) { delete mem[k]; try { localStorage.removeItem(k); } catch { /* storage blocked */ } },
};

/* ----- reading a save: a part of the wrong shape falls back to its default, the rest is kept ----- */
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
export const num = (v, a, b, def = a) => (typeof v === 'number' && v >= a && v <= b ? v : def);
export const int = (v, a, b, def = a) => (Number.isInteger(v) ? num(v, a, b, def) : def);
/** A record with exactly the keys of `def`; every value has to be of the same kind as the default. */
export const like = (def, v) => Object.fromEntries(Object.entries(def).map(([k, d]) => { const x = plain(v) ? v[k] : undefined; return [k, typeof x === typeof d && (typeof d !== 'number' || Number.isFinite(x)) ? x : d]; }));
/** The entries of a saved table, or the items of a saved list, that pass the test. */
export const table = (v, ok) => Object.fromEntries(plain(v) ? Object.entries(v).filter(([k, x]) => ok(k, x)) : []);
export const list = (v, ok) => (Array.isArray(v) ? v.filter(x => ok(x)) : []);

/** Start-up failed: say why, and leave a way out that does not need the game to run. */
export function bootFailed(e, key) {
  console.error(e); const t = document.getElementById('boot-t'), bar = document.getElementById('boot-b'), gl = /webgl/i.test(String(e)); if (!t) return; t.textContent = gl ? '这台设备打不开 WebGL 2，换个浏览器试试' : '启动失败：' + (e.message || e); if (gl || !bar) return;
  bar.id = 'boot-x'; bar.innerHTML = '<button data-a="again">重新载入</button><button data-a="wipe">清空存档再试</button>'; let sure = false;
  bar.onclick = x => { const b = x.target.closest('button'); if (!b) return; if (b.dataset.a === 'wipe') { if (!sure) { sure = true; b.textContent = '再按一次：进度、勋章和设置全部清空'; return; } store.drop(key); } location.reload(); };
}

export const isTouch = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
export const $ = s => document.querySelector(s);
export function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
