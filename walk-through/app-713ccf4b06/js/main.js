// Puts the walk together: loads the building, then each frame reads the input, moves the person and draws the picture.
import { CustomToneMapping, PCFShadowMap, Raycaster, Scene, Vector3, WebGLRenderer } from 'three';
import { Sim } from './core/sim.js';
import { checkManifest, versionOf } from './core/manifest.js';
import { planSolids } from './core/glb.js';
import { clamp, headingToYaw, toView } from './core/coords.js';
import { Quality } from './core/quality.js';
import { Building } from './view/building.js';
import { Lighting } from './view/light.js';
import { Viewer } from './view/camera.js';
import { Figure } from './view/figure.js';
import { Input } from './view/input.js';
import { FloorMap } from './view/map.js';
import { Ui } from './view/ui.js';
import { contactSheet } from './view/sheet.js';
import { Finish } from './view/finish.js';
import { Stream, fetchBytes } from './view/stream.js';
import { installMapLight, installRoomReflections, installTone } from './view/tone.js';
import { floorLabel, liftKeys } from './core/words.js';

const query = new URLSearchParams(location.search), KEEP = 'walk3d';
const folder = /^assets(-[a-z0-9]+)?$/.test(query.get('assets') || '') ? query.get('assets') : 'assets';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const MB = 1e6;
installTone(); installRoomReflections(); installMapLight();

function settings() {
  const s = { lang: (navigator.language || '').startsWith('fa') ? 'fa' : 'en', person: 'adult', light: 'day', view: 'first', quality: 'auto', speed: 1, map: true };
  try { const kept = JSON.parse(localStorage.getItem(KEEP) || '{}'); for (const k of Object.keys(s)) if (typeof kept[k] === typeof s[k]) s[k] = kept[k]; } catch { /* private window: nothing is kept */ }
  const ok = { lang: ['fa', 'en'], person: ['adult', 'child', 'wheelchair'], light: ['day', 'evening'], view: ['third', 'first'], quality: ['auto', 'low', 'medium', 'high'] };
  for (const [k, v] of Object.entries(ok)) if (!v.includes(s[k])) s[k] = v[0];
  return s;
}

class Walk {
  constructor() {
    this.s = settings(); this.running = false; this.begun = false; this.uiWait = 0; this.stairNote = 0;
    this.ui = new Ui(this.s, {
      start: () => this.start(), pause: () => this.pause(), resume: () => this.resume(), act: () => { this.sim.act(); this.focus(); }, run: (v) => { this.input.touchRun = v; },
      lift: (what) => this.pressLift(what), place: (p) => this.jump(p), setting: (k, v) => this.setting(k, v),
    });
    document.getElementById('test-note').hidden = folder !== 'assets-test';
  }

