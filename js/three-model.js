/* 3D drawings built from the same schematic plans (content/plans-*.json → KHOONEH.plans) and level data.
   Modular: KHOONEH.render3D(host, spec) where spec = { plans: [plan ids bottom→top], elev: {id: m}, clear: {id: m}, mode?: 'floor'|'exploded', layout?: 'plan'|'volume', gap?: 0..1, idea?: bool }.
   mode 'floor' → one floor as a roofless "dollhouse": walls from the union of room edges, floor plates by kind, stairs/lift/etc.
   mode 'exploded' → the stacked massing with a floor-spacing slider; stairs, lift, columns and risers drawn as connectors that stretch with the gaps.
                     Two layouts: 'plan' (default) draws every floor as its slab with the room plan flat on it (fills, low ink walls, flat labels);
                     'volume' keeps the translucent room boxes. A top view looks at the stack from the south so the layouts stagger.
   otherwise  → the whole building as stacked massing with an explode toggle (the same spread machinery, a fixed 3.2 m per gap).
   Plan units are metres, north up: plan x → x, plan y → z, up = +y.
   Three.js is loaded as an ES module via the import map in the page head (needs http(s); on file:// the host shows a short note). */
const K = window.KHOONEH;
const fa = (document.documentElement.lang || 'en').startsWith('fa');
const KIND = { living: 0xCFE0D8, kitchen: 0xF0DDB4, dining: 0xF0DDB4, bedroom: 0xD9D4EA, bath: 0xC5E1EC, study: 0xE6DEC4, storage: 0xDADAD3, service: 0xD3CCC3,
  circulation: 0xE9E9E5, outdoor: 0xD6E4C9, void: 0xBFE3E0, parking: 0xE0E1DC, water: 0x2FA39C, green: 0x9FC58F, caretaker: 0xE6D3BC, hall: 0xEFEFEA };
const OPEN_KINDS = new Set(['outdoor', 'green', 'parking', 'water']);   // rooms that stand open: a plate, no walls
// the plan layout uses the same fills as the SVG plans (FILL in js/plan.js)
const PLAN_FILL = { living: 0xE6EFEB, kitchen: 0xF5E6C6, dining: 0xF2E3C4, bedroom: 0xE8E5F2, bath: 0xD8EDF4, study: 0xEFE9D7, storage: 0xE9E9E4, service: 0xE2DDD6,
  circulation: 0xF4F4F1, outdoor: 0xE5EEDD, void: 0xDDEFED, parking: 0xEBECE8, water: 0xBFE0DE, green: 0xCFE3C6, caretaker: 0xF0E3D2, hall: 0xF6F6F3 };
const PLAN_WALL_H = 0.35, PLAN_LABEL = 0.7, INK = 0x2b3230;
const WALL_T = 0.15, WALL_H = 2.6, SLAB = 0.3, DOOR_H = 2.1, SILL = 0.9;

let THREE, OrbitControls, mergeGeometries, RoundedBoxGeometry;
async function lib() {
  if (THREE) return;
  THREE = await import('three');                                       // resolved by the import map in base.html
  ({ OrbitControls } = await import('three/addons/controls/OrbitControls.js'));
  ({ mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js'));
  ({ RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js'));
}

// ---------- small geometry helpers (plan x,z → world x,z; shapes are built in the XZ plane, normal up) ----------
const rectPts = m => [[m[0], m[1]], [m[2], m[1]], [m[2], m[3]], [m[0], m[3]]];
const shapeOf = pts => new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
const flatGeom = (pts, holes = []) => { const s = shapeOf(pts); holes.forEach(h => s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))))); return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); };
const slabGeom = (pts, holes, depth) => { const s = shapeOf(pts); holes.forEach(h => s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))))); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -depth, 0); };
const boxAt = (x0, y0, z0, x1, y1, z1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const lineSegs = (segs, color, opacity = 1) => { // segs: flat array of [x,y,z, x,y,z, ...]
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
};
const ringSegs = (pts, y) => { const out = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; out.push(a[0], y, a[1], b[0], y, b[1]); } return out; };
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...extra });
const mesh = (geom, mat, cast = true, receive = true) => { const m = new THREE.Mesh(geom, mat); m.castShadow = cast; m.receiveShadow = receive; return m; };
const rectIntersect = (a, b) => { const r = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]; return r[2] - r[0] > 0.05 && r[3] - r[1] > 0.05 ? r : null; };
const pointInPoly = (pts, x, z) => { let inside = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside; } return inside; };
const pointInRoom = (r, x, z) => Array.isArray(r.poly) && r.poly.length >= 3 ? pointInPoly(r.poly, x, z) : (Array.isArray(r.m) && x >= r.m[0] && x <= r.m[2] && z >= r.m[1] && z <= r.m[3]);
const rectInside = (inner, outer, tol) => inner[0] >= outer[0] - tol && inner[1] >= outer[1] - tol && inner[2] <= outer[2] + tol && inner[3] <= outer[3] + tol;

// interval union along one line; joins gaps ≤ gap. ivs: [[a0,a1],...] → sorted, merged
function unionIntervals(ivs, gap = 0.12) {
  const s = ivs.map(i => i[0] <= i[1] ? [i[0], i[1]] : [i[1], i[0]]).sort((a, b) => a[0] - b[0]); const out = [];
  for (const iv of s) { const last = out[out.length - 1]; if (last && iv[0] <= last[1] + gap) last[1] = Math.max(last[1], iv[1]); else out.push([iv[0], iv[1]]); }
  return out;
}
const subtractInterval = (ivs, cut) => { const out = []; for (const [a, b] of ivs) { if (cut[1] <= a || cut[0] >= b) { out.push([a, b]); continue; } if (cut[0] > a) out.push([a, cut[0]]); if (cut[1] < b) out.push([cut[1], b]); } return out; };
// snap near-coincident coordinates (room edges 0.1 m apart are the same wall): value → cluster centre
function snapper(values, tol = 0.22, spread = 0.3) {
  const v = [...new Set(values.map(x => +x.toFixed(3)))].sort((a, b) => a - b); const map = new Map(); let group = [];
  const flush = () => { if (!group.length) return; const c = group.reduce((s, x) => s + x, 0) / group.length; group.forEach(x => map.set(x, +c.toFixed(3))); group = []; };
  for (const x of v) { if (group.length && (x - group[group.length - 1] > tol || x - group[0] > spread)) flush(); group.push(x); }
  flush(); return x => map.get(+x.toFixed(3)) ?? x;
}

// ---------- walls ----------
// A wall run: { axis:'h'|'v', c (line coordinate), ht (half thickness), A0, A1 (extent along the line), f0, f1 (free ends → cross line on top),
//   notch: {neg:[], pos:[]} (where a crossing wall joins, the side line of the top outline is interrupted), pieces:[{a0,a1,y0,y1,glass}] }
// Explicit `walls` (centreline segments with thickness; they already leave gaps at doors and windows) are used when the plan has them;
// otherwise the union of the interior room edges gives one wall per shared edge.
const wallRec = (axis, c, ht, A0, A1) => ({ axis, c: +c.toFixed(3), ht, A0, A1, f0: true, f1: true, notch: { neg: [], pos: [] }, pieces: null });
function collectWalls(plan, wallH) {
  const hs = [], vs = [], diag = [], explicit = (plan.walls || []).filter(w => Array.isArray(w) && w.length >= 4 && [w[0], w[1], w[2], w[3]].every(Number.isFinite));
  const groups = new Map();
  const add = (axis, c, ht, a0, a1) => { const k = axis + ':' + c.toFixed(2) + ':' + ht.toFixed(3); if (!groups.has(k)) groups.set(k, { axis, c, ht, ivs: [] }); groups.get(k).ivs.push([a0, a1]); };
  let joinGap = 0.12;
  if (explicit.length) {
    joinGap = 0.01;
    explicit.forEach(([x1, z1, x2, z2, t]) => {
      const ht = Math.min(0.2, Math.max(0.025, (Number.isFinite(t) ? t : WALL_T) / 2));
      if (Math.abs(z1 - z2) < 0.01) add('h', (z1 + z2) / 2, ht, x1, x2); else if (Math.abs(x1 - x2) < 0.01) add('v', (x1 + x2) / 2, ht, z1, z2); else diag.push([x1, z1, x2, z2, ht * 2]);
    });
  } else {
    const snapX = snapper((plan.rooms || []).flatMap(r => r.poly ? r.poly.map(q => q[0]) : [r.m[0], r.m[2]]));
    const snapZ = snapper((plan.rooms || []).flatMap(r => r.poly ? r.poly.map(q => q[1]) : [r.m[1], r.m[3]]));
    (plan.rooms || []).forEach(r => {
      if (r.kind === 'void' || OPEN_KINDS.has(r.kind)) return;
      const pts = (r.poly || rectPts(r.m)).map(([x, z]) => [snapX(x), snapZ(z)]);
      for (let i = 0; i < pts.length; i++) {
        const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
        if (Math.abs(z1 - z2) < 1e-6) add('h', z1, WALL_T / 2, x1, x2); else if (Math.abs(x1 - x2) < 1e-6) add('v', x1, WALL_T / 2, z1, z2); else diag.push([x1, z1, x2, z2, WALL_T]);
      }
    });
  }
  const ext = explicit.length ? 0 : WALL_T / 2; // room-edge walls: stretch the horizontal runs so corners are filled
  for (const { axis, c, ht, ivs } of groups.values()) unionIntervals(ivs, joinGap).forEach(([a0, a1]) => {
    if (a1 - a0 < 0.04) return;
    const w = wallRec(axis, c, ht, axis === 'h' ? a0 - ext : a0, axis === 'h' ? a1 + ext : a1);
    w.pieces = [{ a0: w.A0, a1: w.A1, y0: 0, y1: wallH }]; (axis === 'h' ? hs : vs).push(w);
  });
  return { hs, vs, diag, explicit: explicit.length > 0 };
}

