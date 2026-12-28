// How a session is played: the expedition, single sorties, boss rush, the abyss, the arena and the range.
import { vec, dirOf, sc } from './battle.js';
import { SECTORS, SECTOR } from './sectors.js';
import { FOES, ACES, DUOS } from './foes.js';
import { MECHS, MECH } from './mechs.js';
import { MODULES } from './modules.js';
import { savedLivery, RANKS } from './profile.js';
import { Player } from './player.js';
import { spawnFoe, enter, AFFIX } from './ai.js';
import { spawnAce, spawnDuo } from './aces.js';
import { Fortress, Flagship, Struct } from './siege.js';
import { towerModel, pal, SHIPS } from './ships.js';
import { startHazards, WEATHER, WEATHER_AT } from './hazards.js';
import { autopilot } from './pilot.js';
import { Flow, wait, until } from '../shared/core/flow.js';
import { UPGRADES, SYNERGY, RELICS, ECLIPSE, CRISES, foldMods, synergies, install, offers } from './upgrades.js';
import { rand, randInt, pick, chance, shuffle, clamp, damp, dist2, yawOf, TAU, smooth, like, table, list, num, int, has } from '../shared/core/util.js';

export { Flow, wait, until };

const live = B => B.T[1].filter(u => u.alive && !u.phantom && !u.structure);
/** Grade from pace, damage taken and counters; every part is worth up to 100. */
export function grade({ time, par, taken, hp, parry = 0, perfect = 0, want = 3 }) { const a = clamp(100 * (1.6 - time / par) / .6, 0, 100), b = clamp(100 * (1 - taken / (hp * 1.25)), 0, 100), c = clamp((parry * 1.4 + perfect) / want * 100, 0, 100), s = a * .36 + b * .4 + c * .24; return { s: Math.round(s), rank: s >= 88 ? 'S+' : s >= 74 ? 'S' : s >= 56 ? 'A' : s >= 36 ? 'B' : 'C', a: Math.round(a), b: Math.round(b), c: Math.round(c) }; }

/** Order and beats of the expedition. */
export const PLAN = [
  { id: 'redsand', beats: ['wave', 'wave', 'fort', 'ace:redstar'] }, { id: 'cavern', beats: ['wave', 'hunt', 'fort', 'ace:greywolf'] }, { id: 'debris', beats: ['wave', 'ship:crimson:dawn'] },
  { id: 'aurora', beats: ['hold', 'fort', 'duo:ironhorse'] }, { id: 'summit', beats: ['wave', 'hunt', 'fort', 'ace:phantom'] }, { id: 'atoll', beats: ['hold', 'wave', 'ship:blackshark:ark'] },
  { id: 'rift', beats: ['wave', 'hunt', 'fort', 'ace:redguard'] }, { id: 'zero', beats: ['wave', 'hold', 'fort', 'duo:throne'] }, { id: 'abyss', beats: ['wave', 'fort', 'duo:secret'] },
];
export const DIFFS = [{ n: '新兵', d: '受到的伤害 −45%', taken: .55, k: .7 }, { n: '标准', d: '受到的伤害 −20%', taken: .8, k: 1 }, { n: '王牌', d: '受到的伤害 +10%，敌机更凶', taken: 1.1, k: 1.4, foe: 1.12 }];

const TOTALS = { kills: 0, taken: 0, parry: 0, perfect: 0, dealt: 0, rocks: 0, skill: 0, awake: 0, time: 0 };

export class Mode {
  /** game: { B, ui, profile, dress(P), exit(), pause(on) } */
  constructor(game, o = {}) { Object.assign(this, { game, B: game.B, ui: game.ui, o, have: {}, relics: [], crises: [], salvage: 0, score: 0, lives: 0, hpK: 1, sc: { hp: 1, dmg: 1, sp: 1 }, dead: false, over: false, time: 0, heat: 1, heatT: 0, unit: null, totals: { ...TOTALS } }); this.diff = DIFFS[o.diff ?? game.profile.diff ?? 1]; this.wire(); }
  start() { this.flow = new Flow(this.run()); return this; }
  update(dt) {
    if (this.over) return; const B = this.B; if (dt > 0) { this.time += dt; this.heatT -= dt; if (this.heatT <= 0) { this.heatT = 1.2; this.mood(); } this.tick && this.tick(dt); } if (this.unit && !this.unit.alive && !this.dead && !this.safe && !this.fading) { this.dead = true; /* only the machine this mode sent out, and only once */ this.flow = new Flow(this.fallen()); return; } this.flow.update(dt); if (this.flow.done && !this.over) { this.over = true; this.game.exit(); }
  }
  stop() { this.over = true; }
  /** Adaptive score: theme from what is on the field, heat from how bad it looks. */
  mood() { const B = this.B, P = B.player; if (!P || this.quiet) return; const n = live(B).length, boss = B.boss && B.boss.alive && !B.boss.entering, siege = B.siege && !B.siege.dead; const low = P.hp < P.max * .32; let h = n ? 1 : 0; if (n > 5) h = 2; if (siege) h = B.siege.phase > 1 ? 3 : 2; if (boss) h = B.boss.half ? 3 : 2; if (low) h = Math.min(3, h + 1); B.audio.music(boss ? (B.duo ? 'dread' : 'boss') : B.sector.id === 'abyss' ? 'dread' : 'battle', h); }
  wire() {
    const B = this.B, ui = this.ui, H = B.hooks = {}; H.toast = t => ui.toast(t); H.feel = (w, k) => ui.feel(w, k); H.hazard = (id, t, s) => ui.hazard(t, s); H.awake = (on, U) => { if (on) ui.feel('awake'); ui.awake(on, U); }; H.furyFull = () => ui.furyFull(); H.aceUlt = (u, U) => ui.cut(u, U); H.duo = d => ui.warn(d.title); H.duoBreak = () => ui.warn('羁绊断裂 · 全力输出', true); H.foeSkill = (u, s) => ui.foeSkill(u, s); H.parry = u => { if (u === B.player) { ui.flashText('弹反', 'gold'); ui.feel('parry'); } }; H.dodge = u => { if (u === B.player) { ui.flashText('极限闪避', 'cyan'); ui.feel('dodge'); } };
    H.siege = (k, o, q) => { if (k === 'open') ui.warn('护盾塔全毁 · 主堡暴露', true); else if (k === 'part') ui.toast(q.n + ' 已摧毁'); else if (k === 'phase') ui.warn(o.phase === 2 ? '舰体护盾崩溃 · 打掉引擎' : '反应堆外露 · 集中火力', true); else if (k === 'charge') ui.warn('反应堆主炮充能 · 打核心可以打断'); else if (k === 'interrupt') ui.warn('主炮已打断', true); else if (k === 'dry') ui.toast(o.kind === 'ship' ? '敌舰的舰载机打光了' : '要塞的援军打光了'); else if (k === 'fall') ui.warn(o.kind === 'ship' ? '敌舰沉没' : '要塞陷落', true); };
    H.kill = (u, by, o) => { if (u.boss && u.team === 1 && !u.structure && !u.phantom) this.finish(u); this.onKill && this.onKill(u, by, o); };
  }
  get P() { return this.B.player; }
  /** From the last hit of a fight to the start of the next one nothing can hurt the machine: what the other side left in the air goes out and the hazards wait. `final` is what a mode wants done at that very moment. */
  calm() { const B = this.B, f = this.final; B.truce = true; if (B.haz) B.haz.pause = true; for (const s of B.shots.slice()) if (s.team === 1) B.endShot(s, 'cut'); for (const z of B.zones.slice()) if (z.team === 1) z.stop(); this.final = null; f && f(); }
  fight() { const B = this.B; B.truce = false; if (B.haz) B.haz.pause = false; }

