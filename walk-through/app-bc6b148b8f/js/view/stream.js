// Fetches the building's parts as they are needed, one at a time, the most urgent first, and frees those far away.
import { Parts } from '../core/parts.js';

/** Whole answer as bytes. onBytes(got, total): total is 0 where the server does not say (a packed answer tells the packed
 *  size, which is of no use here). */
export async function fetchBytes(url, onBytes = () => {}, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw Object.assign(new Error(`${r.status} for ${new URL(url, 'http://x').pathname}`), { missing: r.status === 404 });
  const total = r.headers.get('content-encoding') ? 0 : Number(r.headers.get('content-length')) || 0;
  if (!r.body) { const b = await r.arrayBuffer(); onBytes(b.byteLength, b.byteLength); return b; }
  const reader = r.body.getReader(), bits = []; let at = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; bits.push(value); at += value.length; onBytes(at, total); }
  if (total && at !== total) throw new Error('the file was cut short: ' + new URL(url, 'http://x').pathname);
  const out = new Uint8Array(at); let to = 0; for (const b of bits) { out.set(b, to); to += b.length; }
  return out.buffer;
}

export class Stream {
  /** at(file): the file's address. prepare(part): lets the graphics chip get ready before it is shown. */
  constructor({ data, building, at, prepare, budget, onError = () => {} }) {
    this.plan = new Parts(data); this.building = building; this.at = at; this.prepare = prepare; this.budget = budget; this.onError = onError; this.list = []; this.busy = null; this.clock = 0; this.used = new Map(); this.waiters = []; this.retryAt = 0; this.got = new Map();
  }

  ready(level) { return this.plan.of(level).every((id) => this.building.parts.has(id)); }

  /** Called often: where the person is, and where they are going. */
  want(level, going = null) {
    this.level = level; this.going = going; const list = this.plan.wanted(level, going); this.clock++; for (const id of list) this.used.set(id, this.clock);
    const key = list.join(); if (key !== this.key) { this.key = key; this.list = list; this.trim(); }
    this.pump();
  }

  /** How much of a level is here, 0 to 1. */
  share(level) {
    const ids = this.plan.of(level), size = (id) => this.plan.byId.get(id).bytes || 1; let all = 0, here = 0;
    for (const id of ids) { all += size(id); here += this.building.parts.has(id) ? size(id) : Math.min(0.95, this.got.get(id) || 0) * size(id); }
    return all ? here / all : 1;
  }

  until(level) { return this.ready(level) ? Promise.resolve() : new Promise((done) => this.waiters.push({ level, done })); }

  trim() {
    const loaded = [...this.building.parts.values()].map((p) => ({ id: p.id, bytes: p.bytes, used: this.used.get(p.id) || 0 }));
    for (const id of this.plan.free(loaded, this.list, this.budget)) this.building.drop(id);
  }
  get bytes() { return [...this.building.parts.values()].reduce((a, p) => a + p.bytes, 0); }

  async pump() {
    if (this.busy || performance.now() < this.retryAt) return;
    const essential = [...this.plan.of(this.level), ...(this.going ? this.plan.of(this.going) : [])];
    // The next ones along are fetched ahead only while there is room for them.
    const id = this.list.find((q) => !this.building.parts.has(q) && (essential.includes(q) || this.waiters.some((w) => this.plan.of(w.level).includes(q)) || this.bytes < this.budget * 0.85));
    if (!id) return;
    this.busy = id;
    try {
      const p = this.plan.byId.get(id), bytes = await fetchBytes(this.at(p.scene), (n, total) => this.got.set(id, n / (total || p.bytes || n + 15e6)));
      const part = await this.building.load(id, bytes); await this.prepare(part); this.building.show(part); this.onShow?.(part); this.trim(); this.fails = 0;
    } catch (e) { console.error(e); this.fails = (this.fails || 0) + 1; this.retryAt = performance.now() + Math.min(20000, 2000 * this.fails); this.onError(e, this.fails); }
    this.busy = null; this.got.delete(id); this.waiters = this.waiters.filter((w) => { if (!this.ready(w.level)) return true; w.done(); return false; });
    setTimeout(() => this.pump(), 0);
  }
}
