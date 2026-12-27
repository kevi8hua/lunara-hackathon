// Keyboard, mouse and multi-touch, including a stage that rotates itself when a phone is held upright.
import { clamp, isTouch } from './util.js';

export class Input {
  constructor(stage) {
    this.stage = stage; this.keys = new Set(); this.hits = new Set(); this.ups = new Set(); this.mouse = { x: 0, y: 0, dx: 0, dy: 0, b: 0, wheel: 0, seen: false }; this.touch = isTouch(); this.rot = false; this.W = innerWidth; this.H = innerHeight; this.onResize = null; this.onKey = null; this.enabled = true;
    addEventListener('keydown', e => { if (e.target?.matches?.('textarea,input:not([type="range"])')) return; if (!this.grab()) this._roam(e); else if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (e.repeat) return; this.touch = false; this.keys.add(e.code); this.hits.add(e.code); this.onKey && this.onKey(e.code, true); });
    addEventListener('keyup', e => { this.keys.delete(e.code); this.ups.add(e.code); this.onKey && this.onKey(e.code, false); }); const drop = () => { this.keys.clear(); this.mouse.b = 0; }; addEventListener('blur', drop); document.addEventListener('visibilitychange', () => { if (document.hidden) drop(); });
    stage.addEventListener('contextmenu', e => e.preventDefault());
    this._sliders(stage);
    stage.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const [x, y] = this.map(e.clientX, e.clientY), m = this.mouse; const mx = e.movementX || x - m.x, my = e.movementY || y - m.y; if (!document.pointerLockElement || (Math.abs(mx) < 400 && Math.abs(my) < 400)) { m.dx += mx; m.dy += my; } /* some browsers report one huge jump as the pointer locks */ m.x = x; m.y = y; m.seen = true; });
    stage.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { this.touch = true; return; } this.touch = false; const [x, y] = this.map(e.clientX, e.clientY); this.mouse.x = x; this.mouse.y = y; if (e.target.closest?.('button,.ui,input,a')) return; this.mouse.b |= 1 << e.button; this.hits.add('Mouse' + e.button); });
    addEventListener('pointerup', e => { if (e.pointerType === 'touch') return; this.mouse.b &= ~(1 << e.button); this.ups.add('Mouse' + e.button); });
    stage.addEventListener('wheel', e => { if (e.target.closest?.('.scroll')) return; this.mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false }); stage.addEventListener('touchmove', e => { if (e.cancelable && !e.target.closest?.('.scroll')) e.preventDefault(); }, { passive: false });
    const fit = () => this.fit(); addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250)); this.fit();
  }
  /** An upright phone or tablet gets the whole stage turned 90 degrees, so play is always landscape. A narrow window on a computer keeps its shape and gets a stacked layout (.w9, .w6), or a side by side one when it is short as well (.side). */
  fit() { const w = innerWidth, h = innerHeight, hand = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 560), rot = hand && h > w * 1.05; this.rot = rot; this.W = rot ? h : w; this.H = rot ? w : h; const s = this.stage.style; s.width = this.W + 'px'; s.height = this.H + 'px'; s.transformOrigin = '0 0'; s.transform = rot ? `translateX(${w}px) rotate(90deg)` : 'none'; this.stage.classList.toggle('rot', rot); for (const [c, on] of [['compact', this.H < 520], ['w9', this.W < 900], ['w6', this.W < 620], ['side', this.W < 900 && this.W >= 520 && this.H < 740]]) this.stage.classList.toggle(c, on); this.onResize && this.onResize(this.W, this.H); }
  map(cx, cy) { return this.rot ? [cy, innerWidth - cx] : [cx, cy]; }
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
  /** On a stage turned by CSS the browser still takes a drag along the screen for a scroll, so sliders are set by hand. */
  _sliders(stage) {
    stage.addEventListener('touchstart', e => {
      const r = this.rot && e.target.closest ? e.target.closest('input[type="range"]') : null; if (!r) return; e.preventDefault(); const lo = +r.min || 0, hi = +r.max || 1, st = +r.step || .01;
      const put = t => { const b = r.getBoundingClientRect(), k = Math.max(0, Math.min(1, (t.clientY - b.top - 8) / (b.height - 16))); r.value = String(lo + Math.round(k * (hi - lo) / st) * st); r.dispatchEvent(new Event('input', { bubbles: true })); }; put(e.changedTouches[0]);
      const mv = q => { q.preventDefault(); put(q.changedTouches[0]); }, up = () => { r.removeEventListener('touchmove', mv); r.removeEventListener('touchend', up); r.removeEventListener('touchcancel', up); r.dispatchEvent(new Event('change', { bubbles: true })); }; r.addEventListener('touchmove', mv, { passive: false }); r.addEventListener('touchend', up); r.addEventListener('touchcancel', up);
    }, { passive: false });
  }
  down(...c) { return this.enabled && c.some(k => this.keys.has(k)); }
  hit(...c) { return this.enabled && c.some(k => this.hits.has(k)); }
  up(...c) { return c.some(k => this.ups.has(k)); }
  btn(i) { return this.enabled && !!(this.mouse.b & (1 << i)); }
  /** Call once at the end of every frame. */
  flush() { this.hits.clear(); this.ups.clear(); this.mouse.dx = this.mouse.dy = 0; this.mouse.wheel = 0; }
}

