// CRUMBLEWORKS world: body factories, the four preset scenes, explosions,
// balloons and bombs, particles, and the sandbox state the tools mutate.
// The physics itself lives in physics.js; this file decides what exists.
import { CONFIG } from './config.js';
import { makeBody, centroid, impulse, pointsOf, toLocal, wake } from './physics.js';

const P = CONFIG.palette;
let nextId = 1;

function poly(cx, cy, n, r, kind, opts = {}) {
  const verts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    verts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const b = makeBody(kind, cx, cy, verts, opts);
  b.id = nextId++;
  return b;
}
function box(cx, cy, w, h, kind, opts = {}) {
  const hw = w / 2, hh = h / 2;
  const b = makeBody(kind, cx, cy, [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], opts);
  b.id = nextId++; b.w = w; b.h = h; b.corners = [0, 1, 2, 3];
  return b;
}

export const Factories = {
  crate: (x, y) => box(x, y, 44, 44, 'crate', { color: P.crate, edge: P.crateEdge }),
  ball: (x, y) => poly(x, y, 10, 21, 'ball', { color: P.ball, edge: P.ballEdge }),
  plank: (x, y) => box(x, y, 118, 16, 'plank', { color: P.plank, edge: P.plankEdge }),
  beam: (x, y) => box(x, y, 150, 14, 'beam', { color: P.beam, edge: P.beamEdge }),
  wheel: (x, y) => poly(x, y, 8, 24, 'wheel', { color: P.wheel, edge: P.wheelEdge }),
  tri: (x, y) => {
    const b = makeBody('tri', x, y, [[0, -26], [26, 20], [-26, 20]], { color: P.tri, edge: P.triEdge });
    b.id = nextId++; return b;
  },
  bomb: (x, y) => poly(x, y, 10, 19, 'bomb', { color: P.bomb, edge: P.bombEdge, fuse: 2.6 }),
  rocket: (x, y) => box(x, y, 58, 26, 'rocket', { color: P.rocket, edge: P.rocketEdge, thrust: 2500, fuel: 0 }),
  star: (x, y) => poly(x, y, 5, 24, 'star', { color: P.star, edge: P.starEdge, star: true }),
  block: (x, y, w, h) => box(x, y, w, h, 'static', { color: P.static, edge: P.staticEdge, pinned: true }),
};

