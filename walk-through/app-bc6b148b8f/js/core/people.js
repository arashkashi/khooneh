// Who can walk here. ASSUMED: every size below is an ordinary body size chosen for this walk-through, not a measured
// person and not a figure from the project's data. Metres, metres a second, degrees.
//   eye     the height of the eyes above the floor (given by the brief: 1.60, about 1.10, about 1.20)
//   radius  half the width that must fit through a gap; a wheelchair turns on the spot inside this circle
//   step    the highest edge the person gets over without a stair
//   slope   the steepest floor they can use (the shared stair is about 31 degrees)
//   drop    the deepest edge they may step down from; anything deeper stops them, as a guard would

const deg = (d) => Math.cos((d * Math.PI) / 180);

export const PEOPLE = {
  adult: { id: 'adult', eye: 1.60, height: 1.72, radius: 0.22, step: 0.22, slope: 45, drop: 0.45, walk: 1.5, run: 3.0, boom: 2.7 },
  child: { id: 'child', eye: 1.10, height: 1.21, radius: 0.17, step: 0.20, slope: 45, drop: 0.35, walk: 1.25, run: 2.7, boom: 2.1 },
  wheelchair: { id: 'wheelchair', eye: 1.20, height: 1.33, radius: 0.34, step: 0.035, slope: 8, drop: 0.035, walk: 1.2, run: 2.0, boom: 2.6 },
};
for (const p of Object.values(PEOPLE)) p.walkSlope = deg(p.slope);
