// CRUMBLEWORKS physics v2: conventional rigid bodies — position, angle,
// velocity, angular velocity — with SAT collision for convex polygons,
// sequential-impulse contacts with friction, and distance joints solved
// positionally. Semi-implicit Euler: positional joint/contact correction
// never invents velocity, which is what lets tall stacks actually stand.
//
// (v1 was Verlet points + point-vs-polygon contacts; its corner contacts
// degenerated on aligned faces and stacks sank through themselves. The
// post-mortem lives in physics-work/ notes and the commit history.)

export function makeBody(kind, cx, cy, verts, opts = {}) {
  // verts: local [x, y] pairs, clockwise in screen space.
  let area = 0, r2 = 0;
  for (let i = 0; i < verts.length; i++) {
    const [x1, y1] = verts[i], [x2, y2] = verts[(i + 1) % verts.length];
    area += x1 * y2 - x2 * y1;
    r2 = Math.max(r2, x1 * x1 + y1 * y1);
  }
  area = Math.abs(area) / 2;
  const mass = opts.pinned ? 0 : Math.max(0.35, area / 900);
  const inertia = mass * r2 * 0.62;
  return {
    kind, verts,
    x: cx, y: cy, angle: 0,
    vx: 0, vy: 0, omega: 0,
    invMass: opts.pinned ? 0 : 1 / mass,
    invInertia: opts.pinned ? 0 : 1 / Math.max(1, inertia),
    radius: Math.sqrt(r2),
    color: opts.color || '#cccccc', edge: opts.edge || '#333333',
    isStatic: !!opts.pinned,
    label: opts.label || '',
    fuse: opts.fuse ?? -1,
    lift: opts.lift || 0,
    thrust: opts.thrust || 0, thrustOn: false, fuel: 0,
    star: !!opts.star,
    born: 0,
    sleepy: 0, asleep: false,
  };
}

// Effective inverse mass/inertia: a sleeping body is static until woken.
const em = (b) => (b.asleep ? 0 : b.invMass);
const ei = (b) => (b.asleep ? 0 : b.invInertia);
export function wake(b) { if (b) { b.asleep = false; b.sleepy = 0; b.provoked = 0; } }

export function centroid(body) { return { x: body.x, y: body.y }; }
export function bodyAngle(body) { return body.angle; }
export function bodySpeed(body) { return Math.hypot(body.vx, body.vy); }

export function pointsOf(body) {
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  return body.verts.map(([lx, ly]) => ({
    x: body.x + lx * c - ly * s,
    y: body.y + lx * s + ly * c,
  }));
}
export function localPoint(body, lx, ly) {
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}
export function toLocal(body, wx, wy) {
  const c = Math.cos(-body.angle), s = Math.sin(-body.angle);
  const dx = wx - body.x, dy = wy - body.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}
export function translate(body, dx, dy) { body.x += dx; body.y += dy; }
export function impulse(body, ix, iy) {
  wake(body);
  body.vx += ix * body.invMass; body.vy += iy * body.invMass;
}
export function impulseAt(body, wx, wy, ix, iy) {
  wake(body);
  body.vx += ix * body.invMass; body.vy += iy * body.invMass;
  const rx = wx - body.x, ry = wy - body.y;
  body.omega += (rx * iy - ry * ix) * body.invInertia;
}
export function setVelocity(body, vx, vy) { body.vx = vx; body.vy = vy; }

const cross = (ax, ay, bx, by) => ax * by - ay * bx;

function project(pts, nx, ny) {
  let min = Infinity, max = -Infinity;
  for (const p of pts) { const d = p.x * nx + p.y * ny; if (d < min) min = d; if (d > max) max = d; }
  return { min, max };
}

