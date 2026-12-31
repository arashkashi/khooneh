// Keeps the frame rate: watches how long frames take and moves one notch at a time between looks and speed.

// shade: how many looks round a point its contact shade takes; gloss: steps of a floor's reflection. 0: none (view/finish.js).
export const NOTCHES = [
  { scale: 0.6, shadow: 0, mirror: 0, lamps: 2, shade: 0, gloss: 0 },
  { scale: 0.8, shadow: 512, mirror: 0, lamps: 3, shade: 0, gloss: 0 },
  { scale: 1.0, shadow: 1024, mirror: 256, lamps: 4, shade: 6, gloss: 0 },
  { scale: 1.5, shadow: 1024, mirror: 768, lamps: 5, shade: 9, gloss: 14 },
  { scale: 2.0, shadow: 2048, mirror: 1024, lamps: 6, shade: 12, gloss: 20 },
];
export const FIXED = { low: 0, medium: 2, high: 4 };

export class Quality {
  constructor({ mode = 'auto', notch = 3, top = NOTCHES.length - 1 } = {}) {
    this.top = top; this.notch = Math.min(notch, top); this.sum = 0; this.n = 0; this.calm = 0; this.ceiling = top;
    this.setMode(mode);
  }

  setMode(mode) { this.mode = mode; if (mode !== 'auto') this.notch = Math.min(FIXED[mode], this.top); this.sum = this.n = this.calm = 0; this.ceiling = this.top; }
  get now() { return NOTCHES[this.notch]; }

  /** Feed one frame's length in seconds; true when the notch changed. Frames after a pause (over 0.25 s) are left out. */
  frame(dt) {
    if (this.mode !== 'auto' || dt > 0.25 || dt <= 0) return false;
    this.sum += dt; this.n++;
    if (this.sum < 1.5) return false;
    const mean = this.sum / this.n; this.sum = this.n = 0;
    if (mean > 1 / 48 && this.notch > 0) { this.ceiling = this.notch - 1; this.notch--; this.calm = 0; return true; }
    // Up again only after a long calm stretch, and never back to a notch that was too slow.
    this.calm = mean < 1 / 57 ? this.calm + 1 : 0;
    if (this.calm >= 5 && this.notch < this.ceiling) { this.notch++; this.calm = 0; return true; }
    return false;
  }
}
