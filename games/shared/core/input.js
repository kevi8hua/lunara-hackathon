// Keyboard, mouse and multi-touch, including a stage that rotates itself when a phone is held upright.
import { clamp, isTouch } from './util.js';

/** A press shorter than SLIP (in ms) is a tap, and a thumb may slip as much as ROLL (in px) in it. */
const SLIP = 260, ROLL = 28;

export class Input {
  constructor(stage) {
    this.stage = stage; this.keys = new Set(); this.hits = new Set(); this.ups = new Set(); this.mouse = { x: 0, y: 0, dx: 0, dy: 0, b: 0, wheel: 0, seen: false }; this.touch = isTouch(); this.rot = false; this.W = innerWidth; this.H = innerHeight; this.onResize = null; this.onKey = null; this.onAway = null; this.enabled = true; this.haptic = true; this.bzT = this.bzP = 0;
    addEventListener('keydown', e => { if (e.target?.matches?.('textarea,input:not([type="range"])')) return; if (!this.grab()) this._roam(e); else if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (e.repeat) { this.keys.add(e.code); return; } /* still held after the window was left */ this.touch = false; this.keys.add(e.code); this.hits.add(e.code); this.onKey && this.onKey(e.code, true); });
    addEventListener('keyup', e => { this.keys.delete(e.code); if (/^(Meta|OS)/.test(e.code)) this.keys.clear(); /* a Mac does not tell of keys let go while Cmd is down */ this.ups.add(e.code); this.onKey && this.onKey(e.code, false); }); const drop = () => { this.keys.clear(); this.mouse.b = 0; }; addEventListener('blur', () => { drop(); setTimeout(() => { if (!this.touch && !document.hasFocus() && this.onAway) this.onAway(); }, 120); }); /* on a computer nobody can steer a window that has lost the keys */ document.addEventListener('visibilitychange', () => { if (document.hidden) drop(); });
    for (const n of ['contextmenu', 'dragstart']) stage.addEventListener(n, e => e.preventDefault()); /* nor may the browser drag a picture away from under a press */
    this._presses(); this._sliders(stage); this._lists(stage);
    stage.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const [x, y] = this.map(e.clientX, e.clientY), m = this.mouse; const mx = e.movementX || x - m.x, my = e.movementY || y - m.y; if (!document.pointerLockElement || (Math.abs(mx) < 400 && Math.abs(my) < 400)) { m.dx += mx; m.dy += my; } /* some browsers report one huge jump as the pointer locks */ m.x = x; m.y = y; m.seen = true; });
    stage.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { this.touch = true; if (document.pointerLockElement) document.exitPointerLock(); return; } this.touch = false; const [x, y] = this.map(e.clientX, e.clientY); this.mouse.x = x; this.mouse.y = y; if (e.target.closest?.('button,.ui,input,a')) return; this.mouse.b |= 1 << e.button; this.hits.add('Mouse' + e.button); });
    addEventListener('pointerup', e => { if (e.pointerType === 'touch') return; this.mouse.b &= ~(1 << e.button); this.ups.add('Mouse' + e.button); });
    stage.addEventListener('wheel', e => { if (e.target.closest?.('.scroll')) return; this.mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false }); stage.addEventListener('touchmove', e => { if (e.cancelable && !e.target.closest?.('.scroll')) e.preventDefault(); }, { passive: false });
    const fit = () => this.fit(); addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250)); this.fit();
  }
  /** An upright phone or tablet gets the whole stage turned 90 degrees, so play is always landscape. A narrow window on a computer keeps its shape and gets a stacked layout (.w9, .w6), or a side by side one when it is short as well (.side). */
  fit() { const w = innerWidth, h = innerHeight, hand = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 560), rot = hand && h > w * 1.05; this.rot = rot; this.W = rot ? h : w; this.H = rot ? w : h; const s = this.stage.style; s.width = this.W + 'px'; s.height = this.H + 'px'; s.transformOrigin = '0 0'; s.transform = rot ? `translateX(${w}px) rotate(90deg)` : 'none'; this.stage.classList.toggle('rot', rot); for (const [c, on] of [['compact', this.H < 520], ['w9', this.W < 900], ['w6', this.W < 620], ['side', this.W < 900 && this.W >= 520 && this.H < 740]]) this.stage.classList.toggle(c, on); this.onResize && this.onResize(this.W, this.H); }
  map(cx, cy) { return this.rot ? [cy, innerWidth - cx] : [cx, cy]; }
  /** Can this device shake at all? (No iPhone can, from a web page.) */
  get shakes() { return this.touch && !!navigator.vibrate; }
  /** A short shake of the phone: milliseconds, or a pattern of on, off, on. A lighter one never cuts off a stronger one that is still running. `haptic` is the player's setting; before the first tap the browser refuses and complains, so nothing is asked of it until then. */
  buzz(p, rank = 1) { const t = performance.now(); if (!this.haptic || !this.shakes || document.hidden || !navigator.userActivation?.hasBeenActive || (t < this.bzT && rank < this.bzP)) return false; this.bzT = t + 20 + (Array.isArray(p) ? p.reduce((a, b) => a + b, 0) : p); this.bzP = rank; try { return navigator.vibrate(p); } catch { return false; } }
  /** Controls that are worked by dragging: Android holds back the first 15 pixels or so of a finger's way unless the page claims the touch as it begins. */
  claim(...els) { for (const e of els) e.addEventListener('touchstart', q => { if (q.cancelable) q.preventDefault(); }, { passive: false }); }
  /** The free area beside round keys: a finger that lands just next to a key means that key. `now()` gives the keys that answer at once and within how many pixels, `tap()` those that answer only when the finger lifts again without having moved (a stroke that begins there is a stroke). `down`, `move` and `up` are for fingers that mean the area itself: each of them works for itself, so a palm that rests there is in nobody's way. */
  area(el, { now, tap, down, move, up }) {
    const off = (k, x, y) => { const r = k.getBoundingClientRect(); return r.width ? Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2) - r.width / 2 : 1e9; }, near = (x, y, [keys, pad]) => { let b = null, s = pad; for (const k of keys) { const d = off(k, x, y); if (d < s) { s = d; b = k; } } return b; };
    const give = (b, type, e) => b.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, clientX: e.clientX, clientY: e.clientY, buttons: type === 'pointerup' ? 0 : 1, pressure: e.pressure, width: e.width, height: e.height })), own = new Map(), hand = (b, e) => { own.set(e.pointerId, b); give(b, 'pointerdown', e); }, beside = e => { const b = e.target.closest?.('button'), r = b && b.getBoundingClientRect(); return !!b && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) && document.elementFromPoint(e.clientX, e.clientY) === el; }, F = new Map(); let t0 = 0; this.claim(el);
    /* the browser moves the press of a first finger, never that of a second, onto a button up to 16 px away: what lies outside the key's circle is sorted here, the same for every finger; beside any other button a stroke is a stroke too, and a short tap still gets that button its click from the browser */ this.stage.addEventListener('pointerdown', e => { if (!e.isTrusted || e.pointerType === 'mouse') return; const k = [...now()[0], ...tap()[0]].find(k => k.contains(e.target)); if (k ? off(k, e.clientX, e.clientY) <= 0 : !beside(e)) return; e.preventDefault(); e.stopImmediatePropagation(); t0 = e.timeStamp; hand(el, e); }, true);
    /* a finger that was handed over stays with its new key, also where the browser does not go along with that (it refuses while the mouse is locked) */ for (const n of ['pointermove', 'pointerup', 'pointercancel']) addEventListener(n, e => { const b = e.isTrusted && own.get(e.pointerId); if (!b) return; if (n !== 'pointermove') own.delete(e.pointerId); if (b.contains(e.target)) return; e.stopImmediatePropagation(); give(b, n, e); }, true);
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button) return; const b = e.pointerType === 'mouse' ? null : near(e.clientX, e.clientY, now()); if (b) { e.preventDefault(); e.stopImmediatePropagation(); hand(b, e); return; } if (F.has(e.pointerId)) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } if (e.isTrusted) t0 = e.timeStamp; const [x, y] = this.map(e.clientX, e.clientY), pace = new Pace(this); pace.start({ timeStamp: t0 }); F.set(e.pointerId, { x, y, t0, pace, far: 0, cx: e.clientX, cy: e.clientY }); down && down(); });
    el.addEventListener('pointermove', e => { const f = F.get(e.pointerId); if (!f) return; const [x, y] = this.map(e.clientX, e.clientY), dx = x - f.x, dy = y - f.y; f.x = x; f.y = y; f.far = Math.max(f.far, Math.hypot(e.clientX - f.cx, e.clientY - f.cy)); move && move(dx, dy, f.pace.move(e, dx, dy)); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, e => { const f = F.get(e.pointerId); if (!f) return; F.delete(e.pointerId); up && up(); if (n !== 'pointerup' || e.pointerType === 'mouse' || f.far > 10 || e.timeStamp - f.t0 > SLIP || this.made?.id === e.pointerId) return; const b = near(f.cx, f.cy, tap()); if (b) { give(b, 'pointerdown', e); give(b, 'pointerup', e); } });
  }
  /** Hand the keyboard to a button; before the first click or key the browser would refuse. */
  focus(b) { if (b && !this.touch && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) b.focus({ preventScroll: true }); }
  /** True while the keys belong to the game; menus keep Tab, Space and the arrows. */
  grab() { return true; }
  /** Arrow keys walk between the buttons of whatever page or sheet is open. */
  _roam(e) {
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.code], root = d && ['modal', 'menu'].map(i => document.getElementById(i)).find(r => r && r.innerHTML), a = document.activeElement; if (!root || (a && a.matches('input[type="range"]') && d[0])) return;
    const L = [...root.querySelectorAll('button:not(:disabled),input,a[href]')].filter(b => b.getClientRects().length); if (!L.length) return; e.preventDefault(); if (!L.includes(a)) return L[0].focus(); const c = b => { const r = b.getBoundingClientRect(); return [(r.left + r.right) / 2, (r.top + r.bottom) / 2]; }, [x, y] = c(a); let best = null, bs = 1e9;
    for (const b of L) { if (b === a) continue; const [u, v] = c(b), f = (u - x) * d[0] + (v - y) * d[1], s = Math.abs((u - x) * d[1]) + Math.abs((v - y) * d[0]); if (f > 4 && f + s * 2.2 < bs) { bs = f + s * 2.2; best = b; } } if (best) best.focus();
  }
  /** Two rules for every button. First: a tap is a click, also where the browser makes none: while another finger is on the glass, when the thumb slips by a few pixels, when it stays a little longer, or when it lands just beside. Keys that handle a press themselves are left alone. Second: see shield(). */
  _presses() {
    const F = new Map(), start = new Map(), now = () => performance.now(), page = b => b.closest('#menu,#modal'), stop = e => { e.stopImmediatePropagation(); e.preventDefault(); }, at = e => (e.timeStamp > 0 && e.timeStamp < now() ? e.timeStamp : now()); /* when it was pressed, not when a slow frame lets us hear of it */ let key = null, last; this.made = null; this.safe = this.calm = this.most = 0;
    const press = e => { const t = at(e); if (this.calm && t < this.safe) { this.safe = Math.min(this.most, Math.max(this.safe, t + this.calm)); this._ripe(); } return t; };
    addEventListener('pointerdown', e => { const t = press(e); last = e.pointerId; if (this.made?.id === last) this.made = null; /* some browsers use a finger's number again */ if (start.size > 20) start.clear(); start.set(last, t); if (e.pointerType !== 'touch') return; F.set(last, { t, e, b: e.target.closest?.('button'), two: false, x: e.clientX, y: e.clientY, far: 0 }); if (F.size > 1) for (const f of F.values()) f.two = true; }, true);
    addEventListener('keydown', e => { if (e.repeat) return; if (/^(Digit|Numpad)\d$/.test(e.code)) press(e); else if (/^(Space|Enter|NumpadEnter)$/.test(e.code)) key = { c: e.code, t: press(e), up: 0 }; }, true); addEventListener('keyup', e => { if (key && key.c === e.code) key.up = now(); }, true); addEventListener('blur', () => { key = null; });
    const way = (f, e) => (f.far = Math.max(f.far, Math.hypot(e.clientX - f.x, e.clientY - f.y))); addEventListener('pointermove', e => { const f = F.get(e.pointerId); if (f) way(f, e); }, true);
    const up = e => { const f = F.get(e.pointerId); F.delete(e.pointerId); if (!f || e.type !== 'pointerup') return; const far = way(f, e), ms = at(e) - f.t, b = f.b || (ms <= SLIP && far <= 10 && this._close(f.x, f.y)); if (!b || b.disabled || (page(b) && (f.t < this.safe || (!f.b && !f.two)))) return;
      if (f.b && (f.e.defaultPrevented || far > ROLL || ms > 1200 || !(f.two || far > 6 || ms > 400) /* the browser's own click */ || (ms > SLIP && document.elementFromPoint(e.clientX, e.clientY)?.closest('button') !== b))) return; this.made = { b, id: e.pointerId, t: now() }; b.click(); };
    addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true); document.addEventListener('visibilitychange', () => F.clear());
    /* when did the press behind this click begin? Clicks without one (a screen reader's) count from now */
    const began = e => (e.detail === 0 ? key && (!key.up || now() - key.up < 90) && key.t : start.get(e.pointerId ?? last)) || now();
    addEventListener('click', e => { if (!e.isTrusted || !e.target.closest) return; const m = this.made; if (m && (e.pointerId === m.id || (e.pointerId === undefined && now() - m.t < 400 && (e.target.closest('button') === m.b || !m.b.isConnected)))) { this.made = null; stop(e); } /* this finger has had its click */ else if (page(e.target) && began(e) < this.safe) stop(e); }, true);
  }
  /** The small button that lies closest to a point, 12 px at most from the edge you see. Round keys take care of what lands beside them in area(). */
  _close(x, y) { for (const r of [4, 8, 12]) for (let a = 0; a < 8; a++) { const b = document.elementFromPoint(x + Math.cos(a * Math.PI / 4) * r, y + Math.sin(a * Math.PI / 4) * r)?.closest('button'); if (!b) continue; const q = b.getBoundingClientRect(); return b.matches('.k') || Math.hypot(Math.max(q.left - x, x - q.right, 0), Math.max(q.top - y, y - q.bottom, 0)) > 12.5 ? null : b; } return null; }
  /** Still too early for the page that has just come up? */
  get early() { return performance.now() < this.safe; }
  /** A page that has just come up must not take a press meant for whatever lay there before: in #menu and #modal only a press that begins `ms` from now, or later, counts. With `calm`, every press before that starts a new wait of that length (2.6 s at the very most), for thumbs that are still hammering; the stage carries the class `early` meanwhile. */
  shield(ms = 320, calm = 0) {
    const t = performance.now(), n = this.turn = (this.turn || 0) + 1; this.safe = t + ms; this.calm = calm; this.most = t + 2600; this._ripe();
    /* nobody can mean a button that has not been on the screen for a moment: when the first picture of the page took long, the wait begins with that picture */
    requestAnimationFrame(() => requestAnimationFrame(() => { const now = performance.now(); if (this.turn === n && now + 200 > this.safe) { this.safe = now + 200; this.most = Math.max(this.most, this.safe); this._ripe(); } }));
  }
  _ripe() { clearTimeout(this.ripeT); const left = this.safe - performance.now(), on = this.calm > 0 && left > 0; this.stage.classList.toggle('early', on); if (on) this.ripeT = setTimeout(() => this._ripe(), left + 4); }
  /** A list says when it goes on below its edge: class `more`, which fades the last lines. */
  _lists(stage) {
    const mark = e => e.classList.toggle('more', e.scrollHeight - e.clientHeight - e.scrollTop > 6 && getComputedStyle(e).overflowY !== 'visible'), all = () => { for (const e of stage.querySelectorAll('#menu .scroll, #modal .scroll')) mark(e); };
    stage.addEventListener('scroll', e => { if (e.target.matches?.('.scroll')) mark(e.target); }, { capture: true, passive: true }); const o = new MutationObserver(all); for (const id of ['menu', 'modal']) { const e = document.getElementById(id); if (e) o.observe(e, { childList: true, subtree: true }); } addEventListener('resize', () => setTimeout(all, 60)); stage.addEventListener('animationend', all); document.fonts?.ready.then(all);
  }
  /** A thumb that pushes a list along and happens to land on a slider must not set it. A browser sets a slider as soon as it is touched, so fingers go through it (see the style sheets) and it is worked from here: by a stroke along it, or by a tap that did not just stop the list. */
  _sliders(stage) {
    let S = null, rolled = -1e9; stage.addEventListener('scroll', () => { rolled = performance.now(); }, { capture: true, passive: true }); const tell = (r, n) => r.dispatchEvent(new Event(n, { bubbles: true })), set = (r, v) => { const was = r.value; r.value = v; if (r.value !== was) tell(r, 'input'); };
    const put = (r, x) => { const b = r.getBoundingClientRect(), [a, l] = this.rot ? [b.top, b.height] : [b.left, b.width], lo = +r.min || 0, hi = +r.max || 1, st = +r.step || .01; if (l > 16) set(r, String(lo + Math.round(clamp((x - a - 8) / (l - 16), 0, 1) * (hi - lo) / st) * st)); };
    stage.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch' || S || e.timeStamp < this.safe) return; const r = [...e.target.children].find(c => { if (!c.matches('input[type="range"]') || c.disabled) return false; const b = c.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; }); if (!r) return; const [x, y] = this.map(e.clientX, e.clientY); S = { id: e.pointerId, r, x, y, was: r.value, on: false, tap: performance.now() - rolled > 120 }; });
    addEventListener('pointermove', e => { if (e.pointerId !== S?.id) return; const [x, y] = this.map(e.clientX, e.clientY), dx = Math.abs(x - S.x), dy = Math.abs(y - S.y); if (!S.on) { if (Math.max(dx, dy) < 8) return; if (dy >= dx) { S = null; return; } S.on = true; } put(S.r, x); });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (e.pointerId !== S?.id) return; const q = S; S = null; if (n === 'pointercancel') set(q.r, q.was); /* the browser scrolls after all */ else if (!q.on && q.tap) put(q.r, q.x); if (q.r.value !== q.was) tell(q.r, 'change'); });
  }
  down(...c) { return this.enabled && c.some(k => this.keys.has(k)); }
  hit(...c) { return this.enabled && c.some(k => this.hits.has(k)); }
  up(...c) { return c.some(k => this.ups.has(k)); }
  btn(i) { return this.enabled && !!(this.mouse.b & (1 << i)); }
  /** Call once at the end of every frame. */
  flush() { this.hits.clear(); this.ups.clear(); this.mouse.dx = this.mouse.dy = 0; this.mouse.wheel = 0; }
}