  async load() {
    const base = new URL(folder + '/', location.href);
    this.ui.progress(0.01);
    const r = await fetch(new URL('walk3d.json', base), { cache: 'no-cache' });
    if (!r.ok) throw Object.assign(new Error(`${r.status} for walk3d.json`), { missing: r.status === 404 });
    const text = await r.text(), version = versionOf(text), at = (file) => `${new URL(file, base).href}?v=${version}`;
    this.data = checkManifest(JSON.parse(text)); this.ui.building(this.data); this.ui.progress(0.03);
    this.sim = new Sim(this.data, planSolids(await fetchBytes(at('collision.glb'))), this.s.person); this.ui.progress(0.08);
    // A phone gives a page far less memory than a computer; after it once ran out, the page keeps to half of that.
    this.small = this.ui.touching; const tight = kept('walk3d-tight') === '1';
    this.renderer = new WebGLRenderer({ canvas: this.ui.canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = CustomToneMapping; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap; this.renderer.info.autoReset = false;
    this.ui.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.running = false; this.dead = true; this.input?.stop(); keep('walk3d-tight', '1'); this.ui.fail(this.small ? 'errorMemory' : 'errorGraphics'); });
    this.finish = new Finish(this.renderer); this.scene = new Scene(); this.building = new Building(this.data, at); this.building.sharpness = this.small ? 2 : Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); this.building.halve = tight; this.scene.add(this.building.root);
    this.light = new Lighting(this.renderer, this.scene, this.building); this.viewer = new Viewer(); this.map = new FloorMap(this.ui.mapCanvas, this.data);
    this.quality = new Quality({ mode: this.s.quality, notch: tight ? 0 : this.small ? 1 : 3, top: tight ? 1 : this.small ? 2 : undefined });
    this.stream = new Stream({ data: this.data, building: this.building, at, budget: (tight ? 130 : this.small ? 260 : 600) * MB, prepare: (part) => this.prepare(part), onError: (e, n) => { if (!this.begun && n > 2) this.stop(e); else if (this.begun) this.ui.note('loadFailed', 4); } });
    this.stream.onShow = () => { this.building.faceMirrors(this.sim.world); this.light.fresh(); this.dirty = true; };
    this.sim.ready = (level) => this.stream.ready(level); if (this.sim.lift) this.sim.lift.ready = this.sim.ready;
    const ray = new Raycaster(); this.sim.sees = (from, dir, far) => { ray.set(new Vector3(...toView(from)), new Vector3(...toView(dir))); ray.far = far; const hit = ray.intersectObject(this.building.root, true)[0]; return hit ? hit.distance : far; };
    const level = this.levelHere(), tell = setInterval(() => this.ui.progress(0.08 + 0.86 * this.stream.share(level)), 120);
    this.stream.want(level); await this.stream.until(level); clearInterval(tell);
    this.ui.progress(0.96); await nextFrame();
    this.input = new Input(this.ui.canvas, this.ui.stick, { pause: () => this.pause(), key: (e) => this.key(e), touch: () => {}, lock: () => this.hintMouse() });
    this.input.speed = this.s.speed; this.viewer.third = this.s.view === 'third'; this.light.set(this.s.light); this.dress();
    addEventListener('resize', () => this.resize()); this.resize();
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.running) this.pause(); });
    this.sim.advance(0.01, {}); this.settle(); this.last = performance.now(); this.ui.progress(1);
    const params = new URLSearchParams(location.search); if (params.has('debug') && params.has('sheet')) { await contactSheet(this, params); return; }
    requestAnimationFrame((t) => this.frame(t));
  }

  stop(e) { if (this.dead) return; console.error(e); this.dead = true; this.ui.fail(e.missing ? 'errorMissing' : 'errorLoad', { x: folder }, e.missing ? '' : String(e.message || e)); }

  levelHere() { return this.sim.rooms.level(this.sim.body.pos[2] + 0.05).id; }

  /** Programs and pictures of a new part go to the graphics chip a little at a time, so that walking does not stutter. */
  async prepare(part) {
    const camera = this.viewer.camera; for (const top of [part.root, part.carNode]) if (top) { this.renderer.setRenderTarget(this.finish.full); const made = this.renderer.compileAsync(top, camera, this.scene); this.renderer.setRenderTarget(null); await made; }
    for (const t of part.textures) if (t.image && !t.userData.sent) { t.userData.sent = true; this.renderer.initTexture(t); if (this.begun) await nextFrame(8); }
  }

  /** The first picture of a place: light and exposure are there at once, without the eye having to get used to it. */
  settle() { this.light.jump = true; this.light.kelvin = null; this.light.fresh(); this.place(0.016); this.light.lampsNow(this.sim, this.quality.now.lamps); for (let i = 0; i < 3; i++) this.light.probe(this.sim, true, this.now.room); this.light.meter(this.sim, true); this.draw(0.016); }

  dress() {
    if (this.figure) { this.scene.remove(this.figure.root); this.figure.dispose(); }
    this.figure = new Figure(this.sim.body.person); this.scene.add(this.figure.root);
  }

  start() { if (!this.sim || this.dead) return; this.begun = true; this.ui.begin(); this.go(); this.tellStep(); }
  go() { this.running = true; this.last = performance.now(); this.input.start(); this.focus(); this.input.catchMouse(); }
  pause() { if (!this.running) return; this.running = false; this.input.stop(); this.ui.openMenu(); }
  resume() { if (this.begun && !this.running && !this.dead) this.go(); }
  tellStep() { if (this.sim.barred) this.ui.note('stepStart', 8, { n: Math.round(this.sim.barred * 100) }); }
  focus() { this.ui.canvas.focus({ preventScroll: true }); }
  hintMouse() { if (this.running && !this.input.locked && !this.ui.touching && this.input.lockRefused) this.ui.note('clickToLook'); }

  async jump(p) {
    const level = this.sim.rooms.level(p.pos[2] + 0.3); this.ui.menu.close();
    if (!this.stream.ready(level.id)) { this.hold = level.id; this.ui.cover(floorLabel(level, this.s.lang)); this.stream.want(level.id); await this.stream.until(level.id); this.hold = null; this.ui.cover(null); }
    if (!this.sim.visit(p)) this.ui.note('noSpace');
    this.settle();
  }
  pressLift(what) { const l = this.sim.lift; if (what === 'open') l.openDoors(); else if (what === 'shut') l.closeDoors(); else l.go(what); this.focus(); }

  setting(k, v) {
    try { localStorage.setItem(KEEP, JSON.stringify(this.s)); } catch { /* nothing is kept */ }
    if (!this.light) return;
    if (k === 'speed') this.input.speed = v;
    if (k === 'view') this.viewer.third = v === 'third';
    if (k === 'light') this.light.set(v);
    if (k === 'quality') { this.quality.setMode(v); this.resize(); }
    if (k === 'person') { this.sim.setPerson(v); this.dress(); if (this.begun) this.tellStep(); }
    if (!this.running) this.dirty = true;
  }

  key(e) {
    if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); this.sim.act(); }
    else if (e.code === 'KeyV') this.ui.choose('view', this.s.view === 'third' ? 'first' : 'third');
    else if (e.code === 'KeyL') this.ui.choose('light', this.s.light === 'day' ? 'evening' : 'day');
    else if (e.code === 'KeyM') this.ui.choose('map', !this.s.map);
    else if (e.code === 'KeyP') this.pause();
    else if (/^(Digit|Numpad)[0-9]$/.test(e.code) && this.sim.inCar) { const s = this.sim.lift.stops[liftKeys(this.sim.lift.stops, this.data.levels).indexOf(Number(e.code.at(-1)))]; if (s) this.sim.lift.go(s.level); }
  }

  resize() {
    if (!this.renderer) return;
    const q = this.quality.now, w = innerWidth, h = innerHeight, k = Math.min(q.scale * (this.small ? 1.5 : 1), Math.max(this.small ? 1 : 1.5, devicePixelRatio || 1));   // finer than an ordinary screen: smoother edges
    this.renderer.setPixelRatio(k); this.renderer.setSize(w, h, false); this.viewer.resize(w, h); this.light.setShadow(q.shadow); this.dirty = true;
  }

  frame(now) {
    if (this.dead) return;
    requestAnimationFrame((t) => this.frame(t));
    const dt = (now - this.last) / 1000; this.last = now;
    if (!this.running && !this.dirty) return;
    this.step(Math.min(0.1, Math.max(0.001, dt)));
    if (this.running && this.quality.frame(dt)) this.resize();
  }

  step(dt) {
    const { sim } = this; this.dirty = false;
    if (this.running) {
      const i = this.input.read(dt); sim.heading += i.turn[0]; sim.pitch = clamp(sim.pitch + i.turn[1], -1.35, 1.2);
      if (!this.hold) for (const e of sim.advance(dt, i)) if (e.kind === 'respawn') this.ui.note('respawned'); else if (e.kind === 'end') this.ui.note('endOfModel', 4);
      this.stairNote -= dt;
      if (sim.body.person.id === 'wheelchair' && sim.body.blocked > 0.6 && this.stairNote < 0) {
        const h = sim.stepAhead();
        if ((sim.rooms.current || {}).id === 'stair') { this.stairNote = 12; this.ui.note('cannotPass', 5); } else if (h) { this.stairNote = 6; this.ui.note('stepBlocks', 4, { n: Math.round(h * 100) }); }
      }
    }
    this.draw(dt);
  }

  /** Puts everything where it is now, without drawing. */
  place(dt) {
    const { sim, viewer, building, figure } = this, b = sim.body;
    building.move(sim); viewer.update(sim, dt, calm.matches);
    figure.root.position.set(...toView([b.pos[0], b.pos[1], b.seenZ])); figure.root.rotation.y = headingToYaw(viewer.eyes ? sim.heading : sim.facing);
    figure.update(b.speed, b.travelled, dt, calm.matches);
    this.now = sim.rooms.follow([b.pos[0], b.pos[1], b.pos[2]]);
  }

  draw(dt) {
    const { sim, viewer, building, light } = this, q = this.quality.now; this.place(dt); const place = this.now;
    light.update(sim, dt, q.lamps, place); if (!(sim.lift && sim.lift.phase === 'moving' && sim.inCar)) light.probe(sim, false, place.room);
    light.sky.position.copy(viewer.camera.position);
    building.updateMirrors(viewer.camera.position, q.mirror); building.prepareMirrors(viewer.camera);
    this.renderer.info.reset(); this.finish.render(this.scene, viewer.camera, q, light.finish());
    this.uiWait -= dt;
    if (this.uiWait <= 0 || place.changed) {
      this.uiWait = 0.12;
      const lift = sim.lift, going = lift && (sim.inCar || lift.waiting) ? (lift.phase === 'moving' || lift.waiting ? lift.level : lift.queue.length ? lift.stops[lift.queue[0]].level : null) : null, slow = this.hold ? null : sim.waiting || (lift && lift.waiting && sim.inCar ? lift.level : null);
      if (!this.hold) this.stream.want(this.levelHere(), going);
      this.ui.busy(slow ? floorLabel(this.data.levels.find((l) => l.id === slow), this.s.lang) : null, slow ? this.stream.share(slow) : 0);
      this.ui.tell({ place, action: this.running ? sim.action() : null, lift: sim.lift, inCar: sim.inCar, held: !!sim.lift && sim.inCar && sim.lift.heldBy(sim.person) });
      if (this.s.map) this.map.draw(sim, place.level.id, place.room, ...(innerWidth < 620 ? [92, 128] : [150, 210]));
    }
  }
}

const nextFrame = (ms = 30) => new Promise((r) => { setTimeout(r, ms); });
function kept(k) { try { return localStorage.getItem(k); } catch { return null; } }
function keep(k, v) { try { localStorage.setItem(k, v); } catch { /* nothing is kept */ } }

if (!window.walkStopped) {
  const walk = new Walk();
  walk.load().catch((e) => walk.stop(e));
  if (query.has('debug')) window.walk = walk;      // for the checks: the page's own objects
}
