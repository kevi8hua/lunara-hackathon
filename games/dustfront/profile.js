// What the player keeps between visits: settings, liveries, records, medals, found relics and the run checkpoint.
import { Keep, merge3, settle, like, table, list, num, int, has } from '../shared/core/util.js';
import { MECHS, PAINTS } from './mechs.js';
import { BADGES } from './icons.js';
import { MODULES } from './modules.js';
import { RELICS } from './upgrades.js';

export const KEY = 'dustfront.v1';
export const DEFAULT = () => ({ v: 1, set: { q: 'auto', master: .8, sfx: .9, music: .5, shake: true, calm: false, zoom: 1, aim: 0, btn: 1, view: 0, turn: 1, haptic: true, nums: true }, diff: 1, mech: 'falcon', modules: ['autoaim', 'repair'], liv: {}, best: {}, run: null, medals: {}, relics: [], altar: null, n: { kills: 0, parry: 0, perfect: 0, rocks: 0, wins: {}, duel: {}, time: 0 }, seen: {} });
export const LIVERY = () => ({ base: 'factory', a: -1, s: -1, c: -1, g: -1, badge: 'dune', num: '07', wear: .4 });
export const RANKS = ['C', 'B', 'A', 'S', 'S+'];
const RANGE = { master: [0, 1], sfx: [0, 1], music: [0, 1], zoom: [.8, 1.3], btn: [.8, 1.3], turn: [.4, 2.2], aim: [0, 3], view: [0, 1] }, known = id => MECHS.some(m => m.id === id);
/** A saved livery with every part that makes no sense put back to the factory's. */
export function savedLivery(v) { const d = LIVERY(), l = like(d, v); for (const k of ['a', 's', 'c', 'g']) l[k] = int(l[k], -1, 0xffffff); l.wear = num(l.wear, 0, 1, d.wear); if (!PAINTS.some(p => p.id === l.base)) l.base = d.base; if (!has(BADGES, l.badge)) l.badge = d.badge; if (!/^\d\d$/.test(l.num)) l.num = d.num; return l; }

/** Two pages open at once: records keep the better value, relics are pooled, everything else as in settle(). */
const pool = (p, b, m, t) => p === '/best/sector' || p === '/best/abyss' ? Math.max(m || 0, t || 0) : p === '/best/rush' && m && t ? (t.pts > m.pts ? t : m) : p === '/relics' && m && t ? [...new Set([...m, ...t])] : p.startsWith('/n/duel/') ? 1 : /^\/liv\/\w+$/.test(p) && !b && m && t ? merge3(LIVERY(), m, t, pool, p) : settle(p, b, m, t);

export class Profile {
  /** `check` turns a saved expedition into one that can be flown on, or into null. */
  constructor(check) { this.check = check; this.lost = false; this.keep = new Keep(KEY, DEFAULT, pool, s => s.v === 1); this.take(this.keep.read()); }
  /** Reads a record part by part: what cannot be understood falls back to its default, the rest is kept. */
  take(s) {
    const d = DEFAULT(); Object.assign(this, d); if (!s || s.v !== 1) return; const set = this.set = like(d.set, s.set); for (const k in RANGE) set[k] = num(set[k], ...RANGE[k], d.set[k]); for (const k of ['aim', 'view']) set[k] = Math.round(set[k]); if (!['auto', 'low', 'mid', 'high'].includes(set.q)) set.q = 'auto';
    this.diff = int(s.diff, 0, 2, d.diff); if (known(s.mech)) this.mech = s.mech; const M = list(s.modules, k => has(MODULES, k)); if (M.length === 2 && M[0] !== M[1]) this.modules = M; this.liv = table(s.liv, known); for (const k in this.liv) this.liv[k] = savedLivery(this.liv[k]);
    const b = s.best || {}, r = b.rush, n = s.n || {}, B = this.best; if (int(b.sector, 1, 9, 0)) B.sector = b.sector; if (int(b.abyss, 1, 1e6, 0)) B.abyss = b.abyss; if (r && RANKS.includes(r.rank)) B.rush = { rank: r.rank, pts: num(r.pts, 0, 1e6), time: num(r.time, 0, 1e9), hidden: r.hidden === true };
    this.medals = table(s.medals, (k, t) => typeof t === 'number' && t > 0 && MEDALS.some(m => m.id === k)); this.relics = [...new Set(list(s.relics, k => has(RELICS, k)))]; this.altar = this.relics.includes(s.altar) ? s.altar : null; this.seen = table(s.seen, (k, v) => typeof v === 'boolean'); const wins = (k, v) => known(k) && typeof v === 'number' && v > 0; for (const k of ['kills', 'parry', 'perfect', 'rocks', 'time']) this.n[k] = num(n[k], 0, 1e12); this.n.wins = table(n.wins, wins); this.n.duel = table(n.duel, wins); if (s.run) { this.run = this.check(s.run); this.lost = !this.run; }
  }
  record() { const o = {}; for (const k in DEFAULT()) o[k] = this[k]; return o; }
  /** Takes over what another open page has stored since; true when there was something. */
  pull() { const o = this.record(), q = this.keep.join(o); if (q === o) return false; this.take(q); return true; }
  save() { this.pull(); return this.keep.write(this.record()); }
  /** Livery of one machine; every machine keeps its own. */
  livery(id = this.mech) { return this.liv[id] ||= LIVERY(); }
  get mythic() { return !!(this.medals.clear || this.medals.rush); }
  wipe() { Object.assign(this, DEFAULT(), { lost: false }); this.keep.write(this.record()); }
}

