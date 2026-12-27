// Battlefield hazards (one per sector) and four weathers that can be laid over any sector.
import * as THREE from 'three';
import { vec, dirOf, P, SWARM, sc, mixW } from './battle.js';
import { ahead } from './ai.js';
import { lane } from './aces.js';
import { marker, Props, N } from './skillkit.js';
import { G } from '../shared/core/materials.js';
import { rand, randInt, pick, chance, clamp, damp, lerp, dist2, yawOf, TAU } from '../shared/core/util.js';

const RED = [2.7, .34, .16], SAFE = [.3, 2.2, 1.0], GOLD = [2.6, 1.8, .5], UP = vec(0, 1, 0), DOWN = vec(0, -1, 0);
const say = (B, id, text, sec = 2.6) => { B.hooks.hazard && B.hooks.hazard(id, text, sec); };
const label = (B, p, text, t, c = '#7dffc0') => B.labels.push({ x: p.x, y: p.y + 2.4, z: p.z, text, t, c });
const field = B => B.units.filter(u => u.alive && !u.phantom && !u.structure);
const alt = (B, u) => u.pos.y - B.world.height(u.pos.x, u.pos.z);
const inside = (B, x, z, k = 3) => { const R = B.world.radius - k, d = Math.hypot(x, z); return d > R ? B.floor(x / d * R, z / d * R) : B.floor(x, z); };

/** Two bright kerbs that follow the terrain; brightest where a sweep begins. */
function kerbs(B, a, d, L, W, T, c = RED) { for (const s of [-1, 1]) { const r = B.fx.ribbons.make({ color: c, width: .17, life: 40, step: .1 }); if (!r) continue; for (let i = 29; i >= 0; i--) { const x = a.x + d.x * L * i / 29 + d.z * W * s, z = a.z + d.z * L * i / 29 - d.x * W * s; B.fx.ribbons.push(r, vec(x, B.world.height(x, z) + .35, z)); } B.after(T, () => { r.life = .3; for (const p of r.pts) p.t = 0; B.fx.ribbons.end(r); }); } }

/** Something heavy drops onto q after T seconds and goes off for everyone standing there. */
function fall(B, q, T, { prop = 'shell', size = 1.6, from = vec(12, 48, -12), r = 3.6, dmg = 28, kind = 'he', c = [2.6, 1.2, .3], tint, mark = RED, width = .4, spin = 0, crater = .4, snd = 'mortar', fire = 0, ease = .65, onEnd } = {}) {
  marker(B, q, r, T, mark); const h = B.props.take(prop), a = q.clone().add(from), d = q.clone().sub(a).normalize(), T0 = Math.min(T, .9); h.s = .01; h.p.copy(a); if (tint) h.c = tint; let rb = null, ang = rand(TAU);
  B.after(T - T0, () => { if (h.dead) return; h.s = size; rb = width ? B.fx.ribbons.make({ color: c, width, life: .35, step: 1 }) : null; B.audio.play(snd, { p: q, v: .5, r: rand(.9, 1.1) }); B.tween(T0, (k, dt) => { ang += spin * dt; h.p.lerpVectors(a, q, (1 - ease) * k + ease * k * k); Props.aim(h.q, d, ang); rb && B.fx.ribbons.push(rb, h.p); if (fire && chance(.8)) { B.ps.smoke(h.p, 1, { r: size * .4, up: 1.5, life: 1.1, s0: size * .8, s1: size * 2.4, c0: B.ps.dustCol, op: .34, heat: 2.4 * fire }); B.ps.motes(h.p, 2, { r: size * .6, h: size, up: 2, life: .7, size: .22, c0: [3, 1.4, .4], c1: [1.2, .2, .03], cell: P.ember }); } }, () => { h.free(); rb && B.fx.ribbons.end(rb); B.blast(q.clone().add(vec(0, .5, 0)), r, dmg, null, { kind, all: true, by: null, c, crater, push: 14, up: 5 }); onEnd && onEnd(q); }); });
}

