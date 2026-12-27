// The ways to play: three-act campaign, endless siege, a battle of your own choosing, the range.
import { Flow, wait, until } from '../shared/core/flow.js';
import { DIFFS, baseMods } from './war.js';
import { COLOSSI } from './colossi.js';
import { HOURS } from './field.js';
import { ORDER, POSTS } from './posts.js';
import { offer, upById } from './upgrades.js';
import { grade, RANKS } from './profile.js';
import { pick, chance, like, table, list, int, has } from '../shared/core/util.js';

export const ACTS = [
  { n: '第一幕', hour: 'dawn', titan: 'matins', t: '雾里先传来钟声', d: '五点四十分，九号观察哨报告：谷底有一座钟楼在走。它敲一下，山就抖一下。', end: '钟楼倒了。更远的雾里，又有什么在动。' },
  { n: '第二幕', hour: 'dusk', titan: 'anvil', t: '四条腿的墙', d: '第二台趁着雷暴上来。它正面是一整块护墙，肚子里装着一支车队，每开一次闸门就放一批出来。', end: '炉膛熄了。入夜以后，后方的电话再也没有响过。' },
  { n: '第三幕', hour: 'night', titan: 'cathedral', t: '整座教堂都在走', d: '最后一台把大教堂背在身上。撤退命令没有来，身后也没有第二道山脊。', end: '天亮时，谷里只剩下烟。灰岩还在。' },
];
/** Escalation for the endless siege. */
export const wave = n => ({ hp: 1 + (n - 1) * .16 + Math.pow(n - 1, 2) * .012, shield: 1 + (n - 1) * .12, dmg: 1 + (n - 1) * .09, pace: Math.min(1.7, 1 + (n - 1) * .055), esc: Math.min(2.2, 1 + (n - 1) * .10), speed: Math.min(1.35, 1 + (n - 1) * .03) });
const scaled = (d, w) => ({ ...d, hp: d.hp * w.hp, shield: d.shield * w.shield, dmg: d.dmg * w.dmg, pace: d.pace * w.pace, esc: d.esc * w.esc, speed: d.speed * w.speed });

const SUM = { time: 0, dmg: 0, lost: 0, parts: 0, cuts: 0, perfect: 0, downed: 0, kills: 0, taken: 0, orders: 0 };

class Mode {
  constructor(game, o = {}) { this.g = game; this.W = game.W; this.o = o; this.diff = o.diff || 'regular'; this.over = false; this.ups = []; this.keep = null; this.sum = { ...SUM }; }
  start() { this.flow = new Flow(this.run()); }
  update(dt) { if (!this.over && this.flow) { this.flow.update(dt); if (this.flow.done) this.end(); } }
  end() { if (this.over) return; this.over = true; this.g.leave(this); }
  mods() { const m = baseMods(); for (const id of this.ups) upById(id).a(m); return m; }
  /** One machine from first sight to last ember. Returns the report. */
  *battle(c) {
    const { g, W } = this, ui = g.ui; ui.veil(true); yield wait(.5); g.settle(); W.start({ hour: c.hour, titan: c.titan, diff: c.diff || DIFFS[this.diff], mods: this.mods(), keep: this.keep, first: this.seat || 'hammer', titanO: { first: c.first ?? 5.5, ...(c.titanO || {}) }, z: c.z, points: c.points }); if (c.after) c.after(W); const n0 = W.living().length; ui.clear(); ui.show(true); g.gun.attach(W.me); g.audio.music('siege', 1); this.live = true; ui.veil(false);
    if (c.cut !== false) { ui.cine(true); let done = false; const D = COLOSSI[c.titan]; ui.title(`<div class="who"><h2>${D.name}</h2><p>${D.title}</p></div>`, 7); g.gun.arrive(W.titan, () => { done = true; }); yield until(() => done || g.skipped(), 8); g.gun.cine = null; ui.cine(false); W.me && g.gun.attach(W.me); }
    ui.say('start', 3); ui.hint('aim'); if (c.titan !== 'matins') ui.hint('emit'); yield () => W.over || W.titan.dead; if (W.titan.dead && !W.over) { ui.cine(true); this.live = false; g.gun.zoomOn = false; g.gun.fall(W.titan); g.audio.music(null); const last = W.lastBy || (W.me && W.me.id); yield until(() => g.ended, 24); g.ended = false; yield wait(3.4); W.finish(true); this.last = last; } else { this.live = false; ui.cine(true); g.audio.music(null); g.gun.ruin(8); yield until(() => g.skipped(), 5); }
    const s = W.stats, L = W.living(), win = W.over.win, r = { win, titan: c.titan, hour: c.hour, diff: this.diff, time: s.time, lost: n0 - L.length, left: L.length, posts: n0, dmg: s.dmg, by: { ...s.by }, parts: s.parts, cuts: s.cuts, perfect: s.perfect, downed: s.downed, myDowned: s.myDowned, kills: Object.values(s.kills).reduce((a, b) => a + b, 0), taken: s.taken, orders: s.orders, core: W.titan.coreK, last: this.last }; Object.assign(r, grade(r)); for (const k of ['time', 'dmg', 'parts', 'cuts', 'perfect', 'downed', 'kills', 'taken', 'orders']) this.sum[k] += r[k]; this.hpk = Object.fromEntries(W.posts.map(p => [p.id, p.alive ? p.hp / p.max : 0])); this.points = W.points; g.record(r, this); return r;
  }
  *ask(show) { let v = null; show(k => { v = k; }); return yield () => v; }
}

