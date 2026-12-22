// Hinged doors. A door opens when somebody comes near and heads for it, or on the E key; it closes behind them.
// It never traps anyone: only a shut door blocks the way, it never closes on a person, and a person who keeps pushing
// against a shut door opens it. An open leaf only nudges people aside, slower than they walk.
import { clamp, smooth } from './coords.js';
import { pushFromBox } from './world.js';

const OPEN_TIME = 0.75, CLOSE_TIME = 1.1;
const NEAR = 1.25, TOUCHING = 0.55, LEAVE = 1.9;   // from the person to the shut leaf
const WAIT = 0.9;                                   // after the person has left
const YIELD = 0.6;                                  // a leaf held back by a person passes after this long
const PUSH_OPEN = 0.35;                             // leaning on a shut door this long opens it
const NUDGE = 0.7;                                  // m/s, less than anybody's walking speed

/** The sideways shape of a door from walk3d.json: hinge, leaf length and thickness, and the turn in PLAN angle.
 *  axis_sign is the sign of the turn about the screen's up axis (glTF +Y), so the plan angle has the opposite sign. */
export function doorShape(d) {
  const [[x0, y0, z0], [x1, y1, z1]] = d.box, [hx, hy] = d.hinge, alongX = x1 - x0 >= y1 - y0;
  const mid = alongX ? (y0 + y1) / 2 : (x0 + x1) / 2;
  const farX = Math.abs(x0 - hx) > Math.abs(x1 - hx) ? x0 : x1, farY = Math.abs(y0 - hy) > Math.abs(y1 - hy) ? y0 : y1;
  const angle = alongX ? (farX > hx ? 0 : Math.PI) : farY > hy ? Math.PI / 2 : -Math.PI / 2;
  // The leaf's middle line may lie off the hinge's pin: `off` is that distance, along the leaf's left side.
  const off = alongX ? (mid - hy) * Math.cos(angle) : -(mid - hx) * Math.sin(angle);
  return { x: hx, y: hy, z0, z1, angle, off, width: alongX ? Math.abs(farX - hx) : Math.abs(farY - hy), thick: Math.max(0.03, alongX ? y1 - y0 : x1 - x0),
    turn: -(d.axis_sign || 1) * ((d.open_deg || 90) * Math.PI) / 180 };
}

export class Door {
  constructor(data) {
    this.id = data.id; this.data = data; this.shape = doorShape(data);
    this.share = 0; this.want = false; this.held = null; this.away = 0; this.stuck = 0;
  }

  get open() { return smooth(this.share); }
  get angle() { return this.shape.turn * this.open; }
  /** The turn for the drawn node, about the screen's up axis. */
  get yaw() { return -this.angle; }
  get shut() { return this.share < 0.02; }

  leaf(at = this.angle) {
    const s = this.shape, a = s.angle + at, c = Math.cos(a), n = Math.sin(a);
    return { x: s.x + (c * s.width) / 2 - n * s.off, y: s.y + (n * s.width) / 2 + c * s.off, angle: a, hx: s.width / 2, hy: s.thick / 2, z0: s.z0, z1: s.z1 };
  }

  sameFloor(z) { return z > this.shape.z0 - 0.6 && z < this.shape.z1 - 0.3; }

  /** Distance in plan from the person to the shut leaf. */
  distance(p) {
    const s = this.shape, c = Math.cos(s.angle), n = Math.sin(s.angle), t = clamp((p[0] - s.x) * c + (p[1] - s.y) * n, 0, s.width);
    return Math.hypot(p[0] - s.x - c * t, p[1] - s.y - n * t);
  }

  /** Would the leaf touch the person if it stood at this turn? */
  touches(p, radius, at) { return this.sameFloor(p[2]) && pushFromBox([...p], { step: 0, height: 1, radius }, this.leaf(at)); }

  /** Is the person anywhere the leaf sweeps between here and shut? */
  inSweep(p, radius) {
    const s = this.shape;
    if (!this.sameFloor(p[2]) || Math.hypot(p[0] - s.x, p[1] - s.y) > s.width + radius + 0.05) return false;
    for (let i = 0; i <= 8; i++) if (this.touches(p, radius + 0.03, (this.angle * i) / 8)) return true;
    return false;
  }

  /** The E key: opens a shut door, shuts an open one and keeps it as asked until the person has gone. */
  toggle() { this.want = !(this.want || this.share > 0.5); this.held = this.want ? 'open' : 'shut'; this.away = 0; }

  /** person: {pos, radius, heading, vel, blocked}. Returns 'open' or 'shut' when that point is reached, else null. */
  update(dt, person) {
    const { pos, radius } = person, here = this.sameFloor(pos[2]), dist = here ? this.distance(pos) : Infinity, before = this.share;
    if (dist > LEAVE) {
      this.away += dt;
      if (this.away > WAIT) { this.want = false; this.held = null; }
    } else {
      this.away = 0;
      if (dist - radius < 0.12 && person.blocked > PUSH_OPEN) { this.want = true; this.held = null; }
      if (!this.held && !this.want && (dist < TOUCHING || (dist < NEAR && this.headedFor(person)))) this.want = true;
    }
    if (this.want) {
      const next = Math.min(1, this.share + dt / OPEN_TIME);
      if (this.share < 1 && this.touches(pos, radius, this.shape.turn * smooth(next)) && this.stuck < YIELD) this.stuck += dt;
      else this.share = next;
      if (this.share === 1) this.stuck = 0;
    } else if (this.share > 0) {
      this.stuck = 0;
      if (this.inSweep(pos, radius)) { if (this.share < 1) this.share = Math.min(1, this.share + dt / OPEN_TIME); } // back off, then wait
      else this.share = Math.max(0, this.share - dt / CLOSE_TIME);
    }
    if (before === 0 && this.share > 0) return 'open';
    if (before > 0 && this.share === 0) return 'shut';
    return null;
  }

  headedFor({ pos, heading, vel }) {
    const s = this.shape, mx = s.x + (Math.cos(s.angle) * s.width) / 2 - pos[0], my = s.y + (Math.sin(s.angle) * s.width) / 2 - pos[1], d = Math.hypot(mx, my) || 1;
    const v = Math.hypot(vel[0], vel[1]);
    return v > 0.2 ? (vel[0] * mx + vel[1] * my) / (v * d) > 0.35 : (Math.cos(heading) * mx + Math.sin(heading) * my) / d > 0.6;
  }

  /** Puts the leaf into the world as it stands now. Only a shut leaf is solid; the others stop only the camera. */
  mount(world) { world.setMover('door:' + this.id, { ...this.leaf(), solid: this.shut, sight: this.shut }); }

  /** Moves a person off an open leaf, gently. */
  nudge(world, body, dt) {
    if (this.shut || !this.sameFloor(body.pos[2])) return;
    const q = [...body.pos];
    if (!pushFromBox(q, body.person, this.leaf(), NUDGE * dt, body.person.radius * 0.7)) return;
    if (world.free(q, body.person)) { body.pos[0] = q[0]; body.pos[1] = q[1]; }
  }
}