/** got(p, kind, data) decides on an event; prog gives a progress pair for the medal room. */
const total = (k, n) => ({ got: p => (p.n[k] || 0) >= n, prog: p => [Math.min(n, p.n[k] || 0), n] });
export const MEDALS = [
  { id: 'first', n: '初次夺回', d: '夺回任意一个战区', got: (p, k) => k === 'sector' || k === 'sortie' },
  { id: 'five', n: '深入尘线', d: '远征打到第五战区', got: (p, k, d) => k === 'sector' && d.i >= 4 },
  { id: 'clear', n: '终战凯旋', d: '完成一次远征，解锁曜金神装', got: (p, k) => k === 'expedition' },
  { id: 'hidden', n: '破晓者', d: '攻破第九战区「终焉深渊」', got: (p, k, d) => k === 'expedition' && !!d.hidden },
  { id: 'crisis', n: '自找麻烦', d: '签下四项危机合约并完成远征', got: (p, k, d) => k === 'expedition' && d.crises >= 4 },
  { id: 'oath', n: '一条命', d: '签下「零容错血誓」并完成远征', got: (p, k, d) => k === 'expedition' && d.mode.crises.includes('oath') },
  { id: 'rush', n: '连战宗师', d: '王牌连战拿到 S 或更高', got: (p, k, d) => k === 'rush' && d.rank[0] === 'S' },
  { id: 'twins', n: '双皇伏诛', d: '打赢王牌连战的隐藏回合', got: (p, k, d) => k === 'rush' && !!d.hidden },
  { id: 'deep', n: '十层之下', d: '无尽深渊突破第 10 层', got: (p, k, d) => k === 'abyss' && d.layer >= 10, prog: p => [Math.min(10, p.best.abyss || 0), 10] },
  { id: 'deeper', n: '不见天光', d: '无尽深渊突破第 20 层', got: (p, k, d) => k === 'abyss' && d.layer >= 20, prog: p => [Math.min(20, p.best.abyss || 0), 20] },
  { id: 'clean', n: '毫发无伤', d: '夺回一个战区，承受伤害不到 80', got: (p, k, d) => (k === 'sector' || k === 'sortie') && (d.taken ?? 999) < 80 },
  { id: 'splus', n: '满分答卷', d: '任意战区拿到 S+', got: (p, k, d) => (k === 'sector' || k === 'sortie') && d.rank === 'S+' },
  { id: 'parry', n: '刀锋对刀锋', d: '累计弹反 50 次', ...total('parry', 50) },
  { id: 'dodge', n: '擦肩而过', d: '累计极限闪避 100 次', ...total('perfect', 100) },
  { id: 'kills', n: '千机斩', d: '累计击破 1000 台', ...total('kills', 1000) },
  { id: 'rocks', n: '移山', d: '累计打碎 300 座岩体', ...total('rocks', 300) },
  { id: 'syn', n: '三重共鸣', d: '一次远征里激活三个协同', got: (p, k, d) => k === 'synergy' && d.count >= 3 },
  { id: 'eclipse', n: '星蚀天顶', d: '一次远征集齐三件遗物', got: (p, k, d) => k === 'relic' && d.n >= 3 },
  { id: 'fleet', n: '全员出动', d: '用十台不同的机体赢过', got: p => Object.keys(p.n.wins).length >= 10, prog: p => [Math.min(10, Object.keys(p.n.wins).length), 10] },
  { id: 'duel', n: '对练名册', d: '对练打赢八台不同的机体', got: p => Object.keys(p.n.duel).length >= 8, prog: p => [Math.min(8, Object.keys(p.n.duel).length), 8] },
];

/* ---------- livery share code ---------- */
const A = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', B32 = b => { let v = 0, n = 0, s = ''; for (const x of b) { v = v << 8 | x; n += 8; while (n >= 5) { s += A[v >> n - 5 & 31]; n -= 5; } v &= (1 << n) - 1; } if (n) s += A[v << 5 - n & 31]; return s; }, U32 = s => { let v = 0, n = 0; const o = []; for (const c of s) { const i = A.indexOf(c); if (i < 0) return null; v = v << 5 | i; n += 5; if (n >= 8) { o.push(v >> n - 8 & 255); n -= 8; } v &= (1 << n) - 1; } return o; };
const rgb = v => v >= 0 ? [1, v >> 16 & 255, v >> 8 & 255, v & 255] : [0], badges = Object.keys(BADGES);
export function encode(mech, l) { const b = [MECHS.findIndex(m => m.id === mech), PAINTS.findIndex(p => p.id === l.base), badges.indexOf(l.badge), +l.num || 0, Math.round(l.wear * 100), ...rgb(l.a), ...rgb(l.s), ...rgb(l.c), ...rgb(l.g)]; b.push(b.reduce((a, c) => (a * 31 + c) & 255, 7)); return 'DF-' + B32(b).replace(/(.{5})(?=.)/g, '$1-'); }
export function decode(code) { if (String(code).length > 200) return null; /* a code has 30 or so characters; anything long would keep the page busy for minutes */ const s = String(code).toUpperCase().replace(/^\s*DF/, '').replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0'), b = U32(s); if (!b || b.length < 10) return null; for (let n = b.length; n >= 10; n--) { const q = b.slice(0, n), sum = q.pop(); if (q.reduce((a, c) => (a * 31 + c) & 255, 7) !== sum) continue; let i = 5; const col = () => q[i++] ? (i += 3, q[i - 3] << 16 | q[i - 2] << 8 | q[i - 1]) : -1; if (!MECHS[q[0]] || !PAINTS[q[1]] || !badges[q[2]] || q[3] > 99 || q[4] > 100) return null; const l = { base: PAINTS[q[1]].id, badge: badges[q[2]], num: String(q[3]).padStart(2, '0'), wear: q[4] / 100, a: col(), s: col(), c: col(), g: col() }; if (i !== q.length) return null; return { mech: MECHS[q[0]].id, liv: l }; } return null; }