/* ---------- campaign ---------- */
/** Positions the engineers bring back after a lost act. */
const AID = 2;
/** The improvements on the table, as far as they can still be taken. */
const offered = (L, ups) => { const ok = id => typeof id === 'string' && upById(id) && ups.filter(x => x === id).length < (upById(id).max || 1), a = Array.isArray(L) ? [...new Set(L)].filter(ok).slice(0, 3) : []; return a.length ? a : null; };
/** A saved campaign, if it can be fought on: the act has to exist, any other part that makes no sense is replaced by a plain one. */
export function savedRun(r) {
  if (!r || !Number.isInteger(r.act) || !ACTS[r.act]) return null; const k = table(r.keep, (id, hp) => ORDER.includes(id) && typeof hp === 'number' && hp > 0 && hp <= 1), keep = Object.keys(k).length ? k : null, ups = list(r.ups, upById), due = !!keep && r.due === true;
  return { act: r.act, ups, keep, diff: typeof r.diff === 'string' && has(DIFFS, r.diff) ? r.diff : 'regular', sum: like(SUM, r.sum), ranks: ACTS.slice(0, r.act).map((_, i) => (RANKS.includes(r.ranks?.[i]) ? r.ranks[i] : 'C')), due, offer: due ? offered(r.offer, ups) : null, aid: keep ? int(r.aid, 0, AID, has(r, 'aid') ? 0 : AID) : 0 }; /* a save from before the engineers came may hold a ruin nobody could win from: they come at once */
}
export class Campaign extends Mode {
  constructor(g, o) { super(g, o); this.name = '战役'; this.act = 0; this.ranks = []; this.due = false; this.offer = null; this.aid = 0; Object.assign(this, savedRun(o.resume)); }
  saveRun() { const p = this.g.profile; p.run = savedRun(this); p.lost = false; p.save(); }
  *run() {
    const { g } = this; this.saveRun(); while (this.act < 3) {
      if (this.due) { yield* this.rest(); this.due = false; this.saveRun(); g.ui.closeSheet(); } if (this.aid) yield* this.relief();
      const A = ACTS[this.act], keep0 = this.keep && { ...this.keep }, sum0 = { ...this.sum }; yield* this.ask(done => g.pages.brief(A, this, done)); g.ui.closeSheet(); const r = yield* this.battle({ hour: A.hour, titan: A.titan }); g.ui.show(false);
      if (!r.win) { this.keep = keep0; this.sum = sum0; const help = this.regroup(); this.saveRun(); const k = yield* this.ask(done => g.pages.report(r, this, [['retry', '重打这一幕'], ['quit', '回到菜单']], done, help)); g.ui.closeSheet(); if (k === 'retry') continue; return; }
      this.ranks[this.act] = r.rank; this.act++; this.keep = this.hpk; this.due = true; if (this.act < 3) this.saveRun(); yield* this.ask(done => g.pages.report(r, this, [['go', this.act < 3 ? '清点阵地' : '走出掩体']], done, A.end)); if (this.act === 3) g.ui.closeSheet();
    }
    this.saveRun(); g.feat('campaign', { diff: this.diff }); const p = g.profile, b = p.best.camp, pts = { 'S+': 5, S: 4, A: 3, B: 2, C: 1 }, avg = Math.round(this.ranks.reduce((a, x) => a + (pts[x] || 1), 0) / 3), rk = ['C', 'C', 'B', 'A', 'S', 'S+'][avg]; if (!b[this.diff] || pts[b[this.diff]] < pts[rk]) b[this.diff] = rk; p.save(); yield* this.ask(done => g.pages.ending(this, rk, done)); g.ui.closeSheet();
  }
  get down() { return ORDER.filter(id => !(this.keep[id] > 0)); }
  /** Between machines: one improvement, one gun rebuilt. What is on the table stays there until something is taken, also when the page is opened again. */
  *rest(o = {}) { this.offer = offered(this.offer, this.ups) || offer(this.ups).map(u => u.id); this.saveRun(); const { g } = this, heal = o.heal ?? .5, k = yield* this.ask(done => g.pages.rest({ ups: this.offer.map(upById), dead: this.down, n: 1, keep: this.keep, title: o.title || '战斗间隙', mode: this }, done)); for (const id of ORDER) if (this.keep[id] > 0) this.keep[id] = Math.min(1, this.keep[id] + heal); if (k.up) this.ups.push(k.up); this.offer = null; for (const id of k.post) this.keep[id] = o.rebuild ?? .75; }
  /** An act was lost: what still stands is made whole and two more positions come back, so nobody has to fight the same ruin again. Returns the news. */
  regroup() { if (!this.keep || ORDER.every(id => this.keep[id] === 1)) return ''; const down = this.down, few = down.length <= AID; for (const id of ORDER) if (few || this.keep[id] > 0) this.keep[id] = 1; this.aid = few ? 0 : AID; return few ? (down.length ? '重打时，七处阵地会全部补齐。' : '重打时，七处阵地都会修好。') : '重打前，可以再补建两处阵地。'; }
  /** Walking away from a battle is losing it: the engineers come all the same. */
  giveUp() { if (this.live) { this.regroup(); this.saveRun(); } }
  *relief() { if (!this.down.length) { this.aid = 0; return; } const { g } = this, k = yield* this.ask(done => g.pages.rest({ ups: [], dead: this.down, n: this.aid, keep: this.keep, title: '工兵到了', mode: this }, done)); for (const id of k.post) this.keep[id] = 1; this.aid = 0; this.saveRun(); g.ui.closeSheet(); }
}

