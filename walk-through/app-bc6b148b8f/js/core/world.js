// What a person can bump into and stand on. Fixed triangles sit in a flat grid; the things that move (door leaves, the
// lift's car and doors) are upright boxes that may be turned about the vertical. Plan coordinates throughout.
//
// The body is an upright capsule whose lower end is lifted by the height a person can step over: walls and furniture
// push it sideways, while the floor under it is found separately by looking straight down. Steps and ramps therefore
// never shake it.

const CELL = 0.5;
/** What a solid is, from the first word of its name in collision.glb. Only these two are treated differently: nobody is
 *  ever put down on furniture, and a `stop` is where the model ends, which the page says in words. */
export const KIND = { other: 0, furniture: 1, stop: 2 };

function closestOnTriangle(px, py, pz, t, o, out) {
  // Ericson, Real-Time Collision Detection, 5.1.5
  const ax = t[o], ay = t[o + 1], az = t[o + 2];
  const abx = t[o + 3] - ax, aby = t[o + 4] - ay, abz = t[o + 5] - az, acx = t[o + 6] - ax, acy = t[o + 7] - ay, acz = t[o + 8] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let v = 0, w = 0;
  if (!(d1 <= 0 && d2 <= 0)) {
    const d3 = d1 - (abx * abx + aby * aby + abz * abz), d4 = d2 - (abx * acx + aby * acy + abz * acz);
    if (d3 >= 0 && d4 <= d3) v = 1;
    else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
      else {
        const d5 = d1 - (abx * acx + aby * acy + abz * acz), d6 = d2 - (acx * acx + acy * acy + acz * acz);
        if (d6 >= 0 && d5 <= d6) w = 1;
        else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
          else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + (d5 - d6)); v = 1 - w; }
            else { const k = 1 / (va + vb + vc); v = vb * k; w = vc * k; }
          }
        }
      }
    }
  }
  out[0] = ax + abx * v + acx * w; out[1] = ay + aby * v + acy * w; out[2] = az + abz * v + acz * w;
}

const Q = [0, 0, 0];

/** The nearest point of triangle o to the upright line (x, y, z0..z1): its squared distance and the way from it. */
function lineToTriangle(x, y, z0, z1, t, o, best) {
  best.d2 = Infinity;
  const keep = (qx, qy, qz) => {
    const z = qz < z0 ? z0 : qz > z1 ? z1 : qz, dx = x - qx, dy = y - qy, dz = z - qz, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < best.d2) { best.d2 = d2; best.x = dx; best.y = dy; best.z = dz; best.at = qz; }
  };
  closestOnTriangle(x, y, z0, t, o, Q); keep(Q[0], Q[1], Q[2]);
  closestOnTriangle(x, y, z1, t, o, Q); keep(Q[0], Q[1], Q[2]);
  for (let e = 0; e < 3; e++) {
    const a = o + e * 3, b = o + ((e + 1) % 3) * 3;
    const ex = t[b] - t[a], ey = t[b + 1] - t[a + 1], ez = t[b + 2] - t[a + 2], hh = ex * ex + ey * ey;
    // Nearest in plan first (the line is upright), then the two ends cover the rest.
    if (hh < 1e-12) { const lo = Math.min(t[a + 2], t[b + 2]), hi = Math.max(t[a + 2], t[b + 2]); keep(t[a], t[a + 1], Math.min(hi, Math.max(lo, (z0 + z1) / 2))); continue; }
    let s = ((x - t[a]) * ex + (y - t[a + 1]) * ey) / hh; s = s < 0 ? 0 : s > 1 ? 1 : s;
    keep(t[a] + ex * s, t[a + 1] + ey * s, t[a + 2] + ez * s);
  }
  return best;
}

