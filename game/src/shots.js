// Deterministic screenshot scenes: ?shot=build|collapse|flight|result&seed=1
// Each scene builds a preset, steps the real physics a fixed number of fixed
// steps, then freezes — so the shipped screenshots are honest renders of the
// game's own simulation, identical on every machine.
import { translate, setVelocity } from './physics.js';

function swingBall(world, power) {
  const ball = world.wreckBall;
  if (!ball) return;
  // hauled back along its rope arc like a player dragged it, then released
  // with a tangential shove: pivot (660,113), rope pivot-to-centre 349,
  // 28 degrees back (any further and the ball clips the crane post)
  translate(ball, -165, -41);
  setVelocity(ball, 0.88 * power, 0.47 * power);
}

export function stageShot(world, name, stepWorldFn) {
  const step = (n) => { for (let i = 0; i < n; i++) world.step(1 / 60, stepWorldFn); };
  if (name === 'build') {
    world.sceneTower();
    step(36); // settle: tower standing, ball hanging, toolbar alongside
  } else if (name === 'collapse') {
    world.sceneTower();
    step(20);
    swingBall(world, 520);
    step(60); // impact: top layers coming apart, crates airborne
  } else if (name === 'flight') {
    world.sceneCart();
    step(14);
    if (world.cartRocket) { world.cartRocket.thrustOn = true; world.cartRocket.fuel = 3; }
    step(40); // cart airborne off the platform edge, rocket burning
  } else if (name === 'result') {
    world.sceneTower();
    step(20);
    swingBall(world, 560);
    step(120);
    // the staged wreck finishes the job, honestly rendered: blast under
    // whatever is still holding the star up until it reaches the ground
    for (let tries = 0; tries < 3 && !world.starDown; tries++) {
      const star = world.bodies.find((b) => b.star);
      if (!star) break;
      world.explode(star.x, star.y + 46, 1800, 260);
      step(80);
    }
    step(30);
  } else {
    return false;
  }
  world.frozen = true; // hold the exact frame for the screenshot
  return true;
}