  /* ----- asking the player ----- */
  *ask(kind, spec) { let r; this.game.pause(true); this.ui[kind](spec, v => { r = { v }; }); yield () => r; this.game.pause(false); return r.v; }

  /* ----- staging ----- */
  /** Load a sector, build the machine and drop it in. */
  *deploy(id, { wx = null, hazard = true, rate = 1, title = true, sub, at = [0, 46] } = {}) {
    const B = this.B, ui = this.ui; if (ui.veil) { this.fading = true; ui.veil(true); yield wait(.45); this.fading = false; } this.collect(); this.quiet = false; ui.clear(); B.cam.mode = 0; B.cam.cine = null; const s = B.load(id); B.taken = this.diff.taken; B.foeK = this.diff.foe || 1; const P = this.build(at[0], at[1]); startHazards(B, { rate: rate * (this.crises.includes('storm') ? 1.9 : 1), dmg: this.sc.dmg, wx, hazard }); B.haz.pause = true; this.wx = wx; ui.hud(true); if (title) ui.sector(s, { wx: wx && WEATHER[wx], sub }); this.arrive(P); ui.veil && ui.veil(false); yield wait(title ? 2.7 : 1.5); B.haz.pause = false; return P;
  }
  build(x, z) { const g = this.game, B = this.B, L = this.o.load || g.loadout(); const mods = foldMods(this.have, this.relics, m => { if (this.crises.includes('storm')) m.regen *= .75; if (this.crises.includes('oath')) m.hp *= .5; this.o.mods && this.o.mods(m); }); const P = B.player = this.unit = B.add(new Player(B, L.mech, { paint: L.paint, modules: L.modules, mods, x, z })); this.dead = false; P.hp = Math.max(1, P.max * this.hpK); if (this.fury) P.fury = this.fury; g.dress && g.dress(P); install(P, this.have, this.relics); g.onPlayer && g.onPlayer(P); return P; }
  /** Where the camera waits for the drop: the first place around the landing point that nothing stands in front of, or else the one with the most open view. */
  perch(g) {
    const W = this.B.world, m = vec(g.x, g.y + 2.2, g.z), q = vec(), s = vec(); let best = null, least = 1e9;
    for (const [x, z] of [[7, 11], [-7, 11], [2, 13], [-2, 13], [11, 7], [-11, 7], [13, 1], [-13, 1]]) {
      const a = vec(g.x + x, g.y + 3.2, g.z + z); a.y = Math.max(a.y, W.height(a.x, a.z) + 1.6); let n = W.clear(a.x, a.z, 1.2) ? 0 : 40; const L = a.distanceTo(m); s.set(m.z - a.z, 0, a.x - m.x).normalize();
      for (let i = -4; i <= 4; i++) for (let j = -1; j <= 2; j++) { q.copy(m).addScaledVector(s, i * L * .2); q.y += j * L * .14; if (W.ray(a, q, .5)) n += i ? 1 : 12; } for (let k = .2; k < .95; k += .15) { q.lerpVectors(a, m, k); if (W.height(q.x, q.z) > q.y - .3) n += 8; }
      if (n < least) { least = n; best = a; } if (!n) break;
    } return best;
  }
  /** The drop: camera waits low by the landing point, then climbs to the tactical view. */
  arrive(P) { const B = this.B; P.entering = true; enter(P, 'drop'); const g = P.pos.clone(); g.y = B.world.height(g.x, g.z); B.cam.f.copy(g); let t = 0; const T = B.ceiling ? 1.7 : 2.4, a = this.perch(g); B.cam.cine = (dt, cam) => { t += dt; const k = smooth(clamp((t - T * .55) / (T * .45), 0, 1)), e = vec(g.x, g.y + 23, g.z + 20.5); cam.position.lerpVectors(a, e, k); cam.lookAt(g.x, Math.max(g.y + 1.6, (P.pos.y + 1.5) * (1 - k) + (g.y + 1.2) * k), g.z - 2.6 * k); const f = 46 + (38 - 46) * k; if (Math.abs(cam.fov - f) > .01) { cam.fov = f; cam.updateProjectionMatrix(); } B.engine.focusSun(g); return t < T; }; }
  /** Fold the finished sector's numbers into the run. */
  collect() { const s = this.B.stats, t = this.totals; for (const k of ['kills', 'taken', 'parry', 'perfect', 'dealt', 'rocks', 'skill', 'awake']) t[k] = (t[k] || 0) + (s[k] || 0); this.score += s.score || 0; this.B.stats = {}; }

