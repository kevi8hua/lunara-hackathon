// Procedural audio: every sound is synthesised, no sample files. Buses, limiter, voice cap, adaptive music.
import { clamp } from './util.js';

/* Recipes. t: [type, f0, f1, dur, gain, delay, attack, fmRatio, fmDepth]   n: [filter, f0, f1, q, dur, gain, delay, attack] */
const T = (...a) => ['t', ...a], N = (...a) => ['n', ...a];
const R = {
  pulse: [T('sawtooth', 1500, 240, .10, .20), N('bandpass', 4200, 900, 1.5, .07, .34), T('sine', 210, 60, .10, .5)],
  burst: [T('square', 980, 190, .08, .16), N('bandpass', 5200, 1500, 2, .06, .34), T('sine', 260, 70, .08, .42)],
  gat: [N('bandpass', 2600, 700, .8, .055, .55), T('sine', 190, 55, .06, .55), T('square', 420, 90, .035, .12)],
  scatter: [N('lowpass', 5200, 400, .7, .20, .7), T('sine', 150, 38, .20, .7), N('bandpass', 1800, 500, 1, .10, .4)],
  heavy: [N('lowpass', 3200, 160, .7, .42, .75), T('sine', 120, 28, .42, .9), T('sawtooth', 320, 50, .16, .22)],
  rail: [N('highpass', 2600, 6400, .7, .10, .45), T('sawtooth', 3200, 90, .22, .20), T('sine', 170, 34, .34, .85), N('bandpass', 900, 200, 1, .5, .30, .05)],
  needle: [T('sawtooth', 5200, 700, .09, .13), N('highpass', 6000, 3000, 1, .10, .36), T('sine', 320, 60, .10, .5)],
  sniper: [N('highpass', 1800, 900, .5, .08, .8), T('sine', 105, 26, .60, 1.0), N('lowpass', 2600, 120, .6, .9, .5, .02), T('sawtooth', 900, 60, .12, .25)],
  orb: [T('sine', 330, 80, .26, .5, 0, .01, 1.5, 180), N('bandpass', 1400, 300, 1.4, .24, .35), T('triangle', 660, 140, .18, .22)],
  beamshot: [T('sawtooth', 820, 210, .30, .20), T('sawtooth', 826, 206, .30, .20), N('bandpass', 2800, 600, 1.2, .30, .35), T('sine', 130, 40, .32, .65)],
  arc: [N('bandpass', 5200, 1400, 3, .16, .6), N('highpass', 3200, 7000, .8, .24, .32, .03), T('square', 90, 40, .22, .28, 0, .002, 7.3, 420)],
  missile: [N('bandpass', 700, 2600, .9, .42, .42, 0, .03), N('lowpass', 900, 260, .6, .30, .35), T('sine', 130, 70, .2, .3)],
  swarm: [N('bandpass', 1200, 4200, 1.2, .16, .28, 0, .01), N('lowpass', 1200, 400, .7, .12, .22)],
  mortar: [T('sine', 170, 48, .24, .9), N('lowpass', 900, 200, .7, .22, .6)],
  torpedo: [T('sine', 90, 260, .5, .38, 0, .06, 2.01, 60), N('bandpass', 500, 1800, 2, .5, .22, 0, .1)],
  swing: [N('bandpass', 600, 2600, 1.1, .20, .50, 0, .05), T('sawtooth', 210, 480, .16, .05, 0, .04)],
  swingheavy: [N('bandpass', 260, 1300, .9, .34, .8, 0, .10), T('sine', 80, 46, .3, .4, .06)],
  plasma: [T('sawtooth', 140, 330, .24, .12, 0, .05, 1.01, 40), N('bandpass', 1500, 4200, 1.4, .24, .42, 0, .05)],
  katana: [N('highpass', 4200, 8800, 1.6, .15, .42, 0, .02), T('triangle', 2800, 4100, .28, .07, .03, .01, 1.41, 600)],
  punch: [T('sine', 170, 36, .22, 1.0), N('lowpass', 2400, 300, .7, .12, .8), T('square', 220, 60, .08, .20)],
  whip: [N('bandpass', 900, 5200, 1.4, .22, .45, 0, .14), N('highpass', 3000, 5000, .6, .05, .9, .2), T('square', 1800, 300, .05, .2, .2)],
  chain: [T('triangle', 1900, 1700, .06, .15, 0, .002, 2.76, 900), T('triangle', 1500, 1400, .05, .13, .05, .002, 2.76, 900), T('triangle', 2100, 1800, .06, .12, .11, .002, 2.76, 900), N('bandpass', 500, 1500, 1, .3, .3, 0, .08)],
  hit: [N('bandpass', 2600, 900, 1.4, .06, .5), T('triangle', 740, 420, .08, .16, 0, .002, 2.4, 520)],
  hitheavy: [N('lowpass', 3800, 300, .7, .20, .8), T('sine', 140, 40, .22, .8), T('triangle', 420, 260, .22, .14, 0, .002, 2.76, 800)],
  cut: [N('highpass', 3800, 1600, 1, .13, .55), T('sawtooth', 1300, 300, .12, .12, 0, .002, 1.7, 700), T('sine', 180, 60, .12, .5)],
  parry: [T('triangle', 2350, 2300, .85, .26, 0, .001, 2.76, 2600), T('triangle', 3520, 3480, .6, .14, .005, .001, 1.41, 1800), N('highpass', 5000, 7000, .7, .12, .6), T('sine', 160, 50, .25, .8)],
  clash: [T('triangle', 1480, 1420, .5, .22, 0, .001, 2.76, 2200), N('bandpass', 3400, 1500, 1, .18, .7), T('sine', 120, 40, .25, .7)],
  shieldhit: [T('sine', 1250, 520, .20, .22, 0, .002, 1.5, 420), N('bandpass', 3400, 1800, 3, .12, .25)],
  shieldup: [T('sine', 240, 960, .42, .22, 0, .05, 2.0, 220), T('triangle', 480, 1440, .5, .10, .06, .06), N('bandpass', 1200, 5200, 2, .5, .15, 0, .15)],
  shieldbreak: [N('highpass', 2400, 5200, .8, .35, .55), T('triangle', 1900, 500, .4, .18, 0, .002, 3.7, 1800), T('sine', 200, 40, .4, .7)],
  boomS: [N('lowpass', 2600, 200, .7, .34, .8), T('sine', 130, 34, .30, .8)],
  boom: [N('lowpass', 2000, 90, .8, .85, 1.0), T('sine', 96, 24, .7, 1.1), N('bandpass', 1200, 300, .7, .25, .5), N('lowpass', 500, 80, .6, 1.4, .45, .12, .1)],
  boomL: [N('lowpass', 1600, 50, .9, 1.9, 1.2), T('sine', 72, 18, 1.5, 1.3), N('bandpass', 900, 160, .7, .5, .6), N('lowpass', 380, 60, .6, 2.6, .6, .2, .2)],
  ionboom: [T('sine', 420, 40, .45, .7, 0, .002, 3.1, 700), N('bandpass', 3200, 400, 1, .4, .6), N('highpass', 5200, 2200, .8, .5, .22, .05)],
  crystal: [T('triangle', 2900, 2600, .45, .13, 0, .001, 3.14, 1900), T('triangle', 4100, 3900, .35, .10, .05, .001, 2.2, 1500), N('highpass', 5200, 8000, 1, .3, .30), T('triangle', 1700, 1500, .4, .10, .10, .001, 3.6, 1200)],
  rock: [N('lowpass', 900, 120, .8, .8, .9), T('sine', 80, 26, .5, .7), N('bandpass', 500, 260, 1.4, .6, .5, .12, .04)],
  thunder: [N('highpass', 1800, 700, .5, .10, 1.0), N('lowpass', 1800, 60, .7, 2.4, 1.1, .04), T('sine', 60, 24, 1.4, .8, .03)],
  step: [T('sine', 88, 34, .13, .55), N('lowpass', 700, 180, .7, .09, .36), T('triangle', 320, 240, .05, .05, .01, .002, 2.7, 300)],
  stepbig: [T('sine', 52, 18, .8, 1.3), N('lowpass', 420, 60, .7, .9, 1.0), N('bandpass', 260, 140, 1, 1.2, .5, .1, .1)],
  dash: [N('bandpass', 700, 2400, .9, .30, .60, 0, .02), N('lowpass', 1500, 300, .7, .34, .45), T('sine', 120, 60, .2, .35)],
  jump: [N('bandpass', 420, 1600, .8, .45, .55, 0, .04), T('sine', 80, 130, .3, .3)],
  land: [T('sine', 96, 26, .3, .9), N('lowpass', 1100, 140, .7, .3, .7), N('bandpass', 1500, 700, 1, .1, .25)],
  blink: [T('sine', 1800, 240, .16, .24, 0, .002, 1.5, 700), T('sine', 260, 1900, .16, .20, .07, .02), N('bandpass', 5200, 1500, 2, .2, .25)],
  cloak: [T('sine', 900, 120, .7, .18, 0, .1, 1.01, 120), N('bandpass', 5200, 400, 2, .7, .22, 0, .1)],
  uncloak: [T('sine', 120, 1300, .3, .22, 0, .05, 1.01, 220), N('bandpass', 500, 5200, 2, .28, .25, 0, .08)],
  gather: [T('sine', 110, 620, 1.0, .20, 0, .5, 1.5, 120), N('bandpass', 400, 4200, 2.4, 1.0, .30, 0, .7)],
  charge: [T('sawtooth', 60, 260, 1.3, .14, 0, .8), T('sine', 180, 900, 1.3, .16, 0, .9, 2.01, 200), N('bandpass', 300, 3600, 3, 1.3, .26, 0, 1.0)],
  bigbeam: [T('sawtooth', 210, 70, 1.3, .24), T('sawtooth', 213, 69, 1.3, .24), N('lowpass', 5200, 300, .7, 1.4, .75), T('sine', 72, 30, 1.3, .9), N('highpass', 3200, 5200, 1, .9, .18)],
  singularity: [T('sine', 340, 26, 1.6, .60, 0, .02, 1.02, 40), N('lowpass', 3000, 60, 4, 1.7, .5, 0, .1), T('triangle', 60, 40, 1.8, .3)],
  implode: [N('bandpass', 300, 5200, 1.4, .5, .5, 0, .42), T('sine', 60, 420, .5, .4, 0, .4), T('sine', 90, 20, 1.2, 1.2, .5), N('lowpass', 3000, 90, .7, 1.2, 1.0, .5)],
  repulse: [T('sine', 190, 26, .9, 1.1), N('lowpass', 1800, 100, 2.4, .8, .7), T('sine', 520, 130, .5, .2, 0, .01, 1.5, 260)],
  emp: [T('square', 60, 1800, .12, .14), T('sine', 2200, 60, .7, .30, .1, .005, 5.3, 1600), N('bandpass', 5200, 700, 1.4, .7, .4, .1)],
  lock: [T('square', 1480, 1480, .04, .07), T('square', 1976, 1976, .05, .07, .06)],
  warn: [T('square', 880, 880, .07, .09), T('square', 660, 660, .09, .09, .09)],
  alarm: [T('sawtooth', 560, 740, .22, .10, 0, .02), T('sawtooth', 740, 560, .22, .10, .24, .02)],
  deny: [T('square', 190, 120, .13, .55)],
  tick: [T('triangle', 1250, 900, .05, .62)],
  ok: [T('triangle', 660, 660, .08, .42), T('triangle', 990, 990, .14, .42, .07)],
  open: [N('bandpass', 700, 2600, 1.4, .16, .16, 0, .04), T('sine', 330, 495, .16, .10)],
  pickup: [T('triangle', 780, 780, .07, .16), T('triangle', 1170, 1170, .07, .16, .06), T('triangle', 1560, 1560, .16, .16, .12)],
  heal: [T('sine', 520, 780, .5, .14, 0, .08, 2, 60), T('sine', 780, 1040, .5, .10, .1, .1)],
  awaken: [T('sawtooth', 65, 131, 1.4, .24, 0, .3), T('sawtooth', 98, 196, 1.4, .20, 0, .3), T('sine', 392, 1568, 1.3, .18, .05, .5, 2, 300), N('bandpass', 500, 6400, 1.4, 1.3, .4, 0, .9), T('sine', 80, 24, 1.4, 1.1, .02)],
  kill: [T('triangle', 988, 988, .06, .13), T('triangle', 1319, 1319, .14, .13, .06)],
  victory: [T('sawtooth', 294, 294, .28, .10), T('sawtooth', 440, 440, .28, .10, .16), T('sawtooth', 587, 587, .3, .10, .32), T('sawtooth', 880, 880, .9, .12, .48, .03), T('sine', 147, 147, 1.4, .3, .48, .03)],
  defeat: [T('sawtooth', 220, 208, .6, .12, 0, .05), T('sawtooth', 174, 164, .8, .12, .4, .05), T('sine', 82, 55, 1.6, .5, .7, .05)],
  horn: [T('sawtooth', 55, 51, 3.4, .34, 0, .5), T('sawtooth', 55.6, 51.7, 3.4, .30, 0, .5), T('sawtooth', 82, 77, 3.2, .22, .1, .6), T('sawtooth', 27.5, 26, 3.6, .4, 0, .4), N('lowpass', 420, 160, 2, 3.4, .22, 0, .6)],
  reload: [T('triangle', 320, 240, .05, .22, 0, .002, 2.7, 420), N('bandpass', 1900, 900, 2, .06, .30), T('triangle', 260, 180, .07, .25, .22, .002, 2.7, 420), N('bandpass', 1400, 600, 2, .08, .35, .22)],
  cannon: [N('lowpass', 2600, 70, .8, 1.1, 1.2), T('sine', 84, 20, .9, 1.3), N('highpass', 2200, 900, .5, .07, .8), N('lowpass', 460, 70, .7, 2.0, .5, .1, .1)],
  metal: [T('triangle', 180, 150, 1.4, .24, 0, .004, 2.76, 460), T('triangle', 263, 240, 1.1, .16, .02, .004, 3.1, 520), N('bandpass', 700, 300, 2, .5, .4)],
  shutter: [N('bandpass', 260, 420, 2, .5, .5, 0, .05), T('triangle', 130, 90, .3, .4, .42, .002, 2.76, 260), T('sine', 70, 30, .3, .8, .42)],
};
/* Priority: lower numbers are dropped first when voices run out. */
const PRI = { hit: 0, step: 0, gat: 1, swarm: 1, pulse: 1, burst: 1, rock: 1, boomS: 1, swing: 2, parry: 9, awaken: 9, horn: 9, victory: 9, defeat: 9, warn: 7, alarm: 7, singularity: 8, boomL: 6 };
const GAP = { hit: .035, step: .07, gat: .04, swarm: .035, boomS: .05, boom: .07, rock: .09, hitheavy: .05, cut: .04, crystal: .07, shieldhit: .05, warn: .3, deny: .2, arc: .05, kill: .06, alarm: .6 };
const WET = { boomL: .5, boom: .3, thunder: .55, horn: .7, cannon: .35, sniper: .35, rail: .25, implode: .5, awaken: .4, metal: .5, stepbig: .4, parry: .35, singularity: .4, bigbeam: .25 };

