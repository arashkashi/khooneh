// The small floor map: the rooms of the storey the person is on, the street at the top as on the plans.
import { levelBounds } from '../core/rooms.js';

const OUTDOOR = /outdoor|street|yard|balcony/;

export class FloorMap {
  constructor(canvas, data) { this.canvas = canvas; this.data = data; this.plans = new Map(); }

  view(level) {
    if (!this.plans.has(level)) { const b = levelBounds(this.data.rooms, level) || [0, 0, 1, 1], pad = 0.5; this.plans.set(level, [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad]); }
    return this.plans.get(level);
  }

  /** The canvas takes the storey's own shape, at most w by h CSS px. */
  draw(sim, level, room, w, h) {
    const b = this.view(level), k = Math.min(w / (b[2] - b[0]), h / (b[3] - b[1])), dpr = Math.min(2, devicePixelRatio || 1), W = Math.round((b[2] - b[0]) * k), H = Math.round((b[3] - b[1]) * k), c = this.canvas;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + 'px'; c.style.height = H + 'px'; }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const X = (x) => (x - b[0]) * k, Y = (y) => (y - b[1]) * k;
    for (const r of this.data.rooms) if (r.level === level) for (const q of r.rects) {
      g.fillStyle = room && r.id === room.id ? '#8fd0c8' : OUTDOOR.test(r.kind || r.id) ? 'rgba(246,245,240,.42)' : 'rgba(246,245,240,.9)';
      g.fillRect(X(q[0]), Y(q[1]), (q[2] - q[0]) * k, (q[3] - q[1]) * k); g.strokeStyle = 'rgba(23,29,28,.62)'; g.lineWidth = 1; g.strokeRect(X(q[0]) + 0.5, Y(q[1]) + 0.5, (q[2] - q[0]) * k - 1, (q[3] - q[1]) * k - 1);
    }
    g.lineCap = 'round';
    for (const d of sim.doors) if (d.data.level === level) { const s = d.shape, l = d.leaf(); const ex = 2 * l.x - s.x, ey = 2 * l.y - s.y; g.strokeStyle = '#b26a2e'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(s.x), Y(s.y)); g.lineTo(X(ex), Y(ey)); g.stroke(); }
    const [px, py] = sim.body.pos; g.save(); g.translate(Math.max(5, Math.min(W - 5, X(px))), Math.max(5, Math.min(H - 5, Y(py)))); g.rotate(sim.heading);
    g.fillStyle = 'rgba(22,115,111,.28)'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 17, -0.5, 0.5); g.fill();
    g.fillStyle = '#16736f'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 4.5, 0, 7); g.fill(); g.stroke(); g.restore();
  }
}
