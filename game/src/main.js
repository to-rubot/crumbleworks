// CRUMBLEWORKS entry point: canvas + toolbar wiring + the fixed-step loop.
// The game is plain static files — open game/index.html and play. Screenshot
// mode (?shot=...) stages a deterministic scene and freezes it.
import { CONFIG } from './config.js';
import { World } from './world.js';
import { stepWorld } from './physics.js';
import { render } from './render.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const sound = new Sound();
const ui = { tool: 'drag', linkFrom: null, dragLine: null };

let world = null;
function fit() {
  const r = canvas.parentElement.getBoundingClientRect();
  canvas.width = Math.max(640, Math.floor(r.width));
  canvas.height = Math.max(420, Math.floor(r.height));
  if (!world) world = new World(canvas.width, canvas.height, sound);
  world.width = canvas.width; world.height = canvas.height;
  world.groundY = canvas.height - 26;
}
fit();
const input = new Input(canvas, world, ui, sound);

// toolbar wiring
const toolButtons = [...document.querySelectorAll('[data-tool]')];
function setTool(t) {
  ui.tool = t; ui.linkFrom = null;
  toolButtons.forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  status.textContent = `Tool: ${t}`;
}
toolButtons.forEach((b) => b.addEventListener('click', () => { sound.ensure(); setTool(b.dataset.tool); }));
setTool('drag');

const scenes = { tower: 'sceneTower', cart: 'sceneCart', domino: 'sceneDomino', balloons: 'sceneBalloons' };
document.querySelectorAll('[data-scene]').forEach((b) => b.addEventListener('click', () => {
  sound.ensure();
  world[scenes[b.dataset.scene]]();
  status.textContent = `Scene: ${world.sceneName}`;
}));
document.getElementById('btn-launch').addEventListener('click', () => {
  if (world.cartRocket) { world.cartRocket.thrustOn = true; world.cartRocket.fuel = 2.4; }
  input.nudgeStarter();
});
document.getElementById('btn-pause').addEventListener('click', () => { world.paused = !world.paused; });
document.getElementById('btn-clear').addEventListener('click', () => world.clearDynamics());
document.getElementById('btn-slow').addEventListener('click', (e) => {
  world.slowmo = !world.slowmo; e.currentTarget.classList.toggle('active', world.slowmo);
});
document.getElementById('btn-sound').addEventListener('click', (e) => {
  sound.muted = !sound.muted; e.currentTarget.textContent = sound.muted ? '🔇 Sound' : '🔊 Sound';
});
document.getElementById('grav').addEventListener('input', (e) => { world.gravityScale = Number(e.target.value); });
document.getElementById('wind').addEventListener('input', (e) => { world.windVal = Number(e.target.value); });
window.addEventListener('resize', fit);

// opening scene or a staged screenshot scene
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  stageShot(world, shot, stepWorld);
  document.body.classList.add('shot');
} else {
  world.sceneTower();
}

// fixed-step loop with an accumulator; rendering every animation frame
let last = performance.now(), acc = 0;
function animate(now) {
  requestAnimationFrame(animate);
  let frame = Math.min(0.1, (now - last) / 1000); last = now;
  acc += frame;
  const stepDt = 1 / 60;
  while (acc >= stepDt) {
    input.applyDrag(stepDt);
    world.step(stepDt, stepWorld);
    acc -= stepDt;
  }
  render(ctx, world, ui);
}
requestAnimationFrame(animate);