// Per-vertex contacts: for each vertex of P inside Q, the exit face is the
// edge of Q the vertex is closest to leaving through, and the contact
// normal is THAT FACE's outward normal. This is the crucial difference from
// raw SAT minimum-axis: a vertex resting on a flat face gets the face's
// normal, never a slanted edge axis of its own polygon — slanted-axis
// resolution wedged resting stacks apart sideways, millimetre by
// millimetre, until towers fell over on their own.
// flip=false: vertices of B inside A, normal points A->B (outward of A).
// flip=true: vertices of A inside B, normal points A->B (into B = -outward of B).
function vertexContacts(P, Q, flip, out) {
  const pp = pointsOf(P), pq = pointsOf(Q);
  for (const p of pp) {
    let bestDist = -Infinity, bnx = 0, bny = 0, inside = true;
    for (let i = 0; i < pq.length; i++) {
      const a = pq[i], b = pq[(i + 1) % pq.length];
      const ex = b.x - a.x, ey = b.y - a.y;
      const len = Math.hypot(ex, ey) || 1;
      const nx = ey / len, ny = -ex / len;
      const dist = (p.x - a.x) * nx + (p.y - a.y) * ny;
      if (dist > 0.001) { inside = false; break; }
      if (dist > bestDist) { bestDist = dist; bnx = nx; bny = ny; }
    }
    if (!inside) continue;
    out.push({
      nx: flip ? -bnx : bnx, ny: flip ? -bny : bny,
      pen: -bestDist, px: p.x, py: p.y,
    });
  }
}

// Broadphase SAT overlap test (axis list only — no contact data).
function satOverlap(A, B) {
  const pa = pointsOf(A), pb = pointsOf(B);
  for (const pts of [pa, pb]) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ex = b.x - a.x, ey = b.y - a.y;
      const len = Math.hypot(ex, ey) || 1;
      const nx = ey / len, ny = -ex / len;
      const ra = project(pa, nx, ny), rb = project(pb, nx, ny);
      if (Math.min(ra.max, rb.max) - Math.max(ra.min, rb.min) <= 0) return false;
    }
  }
  return true;
}

function satCollide(A, B) {
  if (!satOverlap(A, B)) return null;
  const contacts = [];
  vertexContacts(B, A, false, contacts);
  vertexContacts(A, B, true, contacts);
  if (contacts.length === 0) {
    // edge-edge crossing with no vertex inside either polygon (rare: long
    // thin bodies crossing) — one coarse contact at the midpoint.
    const dx = B.x - A.x, dy = B.y - A.y, dl = Math.hypot(dx, dy) || 1;
    contacts.push({ nx: dx / dl, ny: dy / dl, pen: 1.5, px: (A.x + B.x) / 2, py: (A.y + B.y) / 2 });
  }
  contacts.sort((a, b) => b.pen - a.pen);
  return contacts.slice(0, 4);
}

function applyImpulseAt(body, px, py, jx, jy) {
  if (em(body) === 0) return;
  body.vx += jx * body.invMass; body.vy += jy * body.invMass;
  body.omega += cross(px - body.x, py - body.y, jx, jy) * body.invInertia;
}

