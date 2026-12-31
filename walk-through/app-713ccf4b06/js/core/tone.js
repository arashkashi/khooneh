// How the picture is developed: the exposure is metered the way the project's stills are (blender/lib/still_light.py:
// the log average of the middle 80 % goes to a mid tone, held back for bright windows), and the white balance is a
// temperature in kelvin. All plain numbers here; view/tone.js holds the same sums for the graphics chip.

const HIGHLIGHT = 4.0;

/** Stops that bring the scene's typical brightness to `key`. samples: [luminance, weight] pairs. null when all is black. */
export function meterStops(samples, key, highlight = HIGHLIGHT) {
  const v = samples.filter(([l, w]) => Number.isFinite(l) && l >= 0 && w > 0).sort((a, b) => a[0] - b[0]);
  const all = v.reduce((a, [, w]) => a + w, 0);
  if (!all) return null;
  let at = 0, sum = 0, n = 0, top = v[v.length - 1][0], found = false;
  for (const [l, w] of v) {
    const mid = at + w / 2; at += w;
    if (mid >= 0.1 * all && mid <= 0.9 * all) { sum += Math.log2(Math.max(l, 1e-6)) * w; n += w; }
    if (!found && at >= 0.98 * all) { top = l; found = true; }
  }
  const mean = n ? sum / n : Math.log2(Math.max(v[v.length >> 1][0], 1e-6));
  if (mean < -19.9) return null;
  const ev = Math.log2(key) - mean;
  return top > 0 ? Math.min(ev, Math.log2(highlight / top)) : ev;
}

/** Whether this storey has light maps. A delivery may bring the good light storey by storey. */
export function hasMaps(data, level) {
  if (data.parts.length === 1) return data.lightmaps.length > 0;
  const ids = new Set(data.parts.filter((p) => p.id !== 'shell' && p.levels.includes(level)).map((p) => p.id)); return data.lightmaps.some((m) => ids.has(m.part));
}

/** How the light maps were drawn: newer ones already carry the white balance and draw differences of light smaller, as an
 *  eye adapts: shown = gain * light ^ power. Older ones hold the light as it is. */
export function mapCurve(day = {}, baked = true) {
  const c = !baked ? null : day.curve || (day.white_k >= 6400 ? { street: 0.09, squeeze: 0.42 } : null);
  return c ? { power: c.squeeze, gain: c.street ** (1 - c.squeeze) } : { power: 1, gain: 1 };
}

/** The setting for a place: the export's own exposure, moved towards the metered one within the still's limits. */
export function exposureFor(metered, { base, down, up }) { return metered === null ? base : base + Math.max(-down, Math.min(up, metered - base)); }

const M = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]];
const BRADFORD = [[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]];
const mul = (a, b) => a.map((r) => b[0].map((_, j) => r.reduce((s, v, k) => s + v * b[k][j], 0)));
const apply = (a, v) => a.map((r) => r.reduce((s, k, i) => s + k * v[i], 0));
function inverse(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  return [[A, c * h - b * i, b * f - c * e], [B, a * i - c * g, c * d - a * f], [C, b * g - a * h, a * e - b * d]].map((r) => r.map((v) => v / det));
}

/** The colour (CIE XYZ, Y = 1) of light of this temperature: a black body's, moved a little towards green by `tint`. */
export function whitePoint(kelvin, tint = 10) {
  const g = (x, m, a, b) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2);
  const uv = (t) => {
    let X = 0, Y = 0, Z = 0;
    for (let n = 380; n <= 780; n += 5) {
      const p = 1 / ((n / 560) ** 5 * (Math.exp(1.4388e7 / (n * t)) - 1));
      X += p * (1.056 * g(n, 599.8, 0.0264, 0.0323) + 0.362 * g(n, 442, 0.0624, 0.0374) - 0.065 * g(n, 501.1, 0.049, 0.0382));
      Y += p * (0.821 * g(n, 568.8, 0.0213, 0.0247) + 0.286 * g(n, 530.9, 0.0613, 0.0322)); Z += p * (1.217 * g(n, 437, 0.0845, 0.0278) + 0.681 * g(n, 459, 0.0385, 0.0725));
    }
    const s = X + 15 * Y + 3 * Z; return [(4 * X) / s, (6 * Y) / s];
  };
  const a = uv(kelvin), b = uv(kelvin * 1.001), c = uv(kelvin * 0.999), d = [b[0] - c[0], b[1] - c[1]], n = Math.hypot(...d);
  let nx = d[1] / n, ny = -d[0] / n; if (ny < 0) { nx = -nx; ny = -ny; }
  const u = a[0] + (nx * tint) / 3000, v = a[1] + (ny * tint) / 3000, k = 2 * u - 8 * v + 4, x = (3 * u) / k, y = (2 * v) / k;
  return [x / y, 1, (1 - x - y) / y];
}

/** The matrix (rows, linear sRGB) under which light of this temperature reads as white. */
export function whiteBalance(kelvin, tint = 10) {
  const w = apply(BRADFORD, whitePoint(kelvin, tint)), d = apply(BRADFORD, [0.95047, 1, 1.08883]);
  const scale = [[d[0] / w[0], 0, 0], [0, d[1] / w[1], 0], [0, 0, d[2] / w[2]]];
  return mul(inverse(M), mul(inverse(BRADFORD), mul(scale, mul(BRADFORD, M))));
}

/** The graphics chip gets one number for the whole development: whole 64s are 10 K steps, the rest is stops + 32. */
export const packTone = (stops, kelvin) => Math.round(Math.min(12000, Math.max(2000, kelvin)) / 10) * 64 + Math.min(63.9, Math.max(0.1, stops + 32));
