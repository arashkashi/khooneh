// Checks walk3d.json and fills what the format leaves open, so that a wrong file gives one clear message instead of a
// blank page.

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const vec = (v, n) => Array.isArray(v) && v.length === n && v.every(num);
const box = (b) => Array.isArray(b) && b.length === 2 && vec(b[0], 3) && vec(b[1], 3);

export function checkManifest(raw) {
  const errors = [], need = (ok, what) => { if (!ok) errors.push(what); };
  const d = raw && typeof raw === 'object' ? raw : {};
  need(d.version === 1, `version must be 1, not ${d.version}`);
  const list = (k) => (Array.isArray(d[k]) ? d[k] : []);
  need(list('levels').length > 0, 'levels is empty');
  const ids = new Set(list('levels').map((l) => l.id));
  list('levels').forEach((l) => need(l.id && num(l.elev), `level ${l.id}: elev is missing`));
  list('rooms').forEach((r) => { need(ids.has(r.level), `room ${r.id}: unknown level ${r.level}`); need(Array.isArray(r.rects) && r.rects.every((q) => vec(q, 4)), `room ${r.id}: rects`); });
  list('doors').forEach((o) => { need(vec(o.hinge, 3), `door ${o.id}: hinge`); need(box(o.box), `door ${o.id}: box`); });
  if (d.lift) {
    need(box(d.lift.car_box), 'lift: car_box');
    need((d.lift.stops || []).some((s) => ids.has(s.level) && num(s.elev)), 'lift: no stop on a level that is in the file');
    need(['x0', 'x1', 'y0', 'y1', undefined].includes(d.lift.door_side), `lift: door_side ${d.lift.door_side}`);
  }
  list('parts').forEach((p) => { need(p.id && typeof p.scene === 'string', `part ${p.id}: scene`); need(p.id === 'shell' || (Array.isArray(p.levels) && p.levels.every((l) => ids.has(l))), `part ${p.id}: unknown level`); });
  if (list('parts').length) for (const id of ids) need(list('parts').some((p) => (p.levels || []).includes(id)), `level ${id}: no part has it`);
  need(d.spawn && vec(d.spawn.pos, 3), 'spawn.pos is missing');
  if (errors.length) throw new Error('walk3d.json: ' + errors.slice(0, 4).join('; ') + (errors.length > 4 ? `; and ${errors.length - 4} more` : ''));
  const ownPart = { id: 'all', levels: list('levels').map((l) => l.id), scene: 'scene.glb', bytes: 0, near: [] };   // the one-file form
  const parts = list('parts').length ? list('parts').map((p) => ({ near: [], bytes: 0, ...p })) : [ownPart];
  const spawn = { look: [d.spawn.pos[0], d.spawn.pos[1] + 1, d.spawn.pos[2]], ...d.spawn };
  return { ...d, rooms: list('rooms'), doors: list('doors'), lamps: list('lamps').filter((l) => vec(l.pos, 3)), lightmaps: list('lightmaps'),
    places: list('places').filter((p) => vec(p.pos, 3)), spawn, light: d.light || {}, parts, mirrors: list('mirrors'), baked_colors: list('baked_colors') };
}

/** A short mark of the building's own list: it goes behind every file's address, so an update never meets old kept files. */
export function versionOf(text) {
  let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
