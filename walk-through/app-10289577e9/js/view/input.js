// Keys, mouse and touch, gathered into one state the loop reads: {right, forward, run} and turns of the head.
const MOVE = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const TURN = { ArrowLeft: -1, ArrowRight: 1 };
const STICK = 52;        // px from rest to full speed
const DEG = Math.PI / 180;

export class Input {
  constructor(surface, stick, on) {
    this.surface = surface; this.stick = stick; this.on = on; this.active = false; this.down = new Set(); this.turn = [0, 0]; this.speed = 1;
    this.thumb = null; this.look = null; this.push = [0, 0]; this.touchRun = false; this.locked = false; this.lockRefused = false;
    addEventListener('keydown', (e) => this.key(e)); addEventListener('keyup', (e) => this.down.delete(e.code)); addEventListener('blur', () => this.release());
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === surface; if (was && !this.locked) { this.release(); if (this.active) on.pause(); } this.on.lock(this.locked); });
    document.addEventListener('pointerlockerror', () => { this.lockRefused = true; this.on.lock(false); });
    surface.addEventListener('pointerdown', (e) => this.press(e)); surface.addEventListener('pointermove', (e) => this.drag(e));
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) surface.addEventListener(k, (e) => this.lift(e));
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  start() { this.active = true; }
  stop() { this.active = false; this.release(); if (document.pointerLockElement) document.exitPointerLock(); }
  release() { this.down.clear(); this.push = [0, 0]; this.thumb = this.look = null; this.stick.hidden = true; }

  /** Catches the mouse. Browsers may refuse (just after Escape, or inside another page): then dragging looks around. */
  async catchMouse() {
    if (!this.surface.requestPointerLock || matchMedia('(pointer: coarse)').matches) return;
    try { await this.surface.requestPointerLock(); this.lockRefused = false; } catch { this.lockRefused = true; this.on.lock(false); }
  }

  key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape' && !this.locked) { if (this.active) { e.preventDefault(); this.on.pause(); } return; }
    if (!this.active) return;
    const onButton = e.target instanceof HTMLElement && e.target.closest('button');
    if (MOVE[e.code] || TURN[e.code]) { this.down.add(e.code); e.preventDefault(); return; }
    if (e.code.startsWith('Shift')) { this.down.add(e.code); return; }
    if (e.repeat || (onButton && (e.code === 'Enter' || e.code === 'Space'))) return;
    this.on.key(e);
  }

  press(e) {
    if (!this.active) return;
    if (e.pointerType === 'mouse') { if (!this.locked) { this.catchMouse(); this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.surface.setPointerCapture(e.pointerId); } return; }
    e.preventDefault(); this.surface.setPointerCapture(e.pointerId); this.on.touch();
    if (e.clientX < innerWidth / 2 && !this.thumb) { this.thumb = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.stick.style.left = e.clientX + 'px'; this.stick.style.top = e.clientY + 'px'; this.stick.hidden = false; this.knob(0, 0); }
    else if (!this.look) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY, touch: true };
  }

  drag(e) {
    if (this.locked && e.pointerType === 'mouse') { this.head(clampMove(e.movementX) * 0.12, clampMove(e.movementY) * 0.12); return; }
    if (this.thumb && e.pointerId === this.thumb.id) {
      let x = (e.clientX - this.thumb.x) / STICK, y = (e.clientY - this.thumb.y) / STICK; const n = Math.hypot(x, y);
      if (n > 1) { x /= n; y /= n; }
      this.knob(x, y); this.push = n < 0.12 ? [0, 0] : [x, -y];
    } else if (this.look && e.pointerId === this.look.id) {
      const k = this.look.touch ? 0.28 : 0.2; this.head((e.clientX - this.look.x) * k, (e.clientY - this.look.y) * k); this.look.x = e.clientX; this.look.y = e.clientY;
    }
  }

  lift(e) {
    if (this.thumb && e.pointerId === this.thumb.id) { this.thumb = null; this.push = [0, 0]; this.stick.hidden = true; }
    if (this.look && e.pointerId === this.look.id) this.look = null;
  }

  knob(x, y) { this.stick.firstElementChild.style.transform = `translate(${x * STICK * 0.7}px, ${y * STICK * 0.7}px)`; }
  head(dx, dy) { this.turn[0] += dx * DEG * this.speed; this.turn[1] -= dy * DEG * this.speed; }

  /** The state for this frame; turns are handed over once. */
  read(dt) {
    let r = this.push[0], f = this.push[1];
    for (const c of this.down) if (MOVE[c]) { r += MOVE[c][0]; f += MOVE[c][1]; } else if (TURN[c]) this.turn[0] += TURN[c] * 115 * DEG * dt;
    const t = this.turn; this.turn = [0, 0];
    return { right: Math.max(-1, Math.min(1, r)), forward: Math.max(-1, Math.min(1, f)), run: this.touchRun || this.down.has('ShiftLeft') || this.down.has('ShiftRight'), turn: t };
  }
}

// Some browsers report one wild jump just after the mouse is caught.
const clampMove = (v) => (Math.abs(v) > 300 ? 0 : v);