  /* ----- beats ----- */
  spawn(id, o = {}) { const B = this.B, u = spawnFoe(B, id, { hpK: this.sc.hp * (this.crises.includes('titan') ? 1.35 : 1), dmgK: this.sc.dmg, spK: this.sc.sp * (this.crises.includes('rush') ? 1.25 : 1), ...o }); if (this.crises.includes('rush')) u.mem.cdk = 1.35; if (this.crises.includes('burst') && !u.elite) AFFIX.volatile.on(u); return u; }
  /** Choose units worth roughly the budget. */
  compose(budget, kinds) { const L = []; let b = budget; while (b > 0 && L.length < 26) { const ok = kinds.filter(k => FOES[k].cost <= b + .5); if (!ok.length) break; const w = ok.map(k => 1 / Math.sqrt(FOES[k].cost) * (L.filter(x => x === k).length > 3 ? .3 : 1)); let t = rand(w.reduce((a, c) => a + c, 0)), i = 0; while ((t -= w[i]) > 0 && i < ok.length - 1) i++; L.push(ok[i]); b -= FOES[ok[i]].cost; } return L; }
  place(min = 24, max = 40, yaw = null, spread = .9, c = this.P.pos) { const B = this.B; for (let i = 0; i < 24; i++) { const a = yaw === null ? rand(TAU) : yaw + rand(-spread, spread), d = rand(min, max), x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d; if (B.world.clear(x, z, 2.4) && Math.hypot(x, z) < B.world.radius - 6) return B.floor(x, z); } return B.world.spot(c, min * .7, max, 1.6); }
  /** A body of enemies that arrives in groups; ends when all are gone. */
  *wave(n, budget, { kinds = this.B.sector.foes, cap = 9, elite = 0, label } = {}) {
    const B = this.B, ui = this.ui, L = this.compose(budget, kinds), total = L.length; let seen = 0, idle = 0; const dir = Math.PI + rand(-.7, .7); const drop = (m, first) => { const y = first ? dir : rand(TAU); for (let i = 0; i < m && L.length; i++) { const id = L.shift(), p = this.place(first ? 24 : 20, first ? 36 : 32, y); B.after(i * .16, () => { if (!this.over && B.player && B.player.alive) this.spawn(id, { x: p.x, z: p.z, elite: chance(elite) ? pick(Object.keys(AFFIX)) : undefined }); }); seen++; } pend = Math.max(pend, m * .16 + .4); }; let pend = 0;
    this.fight(); ui.warn(label || `第 ${n} 波 · ${total} 台敌机`); B.audio.play('horn', { v: .4 }); yield wait(.7); drop(Math.min(cap, Math.ceil(total * .62)), true);
    yield until(dt => { pend -= dt; const a = live(B); ui.objective('歼灭敌军', `剩余 ${a.length + L.length}`); if (pend <= 0 && L.length && a.length < cap * .5) drop(Math.min(3, L.length)); idle = a.length && a.length < 3 && !L.length ? idle + dt : 0; if (idle > 16) { idle = 0; for (const u of a) if (dist2(u.pos, this.P.pos) > 30) { const q = this.place(16, 24); u.pos.set(q.x, q.y, q.z); enter(u, 'rise'); } } return pend <= 0 && !L.length && !a.length; }); this.calm(); yield wait(.8);
  }
  /** Marked leaders with escorts. */
  *hunt(budget) {
    const B = this.B, ui = this.ui, K = B.sector.foes.filter(k => !['drone', 'medic'].includes(k)), T = []; this.fight(); ui.warn('斩首行动 · 三台指挥机'); yield wait(.7); const a0 = rand(TAU); for (let i = 0; i < 3; i++) { const p = this.place(30, 48, a0 + i * 2.1, .4), u = this.spawn(pick(K), { x: p.x, z: p.z, elite: ['aegis', 'fury', 'mend'][i], hpK: this.sc.hp * 1.35 }); u.mark = '指挥机'; T.push(u); for (const k of this.compose(budget / 3, B.sector.foes)) { const q = B.world.spot(p, 3, 8, 1.6); this.spawn(k, { x: q.x, z: q.z }); } }
    yield until(() => { const n = T.filter(u => u.alive).length; ui.objective('击破带标记的指挥机', `${3 - n} / 3`); return !n; }); this.calm(); ui.warn('指挥机全灭 · 敌军溃散', true); for (const u of live(B)) B.after(rand(.2, 1.4), () => u.alive && B.hurt(u, 9999, { by: this.P, true: true })); yield wait(1.6);
  }
  /** Keep a relay standing for a while. */
  *hold(budget, sec = 48) {
    const B = this.B, ui = this.ui, P = this.P, q = this.place(12, 18, Math.PI, .6), kinds = B.sector.foes; for (const s of B.world.solids.slice()) if (Math.hypot(s.x - q.x, s.z - q.z) < 8) B.world.hurt(s, 1e6, null, null); const p5 = pal(0xc9d3dc, 0x2c3a4a, 0x3f8fe0, 0x6fd0ff, 0x6fd0ff), r = new Struct(B, 'relay', () => towerModel('gen', p5), { name: '中继站', glow: [.4, 1.5, 2.6], hp: 900, rad: 1.8, tall: 5.4 }, { x: q.x, z: q.z, team: 0, yaw: 0 }); r.ally = true; B.add(r); B.allies.push(r); const ring = B.fx.ring(q, 11, Infinity, { style: 1, c0: [.3, 1.1, 1.9], c1: [.08, .3, .55], lift: .2 }); let t = 0, sp = 1, lost = false; r.onDying = () => { lost = true; }; this.fight(); ui.warn('守住中继站'); B.labels.push({ x: q.x, y: q.y + 7.4, z: q.z, text: '中继站', t: sec + 3, c: '#8fd4ff' }); const L = this.compose(budget * 1.5, kinds), gap = sec * .82 / Math.max(1, L.length / 2);
    yield until(dt => { t += dt; sp -= dt; if (sp <= 0 && L.length && t < sec - 5) { sp = gap; const y = rand(TAU); for (let i = 0; i < 2 && L.length; i++) if (live(B).length < 10) { const p = this.place(26, 36, y, .5, q); this.spawn(L.shift(), { x: p.x, z: p.z }); } } if (!lost && dist2(P.pos, q) < 11 && P.alive) { P.en = Math.min(P.enMax, P.en + 9 * dt); r.hp = Math.min(r.max, r.hp + 7 * dt); } ui.objective(lost ? '中继站失守 · 坚持到援军抵达' : `守住中继站 · 装甲 ${Math.round(r.hp / r.max * 100)}%`, `${Math.max(0, Math.ceil(sec - t))} 秒`); return t >= sec; });
    this.calm(); ring.stop(.4); if (!lost) { ui.warn('中继站守住了 · 额外残晶 +60', true); this.salvage += 60; this.B.fx.wall(q, 1.4, 2.4, 26, 1.6, { style: 6, c0: [.6, 1.6, 2.6], c1: [.2, .6, 1.2] }); r.undying = true; } for (const u of live(B)) B.after(rand(.1, 1.2), () => u.alive && B.hurt(u, 9999, { by: P, true: true })); yield wait(2);
  }
  *fort() {
    this.fight(); const B = this.B, ui = this.ui, P = this.P, f = B.sector.fort; const d = Math.hypot(P.pos.x, P.pos.z + 58); if (d < 34) { const a = d > .5 ? yawOf(P.pos.x, P.pos.z + 58) : 0, q = B.world.spot(vec(Math.sin(a) * 40, 0, -58 + Math.cos(a) * 40), 0, 5, 1.6), p0 = P.pos.clone(); B.engine.shock(vec(0, 4, -58), .7, .1, .8); B.tween(.6, k => { P.pos.lerpVectors(p0, q, smooth(k)); P.pos.y = B.world.height(P.pos.x, P.pos.z) + Math.sin(k * Math.PI) * 5; P.vel.set(0, 0, 0); }); }
    const F = B.siege = new Fortress(B, { lv: 1 + (this.sc.hp - 1) * .5, hpK: this.sc.hp, dmgK: this.sc.dmg }); F.guards = false; ui.fort(F, f); B.audio.play('horn', { v: .8, r: .8 }); this.look(vec(0, B.world.height(0, -58) + 4, -58), 2.6, { r: 30, h: 13, a: .5 }); yield wait(2.4); F.guards = true; yield until(() => { ui.objective(F.phase === 1 ? '先打两座护盾塔' : '主堡护盾已破 · 集火主堡', F.phase === 1 ? `${F.gens.filter(g => !g.alive).length} / 2` : `${Math.max(0, Math.round(F.core.hp / F.core.max * 100))}%`); return F.dead; }); this.calm(); for (const u of live(B)) B.after(rand(.6, 2), () => u.alive && B.hurt(u, 9999, { by: P, true: true })); yield wait(3.6); ui.objective('', ''); }
  *ship(id, ally) {
    this.fight(); const B = this.B, ui = this.ui; B.cam.mode = 2; const S = B.siege = new Flagship(B, id, { ally, lv: this.sc.hp, hpK: this.sc.hp, dmgK: this.sc.dmg }); ui.ship(S, SHIPS[id], SHIPS[ally]); yield wait(4); const say = { 1: '打掉舰首和舰尾的护盾发生器', 2: '击毁两台引擎，逼它停船', 3: '反应堆外露 · 集火核心' }; yield until(() => { ui.objective(say[S.phase], `阶段 ${S.phase} / 3`); return S.dead; }); this.calm(); for (const u of live(B)) B.after(rand(.4, 2), () => u.alive && B.hurt(u, 9999, { by: this.P, true: true })); yield wait(5.4); ui.objective('', ''); B.cam.mode = 0;
  }
  bossPlace() { const B = this.B, P = this.P, z = clamp(P.pos.z - 17, -62, 58), x = clamp(P.pos.x, -50, 50), q = B.floor(x, z); for (const s of B.world.solids.slice()) if (Math.hypot(s.x - x, s.z - z) < 11) B.world.hurt(s, 1e6, null, null); return q; }
  *ace(id, o = {}) {
    this.fight(); const B = this.B, ui = this.ui, q = this.bossPlace(), u = spawnAce(B, id, { x: q.x, z: q.z, hpK: this.sc.hp * 1.75, dmgK: this.sc.dmg, lv: 1 + (this.sc.hp - 1) * .4, ...o }); u.frozen = true; B.audio.play('horn', { v: .7 }); B.haz && (B.haz.pause = true); this.P.give('inv', 3.4); this.hush(3.2); yield wait(.95); this.look(vec(q.x, q.y + 2.6, q.z), 2.3, { r: 9.5, h: 1.6, a: .35, fov: 40, on: u }); ui.card(ACES[id], 2.4); yield wait(2.2); u.frozen = false; B.haz && (B.haz.pause = false); yield until(() => { ui.objective(`击破 ${u.def.name}`, `${Math.max(0, Math.ceil(u.hp / u.max * 100))}%`); return !u.alive; }); this.calm(); yield wait(2.4); ui.objective('', ''); return u;
  }
  *duo(id, o = {}) {
    this.fight(); const B = this.B, ui = this.ui, q = this.bossPlace(), D = spawnDuo(B, id, { x: q.x, z: q.z, hpK: this.sc.hp * 1.15, dmgK: this.sc.dmg * .9, lv: 1 + (this.sc.hp - 1) * .4, ...o }); D.a.frozen = D.b.frozen = true; B.audio.play('horn', { v: .9, r: .8 }); B.haz && (B.haz.pause = true); this.P.give('inv', 3.8); this.hush(3.6); yield wait(.95); this.look(vec(q.x, q.y + 2.4, q.z), 2.7, { r: 15, h: 2.2, a: .4, fov: 44 }); ui.duoCard(D.duo, ACES[D.duo.a], ACES[D.duo.b], 2.8); yield wait(2.6); D.a.frozen = D.b.frozen = false; B.haz && (B.haz.pause = false); yield until(() => { const n = [D.a, D.b].filter(u => u.alive).length; ui.objective('击破双王牌', n === 2 ? '两台' : '剩一台'); return !n; }); this.calm(); yield wait(2.6); ui.objective('', '');
  }
  /** Ordinary enemies hold their fire while a card is on screen. */
  hush(sec) { for (const u of live(this.B)) if (!u.boss) u.give('stun', sec); }
  /** Move the camera to something worth seeing; the fight slows but never stops. */
  look(p, sec, { r = 20, h = 8, a = 0, fov = 42, on } = {}) {
    const B = this.B, P = B.player; let t = 0; const y0 = yawOf(P.pos.x - p.x, P.pos.z - p.z), c0 = B.engine.camera.position.clone(), l0 = B.cam.look.clone(), f0 = B.engine.camera.fov; const e = vec(), l = vec(); B.cam.cine = (dt, cam) => { t += dt; const k = clamp(t / sec, 0, 1), w = smooth(clamp(t / .5, 0, 1)) * smooth(clamp((sec - t) / .45, 0, 1)), an = y0 + a * (k - .5) * 2; const q = on ? on.mid() : p; e.set(p.x + Math.sin(an) * r, 0, p.z + Math.cos(an) * r); e.y = Math.max(B.world.height(e.x, e.z) + 1.4, p.y - 1.6 + h); cam.position.lerpVectors(c0, e, w); l.lerpVectors(l0, q, w); cam.lookAt(l); const f = f0 + (fov - f0) * w; cam.fov = f; cam.updateProjectionMatrix(); B.engine.focusSun(l); return t < sec; };
  }
  /** Finishing shot: time slows and the camera swings past the wreck. */
  finish(u) { const B = this.B; B.slow(.16, 1.5); B.engine.flash(.5, 0xfff2dc); if (this.game.profile.set.calm || live(B).some(x => x.boss && x !== u)) return; const p = u.mid(), P = this.P; if (!P || dist2(P.pos, u.pos) > 60) return; let t = 0; const c0 = B.engine.camera.position.clone(), l0 = B.cam.look.clone(), f0 = B.engine.camera.fov, y0 = yawOf(P.pos.x - p.x, P.pos.z - p.z) + .5, e = vec(), l = vec(), T = 1.9; B.cam.cine = (dt, cam) => { t += dt; const w = smooth(clamp(t / .22, 0, 1)) * smooth(clamp((T - t) / .5, 0, 1)), a = y0 + t * .35; e.set(p.x + Math.sin(a) * 11, 0, p.z + Math.cos(a) * 11); e.y = Math.max(B.world.height(e.x, e.z) + 1.4, p.y + 1.2); cam.position.lerpVectors(c0, e, w); l.lerpVectors(l0, p, w); cam.lookAt(l); cam.fov = f0 + (46 - f0) * w; cam.updateProjectionMatrix(); return t < T; }; this.ui.flashText('击破', 'gold', 1.4); }