/* Each factory returns { update(dt), stop() }. q: { rate, dmg } grows with the expedition. */
const HAZ = {
  /** 赤砂: three ranging salvos, and a magnetic dust storm that scatters fire below the ridge line. */
  barrage(B, q) {
    let t = 9, s = 24, on = 0, k = 0, sn = null; const base = G.uFog.value.x; let mean = 0, n = 0; for (let x = -60; x <= 60; x += 12) for (let z = -60; z <= 60; z += 12) { mean += B.world.height(x, z); n++; } mean /= n;
    return { update(dt) {
      const p = B.player; if (!p || !p.alive) return; t -= dt; s -= dt; if (on > 0) on -= dt; k = damp(k, on > 0 ? 1 : 0, 1.4, dt); B.scatter = .075 * k; B.stormY = mean + 1.9; G.uFog.value.x = base * (1 + 1.9 * k); if (sn) sn.set(.7 * k);
      if (t <= 0) { t = rand(13, 18) / q.rate; say(B, 'barrage', '炮群锁定：三轮齐射，别停在原地'); B.audio.play('lock', { v: .8 }); for (let i = 0; i < 3; i++) B.after(.2 + i * .95, () => { if (p.alive) fall(B, ahead(B, p, 1.3, [.1, .7, 1.1][i]), 1.3, { r: 4.4, dmg: 32 * q.dmg, size: 2.2, from: vec(20, 50, 16), kind: 'he' }); }); }
      if (s <= 0) { s = rand(34, 44); on = 10; say(B, 'storm', '强磁尘暴：低处射击会散开，抢占高台', 3.2); sn ||= B.audio.loop('wind', 0); B.audio.play('warn', { v: .6 }); }
      if (k > .05) { const f = B.cam.f; for (let i = N(B, 3); i--;) { const x = f.x - 34 + rand(20), z = f.z + rand(-30, 24), y = B.world.height(x, z) + rand(.2, 6); B.ps.put(x, y, z, rand(24, 34), rand(-.5, 1.2), rand(2, 7), 2.4, rand(3, 5), rand(7, 11), .1, 0, B.ps.dustCol, sc(B.ps.dustCol, .8), pick([P.smokeA, P.smokeB, P.smokeC]), 0, .16 * k, 1); } for (let i = N(B, 5); i--;) B.ps.put(f.x - 30 + rand(40), f.y + rand(.3, 7), f.z + rand(-26, 22), rand(36, 50), rand(-2, 2), rand(3, 9), .9, .07, .05, 0, 0, [1.3, 1.0, .7], [.7, .5, .3], P.dot, 2.4, .8); }
    }, stop() { B.scatter = 0; G.uFog.value.x = base; sn && sn.stop(); } };
  },
  /** 溶洞: falling stone stays behind as new cover. */
  rockfall(B, q) {
    let t = 10, made = 0;
    return { update(dt) { const p = B.player; t -= dt; if (t > 0 || !p || !p.alive) return; t = rand(12, 16) / q.rate; say(B, 'rockfall', '穹顶松动：落石会变成新的掩体'); B.audio.play('rock', { v: .8, r: .6 }); B.shake(.25); const n = 5 + randInt(0, 2); for (let i = 0; i < 12; i++) { const f = inside(B, p.pos.x + rand(-18, 18), p.pos.z + rand(-16, 12)); B.ps.dust(vec(f.x, f.y + 13, f.z), 2, { r: 1, out: 1, up: -5, life: 1.4, op: .3 }); }
      for (let i = 0; i < n; i++) B.after(.2 + i * .28, () => { const o = i % 3 === 0 ? ahead(B, p, 1.3, .7) : inside(B, p.pos.x + rand(-15, 15), p.pos.z + rand(-13, 11)); fall(B, o, 1.35, { prop: 'stalactite', size: rand(1.5, 2.1), from: vec(rand(-1, 1), 24, rand(-1, 1)), r: 3.2, dmg: 30 * q.dmg, kind: 'dirt', width: 0, crater: .2, snd: 'swingheavy', ease: .95, onEnd: g => { B.world.chunks(g, 9, .45, 9); if (made < 12 && field(B).every(u => dist2(u.pos, g) > u.r + 1.2)) { const r = rand(1.3, 2.0), s = B.world.put('rk' + randInt(0, 2), g.x, g.z, { r, h: r * rand(1.4, 2.1), rot: rand(TAU), hp: 130, sink: .4 }); if (s) made++; } } }); }); } };
  },
  /** 残骸: the orbital cannon burns a 14 m corridor; big wrecks throw a safe shadow. */
  orbital(B, q) {
    let t = 13;
    return { update(dt) {
      const p = B.player; t -= dt; if (t > 0 || !p || !p.alive) return; t = rand(20, 26) / q.rate; const yaw = rand(TAU), d = dirOf(yaw), o = p.pos.clone(), L = 92, W = 7, T = 2.6, D = 2.4, a = vec(o.x - d.x * L * .5, 0, o.z - d.z * L * .5); say(B, 'orbital', '轨道巨炮扫射：躲到残骸背后', 3); B.audio.play('alarm', { v: .8 }); lane(B, a, yaw, L, W * 1.4, T + .2); kerbs(B, a, d, L, W, T + D * .5);
      const safe = B.world.solids.filter(s => { const x = s.x - o.x, z = s.z - o.z, f = x * d.x + z * d.z, l = Math.abs(x * d.z - z * d.x); return s.r > 1.7 && s.h > 3 && l < W + 1 && Math.abs(f) < L * .5; }).slice(0, 7).map(s => { const c = B.floor(s.x + d.x * (s.r + 2.5), s.z + d.z * (s.r + 2.5)); B.fx.ring(c, 2.8, T + D, { style: 1, c0: SAFE, c1: sc(SAFE, .4), lift: .3 }); B.fx.wall(c, 2.4, 2.6, 3.4, T + D, { style: 6, c0: sc(SAFE, .5), c1: sc(SAFE, .2) }); label(B, c, '安全', T + D); return { s, c }; });
      B.after(T, () => { const hit = new Set(), top = vec(), c0 = mixW([1.0, 1.7, 2.7], .5), c1 = [.7, 1.4, 2.6]; const b = B.fx.beam(vec(a.x, 60, a.z), DOWN, 70, 4.2, D + .1, { style: 2, strands: 2, c0: sc(c0, .8), c1: sc(c1, .8) }), w = B.fx.wall(vec(a.x, 0, a.z), W * .8, W * 1.1, 5, D + .1, { style: 1, c0: B.ps.dustCol, c1: sc(B.ps.dustCol, .6) }); B.audio.play('bigbeam', { r: .6, v: 1.3 }); let last = 0;
        B.tween(D, k => { const f = L * k, x = a.x + d.x * f, z = a.z + d.z * f, y = B.world.height(x, z); top.set(x - d.x * 16, y + 62, z - d.z * 16); const e = vec(x, y, z).sub(top), n = e.length(); b.set(top, e.normalize(), n + 2, 4.4); w.mesh.position.set(x, y - .2, z); B.shake(.05); B.ps.sparks(vec(x + rand(-W, W), y + .3, z + rand(-W, W)), 5, { dir: UP, spread: .8, speed: 22, life: .6, size: .12, c0: c0, c1: c1 }); if (f - last > 7) { last = f; B.world.stamp(x, z, W * 1.05, 1, 1); B.world.stamp(x, z, W * 1.1, 0, .8); B.engine.pulse(vec(x, y + 4, z), 0x9fd0ff, 160, 30, .2); }
          for (const u of field(B)) { if (hit.has(u)) continue; const dx = u.pos.x - o.x, dz = u.pos.z - o.z, uf = dx * d.x + dz * d.z + L * .5, l = dx * d.z - dz * d.x; if (Math.abs(l) > W + u.r * .5 || Math.abs(uf - f) > 4.5) continue; if (safe.some(({ s, c }) => dist2(u.pos, c) < 3.4 || (!s.dead && dist2(u.pos, s) < s.r + 2.2 && uf > (s.x - o.x) * d.x + (s.z - o.z) * d.z + L * .5))) continue; hit.add(u); B.hurt(u, 78 * q.dmg, { dir: d, type: 'beam', red: true, push: 16, up: 5, stun: u.team ? 1.2 : .3 }); }
          for (const s of B.world.solids.slice()) { const m = s.orb !== t && Math.abs((s.x - o.x) * d.x + (s.z - o.z) * d.z + L * .5 - f) < 3 && Math.abs((s.x - o.x) * d.z - (s.z - o.z) * d.x) < W; if (m) { s.orb = t; B.world.hurt(s, s.r > 1.7 ? 90 : 400, null, d); } } }); });
    } };
  },
  /** 绯陨: slanting meteors leave resonance crystals that feed fury. */
  meteors(B, q) {
    let t = 8; const own = []; const ring = o => { const p = vec(o.p.x, B.world.height(o.p.x, o.p.z), o.p.z); own.push({ o, p, r: B.fx.ring(p, 4.6, Infinity, { style: 1, c0: [.3, 1.9, .9], c1: [.1, .8, .4], lift: .2 }) }); }; for (const o of B.things) if (o.id === 'crystal') ring(o);
    return { update(dt) {
      const p = B.player; for (let i = own.length - 1; i >= 0; i--) { const c = own[i]; if (c.o.dead) { c.r.stop(.3); own.splice(i, 1); continue; } if (chance(.12)) B.ps.motes(c.p, 1, { r: 4, h: .3, up: 2.4, life: 1.4, size: .16, c0: [.4, 2, 1], c1: [.1, .7, .4], cell: P.star }); if (p && p.alive && dist2(p.pos, c.p) < 4.8 && !(p.awake > 0)) { p.gainFury(14 * dt / 1.35); if (chance(.3)) { const m = p.mid(); B.fx.arcs.add(vec(c.p.x, c.p.y + 1.4, c.p.z), m, [.4, 2.2, 1.1], { w: .05, life: .14, amp: .3 }); } } }
      t -= dt; if (t > 0 || !p || !p.alive) return; t = rand(12, 16) / q.rate; say(B, 'meteors', '流星雨：砸出的绿晶能快速涨怒气'); B.audio.play('warn', { v: .6 }); const n = 5, k = own.length < 5 ? randInt(1, n - 1) : -1, side = chance(.5) ? 1 : -1; for (let i = 0; i < n; i++) B.after(i * .38, () => { const o = i % 2 ? ahead(B, p, 1.4, .8) : inside(B, p.pos.x + rand(-15, 15), p.pos.z + rand(-14, 10)); fall(B, o, 1.45, { prop: 'meteor', size: rand(1.0, 1.7), from: vec(side * 32, 40, -16), r: 3.8, dmg: 30 * q.dmg, kind: 'he', width: 1.1, c: [2.6, 1.0, .3], spin: 5, fire: 1, crater: .8, snd: 'mortar', ease: .3, onEnd: g => { B.world.stamp(g.x, g.z, 3, 1, 1); if (i === k) ring(B.thing('crystal', B.floor(g.x, g.z))); } }); });
    }, stop() { for (const c of own) c.r.stop(.05); } };
  },
  /** 云顶: golden circles that feed duellists and two updrafts that carry you up. */
  goldzones(B) {
    let t = 5; const lifts = [-1, 1].map(s => { const p = B.floor(s * 31, 6); return { p, w: B.fx.wall(p, 2.4, 3.6, 15, Infinity, { style: 6, c0: [.5, .8, 1.1], c1: [.14, .26, .4] }), r: B.fx.ring(p, 3.6, Infinity, { style: 8, c0: [.9, 1.3, 1.7], c1: [.2, .4, .6], lift: .1 }) }; }); let z = null;
    return { update(dt) {
      for (const l of lifts) { const n = N(B, 2); for (let i = 0; i < n; i++) { const a = rand(TAU), r = rand(.4, 3); B.ps.put(l.p.x + Math.cos(a) * r, l.p.y + rand(1), l.p.z + Math.sin(a) * r, 0, rand(13, 20), 0, .9, .10, .05, .2, 0, [.8, 1.0, 1.25], [.3, .5, .8], P.drop, 1.4, .7); } if (chance(.2)) B.ps.put(l.p.x + rand(-2, 2), l.p.y + .5, l.p.z + rand(-2, 2), 0, rand(6, 10), 0, 1.5, 1.2, 3.4, .2, 0, [.9, .92, 1], [.8, .85, .95], P.smokeB, 0, .13, 1); for (const u of field(B)) if (dist2(u.pos, l.p) < 3.4 && alt(B, u) < 11 && !u.fly) { u.vy = Math.max(u.vy, 12); u.ground = false; if (u === B.player) { u.air2 = 1; if (!l.on) { l.on = true; B.audio.play('jump', { p: l.p }); B.after(1.4, () => l.on = false); } } } }
      t -= dt; if (t <= 0 && !z) { t = 20; const p = B.world.spot(vec(0, 0, 0), 6, 34, 4); say(B, 'gold', '黄金气场展开：在里面近战更强、能量回得更快'); B.audio.play('gather', { p }); const r0 = B.fx.ring(p, 9.5, 13, { style: 10, spin: .5, c0: sc(GOLD, .7), c1: sc(GOLD, .3) }), w = B.fx.wall(p, 9.5, 9.5, 2.2, 13, { style: 5, c0: sc(GOLD, .6), c1: sc(GOLD, .2), ground: true }); z = { p, t: 13, r0, w }; }
      if (z) { z.t -= dt; if (chance(.7)) B.ps.motes(z.p, 1, { r: 9, h: .3, up: 3, life: 1.6, size: .13, c0: GOLD, c1: [1.2, .5, .1], cell: P.star }); for (const u of field(B)) if (dist2(u.pos, z.p) < 9.5) { u.give('gold', .2); if (u === B.player) u.en = Math.min(u.enMax, u.en + 20 * dt); } if (z.t <= 0) { z = null; t = rand(7, 11); } }
    }, stop() { for (const l of lifts) { l.w.stop(.1); l.r.stop(.1); } if (z) { z.r0.stop(.1); z.w.stop(.1); } } };
  },
  /** 环礁: the tide breathes and brings mines with it. */
  tide(B) {
    let t = 0, m = 6, st = 0; const y0 = B.world.waterY;
    return { update(dt) {
      t += dt; const s = Math.sin(t / 42 * TAU - .4), y = y0 + (s > 0 ? s * 1.15 : s * .6); B.world.setWater(y); const now = Math.cos(t / 42 * TAU - .4) > 0 ? 1 : -1; if (now !== st && t > 4) { if (now > 0) say(B, 'tide', '涨潮：水雷正往岸上漂'); else say(B, 'tide', '退潮：滩涂露出来了'); st = now; }
      m -= dt; if (m <= 0) { m = rand(4, 6.5); if (B.things.filter(o => o.id === 'mine').length < 11 && now > 0) { const a = rand(TAU), p = B.floor(Math.cos(a) * 78, Math.sin(a) * 78), g = B.player ? B.player.pos : vec(), o = B.thing('mine', p), d = vec(g.x - p.x + rand(-20, 20), 0, g.z - p.z + rand(-20, 20)).normalize(); o.drift = d.multiplyScalar(rand(2.2, 3.4)); } } for (const o of B.things) if (o.drift) { if (B.world.height(o.p.x, o.p.z) > y + .7) o.drift.multiplyScalar(.96); if (chance(.05)) B.fx.ring(vec(o.p.x, y + .05, o.p.z), 1.6, 1, { style: 8, flat: true, lift: 0, c0: [.35, .42, .45], c1: [.1, .16, .18] }); }
    }, stop() { B.world.setWater(y0); } };
  },
  /** 裂谷: lightning looks for whoever is highest and fastest; capacitors draw it in. */
  lightning(B, q) {
    let t = 7;
    return { update(dt) {
      t -= dt; if (t > 0 || !B.player) return; t = rand(6.5, 9.5) / q.rate; let b = null, s = -1; for (const u of field(B)) { const v = u.pos.y + alt(B, u) * 1.4 + Math.hypot(u.vel.x, u.vel.z) * .35 + (u === B.player ? 1.5 : 0) + rand(2); if (v > s) { s = v; b = u; } } if (!b) return; if (b === B.player) say(B, 'lightning', '落雷锁定你了：落地、减速，或者躲开', 1.8); const g = b.pos.clone(), T = 1.35; const it = B.fx.ring(b.pos, 3.6, T, { style: 6, c0: [2.6, 2.0, .5], c1: [1, .7, .15], lift: .2, tick: (r, d, k) => { r.u.fill.value = k; if (k < .68 && b.alive) g.copy(b.pos); g.y = B.world.height(g.x, g.z); r.mesh.position.copy(g); } }); B.tween(T, k => { if (chance(.4)) B.fx.arcs.add(vec(g.x + rand(-3, 3), g.y + .2, g.z + rand(-3, 3)), vec(g.x + rand(-1, 1), g.y + rand(1, 4) * k, g.z + rand(-1, 1)), [1.6, 1.6, 2.6], { w: .04, life: .1, amp: .5 }); }, () => { it.stop(.05); const cap = B.things.find(o => o.id === 'capacitor' && !o.dead && dist2(o.p, g) < 9), e = cap ? cap.p.clone().add(vec(0, 2.4, 0)) : g.clone(), sky = vec(e.x + rand(-9, 9), e.y + 62, e.z - 14); for (let i = 0; i < 4; i++) B.fx.arcs.add(sky, vec(e.x + rand(-.6, .6), e.y, e.z + rand(-.6, .6)), [1.7, 1.9, 2.9], { w: i ? .12 : .42, life: .22 + i * .05, amp: 4.5 }); B.fx.beam(sky, e.clone().sub(sky).normalize(), sky.distanceTo(e), .22, .2, { style: 4, c0: [2.8, 2.9, 3.2], c1: [1.2, 1.5, 2.8] }); B.engine.flash(.28, 0xdfe6ff); B.audio.play('thunder', { p: e, v: 1.1 }); B.shake(.3); if (cap) B.burst(cap, B.player); else { B.blast(g.clone().add(vec(0, .6, 0)), 3.6, 36 * q.dmg, null, { kind: 'emp', c: [1.6, 1.8, 2.8], all: true, stun: .6, up: 5, push: 8 }); B.world.stamp(g.x, g.z, 2.6, 1, 1); } });
    } };
  },
  /** 零点: a hexagonal surge that drains energy and breaks locks; jump it. */
  datawave(B, q) {
    let t = 11; const C = [.4, 1.5, 2.6];
    return { update(dt) {
      const p = B.player; t -= dt; if (t > 0 || !p || !p.alive) return; t = rand(14, 19) / q.rate; const a = rand(TAU), o = inside(B, p.pos.x + Math.cos(a) * 34, p.pos.z + Math.sin(a) * 34), T = 1.5, V = 19, D = 5; say(B, 'datawave', '数据海啸：跳过去，或者冲刺穿过去', 3); B.audio.play('charge', { p: o, r: 1.5, v: .8 }); marker(B, o, 5, T, C, 1); B.sw.spawn(SWARM.converge, { pos: o.clone().add(vec(0, 1.6, 0)), count: 2600, dur: T, rad: 9, speed: 1, aux: 2, size: .06, streak: 1, fade: .1, colors: [mixW(C, .5), C, sc(C, .4)] });
      B.after(T, () => { const hit = new Set(); B.audio.play('emp', { p: o, v: 1 }); B.boom.emp(o.clone().add(vec(0, 1, 0)), 6, C); const w = B.fx.wall(o, 2, 2, 2.6, D, { style: 4, c0: C, c1: sc(C, .3), ground: true }), r = B.fx.ring(o, 3, D, { style: 2, c0: sc(C, .8), c1: sc(C, .25), lift: .2 }); let R = 2; B.tween(D, (k, dt) => { R += V * dt; const f = 1 - k * k; w.u.r0.value = w.u.r1.value = R; w.u.hgt.value = 2.6 * f + .3; r.u.r1.value = R; r.u.r0.value = Math.max(0, R - 5); for (let i = N(B, 4); i--;) { const a = rand(TAU), x = o.x + Math.cos(a) * R, z = o.z + Math.sin(a) * R; if (Math.hypot(x, z) < 90 && dist2({ x, z }, B.cam.f) < 40) B.ps.put(x, B.world.height(x, z) + rand(2.4), z, Math.cos(a) * 9, rand(1, 6), Math.sin(a) * 9, .6, .24, .05, 1, 0, C, sc(C, .4), pick([P.hex, P.chip]), 0, .9); }
        for (const u of field(B)) { if (hit.has(u) || Math.abs(dist2(u.pos, o) - R) > 1.3 || alt(B, u) > 2) continue; hit.add(u); if (u.has('inv') || (u === p && u.awake > 0)) continue; B.boom.spark('energy', u.mid(), null, C, 2.4); if (u === p) { u.en = Math.max(0, u.en - 24); u.enWait = .8; u.lock = null; u.scanT = 1.1; B.hurt(u, 10 * q.dmg, { type: 'energy', red: true }); B.engine.fx.ca = .02; } else { B.hurt(u, 14, { type: 'energy' }); u.give('stun', u.boss ? .3 : .9); } } }); });
    } };
  },
  /** 深渊: the floor folds into a singularity that takes both sides. */
  collapse(B, q) {
    let t = 9; const C = [2.7, .8, .3];
    return { update(dt) {
      const p = B.player; t -= dt; if (t > 0 || !p || !p.alive) return; t = rand(14, 19) / q.rate; const o = B.world.spot(p.pos, 6, 14, 3), T = 1.6, D = 4.4, R = 15, h = o.clone().add(vec(0, 2.6, 0)); say(B, 'collapse', '奇点塌缩：远离它，或者把敌人引过去', 3); B.audio.play('charge', { p: o, r: .6 }); marker(B, o, 5, T, RED); B.fx.ring(o, 6, T + 1, { style: 3, c0: C, c1: sc(C, .3) }); B.tween(T, () => { if (chance(.6)) B.ps.motes(o, 2, { r: 6, h: .3, up: 3, out: -3, life: .9, size: .2, c0: C, c1: [.8, .1, .02], cell: P.ember }); });
      B.after(T, () => { B.audio.play('singularity', { p: o }); B.shake(.4); const H = B.fx.hole(h, .1, D, { rout: 6, c0: [2.8, 1.6, .7], c1: [1.8, .35, .08] }), sn = B.audio.loop('gravity', .7); B.sw.spawn(SWARM.converge, { pos: h, count: 3200, dur: D, rad: 13, speed: .9, aux: 3.4, size: .07, streak: 1.6, fade: .2, colors: [[2.4, 1.2, .5], [1.6, .4, .1], [.5, .12, .05]] }); let acc = 0; B.tween(D, (k, dt) => { const r = 1.35 * Math.min(1, k * 7) * (k > .92 ? (1 - k) / .08 : 1); H.u.rs.value = Math.max(.05, r); B.engine.hole = { p: h, r: r * 1.4, k: .8 }; if (chance(.25)) B.world.chunks(vec(o.x + rand(-7, 7), o.y + .2, o.z + rand(-7, 7)), 1, .3, 5, vec(0, 1, 0)); acc += dt; const hurt = acc > .12; for (const u of field(B)) { const dx = o.x - u.pos.x, dz = o.z - u.pos.z, d = Math.hypot(dx, dz); if (d > R || d < .3) continue; const f = (7.6 * (1 - d / R) + 1.4) * (u.boss ? .3 : u.kind === 'tank' ? .7 : u.dashT > 0 ? .1 : 1) * dt / d; u.pos.x += dx * f; u.pos.z += dz * f; if (hurt && d < 3) B.hurt(u, 74 * acc * q.dmg, { type: 'energy', red: true, quiet: true }); } if (hurt) acc = 0; }, () => { sn && sn.stop(); B.engine.hole = null; B.boom.anti(h, 7, C); B.blast(h, 6, 34 * q.dmg, null, { all: true, noFx: true, push: 20, up: 7 }); B.world.crater(o, 5, 1.4); B.shake(.6); }); });
    }, stop() { B.engine.hole = null; } };
  },
};

