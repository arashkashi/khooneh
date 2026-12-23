// The lift: a state machine for the car and its doors, and the solid parts that go with them (collision.glb has none).
//   idle (doors shut) -> opening -> open -> closing -> idle or moving -> opening ...
// Rules: the car moves only with its doors shut; the doors never close while somebody is in the doorway, and turn back
// if anybody steps in; a person inside can always open the doors when the car stands at a floor.
import { smooth } from './coords.js';

const DOOR_TIME = 1.4, DWELL = 4.0, SPEED = 0.9, ACCEL = 0.6;
export const DOORWAY = 0.45;       // half the clear door width: 0.90 m (structure-1405.json), used when walk3d.json gives none

/** Time to go `way` metres from rest to rest, and the way gone after t seconds. */
export function ride(way, t) {
  const d = Math.abs(way), v = Math.min(SPEED, Math.sqrt(d * ACCEL)), ta = v / ACCEL, total = 2 * ta + (d - v * ta) / v;
  if (t === undefined) return total;
  const s = Math.min(t, total);
  const gone = s < ta ? (ACCEL * s * s) / 2 : s <= total - ta ? v * s - (v * ta) / 2 : d - (ACCEL * (total - s) ** 2) / 2;
  return Math.sign(way) * gone;
}

/** The levels the car can really stop at: those the export also built. */
export function usableStops(data) {
  const built = new Map((data.levels || []).map((l) => [l.id, l]));
  return ((data.lift || {}).stops || []).filter((s) => built.has(s.level)).map((s) => ({ ...s, ...pick(built.get(s.level)) })).sort((a, b) => a.elev - b.elev);
}
const pick = (l) => ({ name_en: l.name_en, name_fa: l.name_fa });

export class Lift {
  constructor(data) {
    this.stops = usableStops(data);
    const [[x0, y0, z0], [x1, y1, z1]] = data.lift.car_box, side = data.lift.door_side || 'x0';
    this.box = { x0, y0, x1, y1, floor: 0, top: z1 - z0 }; this.side = side;
    // The export draws the car standing at one stop; the drawn node moves by the difference to it.
    this.drawnAt = this.stops.reduce((b, s) => (Math.abs(s.elev - z0) < Math.abs(b - z0) ? s.elev : b), Infinity);
    this.sill = z0 - this.drawnAt;
    const span = side[0] === 'x' ? [y0, y1] : [x0, x1], mid = (span[0] + span[1]) / 2, k = side[0] === 'x' ? 1 : 0, door = data.lift.door_box;
    this.door = door ? [door[0][k], door[1][k]] : [mid - DOORWAY, mid + DOORWAY];
    this.at = Math.max(0, this.stops.findIndex((s) => s.elev === this.drawnAt));
    this.z = this.stops[this.at].elev; this.share = 0; this.phase = 'idle'; this.queue = []; this.timer = 0; this.dir = 0;
    this.ready = () => true;       // may a level be shown? The doors wait for it (the page sets this while parts load)
    this.waiting = false;
  }

  get open() { return smooth(this.share); }
  get level() { return this.stops[this.at].level; }
  /** How far the drawn car has moved from where the export put it. */
  get offset() { return this.z - this.drawnAt; }
  get floorZ() { return this.z + this.sill; }

  /** A call from a landing, or a floor chosen in the car. */
  go(level) {
    const i = this.stops.findIndex((s) => s.level === level);
    if (i < 0) return false;
    if (i === this.at && this.phase !== 'moving') { this.openDoors(); return true; }
    if (!this.queue.includes(i)) this.queue.push(i);
    if (this.phase === 'open') this.timer = Math.min(this.timer, 1.0);   // somebody chose a floor: no need to wait out the dwell
    return true;
  }

  openDoors() {
    if (this.phase === 'moving') return false;
    if (this.phase === 'open') this.timer = DWELL; else this.phase = 'opening';
    return true;
  }

  closeDoors() { if (this.phase === 'open') this.timer = 0; }

  inCar(p) {
    const b = this.box;
    return p[0] > b.x0 && p[0] < b.x1 && p[1] > b.y0 && p[1] < b.y1 && Math.abs(p[2] - this.floorZ) < 0.5;
  }

  /** In the way of the doors: the strip between the landing and the inside of the car, plus the person's own width. */
  inDoorway(p, radius) {
    const b = this.box, [d0, d1] = this.door;
    if (Math.abs(p[2] - this.z) > 0.5) return false;
    const along = this.side[0] === 'x' ? p[1] : p[0], across = this.side[0] === 'x' ? p[0] : p[1], face = b[this.side], inward = this.side[1] === '0' ? across - face : face - across;
    return along > d0 - radius && along < d1 + radius && inward > -0.35 - radius && inward < radius;
  }

