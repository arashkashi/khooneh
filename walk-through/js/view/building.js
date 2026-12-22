// The drawn building: loads scene.glb, puts the light maps on, turns glass and mirrors into cheap versions, and moves
// the doors and the lift to where core/ says they are.
import { Box3, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { toPlan, toView } from '../core/coords.js';

const nameOf = (o) => o.userData.name || o.name;   // the loader strips ":" and "." from o.name and keeps the original here
const isGlass = (m) => /^(glass|water)\b/i.test(m.name) || (m.transmission || 0) > 0.3 || (m.transparent && m.opacity < 0.5);
const isMirror = (m) => /mirror|آینه/i.test(m.name);
const MIRROR_NEAR = 5;

export class Building {
  constructor(data, base) {
    this.data = data; this.base = base; this.root = new Group(); this.root.name = 'building';
    this.nodes = new Map(); this.doors = new Map(); this.leaves = []; this.lit = []; this.plain = []; this.mirrors = []; this.glow = []; this.live = { value: 0 };
  }

  async load(bytes, onStep = () => {}) {
    const gltf = await new GLTFLoader().parseAsync(bytes, this.base);
    this.root.add(gltf.scene); gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => { const n = nameOf(o); if (n && !this.nodes.has(n)) this.nodes.set(n, o); });
    onStep();
    this.bindDoors(); this.bindLift();
    await this.bindLightmaps();
    this.simplify();
    return this;
  }

  bindDoors() {
    for (const d of this.data.doors) {
      const node = this.nodes.get(d.node);
      if (!node) { console.warn('walk3d: no drawn door for', d.node); continue; }
      const pivot = new Group(); pivot.position.set(...toView(d.hinge)); this.root.add(pivot); pivot.updateMatrixWorld(true);
      pivot.attach(node); this.doors.set(d.id, pivot);
    }
  }

  bindLift() {
    const lift = this.data.lift;
    if (!lift) return;
    this.car = new Group(); this.car.name = 'car'; this.root.add(this.car);
    const node = this.nodes.get('lift:car');
    if (node) this.car.attach(node); else console.warn('walk3d: no drawn lift car');
    const side = lift.door_side || 'x0', along = side[0] === 'x' ? 1 : 0, mid = (lift.car_box[0][along] + lift.car_box[1][along]) / 2;
    for (const [name, o] of this.nodes) {
      const m = /^lift:([^:]+):leaf:([^:]+)$/.exec(name);
      if (!m) continue;
      const box = new Box3().setFromObject(o), c = toPlan(box.getCenter(new Vector3()).toArray()), size = toPlan(box.getSize(new Vector3()).toArray());
      if (m[1] === 'car') this.car.attach(o); else this.root.attach(o);
      let way = travelOf(lift.leaf_travel, name, m[1], m[2]);
      if (typeof way === 'number') { const w = [0, 0, 0]; w[along] = way; way = w; }
      if (!way) { way = [0, 0, 0]; way[along] = Math.sign(c[along] - mid || 1) * size[along]; }   // not given: slide away by its own width
      this.leaves.push({ o, level: m[1], from: o.position.clone(), way: new Vector3(...toView(way)) });
    }
  }

  async bindLightmaps() {
    const loader = new TextureLoader(), copies = new Map();
    await Promise.all(this.data.lightmaps.map(async (lm) => {
      let tex;
      try { tex = await loader.loadAsync(new URL(lm.file, this.base).href); } catch { console.warn('walk3d: light map missing:', lm.file); return; }
      tex.flipY = false; tex.channel = 1; tex.colorSpace = lm.encoding === 'linear' ? '' : SRGBColorSpace; tex.anisotropy = 4;
      for (const n of lm.nodes) {
        const node = this.nodes.get(n);
        if (node) node.traverse((o) => {
          if (!o.isMesh || !o.geometry.attributes.uv1) return;
          // A material may be shared between groups with different maps: each map gets its own copy.
          const wear = (m) => { const key = lm.file + '|' + m.uuid; if (!copies.has(key)) { const c = m.clone(); c.lightMap = tex; c.userData.lightBase = lm.scale ?? 1; this.trustMap(c); copies.set(key, c); this.lit.push(c); } return copies.get(key); };
          o.material = Array.isArray(o.material) ? o.material.map(wear) : wear(o.material);
        });
      }
    }));
  }

  /** The light map already holds all the light a surface gets, so the live lights must not light it again. What is left
   *  to them is what the map cannot know: the shadow of the person and of a turning door, and the evening's lamps. */
  trustMap(m) {
    const live = this.live;
    m.onBeforeCompile = (s) => {
      s.uniforms.liveShare = live;
      s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>\nuniform float liveShare;')
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#ifdef USE_LIGHTMAP\nirradiance = lightMapIrradiance;\n#endif')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= liveShare;\nreflectedLight.indirectDiffuse *= 0.6 + 0.4 * getShadowMask();');
    };
    m.customProgramCacheKey = () => 'trust-map';
  }

  simplify() {
    const seen = new Set();
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.length === 1 && isGlass(mats[0])) { // thin and see-through, never real refraction, which draws the scene twice
        const m = mats[0]; m.transparent = true; m.depthWrite = false; if (m.transmission) { m.transmission = 0; m.opacity = 0.14; }
        o.renderOrder = 1; o.castShadow = false; seen.add(m); return;
      }
      if (mats.length === 1 && isMirror(mats[0])) { this.addMirror(o); return; }
      o.castShadow = !mats.every((m) => m.transparent); o.receiveShadow = true;
      for (const m of mats) { seen.add(m); if (m.emissive && m.emissive.getHex() && !this.glow.includes(m)) { m.userData.glowBase = m.emissiveIntensity; this.glow.push(m); } }
    });
    this.materials = [...seen];
    this.baked = this.lit.length > 0;
  }

  /** A mirror is a polished plate, and for the nearest one a real reflection drawn on a plane just in front of it. */
  addMirror(o) {
    o.material = new MeshStandardMaterial({ name: 'mirror', color: 0xcfd6d8, roughness: 0.06, metalness: 1 }); o.castShadow = false;
    const box = new Box3().setFromObject(o), size = box.getSize(new Vector3()), mid = box.getCenter(new Vector3()), d = size.toArray(), thin = d.indexOf(Math.min(...d));
    if (thin === 1 || Math.max(...d) > 6 || d[thin] > 0.12) return;
    const given = (this.data.mirrors || []).find((m) => { for (let p = o; p; p = p.parent) if (nameOf(p) === m.node) return true; return false; }), n = given && toView(given.normal)[thin];
    this.mirrors.push({ plate: o, car: this.inCar(o), mid, w: thin === 0 ? size.z : size.x, h: size.y, thin, half: d[thin] / 2, side: Math.sign(n || 0) });
  }

  inCar(o) { for (let p = o; p; p = p.parent) if (p === this.car) return true; return false; }

  /** Decides which side of each mirror faces the room: the side with more free space. */
  faceMirrors(world) {
    for (const m of this.mirrors) if (!m.side) {
      const p = toPlan(m.mid.toArray()), n = m.thin === 0 ? [1, 0, 0] : [0, 1, 0];
      m.side = world.ray(p, n, 3) >= world.ray(p, n.map((v) => -v), 3) ? 1 : -1;
    }
  }

  /** Draws the reflection of the one mirror the viewer is nearest to, if any. size 0 turns reflections off. */
  updateMirrors(eye, size) {
    let best = null, d = MIRROR_NEAR;
    if (size > 0) for (const m of this.mirrors) {
      const at = m.car ? m.mid.clone().add(this.car.position) : m.mid, k = at.distanceTo(eye), front = (m.thin === 0 ? eye.x - at.x : eye.z - at.z) * m.side;
      if (k < d && front > 0.02 && Math.abs(eye.y - at.y) < 1.8) { best = m; d = k; }
    }
    for (const m of this.mirrors) if (m.live) m.live.visible = m === best;
    if (!best) return;
    if (!best.live) {
      const r = new Reflector(new PlaneGeometry(best.w, best.h), { textureWidth: size, textureHeight: Math.round((size * best.h) / best.w), multisample: 2, clipBias: 0.001, color: 0xb9bcbc });
      r.position.copy(best.mid); r.position.setComponent(best.thin, best.mid.getComponent(best.thin) + best.side * (best.half + 0.003));
      r.rotation.y = best.thin === 0 ? (best.side * Math.PI) / 2 : best.side > 0 ? 0 : Math.PI;
      (best.car ? this.car : this.root).add(r); best.live = r; best.size = size;
    } else if (best.size !== size) { best.live.getRenderTarget().setSize(size, Math.round((size * best.h) / best.w)); best.size = size; }
  }

  /** Reflections must show the person even when the eyes' own camera does not. */
  prepareMirrors(camera) { for (const m of this.mirrors) if (m.live) m.live.getReflectionCamera(camera).layers.enableAll(); }

  move(sim) {
    for (const d of sim.doors) { const g = this.doors.get(d.id); if (g) g.rotation.y = d.yaw; }
    if (!sim.lift) return;
    this.car.position.y = sim.lift.offset;
    for (const l of this.leaves) {
      const open = l.level === 'car' || (l.level === sim.lift.level && sim.lift.phase !== 'moving') ? sim.lift.open : 0;
      l.o.position.copy(l.from).addScaledVector(l.way, open);
    }
  }
}

function travelOf(table, name, level, leaf) {
  if (!table) return null;
  for (const k of [name, `${level}:${leaf}`, `leaf:${leaf}`, leaf]) if (table[k] !== undefined) return table[k];
  const inner = table[level]; return inner && inner[leaf] !== undefined ? inner[leaf] : null;
}