/** Speed of a finger in pixels per second on a screen 390 high, smoothed over the last few moves. */
export class Pace {
  constructor(input) { this.in = input; this.t = this.v = 0; }
  start(e) { this.t = e.timeStamp; this.v = 0; }
  move(e, dx, dy) { const dt = clamp(e.timeStamp - this.t, 4, 120); this.t = e.timeStamp; this.v += (Math.hypot(dx, dy) / dt * 1000 * 390 / this.in.H - this.v) * (1 - Math.exp(-dt / 38)); return this.v; }
}
const ease = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** How far a stroke turns the view for its speed: `lo` for a slow one, 1 at an ordinary 260 px/s, `hi` for a flick. */
export const gear = (v, lo, hi) => v < 260 ? lo + (1 - lo) * ease(v, 30, 260) : 1 + (hi - 1) * ease(v, 260, 1400);

/** Floating thumb stick: the base appears where the thumb lands and comes along when the thumb goes past its rim, so that turning round answers at once. The value starts from zero at the edge of the dead zone and is full a little before the rim. While it rests (a pause, a page, a camera cut) it gives nothing; a thumb that is still there when it wakes goes on steering. Of several fingers on its side the one that means it steers: a new one, or one that moves off, takes over from one that hardly pushes (a palm that rests there); when the steering one lifts, the next goes on from where it is. */
export class Stick {
  constructor(input, zone, base, knob, { r = 56, dead = .12, full = .94 } = {}) {
    this.x = this.y = 0; this.on = this.idle = false; this.id = null; this.r = r; this.dead = dead; this.full = full; this.in = input; this.base = base; this.knob = knob; const home = () => { base.style.transform = ''; knob.style.transform = ''; base.classList.remove('live'); }, wait = new Map(), at = e => input.map(e.clientX, e.clientY), slack = () => Math.hypot(this.x, this.y) < .35, none = () => [[], 0]; /* a stroke that begins just beside a button is one for the stick */ input.area(zone, { now: none, tap: none });
    /* finger `id` steers from now on: it began at x, y and is at u, v. The one before it waits: `o` where it stood then, `q` where it is */ const aside = () => { if (this.id !== null) wait.set(this.id, { o: [this.px, this.py], q: [this.px, this.py] }); }, take = (id, [x, y], [u, v]) => { wait.delete(id); home(); const b = base.getBoundingClientRect(); [this.bx, this.by] = input.map(b.left + b.width / 2, b.top + b.height / 2); this.id = id; this.ox = x; this.oy = y; this.px = u; this.py = v; this.x = this.y = 0; this._go(); };
    zone.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button) return; e.preventDefault(); try { zone.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } const q = at(e); this.idle = false; if (this.id !== null && !slack()) { wait.set(e.pointerId, { o: q, q }); return; } aside(); take(e.pointerId, q, q); }); this._go = () => { if (this.idle || this.id === null) return; this.on = true; base.classList.add('live'); this._mv(this.px, this.py); };
    zone.addEventListener('pointermove', e => { const q = at(e), w = wait.get(e.pointerId); if (e.pointerId === this.id) { [this.px, this.py] = q; this._go(); } else if (w) { w.q = q; if (slack() && Math.hypot(q[0] - w.o[0], q[1] - w.o[1]) > 12) { aside(); take(e.pointerId, w.o, q); } } });
    this.rest = () => { this.idle = true; this.on = false; this.x = this.y = 0; home(); }; this.wake = () => { this.idle = false; this._go(); }; const end = e => { if (wait.delete(e.pointerId) || e.pointerId !== this.id) return; this.id = null; this.on = false; this.x = this.y = 0; home(); const n = [...wait].pop(); if (n) take(n[0], n[1].q, n[1].q); }; for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, end);
  }
  _mv(x, y) {
    const r = this.r; let dx = x - this.ox, dy = y - this.oy, l = Math.hypot(dx, dy); if (l > r) { this.ox += dx * (1 - r / l); this.oy += dy * (1 - r / l); dx *= r / l; dy *= r / l; l = r; } this.base.style.transform = `translate(${this.ox - this.bx}px,${this.oy - this.by}px)`; this.knob.style.transform = `translate(${dx}px,${dy}px)`;
    /* a thumb that lands close to the left or lower edge has less way to go: full speed is reached sooner there */
    const ux = dx / (l || 1), uy = dy / (l || 1), room = Math.min(ux < 0 ? (this.ox - 12) / -ux : r, uy > 0 ? (this.in.H - 12 - this.oy) / uy : r), k = clamp((l / clamp(room, r * .34, r) - this.dead) / (this.full - this.dead), 0, 1); this.x = ux * k; this.y = uy * k;
  }
}