// openings. doors:[[x,y,width,swing]] (hinge point at the end of a wall, leaf width, swing n|s|e|w), windows:[[x1,y1,x2,y2]], elements {type:'door'}.
// The opening span is bridged into the wall run as pieces (lintel over doors, sill + glass + lintel for windows) so the top outline stays continuous.
function applyOpenings(hs, vs, plan, wallH) {
  const doors = [], DIR = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
  const along = (w, x, z) => w.axis === 'h' ? x : z, across = (w, x, z) => w.axis === 'h' ? z : x;
  const onLine = (list, c, tol) => list.filter(w => Math.abs(w.c - c) <= tol);
  const bridge = (list, axis, c, ht, o0, o1, mk) => { // merge the opening span into the run(s) of this line touching it, or make a new run
    const on = list.filter(w => Math.abs(w.c - c) <= 0.01);
    const L = on.find(w => Math.abs(w.A1 - o0) <= 0.12 && w.A0 < o0), R = on.find(w => w !== L && Math.abs(w.A0 - o1) <= 0.12 && w.A1 > o1);
    const inside = on.find(w => w.A0 < o0 + 0.02 && w.A1 > o1 - 0.02);
    if (inside) { // a door or window cut into a continuous run
      const out = []; inside.pieces.forEach(p => { if (o1 <= p.a0 || o0 >= p.a1 || p.y1 - p.y0 < wallH - 1e-3) { out.push(p); return; } if (o0 > p.a0) out.push({ ...p, a1: o0 }); out.push(...mk(o0, o1)); if (o1 < p.a1) out.push({ ...p, a0: o1 }); }); inside.pieces = out; return inside;
    }
    let w;
    if (L) { w = L; w.pieces.push(...mk(L.A1, o1)); w.A1 = o1; }
    else if (R) { w = R; w.pieces.unshift(...mk(o0, R.A0)); w.A0 = o0; }
    else { w = wallRec(axis, c, ht, o0, o1); w.pieces = mk(o0, o1); list.push(w); return w; }
    if (L && R) { w.pieces.push(...R.pieces); w.A1 = R.A1; w.f1 = R.f1; list.splice(list.indexOf(R), 1); }
    return w;
  };
  const doorPieces = (a0, a1) => a1 - a0 < 0.05 ? [] : [{ a0, a1, y0: DOOR_H, y1: wallH }];
  const winPieces = (a0, a1) => { const top = Math.min(DOOR_H, wallH - 0.2); return a1 - a0 < 0.05 ? [] : [{ a0, a1, y0: 0, y1: SILL }, { a0, a1, y0: SILL, y1: top, glass: true }, { a0, a1, y0: top, y1: wallH }]; };
  // doors
  const ops = (plan.doors || []).map(([x, z, w, sw]) => ({ x, z, w: w || 0.9, sw: DIR[sw] || null }));
  (plan.elements || []).forEach(el => { if (el.type === 'door' && el.m) { const m = el.m; ops.push({ x: m[2] - m[0] >= m[3] - m[1] ? m[0] : (m[0] + m[2]) / 2, z: m[2] - m[0] >= m[3] - m[1] ? (m[1] + m[3]) / 2 : m[1], w: Math.max(m[2] - m[0], m[3] - m[1]), sw: null, s: 1 }); } });
  ops.forEach(op => {
    // candidate walls: the hinge sits on the wall line, at (or near) one end of a run — the leaf fills the gap beyond that end
    const cands = [];
    [...hs, ...vs].forEach(w => {
      const d = Math.abs(across(w, op.x, op.z) - w.c), a = along(w, op.x, op.z); if (d > Math.max(0.2, w.ht + 0.05)) return;
      if (Math.abs(w.A1 - a) <= 0.15) cands.push({ w, s: 1, score: 3 - d });
      if (Math.abs(w.A0 - a) <= 0.15) cands.push({ w, s: -1, score: 3 - d });
      if (a > w.A0 + 0.15 && a < w.A1 - 0.15) cands.push({ w, s: 0, score: 1 - d });
    });
    if (!cands.length) [...hs, ...vs].forEach(w => {   // no wall at the hinge: the wall may meet the leaf's closing edge instead
      const d = Math.abs(across(w, op.x, op.z) - w.c), a = along(w, op.x, op.z); if (d > Math.max(0.2, w.ht + 0.05)) return;
      if (Math.abs(w.A1 - (a - op.w)) <= 0.15 || Math.abs(w.A0 - a) <= 0.2) cands.push({ w, s: -1, score: 2 - d });
      if (Math.abs(w.A0 - (a + op.w)) <= 0.15 || Math.abs(w.A1 - a) <= 0.2) cands.push({ w, s: 1, score: 2 - d });
    });
    if (!cands.length) return;
    cands.forEach(cd => { const par = op.sw && (cd.w.axis === 'h' ? op.sw[0] : op.sw[1]); if (par && cd.s === par) cd.score += 0.5; const list = cd.w.axis === 'h' ? hs : vs; const a = along(cd.w, op.x, op.z), sp = cd.s >= 0 ? [a, a + op.w] : [a - op.w, a]; if (cd.s !== 0 && list.some(o => o !== cd.w && o.A0 < sp[1] - 0.05 && o.A1 > sp[0] + 0.05)) cd.score -= 2; });
    cands.sort((a, b) => b.score - a.score);
    const { w, s } = cands[0], list = w.axis === 'h' ? hs : vs, a = along(w, op.x, op.z);
    let sgn = s || op.s || (op.sw ? (w.axis === 'h' ? op.sw[0] : op.sw[1]) : 0) || 1;
    let o0 = sgn > 0 ? a : a - op.w, o1 = sgn > 0 ? a + op.w : a; if (s === 0) { o0 = Math.max(w.A0 + 0.05, sgn > 0 ? a : a - op.w); o1 = Math.min(w.A1 - 0.05, o0 + op.w); }
    if (o1 - o0 < 0.3) return;
    bridge(list, w.axis, w.c, w.ht, o0, o1, doorPieces);
    // which way the leaf opens: the swing letter when it is across the wall; otherwise away from a hall / stair
    let side = op.sw && ((w.axis === 'h' && op.sw[1]) || (w.axis === 'v' && op.sw[0])) || 0;
    if (!side) { const px = w.axis === 'h' ? (o0 + o1) / 2 : w.c + 0.3, pz = w.axis === 'h' ? w.c + 0.3 : (o0 + o1) / 2; side = (plan.rooms || []).some(r => (r.kind === 'hall' || r.kind === 'circulation') && pointInRoom(r, px, pz)) ? -1 : 1; }
    doors.push({ axis: w.axis, c: w.c, hinge: sgn > 0 ? o0 : o1, sgn, side, w: o1 - o0 });
  });
  // windows
  (plan.windows || []).forEach(([x1, z1, x2, z2]) => {
    if (![x1, z1, x2, z2].every(Number.isFinite)) return;
    const horizontal = Math.abs(z1 - z2) <= Math.abs(x1 - x2), list = horizontal ? hs : vs, c = horizontal ? (z1 + z2) / 2 : (x1 + x2) / 2;
    const o0 = horizontal ? Math.min(x1, x2) : Math.min(z1, z2), o1 = horizontal ? Math.max(x1, x2) : Math.max(z1, z2); if (o1 - o0 < 0.2) return;
    const near = onLine(list, c, 0.2).sort((p, q) => Math.abs(p.c - c) - Math.abs(q.c - c)), ref = near.find(w => Math.abs(w.A1 - o0) <= 0.12 || Math.abs(w.A0 - o1) <= 0.12 || (w.A0 < o0 + 0.02 && w.A1 > o1 - 0.02)) || near[0];
    bridge(list, horizontal ? 'h' : 'v', ref ? ref.c : c, ref ? ref.ht : WALL_T / 2, o0, o1, winPieces);
  });
  return doors;
}

// crossings: the horizontal runs keep their length; vertical runs lose the thickness of every horizontal run they meet (no doubled slabs,
// no z-fighting), and each junction interrupts the horizontal run's side line so the top outline is the outline of the union
function trimWalls(hs, vs, snapTol) {
  const out = [...hs];
  vs.forEach(v => {
    const x = v.c, cross = hs.filter(h => h.A0 - 1e-3 <= x && x <= h.A1 + 1e-3);
    let z0 = v.A0, z1 = v.A1;
    // ends that sit on a horizontal run's centreline (or abut its face) are junctions: pull them onto the centreline so the trim takes over
    cross.forEach(h => { if (Math.abs(z0 - h.c) <= snapTol || Math.abs(z0 - (h.c + h.ht)) <= 0.02) z0 = h.c; if (Math.abs(z1 - h.c) <= snapTol || Math.abs(z1 - (h.c - h.ht)) <= 0.02) z1 = h.c; });
    let runs = [{ A0: z0, A1: z1, f0: v.f0, f1: v.f1 }];
    cross.filter(h => h.c + h.ht > z0 + 1e-6 && h.c - h.ht < z1 - 1e-6).sort((a, b) => a.c - b.c).forEach(h => {
      const next = [];
      runs.forEach(r => {
        if (h.c + h.ht <= r.A0 + 1e-6 || h.c - h.ht >= r.A1 - 1e-6) { next.push(r); return; }
        if (h.c - h.ht > r.A0 + 0.01) { next.push({ A0: r.A0, A1: h.c - h.ht, f0: r.f0, f1: false }); h.notch.neg.push([x - v.ht, x + v.ht]); }
        if (h.c + h.ht < r.A1 - 0.01) { next.push({ A0: h.c + h.ht, A1: r.A1, f0: false, f1: r.f1 }); h.notch.pos.push([x - v.ht, x + v.ht]); }
      });
      runs = next;
    });
    runs.forEach(r => {
      const w = wallRec('v', x, v.ht, r.A0, r.A1); w.f0 = r.f0; w.f1 = r.f1;
      w.pieces = v.pieces.map(p => ({ ...p, a0: Math.max(p.a0, r.A0), a1: Math.min(p.a1, r.A1) })).filter(p => p.a1 - p.a0 > 0.01);
      if (!w.pieces.length) return;
      // horizontal runs that end against this run's face (T-junction): no cross line there, and the face line is interrupted
      hs.forEach(h => {
        if (h.c < r.A0 - 1e-3 || h.c > r.A1 + 1e-3) return;
        if (Math.abs(h.A1 - (x - v.ht)) <= 0.02) { h.f1 = false; w.notch.neg.push([h.c - h.ht, h.c + h.ht]); }
        if (Math.abs(h.A0 - (x + v.ht)) <= 0.02) { h.f0 = false; w.notch.pos.push([h.c - h.ht, h.c + h.ht]); }
      });
      out.push(w);
    });
  });
  return out;
}

