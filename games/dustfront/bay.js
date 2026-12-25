// The hangar: a real bay with gantries, built on the plateau, its gate open to the evening sky.
import * as THREE from 'three';
import { Kit, S, armorMat, paint as repaint } from '../shared/core/kit.js';
import { Player } from './player.js';
import { MECH, paletteOf, glowOf } from './mechs.js';
import { Decals } from './decal.js';
import { vec } from './battle.js';
import { clamp, damp, turnToward, angleTo, TAU } from '../shared/core/util.js';

const Z0 = -58, { armor: A, second: B2, accent: C, frame: F, metal: M, glow: GL, hot: H, black: K, warn: W } = S;

function build() {
  const k = new Kit(); k.bone(0);
  // floor plates, lift ring and painted lane
  for (let i = -3; i <= 3; i++) for (let j = -2; j <= 3; j++) k.slot((i + j) & 1 ? A : B2).at(i * 4.6, -.16, j * 4.6 - 2, k => k.box(4.52, .3, 4.52, { b: .06 })); k.slot(F).at(0, .06, 0, k => k.cyl(4.6, .22, 40)); k.slot(M).at(0, .16, 0, k => k.cyl(4.1, .12, 40)); k.slot(K).at(0, .20, 0, k => k.cyl(3.5, .08, 40)); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; k.slot(i % 2 ? W : K).at(Math.sin(a) * 4.32, .2, Math.cos(a) * 4.32, 0, a, 0, k => k.box(1.3, .06, .34, { b: .01 })); } for (let i = 0; i < 6; i++) k.slot(W).mirror(() => k.at(5.6, .02, 8 - i * 4, k => k.box(.16, .03, 2.4, { b: .005 })));
  // gate: two towers, a lintel and folded doors
  k.mirror(() => { k.slot(A).at(10.6, 5, -10, k => k.box(3.4, 10, 3, { t: [.82, .86], b: .16 })); k.slot(B2).at(10.2, 4.4, -8.3, k => k.box(2.2, 7.6, .5, { t: [.86, 1], b: .1 })); k.slot(GL).at(8.75, 4.6, -8.6, k => k.box(.12, 6.2, .22, { b: .02 })); k.slot(F).at(7.8, 4.6, -10.6, 0, -.5, 0, k => k.box(2.3, 9.2, .4, { b: .06 })); for (let i = 0; i < 4; i++) k.slot(C).at(7.76, 1.4 + i * 2.1, -10.36, 0, -.5, 0, k => k.box(1.7, .2, .1, { b: .02 })); });
  k.slot(A).at(0, 10.6, -10, k => k.box(25, 2.2, 3.2, { t: [1, .8], b: .2 })); k.slot(W).at(0, 9.7, -8.36, k => k.box(17, .34, .1, { b: .02 })); for (let i = -4; i <= 4; i++) k.slot(K).at(i * 1.86, 9.7, -8.3, 0, 0, -.6, k => k.box(.5, .5, .08, { b: .01 })); k.slot(GL).at(0, 10.7, -8.42, k => k.box(9, .16, .1, { b: .02 }));
  // side walls with ribs, pipes and lockers
  k.mirror(s => { k.slot(B2).at(14.6, 4.6, 0, k => k.box(.7, 9.6, 22, { b: .12 })); for (let i = 0; i < 6; i++) { k.slot(A).at(14, 4.8, -8 + i * 3.6, k => k.box(.7, 9.8, .7, { t: [.8, .8], b: .1 })); k.slot(GL).at(13.6, 6.8, -6.2 + i * 3.6, k => k.box(.08, .16, 1.9, { b: .02 })); } k.slot(M).at(13.7, 8.3, 0, Math.PI / 2, 0, 0, k => k.rod(.16, 21, 8)); k.slot(H).at(13.6, 7.8, 0, Math.PI / 2, 0, 0, k => k.rod(.05, 21, 6)); for (let i = 0; i < 3; i++) { k.slot(i === 1 ? C : A).at(12.7, .95, -4.5 + i * 2.5, k => k.box(1.5, 1.9, 1.9, { b: .1 })); k.slot(K).at(11.92, 1.2, -4.5 + i * 2.5, k => k.box(.06, .9, 1.4, { b: .02 })); } if (s > 0) { k.slot(C).at(10.6, .7, 5.4, 0, .4, 0, k => k.box(1.9, 1.4, 1.5, { b: .12 })); k.slot(B2).at(10.7, 1.9, 5.5, 0, .1, 0, k => k.box(1.4, 1, 1.2, { b: .1 })); } else for (let i = 0; i < 3; i++) k.slot(i === 1 ? W : C).at(10.2 + (i % 2) * 1.1, .72, 4.6 + i * .8, k => k.cyl(.52, 1.4, 14)); });
  // overhead crane
  for (const z of [-3.6, 3.4]) { k.slot(F).at(0, 9.4, z, k => k.box(28, .6, .5, { b: .06 })); for (let i = -6; i <= 6; i++) k.slot(F).at(i * 2.1, 8.86, z, 0, 0, i & 1 ? .7 : -.7, k => k.box(.12, 1.2, .12, { b: .02 })); k.slot(F).at(0, 8.4, z, k => k.box(28, .22, .4, { b: .04 })); } k.slot(W).at(3.4, 8.9, 0, k => k.box(1.6, .9, 8, { b: .12 })); k.slot(M).at(3.4, 7.5, 0, k => k.rod(.05, 2.2, 6)); k.slot(C).at(3.4, 6.3, 0, k => k.box(.9, .5, .5, { b: .1 })); k.slot(GL).mirror(() => k.at(5, 8.22, 0, k => k.box(1.1, .1, 5, { b: .02 })));
  // two service towers with arms that end beside the shoulders
  k.mirror(s => { k.slot(F).at(5.6, 3.2, -2.6, k => k.box(1.0, 6.4, 1.0, { t: [.8, .8], b: .08 })); for (let i = 0; i < 5; i++) k.slot(A).at(5.6, .9 + i * 1.25, -2.05, k => k.box(.8, .7, .16, { b: .04 })); k.slot(C).at(5.6, 6.6, -2.4, k => k.box(1.6, .5, 1.6, { b: .1 })); k.slot(M).at(4.4, s > 0 ? 4.6 : 4.0, -2.2, 0, -.35, 0, k => k.box(2.4, .3, .36, { b: .05 })); k.slot(W).at(3.36, s > 0 ? 4.6 : 4.0, -1.8, 0, -.35, 0, k => k.box(.3, .8, .7, { b: .06 })); k.slot(GL).at(5.6, 6.95, -1.7, k => k.box(1.0, .12, .1, { b: .02 })); k.piston([5.5, 2.6, -2], [4.1, s > 0 ? 4.4 : 3.8, -2], .09); });
  return k.build([0x8b8674, 0x3a3d36, 0xb4432a, 0x2a2c28, 0x9aa0a0, 0xffc98a, 0xff8a3a, 0x161714, 0xe0a63a, 0xffc98a]);
}

