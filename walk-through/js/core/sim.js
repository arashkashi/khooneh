// One walk without pictures: the person, the doors, the lift and the rooms together. The page draws it; the tests walk it.
import { World } from './world.js';
import { PEOPLE } from './people.js';
import { makeBody, stepBody, placeBody, findPlace, STEP_TIME } from './body.js';
import { Door } from './doors.js';
import { Lift } from './lift.js';
import { Rooms } from './rooms.js';
import { angleDelta, ease, lookFrom, wishDirection } from './coords.js';

const REACH = 1.6;      // the E key works on a door or a call button this near

export class Sim {
  constructor(data, triangles, personId = 'adult') {
    this.data = data;
    this.world = new World(triangles);
    this.rooms = new Rooms(data);
    this.doors = data.doors.map((d) => new Door(d));
    this.lift = data.lift ? new Lift(data) : null;
    this.floor = Math.min(...data.levels.map((l) => l.elev), this.world.min[2]) - 2;
    this.events = []; this.rest = 0; this.liftWas = null;
    for (const d of this.doors) d.mount(this.world);
    if (this.lift) this.lift.mount(this.world);
    const look = lookFrom(data.spawn.pos, data.spawn.look);
    this.heading = look.heading; this.facing = look.heading; this.pitch = 0;
    this.body = makeBody(PEOPLE[personId], data.spawn.pos);
    this.goTo(data.spawn);
    this.startInside();
  }

  get person() { return { pos: this.body.pos, radius: this.body.person.radius, heading: this.heading, vel: this.body.vel, blocked: this.body.blocked }; }
  get inCar() { return !!this.lift && this.lift.inCar(this.body.pos); }

  setPerson(id) {
    this.body.person = PEOPLE[id];
    const p = findPlace(this.world, this.body.pos, this.body.person);
    if (p) placeBody(this.body, p); else this.goTo(this.data.spawn);
    this.startInside();
  }

  /** Where a step bars the way in from the street, a person who cannot climb it starts at the first place indoors.
   *  `barred` is then the step's height in metres, for the message; otherwise 0. */
  startInside() {
    this.barred = 0;
    const [x, y] = this.body.pos, [sx, sy] = this.data.spawn.pos, inside = this.data.places.find((p) => this.rooms.at(p.pos));
    if (Math.hypot(x - sx, y - sy) > 0.5 || !inside) return;
    const { person, pos } = this.body, away = Math.hypot(inside.pos[0] - x, inside.pos[1] - y), dir = [(inside.pos[0] - x) / away, (inside.pos[1] - y) / away];
    const doors = this.doors.map((d) => 'door:' + d.id), kept = doors.map((id) => this.world.movers.get(id)); doors.forEach((id) => this.world.removeMover(id));
    const scout = makeBody(person, pos);
    for (let t = 0; t < (away / person.walk) * 1.5; t += STEP_TIME) stepBody(this.world, scout, [dir[0] * person.walk, dir[1] * person.walk]);
    const h = this.stepAhead(scout.pos, dir); doors.forEach((id, i) => this.world.movers.set(id, kept[i]));
    if (Math.hypot(scout.pos[0] - x, scout.pos[1] - y) < away - 0.5 && h > 0 && this.goTo(inside)) this.barred = h;
  }

  /** The height of an edge just ahead that this person cannot get over, or 0. */
  stepAhead(pos = this.body.pos, dir = [Math.cos(this.heading), Math.sin(this.heading)]) {
    const { radius, step } = this.body.person;
    for (const d of [0.08, 0.2, 0.35]) {
      const g = this.world.below(pos[0] + dir[0] * (radius + d), pos[1] + dir[1] * (radius + d), pos[2] + 0.3, pos[2] + step + 0.005);
      if (g && g.slope > 0.98) return g.z - pos[2];
    }
    return 0;
  }

  /** Jump to {pos, look}. The place is given at the floor or at eye height; the feet go to the floor below it. */
  goTo(place) {
    const [x, y, z] = place.pos, lv = this.rooms.level(z + 0.3);
    const p = findPlace(this.world, [x, y, z], this.body.person) || findPlace(this.world, [x, y, lv.elev], this.body.person);
    if (!p) return false;
    placeBody(this.body, p);
    if (place.look) { this.heading = this.facing = lookFrom(place.pos, place.look).heading; this.pitch = 0; }
    this.safe = p;
    return true;
  }