// wall meshes + the top outline (side lines minus junction notches, cross lines at free ends)
function wallGroup(walls, diag, wallH, y, mats) {
  const g = new THREE.Group(), solid = [], glass = [], lines = [];
  walls.forEach(w => {
    const ht = w.ht;
    w.pieces.forEach(p => {
      if (p.a1 - p.a0 < 0.01 || p.y1 - p.y0 < 0.01) return;
      const gt = p.glass ? Math.min(0.02, ht) : ht;
      const geo = w.axis === 'h' ? boxAt(p.a0, y + p.y0, w.c - gt, p.a1, y + p.y1, w.c + gt) : boxAt(w.c - gt, y + p.y0, p.a0, w.c + gt, y + p.y1, p.a1);
      (p.glass ? glass : solid).push(geo);
    });
    const yl = y + wallH + 0.004, side = (off, notches) => unionIntervals(notches, 0).reduce((ivs, n) => subtractInterval(ivs, n), [[w.A0, w.A1]]).forEach(([a0, a1]) => {
      if (a1 - a0 < 0.01) return; if (w.axis === 'h') lines.push(a0, yl, w.c + off, a1, yl, w.c + off); else lines.push(w.c + off, yl, a0, w.c + off, yl, a1);
    });
    side(-ht, w.notch.neg); side(ht, w.notch.pos);
    [[w.f0, w.A0], [w.f1, w.A1]].forEach(([free, a]) => { if (!free) return; if (w.axis === 'h') lines.push(a, yl, w.c - ht, a, yl, w.c + ht); else lines.push(w.c - ht, yl, a, w.c + ht, yl, a); });
  });
  diag.forEach(([x1, z1, x2, z2, t]) => { // non-axis walls: a plain slab each
    const len = Math.hypot(x2 - x1, z2 - z1); if (len < 0.05) return;
    const geo = new THREE.BoxGeometry(len, wallH, t || WALL_T); geo.rotateY(-Math.atan2(z2 - z1, x2 - x1)); geo.translate((x1 + x2) / 2, y + wallH / 2, (z1 + z2) / 2); solid.push(geo);
  });
  if (solid.length) g.add(mesh(mergeGeometries(solid, false), mats.wall));
  if (glass.length) g.add(mesh(mergeGeometries(glass, false), mats.glass, false, false));
  if (lines.length) g.add(lineSegs(lines, 0x3f4745, 0.55));
  return g;
}

// door leaves standing open (with the swing arc on the floor, as in the plan) so the openings read as doors from above
function doorGroup(doors, y, mats) {
  const g = new THREE.Group(), leaves = [], arcs = [], open = THREE.MathUtils.degToRad(78);
  doors.forEach(d => {
    const hx = d.axis === 'h' ? d.hinge : d.c, hz = d.axis === 'h' ? d.c : d.hinge;
    const cl = d.axis === 'h' ? [d.sgn, 0] : [0, d.sgn], pp = d.axis === 'h' ? [0, d.side] : [d.side, 0];
    const dir = [cl[0] * Math.cos(open) + pp[0] * Math.sin(open), cl[1] * Math.cos(open) + pp[1] * Math.sin(open)];
    const leaf = new THREE.BoxGeometry(d.w - 0.04, DOOR_H - 0.05, 0.04).translate((d.w - 0.04) / 2 + 0.02, (DOOR_H - 0.05) / 2, 0).rotateY(Math.atan2(-dir[1], dir[0])).translate(hx, y + 0.02, hz);
    leaves.push(leaf);
    const n = 10; for (let i = 0; i < n; i++) { const t0 = open * i / n, t1 = open * (i + 1) / n; const P = t => [hx + d.w * (cl[0] * Math.cos(t) + pp[0] * Math.sin(t)), hz + d.w * (cl[1] * Math.cos(t) + pp[1] * Math.sin(t))]; const p0 = P(t0), p1 = P(t1); arcs.push(p0[0], y + 0.03, p0[1], p1[0], y + 0.03, p1[1]); }
  });
  if (leaves.length) g.add(mesh(mergeGeometries(leaves, false), mats.door));
  if (arcs.length) g.add(lineSegs(arcs, 0x3f4745, 0.5));
  return g;
}

// ---------- elements ----------
function stairGroup(m, h, mats) {
  const g = new THREE.Group(), w = m[2] - m[0], d = m[3] - m[1], along = d >= w ? 'z' : 'x', len = Math.max(w, d), wid = Math.min(w, d), treads = [], nos = [];
  // a tread block from a (start along the run) to b, across [c0,c1], top at ytop (solid from the floor: a sawtooth mass reads as a stair)
  const block = (a, b, c0, c1, ytop) => { if (ytop <= 0.01) return; treads.push(along === 'z' ? boxAt(m[0] + c0, 0, m[1] + a, m[0] + c1, ytop, m[1] + b) : boxAt(m[0] + a, 0, m[1] + c0, m[0] + b, ytop, m[1] + c1)); nos.push(along === 'z' ? [m[0] + c0, ytop + 0.003, m[1] + b, m[0] + c1, ytop + 0.003, m[1] + b] : [m[0] + b, ytop + 0.003, m[1] + c0, m[0] + b, ytop + 0.003, m[1] + c1]); };
  if (Math.abs(w - d) < 0.35 && len < 2.6) {                                         // spiral: wedges around a pole
    const n = 12, r = len / 2 - 0.02, cx = (m[0] + m[2]) / 2, cz = (m[1] + m[3]) / 2, rise = Math.min(0.2, h / n);
    for (let i = 0; i < n; i++) { const geo = new THREE.CylinderGeometry(r, r, 0.05, 6, 1, false, i * Math.PI * 2 / n, Math.PI * 2 / n); geo.translate(cx, (i + 1) * rise, cz); treads.push(geo); }
    treads.push(new THREE.CylinderGeometry(0.06, 0.06, h, 10).translate(cx, h / 2, cz));
  } else if (wid >= 2.0 && len >= 2.0) {                                                // dog-leg: two flights and a landing at the far end
    const landing = Math.min(1.3, wid / 2), run = len - landing, n = Math.max(3, Math.round(run / 0.28)), td = run / n, rise = Math.min(0.19, h / (2 * n + 1)), half = wid / 2 - 0.05;
    for (let i = 0; i < n; i++) block(i * td, (i + 1) * td, 0, half, (i + 1) * rise);
    block(run, len, 0, wid, (n + 1) * rise);
    for (let i = 0; i < n; i++) block(run - (i + 1) * td, run - i * td, wid - half, wid, (n + 2 + i) * rise);
  } else {                                                                              // straight run, rising away from the start
    const n = Math.max(3, Math.round(len / 0.27)), td = len / n, rise = Math.min(0.19, h / n);
    for (let i = 0; i < n; i++) block(i * td, (i + 1) * td, 0, wid, (i + 1) * rise);
  }
  g.add(mesh(mergeGeometries(treads, false), mats.stair));
  if (nos.length) g.add(lineSegs(nos.flat(), 0x3f4745, 0.35));
  return g;
}
function liftGroup(m, h, enclosed, mats) {
  const g = new THREE.Group(), x0 = m[0], z0 = m[1], x1 = m[2], z1 = m[3];
  g.add(lineSegs([x0 + 0.05, 0.03, z0 + 0.05, x1 - 0.05, 0.03, z1 - 0.05, x1 - 0.05, 0.03, z0 + 0.05, x0 + 0.05, 0.03, z1 - 0.05], 0x3f4745, 0.7));
  if (!enclosed) { const s = 0.08, geos = [boxAt(x0, 0, z0, x1, h, z0 + s), boxAt(x0, 0, z1 - s, x1, h, z1), boxAt(x0, 0, z0, x0 + s, h, z1), boxAt(x1 - s, 0, z0, x1, h, z1)]; g.add(mesh(mergeGeometries(geos, false), mats.shaft)); }
  return g;
}
function carGroup(m, y) {
  const g = new THREE.Group(), w = m[2] - m[0], d = m[3] - m[1], along = d >= w ? 'z' : 'x', L = Math.min(4.3, Math.max(w, d) - 0.3), W = Math.min(1.75, Math.min(w, d) - 0.25), cx = (m[0] + m[2]) / 2, cz = (m[1] + m[3]) / 2;
  const body = mesh(new RoundedBoxGeometry(along === 'z' ? W : L, 0.55, along === 'z' ? L : W, 3, 0.12), std(0xEDECE8, { roughness: 0.6 })); body.position.set(cx, y + 0.3, cz); g.add(body);
  const cabL = L * 0.52, cab = mesh(new RoundedBoxGeometry(along === 'z' ? W * 0.86 : cabL, 0.5, along === 'z' ? cabL : W * 0.86, 3, 0.18), std(0xC9D3D2, { roughness: 0.4 }));
  cab.position.set(along === 'z' ? cx : cx - L * 0.04, y + 0.8, along === 'z' ? cz - L * 0.04 : cz); g.add(cab);
  return g;
}
function treeGroup(m, y) {
  const g = new THREE.Group(), r = Math.max(0.8, Math.min(m[2] - m[0], m[3] - m[1]) / 2), cx = (m[0] + m[2]) / 2, cz = (m[1] + m[3]) / 2;
  const trunk = mesh(new THREE.CylinderGeometry(0.11, 0.17, 3.2, 8), std(0x9C6B3C)); trunk.position.set(cx, y + 1.6, cz); g.add(trunk);
  const leaf = std(0x6A9A5E, { roughness: 1 });
  const c1 = mesh(new THREE.SphereGeometry(r * 0.95, 18, 14), leaf); c1.position.set(cx, y + 3.2 + r * 0.7, cz); g.add(c1);
  const c2 = mesh(new THREE.SphereGeometry(r * 0.6, 14, 10), leaf); c2.position.set(cx + r * 0.45, y + 3.2 + r * 1.2, cz - r * 0.3); g.add(c2);
  return g;
}

