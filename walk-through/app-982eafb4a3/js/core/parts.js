// The building comes in parts, one for each level and a shell that is always seen. This decides which parts to have
// loaded for where the person is (and is going), in what order, and which to free. No graphics, no network.

const SHELL = 'shell';

export class Parts {
  constructor(data) {
    this.list = data.parts; this.byId = new Map(data.parts.map((p) => [p.id, p]));
    this.levels = [...data.levels].sort((a, b) => a.elev - b.elev).map((l) => l.id);
  }

  /** The parts that make up a level: what must be there before anybody sees it. */
  of(level) { return this.list.filter((p) => p.id === SHELL || (p.levels || []).includes(level)).map((p) => p.id); }

  /** Everything worth having for a person at `level` who may be on the way to `going`, the most urgent first. */
  wanted(level, going = null) {
    const out = [], add = (ids) => ids.forEach((id) => { if (this.byId.has(id) && !out.includes(id)) out.push(id); });
    add(this.of(level).sort((a, b) => (b === SHELL) - (a === SHELL)));
    if (going) add(this.of(going));
    const i = this.levels.indexOf(level);
    for (const p of this.of(level)) if (p !== SHELL) add(this.byId.get(p).near || []);
    for (const j of [i + 1, i - 1]) if (this.levels[j]) add(this.of(this.levels[j]));   // one storey up and down is always one stair away
    return out;
  }

  /** What to free so that the rest fits the budget: parts nobody wants, the longest unused first.
   *  loaded: [{id, bytes, used}]. */
  free(loaded, wanted, budget) {
    let sum = loaded.reduce((a, p) => a + p.bytes, 0); const out = [];
    for (const p of loaded.filter((q) => q.id !== SHELL && !wanted.includes(q.id)).sort((a, b) => a.used - b.used)) {
      if (sum <= budget) break;
      out.push(p.id); sum -= p.bytes;
    }
    return out;
  }
}
