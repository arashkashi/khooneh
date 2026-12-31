// The export draws each small leaf as one kite: its two tips and its two widest places. Here every kite is spread to the
// rectangle round it, and each corner learns where in the leaf it lies, so that the graphics chip can cut a real outline
// out of the rectangle (view/leaf.js). Leaves that were modelled with faces of their own are left as they are.

/** What outline a leaf gets. */
export const SHAPE = { none: 0, small: 1, pointed: 2, lobed: 3 };
const SAME = 0.04;            // how far from a perfect kite, as a share of its size
const ORDER = [[0, 2, 1, 3], [1, 3, 0, 2]];

/** The kite in four corners given in turn: {tips: [i, j], sides: [i, j], long, wide}, or null when it is none. */
export function kiteOf(p) {
  let best = null;
  for (const [a, b, c, d] of ORDER) {
    const L = [0, 1, 2].map((k) => p[b][k] - p[a][k]), W = [0, 1, 2].map((k) => p[d][k] - p[c][k]), long = Math.hypot(...L), wide = Math.hypot(...W);
    if (long < 1e-4 || wide < 1e-4 || long < wide * 0.98) continue;
    if (Math.abs(L[0] * W[0] + L[1] * W[1] + L[2] * W[2]) > SAME * long * wide) continue;
    // The middle of the sides lies on the line between the tips, and well inside it.
    const m = [0, 1, 2].map((k) => (p[c][k] + p[d][k]) / 2 - p[a][k]), t = (m[0] * L[0] + m[1] * L[1] + m[2] * L[2]) / long ** 2;
    if (t < 0.1 || t > 0.9 || Math.hypot(...m.map((v, k) => v - t * L[k])) > SAME * long) continue;
    if (!best || long > best.long) best = { tips: [a, b], sides: [c, d], long, wide };
  }
  return best;
}

export function shapeOf(long, wide) { return long > 0.075 && wide > 0.62 * long ? SHAPE.lobed : long > 0.028 ? SHAPE.pointed : SHAPE.small; }

/** Spreads the kites among the triangles. pos (x, y, z, up is y) is changed in place. Gives four numbers from -127 to 127 for every corner:
 *  across, along (the tip is +127), the shape (0: not a kite) and a number of the leaf's own; and how many kites there were. */
export function spreadKites(pos, index) {
  const n = pos.length / 3, at = new Int8Array(n * 4), seen = new Map(), key = (i) => Math.round(pos[i * 3] * 5e3) * 4e9 + Math.round(pos[i * 3 + 1] * 5e3) * 6e4 + Math.round(pos[i * 3 + 2] * 5e3), used = new Uint8Array(n);
  for (const i of index) used[i]++;
  for (let i = 0; i < n; i++) { const k = key(i); seen.set(k, (seen.get(k) || 0) + 1); }
  let kites = 0;
  for (let t = 0; t + 5 < index.length; t += 6) {
    const q = [index[t], index[t + 1], index[t + 2], index[t + 5]];
    if (index[t + 3] !== q[0] || index[t + 4] !== q[2]) { t -= 3; continue; }              // not a pair: go on with the next triangle
    if (used[q[0]] !== 2 || used[q[1]] !== 1 || used[q[2]] !== 2 || used[q[3]] !== 1 || q.some((i) => seen.get(key(i)) !== 1)) continue;   // a face among neighbours
    const p = q.map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), kite = kiteOf(p); if (!kite) continue;
    let [a, b] = kite.tips; const [c, d] = kite.sides; if (p[b][1] > p[a][1]) [a, b] = [b, a];      // leaves hang: the tip is the lower end
    const half = [0, 1, 2].map((k) => (p[d][k] - p[c][k]) / 2), shape = shapeOf(kite.long, kite.wide), own = ((kites * 73) % 255) - 127;
    // In turn round the kite: stem, side, tip, side. Each corner goes to the rectangle's corner next to it, so no triangle turns over.
    for (const [i, end, side] of [[a, 0, 1], [c, 0, -1], [b, 1, -1], [d, 1, 1]]) {
      const base = p[end ? b : a], v = q[i];
      for (let k = 0; k < 3; k++) pos[v * 3 + k] = base[k] + side * half[k];
      at.set([side * 127, end ? 127 : -127, shape, own], v * 4);
    }
    kites++;
  }
  return { at, kites };
}
