// Puts the walk together: loads the building, then each frame reads the input, moves the person and draws the picture.
import { NeutralToneMapping, PCFShadowMap, Scene, WebGLRenderer } from 'three';
import { Sim } from './core/sim.js';
import { checkManifest } from './core/manifest.js';
import { planTriangles } from './core/glb.js';
import { clamp, headingToYaw, toView } from './core/coords.js';
import { Quality } from './core/quality.js';
import { Building } from './view/building.js';
import { Lighting } from './view/light.js';
import { Viewer } from './view/camera.js';
import { Figure } from './view/figure.js';
import { Input } from './view/input.js';
import { FloorMap } from './view/map.js';
import { Ui } from './view/ui.js';

const query = new URLSearchParams(location.search), KEEP = 'walk3d';
const folder = /^assets(-[a-z0-9]+)?$/.test(query.get('assets') || '') ? query.get('assets') : 'assets';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const WEIGHT = { 'collision.glb': 0.1, 'scene.glb': 0.8 };          // shares of the progress bar

function settings() {
  const s = { lang: (navigator.language || '').startsWith('fa') ? 'fa' : 'en', person: 'adult', light: 'day', view: 'first', quality: 'auto', speed: 1, map: true };
  try { const kept = JSON.parse(localStorage.getItem(KEEP) || '{}'); for (const k of Object.keys(s)) if (typeof kept[k] === typeof s[k]) s[k] = kept[k]; } catch { /* private window: nothing is kept */ }
  const ok = { lang: ['fa', 'en'], person: ['adult', 'child', 'wheelchair'], light: ['day', 'evening'], view: ['third', 'first'], quality: ['auto', 'low', 'medium', 'high'] };
  for (const [k, v] of Object.entries(ok)) if (!v.includes(s[k])) s[k] = v[0];
  return s;
}

