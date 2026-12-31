// Which level and which room a plan point is in. The room only changes when the person is clearly in the next one, so
// the name on the screen does not flicker on a threshold.

const EDGE = 0.12;

export class Rooms {
  constructor(data) {
    this.levels = [...data.levels].sort((a, b) => a.elev - b.elev);
    this.rooms = data.rooms;
    this.current = null; this.levelNow = null;
  }

  /** The level whose floor the feet are on or just over. On a stair the name changes past the half landing. */
  level(z) {
    let best = this.levels[0];
    for (const [i, l] of this.levels.entries()) if (i === 0 || z >= (this.levels[i - 1].elev + l.elev) / 2) best = l;
    return best;
  }

  /** The room something hangs or stands in: the storey whose floor is below it. A person's storey is the nearest floor, but a
   *  lamp under the ceiling is nearer to the floor above. */
  holding(p) { return this.at(p, this.levels.reduce((a, l) => (l.elev <= p[2] + 0.05 ? l : a), this.levels[0])); }

  at(p, lv = this.level(p[2])) {
    let best = null, size = Infinity;
    for (const r of this.rooms) if (r.level === lv.id) for (const q of r.rects) if (inside(q, p, 0)) {
      const a = (q[2] - q[0]) * (q[3] - q[1]);
      if (a < size) { best = r; size = a; }
    }
    return best;
  }

  /** Follows a moving person: {level, room, changed}. */
  follow(p) {
    const level = this.level(p[2]), found = this.at(p), now = this.current;
    let next = now;
    if (!now || now.level !== level.id) next = found;
    else if (found !== now && !now.rects.some((r) => inside(r, p, EDGE))) next = found;
    const changed = next !== now || level !== this.levelNow;
    this.current = next; this.levelNow = level;
    return { level, room: next, changed };
  }
}

const inside = (r, p, edge) => p[0] >= r[0] - edge && p[0] <= r[2] + edge && p[1] >= r[1] - edge && p[1] <= r[3] + edge;

/** The rectangle round all rooms of a level, for the map. */
export function levelBounds(rooms, level) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rooms) if (r.level === level) for (const q of r.rects) { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[3]); }
  return b[0] === Infinity ? null : b;
}

/** Room names in the data carry a description after a comma or colon; the screen shows the name first. */
export function shortName(name) {
  const [head, ...rest] = String(name || '').split(/\s*[:،]\s*|,\s+/);
  return { head: head.trim(), rest: rest.join(name && /[\u0600-\u06FF]/.test(name) ? '، ' : ', ').trim() };
}
