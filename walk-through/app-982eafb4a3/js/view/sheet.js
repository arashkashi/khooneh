// ?debug=1&sheet=1: one large picture for each storey with every room from the eyes in four directions, to look the whole
// building over before a delivery. &light=evening for the lamps; &level=ai-first for one storey only.
const W = 480, H = 300, HEAD = 26, TURNS = 4;
const area = (r) => r.rects.reduce((a, q) => a + (q[2] - q[0]) * (q[3] - q[1]), 0);

/** The rooms of a storey worth a look, and a point in each to stand near. */
export function views(data, level) {
  const z = level.floor ?? level.elev;
  return data.rooms.filter((r) => r.level === level.id && area(r) >= 1).map((r) => { const q = [...r.rects].sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0]; return { room: r, pos: [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2, z] }; });
}

export async function contactSheet(walk, params, done = () => {}) {
  const { sim, data, stream } = walk, box = document.createElement('div'); box.id = 'sheets'; box.style.cssText = 'position:fixed;inset:0;overflow:auto;background:#171d1c;z-index:9;direction:ltr'; document.body.append(box);
  walk.running = false; walk.hold = 'sheet'; walk.viewer.third = false; walk.light.set(params.get('light') === 'evening' ? 'evening' : 'day');
  walk.renderer.setPixelRatio(1); walk.renderer.setSize(W, H, false); walk.viewer.resize(W, H);
  for (const level of data.levels.filter((l) => !params.get('level') || l.id === params.get('level'))) {
    stream.want(level.id); await stream.until(level.id);
    const list = views(data, level), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W * TURNS; c.height = (H + HEAD) * list.length; c.id = 'sheet-' + level.id; c.style.cssText = 'display:block;max-width:100%;margin-bottom:24px'; box.append(c); g.font = '16px sans-serif';
    for (const [i, v] of list.entries()) {
      const y = i * (H + HEAD); g.fillStyle = '#fff';
      sim.body.pos = [-99, -99, 0]; const there = sim.goTo({ pos: v.pos }), here = there && sim.rooms.at([sim.body.pos[0], sim.body.pos[1], v.pos[2] + 0.3]);
      const off = here !== v.room; g.fillText(`${level.id}   ${v.room.id}   ${v.room.name_en || ''}${!there ? '   NO PLACE TO STAND' : off ? '   seen from ' + (here ? here.id : 'outside') : ''}`, 6, y + 19);
      if (!there) continue;
      sim.pitch = -0.08; walk.settle();
      for (let t = 0; t < TURNS; t++) { sim.heading = (t * Math.PI) / 2; walk.settle(); g.drawImage(walk.ui.canvas, t * W, y + HEAD, W, H); }
      await new Promise((r) => { setTimeout(r, 0); });
    }
  }
  box.dataset.done = '1'; done(box);
}
