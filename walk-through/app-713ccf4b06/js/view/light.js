// Day and evening light, and the development of the picture. Everything is in the scene's own units, as the light maps
// are: by day the maps carry the light of the rooms, in the evening the nearest lamps do. A probe looks round from the
// person's eyes now and then: metal reflects what it saw, moving things are lit by it, and the exposure is metered from it.
import { BackSide, Color, CubeCamera, DataUtils, DirectionalLight, Group, HalfFloatType, HemisphereLight, LinearFilter, Mesh, PMREMGenerator, PointLight, ShaderMaterial, SphereGeometry, Vector3, WebGLCubeRenderTarget } from 'three';
import { clamp, ease, toView } from '../core/coords.js';
import { levelBounds } from '../core/rooms.js';
import { throwOf } from '../core/surface.js';
import { exposureFor, hasMaps, mapCurve, meterStops, packTone } from '../core/tone.js';
import { FIGURE_LAYER } from './figure.js';
import { LAMPS } from './building.js';

// Towards the sun on the plan: 15 October, 15:00, from over the yard, as in the light maps.
const SUN = [-0.25, 0.85, 0.465];
const MOOD = {
  // map: how much of the day's light maps stays, and its colour; key, base, down, up: the still presets' metering
  day: { high: [0.036, 0.098, 0.31], low: [0.25, 0.36, 0.52], glow: [2.2, 1.75, 1.15], cloud: [0.80, 0.79, 0.78], map: [1, 1, 1], live: 0, lamps: 0, lit: 1, sunPower: 1.6, hemi: 0.6, key: 0.22, base: 2.2, down: 2.0, up: 3.4, bright: 26, white: 5100 },
  evening: { high: [0.0055, 0.0085, 0.0165], low: [0.032, 0.036, 0.048], glow: [0.10, 0.055, 0.03], cloud: [0.018, 0.022, 0.036], map: [0.023, 0.028, 0.040], live: 1, lamps: 1, lit: 9, sunPower: 0.02, hemi: 0.03, key: 0.14, base: 1.6, down: 2.0, up: 3.2, bright: 8, white: 5600 },
};
// bright: what the brightest 2 % may reach. Indoors more than a still allows: one looks at the room and lets the window burn.
const OUTSIDE = { day: { key: 0.2, down: 2.6, up: 1.2, bright: 4 }, evening: { key: 0.055, base: 2.2, down: 2.5, up: 1.6, bright: 6 } };
// Stops above the export's own exposure, chosen by eye on 23 Dec: at the export's setting cream walls looked khaki on a screen.
const LIFT = { inside: 0.8, outside: 0.5 };
const LAMP_REACH = 7, PROBE = 128, PROBE_STEP = 2.2;
const LUM = [0.2126, 0.7152, 0.0722];