const LOOPS = {
  beam: k => { k.o('sawtooth', 92, .20); k.o('sawtooth', 93.1, .20); k.o('sine', 46, .5); k.n('bandpass', 2400, 1.2, .30); },
  fire: k => { k.n('lowpass', 900, .7, .7); k.n('bandpass', 2600, .9, .25); },
  spin: k => { k.n('bandpass', 1100, 3, .5); k.o('triangle', 130, .16); },
  gravity: k => { k.o('sine', 38, .8); k.o('sine', 41.5, .7); k.n('lowpass', 260, 2, .6); },
  thrust: k => { k.n('bandpass', 640, .8, .55); k.n('lowpass', 260, .7, .5); },
  coil: k => { k.o('sawtooth', 58, .18); k.o('square', 116.6, .05); k.n('highpass', 3600, .8, .10); },
  wind: k => { k.n('bandpass', 340, 1.1, .5); k.n('lowpass', 180, .7, .5); },
};

/** Games add their own recipes, loops and themes here before the first sound plays. */
export function extend({ sounds = {}, pri = {}, gap = {}, wet = {}, loops = {}, score = {} }) { Object.assign(R, sounds); Object.assign(PRI, pri); Object.assign(GAP, gap); Object.assign(WET, wet); Object.assign(LOOPS, loops); Object.assign(SCORE, score); }
export { T, N };
export const min = b => ({ b, c: [b, b + 3, b + 7, b + 10] }), maj = b => ({ b, c: [b, b + 4, b + 7, b + 11] });