  *beat(s, n, budget, elite) { const [k, a, b] = s.split(':'); if (k === 'wave') yield* this.wave(n, budget, { elite }); else if (k === 'hunt') yield* this.hunt(budget * .8); else if (k === 'hold') yield* this.hold(budget); else if (k === 'fort') yield* this.fort(); else if (k === 'ship') yield* this.ship(a, b); else if (k === 'ace') yield* this.ace(a); else if (k === 'duo') yield* this.duo(a); if (this.crises.includes('hunter') && n === 1 && k !== 'ace') { const id = pick(['redstar', 'greywolf', 'phantom', 'redguard', 'whiteknight']); this.fight(); this.ui.warn('皇牌增援 · ' + ACES[id].name + '残影'); const q = this.place(16, 22), u = spawnAce(this.B, id, { x: q.x, z: q.z, hpK: .42 * this.sc.hp, dmgK: this.sc.dmg * .8 }); u.haze = u.rig.u.ghost.value = .25; yield until(() => !u.alive); this.calm(); yield wait(1.2); } }
  /** Default ending when the machine is lost. */
  *fallen() { const B = this.B; B.slow(.25, 1.8); B.audio.play('defeat'); this.ui.warn('机体大破'); yield wait(1.6); yield* this.lost(); }
  *lost() { yield* this.report(false); }
  *report(win, extra = {}) { this.collect(); this.B.audio.music(null); this.B.audio.play(win ? 'victory' : 'defeat'); this.ui.objective('', ''); const r = yield* this.ask('result', { win, mode: this.name, score: Math.round(this.score), time: this.time, totals: this.totals, ...extra }); return r; }
}