export class World {
  /** solids: the triangles, or {triangles, kinds} as planSolids() gives them. */
  constructor(solids) {
    const triangles = solids.triangles || solids;
    this.t = triangles; this.kinds = solids.kinds || new Uint8Array(triangles.length / 9); this.met = 0;
    this.count = triangles.length / 9;
    this.n = new Float32Array(this.count * 3);
    this.lo = new Float32Array(this.count); this.hi = new Float32Array(this.count);
    this.cells = new Map();
    this.seen = new Uint32Array(this.count);
    this.stamp = 0;
    this.movers = new Map();
    this.min = [Infinity, Infinity, Infinity];
    this.max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.count; i++) this.add(i);
  }

  add(i) {
    const t = this.t, o = i * 9;
    const ux = t[o + 3] - t[o], uy = t[o + 4] - t[o + 1], uz = t[o + 5] - t[o + 2], vx = t[o + 6] - t[o], vy = t[o + 7] - t[o + 1], vz = t[o + 8] - t[o + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
    if (len < 1e-10) return;
    this.n.set([nx / len, ny / len, nz / len], i * 3);
    const lo = [0, 1, 2].map((k) => Math.min(t[o + k], t[o + 3 + k], t[o + 6 + k])), hi = [0, 1, 2].map((k) => Math.max(t[o + k], t[o + 3 + k], t[o + 6 + k]));
    this.lo[i] = lo[2]; this.hi[i] = hi[2];
    for (let k = 0; k < 3; k++) { this.min[k] = Math.min(this.min[k], lo[k]); this.max[k] = Math.max(this.max[k], hi[k]); }
    for (let cx = Math.floor(lo[0] / CELL); cx <= Math.floor(hi[0] / CELL); cx++) for (let cy = Math.floor(lo[1] / CELL); cy <= Math.floor(hi[1] / CELL); cy++) {
      const key = cx * 100003 + cy, list = this.cells.get(key);
      if (list) list.push(i); else this.cells.set(key, [i]);
    }
  }

  /** Calls visit(triangle index) once for each triangle whose cells touch the plan rectangle. */
  near(x0, y0, x1, y1, visit) {
    const stamp = ++this.stamp;
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++) {
      const list = this.cells.get(cx * 100003 + cy);
      if (list) for (const i of list) if (this.seen[i] !== stamp) { this.seen[i] = stamp; visit(i); }
    }
  }

  /** A moving box: middle (x, y), half sizes, plan angle, z range. `solid` blocks people, `floor` carries them. */
  setMover(id, m) { this.movers.set(id, { angle: 0, solid: true, floor: false, ...m }); }
  removeMover(id) { this.movers.delete(id); }

  /** The highest surface straight below (x, y) between zTop and zLow: {z, slope (cosine)} or null. */
  below(x, y, zTop, zLow) {
    let z = -Infinity, slope = 1, kind = 0;
    const t = this.t;
    this.near(x, y, x, y, (i) => {
      if (this.hi[i] < zLow || this.lo[i] > zTop) return;
      const nz = this.n[i * 3 + 2];
      if (Math.abs(nz) < 0.02) return;
      const o = i * 9, x0 = t[o], y0 = t[o + 1], ux = t[o + 3] - x0, uy = t[o + 4] - y0, vx = t[o + 6] - x0, vy = t[o + 7] - y0, det = ux * vy - uy * vx;
      const a = ((x - x0) * vy - (y - y0) * vx) / det, b = (ux * (y - y0) - uy * (x - x0)) / det;
      if (a < -1e-5 || b < -1e-5 || a + b > 1 + 1e-5) return;
      const h = t[o + 2] + a * (t[o + 5] - t[o + 2]) + b * (t[o + 8] - t[o + 2]);
      // Of two surfaces at the same height (a ramp's end on a floor) the flatter one counts.
      if (h <= zTop && h >= zLow && (h > z + 1e-3 || (h > z - 1e-3 && Math.abs(nz) > slope))) { z = Math.max(z, h); slope = Math.abs(nz); kind = this.kinds[i]; }
    });
    for (const m of this.movers.values()) {
      if (!m.floor || m.z1 > zTop || m.z1 < zLow || m.z1 < z) continue;
      const [lx, ly] = toBox(m, x, y);
      if (Math.abs(lx) <= m.hx && Math.abs(ly) <= m.hy) { z = m.z1; slope = 1; kind = 0; }
    }
    return z === -Infinity ? null : { z, slope, kind };
  }

  /** Pushes the capsule {radius, step, height, walkSlope} standing at p out of everything; p changes in place. Returns true if touched. */
  push(p, body) {
    const r = body.radius, best = { d2: 0, x: 0, y: 0, z: 0, at: 0 };
    let touched = false;
    for (let round = 0; round < 6; round++) {
      let moved = false;
      const z0 = p[2] + body.step + r, z1 = Math.max(z0, p[2] + body.height - r), limit = p[2] + body.step + 0.02;
      this.near(p[0] - r, p[1] - r, p[0] + r, p[1] + r, (i) => {
        if (this.hi[i] < p[2] + body.step || this.lo[i] > p[2] + body.height) return;
        const nz = Math.abs(this.n[i * 3 + 2]), o = i * 9, t = this.t;
        if (nz > 0.999) { if (t[o + 2] < limit) return; } // a flat top low enough to step on, never an obstacle
        lineToTriangle(p[0], p[1], z0, z1, t, o, best);
        if (best.d2 >= r * r - 1e-9) return;
        if (nz >= body.walkSlope && best.at < z0) return; // ground: below() deals with it
        let h = Math.hypot(best.x, best.y);
        const d = Math.sqrt(best.d2);
        if (h < 1e-4) { // on the surface itself: leave along the wall's normal
          const nx = this.n[i * 3], ny = this.n[i * 3 + 1]; h = Math.hypot(nx, ny);
          if (h < 1e-3) return;
          best.x = nx; best.y = ny;
        }
        const k = (r - d + 1e-4) / h;
        p[0] += best.x * k; p[1] += best.y * k; moved = touched = true; this.met |= 1 << this.kinds[i];
      });
      for (const m of this.movers.values()) if (m.solid && pushFromBox(p, body, m)) moved = touched = true;
      if (!moved) break;
    }
    return touched;
  }

  /** True if the capsule fits at p. */
  free(p, body) { const q = [...p]; this.push(q, body); return Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.01; }

  /** How far a ray gets before it meets something: the distance, at most `far`. `dir` is a unit vector. */
  ray(from, dir, far) {
    this.hitKind = 0;
    const t = this.t, zLow = Math.min(from[2], from[2] + dir[2] * far), zTop = Math.max(from[2], from[2] + dir[2] * far), [px, py, pz] = from, [dx, dy, dz] = dir;
    let hit = far;
    const test = (i) => {
      if (this.hi[i] < zLow || this.lo[i] > zTop) return;
      const o = i * 9, e1x = t[o + 3] - t[o], e1y = t[o + 4] - t[o + 1], e1z = t[o + 5] - t[o + 2], e2x = t[o + 6] - t[o], e2y = t[o + 7] - t[o + 1], e2z = t[o + 8] - t[o + 2];
      const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz;
      if (Math.abs(det) < 1e-12) return;
      const f = 1 / det, sx = px - t[o], sy = py - t[o + 1], sz = pz - t[o + 2], u = f * (sx * hx + sy * hy + sz * hz);
      if (u < 0 || u > 1) return;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (dx * qx + dy * qy + dz * qz);
      if (v < 0 || u + v > 1) return;
      const s = f * (e2x * qx + e2y * qy + e2z * qz);
      if (s > 1e-4 && s < hit) { hit = s; this.hitKind = this.kinds[i]; }
    };
    const ex = px + dx * far, ey = py + dy * far;
    this.near(Math.min(px, ex), Math.min(py, ey), Math.max(px, ex), Math.max(py, ey), test);
    for (const m of this.movers.values()) if (m.solid || m.floor || m.sight) hit = Math.min(hit, rayToBox(m, from, dir, hit));
    return hit;
  }
}