/** The ring that shows an aim, and the cross to drop it on, shared by all wheels of a pad: the ring belongs to the wheel that moved last, the cross stays for as long as any open wheel could be dropped there. */
export class Dial {
  constructor(input, ring, cancel) { Object.assign(this, { in: input, ring, knob: ring.firstElementChild, cancel, open: [], at: null }); }
  /** `w` has moved (`on`), or has closed. */
  put(w, on) {
    if (!on && !this.open.includes(w)) return; const I = this.in, R = this.ring, L = this.open = this.open.filter(q => q !== w); if (on) L.push(w); const t = L[L.length - 1] || null;
    if (t && t !== this.at) { const b = t.btn.getBoundingClientRect(), p = R.parentElement.getBoundingClientRect(), [cx, cy] = I.map(b.left + b.width / 2, b.top + b.height / 2), [px, py] = I.rot ? I.map(p.right, p.top) : [p.left, p.top]; R.style.left = cx - px + 'px'; R.style.top = cy - py + 'px'; } this.at = t; if (t) this.knob.style.transform = `translate(${t.x * t.r}px,${t.y * t.r}px)`;
    R.classList.toggle('on', !!t); this.cancel.classList.toggle('on', L.some(q => q.drop)); this.cancel.classList.toggle('hot', L.some(q => q.over));
  }
  /** The last moved wheel out of `list` that is aiming by hand. */
  aiming(list) { return this.open.findLast(w => w.dragged && list.includes(w)); }
}