/* ---------- weather ---------- */
export const WEATHER = {
  night: { n: '夜幕', d: '敌人射程缩短，你的首发命中更容易暴击' }, rain: { n: '雷雨', d: '火焰变弱，电能攻击 +20%' }, dust: { n: '尘暴', d: '双方射击散开，追踪弹转向变慢' }, aurora: { n: '极光', d: '怒气涨得更快，能量回复 +10%' },
};
/** Weathers that make sense in each place; the cavern has none. */
export const WEATHER_AT = { redsand: ['dust', 'rain', 'aurora', 'night'], cavern: [], debris: ['aurora'], aurora: ['dust', 'night'], summit: ['night', 'rain', 'aurora', 'dust'], atoll: ['night', 'rain', 'aurora'], rift: ['dust', 'rain', 'night'], zero: ['night', 'aurora'], abyss: ['dust', 'aurora'] };
/** Lay a weather over the loaded sector; returns { id, update, stop } or null. */
export function weather(B, id) {
  if (!WEATHER[id]) return null; const E = B.engine, s = B.sector, fog = G.uFog.value.clone(), fc = G.uFogCol.value.clone(), fs = G.uFogSun.value.clone(), hem = E.hemi.intensity, hc = E.hemi.color.clone(), exp = E.fx.exposureBase, lamp = B.lampK, sat = E.fx.satBase, wet = B.world.gu.uWetY.value; const tint = (hex, k) => { const c = new THREE.Color(hex); G.uFogCol.value.lerp(c, k); G.uFogSun.value.lerp(c, k); }; const dark = (k, sk, col, m) => { E.setSun(vec(...s.sun[2]), new THREE.Color(s.sun[0]).lerp(new THREE.Color(col), m).getHex(), s.sun[1] * k); E.hemi.intensity = hem * sk; };
  let sn = null, fl = 6; const glow = []; B.wx = { id, foeR: 1, fury: 1, regen: 1, home: 1 };
  if (id === 'night') { dark(.17, .30, 0x8fb0e8, .85); tint(0x03060c, .85); B.lampK = 1.15; B.sky.set({ ...s.sky, top: 0x02040a, mid: 0x060b16, hor: 0x0f1a2c, sunK: .3, sunDiscK: 1.4, stars: Math.max(1.6, s.sky.stars || 0), cloudLit: 0x1c2a40, cloud: 0x070b12 }); B.wx.foeR = .78; }
  else if (id === 'rain') { dark(.45, .8, 0xb8c8dc, .6); tint(0x2c3844, .55); G.uFog.value.x *= 1.35; B.world.gu.uWetY.value = 60; B.sky.set({ ...s.sky, clouds: .95, cloud: 0x161c24, cloudLit: 0x3c4854, storm: 1, cloudSpeed: 5, stars: 0, sunDiscK: 0, sunHalo: .1 }); sn = B.audio.loop('wind', .3); }
  else if (id === 'dust') { const c = B.ps.dustCol, m = Math.max(...c); dark(.6, .9, new THREE.Color(c[0] / m, c[1] / m, c[2] / m).getHex(), .5); tint(new THREE.Color(c[0] * .7, c[1] * .7, c[2] * .7).getHex(), .6); G.uFog.value.x *= 2.1; sn = B.audio.loop('wind', .45); B.wx.home = .7; B.wx.scatter = .035; }
  else { dark(.62, .8, 0x9fe8d0, .5); E.hemi.color.lerp(new THREE.Color(0x4affb0), .55); for (const [c, k] of [[0x2bff9a, 520], [0x9a5aff, 460], [0x2ad8ff, 380]]) { const l = E.holdLight(c, k, 60); l && glow.push(l); } B.sky.set({ ...s.sky, aurora: 1.3, auroraA: 0x2bff9e, auroraB: 0x8a5aff, stars: Math.max(1.2, s.sky.stars || 0) }); E.fx.satBase = E.fx.sat = sat * 1.08; B.wx.fury = 1.35; B.wx.regen = 1.1; }
  return { id, update(dt) {
    const f = B.cam.f, c = E.camera.position; if (id === 'rain') { for (let i = N(B, 26); i--;) { const x = f.x + rand(-30, 30), z = f.z + rand(-34, 24); B.ps.put(x, f.y + rand(10, 24), z, 3, -46, 2, .5, .10, .09, 0, 0, [.95, 1.1, 1.35], [.6, .75, .95], P.dot, 4, .75); } for (let i = N(B, 3); i--;) { const x = f.x + rand(-26, 26), z = f.z + rand(-26, 20); B.ps.put(x, B.world.height(x, z) + .1, z, 0, 2.4, 0, .22, .10, .34, 0, 9, [.7, .8, .95], [.3, .4, .5], P.drop, 0, .5); } fl -= dt; if (fl <= 0) { fl = rand(7, 15); E.flash(.16, 0xcfdcff); B.after(rand(.3, 1.2), () => B.audio.play('thunder', { v: .5, r: rand(.7, 1) })); } }
    else if (id === 'dust') { for (let i = N(B, 2); i--;) { const x = f.x - 32 + rand(16), z = f.z + rand(-30, 24); B.ps.put(x, B.world.height(x, z) + rand(.2, 5), z, rand(18, 26), rand(-.5, 1), rand(1, 5), 2.8, rand(3, 5), rand(7, 10), .1, 0, B.ps.dustCol, sc(B.ps.dustCol, .8), pick([P.smokeA, P.smokeB]), 0, .12, 1); } for (let i = N(B, 3); i--;) B.ps.put(f.x - 28 + rand(38), f.y + rand(.3, 6), f.z + rand(-24, 20), rand(28, 40), rand(-2, 2), rand(2, 6), 1, .06, .04, 0, 0, sc(B.ps.dustCol, 2), B.ps.dustCol, P.dot, 2, .7); }
    else if (id === 'aurora') { glow.forEach((l, i) => { const a = B.time * .11 + i * 2.1, r = 15 + Math.sin(B.time * .23 + i * 1.7) * 9; l.set(vec(f.x + Math.sin(a) * r, f.y + 11 + i, f.z - 6 + Math.cos(a) * r), [520, 460, 380][i] * (.72 + .28 * Math.sin(B.time * .9 + i * 2))); }); if (chance(.5)) B.ps.put(f.x + rand(-26, 26), f.y + rand(1, 12), f.z + rand(-26, 20), rand(-.6, .6), rand(-.3, .5), rand(-.6, .6), 3, .05, .14, 0, 0, [.4, 2, 1.2], [.8, .4, 1.8], P.star, 0, .8); } void c;
  }, stop() { sn && sn.stop(); glow.forEach(l => l.free()); G.uFog.value.copy(fog); G.uFogCol.value.copy(fc); G.uFogSun.value.copy(fs); E.fx.satBase = E.fx.sat = sat; E.fx.exposureBase = E.fx.exposure = exp; E.hemi.intensity = hem; E.hemi.color.copy(hc); B.lampK = lamp; B.world.gu.uWetY.value = wet; B.wx = null; } };
}

/** Start the sector's hazard and optional weather. */
export function startHazards(B, { rate = 1, dmg = 1, wx = null, hazard = true } = {}) {
  const w = wx ? weather(B, wx) : null, h = hazard ? HAZ[B.sector.hazard](B, { rate, dmg }) : null; B.haz = { h, w, pause: false, update(dt) { w && w.update(dt); /* rain does not stop for a duel */ if (!this.pause) h && h.update(dt); }, stop() { h && h.stop && h.stop(); w && w.stop(); } }; return B.haz;
}
void lerp; void clamp; void yawOf;