/* ---------- expedition ---------- */
/** What a taken sector still owes: three improvements on offer (null once one is chosen), the price of the next reroll, and the market's stock. */
function savedDue(d, have, relics) {
  if (!d || typeof d !== 'object') return null; const open = k => has(UPGRADES, k) && (have[k] || 0) < 3, up = [...new Set(list(d.up, open))].slice(0, 3), seen = new Set();
  const shop = list(d.shop, q => { const [k, id] = typeof q?.id === 'string' ? q.id.split(':') : [], ok = !seen.has(q?.id) && (k === 'r' ? has(RELICS, id) && (q.sold || !relics.includes(id)) : k === 'u' ? has(UPGRADES, id) && (q.sold ? !!have[id] : open(id)) : q?.id === 'fix' || q?.id === 'life'); if (ok) seen.add(q.id); return ok; }).slice(0, 5).map(q => ({ id: q.id, sold: !!q.sold }));
  return { up: Array.isArray(d.up) ? (up.length ? up : offers(have)) : null, cost: int(d.cost, 40, 1e6, 40), gain: num(d.gain, 0, 1e6, 0), shop: shop.length ? shop : null };
}
/** A saved expedition, if it can be flown on: the sector has to exist, any other part that makes no sense is replaced by a plain one. */
export function savedRun(r) {
  if (!r || !Number.isInteger(r.i) || !PLAN[r.i]) return null; const have = table(r.have, (k, l) => has(UPGRADES, k) && int(l, 1, 3, 0)), L = r.load, M = list(L?.modules, k => has(MODULES, k)), only = (v, from) => [...new Set(list(v, k => has(from, k)))];
  const relics = only(r.relics, RELICS), ranks = PLAN.slice(0, r.i).map((p, i) => { const q = r.ranks?.[i]; return RANKS.includes(q?.rank) ? { ...like({ s: 0, a: 0, b: 0, c: 0, time: 0 }, q), rank: q.rank, id: p.id } : null; });
  return { i: r.i, have, relics, brought: Array.isArray(r.brought) ? only(r.brought, RELICS) : null, due: ranks[r.i - 1] ? savedDue(r.due, have, relics) : null, crises: only(r.crises, CRISES), salvage: num(r.salvage, 0, 1e9), score: num(r.score, 0, 1e12), lives: int(r.lives, 0, 9, 2), hpK: num(r.hpK, .01, 1, 1), fury: num(r.fury, 0, 100, 0), time: num(r.time, 0, 1e9), totals: like(TOTALS, r.totals), diff: int(r.diff, 0, DIFFS.length - 1, 1), ranks, load: has(MECH, L?.mech) && M.length === 2 && M[0] !== M[1] ? { mech: L.mech, paint: savedLivery(L.paint), modules: M } : null };
}
const LAST = 8;
export class Expedition extends Mode {
  constructor(game, o = {}) {
    super(game, o); this.name = 'expedition'; this.crises = o.crises || []; this.lives = this.crises.includes('oath') ? 0 : 2; this.i = 0; this.ranks = []; this.due = null; this.brought = (o.relics || []).slice(); const s = savedRun(o.resume), al = game.profile.altar;
    if (s) { Object.assign(this, s, { diff: DIFFS[s.diff], load: undefined, brought: s.brought || (al && s.relics.includes(al) ? [al] : []) }); this.o.load = s.load; } this.mul = this.diff.k * (1 + this.crises.reduce((a, k) => a + CRISES[k].k, 0)); this.o.load ||= game.loadout();
  }
  /** Store the run as a copy of its own, so that nothing picked up later slips into it without its price. */
  save() { const g = this.game, t = {}; for (const k of ['i', 'have', 'relics', 'brought', 'due', 'salvage', 'score', 'lives', 'hpK', 'fury', 'crises', 'time', 'totals', 'ranks']) t[k] = this[k]; g.profile.run = savedRun({ ...t, load: this.o.load, diff: DIFFS.indexOf(this.diff) }); g.profile.lost = false; g.saveProfile(); }
  /** What "once more" starts from: the contracts, the altar relic, the machine and the difficulty this run was begun with. */
  fresh() { return { crises: this.crises.slice(), relics: this.brought.slice(), diff: DIFFS.indexOf(this.diff), same: this.o.load }; }
  /** The ninth sector opens. */
  get deep() { return this.crises.length >= 4 && synergies(this.have).length >= 2; }
  *run() {
    if (!this.i && !this.due && !Object.keys(this.have).length) yield* this.pickUpgrade('出征前先带一件', { reroll: 0 });
    for (;;) { if (this.due) yield* this.rest(); const i = this.i, S = PLAN[i]; if (!S || (i === LAST && !this.deep)) break; if (i === LAST && !this.told) { this.told = true; yield* this.ask('gate', { crises: this.crises.length, syn: synergies(this.have) }); } this.save(); yield* this.sector(S, i); this.ui.warn(`${SECTOR[S.id].name} 已夺回`, true); this.B.audio.play('victory'); yield wait(1.8); if (!this.due) break; }
    const p = this.game.profile, hidden = this.i > LAST; if (p.run) { p.run = null; this.game.saveProfile(); } yield* this.report(true, { title: hidden ? '终焉深渊已攻破' : '远征完成', ranks: this.ranks, have: this.have, relics: this.relics, syn: synergies(this.have), crises: this.crises, hidden });
  }
  *sector(S, i) {
    this.sc = { hp: 1 + i * .25 + i * i * .022, dmg: 1 + i * .14 + i * i * .004, sp: 1 + i * .025 }; const t0 = this.time, at = WEATHER_AT[S.id], wx = i && at.length && chance(.55) ? pick(at) : null; yield* this.deploy(S.id, { wx, rate: 1 + i * .06, sub: `第 ${i + 1} 战区` }); let n = 0;
    for (const b of S.beats) { this.final = ++n < S.beats.length ? null : () => this.won(S, i, t0); yield* this.beat(b, n, 11 + i * 2.5 + n * 3.6, .04 + i * .04); } if (this.final) this.calm(); if (this.due) { this.carry(); this.save(); /* what was mended while the wreck burned counts too */ }
  }
  /** The last opponent has fallen: from this moment the sector counts, with everything it pays. A page closed a second later loses nothing. */
  won(S, i, t0) {
    const g = this.game, s = this.B.stats, best = g.profile.best, G = grade({ time: this.time - t0, par: 150 + S.beats.length * 34, taken: s.taken || 0, hp: this.P.max, parry: s.parry, perfect: s.perfect, want: 6 }), gain = Math.round((70 + i * 18 + RANKS.indexOf(G.rank) * 14) * this.mul), over = i >= LAST || (i === LAST - 1 && !this.deep); this.ranks[i] = { ...G, id: S.id, time: this.time - t0 }; best.sector = Math.max(best.sector || 0, i + 1); this.salvage += gain; this.score += (900 + i * 250) * this.mul; g.event('sector', { i, id: S.id, rank: G.rank, mode: this }); this.collect(); this.i = i + 1;
    if (over) { g.profile.run = null; g.event('expedition', { mode: this, hidden: i >= LAST, crises: this.crises.length }); g.saveProfile(); } else { this.due = { up: offers(this.have), cost: 40, gain, shop: null }; this.carry(); this.save(); }
  }
  /** Armour and fury the next sector starts with. */
  carry() { const P = this.P; this.fury = Math.min(100, P.fury); this.hpK = clamp(P.hp / P.max + (this.crises.includes('oath') ? 0 : .45), .01, 1); }
  /** What the last sector owes: one of three improvements, after the third and the sixth also the market. Every answer is stored at once, and a page closed here comes back to the same offers. */
  *rest() {
    const D = this.due, i = this.i - 1, v = this.ranks[i]; if (D.up) { yield* this.pickUpgrade(`${SECTOR[PLAN[i].id].name} · 评级 ${v.rank}`, { gain: D.gain, rank: v }, D); D.up = null; if (i !== 2 && i !== 5) this.due = null; else D.shop = this.stock(); this.save(); }
    if (this.due) { D.shop ||= this.stock(); yield* this.market(D); this.due = null; this.save(); }
  }
  /** Choose one of three; a reroll costs salvage. `D` holds what is on offer. */
  *pickUpgrade(title, o = {}, D = { up: offers(this.have), cost: 40 }) {
    for (let again = false; D.up.length; again = true) {
      const items = D.up.map(k => { const u = UPGRADES[k], l = (this.have[k] || 0) + 1, sy = Object.values(SYNERGY).filter(s => s.need.includes(k) && !this.have[k] && s.need.every(q => q === k || this.have[q])); return { id: k, n: u.n, lv: l, icon: u.icon, tag: u.kind === 'chip' ? '芯片' : '舰队', d: u.d[l - 1], syn: sy.map(s => s.n) }; }); const r = yield* this.ask('choose', { title, items, salvage: this.salvage, reroll: o.reroll === 0 ? null : { cost: D.cost, ok: this.salvage >= D.cost }, gain: o.gain, rank: o.rank, have: this.have, relics: this.relics, again });
      if (r === 'reroll') { this.salvage -= D.cost; D.cost += 25; D.up = offers(this.have); this.save(); continue; } const had = synergies(this.have); this.have[r] = (this.have[r] || 0) + 1; for (const k of synergies(this.have)) if (!had.includes(k)) { this.ui.toast('协同激活 · ' + SYNERGY[k].n); this.game.event('synergy', { id: k }); } return;
    }
  }
  /** Two relics, a repair, a spare frame and an upgrade. */
  stock() { return [...shuffle(Object.keys(RELICS).filter(k => !this.relics.includes(k))).slice(0, 2).map(k => 'r:' + k), 'fix', 'life', ...offers(this.have, 1).map(k => 'u:' + k)].map(id => ({ id, sold: false })); }
  ware(q) { const k = q.id.slice(2); if (q.id === 'fix') return { n: '船坞大修', d: '装甲恢复到满值', cost: 90, tag: '维修', icon: 'heal' }; if (q.id === 'life') return { n: '备用机体', d: '多一台备用机', cost: 180, tag: '备用', icon: 'mech' }; if (q.id[0] === 'r') return { n: RELICS[k].n, d: RELICS[k].d, cost: RELICS[k].cost, tag: '遗物', icon: 'relic' }; const l = (this.have[k] || 0) + (q.sold ? 0 : 1); return { n: UPGRADES[k].n, d: UPGRADES[k].d[l - 1], lv: l, cost: 90 + l * 40, tag: '强化', icon: UPGRADES[k].icon }; }
  *market(D = { shop: this.stock() }) {
    for (let again = false; ; again = true) {
      const items = D.shop.map(q => ({ ...q, ...this.ware(q) })); for (const s of items) s.ok = !s.sold && this.salvage >= s.cost && !(s.id === 'life' && this.crises.includes('oath')); const r = yield* this.ask('market', { salvage: this.salvage, items, relics: this.relics, again }); if (!r) return; const s = items.find(x => x.id === r), k = r.slice(2); if (!s || !s.ok) continue;
      this.salvage -= s.cost; D.shop.find(x => x.id === r).sold = true; if (r === 'fix') this.hpK = 1; else if (r === 'life') this.lives++; else if (r[0] === 'r') { this.relics.push(k); this.game.event('relic', { id: k, n: this.relics.length }); if (this.relics.length === 3) this.ui.toast('遗物共鸣 · ' + ECLIPSE.n); } else this.have[k] = (this.have[k] || 0) + 1; this.save(); this.B.audio.play('pickup');
    }
  }
  /** The wreck counts at once: before any question the spare is used up, or, with none left, the run is over. */
  *fallen() { this.wreck(); yield* super.fallen(); }
  wreck() { this.collect(); this.spare = this.lives > 0; if (this.spare) { this.lives--; this.hpK = 1; this.save(); } else { this.game.profile.run = null; this.game.saveProfile(); } }
  *lost() { if (this.spare) { const r = yield* this.ask('spare', { lives: this.lives + 1 }); if (r) { /* the same sector from its start, with a fresh machine */ this.flow = new Flow(this.run()); yield () => false; } } this.game.profile.run = null; this.game.event('fallen', { mode: this }); this.game.saveProfile(); yield* this.report(false, { title: `倒在第 ${this.i + 1} 战区`, ranks: this.ranks, have: this.have, relics: this.relics, syn: synergies(this.have), crises: this.crises }); }
}