  /** What the E key would do here: {kind: 'door' | 'call' | 'car', ...} or null. */
  action() {
    const p = this.person;
    if (this.lift && this.inCar) return { kind: 'car' };
    let best = null, d = REACH;
    for (const door of this.doors) {
      if (!door.sameFloor(p.pos[2])) continue;
      const k = door.distance(p.pos);
      if (k < d && (k < 0.6 || door.headedFor({ ...p, vel: [0, 0] }))) { best = { kind: 'door', door, open: door.want || door.share > 0.5 }; d = k; }
    }
    // On a narrow landing a front door and the lift are both in reach: the one the person looks at counts.
    const stop = this.landing();
    if (stop && (!best || this.facesLift())) return { kind: 'call', level: stop.level, here: this.lift.level === stop.level && this.lift.phase !== 'moving' };
    return best;
  }

  /** The stop whose landing doors the person stands at, or null. */
  landing() {
    if (!this.lift) return null;
    const l = this.lift, p = this.body.pos, x = l.side[0] === 'x', along = x ? p[1] : p[0], across = x ? p[0] : p[1];
    const out = l.side[1] === '0' ? l.box[l.side] - across : across - l.box[l.side];
    if (out < 0 || out > 1.7 || along < l.door[0] - 0.7 || along > l.door[1] + 0.7) return null;
    return l.stops.find((s) => Math.abs(s.elev - p[2]) < 0.5) || null;
  }

  facesLift() {
    const l = this.lift, x = l.side[0] === 'x', mid = (l.door[0] + l.door[1]) / 2, p = this.body.pos;
    const to = x ? [l.box[l.side] - p[0], mid - p[1]] : [mid - p[0], l.box[l.side] - p[1]];
    return (to[0] * Math.cos(this.heading) + to[1] * Math.sin(this.heading)) / (Math.hypot(...to) || 1) > 0.5;
  }

  act() {
    const a = this.action();
    if (a && a.kind === 'door') a.door.toggle();
    if (a && a.kind === 'car') this.lift.openDoors();
    if (a && a.kind === 'call') this.lift.go(a.level);
    return a;
  }

  /** Advances by dt seconds of real time. input: {right, forward, run}. Returns the events since the last call. */
  advance(dt, input) {
    this.events = [];
    this.rest += Math.min(dt, 0.1);
    while (this.rest >= STEP_TIME) { this.rest -= STEP_TIME; this.tick(STEP_TIME, input); }
    return this.events;
  }

  tick(dt, input) {
    const { body, world } = this, person = this.person;
    for (const d of this.doors) {
      const was = d.share, e = d.update(dt, person);
      if (e) this.events.push({ kind: 'door', what: e, door: d });
      if (d.share !== was) d.mount(world);
      d.nudge(world, body, dt);
    }
    let riding = false;
    if (this.lift) {
      const inside = this.inCar, z = this.lift.z, e = this.lift.update(dt, person);
      this.lift.mount(world);
      riding = inside && this.lift.z !== z;
      if (riding) { body.pos[2] += this.lift.z - z; body.seenZ += this.lift.z - z; }
      if (e) this.events.push({ kind: 'lift', what: e, level: this.lift.level });
    }
    const v = input.run ? body.person.run : body.person.walk, [wx, wy] = wishDirection(input.right || 0, input.forward || 0, this.heading);
    stepBody(world, body, [wx * v, wy * v], dt);
    if (riding) { body.pos[2] = this.lift.floorZ; body.fall = 0; body.grounded = true; } // whatever the shaft holds, the rider stays on the car's floor
    if (Math.hypot(wx, wy) > 0.05 && Math.hypot(body.vel[0], body.vel[1]) > 0.15) this.facing += angleDelta(this.facing, Math.atan2(body.vel[1], body.vel[0])) * ease(10, dt);
    else if (body.speed < 0.1) { // standing: the body follows once the head has turned well away
      const d = angleDelta(this.facing, this.heading);
      if (Math.abs(d) > 1.0) this.following = true; else if (Math.abs(d) < 0.08) this.following = false;
      if (this.following) this.facing += d * ease(5, dt);
    }
    if (body.pos[2] < this.floor || !body.pos.every(Number.isFinite)) {
      placeBody(body, this.safe || this.data.spawn.pos); this.events.push({ kind: 'respawn' });
    } else if (body.grounded && !this.inCar) {
      if (!this.safe || Math.hypot(body.pos[0] - this.safe[0], body.pos[1] - this.safe[1]) > 1) this.safe = [...body.pos];
    }
  }
}
