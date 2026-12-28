// Plan frame: [x east, y south, z up] in metres. Screen frame (glTF, three.js): X = x, Y = z, Z = y.
// All logic (collision, doors, lift, rooms) works in the plan frame; only the drawing code converts.
// A heading h is a plan angle: forward = (cos h, sin h), so 0 looks east and +90 degrees looks south (to the yard).

export const TAU = Math.PI * 2;

export const toView = (p) => [p[0], p[2], p[1]];
export const toPlan = (v) => [v[0], v[2], v[1]];

/** Rotation about the screen's up axis that turns a figure modelled facing +Z to the heading. */
export const headingToYaw = (h) => Math.PI / 2 - h;

/** Heading and pitch (up positive) from one plan point to another. */
export function lookFrom(pos, look) {
  const dx = look[0] - pos[0], dy = look[1] - pos[1], dz = look[2] - pos[2];
  return { heading: Math.atan2(dy, dx), pitch: Math.atan2(dz, Math.hypot(dx, dy) || 1e-9) };
}

/** The shortest signed way from angle a to angle b. */
export function angleDelta(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const smooth = (t) => t * t * (3 - 2 * t);

/** Share of the way to go in dt for an exponential approach of the given rate (per second), the same at any frame rate. */
export const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

/** Movement keys (right, forward: -1..1) to a plan direction; never longer than 1. */
export function wishDirection(right, forward, heading) {
  const n = Math.max(1, Math.hypot(right, forward));
  const c = Math.cos(heading), s = Math.sin(heading);
  // The plan's y runs south, so a person looking east (0) has south on the right hand.
  return [(forward * c - right * s) / n, (forward * s + right * c) / n];
}