  /** Somebody has chosen a floor but stands where the doors would close: they must come further in, or step out. */
  heldBy(person) { return this.phase === 'open' && this.queue.length > 0 && this.inDoorway(person.pos, person.radius); }

  /** person: {pos, radius}. Returns what happened: 'opening', 'closing', 'leaving', 'arrived' or null. */
  update(dt, person) {
    const blocked = this.inDoorway(person.pos, person.radius), inside = this.inCar(person.pos);
    switch (this.phase) {
      case 'opening':
        this.waiting = this.share === 0 && !this.ready(this.level);
        if (this.waiting) return null;
        this.share = Math.min(1, this.share + dt / DOOR_TIME);
        if (this.share === 1) { this.phase = 'open'; this.timer = DWELL; }
        return null;
      case 'open':
        if (blocked) { this.timer = Math.max(this.timer, 1.0); return null; }
        this.timer -= dt;
        // With nobody inside and nobody waiting elsewhere the doors close too; with somebody inside and no floor chosen they stay open.
        if (this.timer <= 0 && (this.queue.length || !inside)) { this.phase = 'closing'; return 'closing'; }
        return null;
      case 'closing':
        if (blocked) { this.phase = 'opening'; return 'opening'; }
        this.share = Math.max(0, this.share - dt / DOOR_TIME);
        if (this.share === 0) this.phase = 'idle';
        return null;
      case 'moving': {
        this.timer += dt;
        const way = this.stops[this.at].elev - this.from;
        if (this.timer >= ride(way)) { this.z = this.stops[this.at].elev; this.phase = 'opening'; this.dir = 0; return 'arrived'; }
        this.z = this.from + ride(way, this.timer);
        return null;
      }
      default:
        if (this.queue.length) {
          const next = this.queue.shift();
          if (next === this.at) { this.phase = 'opening'; return 'opening'; }
          this.from = this.z; this.dir = Math.sign(this.stops[next].elev - this.z); this.at = next; this.timer = 0; this.phase = 'moving';
          return 'leaving';
        }
        if (inside) { this.phase = 'opening'; return 'opening'; }          // nobody is ever shut in without a floor chosen
        return null;
    }
  }

  /** The lift's solid parts as boxes in the world: car floor, walls and doors, the sill, and the shut landing doors. */
  mount(world) {
    const b = this.box, T = 0.03, f = this.floorZ, top = f + b.top, x = this.side[0] === 'x', low = this.side[1] === '0', face = b[this.side], out = low ? -1 : 1, [d0, d1] = this.door;
    // a rectangle given across the door (from the car's front, inward positive) and along it
    const put = (id, a0, a1, l0, l1, z0, z1, kind = {}) => {
      const p = face - out * a0, q = face - out * a1, r = x ? [Math.min(p, q), l0, Math.max(p, q), l1] : [l0, Math.min(p, q), l1, Math.max(p, q)];
      world.setMover('lift:' + id, { x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2, hx: (r[2] - r[0]) / 2, hy: (r[3] - r[1]) / 2, z0, z1, ...kind });
    };
    const depth = x ? b.x1 - b.x0 : b.y1 - b.y0, s0 = x ? b.y0 : b.x0, s1 = x ? b.y1 : b.x1;
    put('floor', -T, depth + T, s0 - T, s1 + T, f - 0.15, f, { floor: true, solid: false });
    put('roof', -T, depth + T, s0 - T, s1 + T, top, top + 0.05);
    put('back', depth, depth + T, s0 - T, s1 + T, f, top);
    put('side0', -T, depth, s0 - T, s0, f, top);
    put('side1', -T, depth, s1, s1 + T, f, top);
    put('front0', -T, 0, s0, d0, f, top);
    put('front1', -T, 0, d1, s1, f, top);
    const shut = this.share < 0.9;
    put('car-door', -T, 0, d0, d1, f, top, { solid: shut });
    for (const [i, s] of this.stops.entries()) {
      const here = i === this.at && this.phase !== 'moving';
      put('landing:' + s.level, -0.14, -0.05, d0 - 0.02, d1 + 0.02, s.elev, s.elev + 2.2, { solid: !here || shut });
      // The strip from the landing to the car. It reaches under the shut doors, so there is always a floor there.
      put('sill:' + s.level, -0.5, 0.02, d0, d1, s.elev - 0.1, s.elev + this.sill, { floor: true, solid: false });
    }
  }
}