// ---------- labels: a canvas with the text in a light pill; as a sprite (always faces the camera) or as a plane lying on a slab ----------
let labelFont;
function labelCanvas(text, ink = '#2b3230', pill = 0.82, px = 44, pad = 26, weight = 500) {
  if (!labelFont) { const cs = getComputedStyle(document.documentElement); labelFont = ((fa ? cs.getPropertyValue('--fa') : cs.getPropertyValue('--en')) || 'sans-serif').trim(); }
  const c = document.createElement('canvas'), ctx = c.getContext('2d'), font = `${weight} ${px}px ${labelFont}`;
  ctx.font = font; const tw = Math.ceil(ctx.measureText(text).width);
  c.width = tw + Math.round(pad * 1.2); c.height = px + pad;
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = `rgba(255,255,255,${pill})`; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(1, 1, c.width - 2, c.height - 2, c.height / 2); else ctx.rect(1, 1, c.width - 2, c.height - 2); ctx.fill();
  ctx.fillStyle = ink; ctx.fillText(text, c.width / 2, c.height / 2 + 2);
  return c;
}
function labelSprite(text, size = 0.62, ink = '#2b3230') {
  const c = labelCanvas(text, ink);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  s.renderOrder = 20; const hh = size; s.scale.set(hh * c.width / c.height, hh, 1); return s;
}
// a label lying flat (normal up, readable from the south); vertical = turned along z for narrow rooms. Depth-tested, so a floor above hides it.
const flatCanvas = (text, ink) => labelCanvas(text, ink, 0.74, 52, 14, 600);   // tighter pill, heavier face: the glyphs are most of the plane's height
function flatLabel(text, size, vertical, aniso, ink = '#2b3230') {
  const c = flatCanvas(text, ink);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso || 1;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size * c.width / c.height, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.set(-Math.PI / 2, 0, vertical ? Math.PI / 2 : 0); m.renderOrder = 6;
  return m;
}
// where a label sits in a room and how much room it has: a rectangle → its centre and sides; a polygon → the grid point with the widest free
// spans along x and z (an L-shaped hall gets its label in the wider arm, not at a centroid outside the room)
function labelSpot(pts, m, isPoly) {
  if (!isPoly) return { x: (m[0] + m[2]) / 2, z: (m[1] + m[3]) / 2, sx: m[2] - m[0], sz: m[3] - m[1] };
  const span = (x, z, dx, dz) => { let a = 0, b = 0; while (a < 40 && pointInPoly(pts, x - (a + 0.1) * dx, z - (a + 0.1) * dz)) a += 0.1; while (b < 40 && pointInPoly(pts, x + (b + 0.1) * dx, z + (b + 0.1) * dz)) b += 0.1; return [a + b, (b - a) / 2]; };
  let best = null; const step = Math.max(0.25, Math.min(m[2] - m[0], m[3] - m[1]) / 12);
  for (let x = m[0] + step / 2; x < m[2]; x += step) for (let z = m[1] + step / 2; z < m[3]; z += step) {
    if (!pointInPoly(pts, x, z)) continue;
    const [sx, ox] = span(x, z, 1, 0), [sz, oz] = span(x, z, 0, 1), score = Math.min(sx, sz) + 0.15 * Math.max(sx, sz);
    if (!best || score > best.score) best = { score, x: x + ox, z: z + oz, sx, sz };
  }
  return best;
}

// ---------- one roofless floor (dollhouse) ----------
const polyArea = pts => Math.abs(pts.reduce((a, [x, z], i) => { const [x2, z2] = pts[(i + 1) % pts.length]; return a + x * z2 - x2 * z; }, 0)) / 2;
const polyCentroid = pts => { let a = 0, cx = 0, cz = 0; for (let i = 0; i < pts.length; i++) { const [x, z] = pts[i], [x2, z2] = pts[(i + 1) % pts.length], f = x * z2 - x2 * z; a += f; cx += (x + x2) * f; cz += (z + z2) * f; } return Math.abs(a) < 1e-9 ? [pts[0][0], pts[0][1]] : [cx / (3 * a), cz / (3 * a)]; };
function dollhouseFloor(p, y, clear, mats, withLabels) {
  const g = new THREE.Group(), wallH = Math.min(WALL_H, clear || WALL_H);
  const rooms = (p.rooms || []).filter(r => Array.isArray(r.m) && r.m.length === 4 && r.m.every(Number.isFinite)), els = p.elements || [], fps = (p.footprint || []).filter(f => Array.isArray(f) && f.length === 4 && f.every(Number.isFinite));
  const { hs, vs, diag, explicit } = collectWalls(p, wallH);
  // with explicit walls the rooms are exact; without, snap the room edges onto the wall lines so plates meet the walls
  const snapX = explicit ? x => x : snapper(rooms.flatMap(r => r.poly ? r.poly.map(q => q[0]) : [r.m[0], r.m[2]]));
  const snapZ = explicit ? z => z : snapper(rooms.flatMap(r => r.poly ? r.poly.map(q => q[1]) : [r.m[1], r.m[3]]));
  const ptsOf = r => (Array.isArray(r.poly) && r.poly.length >= 3 ? r.poly : rectPts(r.m)).map(([x, z]) => [snapX(x), snapZ(z)]);
  const voids = rooms.filter(r => r.kind === 'void');
  // slab under the footprint, with the voids cut out
  fps.forEach(fp => {
    const inner = [fp[0] + 0.02, fp[1] + 0.02, fp[2] - 0.02, fp[3] - 0.02]; // holes must stay clear of the outer contour
    const holes = voids.map(v => v.poly ? (rectInside(v.m, inner, 0) ? v.poly : null) : (rectIntersect(v.m, inner) && rectPts(rectIntersect(v.m, inner)))).filter(Boolean);
    g.add(mesh(slabGeom(rectPts(fp), holes, SLAB), mats.slab).translateY(y));
    g.add(lineSegs(ringSegs(rectPts(fp), y + 0.002), 0x5a6664, 0.5));
    g.add(lineSegs(ringSegs(rectPts(fp), y - SLAB), 0x5a6664, 0.35));
  });
  // floor plates by kind: larger rooms lower, so overlapping strips (a console over a room) never fight
  const byArea = rooms.filter(r => r.kind !== 'void').map(r => ({ r, pts: ptsOf(r) })).map(o => ({ ...o, a: polyArea(o.pts) })).sort((a, b) => b.a - a.a);
  byArea.forEach(({ r, pts }, i) => {
    const py = y + 0.012 + i * 0.0015;
    g.add(mesh(flatGeom(pts), std(KIND[r.kind] ?? 0xEDEDE8, { roughness: 1 }), false, true).translateY(py));
    g.add(lineSegs(ringSegs(pts, py + 0.002), 0x5a6664, 0.28));
  });
  voids.forEach(v => g.add(lineSegs(ringSegs(ptsOf(v), y + 0.004), 0x1D8F8A, 0.8)));
  // walls (explicit or from room edges), openings, door leaves
  const doors = applyOpenings(hs, vs, p, wallH);
  const walls = trimWalls(hs, vs, explicit ? 0.03 : 0.2);
  g.add(wallGroup(walls, diag, wallH, y, mats));
  if (doors.length) g.add(doorGroup(doors, y, mats));
  // elements
  const outsideFootprint = (x, z) => !fps.some(f => x >= f[0] && x <= f[2] && z >= f[1] && z <= f[3]);
  els.forEach(el => {
    const m = el.m; if (!Array.isArray(m) || m.length !== 4 || !m.every(Number.isFinite) || m[2] - m[0] < 0.05 || m[3] - m[1] < 0.05) return;
    const enclosed = rooms.some(r => r.kind === 'circulation' && rectInside(m, r.m, 0.12));
    if (el.type === 'stair') { const s = stairGroup(m, wallH, mats); s.position.y = y + 0.02; g.add(s); }
    else if (el.type === 'lift') { const l = liftGroup(m, wallH, enclosed, mats); l.position.y = y + 0.02; g.add(l); }
    else if (el.type === 'car') g.add(carGroup(m, y + 0.02));
    else if (el.type === 'tree') g.add(treeGroup(m, y));
    else if (el.type === 'water') g.add(mesh(boxAt(m[0], y + 0.005, m[1], m[2], y + 0.16, m[3]), mats.water, false, true));
    else if (el.type === 'green') g.add(mesh(boxAt(m[0], y, m[1], m[2], y + 0.32, m[3]), mats.green));
    else if (el.type === 'balcony') { // a slab, railed on the sides that face out of the building; inside the footprint only its outline
      const s = 0.04, cx = (m[0] + m[2]) / 2, cz = (m[1] + m[3]) / 2, rails = [];
      if (!outsideFootprint(cx, cz) && !outsideFootprint(cx, m[1] - 0.2) && !outsideFootprint(cx, m[3] + 0.2) && !outsideFootprint(m[0] - 0.2, cz) && !outsideFootprint(m[2] + 0.2, cz)) { g.add(lineSegs(ringSegs(rectPts(m), y + 0.06), 0x5a6664, 0.6)); return; }
      g.add(mesh(boxAt(m[0], y - 0.15, m[1], m[2], y + 0.02, m[3]), mats.slab));
      if (outsideFootprint(cx, m[1] - 0.2)) rails.push(boxAt(m[0], y, m[1], m[2], y + 1.0, m[1] + s));
      if (outsideFootprint(cx, m[3] + 0.2)) rails.push(boxAt(m[0], y, m[3] - s, m[2], y + 1.0, m[3]));
      if (outsideFootprint(m[0] - 0.2, cz)) rails.push(boxAt(m[0], y, m[1], m[0] + s, y + 1.0, m[3]));
      if (outsideFootprint(m[2] + 0.2, cz)) rails.push(boxAt(m[2] - s, y, m[1], m[2], y + 1.0, m[3]));
      if (rails.length) g.add(mesh(mergeGeometries(rails, false), mats.glass, false, false));
    }
    else if (el.type === 'void') { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([...rectPts(m), rectPts(m)[0]].map(([x, z]) => new THREE.Vector3(x, y + 0.05, z))), new THREE.LineDashedMaterial({ color: 0x1D8F8A, dashSize: 0.3, gapSize: 0.18 })); l.computeLineDistances(); g.add(l); }
  });
  // labels
  // labels: largest rooms first; a label that would sit on top of one already placed is dropped (they are billboards of fixed world size)
  if (withLabels) (document.fonts?.ready || Promise.resolve()).then(() => {
    const placed = [];
    byArea.forEach(({ r, pts }) => {
      if (r.kind === 'void') return; const w = r.m[2] - r.m[0], d = r.m[3] - r.m[1];
      if (polyArea(pts) < 2.5 || Math.min(w, d) < 0.9) return;
      let text = fa ? (r.name_fa || r.name_en) : (r.name_en || r.name_fa); if (!text) return;
      const parts = text.split(/\s+[—–-]\s+/); text = parts[parts.length - 1].trim() || text;   // "duplex A — bedroom" → "bedroom"
      const [cx, cz] = polyCentroid(pts), s = labelSprite(text), sw = s.scale.x;
      if (placed.some(q => Math.abs(q.x - cx) < (q.w + sw) / 2 + 0.2 && Math.abs(q.z - cz) < 0.8)) return;
      placed.push({ x: cx, z: cz, w: sw }); s.position.set(cx, y + (OPEN_KINDS.has(r.kind) ? 0.5 : 1.25), cz); g.add(s);
    });
  });
  return g;
}