export class Bay {
  constructor(game) { this.game = game; this.B = game.B; this.E = game.engine; this.on = false; this.spin = .5; this.spinV = 0; this.box = null; this.zoom = 1; this.look = 0; }
  /** Load the plateau, stand the bay on it and light it. */
  open() {
    const B = this.B, E = this.E; this.on = true; B.load('summit'); B.baseK = 1; for (const s of B.world.solids.slice()) if (Math.hypot(s.x, s.z - Z0) < 17) B.world.hurt(s, 1e9, null, null); if (!this.mesh) { const m = armorMat(E.renderer, { skinned: false }); m.userData.u.dustK.value = .25; m.userData.u.wear.value = .55; m.userData.u.glowK.value = 2.4; m.userData.u.pscale.value = .34; m.userData.u.fill.value = .1; this.mesh = new THREE.Mesh(build(), m); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; } this.y = B.world.height(0, Z0) + .34; this.mesh.position.set(0, this.y, Z0); E.scene.add(this.mesh); E.setSun(vec(-.52, .34, -.78), 0xffc58e, 3.4); E.hemi.color.set(0x9fa9b8); E.hemi.groundColor.set(0x5a4030); E.hemi.intensity = .95; this.l1 = E.holdLight(0xffe3bf, 150, 30); this.l2 = E.holdLight(0x9cc7e6, 80, 26); this.l1 && this.l1.set(vec(5.5, this.y + 7.4, Z0 + 8)); this.l2 && this.l2.set(vec(-7, this.y + 4, Z0 + 7)); B.lampK = 0; B.ps.setFloor(this.y + .24); B.cam.mode = 0; B.cam.cine = (dt, cam) => { this._cam(dt, cam); return true; }; this.show();
  }
  /** Stand the chosen machine on the lift. */
  show() {
    const g = this.game, p = g.profile, B = this.B; if (!this.on) return; if (this.P) { this.P.decals && this.P.decals.free(); this.P.decals = null; B.units = B.units.filter(u => u !== this.P); B._retire(this.P); this.drop(); } const liv = p.livery(); const P = this.P = B.player = B.add(new Player(B, p.mech, { paint: { ...liv }, modules: p.modules, x: 0, z: Z0, yaw: this.spin })); P.untouchable = true; this.mid = P.model.id; P.pos.y = this.y + .24; const think = P.think.bind(P), step = P.step.bind(P); P.step = dt => { P.want.set(0, 0, 0); step(dt); P.pos.set(0, this.y + .24, Z0); P.vel.set(0, 0, 0); P.ground = true; P.vy = 0; }; P.think = dt => { P.I.yaw = this.spin; P.I.fire = false; think(dt); P.rig.pitch = 0; }; P.deck = () => this.y + .24; g.dress(P); this.t = 0; g.audio.play('metal', { v: .25, r: 1.2 }); B.ps.dust(vec(0, this.y + .3, Z0), 6, { r: 1.6, out: 3, up: .5 });
  }
  /** Forget this machine's cached model: its colours may have been edited in place. */
  drop() { const id = this.mid; if (id && this.B.forget) this.B.forget(id); this.mid = null; }
  /** Repaint without rebuilding anything. */
  recolor() { const P = this.P, p = this.game.profile; if (!P) return; const m = MECH[p.mech], l = p.livery(); repaint(P.model.geo, paletteOf(m, l)); P.def.glow = glowOf(m, l); P.paint = { ...l }; this.game.dress(P); }
  /** Ease round so that a given side faces the viewer. */
  turn(a) { this.goal = a; }
  drag(dx) { this.goal = null; this.spin += dx * .011; this.spinV = dx * .011; }
  _cam(dt, cam) {
    const s = this.P ? this.P.s : 1; this.t += dt; if (this.goal != null) { this.spin = turnToward(this.spin, this.goal, 3.2 * dt); if (Math.abs(angleTo(this.spin, this.goal)) < .01) this.goal = null; } this.spin += this.spinV; this.spinV *= Math.exp(-5 * dt); this.look = damp(this.look, 1, 2.4, dt); const d = 13.6 * (.86 + .14 * s), y = this.y + 2.5 * s + .3; cam.position.set(Math.sin(.16) * d, y + 1.1, Z0 + Math.cos(.16) * d); cam.lookAt(0, y, Z0); if (Math.abs(cam.fov - 32) > .01) { cam.fov = 32; } const E = this.E, b = this.box; if (b) { const cx = (b[0] + b[2]) / 2, sh = Math.round(E.w / 2 - cx); cam.setViewOffset(E.w, E.h, sh, 0, E.w, E.h); } cam.updateProjectionMatrix(); E.focusSun(vec(0, 0, Z0));
  }
  close() { if (!this.on) return; this.on = false; const E = this.E; E.camera.clearViewOffset(); E.scene.remove(this.mesh); this.l1 && this.l1.free(); this.l2 && this.l2.free(); this.B.ps.setFloor(null); const id = this.mid; this.P && this.P.decals && this.P.decals.free(); this.P && (this.P.decals = null); this.P = null; this.B.reset(); this.mid = id; this.drop(); this.B.cam.cine = null; }
}
void clamp;
