// Keyboard, mouse and multi-touch, including a stage that rotates itself when a phone is held upright.
import { clamp, isTouch } from './util.js';

export class Input {
  constructor(stage) {
    this.stage = stage; this.keys = new Set(); this.hits = new Set(); this.ups = new Set(); this.mouse = { x: 0, y: 0, dx: 0, dy: 0, b: 0, wheel: 0, seen: false }; this.touch = isTouch(); this.rot = false; this.W = innerWidth; this.H = innerHeight; this.onResize = null; this.onKey = null; this.enabled = true; this.haptic = true; this.bzT = this.bzP = 0;
    addEventListener('keydown', e => { if (e.target?.matches?.('textarea,input:not([type="range"])')) return; if (!this.grab()) this._roam(e); else if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (e.repeat) return; this.touch = false; this.keys.add(e.code); this.hits.add(e.code); this.onKey && this.onKey(e.code, true); });
    addEventListener('keyup', e => { this.keys.delete(e.code); this.ups.add(e.code); this.onKey && this.onKey(e.code, false); }); const drop = () => { this.keys.clear(); this.mouse.b = 0; }; addEventListener('blur', drop); document.addEventListener('visibilitychange', () => { if (document.hidden) drop(); });
    stage.addEventListener('contextmenu', e => e.preventDefault());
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
  /** The free area beside round keys: a finger that lands just next to a key means that key. `now()` gives the keys that answer at once and within how many pixels, `tap()` those that answer only when the finger lifts again without having moved (a stroke that begins there is a stroke). `down`, `move` and `up` are for fingers that mean the area itself. */
  area(el, { now, tap, down, move, up }) {
    const off = (k, x, y) => { const r = k.getBoundingClientRect(); return r.width ? Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2) - r.width / 2 : 1e9; }, near = (x, y, [keys, pad]) => { let b = null, s = pad; for (const k of keys) { const d = off(k, x, y); if (d < s) { s = d; b = k; } } return b; };
    const give = (b, type, e) => b.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, clientX: e.clientX, clientY: e.clientY, buttons: type === 'pointerup' ? 0 : 1, pressure: e.pressure, width: e.width, height: e.height })), own = new Map(), hand = (b, e) => { own.set(e.pointerId, b); give(b, 'pointerdown', e); }, beside = e => { const b = e.target.closest?.('button'), r = b && b.getBoundingClientRect(); return !!b && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) && document.elementFromPoint(e.clientX, e.clientY) === el; }, pace = new Pace(this); let id = null, x = 0, y = 0, far = 0, t0 = 0, cx = 0, cy = 0; this.claim(el);
    /* the browser moves the press of a first finger, never that of a second, onto a button up to 16 px away: what lies outside the key's circle is sorted here, the same for every finger; beside any other button a stroke is a stroke too, and a short tap still gets that button its click from the browser */ this.stage.addEventListener('pointerdown', e => { if (!e.isTrusted || e.pointerType === 'mouse') return; const k = [...now()[0], ...tap()[0]].find(k => k.contains(e.target)); if (k ? off(k, e.clientX, e.clientY) <= 0 : !beside(e)) return; e.preventDefault(); e.stopImmediatePropagation(); t0 = e.timeStamp; hand(el, e); }, true);
    /* a finger that was handed over stays with its new key, also where the browser does not go along with that (it refuses while the mouse is locked) */ for (const n of ['pointermove', 'pointerup', 'pointercancel']) addEventListener(n, e => { const b = e.isTrusted && own.get(e.pointerId); if (!b) return; if (n !== 'pointermove') own.delete(e.pointerId); if (b.contains(e.target)) return; e.stopImmediatePropagation(); give(b, n, e); }, true);
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button) return; const b = e.pointerType === 'mouse' ? null : near(e.clientX, e.clientY, now()); if (b) { e.preventDefault(); e.stopImmediatePropagation(); hand(b, e); return; } if (id !== null) return; e.preventDefault(); id = e.pointerId; try { el.setPointerCapture(id); } catch { /* pointer already gone */ } [x, y] = this.map(e.clientX, e.clientY); far = 0; if (e.isTrusted) t0 = e.timeStamp; cx = e.clientX; cy = e.clientY; pace.start({ timeStamp: t0 }); down && down(); });
    el.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const [u, v] = this.map(e.clientX, e.clientY), dx = u - x, dy = v - y; x = u; y = v; far = Math.max(far, Math.hypot(e.clientX - cx, e.clientY - cy)); move && move(dx, dy, pace.move(e, dx, dy)); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, e => { if (e.pointerId !== id) return; id = null; up && up(); if (n !== 'pointerup' || e.pointerType === 'mouse' || far > 10 || e.timeStamp - t0 > 260) return; const b = near(cx, cy, tap()); if (b) { give(b, 'pointerdown', e); give(b, 'pointerup', e); } });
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
  /** Two rules for every button. First: while one finger is down the browser makes no click for another, so a short tap by a second finger gets its click here. Second: see shield(). */
  _presses() {
    const F = new Map(), start = new Map(), now = () => performance.now(), page = b => b.closest('#menu,#modal'), stop = e => { e.stopImmediatePropagation(); e.preventDefault(); }, at = e => (e.timeStamp > 0 && e.timeStamp < now() ? e.timeStamp : now()); /* when it was pressed, not when a slow frame lets us hear of it */ let key = null, last, made = null; this.safe = this.calm = this.most = 0;
    const press = e => { const t = at(e); if (this.calm && t < this.safe) { this.safe = Math.min(this.most, Math.max(this.safe, t + this.calm)); this._ripe(); } return t; };
    addEventListener('pointerdown', e => { const t = press(e); last = e.pointerId; if (start.size > 20) start.clear(); start.set(last, t); if (e.pointerType !== 'touch') return; F.set(last, { t, b: e.target.closest?.('button'), two: false }); if (F.size > 1) for (const f of F.values()) f.two = true; }, true);
    addEventListener('keydown', e => { if (e.repeat) return; if (/^(Digit|Numpad)\d$/.test(e.code)) press(e); else if (/^(Space|Enter|NumpadEnter)$/.test(e.code)) key = { c: e.code, t: press(e), up: 0 }; }, true); addEventListener('keyup', e => { if (key && key.c === e.code) key.up = now(); }, true); addEventListener('blur', () => { key = null; });
    const up = e => { const f = F.get(e.pointerId); F.delete(e.pointerId); if (!f || !f.two || !f.b || e.type !== 'pointerup' || at(e) - f.t > 1200 || f.b.disabled || (f.t < this.safe && page(f.b))) return; if (document.elementFromPoint(e.clientX, e.clientY)?.closest('button') !== f.b) return; made = { b: f.b, id: e.pointerId, t: now() }; f.b.click(); };
    addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true); document.addEventListener('visibilitychange', () => F.clear());
    /* when did the press behind this click begin? Clicks without one (a screen reader's) count from now */
    const began = e => (e.detail === 0 ? key && (!key.up || now() - key.up < 90) && key.t : start.get(e.pointerId ?? last)) || now();
    addEventListener('click', e => { if (!e.isTrusted || !e.target.closest) return; if (made && e.target.closest('button') === made.b && (e.pointerId === made.id || (e.pointerId === undefined && now() - made.t < 400))) { made = null; stop(e); } else if (page(e.target) && began(e) < this.safe) stop(e); }, true);
  }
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
  /** On a stage turned by CSS the browser still takes a drag along the screen for a scroll, so sliders are set by hand. */
  _sliders(stage) {
    stage.addEventListener('touchstart', e => {
      const r = this.rot && e.target.closest ? e.target.closest('input[type="range"]') : null; if (!r) return; if (e.cancelable) e.preventDefault(); const lo = +r.min || 0, hi = +r.max || 1, st = +r.step || .01;
      const put = t => { const b = r.getBoundingClientRect(), k = Math.max(0, Math.min(1, (t.clientY - b.top - 8) / (b.height - 16))); r.value = String(lo + Math.round(k * (hi - lo) / st) * st); r.dispatchEvent(new Event('input', { bubbles: true })); }; put(e.changedTouches[0]);
      const mv = q => { if (q.cancelable) q.preventDefault(); put(q.changedTouches[0]); }, up = () => { r.removeEventListener('touchmove', mv); r.removeEventListener('touchend', up); r.removeEventListener('touchcancel', up); r.dispatchEvent(new Event('change', { bubbles: true })); }; r.addEventListener('touchmove', mv, { passive: false }); r.addEventListener('touchend', up); r.addEventListener('touchcancel', up);
    }, { passive: false });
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

/** Floating thumb stick: the base appears where the thumb lands and comes along when the thumb goes past its rim, so that turning round answers at once. The value starts from zero at the edge of the dead zone and is full a little before the rim. */
export class Stick {
  constructor(input, zone, base, knob, { r = 56, dead = .12, full = .94 } = {}) {
    this.x = this.y = 0; this.on = false; this.id = null; this.r = r; this.dead = dead; this.full = full; this.in = input; this.base = base; this.knob = knob; const home = () => { base.style.transform = ''; knob.style.transform = ''; base.classList.remove('live'); }; input.claim(zone);
    zone.addEventListener('pointerdown', e => { if (this.id !== null || (e.pointerType === 'mouse' && e.button)) return; e.preventDefault(); this.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } const b = base.getBoundingClientRect(); [this.bx, this.by] = input.map(b.left + b.width / 2, b.top + b.height / 2); [this.ox, this.oy] = input.map(e.clientX, e.clientY); base.classList.add('live'); this.on = true; this._mv(this.ox, this.oy); });
    zone.addEventListener('pointermove', e => { if (e.pointerId === this.id) this._mv(...input.map(e.clientX, e.clientY)); });
    const end = e => { if (e.pointerId !== this.id) return; this.id = null; this.on = false; this.x = this.y = 0; home(); }; zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end); this.reset = () => { this.id = null; this.on = false; this.x = this.y = 0; home(); };
  }
  _mv(x, y) {
    const r = this.r; let dx = x - this.ox, dy = y - this.oy, l = Math.hypot(dx, dy); if (l > r) { this.ox += dx * (1 - r / l); this.oy += dy * (1 - r / l); dx *= r / l; dy *= r / l; l = r; } this.base.style.transform = `translate(${this.ox - this.bx}px,${this.oy - this.by}px)`; this.knob.style.transform = `translate(${dx}px,${dy}px)`;
    /* a thumb that lands close to the left or lower edge has less way to go: full speed is reached sooner there */
    const ux = dx / (l || 1), uy = dy / (l || 1), room = Math.min(ux < 0 ? (this.ox - 12) / -ux : r, uy > 0 ? (this.in.H - 12 - this.oy) / uy : r), k = clamp((l / clamp(room, r * .34, r) - this.dead) / (this.full - this.dead), 0, 1); this.x = ux * k; this.y = uy * k;
  }
}

