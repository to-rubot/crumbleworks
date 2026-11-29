// CRUMBLEWORKS input: mouse tools on the canvas and the keyboard shortcuts.
// The toolbar itself is DOM (see index.html); this file owns canvas gestures:
// spawn on click, drag bodies with a springy hand, tie ropes/springs between
// two bodies, erase, blast, and balloon-attach, depending on the tool.
import { toLocal, localPoint, impulseAt, impulse } from './physics.js';
import { Factories } from './world.js';

export class Input {
  constructor(canvas, world, ui, sound) {
    this.canvas = canvas; this.world = world; this.ui = ui; this.sound = sound;
    this.mouse = { x: 0, y: 0, down: false };
    this.dragBody = null; this.dragLocal = null;
    this.keys = new Set();
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', () => this.up());
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
  }
  pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  down(e) {
    this.sound.ensure();
    const { x, y } = this.pos(e);
    this.mouse = { x, y, down: true };
    const w = this.world, tool = this.ui.tool;
    if (tool === 'drag') {
      const b = w.bodyAt(x, y);
      if (b && !b.isStatic) { this.dragBody = b; this.dragLocal = toLocal(b, x, y); }
    } else if (tool === 'erase') {
      const b = w.bodyAt(x, y);
      if (b && !b.isStatic) { w.remove(b); this.sound.pop(); }
    } else if (tool === 'blast') {
      w.explode(x, y, 1500, 200);
    } else if (tool === 'link' || tool === 'spring') {
      const b = w.bodyAt(x, y);
      if (!b) return;
      if (!this.ui.linkFrom) { this.ui.linkFrom = b; this.ui.linkPoint = { x, y }; }
      else if (this.ui.linkFrom !== b) {
        w.linkWorld(this.ui.linkFrom, this.ui.linkPoint.x, this.ui.linkPoint.y, b, x, y, tool === 'link' ? 'rope' : 'spring');
        this.ui.linkFrom = null; this.sound.pop();
      }
    } else if (tool === 'balloon') {
      const b = w.bodyAt(x, y);
      w.attachBalloon(b && !b.isStatic ? b : null, x, y);
    } else {
      const f = Factories[tool];
      if (f) { w.add(f(x, y)); this.sound.pop(); }
    }
  }
  move(e) {
    const { x, y } = this.pos(e);
    this.mouse.x = x; this.mouse.y = y;
    if (this.dragBody && this.dragLocal) {
      const a = localPoint(this.dragBody, this.dragLocal.x, this.dragLocal.y);
      this.ui.dragLine = { x0: x, y0: y, x1: a.x, y1: a.y };
    } else this.ui.dragLine = null;
  }
  up() {
    this.mouse.down = false;
    this.dragBody = null; this.dragLocal = null; this.ui.dragLine = null;
  }
  // A springy hand: pull the grabbed point toward the mouse with a stiff,
  // damped spring applied as an impulse at that point (so bodies swing and
  // spin in the hand, and letting go mid-swing throws them).
  applyDrag(dt) {
    if (!this.dragBody || !this.dragLocal || !this.mouse.down) return;
    const b = this.dragBody;
    if (b.invMass === 0) return;
    const a = localPoint(b, this.dragLocal.x, this.dragLocal.y);
    const rx = a.x - b.x, ry = a.y - b.y;
    const avx = b.vx - b.omega * ry, avy = b.vy + b.omega * rx;
    const want = 14; // 1/s spring rate toward the pointer
    const dvx = (this.mouse.x - a.x) * want - avx;
    const dvy = (this.mouse.y - a.y) * want - avy;
    const mass = 1 / b.invMass;
    const clamp = 900;
    impulseAt(b, a.x, a.y,
      Math.max(-clamp, Math.min(clamp, dvx * mass * dt * 8)),
      Math.max(-clamp, Math.min(clamp, dvy * mass * dt * 8)));
  }
  key(e, down) {
    const k = e.key.toLowerCase();
    if (down) {
      this.keys.add(k);
      if (k === ' ') { this.world.paused = !this.world.paused; e.preventDefault(); }
      if (k === 'c') { this.world.clearDynamics(); }
      if (k === 'f' && this.world.cartRocket) {
        this.world.cartRocket.thrustOn = true; this.world.cartRocket.fuel = 2.4;
      }
      if (k === 'g') { this.world.gravityScale = this.world.gravityScale === 1 ? -0.6 : 1; this.world.wakeAll(); }
      if (k === 'm') this.sound.muted = !this.sound.muted;
    } else {
      this.keys.delete(k);
      if (k === 'f' && this.world.cartRocket) this.world.cartRocket.thrustOn = false;
    }
  }
  nudgeStarter() {
    const b = this.world.starterBall;
    if (b) impulse(b, 620, -40);
  }
}