// The sky: deeper blue overhead, haze at the horizon, a bright halo round the sun, thin drifting-looking clouds; stars at night.
const SKY = {
  vertex: 'varying vec3 dir; void main(){ dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragment: `uniform vec3 high; uniform vec3 low; uniform vec3 glow; uniform vec3 cloud; uniform vec3 sun; uniform float night; uniform vec2 curve; varying vec3 dir;
float spot(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(spot(i), spot(i + vec2(1, 0)), f.x), mix(spot(i + vec2(0, 1)), spot(i + vec2(1, 1)), f.x), f.y); }
float billow(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * soft(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(dir); float h = max(d.y, 0.0), near = max(dot(d, sun), 0.0);
  vec3 c = mix(low, high, pow(smoothstep(0.0, 0.75, h), 0.55));
  c += glow * (0.10 * pow(near, 5.0) + 0.5 * pow(near, 60.0) + (1.0 - night) * 9.0 * smoothstep(0.9994, 0.9998, near));
  vec2 p = d.xz / (h + 0.22); float veil = smoothstep(0.50, 0.86, billow(p * vec2(1.1, 2.1) + 3.7)) * smoothstep(0.02, 0.22, h);
  c = mix(c, cloud * (0.85 + 0.35 * pow(near, 3.0)), veil * 0.6);
  vec2 q = d.xz / (h + 0.4) * 70.0; float star = spot(floor(q)); c += night * step(0.985, star) * smoothstep(0.35, 0.05, length(fract(q) - 0.5)) * smoothstep(0.1, 0.5, h) * 0.05 * star;
  float light = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5); if (night < 0.5) c *= curve.x * pow(light, curve.y - 1.0);
  gl_FragColor = vec4(c, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` };

export class Lighting {
  constructor(renderer, scene, building) {
    this.renderer = renderer; this.scene = scene; this.building = building; this.group = new Group(); scene.add(this.group);
    const given = building.data.light, day = (building.baked && given.day) || {};   // the export's exposure belongs to its light maps
    this.mood = { day: { ...MOOD.day, base: day.exposure_ev_inside ?? MOOD.day.base, white: day.white_k ?? MOOD.day.white }, evening: { ...MOOD.evening, } };
    // Maps drawn as an adapted eye sees them bring their own exposure; it follows a room only a little, so that a dim room stays dimmer.
    this.curve = mapCurve(day, building.baked); this.shown = (l) => this.curve.gain * l ** this.curve.power; this.open = { day: OUTSIDE.day, evening: OUTSIDE.evening };
    if (this.curve.power !== 1) { Object.assign(this.mood.day, { key: 0.385, base: this.mood.day.base + LIFT.inside, down: 2, up: 0.8, bright: 60 }); this.open.day = { ...OUTSIDE.day, key: 0.28, base: (day.exposure_ev_outside ?? 2.8) + LIFT.outside, down: 1, up: 0.8 }; }
    if (!building.baked) { this.mood.day.white = 6500; scene.environmentIntensity = 0.35; }   // plain live light, not the light maps' sun
    this.toSun = new Vector3(...toView(SUN)).normalize(); this.baked = building.baked;
    this.day = new DirectionalLight(0xffe6c4, 0); this.day.shadow.bias = -0.0006; this.day.shadow.normalBias = 0.02; this.day.shadow.radius = 2.2; this.inSun = 0;
    this.hemi = new HemisphereLight(0xffffff, 0xffffff, 1); this.sun = new DirectionalLight(0xffffff, 1); this.group.add(this.hemi, this.sun, this.sun.target, this.day, this.day.target);
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.025; this.sun.shadow.radius = 3;
    const c = this.sun.shadow.camera, half = this.baked ? 1.8 : 9; c.left = c.bottom = -half; c.right = c.top = half; c.near = 0.1; c.far = this.baked ? 6 : 40;
    const e = this.day.shadow.camera; e.left = e.bottom = -2.6; e.right = e.top = 2.6; e.near = 0.1; e.far = 12;
    this.lamps = Array.from({ length: LAMPS }, () => { const l = new PointLight(0xffc98a, 0, LAMP_REACH, 2); this.group.add(l); return l; });
    this.sky = new Mesh(new SphereGeometry(180, 48, 24), new ShaderMaterial({ side: BackSide, depthWrite: false, toneMapped: true, uniforms: { high: { value: new Color() }, low: { value: new Color() }, glow: { value: new Color() }, cloud: { value: new Color() }, sun: { value: this.toSun }, night: { value: 0 }, curve: { value: [this.curve.gain, this.curve.power] } }, vertexShader: SKY.vertex, fragmentShader: SKY.fragment }));
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; scene.add(this.sky);
    this.dark = new Set((building.data.rooms || []).filter((r) => r.dark || r.daylight === false).map((r) => r.level + '|' + r.id));
    // The probe: one side a frame, so that no frame is long.
    this.cube = new WebGLCubeRenderTarget(PROBE, { type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter }); this.eye = new CubeCamera(0.12, 200, this.cube); this.eye.coordinateSystem = null;
    this.pmrem = new PMREMGenerator(renderer); this.side = -1; this.seenFrom = null; this.samples = []; this.ambient = 0.2; this.stops = null; this.kelvin = null; this.wait = 0; this.meterWait = 0;
    this.set('day'); this.setShadow(1024);
  }

  /** What the last hand on the picture needs to know of the light: the colour far things fade to, and how much brightness spills. */
  finish() { return this.name === 'day' ? { haze: [0.80, 0.86, 0.92, 0.9], glow: 0.35 } : { haze: [0.10, 0.13, 0.20, 0.8], glow: 0.9 }; }

  setShadow(size) {
    const on = size > 0;
    if (this.sun.castShadow !== on) this.sun.castShadow = on;
    this.day.castShadow = this.baked && size >= 1024; this.day.shadow.mapSize.set(1024, 1024);
    if (on && this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
  }

  set(name) {
    this.name = name; const m = this.mood[name];
    const u = this.sky.material.uniforms; for (const k of ['high', 'low', 'glow', 'cloud']) u[k].value.setRGB(...m[k]); u.night.value = m.live;
    this.hemi.color.setRGB(0.9, 0.95, 1); this.hemi.groundColor.setRGB(0.8, 0.74, 0.66); this.hemi.intensity = this.baked ? 0 : m.hemi;
    this.sun.color.setRGB(1, 0.92, 0.8);
    this.building.live.value = m.live; this.building.tint.value = m.map;
    if (this.env) { const r = this.renderer, was = r.getRenderTarget(), c = new Color(); r.getClearColor(c); const a = r.getClearAlpha(); r.setRenderTarget(this.env); r.setClearColor(0, 1); r.clear(); r.setClearColor(c, a); r.setRenderTarget(was); }                               // what the probe saw in the other light must not live on in its next picture
    this.fresh();
  }

  /** New parts, or another light: their glow follows, and the probe looks again at once. */
  fresh() { for (const k of this.building.each('glow')) k.emissiveIntensity = k.userData.glowBase * this.mood[this.name].lit; this.look = 3; this.seenFrom = null; }

  /** The probe: six small pictures from the eyes. all: in one go (the first picture, a jump), else one side a frame. */
  probe(sim, all = false, room = null) {
    const p = sim.body.pos, at = [p[0], p[1], p[2] + sim.body.person.eye], moved = !this.seenFrom || Math.hypot(...at.map((v, i) => v - this.seenFrom[i])) > PROBE_STEP || (room !== this.probed && Math.hypot(...at.map((v, i) => v - this.seenFrom[i])) > 0.35);
    if (this.side < 0 && !moved && !(this.look > 0)) return;
    const { renderer, eye, cube } = this;
    if (this.side < 0) { this.side = 0; this.seenFrom = at; this.probed = room; eye.position.set(...toView(at)); eye.updateMatrixWorld(true); if (this.look > 0) this.look--; if (eye.coordinateSystem !== renderer.coordinateSystem) { eye.coordinateSystem = renderer.coordinateSystem; eye.updateCoordinateSystem(); } for (const c of eye.children) c.layers.disable(FIGURE_LAYER); }
    const was = renderer.getRenderTarget(), shade = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    for (const m of this.building.each('mirrors')) if (m.live) m.live.visible = false;
    const skyAt = this.sky.position.clone(); this.sky.position.copy(eye.position);
    do { renderer.setRenderTarget(cube, this.side); renderer.clear(); renderer.render(this.scene, eye.children[this.side]); this.side++; } while (all && this.side < 6);
    this.sky.position.copy(skyAt); renderer.setRenderTarget(was); renderer.shadowMap.autoUpdate = shade;
    if (this.side < 6) return;
    this.side = -1; this.env = this.pmrem.fromCubemap(cube.texture, this.env || null); this.scene.environment = this.env.texture;
    this.boxFor(at, this.probed); this.read(all);
  }

  /** The walls reflections are followed to: those of the room the probe looked round in. */
  boxFor(at, room) {
    const b = this.building.room, q = room && room.rects.find((r) => at[0] > r[0] && at[0] < r[2] && at[1] > r[1] && at[1] < r[3]), lv = room && this.building.data.levels.find((l) => l.id === room.level);
    if (!q || /outdoor|green/.test(room.kind || '')) { b.roomLow.value.setScalar(1e4); b.roomHigh.value.setScalar(-1e4); this.fence(null); return; }
    this.fence(lv);
    b.roomLow.value.set(q[0], lv.elev, q[1]); b.roomHigh.value.set(q[2], lv.elev + (lv.clear || 2.6), q[3]); b.roomEye.value.set(at[0], at[2], at[1]);
  }

  /** As far as lamps reach: the inside of this storey, or anywhere for somebody out of doors. */
  fence(lv) { this.reach(lv, this.building.room.fenceLow.value, this.building.room.fenceHigh.value); }

  reach(lv, low, high) {
    const q = lv && levelBounds(this.building.data.rooms.filter((r) => !/outdoor|green/.test(r.kind || '')), lv.id);
    if (!q) { low.setScalar(-1e4); high.setScalar(1e4); return; }
    low.set(q[0] - 0.12, lv.elev - 0.1, q[1] - 0.12); high.set(q[2] + 0.12, lv.elev + (lv.clear || 2.6) + 0.1, q[3] + 0.12);
  }

  /** Reads the probe back as brightness samples with their directions. */
  read(now) {
    const { renderer, cube } = this, stamp = (this.stamp = (this.stamp || 0) + 1), faces = [];
    const take = (buf, s) => { faces[s] = buf; if (faces.filter(Boolean).length === 6 && stamp === this.stamp) this.sample(faces); };
    for (let s = 0; s < 6; s++) { const buf = new Uint16Array(PROBE * PROBE * 4); if (now) { renderer.readRenderTargetPixels(cube, 0, 0, PROBE, PROBE, buf, s); take(buf, s); } else renderer.readRenderTargetPixelsAsync(cube, 0, 0, PROBE, PROBE, buf, s).then(() => take(buf, s)).catch(() => {}); }
  }

  /** Whether the probe saw the sun itself, and not a wall, a floor or a ceiling in front of it. */
  sunSeen(faces) {
    let best = 0, at = 0, u = 0, v = 0;
    this.eye.children.forEach((cam, s) => {
      const d = this.toSun.clone().applyQuaternion(cam.quaternion.clone().invert()); if (d.z >= 0 || -d.z / d.length() < best) return;
      best = -d.z / d.length(); at = s; const turn = cam.projectionMatrix.elements[0] < 0 ? -1 : 1; u = (turn * d.x) / -d.z; v = (turn * d.y) / -d.z;
    });
    const i0 = Math.round(((u + 1) / 2) * PROBE - 0.5), j0 = Math.round(((v + 1) / 2) * PROBE - 0.5); let top = 0;
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) if (i >= 0 && j >= 0 && i < PROBE && j < PROBE) top = Math.max(top, DataUtils.fromHalfFloat(faces[at][(j * PROBE + i) * 4]));
    return top > this.shown(5);
  }

  sample(faces) {
    this.sunny = this.name === 'day' && this.sunSeen(faces) ? 1 : 0;
    const out = [], dir = new Vector3(), n = 8, hop = PROBE / n; let sum = 0, all = 0;
    faces.forEach((buf, s) => {
      const cam = this.eye.children[s];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        let l = 0; for (let a = 1; a < hop; a += 6) for (let b = 1; b < hop; b += 6) { const k = (Math.floor(j * hop + b) * PROBE + Math.floor(i * hop + a)) * 4; for (let c = 0; c < 3; c++) l += LUM[c] * DataUtils.fromHalfFloat(buf[k + c]); }
        const u = ((i + 0.5) / n) * 2 - 1, v = ((j + 0.5) / n) * 2 - 1, solid = 1 / (1 + u * u + v * v) ** 1.5; l /= 9;
        dir.set(u, v, -1).applyQuaternion(cam.quaternion); if (cam.projectionMatrix.elements[0] < 0) dir.set(-u, -v, -1).applyQuaternion(cam.quaternion);
        dir.normalize(); out.push([l, solid, dir.x, dir.y, dir.z]); sum += l * solid; all += solid;
      }
    });
    this.samples = out; this.ambient = sum / all; if (this.stops === null || this.jump) this.meter(null, true);
  }

  /** Aims the exposure at what is ahead and round about, the way an eye settles; now: without the second it takes. */
  meter(sim, now = false) {
    if (sim) this.facing = [Math.cos(sim.heading), Math.sin(sim.heading)];
    const m = this.mood[this.name], [fx, fz] = this.facing || [1, 0], limits = this.outside ? { ...m, ...this.open[this.name] } : { ...m };
    if (this.plain) Object.assign(limits, { down: 5, bright: 8 });
    const v = this.samples.map(([l, solid, x, y, z]) => [l, solid * (Math.abs(y) < 0.75 ? 1 : 0.3) * (0.15 + Math.max(0, x * fx + z * fz) ** 2)]);
    this.aim = exposureFor(meterStops(v, limits.key, limits.bright), limits); if (now) { this.stops = this.aim; this.jump = false; }
  }

  update(sim, dt, count, place) {
    const [x, y, z] = sim.body.pos, v = this.sun.target.position.set(...toView([x, y, sim.body.seenZ + 0.8])), m = this.mood[this.name], room = place && place.room;
    if (this.baked) this.sun.position.copy(v).add(new Vector3(-0.7, 3.2, 0.9)); // from the ceiling, a little to one side
    else this.sun.position.copy(v).addScaledVector(this.toSun, 18);
    if (this.baked) { // the person stands in the sun or not; their shadow falls only where the map shows sunlight
      this.day.target.position.copy(v); this.day.position.copy(v).addScaledVector(this.toSun, 6);
      this.inSun += (this.sunny - this.inSun) * ease(6, dt); this.day.intensity = this.shown(3) * this.inSun;
    }
    if (this.baked && place && place.level) { // a storey still without maps gets plain live light, as strong as the maps' exposure asks for
      if (place.level.id !== this.storey) { this.storey = place.level.id; this.plain = !hasMaps(this.building.data, this.storey); this.look = 3; this.scene.environmentIntensity = this.plain ? 0.35 : 1; }
      this.hemi.intensity = this.plain ? m.hemi * (this.name === 'day' ? 2 ** (2.2 - m.base) : 1) : 0;
    }
    this.sun.intensity = this.baked ? this.ambient * 1.5 : m.sunPower;
    if (m.lamps > 0 || this.lamps.some((l) => l.intensity > 1e-4)) this.nearLamps(sim, [x, y, z + 1.4], m.lamps, count, dt);
    this.outside = !room || /outdoor|green/.test(room.kind || '');
    this.meterWait -= dt; if (this.meterWait <= 0 && this.samples.length) { this.meterWait = 0.2; this.meter(sim); }
    const lampLit = room && this.name === 'day' && this.dark.has(room.level + '|' + room.id), want = lampLit && this.curve.power === 1 ? 4600 : this.name === 'evening' && this.outside ? 4900 : m.white;
    this.kelvin = this.kelvin === null || this.jump ? want : this.kelvin + (want - this.kelvin) * ease(1.5, dt);
    if (this.stops === null) this.stops = m.base; else if (this.aim !== undefined) this.stops += (this.aim - this.stops) * ease(this.aim < this.stops ? 3 : 1.6, dt);   // to bright light an eye is quicker
    this.renderer.toneMappingExposure = packTone(this.stops, this.kelvin);
  }

  /** The few lamps that light what can be seen: near ones first, those behind a wall much later. */
  nearLamps(sim, eye, power, count, dt, now = false) {
    this.wait -= dt; if (now) { this.wait = 0; for (const s of this.lamps) { s.intensity = 0; s.userData.lamp = null; s.userData.want = 0; } }
    if (this.wait <= 0) {
      this.wait = 0.25;
      const all = this.building.data.lamps.map((l) => {
        const d = [l.pos[0] - eye[0], l.pos[1] - eye[1], l.pos[2] - eye[2]], far = Math.hypot(...d) || 0.01;
        if (far > 14 || Math.abs(d[2]) > 2.6) return null;
        const hidden = sim.world.ray(eye, d.map((k) => k / far), far) < far - 0.25;
        return { l, score: far + (hidden ? 5 : 0) };
      }).filter((a) => a && a.score < 14).sort((a, b) => a.score - b.score).slice(0, count).map((a) => a.l);
      // A lamp that stays keeps its light, so nothing blinks; a new one takes a light that has faded out.
      for (const s of this.lamps) if (!all.includes(s.userData.lamp)) s.userData.want = 0;
      for (const l of all) if (!this.lamps.some((s) => s.userData.lamp === l && s.userData.want > 0)) {
        const s = this.lamps.find((q) => q.userData.lamp === l) || this.lamps.find((q) => q.intensity < 0.02 && !(q.userData.want > 0));
        // Watts as Blender means them: a point lamp's strength is its power over the whole sphere. Ceiling lamps hang a little lower, or they burn a spot into the ceiling.
        if (s) { const i = this.lamps.indexOf(s), room = sim.rooms.holding(l.pos), out = !room || /outdoor|green/.test(room.kind || ''); this.reach(out ? null : this.building.data.levels.find((v) => v.id === room.level), this.building.room.lampLow.value[i], this.building.room.lampHigh.value[i]);
          this.building.room.lampKind.value[i] = throwOf(l.kind); s.userData.lamp = l; s.position.set(...toView(l.pos)); s.position.y -= /down|ceil/.test(l.kind || '') ? 0.4 : 0.05; s.userData.want = clamp(l.watts || 40, 4, 90) / (4 * Math.PI); s.color.setRGB(...(Array.isArray(l.color) ? l.color : [1, 0.79, 0.54])); }
      }
    }
    for (const s of this.lamps) s.intensity += ((s.userData.want || 0) * power - s.intensity) * (now ? 1 : ease(5, dt));
  }

  /** After a jump to another place its lamps burn at once; a walker's fade in and out. */
  lampsNow(sim, count) { const [x, y, z] = sim.body.pos; this.nearLamps(sim, [x, y, z + 1.4], this.mood[this.name].lamps, count, 0.016, true); }
}
