// CRUMBLEWORKS rendering: gradient sky, blueprint grid, every body drawn from
// its physics points (what you see is exactly what collides), links, particles,
// and the HUD readouts — height, chaos and the result banner.
import { CONFIG } from './config.js';
import { centroid, pointsOf, localPoint } from './physics.js';

const P = CONFIG.palette;

function path(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawStar(ctx, c, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.48;
    const a = rot + (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = c.x + Math.cos(a) * rad, y = c.y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function render(ctx, world, ui) {
  const W = world.width, H = world.height, gy = world.groundY;
  ctx.save();
  if (world.shake > 0.2) ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, P.skyTop); grad.addColorStop(1, P.skyBottom);
  ctx.fillStyle = grad; ctx.fillRect(-20, -20, W + 40, H + 40);
  // blueprint grid
  ctx.strokeStyle = P.grid; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = 0; x <= W; x += 46) { ctx.moveTo(x, 0); ctx.lineTo(x, gy); }
  for (let y = 20; y < gy; y += 46) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  // height ruler on the right
  ctx.fillStyle = 'rgba(238,242,247,0.5)';
  ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right';
  for (let h = 100; h < gy - 30; h += 100) ctx.fillText(`${h}`, W - 10, gy - h + 4);
  // ground
  ctx.fillStyle = P.ground; ctx.fillRect(-20, gy, W + 40, H - gy + 20);
  ctx.fillStyle = P.groundLine; ctx.fillRect(-20, gy, W + 40, 3);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let x = 6; x < W; x += 34) { ctx.beginPath(); ctx.moveTo(x, H + 20); ctx.lineTo(x + 16, gy + 3); ctx.lineTo(x + 26, gy + 3); ctx.lineTo(x + 10, H + 20); ctx.fill(); }

  // links under bodies
  for (const L of world.links) {
    const a = localPoint(L.a.body, L.a.lx, L.a.ly), b = localPoint(L.b.body, L.b.lx, L.b.ly);
    ctx.strokeStyle = L.mode === 'spring' ? P.spring : P.rope;
    ctx.lineWidth = L.mode === 'spring' ? 2 : 3;
    ctx.setLineDash(L.mode === 'spring' ? [5, 5] : []);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.setLineDash([]);
  }

  for (const b of world.bodies) drawBody(ctx, b, world);
  // particles
  for (const pt of world.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / (pt.max * 0.6)));
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size * (pt.spin ? 0.6 : 1));
  }
  ctx.globalAlpha = 1;
  // drag ghost + link preview
  if (ui && ui.dragLine) {
    ctx.strokeStyle = 'rgba(255,209,102,0.85)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(ui.dragLine.x0, ui.dragLine.y0); ctx.lineTo(ui.dragLine.x1, ui.dragLine.y1); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (ui && ui.linkFrom) {
    const c = centroid(ui.linkFrom);
    ctx.fillStyle = 'rgba(255,209,102,0.9)';
    ctx.beginPath(); ctx.arc(c.x, c.y, 7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // HUD chips (screen space, no shake)
  ctx.font = '600 13px system-ui, sans-serif'; ctx.textAlign = 'left';
  const chip = (x, y, text, color = '#eef2f7') => {
    const w = ctx.measureText(text).width + 20;
    ctx.fillStyle = 'rgba(10,16,28,0.66)';
    ctx.beginPath(); ctx.roundRect(x, y, w, 26, 8); ctx.fill();
    ctx.fillStyle = color; ctx.fillText(text, x + 10, y + 18);
    return w;
  };
  let x = 12;
  x += chip(x, 10, `🧱 ${world.bodies.length} parts`) + 8;
  x += chip(x, 10, `📏 peak ${world.maxHeight}px`) + 8;
  x += chip(x, 10, `💥 CHAOS ${world.chaos}`, world.chaos > 260 ? '#ef6461' : world.chaos > 90 ? '#ffd166' : '#eef2f7') + 8;
  chip(x, 10, `🎬 ${world.sceneName}`, '#7ee0c2');
  if (world.paused) chip(12, 44, '⏸ PAUSED — Space to resume', '#ffd166');
  if (world.messageT > 0 && world.message) {
    ctx.font = '700 21px system-ui, sans-serif'; ctx.textAlign = 'center';
    const w = ctx.measureText(world.message).width + 44;
    ctx.fillStyle = 'rgba(10,16,28,0.78)';
    ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, 52, w, 44, 12); ctx.fill();
    ctx.fillStyle = world.starDown ? '#ffd93b' : '#eef2f7';
    ctx.fillText(world.message, W / 2, 82);
  }
  if (world.starDown) {
    ctx.font = '800 15px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd93b';
    ctx.fillText('★ RESULT: STAR DOWN — build something taller and do it again!', W - 14, H - 38);
  }
}