/** Button with a drag wheel: a tap acts by itself, a drag aims, back in the middle it acts by itself again, dropped on the cancel zone it does nothing. `dragged`: aimed by hand at this moment; `open`: the wheel is out; `l`: pixels from where the finger landed. `roll`: pixels more that a thumb may roll in the first moment of a tap; `leak`: how fast (per second) the middle creeps after a thumb that slides without meaning to; `follow`: beyond so many radii the middle comes along, as with the stick. */
export class Wheel {
  constructor(input, btn, { ring, knob, cancel, r = 72, tap = 14, roll = 12, leak = 0, follow = 0, start, aim, cast, abort }) {
    this.id = null; this.x = this.y = this.k = this.l = 0; this.dragged = this.open = false; input.claim(btn); /* anywhere in the circle you see; the 8 px around it and the corner behind it only once the finger has left the aiming ring */ const far = (b, x, y) => Math.hypot(x - b.left - b.width / 2, y - b.top - b.height / 2), over = (cx, cy) => { if (!cancel) return false; const b = cancel.getBoundingClientRect(); return far(b, cx, cy) <= b.width / 2 || (cx > b.left - 8 && cx < b.right + 8 && cy > b.top - 8 && cy < b.bottom + 8 && far(btn.getBoundingClientRect(), cx, cy) >= r + 8); };
    const show = on => { btn.classList.toggle('held', on); if (ring) ring.classList.toggle('on', on && this.open); if (cancel) cancel.classList.toggle('on', on && this.open); };
    btn.addEventListener('pointerdown', e => { if (this.id !== null || (e.pointerType === 'mouse' && e.button)) return; e.preventDefault(); e.stopPropagation(); this.id = e.pointerId; try { btn.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } [this.ox, this.oy] = input.map(e.clientX, e.clientY); this.x = this.y = this.k = this.l = 0; this.t0 = this.t = e.timeStamp; this.dragged = this.open = false; if (ring) { const b = btn.getBoundingClientRect(), p = ring.parentElement.getBoundingClientRect(); const [cx, cy] = input.map(b.left + b.width / 2, b.top + b.height / 2), [px, py] = input.rot ? input.map(p.right, p.top) : [p.left, p.top]; ring.style.left = cx - px + 'px'; ring.style.top = cy - py + 'px'; knob.style.transform = ''; } show(true); start && start(this); });
    btn.addEventListener('pointermove', e => { if (e.pointerId !== this.id) return; const [x, y] = input.map(e.clientX, e.clientY); let dx = x - this.ox, dy = y - this.oy; const pull = k => { this.ox += dx * k; this.oy += dy * k; dx = x - this.ox; dy = y - this.oy; }; if (leak && !this.open) pull(1 - Math.exp(Math.max(this.t - e.timeStamp, -100) * leak / 1000)); /* the time before a stroke, at rest, does not count */ if (follow && this.open && Math.hypot(dx, dy) > follow * r) pull(1 - follow * r / Math.hypot(dx, dy)); this.t = e.timeStamp; const l = this.l = Math.hypot(dx, dy);
      if (!this.dragged && l > (this.t - this.t0 < 160 ? tap + roll : tap)) this.dragged = this.open = true; else if (this.dragged && l < tap * .6) this.dragged = false; if (!this.open) return; const c = Math.min(l, r); dx *= c / (l || 1); dy *= c / (l || 1); this.x = dx / r; this.y = dy / r; this.k = clamp(c / r, 0, 1); if (knob) knob.style.transform = `translate(${dx}px,${dy}px)`; show(true); const o = over(e.clientX, e.clientY); if (cancel) cancel.classList.toggle('hot', o); this.over = o; aim && aim(this); });
    const end = (e, ok) => { if (e.pointerId !== this.id) return; const o = this.open && over(e.clientX, e.clientY); /* measured first: show(false) takes the zone off the screen */ this.id = null; show(false); if (cancel) cancel.classList.remove('hot'); this.over = false; if (ok && !o) cast && cast(this); else abort && abort(this); }; btn.addEventListener('pointerup', e => end(e, true)); btn.addEventListener('pointercancel', e => end(e, false)); this.reset = () => { this.id = null; this.over = false; show(false); if (cancel) cancel.classList.remove('hot'); };
  }
  get held() { return this.id !== null; }
}