function toBox(m, x, y) {
  const c = Math.cos(m.angle), s = Math.sin(m.angle), dx = x - m.x, dy = y - m.y;
  return [dx * c + dy * s, dy * c - dx * s];
}

/** Pushes a circle at p out of a moving box, by at most `most` metres. */
export function pushFromBox(p, body, m, most = Infinity, radius = body.radius) {
  if (m.z1 <= p[2] + body.step || m.z0 >= p[2] + body.height) return false;
  const [lx, ly] = toBox(m, p[0], p[1]);
  const qx = Math.max(-m.hx, Math.min(m.hx, lx)), qy = Math.max(-m.hy, Math.min(m.hy, ly));
  let ox = lx - qx, oy = ly - qy, gap;
  const d = Math.hypot(ox, oy);
  if (d >= radius - 1e-6) return false;
  if (d > 1e-6) { gap = radius - d; ox /= d; oy /= d; }
  else { // the middle is inside the box: out through the nearest side
    const sx = m.hx - Math.abs(lx), sy = m.hy - Math.abs(ly);
    if (sx < sy) { ox = lx < 0 ? -1 : 1; oy = 0; gap = sx + radius; } else { ox = 0; oy = ly < 0 ? -1 : 1; gap = sy + radius; }
  }
  gap = Math.min(gap + 1e-4, most);
  const c = Math.cos(m.angle), s = Math.sin(m.angle);
  p[0] += (ox * c - oy * s) * gap; p[1] += (ox * s + oy * c) * gap;
  return true;
}

function rayToBox(m, from, dir, far) {
  const [ox, oy] = toBox(m, from[0], from[1]), c = Math.cos(m.angle), s = Math.sin(m.angle);
  const o = [ox, oy, from[2]], d = [dir[0] * c + dir[1] * s, dir[1] * c - dir[0] * s, dir[2]], lo = [-m.hx, -m.hy, m.z0], hi = [m.hx, m.hy, m.z1];
  let a = 0, b = far;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-9) { if (o[k] < lo[k] || o[k] > hi[k]) return far; continue; }
    const p = (lo[k] - o[k]) / d[k], q = (hi[k] - o[k]) / d[k];
    a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q));
  }
  return a <= b && a > 0 ? a : far;
}