/** Button with a drag wheel: a tap acts by itself, a drag aims, back in the middle it acts by itself again, dropped on the cross of its `dial` (with `drop`) it does nothing. `dragged`: aimed by hand at this moment; `open`: the wheel is out; `l`: pixels from where the finger landed. A tap may slip `tap` pixels, and `roll` more while it is shorter than SLIP; `leak`: how fast (per second) the middle creeps after a thumb that slides without meaning to; `follow`: beyond so many radii the middle comes along, as with the stick; `relay`: when the finger lifts while another is on the same key, that one holds it. Rests and wakes like the stick; let go while it rests, it does nothing. */
export class Wheel {
  constructor(input, btn, { dial, drop = false, relay = false, r = 72, tap = 14, roll = 12, leak = 0, follow = 0, start, aim, cast }) {
    Object.assign(this, { btn, drop, r, id: null, x: 0, y: 0, k: 0, l: 0, age: 0, dragged: false, open: false, over: false, idle: false }); input.claim(btn); const more = new Map(), at = e => input.map(e.clientX, e.clientY);
    /* anywhere in the circle you see; the 8 px around it and the corner behind it only once the finger has left the aiming ring */ const far = (b, x, y) => Math.hypot(x - b.left - b.width / 2, y - b.top - b.height / 2), over = (cx, cy) => { if (!drop) return false; const b = dial.cancel.getBoundingClientRect(); return far(b, cx, cy) <= b.width / 2 || (cx > b.left - 8 && cx < b.right + 8 && cy > b.top - 8 && cy < b.bottom + 8 && far(btn.getBoundingClientRect(), cx, cy) >= r + 8); };
    /* a finger that has gone a short way and stays there means it, too: told by its own clock, not by the frames */ const mean = ms => !leak && !this.dragged && this.l > tap && ms > SLIP && (this.dragged = this.open = true);
    const show = on => { btn.classList.toggle('held', on); dial.put(this, on && this.open); }, begin = (id, [x, y], t) => { this.id = id; this.ox = x; this.oy = y; this.x = this.y = this.k = this.l = this.age = 0; this.t0 = this.t = t; this.dragged = this.open = this.over = false; if (!this.idle) show(true); }; /* only a finger that was already down rests; a new press is a press */
    btn.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button) return; if (this.id !== null) { if (relay) more.set(e.pointerId, at(e)); return; } e.preventDefault(); e.stopPropagation(); try { btn.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } this.idle = false; begin(e.pointerId, at(e), e.timeStamp); start && start(this); });
    btn.addEventListener('pointermove', e => { if (more.has(e.pointerId)) more.set(e.pointerId, at(e)); if (e.pointerId !== this.id) return; const [x, y] = at(e); let dx = x - this.ox, dy = y - this.oy; const pull = k => { this.ox += dx * k; this.oy += dy * k; dx = x - this.ox; dy = y - this.oy; }; if (leak && !this.open) pull(1 - Math.exp(Math.max(this.t - e.timeStamp, -100) * leak / 1000)); /* the time before a stroke, at rest, does not count */ if (follow && this.open && Math.hypot(dx, dy) > follow * r) pull(1 - follow * r / Math.hypot(dx, dy)); this.t = e.timeStamp; const l = this.l = Math.hypot(dx, dy), c = Math.min(l, r) / r;
      this.x = dx / (l || 1) * c; this.y = dy / (l || 1) * c; this.k = c; if (!this.dragged && l > (this.t - this.t0 < SLIP ? tap + roll : tap)) this.dragged = this.open = true; else if (this.dragged && l < tap * .6) this.dragged = false; if (!this.open || this.idle) return; show(true); /* now the cross can be measured */ const o = over(e.clientX, e.clientY); if (o !== this.over) { this.over = o; show(true); } aim && aim(this); });
    const end = (e, ok) => { if (more.delete(e.pointerId) || e.pointerId !== this.id) return; const o = !ok || this.idle || (this.open && over(e.clientX, e.clientY)); /* measured first: show(false) can take the cross off the screen */ mean(e.timeStamp - this.t0); this.id = null; this.over = false; show(false); const [n] = more; if (n) { more.delete(n[0]); begin(...n, e.timeStamp); } else if (!o && cast) cast(this); }; btn.addEventListener('pointerup', e => end(e, true)); btn.addEventListener('pointercancel', e => end(e, false));
    this.rest = () => { this.idle = true; this.over = false; show(false); }; this.wake = () => { this.idle = false; if (this.id !== null) show(true); };
    /** Once a frame, for the finger that stands still. */
    this.tick = dt => { if (!this.held) return; this.age += dt; if (mean(this.age * 1000)) show(true); };
  }
  get held() { return this.id !== null && !this.idle; }
}
