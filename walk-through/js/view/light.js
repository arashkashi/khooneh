// Day and evening light. Where the export brings light maps they carry the light of the rooms, and the live lights only
// shape the person and the moving parts; without them a sun, a sky and the nearest lamps do the work.
import { BackSide, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, PMREMGenerator, PointLight, Scene, ShaderMaterial, SphereGeometry, PlaneGeometry, Vector3 } from 'three';
import { toView } from '../core/coords.js';
import { clamp, ease } from '../core/coords.js';

// 15 October, 16:00, the project's one fixed light: low sun from the yard side. Plan direction towards the sun, taken
// from the street face looking north-east; walk3d.json's light.day.sun overrides it.
const SUN = [-0.33, 0.86, 0.40];
const MOOD = {
  day: { sky: 0xbfd6e6, low: 0xe9e6dc, sun: 0xffe7c4, sunPower: 3.4, hemi: 1.9, ground: 0xcbbfae, env: 0.55, lamps: 0.0, exposure: 1.0, map: 1.0, tint: 0xffffff, fill: 0.9, glow: 0.35 },
  evening: { sky: 0x24344f, low: 0x8a6b5e, sun: 0x9fb4dd, sunPower: 0.12, hemi: 0.45, ground: 0x4a3c33, env: 0.22, lamps: 1.0, exposure: 1.12, map: 0.34, tint: 0xffd2a0, fill: 0.35, glow: 1.6 },
};
const LAMPS = 6, LAMP_REACH = 7;