export class World {
  constructor(width, height, sound) {
    this.width = width; this.height = height;
    this.groundY = height - 26;
    this.sound = sound;
    this.reset();
  }
  reset() {
    this.bodies = []; this.links = []; this.particles = [];
    this.slabs = [];
    this.gravityScale = 1; this.windVal = 0;
    this.paused = false; this.frozen = false; this.slowmo = false;
    this.shake = 0; this.time = 0;
    this.starDown = false; this.starAnnounced = false;
    this.sceneName = 'Free build';
    this.maxHeight = 0; this.chaos = 0;
    this.message = ''; this.messageT = 0;
    this.wreckBall = null; this.cartRocket = null; this.starterBall = null;
  }
  phys() {
    return {
      bodies: this.bodies, links: this.links,
      gravity: CONFIG.gravity * this.gravityScale, wind: this.windVal,
      groundY: this.groundY, width: this.width,
      airDrag: CONFIG.airDrag, iterations: CONFIG.iterations,
      maxSpeed: CONFIG.maxSpeed,
      floorAt: (x) => this.floorAt(x),
    };
  }
  floorAt(x) {
    let y = this.groundY;
    for (const s of this.slabs || []) if (x >= s.x0 && x <= s.x1 && s.y < y) y = s.y;
    return y;
  }
  add(body) {
    if (this.bodies.length >= CONFIG.maxBodies) this.bodies.splice(0, this.bodies.length - CONFIG.maxBodies + 1);
    this.bodies.push(body); return body;
  }
  remove(body) {
    this.bodies = this.bodies.filter((b) => b !== body);
    this.links = this.links.filter((L) => L.a.body !== body && L.b.body !== body);
    for (const b of this.bodies) wake(b); // whatever it held up may now fall
  }
  wakeAll() { for (const b of this.bodies) wake(b); }
  // Link two bodies by world-space anchor points (converted to locals now,
  // while the bodies sit where the caller placed them).
  linkWorld(aBody, ax, ay, bBody, bx, by, mode = 'rope') {
    const la = toLocal(aBody, ax, ay), lb = toLocal(bBody, bx, by);
    const rest = Math.hypot(bx - ax, by - ay);
    this.links.push({ a: { body: aBody, lx: la.x, ly: la.y }, b: { body: bBody, lx: lb.x, ly: lb.y }, rest, mode });
  }
  nearestVertex(body, x, y) {
    let best = null, bd = Infinity;
    for (const p of pointsOf(body)) {
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  bodyAt(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (Math.hypot(b.x - x, b.y - y) < (b.radius || 30) + 16) return b;
    }
    return null;
  }
  attachBalloon(target, x, y) {
    const bal = poly(x, y - 54, 8, 17, 'balloon', { color: P.balloon, edge: P.balloonEdge, lift: CONFIG.gravity * 3.0 });
    this.add(bal);
    if (target) wake(target);
    if (target) this.linkWorld(bal, x, y - 54 + 17, target, x, y, 'rope');
    if (this.sound) this.sound.pop();
    return bal;
  }
  explode(x, y, power = 1500, radius = 200) {
    for (const b of this.bodies) {
      if (b.invMass === 0) continue;
      const dx = b.x - x, dy = b.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius + (b.radius || 0)) continue;
      const f = power * Math.max(0, 1 - d / (radius + 60));
      const nx = d ? dx / d : 0, ny = d ? dy / d : -1;
      impulse(b, nx * f, ny * f - f * 0.4);
      b.omega += (Math.random() - 0.5) * 6 * Math.max(0, 1 - d / radius);
    }
    for (let i = 0; i < 42; i++) {
      const a = Math.random() * Math.PI * 2, s = 60 + Math.random() * 420;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 90, life: 0.5 + Math.random() * 0.6, max: 1.1, size: 2 + Math.random() * 4, color: ['#ffd166', '#ef6461', '#f4f1de', '#7ee0c2'][i % 4], grav: 500 });
    }
    this.shake = Math.min(14, this.shake + 9);
    if (this.sound) this.sound.boom();
  }
  confetti(x, y) {
    for (let i = 0; i < 90; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9, s = 240 + Math.random() * 380;
      this.particles.push({ x: x + (Math.random() - 0.5) * 60, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.1 + Math.random() * 0.9, max: 2, size: 3 + Math.random() * 3, color: ['#ffd93b', '#7ee0c2', '#f27bb5', '#ef6461', '#9fb4c7'][i % 5], grav: 620, spin: true });
    }
  }
  step(dt, stepFn) {
    if (this.paused || this.frozen) { this.updateFx(dt); return; }
    const sub = CONFIG.substeps;
    const sdt = (dt / sub) * (this.slowmo ? 0.35 : 1);
    for (let i = 0; i < sub; i++) stepFn(this.phys(), sdt);
    this.time += dt;
    for (const b of [...this.bodies]) {
      if (b.fuse >= 0) {
        b.fuse -= dt;
        if (b.fuse <= 0) { this.remove(b); this.explode(b.x, b.y, 1700, 210); }
      }
    }
    const star = this.bodies.find((b) => b.star);
    if (star && !this.starDown && star.y > this.groundY - 36) {
      this.starDown = true; this.starAnnounced = true;
      this.message = 'STAR DOWN! Your build did that.';
      this.messageT = 4;
      this.confetti(star.x, star.y - 20);
      if (this.sound) this.sound.fanfare();
    }
    let top = this.groundY, energy = 0;
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      for (const p of pointsOf(b)) if (p.y < top) top = p.y;
      energy += Math.hypot(b.vx, b.vy);
    }
    this.maxHeight = Math.max(0, Math.round(this.groundY - top));
    this.chaos = Math.min(999, Math.round(energy / 6));
    if (this.messageT > 0) this.messageT -= dt;
    this.updateFx(dt);
  }
  updateFx(dt) {
    this.shake = Math.max(0, this.shake - dt * 26);
    for (const pt of this.particles) {
      pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += (pt.grav || 0) * dt;
      if (pt.y > this.groundY) { pt.y = this.groundY; pt.vy *= -0.4; pt.vx *= 0.8; }
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  // Pre-sleep a structure body: it freezes on its first supported step, so
  // a scene's architecture stands perfectly until something really hits it.
  freeze(body) { body.sleepy = 9999; return body; }

  // ---------- preset scenes ----------
  // Pre-sleep a structure body: it freezes on its first supported step, so
  // a scene's architecture stands perfectly until something really hits it.
  freeze(body) { body.sleepy = 9999; return body; }
  clearDynamics() {
    this.bodies = []; this.links = []; this.particles = [];
    this.slabs = []; this.starDown = false; this.starAnnounced = false; this.message = ''; this.messageT = 0;
    this.wreckBall = null; this.cartRocket = null; this.starterBall = null;
  }
  sceneTower() {
    this.clearDynamics(); this.sceneName = 'Tower & Wrecking Ball';
    const W = this.width, gy = this.groundY;
    const tx = W * 0.68;
    // five crate layers (44px) with plank floors (16px): a 60px pitch,
    // crates touching side by side so each layer is one continuous shelf
    let topY = gy;
    for (let lvl = 0; lvl < 5; lvl++) {
      const y = gy - 22 - lvl * 60;
      this.add(this.freeze(Factories.crate(tx - 22, y))); this.add(this.freeze(Factories.crate(tx + 22, y)));
      topY = y - 22;
      if (lvl < 4) this.add(this.freeze(Factories.plank(tx, y - 30)));
    }
    this.add(this.freeze(Factories.star(tx, topY - 21)));
    // crane: static post + beam reaching over beside the tower, wrecking
    // ball on a long rope hanging right next to the tower's top layers —
    // drag it back and let go, and the swing actually connects
    const ax = W * 0.40, ay = 92;
    this.add(Factories.block(ax, (ay + gy) / 2, 16, gy - ay));
    this.add(Factories.block(ax + 114, ay, 316, 14));
    const anchor = Factories.block(ax + 208, ay + 12, 18, 18); this.add(anchor);
    const ball = Factories.ball(ax + 208, ay + 370);
    ball.color = '#565f6e'; ball.edge = '#22282f';
    ball.invMass /= 3.5; ball.invInertia /= 3.5; // a wrecking ball is HEAVY
    this.add(ball);
    this.linkWorld(ball, ball.x, ball.y - 21, anchor, anchor.x, anchor.y + 9, 'rope');
    this.wreckBall = ball;
    this.message = 'Drag the wrecking ball back… and let go!'; this.messageT = 5;
  }
  sceneCart() {
    this.clearDynamics(); this.sceneName = 'Rocket Cart Ridge';
    const W = this.width, gy = this.groundY;
    // launch platform (slab floor + matching static block); the cart
    // blasts off the end, lands, and rams the star's crate stack
    this.slabs = [{ x0: 30, x1: 330, y: gy - 120 }];
    this.add(Factories.block(180, gy - 115, 300, 10));
    // cart: chassis plank, two wheels held by paired rods to their centres
    // (the centres stay fixed to the chassis; the wheels still spin free),
    // and the rocket slung UNDER the chassis between the wheels, its thrust
    // line passing almost through the cart's centre of mass — a top-mounted
    // rocket wheelies the cart into a backflip before it leaves the platform
    const cx = 120, wheelY = gy - 120 - 24;
    const chassis = Factories.plank(cx, wheelY - 34); chassis.stable = true; this.add(chassis);
    const w1 = Factories.wheel(cx - 52, wheelY); const w2 = Factories.wheel(cx + 52, wheelY);
    this.add(w1); this.add(w2);
    for (const [wheel, wx] of [[w1, cx - 52], [w2, cx + 52]]) {
      this.linkWorld(chassis, wx - 13, wheelY - 26, wheel, wx, wheelY, 'rod');
      this.linkWorld(chassis, wx + 13, wheelY - 26, wheel, wx, wheelY, 'rod');
    }
    const rocket = Factories.rocket(cx, wheelY - 8); rocket.thrust = 9000; rocket.stable = true; this.add(rocket);
    this.linkWorld(rocket, rocket.x - 29, rocket.y - 13, chassis, chassis.x - 40, chassis.y + 8, 'rod');
    this.linkWorld(rocket, rocket.x + 29, rocket.y - 13, chassis, chassis.x + 40, chassis.y + 8, 'rod');
    this.cartRocket = rocket;
    // the star tops a tall tower of crates separated by plank floors —
    // the tower recipe. (Crates stacked directly face-to-face slowly
    // sink through each other in this engine; plank layers do not.)
    // Three layers is tall and heavy enough to tip, not snowplow.
    const px = W * 0.72;
    for (let i = 0; i < 3; i++) {
      this.add(this.freeze(Factories.crate(px, gy - 23 - i * 62)));
      if (i < 2) this.add(this.freeze(Factories.plank(px, gy - 54 - i * 62)));
    }
    const cartStar = Factories.star(px, gy - 178); cartStar.fric = 0.25;
    this.add(this.freeze(cartStar));
    this.message = 'Press LAUNCH (or hit F) and fly the cart home!'; this.messageT = 5;
  }
  sceneDomino() {
    this.clearDynamics(); this.sceneName = 'Domino Run';
    const W = this.width, gy = this.groundY;
    // a straight run of standing planks ending right at the star's stack,
    // so the last domino falls onto the crates and knocks the star down.
    // Domino faces are slippery (fric 0.5): with full friction a falling
    // plank's tip locks on the next face and the run stalls as an A-frame.
    for (let i = 0; i < 9; i++) {
      const d = Factories.plank(200 + i * 46, gy - 59);
      d.angle = Math.PI / 2; // stand the plank up as a domino
      d.fric = 0.5;
      this.add(this.freeze(d));
    }
    this.slabs = [{ x0: 20, x1: 130, y: gy - 170 }];
    this.add(Factories.block(75, gy - 165, 110, 10));
    const b = Factories.ball(70, gy - 196); this.add(b);
    this.starterBall = b;
    const sx = 640;
    this.add(this.freeze(Factories.crate(sx, gy - 23)));
    this.add(this.freeze(Factories.star(sx, gy - 71)));
    this.message = 'Shove the ball: dominoes topple the star!'; this.messageT = 5;
  }
  sceneBalloons() {
    this.clearDynamics(); this.sceneName = 'Balloon Lift';
    const W = this.width, gy = this.groundY;
    const cx = W * 0.42;
    const crate = Factories.crate(cx, gy - 23); crate.color = '#b07cc6'; crate.edge = '#6a3f7d';
    this.add(this.freeze(crate));
    this.add(this.freeze(Factories.star(cx, gy - 71)));
    for (const dx of [-16, 0, 16]) this.attachBalloon(crate, cx + dx, gy - 46);
    this.add(Factories.block(W * 0.66, gy - 90, 22, 180));
    this.slabs = [{ x0: W * 0.78, x1: W * 0.97, y: gy - 170 }];
    this.add(Factories.block(W * 0.875, gy - 165, W * 0.19, 10));
    this.message = 'Add balloons, ride the wind (slider!) over the wall.'; this.messageT = 5;
  }
}