export class Audio {
  constructor() { this.ctx = null; this.vol = { master: .8, sfx: .9, music: .5 }; this.last = {}; this.live = []; this.ear = { x: 0, z: 0, r: 70 }; this.want = null; this.mus = null; this.loops = new Set(); this.muted = false; this.miss = new Set();
    // Out of sight means out of earshot: another app gets the loudspeaker while this page is hidden.
    document.addEventListener('visibilitychange', () => this._hush()); addEventListener('pagehide', () => this._hush(true)); addEventListener('pageshow', () => this._hush()); }
  _hush(off = document.hidden) { const c = this.ctx; if (!c || c.state === 'closed') return; if (off) c.suspend().catch(() => { /* already silent */ }); else if (c.state !== 'running') c.resume().catch(() => { /* waits for the next tap */ }); }
  /** Must run inside a user gesture. Safe to call repeatedly. */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this._hush(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; let c; try { c = this.ctx = new C({ latencyHint: 'interactive' }); } catch { this.ctx = null; return; }
    const g = v => { const n = c.createGain(); n.gain.value = v; return n; }; this.master = g(this.vol.master); const lim = c.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .16; this.master.connect(lim).connect(c.destination);
    this.sfx = g(this.vol.sfx); this.sfx.connect(this.master); this.mbus = g(this.vol.music); this.mbus.connect(this.master); this.duck = g(1); this.duck.connect(this.mbus);
    const n = this.nbuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const len = Math.round(c.sampleRate * 1.9), ir = c.createBuffer(2, len, c.sampleRate); for (let k = 0; k < 2; k++) { const e = ir.getChannelData(k); let lp = 0; for (let i = 0; i < len; i++) { const f = i / len; lp += ((Math.random() * 2 - 1) - lp) * (.5 - f * .42); e[i] = lp * Math.pow(1 - f, 2.8) * (i < 900 ? i / 900 : 1); } } this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = g(1.1); this.rev.connect(rg).connect(this.sfx); this.mrev = c.createConvolver(); this.mrev.buffer = ir; this.mrev.connect(g(.7)).connect(this.duck);
    if (this.ctx.state !== 'running') this._hush(); if (this.want) { const [a, b] = this.want; this.want = null; this.music(a, b); }
  }
  volume(k, v) { this.vol[k] = v; if (!this.ctx) return; const n = { master: this.master, sfx: this.sfx, music: this.mbus }[k]; n.gain.setTargetAtTime(this.muted && k === 'master' ? 0 : v, this.ctx.currentTime, .05); }
  mute(on) { this.muted = on; this.volume('master', this.vol.master); }
  listen(x, z, r = 70) { this.ear.x = x; this.ear.z = z; this.ear.r = r; }
  /** o: p world position, v volume, r playback rate */
  play(name, o = {}) {
    const rec = R[name]; if (!rec) { this.miss.add(name); return; } const c = this.ctx; if (!c || c.state !== 'running' || this.muted) return;
    const t = c.currentTime; if (t - (this.last[name] ?? -9) < (GAP[name] ?? .02)) return; let v = o.v ?? 1, pan = 0, far = 0; if (o.p) { const dx = o.p.x - this.ear.x, dz = o.p.z - this.ear.z, d = Math.hypot(dx, dz); far = clamp(d / this.ear.r, 0, 1); v *= Math.pow(1 - far, 1.5) + .04; pan = clamp(dx / (this.ear.r * .7), -.8, .8); } if (v < .03) return;
    const pr = PRI[name] ?? 4; this.live = this.live.filter(q => q.end > t); if (this.live.length > 30) { if (pr < 3) return; const w = this.live.reduce((a, b) => (a.pr <= b.pr ? a : b)); if (w.pr >= pr && pr < 7) return; w.g.gain.setTargetAtTime(0, t, .02); w.end = t; }
    this.last[name] = t; const g = c.createGain(); g.gain.value = v; let out = g; const nodes = [g]; if (far > .35) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 9000 * Math.pow(1 - far, 2) + 500; out.connect(lp); out = lp; nodes.push(lp); } if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; out.connect(p); out = p; nodes.push(p); } out.connect(this.sfx); const wet = (WET[name] ?? .1) + far * .3; if (wet > .08) { const w = c.createGain(); w.gain.value = wet; out.connect(w).connect(this.rev); nodes.push(w); }
    const r = (o.r ?? 1) * (1 + (Math.random() - .5) * .07); let end = t; let last = null;
    for (const q of rec) { let s, e = c.createGain(), dur, gain, dl, at; if (q[0] === 't') { const [, ty, f0, f1, d, gn, de = 0, a = .002, fr = 0, fd = 0] = q; dur = d; gain = gn; dl = de; at = a; s = c.createOscillator(); s.type = ty; s.frequency.setValueAtTime(f0 * r, t + dl); s.frequency.exponentialRampToValueAtTime(Math.max(12, f1 * r), t + dl + dur); if (fr) { const m = c.createOscillator(), mg = c.createGain(); m.frequency.value = (f0 + f1) * .5 * fr * r; mg.gain.setValueAtTime(fd, t + dl); mg.gain.exponentialRampToValueAtTime(1, t + dl + dur); m.connect(mg).connect(s.frequency); m.start(t + dl); m.stop(t + dl + dur + .03); } s.connect(e); }
      else { const [, ft, f0, f1, Q, d, gn, de = 0, a = .002] = q; dur = d; gain = gn; dl = de; at = a; s = c.createBufferSource(); s.buffer = this.nbuf; s.loop = true; s.loopStart = Math.random(); const f = c.createBiquadFilter(); f.type = ft; f.Q.value = Q; f.frequency.setValueAtTime(clamp(f0 * r, 20, 18000), t + dl); f.frequency.exponentialRampToValueAtTime(clamp(f1 * r, 20, 18000), t + dl + dur); s.connect(f).connect(e); }
      e.gain.setValueAtTime(.0001, t + dl); e.gain.linearRampToValueAtTime(gain * .6, t + dl + Math.min(at, dur * .9)); e.gain.exponentialRampToValueAtTime(.0004, t + dl + dur); e.connect(g); s.start(t + dl); s.stop(t + dl + dur + .02); if (t + dl + dur > end) { end = t + dl + dur; last = s; } }
    if (last) last.onended = () => { for (const n of nodes) n.disconnect(); }; this.live.push({ g, pr, end });
  }
  /** Sustained sound. Handle: set(volume, rate), stop(). Always returns a handle, silent when audio is off. */
  loop(name, v = .5) {
    const c = this.ctx, dead = { set() { }, stop() { } }; if (!LOOPS[name]) { this.miss.add('loop:' + name); return dead; } if (!c || c.state !== 'running' || this.loops.size > 9) return dead; const g = c.createGain(); g.gain.value = 0; g.connect(this.sfx); const src = [], par = [];
    LOOPS[name]({ o: (ty, f, a) => { const o = c.createOscillator(), e = c.createGain(); o.type = ty; o.frequency.value = f; e.gain.value = a; o.connect(e).connect(g); o.start(); src.push(o); par.push([o.frequency, f]); }, n: (ty, f, q, a) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), e = c.createGain(); s.buffer = this.nbuf; s.loop = true; b.type = ty; b.frequency.value = f; b.Q.value = q; e.gain.value = a; s.connect(b).connect(e).connect(g); s.start(0, Math.random()); src.push(s); par.push([b.frequency, f]); } });
    g.gain.setTargetAtTime(v * .5, c.currentTime, .05); const h = { set: (vv, r = 1) => { if (h.off) return; g.gain.setTargetAtTime(this.muted ? 0 : vv * .5, c.currentTime, .06); for (const [p, f] of par) p.setTargetAtTime(f * r, c.currentTime, .08); }, stop: (f = .12) => { if (h.off) return; h.off = true; this.loops.delete(h); g.gain.setTargetAtTime(0, c.currentTime, f / 3); for (const s of src) s.stop(c.currentTime + f + .1); src[0].onended = () => g.disconnect(); } }; this.loops.add(h); return h;
  }
  stopLoops() { for (const h of [...this.loops]) h.stop(); }

  /* ----- adaptive score ----- */
  /** theme: menu, battle, boss, dread or null; heat 0..3 adds layers. */
  music(theme, heat = 1) {
    if (!this.ctx) { this.want = [theme, heat]; return; } if (this.mus && this.mus.theme === theme) { this.mus.heat = heat; return; } if (this.mus) { clearInterval(this.mus.id); this.mus = null; } if (!theme) return;
    const S = SCORE[theme], c = this.ctx; const m = this.mus = { theme, heat, step: 0, next: c.currentTime + .08 }; const sp = 60 / S.bpm / 4; m.id = setInterval(() => { if (c.state !== 'running') { m.next = c.currentTime + .08; return; } if (m.next < c.currentTime - .5) m.next = c.currentTime + .05; while (m.next < c.currentTime + .18) { if (!this.muted && this.vol.music > .01) this._step(S, m, m.next, sp); m.step++; m.next += sp; } }, 60);
  }
  _note(t, f, d, g, { type = 'sawtooth', cut = 1200, cut1 = cut, q = 1, a = .005, det = 0, wet = 0 } = {}) { const c = this.ctx, e = c.createGain(), b = c.createBiquadFilter(); b.type = 'lowpass'; b.Q.value = q; b.frequency.setValueAtTime(cut, t); b.frequency.exponentialRampToValueAtTime(Math.max(60, cut1), t + d); e.gain.setValueAtTime(.0001, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0004, t + d); let last; for (const k of det ? [-det, det] : [0]) { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = k; o.connect(b); o.start(t); o.stop(t + d + .03); last = o; } b.connect(e).connect(this.duck); let w; if (wet) { w = c.createGain(); w.gain.value = wet; e.connect(w).connect(this.mrev); } last.onended = () => { e.disconnect(); w?.disconnect(); }; }
  _hit(t, kind, g) { const c = this.ctx, e = c.createGain(); e.connect(this.duck); const env = (v, d) => { e.gain.setValueAtTime(v, t); e.gain.exponentialRampToValueAtTime(.0004, t + d); }; let s; if (kind === 'k') { s = c.createOscillator(); s.frequency.setValueAtTime(150, t); s.frequency.exponentialRampToValueAtTime(38, t + .13); env(g, .26); s.connect(e); s.start(t); s.stop(t + .3); } else { s = c.createBufferSource(); s.buffer = this.nbuf; s.loop = true; const f = c.createBiquadFilter(); f.type = kind === 's' ? 'bandpass' : kind === 'm' ? 'lowpass' : 'highpass'; f.frequency.value = kind === 's' ? 1900 : kind === 'm' ? 160 : 7600; f.Q.value = kind === 's' ? .7 : .9; env(g, kind === 's' ? .18 : kind === 'm' ? .9 : .045); s.connect(f).connect(e); s.start(t, Math.random()); s.stop(t + 1); if (kind === 'm') { const w = c.createGain(); w.gain.value = .5; e.connect(w).connect(this.mrev); } } s.onended = () => e.disconnect(); }
  _step(S, m, t, sp) {
    const st = m.step % 16, bar = Math.floor(m.step / 16), ch = S.prog[Math.floor(bar / (S.hold || 1)) % S.prog.length], h = m.heat; const f = n => S.root * Math.pow(2, n / 12);
    if (st === 0 && bar % (S.hold || 1) === 0) { const L = sp * 16 * (S.hold || 1) * 1.02; for (const n of ch.c) this._note(t, f(n + 12), L, S.pad, { cut: 260 + h * 240, cut1: 700 + h * 260, det: 9, a: L * .3, wet: .5 }); this._note(t, f(ch.b) / 2, L, S.pad * 1.7, { type: 'sine', cut: 300, a: .2 }); }
    if (S.dread) { if (st === 0 && bar % 2 === 0) this._hit(t, 'm', .7); if (h > 1 && (st === 0 || st === 6 || st === 10)) this._hit(t, 'm', .4 + h * .1); if (h > 2 && st % 4 === 2) this._note(t, f(ch.b), sp * 1.6, .10, { cut: 420, cut1: 120, q: 3 }); if (bar % 4 === 3 && st === 8) this._note(t, f(ch.c[2] + 12), sp * 9, .035, { type: 'triangle', cut: 1600, a: .3, wet: .9 }); return; }
    if (h >= 1 && S.bass[st]) this._note(t, f(ch.b + (S.bass[st] - 1) * 12), sp * 1.5, .15, { cut: 380 + h * 320, cut1: 110, q: 5 });
    if (h >= 1 && st % 2 === 0) this._hit(t, 'h', st % 4 === 2 ? .07 : .035); if (h >= 2) { if (S.kick[st]) { this._hit(t, 'k', .52); this.duck.gain.setValueAtTime(.72, t); this.duck.gain.linearRampToValueAtTime(1, t + sp * 2.4); } if (st === 4 || st === 12) this._hit(t, 's', .22); const n = ch.c[(m.step * S.arp) % ch.c.length] + (m.step % 6 === 5 ? 24 : 12); this._note(t, f(n), sp * 1.4, .038, { type: 'square', cut: 1100 + 800 * Math.sin(m.step * .11), cut1: 300, q: 4, wet: .35 }); }
    if (h >= 1 && h < 2 && st === 0) this._hit(t, 'k', .28); if (h >= 3) { if (st === 14 && bar % 2) this._hit(t, 's', .14); const L = S.lead[(bar % 4) * 4 + (st >> 2)]; if (st % 4 === 0 && L !== null && L !== undefined) this._note(t, f(L + 24), sp * 5, .055, { cut: 2400, cut1: 900, det: 7, a: .02, wet: .4 }); }
  }
}
const SCORE = {
  menu: { bpm: 82, root: 73.42, hold: 2, pad: .045, arp: 3, prog: [min(0), maj(-4), maj(3), min(-2)], bass: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0], kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], lead: [] },
  battle: { bpm: 126, root: 82.41, pad: .030, arp: 5, prog: [min(0), min(0), maj(-4), maj(-2)], bass: [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 2, 0], kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1], lead: [7, null, 3, null, 0, null, null, null, 8, null, 7, null, 5, null, 10, null] },
  boss: { bpm: 144, root: 65.41, pad: .034, arp: 7, prog: [min(0), maj(1), min(0), maj(-2)], bass: [1, 1, 0, 1, 1, 0, 1, 2, 1, 1, 0, 1, 2, 0, 1, 1], kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0], lead: [12, null, 10, 8, 13, null, 8, null, 7, null, 12, 15, 10, null, 5, null] },
  dread: { bpm: 58, root: 55, hold: 2, pad: .06, arp: 1, dread: true, prog: [min(0), maj(1), min(0), min(-2)], bass: [], kick: [], lead: [] },
};