export class Lighting {
  constructor(renderer, scene, building) {
    this.renderer = renderer; this.scene = scene; this.building = building; this.group = new Group(); scene.add(this.group);
    const given = building.data.light;
    this.mood = { day: { ...MOOD.day, ...pick(given.day) }, evening: { ...MOOD.evening, ...pick(given.evening) } };
    const s = (given.day || {}).sun; this.toSun = new Vector3(...toView(Array.isArray(s) && s.length === 3 ? s : SUN)).normalize();
    this.baked = building.baked;
    this.hemi = new HemisphereLight(0xffffff, 0xffffff, 1); this.sun = new DirectionalLight(0xffffff, 1); this.group.add(this.hemi, this.sun, this.sun.target);
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.025; this.sun.shadow.radius = 3;
    const c = this.sun.shadow.camera, half = this.baked ? 1.8 : 9; c.left = c.bottom = -half; c.right = c.top = half; c.near = 0.1; c.far = this.baked ? 6 : 40;
    this.lamps = Array.from({ length: LAMPS }, () => { const l = new PointLight(0xffc98a, 0, LAMP_REACH, 1.6); this.group.add(l); return l; });
    this.sky = new Mesh(new SphereGeometry(180, 32, 16), new ShaderMaterial({ side: BackSide, depthWrite: false, toneMapped: true, uniforms: { high: { value: new Color() }, low: { value: new Color() } },
      vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 high; uniform vec3 low; varying float h; void main(){ gl_FragColor = vec4(mix(low, high, smoothstep(-0.05, 0.55, h)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; scene.add(this.sky);
    this.env = this.makeEnvironment(); this.set('day'); this.setShadow(1024);
    if (this.baked) this.keepShadowsToThePerson();
  }

  /** A small made-up room to reflect: bright ceiling and one bright side. Gives metal, glass and skin something to show. */
  makeEnvironment() {
    const room = new Scene(), gen = new PMREMGenerator(this.renderer);
    const wall = new Mesh(new SphereGeometry(10, 24, 16), new MeshBasicMaterial({ color: 0x9a948a, side: BackSide })); room.add(wall);
    const panel = (w, h, x, y, z, power) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(power, power * 0.97, power * 0.92) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
    panel(9, 9, 0, 8, 0, 2.6); panel(5, 6, 3, 2, 8, 4.0); panel(5, 5, -8, 1, -3, 1.4);
    const floor = new Mesh(new PlaneGeometry(18, 18), new MeshBasicMaterial({ color: 0x5d5044 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -5; room.add(floor);
    const t = gen.fromScene(room, 0.04).texture; gen.dispose(); return t;
  }

  keepShadowsToThePerson() {
    // The rooms' own shadows are in the light maps already; only the person and the doors throw live ones.
    const doors = new Set([...this.building.doors.values()].flatMap((g) => { const all = []; g.traverse((o) => all.push(o)); return all; }));
    this.building.root.traverse((o) => { if (o.isMesh) o.castShadow = doors.has(o) && o.castShadow; });
  }

  setShadow(size) {
    const on = size > 0;
    if (this.sun.castShadow !== on) this.sun.castShadow = on;
    if (on && this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
  }

  set(name) {
    this.name = name; const m = this.mood[name];
    this.sky.material.uniforms.high.value.set(m.sky); this.sky.material.uniforms.low.value.set(m.low);
    this.hemi.color.set(m.sky).lerp(new Color(0xffffff), 0.45); this.hemi.groundColor.set(m.ground); this.hemi.intensity = this.baked ? m.hemi * 0.22 : m.hemi;
    this.sun.color.set(this.baked ? m.tint : m.sun); this.sun.intensity = this.baked ? m.fill : m.sunPower;
    this.building.live.value = m.lamps > 0 ? 1 : 0;
    this.renderer.toneMappingExposure = m.exposure;
    for (const k of this.building.materials) if ('envMap' in k) { k.envMap = this.env; k.envMapIntensity = m.env * (k.lightMap ? 0.35 : 1); k.needsUpdate = true; }
    for (const k of this.building.glow) k.emissiveIntensity = k.userData.glowBase * m.glow;
    if (this.figure) this.dress(this.figure);
  }

  /** How much the eye opens: rooms are far darker than the street, so the light maps are lifted more indoors. The
   *  export gives both as photographic stops; the change takes about a second, as it does for real eyes. */
  adapt(outside, dt) {
    if (!this.baked) return;
    const day = this.building.data.light.day || {}, stops = outside ? day.exposure_ev_outside ?? 0 : day.exposure_ev_inside ?? 0;   // the maps are the day's, so the evening uses the day's stops and dims by its own `map`
    this.gain = this.gain === undefined ? stops : this.gain + (stops - this.gain) * ease(2.2, dt);
    const k = 2 ** this.gain * this.mood[this.name].map * Math.PI;
    if (k !== this.lastGain) { this.lastGain = k; for (const m of this.building.lit) m.lightMapIntensity = k * m.userData.lightBase; }
  }

  dress(figure) {
    this.figure = figure;
    figure.root.traverse((o) => { if (o.isMesh && 'envMapIntensity' in o.material) { o.material.envMap = this.env; o.material.envMapIntensity = this.mood[this.name].env * (this.baked ? 1.5 : 1); o.material.needsUpdate = true; } });
  }

  update(sim, dt, count) {
    const [x, y, z] = sim.body.pos, v = this.sun.target.position.set(...toView([x, y, sim.body.seenZ + 0.8]));
    if (this.baked) this.sun.position.copy(v).add(new Vector3(-0.7, 3.2, 0.9)); // from the ceiling, a little to one side
    else this.sun.position.copy(v).addScaledVector(this.toSun, 18);
    const m = this.mood[this.name];
    if (m.lamps > 0 || this.lamps.some((l) => l.intensity > 0.01)) this.nearLamps(sim, [x, y, z + 1.4], m.lamps, count, dt);
  }

  /** The few lamps that light what can be seen: near ones first, those behind a wall much later. */
  nearLamps(sim, eye, power, count, dt) {
    this.wait = (this.wait || 0) - dt;
    if (this.wait <= 0) {
      this.wait = 0.25;
      const all = this.building.data.lamps.map((l) => {
        const d = [l.pos[0] - eye[0], l.pos[1] - eye[1], l.pos[2] - eye[2]], far = Math.hypot(...d) || 0.01, hidden = sim.world.ray(eye, d.map((k) => k / far), far) < far - 0.25;
        return { l, score: far + (hidden ? 5 : 0) + (Math.abs(d[2]) > 2.4 ? 20 : 0) };
      }).filter((a) => a.score < 14).sort((a, b) => a.score - b.score).slice(0, count).map((a) => a.l);
      // A lamp that stays keeps its light, so nothing blinks; a new one takes a light that has faded out.
      for (const s of this.lamps) if (!all.includes(s.userData.lamp)) s.userData.want = 0;
      for (const l of all) if (!this.lamps.some((s) => s.userData.lamp === l && s.userData.want > 0)) {
        const s = this.lamps.find((q) => q.userData.lamp === l) || this.lamps.find((q) => q.intensity < 0.05 && !(q.userData.want > 0));
        if (s) { s.userData.lamp = l; s.position.set(...toView(l.pos)); s.position.y -= 0.08; s.userData.want = clamp(l.watts ? l.watts / 25 : 1, 0.25, 2); s.color.setRGB(...(Array.isArray(l.color) ? l.color : [1, 0.79, 0.54])); }
      }
    }
    for (const s of this.lamps) s.intensity += ((s.userData.want || 0) * power * 5.5 * (this.baked ? 0.6 : 1) - s.intensity) * ease(5, dt);
  }
}

function pick(o) { const out = {}; for (const k of Object.keys(MOOD.day)) if (o && typeof o[k] === typeof MOOD.day[k]) out[k] = o[k]; return out; }