async function fetchBytes(url, onShare) {
  const r = await fetch(url);
  if (!r.ok) throw Object.assign(new Error(`${r.status} for ${url.pathname}`), { missing: r.status === 404 });
  const total = r.headers.get('content-encoding') ? 0 : Number(r.headers.get('content-length')) || 0;   // a compressed answer announces its packed size
  if (!r.body || !total) { const b = await r.arrayBuffer(); onShare(1); return b; }
  const out = new Uint8Array(total), reader = r.body.getReader(); let at = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; if (at + value.length > total) throw new Error('more bytes than announced: ' + url.pathname); out.set(value, at); at += value.length; onShare(at / total); }
  if (at !== total) throw new Error('the file was cut short: ' + url.pathname);
  return out.buffer;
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
    const base = new URL(folder + '/', location.href), got = {};
    const tell = (name, share) => { got[name] = share; this.ui.progress(0.02 + 0.88 * Object.entries(WEIGHT).reduce((a, [k, w]) => a + w * (got[k] || 0), 0.1)); };
    this.ui.progress(0.01);
    const r = await fetch(new URL('walk3d.json', base));
    if (!r.ok) throw Object.assign(new Error(`${r.status} for walk3d.json`), { missing: r.status === 404 });
    this.data = checkManifest(await r.json()); this.ui.building(this.data);
    const [scene, solid] = await Promise.all(['scene.glb', 'collision.glb'].map((n) => fetchBytes(new URL(n, base), (v) => tell(n, v))));
    this.ui.progress(0.92); await nextFrame();
    this.sim = new Sim(this.data, planTriangles(solid), this.s.person);
    this.renderer = new WebGLRenderer({ canvas: this.ui.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NeutralToneMapping; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap; this.renderer.info.autoReset = false;
    this.ui.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.running = false; this.dead = true; this.input.stop(); this.ui.fail('errorGraphics'); });
    this.scene = new Scene(); this.building = await new Building(this.data, base.href).load(scene); this.scene.add(this.building.root); this.building.faceMirrors(this.sim.world);
    this.ui.progress(0.96); await nextFrame();
    this.light = new Lighting(this.renderer, this.scene, this.building); this.viewer = new Viewer(); this.map = new FloorMap(this.ui.mapCanvas, this.data);
    this.quality = new Quality({ mode: this.s.quality, notch: this.ui.touching ? 1 : 3 });
    this.input = new Input(this.ui.canvas, this.ui.stick, { pause: () => this.pause(), key: (e) => this.key(e), touch: () => {}, lock: () => this.hintMouse() });
    this.input.speed = this.s.speed; this.viewer.third = this.s.view === 'third'; this.light.set(this.s.light); this.dress();
    addEventListener('resize', () => this.resize()); this.resize();
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.running) this.pause(); });
    this.sim.advance(0.01, {}); this.draw(0.016); this.last = performance.now(); this.ui.progress(1);
    requestAnimationFrame((t) => this.frame(t));
  }

  dress() {
    if (this.figure) { this.scene.remove(this.figure.root); this.figure.dispose(); }
    this.figure = new Figure(this.sim.body.person); this.scene.add(this.figure.root); this.light.dress(this.figure);
  }

  start() { if (!this.sim || this.dead) return; this.begun = true; this.ui.begin(); this.go(); this.tellStep(); }
  go() { this.running = true; this.last = performance.now(); this.input.start(); this.focus(); this.input.catchMouse(); }
  pause() { if (!this.running) return; this.running = false; this.input.stop(); this.ui.openMenu(); }
  resume() { if (this.begun && !this.running && !this.dead) this.go(); }
  tellStep() { if (this.sim.barred) this.ui.note('stepStart', 8, { n: Math.round(this.sim.barred * 100) }); }
  focus() { this.ui.canvas.focus({ preventScroll: true }); }
  hintMouse() { if (this.running && !this.input.locked && !this.ui.touching && this.input.lockRefused) this.ui.note('clickToLook'); }

  jump(p) { if (!this.sim.goTo(p)) this.ui.note('noSpace'); this.ui.menu.close(); }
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
    else if (/^(Digit|Numpad)[1-9]$/.test(e.code) && this.sim.inCar) { const s = this.sim.lift.stops[Number(e.code.at(-1)) - 1]; if (s) this.sim.lift.go(s.level); }
  }

  resize() {
    if (!this.renderer) return;
    const q = this.quality.now, w = innerWidth, h = innerHeight, k = Math.min(q.scale, Math.max(1, devicePixelRatio || 1));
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
      for (const e of sim.advance(dt, i)) if (e.kind === 'respawn') this.ui.note('respawned');
      this.stairNote -= dt;
      if (sim.body.person.id === 'wheelchair' && sim.body.blocked > 0.6 && this.stairNote < 0) {
        const h = sim.stepAhead();
        if ((sim.rooms.current || {}).id === 'stair') { this.stairNote = 12; this.ui.note('cannotPass', 5); } else if (h) { this.stairNote = 6; this.ui.note('stepBlocks', 4, { n: Math.round(h * 100) }); }
      }
    }
    this.draw(dt);
  }

  draw(dt) {
    const { sim, viewer, building, figure, light } = this, b = sim.body, q = this.quality.now;
    building.move(sim); viewer.update(sim, dt, calm.matches);
    figure.root.position.set(...toView([b.pos[0], b.pos[1], b.seenZ])); figure.root.rotation.y = headingToYaw(viewer.eyes ? sim.heading : sim.facing);
    figure.update(b.speed, b.travelled, dt, calm.matches);
    light.update(sim, dt, q.lamps); light.sky.position.copy(viewer.camera.position);
    building.updateMirrors(viewer.camera.position, q.mirror); building.prepareMirrors(viewer.camera);
    const place = sim.rooms.follow([b.pos[0], b.pos[1], b.pos[2]]); light.adapt(!place.room || place.room.kind === 'outdoor', dt);
    this.renderer.info.reset(); this.renderer.render(this.scene, viewer.camera);
    this.uiWait -= dt;
    if (this.uiWait <= 0 || place.changed) {
      this.uiWait = 0.12; this.ui.tell({ place, action: this.running ? sim.action() : null, lift: sim.lift, inCar: sim.inCar, held: !!sim.lift && sim.inCar && sim.lift.heldBy(sim.person) });
      if (this.s.map) this.map.draw(sim, place.level.id, place.room, ...(innerWidth < 620 ? [92, 128] : [150, 210]));
    }
  }
}

const nextFrame = () => new Promise((r) => { setTimeout(r, 30); });

if (!window.walkStopped) {
  const walk = new Walk();
  walk.load().catch((e) => { console.error(e); walk.dead = true; walk.ui.fail(e.missing ? 'errorMissing' : 'errorLoad', { x: folder }, e.missing ? '' : String(e.message || e)); });
  if (query.has('debug')) window.walk = walk;      // for the checks: the page's own objects
}