function solveContact(A, B, hit, mu, share = 1) {
  A.supported = true; B.supported = true;
  // Wake a sleeping partner when the contact is real: a fast impact, or
  // actual pressure — the awake body closing in with penetration behind it
  // (a crate rising into a sleeping star must wake it, not treat it as an
  // immovable ceiling). Resting creep has vn ≈ 0 and pen ≈ 0, so stacks
  // are not disturbed.
  if (A.asleep !== B.asleep) {
    const fast = A.asleep ? B : A, slow = A.asleep ? A : B;
    const rvx = (B.vx - B.omega * (hit.py - B.y)) - (A.vx - A.omega * (hit.py - A.y));
    const rvy = (B.vy + B.omega * (hit.px - B.x)) - (A.vy + A.omega * (hit.px - A.x));
    const vn = rvx * hit.nx + rvy * hit.ny;
    // the pressure case is directional: the awake body must be moving UP
    // into the sleeper (balloon-lift). A body settling DOWN onto a sleeper
    // also shows vn ≈ −12 from one substep of gravity — that must not wake.
    if (Math.hypot(fast.vx, fast.vy) > 60 || hit.pen > 1.0 || (hit.pen > 0.1 && vn < -8 && fast.vy < -10)) wake(slow);
    // Provocation: a partner that keeps moving/rotating against the
    // sleeper (a domino leaning its weight over) wakes it within ~0.25s.
    // Resting neighbours are far below these motion thresholds.
    if (Math.hypot(fast.vx, fast.vy) > 25 || Math.abs(fast.omega) > 0.5) {
      slow.provoked = (slow.provoked || 0) + 1;
      if (slow.provoked > 30) wake(slow);
    }
  }
  const totalInv = em(A) + em(B);
  if (totalInv === 0) return;
  // positional: push apart along the normal, split by inverse mass and by
  // the number of contacts in this pair (two face contacts must not each
  // push the full depth — that double-push pops stacks upward)
  const corr = (Math.max(0, hit.pen - 0.04) * 0.85) / share;
  A.x -= hit.nx * corr * (em(A) / totalInv); A.y -= hit.ny * corr * (em(A) / totalInv);
  B.x += hit.nx * corr * (em(B) / totalInv); B.y += hit.ny * corr * (em(B) / totalInv);
  // velocity: normal impulse at the contact point, then clamped friction
  const rax = hit.px - A.x, ray = hit.py - A.y;
  const rbx = hit.px - B.x, rby = hit.py - B.y;
  const rvx = (B.vx - B.omega * rby) - (A.vx - A.omega * ray);
  const rvy = (B.vy + B.omega * rbx) - (A.vy + A.omega * rax);
  const vn = rvx * hit.nx + rvy * hit.ny;
  if (vn < 0) {
    const raCn = cross(rax, ray, hit.nx, hit.ny), rbCn = cross(rbx, rby, hit.nx, hit.ny);
    const denom = totalInv + ei(A) * raCn * raCn + ei(B) * rbCn * rbCn;
    const j = (-vn / denom);
    applyImpulseAt(A, hit.px, hit.py, -hit.nx * j, -hit.ny * j);
    applyImpulseAt(B, hit.px, hit.py, hit.nx * j, hit.ny * j);
    // friction
    const tx = -hit.ny, ty = hit.nx;
    const rvx2 = (B.vx - B.omega * rby) - (A.vx - A.omega * ray);
    const rvy2 = (B.vy + B.omega * rbx) - (A.vy + A.omega * rax);
    const vt = rvx2 * tx + rvy2 * ty;
    const raCt = cross(rax, ray, tx, ty), rbCt = cross(rbx, rby, tx, ty);
    const denomT = totalInv + ei(A) * raCt * raCt + ei(B) * rbCt * rbCt;
    let jt = -vt / denomT;
    const maxF = mu * (A.fric ?? 1) * (B.fric ?? 1) * j;
    jt = Math.max(-maxF, Math.min(maxF, jt));
    applyImpulseAt(A, hit.px, hit.py, -tx * jt, -ty * jt);
    applyImpulseAt(B, hit.px, hit.py, tx * jt, ty * jt);
  }
}

function solveGround(body, world) {
  if (body.invMass === 0 || body.asleep) return;
  const pts = pointsOf(body);
  // Gather every penetrating vertex first, then solve them Jacobi-style:
  // all impulses are computed from the same velocity snapshot and applied
  // as one sum. Solving corners sequentially (Gauss-Seidel) let each
  // corner's torque change the next corner's contact velocity, and the
  // rocking that pumped made resting bodies walk sideways across the floor.
  const hits = [];
  let maxPen = 0;
  for (const p of pts) {
    const gy = world.floorAt ? world.floorAt(p.x) : world.groundY;
    let pen = p.y - gy, nx = 0, ny = -1, cxp = p.x, cyp = gy;
    if (p.y < 8 && 8 - p.y > pen) { pen = 8 - p.y; nx = 0; ny = 1; cxp = p.x; cyp = 8; }
    if (p.x < 8 && 8 - p.x > pen) { pen = 8 - p.x; nx = 1; ny = 0; cxp = 8; cyp = p.y; }
    if (p.x > world.width - 8 && p.x - (world.width - 8) > pen) { pen = p.x - (world.width - 8); nx = -1; ny = 0; cxp = world.width - 8; cyp = p.y; }
    if (pen <= 0) continue;
    hits.push({ pen, nx, ny, cxp, cyp });
    if (pen > maxPen) maxPen = pen;
  }
  if (hits.length === 0) return;
  body.supported = true;
  // positional: lift once by the deepest penetration, along its normal mix
  body.x += hits[0].nx * 0; // (normals are axis-aligned; use per-hit lift below)
  let liftX = 0, liftY = 0;
  for (const h of hits) if (h.pen === maxPen) { liftX += h.nx; liftY += h.ny; }
  const ll = Math.hypot(liftX, liftY) || 1;
  body.x += (liftX / ll) * maxPen * 0.92;
  body.y += (liftY / ll) * maxPen * 0.92;
  // velocity: sum of per-contact impulses from the pre-solve snapshot
  let jx = 0, jy = 0, torque = 0;
  const svx = body.vx, svy = body.vy, som = body.omega;
  for (const h of hits) {
    const rx = h.cxp - body.x, ry = h.cyp - body.y;
    const rvx = svx - som * ry, rvy = svy + som * rx;
    const vn = rvx * h.nx + rvy * h.ny;
    if (vn >= 0) continue;
    const rCn = cross(rx, ry, h.nx, h.ny);
    const denom = body.invMass + body.invInertia * rCn * rCn;
    const j = -vn / denom / hits.length;
    jx += h.nx * j; jy += h.ny * j;
    torque += cross(rx, ry, h.nx * j, h.ny * j);
    const tx = -h.ny, ty = h.nx;
    const vt = rvx * tx + rvy * ty;
    const rCt = cross(rx, ry, tx, ty);
    const denomT = body.invMass + body.invInertia * rCt * rCt;
    let jt = -vt / denomT / hits.length;
    const maxF = 0.92 * j;
    jt = Math.max(-maxF, Math.min(maxF, jt));
    jx += tx * jt; jy += ty * jt;
    torque += cross(rx, ry, tx * jt, ty * jt);
  }
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  body.omega += torque * body.invInertia;
}

