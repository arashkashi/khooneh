// Where to stand when someone jumps to a room: the spot, and the way to look, from which most of the room is seen.
import { findPlace } from './body.js';
import { KIND } from './world.js';

const GRID = 0.25, SPOTS = 500, TRIED = 48;     // the room is searched on this grid, from the given place outwards;
                                              // at most TRIED of the spots, spread evenly, are looked from
const TURNS = 24, SIDE = 2;         // the ways to look; those within SIDE turns of one are seen with it (75 degrees in all)
const FAR = 6, NEAR = 1.1;          // more distance than FAR adds nothing; anything nearer than NEAR fills the picture
const BEYOND = 0.3;                 // a metre seen past the room's edge counts this much of one in it
const DOWN = -0.3;                  // a second look lower down, at the furniture
const THINGS = 1.2;                 // what a piece of furniture in view is worth, in metres of depth

/** {pos, heading} for `place` ({pos}), or null when nobody fits there. Every spot can be walked to from the place. */
export function vantage(world, rooms, place, person) {
  const [, , z] = place.pos, room = rooms.at([place.pos[0], place.pos[1], z + 0.3]), here = (q) => !room || room === rooms.at([q[0], q[1], z + 0.3]);
  const from = findPlace(world, place.pos, person, here); if (!from) return null;
  const spots = [from], seen = new Set(['0,0']), cell = [[0, 0]];
  for (let n = 0; n < spots.length && spots.length < SPOTS; n++) for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const i = cell[n][0] + di, j = cell[n][1] + dj, k = i + ',' + j; if (seen.has(k)) continue; seen.add(k);
    const q = [from[0] + i * GRID, from[1] + j * GRID, spots[n][2]], g = world.below(q[0], q[1], q[2] + 0.12, q[2] - 0.12);
    if (!g || g.kind === KIND.furniture || !here(q)) continue;
    q[2] = g.z; if (world.free(q, person)) { spots.push(q); cell.push([i, j]); }
  }
  let best = null;
  const flat = Math.hypot(1, DOWN);
  for (let n = 0, every = Math.max(1, spots.length / TRIED); n < spots.length; n += every) {
    const p = spots[Math.floor(n)];
    const eye = [p[0], p[1], p[2] + person.eye], depth = [], worth = [];
    for (let k = 0; k < TURNS; k++) {
      const a = (k / TURNS) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), d = world.ray(eye, [c, s, 0], FAR);
      const low = world.ray(eye, [c / flat, s / flat, DOWN / flat], FAR); let own = 0; while (own < d && here([p[0] + c * own, p[1] + s * own])) own += 0.25;
      depth.push(Math.min(d, low)); worth.push(Math.min(own, d) + BEYOND * Math.max(0, d - own) + (world.hitKind === KIND.furniture && low > NEAR && here([p[0] + (c * low) / flat, p[1] + (s * low) / flat]) ? THINGS : 0));
    }
    for (let k = 0; k < TURNS; k++) {
      let sum = 0;
      for (let o = -SIDE; o <= SIDE; o++) { const i = (k + o + TURNS) % TURNS; sum += (worth[i] - (depth[i] < NEAR ? 2 * (NEAR - depth[i]) + 1 : 0)) * (o ? 1 : 1.5); }
      if (!best || sum > best.sum + 1e-9) best = { sum, pos: p, heading: (k / TURNS) * 2 * Math.PI };
    }
  }
  return { pos: best.pos, heading: best.heading > Math.PI ? best.heading - 2 * Math.PI : best.heading };
}