/* ---------- single sortie ---------- */
export class Sortie extends Mode {
  constructor(game, o) { super(game, o); this.name = 'sortie'; }
  *run() { const S = PLAN.find(p => p.id === this.o.sector), i = this.o.lv ?? PLAN.indexOf(S); this.sc = { hp: 1 + i * .1, dmg: 1 + i * .05, sp: 1 }; this.have = { ...(this.o.have || {}) }; const P = yield* this.deploy(S.id, { wx: this.o.wx, sub: '单场作战' }); let n = 0; for (const b of S.beats) { n++; yield* this.beat(b, n, 11 + n * 3.6, .08); } const s = this.B.stats, G = grade({ time: this.time, par: 150 + S.beats.length * 34, taken: s.taken || 0, hp: P.max, parry: s.parry, perfect: s.perfect, want: 6 }); this.game.event('sortie', { id: S.id, rank: G.rank, mode: this }); this.game.saveProfile(); yield* this.report(true, { title: `${SECTOR[S.id].name} 已夺回`, rank: G }); }
}

/* ---------- boss rush ---------- */
export const RUSH = [{ s: 'redsand', pool: ['redstar', 'greywolf'], par: 60 }, { s: 'summit', pool: ['whiteknight', 'phantom', 'redguard', 'thunderdom'], par: 70 }, { s: 'rift', duo: ['wasteland', 'hunters'], par: 95 }, { s: 'zero', duo: ['throne', 'ironhorse'], par: 110 }, { s: 'abyss', duo: ['secret'], par: 130, hidden: true }];
export class Rush extends Mode {
  constructor(game, o) { super(game, o); this.name = 'rush'; this.ranks = []; }
  *run() {
    let pts = 0; for (let i = 0; i < RUSH.length; i++) { const R = RUSH[i]; if (R.hidden && pts / i < 74) break; if (R.hidden) this.ui.toast('评级达到 S · 隐藏回合开启'); this.i = i; this.sc = { hp: .92 + i * .1, dmg: 1 + i * .06, sp: 1 }; this.collect(); const t0 = this.time, P = yield* this.deploy(R.s, { hazard: i > 1, sub: R.hidden ? '隐藏回合' : `第 ${i + 1} 回合` }); if (R.duo) yield* this.duo(pick(R.duo)); else yield* this.ace(pick(R.pool)); const s = this.B.stats, G = grade({ time: this.time - t0 - 6, par: R.par, taken: s.taken || 0, hp: P.max, parry: s.parry, perfect: s.perfect, want: R.duo ? 5 : 3 }); this.ranks.push({ ...G, id: R.s, time: this.time - t0 }); pts += G.s; this.hpK = clamp(this.P.hp / this.P.max + .4, 0, 1); this.fury = this.P.fury; this.ui.grade(G); yield wait(2.6); }
    const av = pts / this.ranks.length, rank = av >= 88 ? 'S+' : av >= 74 ? 'S' : av >= 56 ? 'A' : av >= 36 ? 'B' : 'C', hidden = this.ranks.length === RUSH.length; this.score += pts * 100; const b = this.game.profile.best; if (!b.rush || pts > b.rush.pts) b.rush = { rank, pts: Math.round(pts), time: this.time, hidden }; this.game.event('rush', { rank, hidden, mode: this }); this.game.saveProfile(); yield* this.report(true, { title: hidden ? '双皇伏诛' : '连战完成', rank: { rank, s: Math.round(av) }, ranks: this.ranks });
  }
  *lost() { this.game.event('fallen', { mode: this }); yield* this.report(false, { title: `止步第 ${this.i + 1} 回合`, ranks: this.ranks }); }
}

