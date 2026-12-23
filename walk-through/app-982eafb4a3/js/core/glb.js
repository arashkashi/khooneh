// Reads the triangles of a plain .glb (collision.glb) without a graphics library, so the page and the tests use the
// same collision data. Positions come back in the plan frame, 9 numbers a triangle.

import { KIND } from './world.js';

const COMPONENT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function parseGlb(buffer) {
  const dv = new DataView(buffer);
  if (buffer.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb file');
  let json = null, bin = null, at = 12;
  const end = Math.min(dv.getUint32(8, true), buffer.byteLength);
  while (at + 8 <= end) {
    const len = dv.getUint32(at, true), kind = dv.getUint32(at + 4, true);
    if (at + 8 + len > buffer.byteLength) throw new Error('the .glb file is cut short');
    if (kind === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, at + 8, len)));
    else if (kind === 0x004e4942) bin = buffer.slice(at + 8, at + 8 + len);
    at += 8 + len;
  }
  if (!json) throw new Error('the .glb file has no JSON part');
  return { json, bin };
}

function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}

function localMatrix(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}

function reader(json, bin, index) {
  const a = json.accessors[index], v = json.bufferViews[a.bufferView];
  if (a.sparse || !v) throw new Error('collision.glb uses an accessor kind this reader does not know');
  const T = COMPONENT[a.componentType], size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const stride = v.byteStride || size * T.BYTES_PER_ELEMENT, start = (v.byteOffset || 0) + (a.byteOffset || 0);
  const dv = new DataView(bin), step = T.BYTES_PER_ELEMENT;
  const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
  return { count: a.count, at: (i, k) => dv[get](start + i * stride + k * step, true) };
}

/** Every triangle of the file's scene in plan coordinates, and what each belongs to (KIND, from its node's name). */
export function planSolids(buffer) {
  const { json, bin } = parseGlb(buffer);
  if ((json.extensionsRequired || []).length) throw new Error('collision.glb must be uncompressed; it needs ' + json.extensionsRequired.join(', '));
  const out = [], kinds = [];
  const visit = (i, parent) => {
    const n = json.nodes[i], kind = KIND[String(n.name || '').split(/[ :.]/)[0]] || 0, m = mul(parent, localMatrix(n));
    if (n.mesh !== undefined) for (const p of json.meshes[n.mesh].primitives) {
      if (p.mode !== undefined && p.mode !== 4) continue;
      const pos = reader(json, bin, p.attributes.POSITION), idx = p.indices !== undefined ? reader(json, bin, p.indices) : null;
      const count = idx ? idx.count : pos.count;
      for (let k = 0; k < count - (count % 3); k++) {
        if (k % 3 === 0) kinds.push(kind);
        const j = idx ? idx.at(k, 0) : k, x = pos.at(j, 0), y = pos.at(j, 1), z = pos.at(j, 2);
        out.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[2] * x + m[6] * y + m[10] * z + m[14], m[1] * x + m[5] * y + m[9] * z + m[13]);
      }
    }
    for (const c of n.children || []) visit(c, m);
  };
  const scene = json.scenes[json.scene || 0];
  for (const i of scene.nodes) visit(i, IDENTITY);
  return { triangles: Float32Array.from(out), kinds: Uint8Array.from(kinds) };
}

export const planTriangles = (buffer) => planSolids(buffer).triangles;

/** The 12 triangles of a plan box, for tests and small scenes. */
export function boxTriangles([x0, y0, z0], [x1, y1, z1]) {
  const p = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  const quads = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]];
  return quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(p));
}