/* ---------- endless ---------- */
export class Siege extends Campaign {
  constructor(g, o) { super(g, { diff: o.diff }); this.name = '围城'; this.n = 0; }
  saveRun() { /* a siege is fought in one sitting */ }
  *run() {
    const { g } = this, seq = ['matins', 'anvil', 'cathedral'], hrs = Object.keys(HOURS); let r; for (;;) {
      this.n++; const id = this.n <= 3 ? seq[this.n - 1] : pick(seq.filter(x => x !== this.prev)), hour = this.n <= 3 ? hrs[this.n - 1] : pick(hrs); this.prev = id; g.waveN = this.n; r = yield* this.battle({ hour, titan: id, diff: scaled(DIFFS[this.diff], wave(this.n)) }); g.ui.show(false); if (!r.win) break; if (this.n > g.profile.best.wave) { g.profile.best.wave = this.n; g.profile.save(); } g.feat('wave', { n: this.n }); this.keep = this.hpk; yield* this.rest({ heal: .4, rebuild: .6, title: `第 ${this.n} 波守住了` }); g.ui.closeSheet();
    } r.waves = this.n - 1; const k = yield* this.ask(done => g.pages.report(r, this, [['again', '再守一次'], ['quit', '回到菜单']], done)); g.ui.closeSheet(); this.next = k;
  }
}