/* ---------- the abyss ---------- */
export class Abyss extends Expedition {
  constructor(game, o) { super(game, { ...o, resume: null }); this.name = 'abyss'; this.lives = 0; this.crises = []; this.mul = this.diff.k; this.layer = 0; }
  save() {} /* a dive is never stored, and it must leave a stored expedition alone */
  wreck() {}
  *run() {
    const g = this.game; let prev = ''; yield* this.pickUpgrade('下潜之前先带一件', { reroll: 0 }); for (this.layer = 1; ; this.layer++) { const n = this.layer, S = pick(SECTORS.filter(s => s.id !== prev && (n > 4 || !s.secret))), at = WEATHER_AT[S.id]; prev = S.id; this.sc = { hp: 1 + n * .22 + n * n * .014, dmg: 1 + n * .13 + n * n * .004, sp: 1 + Math.min(.3, n * .015) }; const boss = n % 3 === 0; const P = yield* this.deploy(S.id, { wx: at.length && chance(.6) ? pick(at) : null, rate: 1 + n * .05, sub: boss ? `第 ${n} 层 · 双王牌` : `第 ${n} 层` }); void P; if (boss) yield* this.duo(DUOS[(n / 3 - 1) % DUOS.length].id); else { const cap = 9 + Math.min(5, n >> 1); yield* this.wave(1, 14 + n * 3, { elite: .08 + n * .035, cap }); if (n > 1) yield* (chance(.4) ? this.hunt(12 + n * 1.6) : this.wave(2, 16 + n * 3.3, { elite: .12 + n * .035, cap: cap + 1 })); if (n % 3 === 2) yield* this.fort(); }
      this.hpK = clamp(this.P.hp / this.P.max + (boss ? .32 : .16), 0, 1); this.fury = this.P.fury; this.score += 600 * n; this.salvage += Math.round((40 + n * 9) * this.mul); const b = g.profile.best; if (!b.abyss || n > b.abyss) b.abyss = n; g.event('abyss', { layer: n, mode: this }); g.saveProfile(); this.ui.warn(`第 ${n} 层突破`, true); yield wait(1.6); yield* this.pickUpgrade(`第 ${n} 层突破`, { gain: Math.round((40 + n * 9) * this.mul) }); if (n % 5 === 0) yield* this.market(); }
  }
  *lost() { this.game.event('fallen', { mode: this }); this.game.saveProfile(); yield* this.report(false, { title: `深渊第 ${this.layer} 层`, layer: this.layer, best: this.game.profile.best.abyss || 0, have: this.have, relics: this.relics, syn: synergies(this.have) }); }
}