function drawBody(ctx, b, world) {
  const c = centroid(b);
  const pts = pointsOf(b);
  if (b.kind === 'balloon') {
    ctx.fillStyle = b.color; ctx.strokeStyle = b.edge; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(c.x, c.y, 17, 21, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.ellipse(c.x - 6, c.y - 8, 5, 8, -0.4, 0, Math.PI * 2); ctx.fill();
    return;
  }
  if (b.kind === 'star') {
    ctx.fillStyle = b.color; ctx.strokeStyle = b.edge; ctx.lineWidth = 2.5;
    drawStar(ctx, c, 30, b.angle); ctx.fill(); ctx.stroke();
    return;
  }
  if (b.kind === 'ball' || b.kind === 'wheel' || b.kind === 'bomb') {
    ctx.fillStyle = b.color; ctx.strokeStyle = b.edge; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(c.x, c.y, b.radius - 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (b.kind === 'wheel') {
      ctx.strokeStyle = P.hub; ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const p = pts[i * 2] || pts[0];
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      ctx.fillStyle = P.hub; ctx.beginPath(); ctx.arc(c.x, c.y, 5, 0, Math.PI * 2); ctx.fill();
    } else if (b.kind === 'bomb') {
      ctx.fillStyle = '#454b54'; ctx.fillRect(c.x - 4, c.y - b.radius - 6, 8, 7);
      const blink = b.fuse >= 0 && Math.floor(world.time * 6) % 2 === 0;
      ctx.fillStyle = blink ? '#ffd166' : '#ef6461';
      ctx.beginPath(); ctx.arc(c.x + 2, c.y - b.radius - 9, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#eef2f7'; ctx.font = '700 11px system-ui'; ctx.textAlign = 'center';
      if (b.fuse >= 0) ctx.fillText(Math.max(0, b.fuse).toFixed(1), c.x, c.y + 4);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.arc(c.x - 7, c.y - 8, 6, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  // polygon bodies
  ctx.fillStyle = b.color; ctx.strokeStyle = b.edge; ctx.lineWidth = 2.5;
  path(ctx, pts); ctx.fill(); ctx.stroke();
  const cn = b.corners || [0, 1, 2, 3];
  if (b.kind === 'crate') {
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pts[cn[0]].x, pts[cn[0]].y); ctx.lineTo(pts[cn[2]].x, pts[cn[2]].y);
    ctx.moveTo(pts[cn[1]].x, pts[cn[1]].y); ctx.lineTo(pts[cn[3]].x, pts[cn[3]].y);
    ctx.stroke();
  } else if (b.kind === 'plank' || b.kind === 'beam') {
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1.5;
    const mid = { x: (pts[cn[0]].x + pts[cn[3]].x) / 2, y: (pts[cn[0]].y + pts[cn[3]].y) / 2 };
    const mid2 = { x: (pts[cn[1]].x + pts[cn[2]].x) / 2, y: (pts[cn[1]].y + pts[cn[2]].y) / 2 };
    ctx.beginPath(); ctx.moveTo(mid.x, mid.y); ctx.lineTo(mid2.x, mid2.y); ctx.stroke();
  } else if (b.kind === 'rocket') {
    // nose cone toward the corner 1/2 side + flame while thrusting
    const nose = { x: (pts[cn[1]].x + pts[cn[2]].x) / 2, y: (pts[cn[1]].y + pts[cn[2]].y) / 2 };
    const tail = { x: (pts[cn[0]].x + pts[cn[3]].x) / 2, y: (pts[cn[0]].y + pts[cn[3]].y) / 2 };
    ctx.fillStyle = P.rocketFin;
    ctx.beginPath(); ctx.moveTo(nose.x, nose.y);
    const dx = nose.x - tail.x, dy = nose.y - tail.y;
    ctx.lineTo(nose.x + dx * 0.45 - dy * 0.32, nose.y + dy * 0.45 + dx * 0.32);
    ctx.lineTo(nose.x + dx * 0.45 + dy * 0.32, nose.y + dy * 0.45 - dx * 0.32);
    ctx.closePath(); ctx.fill();
    if (b.thrustOn && b.fuel > 0) {
      const fl = 20 + Math.random() * 16;
      const bx = tail.x - (dx / (Math.hypot(dx, dy) || 1)) * fl, by = tail.y - (dy / (Math.hypot(dx, dy) || 1)) * fl;
      ctx.fillStyle = '#ffb347';
      ctx.beginPath(); ctx.moveTo(tail.x - dy * 0.3, tail.y + dx * 0.3); ctx.lineTo(bx, by); ctx.lineTo(tail.x + dy * 0.3, tail.y - dx * 0.3); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#3d4756'; ctx.beginPath(); ctx.arc(c.x + dx * 0.12, c.y + dy * 0.12, 5, 0, Math.PI * 2); ctx.fill();
  }
}
