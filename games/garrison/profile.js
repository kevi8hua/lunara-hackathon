// Settings, records and medals, kept in the browser where it allows it.
import { store, like, table, num, int } from '../shared/core/util.js';
export const KEY = 'greyrock.v1';
export const DEFAULTS = { q: 'auto', master: .8, sfx: 1, music: .7, sens: 1, zsens: .8, invert: false, assist: true, shake: true, calm: false, slow: true, nums: true, radio: true };
export const RANKS = ['C', 'B', 'A', 'S', 'S+'];
/** Points for one battle out of 100. */
export function grade(s) { if (!s.win) return { rank: '—', pts: 0 }; const par = { matins: 210, anvil: 270, cathedral: 330 }[s.titan] || 270, kept = Math.max(0, 7 - s.lost); let p = 38 + kept * 4.6 + Math.min(10, s.perfect * 2.5) + Math.min(9, s.cuts * 3) + Math.max(0, Math.min(11, 11 * (1.6 - s.time / par))); if (s.diff === 'veteran') p += 5; if (s.diff === 'recruit') p -= 8; p = Math.round(Math.max(1, Math.min(100, p))); return { pts: p, rank: p >= 93 ? 'S+' : p >= 84 ? 'S' : p >= 70 ? 'A' : p >= 54 ? 'B' : 'C' }; }
export const MEDALS = [
  { id: 'matins', n: '敲钟人', d: '击倒晨钟', got: (p, k, d) => k === 'win' && d.titan === 'matins' }, { id: 'anvil', n: '破门锤', d: '击倒铁砧', got: (p, k, d) => k === 'win' && d.titan === 'anvil' }, { id: 'cathedral', n: '熄灯', d: '击倒圣城', got: (p, k, d) => k === 'win' && d.titan === 'cathedral' },
  { id: 'whole', n: '一处不少', d: '一场战斗不丢任何阵地', got: (p, k, d) => k === 'win' && d.lost === 0 && d.posts === 7 }, { id: 'cut3', n: '断喉', d: '一场里打断巨像 3 次', got: (p, k, d) => d.cuts >= 3 }, { id: 'shut5', n: '铁幕', d: '一场里完美闭闸 5 次', got: (p, k, d) => d.perfect >= 5 }, { id: 'sky30', n: '近防', d: '一场里亲手击落 30 枚炮弹', got: (p, k, d) => d.myDowned >= 30 },
  { id: 'arm', n: '卸下右臂', d: '打光线圈，炸断主炮手臂', got: (p, k) => k === 'arm' }, { id: 'ants', n: '蚂蚁咬象', d: '坐在战壕里打倒一台巨像', got: (p, k, d) => k === 'win' && d.last === 'trench' }, { id: 'alone', n: '最后一门炮', d: '只剩一处阵地时取胜', got: (p, k, d) => k === 'win' && d.left === 1 }, { id: 'trip', n: '绊脚', d: '在它踩下来之前打中抬起的腿', got: (p, k) => k === 'trip' },
  { id: 'camp', n: '灰岩还在', d: '打完三幕战役', got: (p, k) => k === 'campaign' }, { id: 'vet', n: '老兵', d: '以老兵难度打完战役', got: (p, k, d) => k === 'campaign' && d.diff === 'veteran' }, { id: 'siege5', n: '第五夜', d: '围城守过第 5 波', got: (p, k, d) => k === 'wave' && d.n >= 5 }, { id: 'siege10', n: '第十夜', d: '围城守过第 10 波', got: (p, k, d) => k === 'wave' && d.n >= 10 },
];
const RANGE = { master: [0, 1], sfx: [0, 1], music: [0, 1], sens: [.3, 2.4], zsens: [.3, 1.6] }, DIFF = ['recruit', 'regular', 'veteran'], TITAN = ['matins', 'anvil', 'cathedral'];
export class Profile {
  /** Reads the save part by part: what cannot be understood falls back to its default, the rest is kept. */
  constructor() {
    const d = store.get(KEY, null) || {}, s = this.set = like(DEFAULTS, d.set), b = d.best || {}, rank = keys => (k, r) => keys.includes(k) && RANKS.includes(r); for (const k in RANGE) s[k] = num(s[k], ...RANGE[k], DEFAULTS[k]); if (!['auto', 'low', 'mid', 'high'].includes(s.q)) s.q = 'auto'; if (DIFF.includes(d.set?.diff)) s.diff = d.set.diff;
    this.medals = table(d.medals, (k, t) => t > 0 && MEDALS.some(m => m.id === k)); this.best = { act: table(b.act, rank(TITAN)), camp: table(b.camp, rank(DIFF)), wave: int(b.wave, 0, 1e6) }; this.n = like({ time: 0, fights: 0, wins: 0, kills: 0, parts: 0, cuts: 0, perfect: 0, downed: 0 }, d.n); for (const k in this.n) this.n[k] = Math.max(0, this.n[k]); this.seen = table(d.seen, (k, v) => v > 0); this.run = d.run || null;
  }
  save() { store.set(KEY, { set: this.set, medals: this.medals, best: this.best, n: this.n, seen: this.seen, run: this.run }); }
}