/* ---------- arena: any machine against any machine ---------- */
export class Arena extends Mode {
  constructor(game, o) { super(game, o); this.name = 'arena'; this.safe = true; this.win = [0, 0]; }
  *run() {
    const B = this.B, ui = this.ui, foe = MECHS.find(m => m.id === this.o.foe) || pick(MECHS); for (let r = 1; this.win[0] < 2 && this.win[1] < 2; r++) { this.hpK = 1; this.fury = 0; const P = yield* this.deploy(this.o.sector || 'summit', { hazard: false, sub: `第 ${r} 局`, at: [0, 18] }); P.hp = P.max *= 2; const q = this.bossPlace(); const mods = foldMods({}); mods.hp = 2 * (this.o.hp || 1); mods.dmg = .42 * (this.o.dmg || 1); const u = new Player(B, foe.id, { team: 1, x: q.x, z: q.z, yaw: 0, paint: this.o.paint || 'ace', modules: ['autoaim', pick(['airblink', 'blink', 'scatter', 'risingspiral'])], mods }); u.boss = true; u.poise = 1e9; u.name = foe.n || foe.name; u.rival = true; B.add(u); B.boss = u; enter(u, 'drop'); autopilot(u, { lv: this.o.lv ?? .7 }); u.frozen = true; yield wait(1.1); ui.card({ id: foe.id, code: foe.code, name: foe.name, title: '对练对手', line: foe.desc }, 1.8); this.look(vec(q.x, q.y + 2.4, q.z), 1.8, { r: 9, h: 1.6, a: .3, fov: 40, on: u }); yield wait(1.8); u.frozen = false; ui.warn('开战'); const t0 = this.time; yield until(() => { ui.objective(`${this.win[0]} : ${this.win[1]}`, `第 ${r} 局`); return !u.alive || !P.alive; }); const w = P.alive ? 0 : 1; w || this.calm(); const s = B.stats; /* a round won pays for how it was fought, a round lost for the armour taken off the other side */ this.score += w ? u.alive ? 500 * (1 - u.hp / u.max) : 0 : 10 * grade({ time: this.time - t0, par: 40, taken: s.taken || 0, hp: P.max, parry: s.parry, perfect: s.perfect }).s; this.win[w]++; ui.warn(w ? '这局输了' : '这局拿下', !w); yield wait(2.6); }
    const win = this.win[0] > this.win[1]; this.game.event('arena', { win, foe: foe.id, mode: this }); this.game.saveProfile(); yield* this.report(win, { title: win ? '对练获胜' : '对练落败', sub: `${this.win[0]} : ${this.win[1]}` });
  }
}

/* ---------- training range ---------- */
export class Range extends Mode {
  constructor(game, o) { super(game, o); this.name = 'range'; this.safe = true; this.opt = { god: true, en: true, cd: false, dummy: true }; this.dps = { t: 0, v: 0, sum: 0, log: [] }; }
  *run() { const B = this.B; yield* this.deploy(this.o.sector || 'redsand', { hazard: false, sub: '训练场' }); this.quiet = true; B.audio.music('menu', 1); for (let i = 0; i < 3; i++) this.add('dummy', i); this.ui.range(this); yield () => false; }
  add(id, i = randInt(0, 4)) { const B = this.B, P = this.P, a = P.aim + (i - 1) * .32, q = B.world.spot(vec(P.pos.x + Math.sin(a) * 15, 0, P.pos.z + Math.cos(a) * 15), 0, 6, 1.6); if (id === 'dummy') { const u = spawnFoe(B, 'warden', { x: q.x, z: q.z, hpK: 60, enter: 'rise' }); u.guard = false; u.think = () => { u.want.set(0, 0, 0); u.push.multiplyScalar(.8); u.hp = Math.min(u.max, u.hp + u.max * .01); }; u.dummy = true; return u; } if (ACES[id]) return spawnAce(B, id, { x: q.x, z: q.z }); return spawnFoe(B, id, { x: q.x, z: q.z }); }
  wipe() { for (const u of this.B.T[1].slice()) if (u.alive) { u.onDying = null; this.B.kill(u, null); } }
  tick(dt) { const P = this.P, s = this.B.stats, D = this.dps; if (!P) return; if (!P.alive) { const q = P.pos.clone(); P.gone || this.B._retire(P); this.B.units = this.B.units.filter(u => u !== P); this.hpK = 1; this.build(q.x, q.z); return; } if (this.opt.god) P.hp = Math.min(P.max, P.hp + P.max * dt); P.undying = this.opt.god; P.freeEn = this.opt.en; if (this.opt.en) P.en = P.enMax; P.noCD = this.opt.cd; D.t += dt; const v = s.dealt || 0; if (D.t > .25) { D.log.push(v - D.sum); D.sum = v; D.t = 0; if (D.log.length > 20) D.log.shift(); D.v = D.log.reduce((a, b) => a + b, 0) / (D.log.length * .25); } this.ui.objective('每秒伤害', String(Math.round(D.v))); }
}

/* ---------- a fight that plays itself behind the title ---------- */
export class Demo extends Mode {
  constructor(game, o) { super(game, o); this.name = 'demo'; this.safe = true; this.quiet = true; }
  stop() { super.stop(); this.ui.veil && this.ui.veil(false); this.B.engine.camera.clearViewOffset(); }
  *run() { const B = this.B, veil = on => this.ui.veil && this.ui.veil(on); for (let n = 0; ; n++) { if (n) { veil(true); yield wait(.45); } const id = pick(['redsand', 'aurora', 'summit', 'debris', 'rift', 'zero']); B.cam.mode = 0; B.load(id); veil(false); B.taken = .25; const m = pick(MECHS); this.o.load = { mech: m.id, paint: 'factory', modules: ['autoaim', pick(['meteors', 'thousand', 'sevenswords', 'spiralcannon'])] }; const P = this.build(0, 20); P.fury = 60; autopilot(P, { lv: .8 }); const c = vec(P.pos.x, 0, P.pos.z); let a = rand(TAU); B.cam.cine = (dt, cam) => { const t = P.lock && P.lock.alive ? P.lock.pos : P.pos; c.x = damp(c.x, P.pos.x * .6 + t.x * .4, 1.6, dt); c.z = damp(c.z, P.pos.z * .6 + t.z * .4, 1.6, dt); a += dt * .07; const e = vec(c.x + Math.sin(a) * 21, 0, c.z + Math.cos(a) * 21); e.y = Math.max(B.world.height(e.x, e.z) + 3, B.world.height(c.x, c.z) + 9.5); const L0 = vec(c.x, B.world.height(c.x, c.z) + 3, c.z), hit = B.world.ray(L0, e, .9); if (hit) { a += dt * .7; e.y += 7 * (1 - hit.t); } cam.position.lerp(e, 1 - Math.exp(-3 * dt)); if (cam.position.distanceTo(e) > 40) cam.position.copy(e); cam.lookAt(c.x, B.world.height(c.x, c.z) + 1.5, c.z); if (Math.abs(cam.fov - 44) > .1) { cam.fov = 44; cam.updateProjectionMatrix(); } const E = B.engine; if (!this.game.menu || this.game.menu.page === 'title') { cam.setViewOffset(E.w, E.h, -Math.round(E.w * .17), 0, E.w, E.h); } else if (cam.view) cam.clearViewOffset(); E.focusSun(vec(c.x, B.world.height(c.x, c.z), c.z)); return true; }; const T = 46; let sp = 0; yield until(dt => { sp -= dt; if (sp <= 0 && live(B).length < 5) { sp = 2.4; const k = pick(B.sector.foes), q = this.place(14, 24); spawnFoe(B, k, { x: q.x, z: q.z, dmgK: .4 }); } return !P.alive; }, T); yield wait(.4); this.ui.fade && this.ui.fade(); yield wait(.5); } }
}
void sc; void SHIPS; void TAU;
