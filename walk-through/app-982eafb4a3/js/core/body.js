// Moves one person through the world, a fixed short time at a time. No graphics.
import { ease } from './coords.js';
import { KIND } from './world.js';

export const STEP_TIME = 1 / 120;
const HOP = 0.05;           // the longest single move, well under every body's radius, so nobody passes through a wall
const GRAVITY = 9.8;
const PROBES = [[0.08, 0], [-0.08, 0], [0, 0.08], [0, -0.08]];  // finds the floor either side of a narrow gap (the lift's sill)

export function makeBody(person, pos) {
  return { person, pos: [...pos], vel: [0, 0], fall: 0, seenZ: pos[2], grounded: true, speed: 0, travelled: 0, blocked: 0, met: 0 };
}

/** The floor for a person at p: {z, slope}, or null when there is none near enough to stand on or step down to. */
export function footing(world, p, person) {
  const top = p[2] + person.step + 0.01, near = p[2] - person.step - 0.01;
  const mid = world.below(p[0], p[1], top, p[2] - person.drop - 0.01);
  if (mid && mid.z >= near) return mid;
  let best = null;
  for (const [dx, dy] of PROBES) {
    const g = world.below(p[0] + dx, p[1] + dy, top, near);
    if (g && (!best || g.z > best.z)) best = g;
  }
  return best || mid;
}

const usable = (g, person) => g && g.slope >= person.walkSlope;

/** One fixed step. `wish` is the wanted plan velocity in m/s. */
export function stepBody(world, body, wish, dt = STEP_TIME) {
  world.met = 0;
  const { person, pos } = body, k = ease(11, dt);
  body.vel[0] += (wish[0] - body.vel[0]) * k; body.vel[1] += (wish[1] - body.vel[1]) * k;
  const from = [pos[0], pos[1]], len = Math.hypot(body.vel[0], body.vel[1]) * dt, hops = Math.max(1, Math.ceil(len / HOP));
  for (let i = 0; i < hops; i++) hop(world, body, (body.vel[0] * dt) / hops, (body.vel[1] * dt) / hops);
  const went = Math.hypot(pos[0] - from[0], pos[1] - from[1]);
  body.speed += (went / dt - body.speed) * ease(14, dt);
  body.travelled += went;
  const wanted = Math.hypot(wish[0], wish[1]) * dt;
  body.blocked = wanted > 0.001 && went < wanted * 0.25 ? body.blocked + dt : 0;

  body.met = world.met;

  const g = footing(world, pos, person);
  if (g && pos[2] <= g.z + person.step + 0.01) { pos[2] = g.z; body.fall = 0; body.grounded = true; }
  else {
    body.grounded = false; body.fall += GRAVITY * dt;
    const land = world.below(pos[0], pos[1], pos[2] + 0.01, pos[2] - body.fall * dt);
    if (land) { pos[2] = land.z; body.fall = 0; body.grounded = true; } else pos[2] -= body.fall * dt;
  }
  // The eye and the figure follow the feet softly, so steps and sills are felt, not jolted over.
  body.seenZ += (pos[2] - body.seenZ) * ease(body.grounded ? 16 : 60, dt);
}

function hop(world, body, dx, dy) {
  const { pos, person } = body, here = footing(world, pos, person);
  const attempt = (mx, my) => {
    const q = [pos[0] + mx, pos[1] + my, pos[2]];
    world.push(q, person);
    // A person in the air or already on ground they cannot use may always move, so that they can get off it.
    if (usable(here, person) && !usable(footing(world, q, person), person)) return false;
    if (Math.hypot(q[0] - pos[0], q[1] - pos[1]) > 0.5) return false;
    pos[0] = q[0]; pos[1] = q[1];
    return true;
  };
  if (attempt(dx, dy) || (dx === 0 && dy === 0)) return;
  // Slide along the edge instead of stopping dead.
  if (Math.abs(dx) > Math.abs(dy)) { if (!attempt(dx, 0)) attempt(0, dy); } else if (!attempt(0, dy)) attempt(dx, 0);
}

/** A place near p where the person fits and has a floor to use, never a piece of furniture; null if there is none
 *  within 1.2 m. `ok` may refuse a spot, to keep to the same room. */
export function findPlace(world, p, person, ok = () => true) {
  for (let ring = 0; ring <= 12; ring++) for (let i = 0; i < (ring ? 12 : 1); i++) {
    const a = (i * Math.PI) / 6, q = [p[0] + Math.cos(a) * ring * 0.1, p[1] + Math.sin(a) * ring * 0.1, p[2]];
    const g = world.below(q[0], q[1], p[2] + 0.12, p[2] - 0.6);
    if (!usable(g, person) || g.kind === KIND.furniture || !ok(q)) continue;
    q[2] = g.z;
    if (world.free(q, person)) return q;
  }
  return null;
}

export function placeBody(body, pos) {
  body.pos = [...pos]; body.vel = [0, 0]; body.fall = 0; body.seenZ = pos[2]; body.speed = 0; body.blocked = 0; body.grounded = true;
}
