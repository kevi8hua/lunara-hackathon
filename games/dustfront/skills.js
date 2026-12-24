// Everything a machine can carry: 66 signature skills, 22 awakenings and the common modules.
import { A } from './skills_a.js'; import { SB } from './skills_b.js'; import { SC_ } from './skills_c.js';
export { ULTS } from './ults.js'; export { MODULES } from './modules.js'; export const SKILLS = { ...A, ...SB, ...SC_ };