/* ---------- your own battle ---------- */
export const TWISTS = { bare: { n: '无护盾', d: '它不带护盾，但走得快三成' }, swarm: { n: '重兵护送', d: '护卫数量翻倍' }, few: { n: '三门炮', d: '只有三处阵地有人' }, mute: { n: '通讯中断', d: '没有指挥点' }, iron: { n: '厚甲', d: '部位和核心生命 +60%' }, hail: { n: '弹雨', d: '它出手的间隔缩短四成' } };
export class Skirmish extends Mode {
  constructor(g, o) { super(g, o); this.name = '自选战场'; }
  *run() {
    const { g, o } = this, tw = o.twists || [], has = k => tw.includes(k), d = { ...DIFFS[this.diff] }; if (has('bare')) d.speed *= 1.3; if (has('swarm')) d.esc *= 2; if (has('iron')) d.hp *= 1.6; if (has('hail')) d.pace *= 1.4; if (has('few')) { const L = ORDER.slice().sort(() => Math.random() - .5), on = new Set([o.seat || 'hammer']); for (const id of L) if (on.size < 3) on.add(id); this.keep = Object.fromEntries(ORDER.map(id => [id, on.has(id) ? 1 : 0])); } this.seat = o.seat;
    const r = yield* this.battle({ hour: o.hour || 'dawn', titan: o.titan || 'matins', diff: d, points: has('mute') ? 0 : undefined, after: W => { if (has('mute')) W.mods.cp = 0; if (has('bare')) { W.titan.shHp = 0; W.titan.sh.want = 0; W.titan.sh.up = 0; W.titan.shT = 1e9; } } }); g.ui.show(false); const k = yield* this.ask(done => g.pages.report(r, this, [['again', '再打一次'], ['quit', '回到菜单']], done)); g.ui.closeSheet(); this.next = k;
  }
}

/* ---------- the range ---------- */
export class Range extends Mode {
  constructor(g, o) { super(g, o); this.name = '靶场'; this.titan = o.titan || 'cathedral'; this.z = 60; this.free = true; this.win = []; }
  *run() { const { g } = this, ui = g.ui; for (;;) { ui.veil(true); yield wait(.4); g.settle(); this.set(); ui.clear(); ui.show(true); ui.veil(false); g.audio.music('vigil', 1); g.coach = false; this.live = true; yield () => this.W.titan.dead; yield wait(9); } }
  set() { const { W, g } = this, seat = W.me ? W.me.id : 'hammer'; W.start({ hour: this.o.hour || 'dawn', titan: this.titan, diff: { ...DIFFS.regular, crew: 1 }, passive: true, first: seat, z: this.z, points: 10, mods: { cool: 2 } }); W.quiet = true; W.titan.w.walk = false; W.titan.o.reshield = .4; g.gun.attach(W.me); g.pages.range(this); }
  key(k) { const T = this.W.titan; if (k === 'shield') { if (T.sh.want > 0) T.dropShield(); else { T.raiseShield(1); } } else if (k === 'escort') { this.W.escorts.wave(T.id, chance(.5)); } else if (k === 'shell') { T.flow = new Flow(T.mortar()); } else if (k === 'near' || k === 'mid' || k === 'far') { this.z = { near: 190, mid: 60, far: -128 }[k]; this.set(); } else if (k === 'reset') this.set(); else if (COLOSSI[k]) { this.titan = k; this.set(); } }
  update(dt) { super.update(dt); if (this.live && dt > 0) { const W = this.W; this.win.push([W.t, W.stats.by[W.me && W.me.id] || 0]); while (this.win.length > 2 && W.t - this.win[0][0] > 6) this.win.shift(); const a = this.win[0], b = this.win[this.win.length - 1]; this.dps = b[0] > a[0] && b[1] >= a[1] ? (b[1] - a[1]) / (b[0] - a[0]) : 0; W.points = Math.max(W.points, 4); this.g.pages.dps(this.dps); } }
}
void POSTS;
