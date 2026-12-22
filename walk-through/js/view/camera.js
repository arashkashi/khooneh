// The viewer: through the person's eyes, or from behind on a boom that shortens before it meets a wall.
import { PerspectiveCamera } from 'three';
import { clamp, ease, toView } from '../core/coords.js';
import { FIGURE_LAYER } from './figure.js';

const SKIN = 0.14, TOO_NEAR = 0.62, FAR_AGAIN = 0.85;
const FAN = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];

export class Viewer {
  constructor() { this.camera = new PerspectiveCamera(62, 1, 0.05, 400); this.third = true; this.boom = 1; this.inside = false; this.sway = 0; this.side = 0; }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.base = w < h ? 76 : 62; this.camera.fov = this.base; this.camera.updateProjectionMatrix();
  }

  /** True when the picture is taken from the eyes, chosen or because there is no room behind. */
  get eyes() { return !this.third || this.inside; }

  update(sim, dt, calm) {
    const { body, world, heading } = sim, p = body.pos, eyeZ = body.seenZ + body.person.eye, pitch = sim.pitch;
    const cp = Math.cos(pitch), fwd = [Math.cos(heading) * cp, Math.sin(heading) * cp, Math.sin(pitch)], right = [-Math.sin(heading), Math.cos(heading), 0];
    let at, look;
    const boomOf = () => {
      const head = [p[0], p[1], eyeZ + 0.04], lift = Math.min(0.2, body.person.height * 0.13);
      // Look past the shoulder: up and to the right of the head, as far as there is room.
      const upFree = Math.max(0, Math.min(lift, world.ray(head, [0, 0, 1], lift + SKIN) - SKIN)), high = [head[0], head[1], head[2] + upFree];
      const want = body.person.height * 0.22, sideFree = Math.max(0, Math.min(want, world.ray(high, right, want + SKIN) - SKIN));
      this.side += (sideFree - this.side) * (sideFree < this.side ? 1 : ease(3.5, dt));
      const from = [high[0] + right[0] * this.side, high[1] + right[1] * this.side, high[2]], tilt = clamp(pitch - 0.16, -1.2, 0.5), cb = Math.cos(tilt), back = [-Math.cos(heading) * cb, -Math.sin(heading) * cb, -Math.sin(tilt)];
      const far = body.person.boom * (this.camera.aspect < 1 ? 1.15 : 1);
      let free = far;
      for (const [u, v] of FAN) {
        // The fan starts at the head and opens to the width of the picture's near edge.
        const end = [back[0] * far + right[0] * u * SKIN, back[1] * far + right[1] * u * SKIN, back[2] * far + v * SKIN], n = Math.hypot(...end);
        const hit = world.ray(from, end.map((k) => k / n), n);
        if (hit < n - 1e-3) free = Math.min(free, hit - SKIN);
      }
      free = Math.max(0, free);
      this.boom = free < this.boom ? free : this.boom + (free - this.boom) * ease(3.5, dt);
      return { from, back };
    };
    if (this.third) {
      const { from, back } = boomOf();
      this.inside = this.boom < (this.inside ? FAR_AGAIN : TOO_NEAR);
      if (!this.inside) { at = from.map((k, i) => k + back[i] * this.boom); look = back.map((k) => -k); }
    } else this.inside = false;
    if (!at) {
      this.sway += ((calm ? 0 : Math.min(1, body.speed / 1.4)) - this.sway) * ease(6, dt);
      const step = (body.travelled / (body.person.height * 0.8)) * Math.PI, bob = body.person.id === 'wheelchair' ? 0 : this.sway;
      at = [p[0] + right[0] * Math.sin(step) * 0.008 * bob, p[1] + right[1] * Math.sin(step) * 0.008 * bob, eyeZ - Math.abs(Math.sin(step)) * 0.018 * bob]; look = fwd;
    }
    this.camera.position.set(...toView(at));
    this.camera.lookAt(...toView(at.map((k, i) => k + look[i])));
    if (this.eyes) this.camera.layers.disable(FIGURE_LAYER); else this.camera.layers.enable(FIGURE_LAYER);
  }
}