/** Floating thumb stick: the base appears where the thumb lands. */
export class Stick {
  constructor(input, zone, base, knob, { r = 56, dead = .12, fixed = false } = {}) {
    this.x = this.y = 0; this.on = false; this.id = null; this.r = r; this.in = input; this.base = base; this.knob = knob; const home = () => { base.style.transform = ''; knob.style.transform = ''; base.classList.remove('live'); };
    zone.addEventListener('pointerdown', e => { if (this.id !== null || (e.pointerType === 'mouse' && e.button)) return; e.preventDefault(); this.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } const [x, y] = input.map(e.clientX, e.clientY); const b = base.getBoundingClientRect(), [bx, by] = input.map(b.left + b.width / 2, b.top + b.height / 2); if (fixed) { this.ox = bx; this.oy = by; } else { this.ox = x; this.oy = y; base.style.transform = `translate(${x - bx}px,${y - by}px)`; } base.classList.add('live'); this.on = true; this._mv(x, y, dead); });
    zone.addEventListener('pointermove', e => { if (e.pointerId !== this.id) return; const [x, y] = input.map(e.clientX, e.clientY); this._mv(x, y, dead); });
    const end = e => { if (e.pointerId !== this.id) return; this.id = null; this.on = false; this.x = this.y = 0; home(); }; zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end); this.reset = () => { this.id = null; this.on = false; this.x = this.y = 0; home(); };
  }
  _mv(x, y, dead) { let dx = (x - this.ox) / this.r, dy = (y - this.oy) / this.r; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } this.knob.style.transform = `translate(${dx * this.r}px,${dy * this.r}px)`; if (l < dead) { this.x = this.y = 0; } else { this.x = dx; this.y = dy; } }
}

/** Skill button with a drag wheel: tap casts at the best target, drag aims, drop on the cancel zone aborts. */
export class Wheel {
  constructor(input, btn, { ring, knob, cancel, r = 72, tap = 14, start, aim, cast, abort }) {
    this.id = null; this.x = this.y = 0; this.k = 0; this.dragged = false; /* anywhere in the circle you see; the 8 px around it and the corner behind it only once the finger has left the aiming ring */ const far = (b, x, y) => Math.hypot(x - b.left - b.width / 2, y - b.top - b.height / 2), over = (cx, cy) => { if (!cancel) return false; const b = cancel.getBoundingClientRect(); return far(b, cx, cy) <= b.width / 2 || (cx > b.left - 8 && cx < b.right + 8 && cy > b.top - 8 && cy < b.bottom + 8 && far(btn.getBoundingClientRect(), cx, cy) >= r + 8); };
    const show = on => { btn.classList.toggle('held', on); if (ring) ring.classList.toggle('on', on && this.dragged); if (cancel) cancel.classList.toggle('on', on && this.dragged); };
    btn.addEventListener('pointerdown', e => { if (this.id !== null || (e.pointerType === 'mouse' && e.button)) return; e.preventDefault(); e.stopPropagation(); this.id = e.pointerId; try { btn.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } [this.ox, this.oy] = input.map(e.clientX, e.clientY); this.x = this.y = this.k = 0; this.dragged = false; if (ring) { const b = btn.getBoundingClientRect(), p = ring.parentElement.getBoundingClientRect(); const [cx, cy] = input.map(b.left + b.width / 2, b.top + b.height / 2), [px, py] = input.rot ? input.map(p.right, p.top) : [p.left, p.top]; ring.style.left = cx - px + 'px'; ring.style.top = cy - py + 'px'; knob.style.transform = ''; } show(true); start && start(this); });
    btn.addEventListener('pointermove', e => { if (e.pointerId !== this.id) return; const [x, y] = input.map(e.clientX, e.clientY); let dx = x - this.ox, dy = y - this.oy; const l = Math.hypot(dx, dy); if (!this.dragged && l > tap) this.dragged = true; if (!this.dragged) return; const c = Math.min(l, r); dx *= c / (l || 1); dy *= c / (l || 1); this.x = dx / r; this.y = dy / r; this.k = clamp(c / r, 0, 1); if (knob) knob.style.transform = `translate(${dx}px,${dy}px)`; show(true); const o = over(e.clientX, e.clientY); if (cancel) cancel.classList.toggle('hot', o); this.over = o; aim && aim(this); });
    const end = (e, ok) => { if (e.pointerId !== this.id) return; const o = this.dragged && over(e.clientX, e.clientY); /* measured first: show(false) takes the zone off the screen */ this.id = null; show(false); if (cancel) cancel.classList.remove('hot'); this.over = false; if (ok && !o) cast && cast(this); else abort && abort(this); }; btn.addEventListener('pointerup', e => end(e, true)); btn.addEventListener('pointercancel', e => end(e, false)); this.reset = () => { this.id = null; this.over = false; show(false); if (cancel) cancel.classList.remove('hot'); };
  }
  get held() { return this.id !== null; }
}