// ---------- stacked massing: one floor as a slab per footprint, a block per room and the simple elements (whole-building views) ----------
function massBox(r, y0, h, color, opacity = 1, inset = 0.06) {
  const bw2 = Math.max(0.05, (r[2] - r[0]) - 2 * inset), bd2 = Math.max(0.05, (r[3] - r[1]) - 2 * inset);
  const m = new THREE.Mesh(new THREE.BoxGeometry(bw2, h, bd2), new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity, roughness: 0.9 }));
  m.position.set((r[0] + r[2]) / 2, y0 + h / 2, (r[1] + r[3]) / 2); m.castShadow = opacity >= 1; m.receiveShadow = true;
  return m;
}
const edgesOf = (m, color, opacity = 1) => { const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity })); e.position.copy(m.position); return e; };
const dashedSegs = (segs, color, dash = 0.35, gap = 0.2) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3)); const l = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color, dashSize: dash, gapSize: gap })); l.computeLineDistances(); return l; };
const validRect = m => Array.isArray(m) && m.length === 4 && m.every(Number.isFinite) && m[2] - m[0] > 0.05 && m[3] - m[1] > 0.05;
// the family's idea, not a measured floor: slabs get a light diagonal hatch (one canvas texture, tiled in metres)
let ideaMat;
function ideaSlabMat() {
  if (ideaMat) return ideaMat;
  const c = document.createElement('canvas'); c.width = c.height = 64; const ctx = c.getContext('2d');
  ctx.fillStyle = '#DCDDD7'; ctx.fillRect(0, 0, 64, 64); ctx.strokeStyle = '#7E8683'; ctx.lineWidth = 4; ctx.beginPath();
  for (let k = -64; k <= 128; k += 16) { ctx.moveTo(k, 64); ctx.lineTo(k + 64, 0); } ctx.stroke();
  const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1 / 0.7, 1 / 0.7); tex.colorSpace = THREE.SRGBColorSpace;
  ideaMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }); return ideaMat;
}
// opts (exploded view only): idea → hatched slabs with dashed outlines; flat(r) → the room is a plate, a connector stands on it; arrival(r) → plum landing plate
function massingFloor(p, y, h, opts = {}) {
  const g = new THREE.Group();
  (p.footprint || []).forEach(r => {
    if (!validRect(r)) return;
    if (opts.idea) { g.add(mesh(slabGeom(rectPts(r), [], SLAB), ideaSlabMat()).translateY(y)); [y + 0.004, y - SLAB - 0.004].forEach(yl => g.add(dashedSegs(ringSegs(rectPts(r), yl), 0x2b3230, 0.45, 0.25))); return; }
    const s = massBox(r, y - 0.3, 0.3, 0x2b3230, 1, 0); g.add(s); g.add(edgesOf(s, 0x1a201e));
  });
  (p.rooms || []).forEach(r => {
    if (r.kind === 'void' || !validRect(r.m)) return;
    const outdoor = r.kind === 'outdoor' || r.kind === 'green' || r.kind === 'parking' && p.id.endsWith('ground') && r.id === 'yard';
    const tall = (r.tags || []).includes('c-double-height-loft') && r.kind === 'living';
    let rh = outdoor ? 0.12 : r.kind === 'water' ? 0.5 : tall ? 5.5 : h - 0.32, color = KIND[r.kind] ?? 0xEDEDE8, op = outdoor ? 1 : 0.92;
    if (opts.flat && opts.flat(r)) rh = 0.08;
    if (opts.arrival && opts.arrival(r)) { color = 0x7A4E7E; op = 0.55; }
    if (opts.idea && !outdoor) op = Math.min(op, 0.8);
    const m = massBox(r.m, y, Math.max(0.08, rh), color, op);
    m.userData.room = r; g.add(m); g.add(edgesOf(m, 0x5a6664, 0.5));
  });
  (p.elements || []).forEach(el => {
    const m = el.m; if (!Array.isArray(m) || m.length !== 4 || m[2] - m[0] < 0.05 || m[3] - m[1] < 0.05) return;
    if (el.type === 'tree') g.add(treeGroup(m, y));
    else if (el.type === 'car') g.add(carGroup(m, y + 0.02));
    else if (el.type === 'water') g.add(massBox(m, y + 0.02, 0.3, 0x2FA39C, 0.9, 0));
  });
  return g;
}

// ---------- the plan layout of one floor (exploded view): slab with the voids cut out, opaque room fills, low ink walls, flat labels ----------
// opts: idea → hatched slab, dashed outlines; connector(r) → the room is drawn as a connector elsewhere (outline only); arrival(r) → plum landing plate;
//       labels → an array the flat labels are pushed to (built once the fonts are ready; the caller scales and fades them per frame); aniso → texture anisotropy
function planFloor(p, y, mats, opts = {}) {
  const g = new THREE.Group();
  const rooms = (p.rooms || []).filter(r => validRect(r.m)), fps = (p.footprint || []).filter(validRect);
  const explicit = (p.walls || []).some(w => Array.isArray(w) && w.length >= 4);
  const snapX = explicit ? x => x : snapper(rooms.flatMap(r => r.poly ? r.poly.map(q => q[0]) : [r.m[0], r.m[2]]));
  const snapZ = explicit ? z => z : snapper(rooms.flatMap(r => r.poly ? r.poly.map(q => q[1]) : [r.m[1], r.m[3]]));
  const isPoly = r => Array.isArray(r.poly) && r.poly.length >= 3;
  const ptsOf = r => (isPoly(r) ? r.poly : rectPts(r.m)).map(([x, z]) => [snapX(x), snapZ(z)]);
  const voids = rooms.filter(r => r.kind === 'void'), isArrival = r => !!(opts.arrival && opts.arrival(r)), isConn = r => !!(opts.connector && opts.connector(r));
  const ring = (pts, yl, color, opacity) => opts.idea ? dashedSegs(ringSegs(pts, yl), color, 0.45, 0.25) : lineSegs(ringSegs(pts, yl), color, opacity);
  // slab, the voids cut out so the stack shows the courtyard and the double heights as openings
  fps.forEach(fp => {
    const inner = [fp[0] + 0.02, fp[1] + 0.02, fp[2] - 0.02, fp[3] - 0.02];
    const holes = voids.map(v => isPoly(v) ? (rectInside(v.m, inner, 0) ? v.poly : null) : (rectIntersect(v.m, inner) && rectPts(rectIntersect(v.m, inner)))).filter(Boolean);
    g.add(mesh(slabGeom(rectPts(fp), holes, SLAB), opts.idea ? ideaSlabMat() : mats.slab).translateY(y));
    g.add(ring(rectPts(fp), y + 0.004, INK, 0.7)); g.add(ring(rectPts(fp), y - SLAB - 0.004, INK, 0.45));
  });
  // fills: larger rooms lower so a strip inside a room never fights it; a stair that is drawn as a connector keeps only its outline
  const byArea = rooms.filter(r => r.kind !== 'void').map(r => ({ r, pts: ptsOf(r) })).map(o => ({ ...o, a: polyArea(o.pts) })).sort((a, b) => b.a - a.a);
  byArea.forEach(({ r, pts }, i) => {
    const py = y + 0.012 + i * 0.0015, conn = isConn(r);
    if (!conn) g.add(mesh(flatGeom(pts), new THREE.MeshBasicMaterial({ color: isArrival(r) ? 0xD9C6DA : (PLAN_FILL[r.kind] ?? 0xEDEDE8) }), false, false).translateY(py));
    g.add(ring(pts, py + 0.003, conn ? 0x5a6664 : INK, 0.75));
  });
  voids.forEach(v => g.add(dashedSegs(ringSegs(ptsOf(v), y + 0.02), 0x1D8F8A, 0.3, 0.18)));
  // walls: the explicit centrelines when the plan has them (they already stop at doors), else the union of the room edges; low, ink, no openings
  try {
    const { hs, vs, diag } = collectWalls(p, PLAN_WALL_H);
    g.add(wallGroup(trimWalls(hs, vs, explicit ? 0.03 : 0.2), diag, PLAN_WALL_H, y, { wall: mats.ink, glass: mats.glass }));
  } catch (e) { console.warn('3D plan walls', p.id, e); }
  // flat labels for rooms of 6 m² and more: the short name, turned along z when the room is narrow, dropped when it cannot fit at ¾ size
  if (opts.labels) (document.fonts?.ready || Promise.resolve()).then(() => {
    byArea.forEach(({ r, pts, a }) => {
      if (a < 6 || isConn(r)) return;
      let text = fa ? (r.short_fa || r.name_fa || r.name_en) : (r.name_en || r.name_fa); if (!text) return;
      if (!(fa && r.short_fa)) { const parts = text.split(/\s+[—–-]\s+/); text = parts[parts.length - 1].trim() || text; }   // "duplex A — living" → "living"
      const spot = labelSpot(pts, r.m, isPoly(r)); if (!spot) return;
      const probe = flatCanvas(text), w0 = PLAN_LABEL * probe.width / probe.height, h0 = PLAN_LABEL;
      const fitH = Math.min(spot.sx * 0.92 / w0, spot.sz * 0.92 / h0), fitV = Math.min(spot.sz * 0.92 / w0, spot.sx * 0.92 / h0);
      const vertical = fitH < 0.75 && fitV > fitH, fit = vertical ? fitV : fitH; if (fit < 0.75) return;
      const l = flatLabel(text, PLAN_LABEL, vertical, opts.aniso, isArrival(r) ? '#7A4E7E' : '#2b3230');
      l.position.set(spot.x, y + 0.06, spot.z); l.userData.max = Math.min(fit, 2.6); g.add(l); opts.labels.push(l);   // max: how far it may grow with the camera before it overflows the room
    });
    if (opts.onLabels) opts.onLabels();
  });
  return g;
}

