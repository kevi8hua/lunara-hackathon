/* A script is a generator that yields conditions. Each frame the condition is polled; its truthy value is sent back in. A script that throws counts as finished. */
import { report } from './util.js';
export class Flow {
  constructor(gen) { this.gen = gen; this.cond = null; this.val = undefined; this.done = false; this.next(); }
  next() { for (let i = 0; i < 20 && !this.done; i++) { const n = this.gen.next(this.val); if (n.done) { this.done = true; return; } this.cond = n.value; const r = this.cond(0); if (!r) return; this.val = r; } }
  update(dt) { if (this.done) return; try { const r = this.cond(dt); if (r) { this.val = r; this.next(); } } catch (e) { this.done = true; report(e); } }
}
export const wait = sec => { let t = sec; return dt => (t -= dt) <= 1e-6; };
export const until = (fn, max = Infinity) => { let t = 0; return dt => { t += dt; return fn(dt) || (t > max ? 'timeout' : false); }; };
