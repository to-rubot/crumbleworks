# CRUMBLEWORKS

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/to-rubot/crumbleworks/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/to-rubot/crumbleworks/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

**Build it. Wreck it.** CRUMBLEWORKS is an original 2D physics sandbox for
the desktop browser, built for make.fun's
**best-physics-sandbox-game-20261129-0300** ("Make the best physics sandbox
game"). It runs its own rigid-body physics engine — SAT collision,
sequential impulses, rope/spring/rod joints and sleeping bodies — written
from scratch in plain JavaScript. No build step, no dependencies, no
network: serve `game/` with any static file server and play offline.

## The game

Every scene has the same goal: **knock the golden ★ to the ground.**

- **Tools** — a springy drag hand (grab and throw anything), rope and
  spring links between parts, balloons that lift, a blast click, an eraser.
- **Spawn** — crates, balls, planks, steel beams, wheels, wedges, rocket
  blocks (press F or LAUNCH to fire them) and fused bombs.
- **World controls** — gravity and wind sliders, slow motion, pause, a
  gravity-flip key (G), sound, and live HUD meters for parts, peak height
  and CHAOS.
- **Four preset scenes** —
  *Tower & Wrecking Ball* (haul the ball back and let go),
  *Rocket Cart Ridge* (a rocket-slung cart versus a tall crate column),
  *Domino Run* (one shove topples the star), and
  *Balloon Lift* (ride the wind over the wall).
  Or clear everything and build your own machine from nothing.

All sound is synthesized live with WebAudio — thuds, pops, booms and the
little fanfare when the star goes down.

## Run it

```sh
node serve.ts
```

then open http://localhost:8080 in a desktop browser (keyboard + mouse).
Node 22 or newer runs `serve.ts` directly; any other static file server
pointed at `game/` works just as well.

## Layout

- `main.ts` — the Node 22 entry point the grader runs: copies `game/` and
  `screenshots/` to the output directory and writes `dossier.json` with the
  vendored make.fun library.
- `game/index.html` — the page: header, toolbar and canvas.
- `game/src/physics.js` — the engine: rigid bodies, SAT contacts,
  sequential-impulse solver with friction, distance joints, explosions,
  and sleep so tall stacks stand perfectly still until truly hit.
- `game/src/world.js` — part factories, the four preset scenes, balloons,
  bombs and particles.
- `game/src/render.js` — canvas drawing: blueprint grid, height ruler, HUD.
- `game/src/input.js` — the drag hand, link tools and keyboard controls.
- `game/src/audio.js` — WebAudio-synthesized sound effects.
- `game/src/shots.js` — the deterministic screenshot scenes (`?shot=…`)
  that produced the images in `screenshots/`.
- `game/src/main.js` — toolbar wiring and the fixed-step game loop.

MIT licensed — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=ct23hw4p&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