// ---------- connectors for the exploded view ----------
// Built once in a unit frame (y: 0 → 1 = the lower slab top → the upper slab top) and stretched per frame with position.y / scale.y,
// so they keep joining the floors as the floors spread. Stairs are sloped ribbons with a nosing line per tread; a spiral is a stepped helix.
const isCoreStair = r => r.id === 'stair';
const isPrivateStair = r => typeof r.id === 'string' && r.id !== 'stair' && !r.id.startsWith('stair-') && /stair|spiral/.test(r.id);   // stair-yard, stair-garden: outside, nobody's own
const isLift = r => typeof r.id === 'string' && (r.id === 'lift' || r.id.startsWith('lift-'));
const overlapFrac = (a, b) => { const r = rectIntersect(a, b); if (!r) return 0; return (r[2] - r[0]) * (r[3] - r[1]) / Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])); };
// a ribbon from (u0,y0) to (u1,y1) along the run (u: plan x or z), across [c0,c1]; T = thickness in unit height
function ribbon(along, u0, u1, c0, c1, y0, y1, T, geos, nos) {
  const L = u1 - u0, dy = y1 - y0; if (Math.abs(L) < 0.05 || dy <= 0) return;
  const prof = [[u0, y0], [u1, y1], [u1, y1 - T], T < dy ? [u0 + L * T / dy, y0] : [u1, y0]];
  const s = new THREE.Shape(prof.map(([u, y]) => new THREE.Vector2(u, y)));
  const geo = new THREE.ExtrudeGeometry(s, { depth: c1 - c0, bevelEnabled: false });
  if (along === 'z') geo.rotateY(-Math.PI / 2).translate(c1, 0, 0); else geo.translate(0, 0, c0);
  geos.push(geo);
  const n = Math.max(3, Math.round(Math.abs(L) / 0.27));
  for (let k = 1; k <= n; k++) { const u = u0 + L * k / n, y = y0 + dy * k / n + 0.003; nos.push(...(along === 'z' ? [c0, y, u, c1, y, u] : [u, y, c0, u, y, c1])); }
}
function flightGroup(m, kind, color) {
  const g = new THREE.Group(), w = m[2] - m[0], d = m[3] - m[1], along = d >= w ? 'z' : 'x';
  const [u0, u1, c0, c1] = along === 'z' ? [m[1], m[3], m[0], m[2]] : [m[0], m[2], m[1], m[3]];
  const len = u1 - u0, wid = c1 - c0, geos = [], nos = [], T = 0.07;
  if (kind === 'spiral') {                                                            // stepped helix around a pole
    const n = 16, r = Math.min(w, d) / 2 - 0.05, cx = (m[0] + m[2]) / 2, cz = (m[1] + m[3]) / 2;
    for (let i = 0; i < n; i++) { const pts = [[cx, cz]]; for (let s = 0; s <= 5; s++) { const a = (i + s / 5) * 2 * Math.PI / n; pts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); } geos.push(slabGeom(pts, [], 1 / n).translate(0, (i + 1) / n, 0)); }
    geos.push(new THREE.CylinderGeometry(0.07, 0.07, 1, 10).translate(cx, 0.5, cz));
  } else if (wid >= 2.0 && len >= 2.0) {                                              // dog-leg: up one side, a landing at the far end, back along the other
    const landing = Math.min(1.3, wid / 2), run = len - landing, half = wid / 2 - 0.05;
    ribbon(along, u0, u0 + run, c0, c0 + half, 0, 0.5, T, geos, nos);
    geos.push(along === 'z' ? boxAt(c0, 0.5 - T, u0 + run, c1, 0.5, u1) : boxAt(u0 + run, 0.5 - T, c0, u1, 0.5, c1));
    ribbon(along, u0 + run, u0, c1 - half, c1, 0.5, 1, T, geos, nos);
  } else ribbon(along, u0, u1, c0, c1, 0, 1, T, geos, nos);                            // straight run, rising away from the start
  g.add(mesh(mergeGeometries(geos.map(x => x.index ? x.toNonIndexed() : x), false), std(color, { roughness: 0.85, emissive: color, emissiveIntensity: kind === 'core' ? 0 : 0.28 })));   // extrusions are non-indexed, boxes are; a private stair keeps its plum in shade
  if (nos.length) g.add(lineSegs(nos, 0x1a201e, 0.45));
  return g;
}
const unitBox = (r, mat, edge) => { const g = new THREE.Group(), b = mesh(boxAt(r[0], 0, r[1], r[2], 1, r[3]), mat, false, false); g.add(b); g.add(edgesOf(b, edge, 0.6)); return g; };