function solveJoint(L) {
  const A = L.a.body, B = L.b.body;
  const pa = localPoint(A, L.a.lx, L.a.ly), pb = localPoint(B, L.b.lx, L.b.ly);
  const dx = pb.x - pa.x, dy = pb.y - pa.y;
  const d = Math.hypot(dx, dy) || 0.0001;
  if (L.mode === 'rope' && d <= L.rest) return;
  const nx = dx / d, ny = dy / d;
  // Ropes are solved LINEAR-ONLY (no torque coupling): a rope anchor offset
  // from the centre otherwise feeds the positional solve's rotation back
  // into the velocity pass and the pair spin-annihilates all motion.
  const linearOnly = L.mode === 'rope';
  // velocity pass: a positional-only joint lets a hanging body's velocity
  // grow forever (gravity adds, the joint silently repositions) until it
  // is a phantom-energy bomb. Cancel the separating anchor velocity for
  // ropes, all of it for rods, some for springs.
  {
    const rax0 = pa.x - A.x, ray0 = pa.y - A.y, rbx0 = pb.x - B.x, rby0 = pb.y - B.y;
    const rvx = linearOnly ? B.vx - A.vx : (B.vx - B.omega * rby0) - (A.vx - A.omega * ray0);
    const rvy = linearOnly ? B.vy - A.vy : (B.vy + B.omega * rbx0) - (A.vy + A.omega * rax0);
    const vn = rvx * nx + rvy * ny;
    const raCn0 = cross(rax0, ray0, nx, ny), rbCn0 = cross(rbx0, rby0, nx, ny);
    const denom0 = em(A) + em(B) + (linearOnly ? 0 : ei(A) * raCn0 * raCn0 + ei(B) * rbCn0 * rbCn0);
    if (denom0 > 0) {
      const want = L.mode === 'rope' ? Math.max(0, vn) : L.mode === 'rod' ? vn : vn * 0.25;
      if (want !== 0) {
        const j = want / denom0;
        if (linearOnly) {
          A.vx += nx * j * em(A); A.vy += ny * j * em(A);
          B.vx -= nx * j * em(B); B.vy -= ny * j * em(B);
        } else {
          applyImpulseAt(A, pa.x, pa.y, nx * j, ny * j);
          applyImpulseAt(B, pb.x, pb.y, -nx * j, -ny * j);
        }
      }
    }
  }
  const err = (d - L.rest) * (L.mode === 'spring' ? 0.18 : 0.9);
  // a moving awake partner wakes a sleeping one through the joint — either
  // by speed, or by tension: a taut, displaced joint means something is
  // really pulling (a balloon straining at a frozen crate never gets fast,
  // because the rope keeps cancelling its velocity)
  if (A.asleep !== B.asleep) {
    const fast = A.asleep ? B : A, slow = A.asleep ? A : B;
    const straining = fast.lift || (fast.thrustOn && fast.fuel > 0);
    if (straining || Math.hypot(fast.vx, fast.vy) > 60 || Math.abs(d - L.rest) > 2) wake(slow);
  }
  const rax = pa.x - A.x, ray = pa.y - A.y, rbx = pb.x - B.x, rby = pb.y - B.y;
  const raCn = cross(rax, ray, nx, ny), rbCn = cross(rbx, rby, nx, ny);
  const denom = em(A) + em(B) + (linearOnly ? 0 : ei(A) * raCn * raCn + ei(B) * rbCn * rbCn);
  if (denom === 0) return;
  const lam = err / denom;
  const px = nx * lam, py = ny * lam;
  A.x += px * em(A); A.y += py * em(A); if (!linearOnly) A.angle += ei(A) * cross(rax, ray, px, py);
  B.x -= px * em(B); B.y -= py * em(B); if (!linearOnly) B.angle -= ei(B) * cross(rbx, rby, px, py);
}

// One fixed step of the whole world.
export function stepWorld(world, dt) {
  const { bodies, links } = world;
  for (const b of bodies) { b.supported = false; if (b.asleep) b.provoked = Math.max(0, (b.provoked || 0) - 1); }
  for (const b of bodies) {
    if (b.invMass === 0) continue;
    if (b.thrustOn && b.fuel > 0) wake(b); // a lit rocket is never asleep
    if (b.asleep) continue;
    b.vy += world.gravity * dt;
    b.vx += world.wind * dt;
    if (b.lift) { b.vy -= b.lift * dt; b.vx *= 0.97; b.vy *= 0.97; if (b.vy < -170) b.vy = -170; } // balloons drag hard and top out: they waft, not rocket
    if (b.thrustOn && b.fuel > 0) {
      b.fuel -= dt;
      b.vx += Math.cos(b.angle) * b.thrust * dt;
      b.vy += Math.sin(b.angle) * b.thrust * dt;
    }
    // gentle angular/air damping keeps the sandbox readable
    b.vx *= world.airDrag; b.vy *= world.airDrag; b.omega *= 0.995;
    if (b.stable) b.omega *= 0.85; // gimballed mount: the cart rocket resists tumbling its rig
    const sp = Math.hypot(b.vx, b.vy), cap = world.maxSpeed || 2400;
    if (sp > cap) { b.vx = (b.vx / sp) * cap; b.vy = (b.vy / sp) * cap; }
    b.omega = Math.max(-14, Math.min(14, b.omega));
    b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.omega * dt;
  }
  for (let it = 0; it < world.iterations; it++) {
    for (const L of links) solveJoint(L);
    for (const b of bodies) solveGround(b, world);
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const A = bodies[i], B = bodies[j];
        if (em(A) === 0 && em(B) === 0) continue;
        if (Math.abs(A.x - B.x) > A.radius + B.radius + 30) continue;
        if (Math.abs(A.y - B.y) > A.radius + B.radius + 30) continue;
        const hits = satCollide(A, B);
        if (hits) for (const hit of hits) solveContact(A, B, hit, 0.55, hits.length);
      }
    }
  }
  // Support loss: a sleeping body with nothing touching it this step has
  // had its support knocked away — wake it and let it fall.
  for (const b of bodies) {
    if (b.asleep && !b.supported) wake(b);
  }
  // Sleep: a body that stays slow for ~0.7s freezes solid (velocities zeroed,
  // solvers treat it as static). This is what finally makes tall stacks
  // stand forever: solver creep, however small, cannot accumulate in a
  // frozen body. Anything fast hitting it, an explosion, a joint partner
  // moving, or the player's hand wakes it again.
  for (const b of bodies) {
    if (b.invMass === 0 || b.asleep) continue;
    if (Math.hypot(b.vx, b.vy) < 26 && Math.abs(b.omega) < 0.3) {
      b.vx *= 0.88; b.vy *= 0.88; b.omega *= 0.82;
      // sleep needs support: a body hanging in mid-air must never freeze
      if (b.supported && Math.hypot(b.vx, b.vy) < 13 && Math.abs(b.omega) < 0.16) {
        b.sleepy++;
        if (b.sleepy > 40 && !b.lift) { b.asleep = true; b.vx = 0; b.vy = 0; b.omega = 0; }
      } else b.sleepy = 0;
    } else b.sleepy = 0;
  }
}