K.render3D = async function (host, spec) {
  if (!host || !spec || !spec.plans) return;
  if (location.protocol === 'file:') { host.innerHTML = `<p class="muted small">${fa ? 'مدل سه‌بعدی وقتی صفحه از یک سرور باز شود نمایش داده می‌شود.' : 'The 3D model shows when the page is served over http.'}</p>`; return; }
  try { await lib(); } catch (e) { host.innerHTML = ''; return; }
  const plans = spec.plans.map(id => K.plans[id]).filter(Boolean);
  if (!plans.length) return;
  const floorMode = spec.mode === 'floor', exploded = spec.mode === 'exploded', n = plans.length;
  const idea = exploded && (!!spec.idea || plans.some(p => p.idea));
  const gap0 = Math.max(0, Math.min(1, Number.isFinite(+spec.gap) ? +spec.gap : 0.55));   // exploded: the slider's first value
  let planLayout = exploded && spec.layout !== 'volume';                                     // exploded: the floors as plans (default) or as room volumes
  const aspect = floorMode ? 0.72 : 0.66;
  const heightFor = w => Math.round(exploded ? Math.max(w * aspect, Math.min(w * 0.95, (window.innerHeight || 900) * 0.8)) : w * aspect);   // the exploded stack stands tall: take the viewport's height when it allows
  const W = host.clientWidth || 640, H = heightFor(W);
  host.innerHTML = '';
  const bar = document.createElement('div'); bar.className = 'm3-bar';
  const btn = (a, label, pressed) => `<button type="button" data-a="${a}"${pressed ? ' aria-pressed="true"' : ''}>${label}</button>`;
  const hint = `<span class="m3-hint">${fa ? 'کشیدن: چرخاندن · چرخ ماوس: نزدیک و دور' : 'Drag to orbit · wheel to zoom'}</span>`;
  bar.innerHTML = floorMode
    ? `${btn('top', fa ? 'از بالا' : 'Top view')}${btn('reset', fa ? 'نمای مایل' : 'Oblique')}${btn('rotate', fa ? 'چرخش' : 'Rotate', true)}<span class="m3-hint">${fa ? 'طبقهٔ بی‌سقف، دیده از بالا · کشیدن: چرخاندن · چرخ ماوس: نزدیک و دور' : 'The floor without its roof · drag to orbit · wheel to zoom'}</span>`
    : exploded
    ? `<label class="m3-gap" style="display:inline-flex;align-items:center;gap:.45rem;margin-inline-end:.3rem">${fa ? 'فاصلهٔ طبقات' : 'Floor spacing'}<input type="range" min="0" max="1" step="0.01" value="${gap0}" style="width:9rem;margin:0;accent-color:#1D8F8A" aria-label="${fa ? 'فاصلهٔ طبقات' : 'Floor spacing'}"></label>${btn('play', fa ? 'پخش' : 'Play')}<span role="group" aria-label="${fa ? 'نمایش طبقه' : 'Floor drawing'}" style="display:inline-flex;gap:.3rem;margin-inline:.2rem">${btn('plan', fa ? 'پلان' : 'Plan', planLayout)}${btn('volume', fa ? 'حجم' : 'Volume', !planLayout)}</span>${btn('top', fa ? 'از بالا' : 'Top view')}${btn('rotate', fa ? 'چرخش' : 'Rotate', true)}${btn('reset', fa ? 'نمای اول' : 'Reset view')}${hint}`
    : `${btn('explode', fa ? 'باز کردن طبقات' : 'Explode floors')}${btn('rotate', fa ? 'چرخش' : 'Rotate', true)}${btn('reset', fa ? 'نمای اول' : 'Reset view')}${hint}`;
  const stage = document.createElement('div'); stage.className = 'm3-stage';
  host.append(bar, stage);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(W, H);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, W / H, 0.1, 500);
  const w = plans[0].plot.w, d = plans[0].plot.d;
  const cx = w / 2, cz = d / 2;
  const elevs = plans.map(p => floorMode ? 0 : (spec.elev?.[p.id] ?? p.elev ?? 0));
  const clears = plans.map(p => spec.clear?.[p.id] ?? 3.0);
  const top = Math.max(...elevs.map((e, i) => e + clears[i]));
  const bottom = Math.min(...elevs);
  // spread machinery: floor i rises by k · Σ_{j<i} E_j above its true elevation (k = 0 is the true stack). Stacked: a constant 3.2 m per gap, the old
  // explode toggle; exploded: 2.5 × the clear height below the gap, so k = 1 floats the floors far apart. Connectors follow through layout().
  const E = plans.map((p, i) => exploded ? 2.5 * (clears[i] || 3.0) : 3.2);
  const offsets = k => { const o = [0]; for (let i = 1; i < n; i++) o[i] = o[i - 1] + k * E[i - 1]; return o; };
  const totalExtra = k => offsets(k)[n - 1] || 0;
  // content bounds (footprint ∪ rooms ∪ elements) so the camera and the shadow box fit the drawing, not the plot
  const bb = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = m => { if (!m) return; bb[0] = Math.min(bb[0], m[0]); bb[1] = Math.min(bb[1], m[1]); bb[2] = Math.max(bb[2], m[2]); bb[3] = Math.max(bb[3], m[3]); };
  plans.forEach(p => { (p.footprint || []).forEach(grow); (p.rooms || []).forEach(r => grow(r.m)); (p.elements || []).forEach(e => grow(e.m)); });
  const floorBB = plans.map(p => { const f = [Infinity, Infinity, -Infinity, -Infinity]; [...(p.footprint || []), ...(p.rooms || []).map(r => r.m)].filter(validRect).forEach(m => { f[0] = Math.min(f[0], m[0]); f[1] = Math.min(f[1], m[1]); f[2] = Math.max(f[2], m[2]); f[3] = Math.max(f[3], m[3]); }); return isFinite(f[0]) ? f : [0, 0, w, d]; });
  if (!floorMode || !isFinite(bb[0])) { bb[0] = 0; bb[1] = 0; bb[2] = w; bb[3] = d; }
  const bx = (bb[0] + bb[2]) / 2, bz = (bb[1] + bb[3]) / 2, bw = bb[2] - bb[0], bd = bb[3] - bb[1];
  const fit = Math.hypot(bw, bd) / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const homeTarget = floorMode ? new THREE.Vector3(bx, 0.6, bz) : new THREE.Vector3(cx, (top + bottom) / 2, cz);
  const view = (az, el, dist) => new THREE.Vector3(homeTarget.x + dist * Math.sin(az) * Math.cos(el), homeTarget.y + dist * Math.sin(el), homeTarget.z + dist * Math.cos(az) * Math.cos(el));
  const homeVol = floorMode ? view(THREE.MathUtils.degToRad(24), THREE.MathUtils.degToRad(52), fit * 1.12) : new THREE.Vector3(cx + 26, top + 14, cz + 30);
  const homePlan = view(THREE.MathUtils.degToRad(20), THREE.MathUtils.degToRad(38), homeVol.distanceTo(homeTarget));   // same distance, so the back-off maths is shared
  const home = planLayout ? homePlan : homeVol;
  const topView = new THREE.Vector3(bx, fit * 1.0, bz + 0.01);
  camera.position.copy(home);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(homeTarget); controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI * 0.49; controls.autoRotate = true; controls.autoRotateSpeed = floorMode ? 0.35 : 0.6;
  controls.minDistance = 4; controls.maxDistance = fit * (exploded ? 8 : 3);

  // soft sky fill plus one sun on the viewer's side (front-lit faces, shadows falling away behind the walls); the shadow box grows with the spread
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d2c5, floorMode ? 1.5 : 1.15));
  if (floorMode) scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const sun = new THREE.DirectionalLight(0xffffff, floorMode ? 1.5 : 1.6), E1 = exploded ? totalExtra(1) : 0;
  if (floorMode) sun.position.copy(view(THREE.MathUtils.degToRad(62), THREE.MathUtils.degToRad(60), 45)); else sun.position.set(bx - 16 * (1 + E1 / 40), top + 28 + E1 * 1.2, bz - 9 * (1 + E1 / 40));
  sun.target.position.set(bx, E1 / 2, bz); scene.add(sun.target); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
  const sc = sun.shadow.camera, sr = floorMode ? Math.max(bw, bd) * 0.8 + 6 : 30 + E1 * 0.55; sc.left = -sr; sc.right = sr; sc.top = sr; sc.bottom = -sr; sc.near = 1; sc.far = 140 + E1 * 2; sc.updateProjectionMatrix();
  scene.add(sun);

  const mats = {
    wall: std(0xF3EFE7, { roughness: 0.95 }), slab: std(0xD9D5CC), stair: std(0xE4DFD5), shaft: std(0xCFCCC4), door: std(0xC9B99A, { roughness: 0.8 }), ink: std(INK, { roughness: 0.95 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xBFE0EC, transparent: true, opacity: 0.45, roughness: 0.2, depthWrite: false }),
    water: new THREE.MeshStandardMaterial({ color: 0x2FA39C, transparent: true, opacity: 0.85, roughness: 0.3 }), green: std(0x9FC58F, { roughness: 1 }),
    lift: new THREE.MeshStandardMaterial({ color: 0xC4D2D6, transparent: true, opacity: 0.32, roughness: 0.3, depthWrite: false }),
    riser: new THREE.MeshStandardMaterial({ color: 0x1D8F8A, transparent: true, opacity: 0.5, roughness: 0.5, depthWrite: false }),
  };

  // ground: a light plane under everything, the yard, and the plot outline
  const groundY = floorMode ? -SLAB - 0.005 : exploded ? Math.min(bottom, 0) - SLAB - 0.02 : Math.min(bottom, 0);   // exploded: under the basement slab, so the slab does not fight the ground
  const ground = mesh(new THREE.PlaneGeometry(w + (exploded ? 900 : 160), d + (exploded ? 900 : 160)).rotateX(-Math.PI / 2), std(floorMode ? 0xF0EEE7 : 0xE8E4DA, { roughness: 1 }), false, true);
  ground.position.set(cx, groundY, cz); scene.add(ground);
  if (!floorMode && bottom < 0) { // excavation: cut visible as a lighter box top below ground level; exploded: see-through, so the basement's plan stays readable
    const pit = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02 - groundY, d), exploded ? new THREE.MeshStandardMaterial({ color: 0xF6F5F0, transparent: true, opacity: 0.38, depthWrite: false }) : std(0xF6F5F0));
    pit.position.set(cx, (groundY + 0.02) / 2, cz); pit.renderOrder = 4; scene.add(pit);
  }
  if (floorMode) (plans[0].yard || []).forEach(yd => { scene.add(mesh(flatGeom(rectPts(yd)), std(0xE6E8DE, { roughness: 1 }), false, true).translateY(groundY + 0.004)); });
  scene.add(lineSegs(ringSegs([[0, 0], [w, 0], [w, d], [0, d]], floorMode ? groundY + 0.008 : 0.02), 0x8f9894, 0.9));

  // which private stairs depart from a floor (a flight to the floor above) and which only arrive (a landing): the same id seen lower, an "-up" id,
  // "arrival" in the name, or the room sits over a departing private stair of the floor below
  const departures = plans.map(() => []);
  const isArrival = (i, r) => i > 0 && (/-up$/.test(r.id) || /arrival/i.test(r.name_en || '') || /رسیدن/.test(r.name_fa || '')
    || plans.slice(0, i).some(q => (q.rooms || []).some(s => s.id === r.id)) || departures[i - 1].some(q => overlapFrac(q.m, r.m) > 0.5));
  if (exploded) plans.forEach((p, i) => (p.rooms || []).forEach(r => { if (isPrivateStair(r) && validRect(r.m) && !isArrival(i, r)) departures[i].push(r); }));

  const floors = [], conns = [], labels = [], flatLabels = [], aniso = renderer.capabilities.getMaxAnisotropy();
  const hasFlight = (i, r) => i + 1 < n && (isCoreStair(r) || departures[i].includes(r));   // this stair room is drawn as a flight to the floor above
  plans.forEach((p, i) => {
    const y = elevs[i], h = clears[i];
    const g = new THREE.Group(); g.userData.index = i;
    if (floorMode) { try { g.add(dollhouseFloor(p, y, h, mats, true)); } catch (e) { console.warn('3D floor', p.id, e); } }   // a bad plan record must not blank the stage
    else {
      const vol = massingFloor(p, y, h, exploded ? { idea: idea || !!p.idea, flat: r => isCoreStair(r) || isPrivateStair(r) || isLift(r), arrival: r => isPrivateStair(r) && !departures[i].includes(r) && i > 0 } : {});
      g.add(vol);
      if (exploded) { // the plan layout of the same floor; the two are switched by visibility
        let pl; try { pl = planFloor(p, y, mats, { idea: idea || !!p.idea, connector: r => hasFlight(i, r), arrival: r => isPrivateStair(r) && !departures[i].includes(r) && i > 0, labels: flatLabels, aniso, onLabels: () => layout(kPrev) }); } catch (e) { console.warn('3D plan', p.id, e); pl = new THREE.Group(); }
        vol.visible = !planLayout; pl.visible = planLayout; g.userData.vol = vol; g.userData.plan = pl; g.add(pl);
      }
    }
    scene.add(g); floors.push(g);
  });
  if (exploded) {
    const addConn = (obj, i, j, d0 = 0, d1 = 0, d1plan = d1) => { scene.add(obj); conns.push({ obj, i, j, d0, d1, d1plan }); };   // d1plan: the top end in the plan layout
    const topOf = j => clears[j] > 0.5 ? clears[j] - 0.32 : 0.1;
    // stairs: the core stair floor to floor all the way up; a private stair from its floor to the one above only
    plans.forEach((p, i) => (p.rooms || []).forEach(r => {
      if (!validRect(r.m) || i + 1 >= n) return;
      if (isCoreStair(r)) addConn(flightGroup(r.m, 'core', 0x3F4745), i, i + 1);
      else if (departures[i].includes(r)) addConn(flightGroup(r.m, /spiral/.test(r.id) ? 'spiral' : 'flight', 0x7A4E7E), i, i + 1);
    }));
    // the lift: one translucent shaft per lift id through every floor that has it
    const lifts = new Map();
    plans.forEach((p, i) => (p.rooms || []).forEach(r => { if (!isLift(r) || !validRect(r.m)) return; const L = lifts.get(r.id) || { lo: i, hi: i, m: r.m }; L.hi = i; lifts.set(r.id, L); }));
    lifts.forEach(L => addConn(unitBox(L.m, mats.lift, 0x5a6664), L.lo, L.hi, 0, topOf(L.hi), -0.02));
    // column grid and risers, when the plans carry them: earth rods and slim turquoise prisms from the lowest floor to the highest, continuous through the gaps
    const cols = new Map(), ris = new Map(); let lo = -1, hi = -1;
    plans.forEach((p, i) => {
      if (!Array.isArray(p.columns) && !Array.isArray(p.risers)) return; if (lo < 0) lo = i; hi = i;
      (p.columns || []).forEach(c => { if (Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1])) cols.set(c[0].toFixed(2) + ',' + c[1].toFixed(2), c); });
      (p.risers || []).forEach(r => { if (validRect(r)) ris.set(r.map(v => v.toFixed(2)).join(','), r); });
    });
    if (cols.size) addConn(mesh(mergeGeometries([...cols.values()].map(([x, z]) => new THREE.CylinderGeometry(0.07, 0.07, 1, 10).translate(x, 0.5, z)), false), std(0x9C6B3C, { roughness: 0.7 })), lo, hi, -SLAB, topOf(hi), -0.02);
    ris.forEach(r => addConn(unitBox(r, mats.riser, 0x1D8F8A), lo, hi, -SLAB, topOf(hi), -0.02));
    // a label per floor at the street corner, and over an idea the warning that these are the family's boxes, not a drawing
    (document.fonts?.ready || Promise.resolve()).then(() => {
      plans.forEach((p, i) => { const name = ((fa ? (p.name_fa || p.name_en) : (p.name_en || p.name_fa)) || p.id).split(/\s+—\s+/)[0].trim(); const s = labelSprite(name, 0.8); s.position.set(bb[2] + 0.7 + s.scale.x / 2, elevs[i] + 0.5, bb[1] + 0.5); s.userData.east = true; floors[i].add(s); labels.push(s); });
      if (idea) { const s = labelSprite(fa ? 'ایدهٔ خانواده — نه نقشه' : "the family's idea — not a drawing", 1.15, '#7A4E7E'); s.position.set(cx, elevs[n - 1] + Math.max(clears[n - 1], 1) + 0.8, bb[1] - 1.4); floors[n - 1].add(s); labels.push(s); }   // just behind the north edge, so it does not cover the top plan
      labels.forEach(s => { s.userData.base = s.scale.clone(); }); layout(kPrev);
    });
  }
  const layout = k => { // place the floors and stretch every connector between its two floors
    const o = offsets(k);
    floors.forEach((g, i) => { g.position.y = o[i]; });
    conns.forEach(c => { const y0 = elevs[c.i] + o[c.i] + c.d0, y1 = elevs[c.j] + o[c.j] + (planLayout ? c.d1plan : c.d1); c.obj.position.y = y0; c.obj.scale.y = Math.max(0.01, y1 - y0); });
    labels.forEach(s => { if (!s.userData.base) return; s.scale.copy(s.userData.base).multiplyScalar(backoff(k)); if (s.userData.east) s.position.x = bb[2] + 0.7 + s.scale.x / 2; });   // labels keep their screen size as the camera backs off
    const fade = Math.max(0, Math.min(1, (k - 0.12) / 0.13));                              // flat labels: gone below 0.12, full from 0.25 (floors too close to read)
    flatLabels.forEach(l => { const sc = Math.min(l.userData.max, backoff(k)); l.scale.set(sc, sc, 1); l.material.opacity = fade; l.visible = planLayout && fade > 0; });
  };

  // spread animation: a damped spring toward the slider / toggle value (soft start, soft settle, frame-rate independent); the camera follows —
  // the orbit target rises with the middle of the stack and the camera backs off so the taller stack still fits
  let k = floorMode ? 0 : exploded ? gap0 : (spec.explode ? 1 : 0), target = k, vel = 0, kPrev = k, playing = false, phase = 0;
  const D0 = home.distanceTo(homeTarget), lift = kk => totalExtra(kk) * (exploded ? 0.62 : 0.5);
  const backCoefOf = plan => exploded ? Math.max(0.5, (plan ? 1.55 : 1.8) * ((top - bottom) + totalExtra(1)) / D0 - 1) : 0.55;   // the plan layout is thinner, so it sits closer
  let backCoef = backCoefOf(planLayout);
  const backoff = kk => 1 + backCoef * kk;
  const homeOf = () => planLayout ? homePlan : homeVol;
  const viewFor = kk => { controls.target.copy(homeTarget); controls.target.y += lift(kk); camera.position.copy(controls.target).add(homeOf().clone().sub(homeTarget).multiplyScalar(backoff(kk))); };
  // the exploded top view: from high on the south side (60°), so the layouts stagger down the stack instead of hiding each other. Perspective makes the
  // near floors large, so the distance is found by projecting the stack's corners (and the label margin) until they fill 88 % of the frame
  const topFor = kk => {
    const el = THREE.MathUtils.degToRad(60), dir = new THREE.Vector3(0, Math.sin(el), Math.cos(el)), o = offsets(kk), yTop = top + totalExtra(kk) + 1.5, yBot = Math.min(bottom, 0) - SLAB;
    const tgt = new THREE.Vector3(bx, (yTop + yBot) / 2, bz), pts = [];
    for (const x of [0, w]) for (const z of [0, d]) pts.push(new THREE.Vector3(x, yBot, z));                               // the plot on the ground
    plans.forEach((p, i) => { const f = floorBB[i]; for (const x of [f[0], f[2] + 4.5]) for (const z of [f[1], f[3]]) pts.push(new THREE.Vector3(x, elevs[i] + o[i], z)); });   // each floor where it stands (+ its label to the east)
    pts.push(new THREE.Vector3(cx, yTop, bb[1]), new THREE.Vector3(cx, yTop, bb[3]));
    let dist = 2 * (yTop - yBot) + 40; const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    for (let it = 0; it < 10; it++) {                                                  // project the points; centre the target on them, then set the distance so they fill 88 %
      camera.position.copy(tgt).add(dir.clone().multiplyScalar(dist)); camera.lookAt(tgt); camera.updateMatrixWorld();
      let x0 = 1, x1 = -1, y0 = 1, y1 = -1; pts.forEach(q => { const v = q.clone().project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); });
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      tgt.add(up.multiplyScalar((y1 + y0) / 2 * dist * tanV)).add(right.multiplyScalar((x1 + x0) / 2 * dist * tanV * camera.aspect));
      dist *= Math.max((y1 - y0) / 2, (x1 - x0) / 2) / 0.88;
    }
    controls.target.copy(tgt); camera.position.copy(tgt).add(dir.multiplyScalar(dist));
  };
  const setLayout = plan => {
    if (plan === planLayout) return;
    const off = camera.position.clone().sub(controls.target), b0 = backoff(kPrev);
    planLayout = plan; backCoef = backCoefOf(plan); camera.position.copy(controls.target).add(off.multiplyScalar(backoff(kPrev) / b0));   // the same view, at this layout's distance
    floors.forEach(g => { if (g.userData.plan) { g.userData.plan.visible = plan; g.userData.vol.visible = !plan; } });
    bar.querySelector('[data-a="plan"]')?.setAttribute('aria-pressed', plan); bar.querySelector('[data-a="volume"]')?.setAttribute('aria-pressed', !plan); layout(kPrev);
  };
  if (!floorMode) { layout(k); viewFor(k); }
  if (k > 0.5) { const eb = bar.querySelector('[data-a="explode"]'); if (eb) eb.textContent = fa ? 'بستن طبقات' : 'Stack floors'; }
  const rotateBtn = bar.querySelector('[data-a="rotate"]'), slider = bar.querySelector('input[type="range"]'), playBtn = bar.querySelector('[data-a="play"]');
  const setRotate = on => { controls.autoRotate = on; rotateBtn?.setAttribute('aria-pressed', on); };
  const setPlay = on => { playing = on; if (playBtn) { playBtn.textContent = on ? (fa ? 'ایست' : 'Pause') : (fa ? 'پخش' : 'Play'); playBtn.setAttribute('aria-pressed', on); } if (on) phase = Math.acos(1 - 2 * Math.max(0, Math.min(1, target))); };
  slider?.addEventListener('input', () => { if (playing) setPlay(false); target = Math.max(0, Math.min(1, +slider.value || 0)); });
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'explode') { const open = target < 0.5; target = open ? 1 : 0; b.textContent = open ? (fa ? 'بستن طبقات' : 'Stack floors') : (fa ? 'باز کردن طبقات' : 'Explode floors'); }
    if (b.dataset.a === 'play') setPlay(!playing);
    if (b.dataset.a === 'rotate') setRotate(!controls.autoRotate);
    if (b.dataset.a === 'reset') viewFor(kPrev);                                       // the first view, consistent with how far the floors are spread right now
    if (b.dataset.a === 'top') { setRotate(false); if (exploded) topFor(kPrev); else { camera.position.copy(topView); controls.target.set(bx, 0, bz); } }
    if (b.dataset.a === 'plan' || b.dataset.a === 'volume') setLayout(b.dataset.a === 'plan');
  });
  let last = performance.now();
  const tick = () => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) { phase += dt * (2 * Math.PI / 9); target = 0.5 - 0.5 * Math.cos(phase); if (slider) slider.value = target.toFixed(2); }   // back and forth, 9 s a cycle
    const om = 5.5, zeta = 0.9; vel += (-2 * zeta * om * vel - om * om * (k - target)) * dt; k += vel * dt;
    if (Math.abs(k - target) < 5e-4 && Math.abs(vel) < 5e-3) { k = target; vel = 0; }
    const kk = Math.max(0, Math.min(1, k));
    if (!floorMode && kk !== kPrev) {
      layout(kk);
      const off = camera.position.clone().sub(controls.target);
      controls.target.y += lift(kk) - lift(kPrev); camera.position.copy(controls.target).add(off.multiplyScalar(backoff(kk) / backoff(kPrev)));
      kPrev = kk;
    }
    controls.update(); renderer.render(scene, camera); requestAnimationFrame(tick);
  };
  tick();
  const ro = new ResizeObserver(() => { const w2 = host.clientWidth; if (!w2) return; const h2 = heightFor(w2); renderer.setSize(w2, h2); camera.aspect = w2 / h2; camera.updateProjectionMatrix(); });
  ro.observe(host);
};

document.querySelectorAll('[data-model3d]').forEach(h => {
  let spec = null; try { spec = JSON.parse(h.dataset.model3d); } catch (e) { return; }
  K.render3D(h, spec).catch(e => console.warn('3D model', e));
});
