// The drawn building, part by part: loads a part's .glb, puts its light maps on, turns glass and mirrors into cheap
// versions, moves the doors and the lift to where core/ says they are, and gives back all memory of a part no longer needed.
import { mapCurve } from '../core/tone.js';
import { ShaderChunk, Box3, DoubleSide, Group, LinearFilter, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { toPlan, toView } from '../core/coords.js';
import { addRelief, reliefKey } from './surface.js';
import { eveningOnly } from '../core/chunks.js';
import { surfaceOf } from '../core/surface.js';
import { cutLeaf, spreadLeaves } from './leaf.js';

const nameOf = (o) => o.userData.name || o.name;   // the loader strips ":" and "." from o.name and keeps the original here
const isGlass = (m) => /^(glass|water)\b/i.test(m.name) || (m.transmission || 0) > 0.3 || (m.transparent && m.opacity < 0.5);
const isMirror = (m) => /mirror|آینه/i.test(m.name);
const MIRROR_NEAR = 5;
export const LAMPS = 6;    // live lamps at a time
const MAPS = ['map', 'lightMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap'];
const list = (m) => (Array.isArray(m) ? m : [m]);

export class Building {
  constructor(data, versioned) {
    this.data = data; this.at = versioned; this.root = new Group(); this.root.name = 'building'; this.parts = new Map(); this.car = new Group(); this.car.name = 'car'; this.root.add(this.car);
    this.room = { roomLow: { value: new Vector3() }, roomHigh: { value: new Vector3() }, roomEye: { value: new Vector3() }, fenceLow: { value: new Vector3() }, fenceHigh: { value: new Vector3() },
      lampLow: { value: Array.from({ length: LAMPS }, () => new Vector3()) }, lampHigh: { value: Array.from({ length: LAMPS }, () => new Vector3()) }, lampKind: { value: new Array(LAMPS).fill(0) } };   // where reflections come from, set by the light's probe
    this.live = { value: 0 }; this.tint = { value: [1, 1, 1] }; this.shared = new Map(); this.one = data.parts.length === 1 && data.parts[0].id === 'all'; this.sharpness = 4; this.halve = false; this.baked = data.lightmaps.length > 0;
    const c = mapCurve(data.light.day, this.baked); this.curve = { value: [1 / c.gain, 1 / c.power] };
  }

  mine(records, id) { return this.one ? records : records.filter((r) => r.part === id || (r.part === undefined && id === 'shell')); }
  each(key) { return [...this.parts.values()].flatMap((p) => p[key]); }

  /** Reads one part. It is not shown until show(): the caller first lets the graphics chip prepare it. */
  async load(id, bytes) {
    const gltf = await new GLTFLoader().parseAsync(bytes, this.at(this.data.parts.find((p) => p.id === id).scene).replace(/[^/]*$/, ''));
    const part = { id, root: new Group(), nodes: new Map(), doors: new Map(), leaves: [], lit: [], mirrors: [], glow: [], materials: new Set(), textures: new Set(), loose: [], bytes: 0 };
    part.root.name = 'part:' + id; part.root.add(gltf.scene); gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => { const n = nameOf(o); if (n && !part.nodes.has(n)) part.nodes.set(n, o); });
    this.bindDoors(part); this.bindLift(part);
    await this.bindLightmaps(part);
    this.simplify(part); if (this.halve) await this.shrink(part); this.weigh(part);
    return part;
  }

  show(part) { this.parts.set(part.id, part); this.root.add(part.root); if (part.carNode) this.car.add(part.carNode); }

  drop(id) {
    const part = this.parts.get(id); if (!part) return;
    this.parts.delete(id); this.root.remove(part.root); if (part.carNode) this.car.remove(part.carNode);
    for (const m of part.mirrors) if (m.live) { m.live.removeFromParent(); m.live.dispose(); m.live.geometry.dispose(); }
    for (const top of [part.root, part.carNode]) if (top) top.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of [...part.materials, ...part.loose]) m.dispose();
    for (const t of part.textures) this.letGo(t);
  }

  bindDoors(part) {
    for (const d of this.mine(this.data.doors, part.id)) {
      const node = part.nodes.get(d.node);
      if (!node) { console.warn('walk3d: no drawn door for', d.node); continue; }
      const pivot = new Group(); pivot.position.set(...toView(d.hinge)); part.root.add(pivot); pivot.updateMatrixWorld(true);
      pivot.attach(node); part.doors.set(d.id, pivot);
    }
  }

  bindLift(part) {
    const lift = this.data.lift; if (!lift) return;
    const node = part.nodes.get('lift:car');
    if (node) { part.root.attach(node); part.carNode = new Group(); part.carNode.add(node); }
    const side = lift.door_side || 'x0', along = side[0] === 'x' ? 1 : 0, mid = (lift.car_box[0][along] + lift.car_box[1][along]) / 2;
    for (const [name, o] of part.nodes) {
      const m = /^lift:([^:]+):leaf:([^:]+)$/.exec(name);
      if (!m) continue;
      const box = new Box3().setFromObject(o), c = toPlan(box.getCenter(new Vector3()).toArray()), size = toPlan(box.getSize(new Vector3()).toArray());
      const home = m[1] === 'car' ? part.carNode || part.root : part.root;
      home.attach(o);
      let way = travelOf(lift.leaf_travel, name, m[1], m[2]);
      if (typeof way === 'number') { const w = [0, 0, 0]; w[along] = way; way = w; }
      if (!way) { way = [0, 0, 0]; way[along] = Math.sign(c[along] - mid || 1) * size[along]; }   // not given: slide away by its own width
      part.leaves.push({ o, level: m[1], from: o.position.clone(), way: new Vector3(...toView(way)) });
    }
  }

  async bindLightmaps(part) {
    const loader = new TextureLoader();
    await Promise.all(this.mine(this.data.lightmaps, part.id).map(async (lm) => {
      let tex;
      try { tex = await loader.loadAsync(this.at(lm.file)); } catch { console.warn('walk3d: light map missing:', lm.file); return; }
      tex.flipY = false; tex.channel = 1; tex.colorSpace = lm.encoding === 'linear' ? '' : SRGBColorSpace;
      tex.generateMipmaps = false; tex.minFilter = LinearFilter;     // smaller copies would mix neighbouring pieces of the map: dark lines along every edge
      tex.anisotropy = 1; part.textures.add(tex); const copies = new Map();
      for (const n of lm.nodes) {
        const node = part.nodes.get(n);
        if (node) node.traverse((o) => {
          if (!o.isMesh || !o.geometry.attributes.uv1) return;
          // A material may be shared between groups with different maps: each map gets its own copy.
          const wear = (m) => { if (!copies.has(m)) { const c = m.clone(); if (/^leaves/.test(m.name)) { c.side = DoubleSide; c.alphaToCoverage = true; } c.lightMap = tex; c.lightMapIntensity = (lm.scale ?? 1) * Math.PI; this.trustMap(c); copies.set(m, c); part.lit.push(c); part.loose.push(m); } return copies.get(m); };
          if (list(o.material).some((m) => /^leaves/.test(m.name))) spreadLeaves(o.geometry);
          o.material = Array.isArray(o.material) ? o.material.map(wear) : wear(o.material);
        });
      }
    }));
    for (const b of this.mine(this.data.baked_colors, part.id)) { // leaves: colour times light sits in the corner colours
      const node = part.nodes.get(b.node); if (!node) continue;
      const m = new MeshBasicMaterial({ name: 'leaves', vertexColors: true, side: DoubleSide }); m.color.setScalar(b.scale);
      m.onBeforeCompile = (s) => { s.uniforms.dayShare = this.tint; s.fragmentShader = 'uniform vec3 dayShare;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= dayShare;'); };
      m.customProgramCacheKey = () => 'leaves';
      node.traverse((o) => { if (o.isMesh) { list(o.material).forEach((q) => part.loose.push(q)); o.material = m; } });
    }
  }

  /** The light map already holds all the light a surface gets by day, so the live lights must not light it again. What is
   *  left to them is what the map cannot know: the shadow of the person and of a turning door, and the evening's lamps. */
  trustMap(m) {
    m.defines.ROOM_BOX = m.defines.TRUST_MAP = ''; const leaf = /^leaves/.test(m.name);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.room);
      s.uniforms.liveShare = this.live; s.uniforms.dayShare = this.tint; s.uniforms.mapCurve = this.curve;
      s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>\nuniform float liveShare;\nuniform vec3 dayShare;\nuniform vec2 mapCurve;' + MOVING)
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#ifdef USE_LIGHTMAP\nfloat dayLight = pow( dot( lightMapIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) / PI * mapCurve.x, mapCurve.y ), corner = clamp( pow( dayLight / 0.03, 0.4 ), 0.25, 1.0 );\nirradiance = lightMapIrradiance * dayShare + ( irradiance - lightMapIrradiance ) * liveShare * 0.9 * corner * within( fenceLow, fenceHigh );\n#endif')
        .replace('#include <lights_fragment_begin>', eveningOnly(ShaderChunk.lights_fragment_begin.replace(POINT, POINT + '\ndirectLight.color *= within( lampLow[ i ], lampHigh[ i ] ) * thrown( lampKind[ i ], directLight.direction );')))
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#ifdef USE_LIGHTMAP\nreflectedLight.directDiffuse *= liveShare * corner;\nreflectedLight.directSpecular *= liveShare;\nreflectedLight.indirectDiffuse *= movingShade( dayLight );\n#endif' + (leaf ? '\nreflectedLight.indirectSpecular *= 0.15;' : surfaceOf(m.name).kind === 'cloth' ? '' : ROUGH_SHINE));   // the open sky's shine on a dark leaf turned it grey-blue
      if (POLISHED.test(m.name)) s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', GLOSS);
      if (leaf) cutLeaf(s); addRelief(m, s); s.fragmentShader = s.fragmentShader.replace('irradiance = lightMapIrradiance * dayShare', `irradiance = lightMapIrradiance * dayShare${s.fragmentShader.includes('reliefShade') ? ' * reliefShade' : ''}`);
    };
    m.customProgramCacheKey = () => 'trust-map' + (leaf ? 'leaf' : '') + (POLISHED.test(m.name) ? 'gloss' : '') + reliefKey(m);
  }

  /** Glass: what it reflects is as strong as on any glass, however little of its own colour it shows. */
  shine(m) {
    if (!m.isMeshStandardMaterial) return;
    m.roughness = Math.min(m.roughness, 0.06); m.metalness = 0; m.defines.ROOM_BOX = '';
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.room);
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float pane = diffuseColor.a, glint = 0.04 + 0.96 * pow( 1.0 - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ), 5.0 );
diffuseColor.a = clamp( pane + glint, 0.0, 1.0 ); outgoingLight = ( totalDiffuse * pane + totalSpecular ) / diffuseColor.a;
#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'glass';
  }

  /** Two parts often bring the same tiling picture: the second one uses the first one's. */
  share(t, part) {
    const key = t.name && !/^(own|picture)/i.test(t.name) && t.image ? `${t.name}|${t.image.width}x${t.image.height}|${t.wrapS}|${t.colorSpace}` : null, kept = key && this.shared.get(key);
    if (kept) { if (!part.textures.has(kept)) { kept.userData.uses++; part.textures.add(kept); } if (kept !== t) t.dispose(); return kept; }
    if (key) { t.userData.key = key; t.userData.uses = 1; this.shared.set(key, t); }
    part.textures.add(t); return t;
  }

  letGo(t) { if (t.userData.key && --t.userData.uses > 0) return; if (t.userData.key) this.shared.delete(t.userData.key); t.dispose(); if (t.image && t.image.close) t.image.close(); }

  simplify(part) {
    const seen = part.materials, doorMeshes = new Set([...part.doors.values()].flatMap((g) => { const all = []; g.traverse((o) => all.push(o)); return all; }));
    const visit = (o) => {
      if (!o.isMesh) return;
      const mats = list(o.material);
      if (mats.length === 1 && isGlass(mats[0])) { // thin and see-through, never real refraction, which draws the scene twice
        const m = mats[0]; m.transparent = true; m.depthWrite = false; if (m.transmission) { m.transmission = 0; m.opacity = 0.08; } this.shine(m);
        o.renderOrder = 1; o.castShadow = false; seen.add(m); return;
      }
      if (mats.length === 1 && isMirror(mats[0])) { this.addMirror(o, part); return; }
      // The rooms' own shadows are in the light maps already; only the person and the doors throw live ones.
      o.castShadow = !mats.every((m) => m.transparent) && (!this.baked || doorMeshes.has(o)); o.receiveShadow = true;
      for (const m of mats) { seen.add(m); if (m.emissive && m.emissive.getHex() && !part.glow.includes(m)) { m.userData.glowBase = m.emissiveIntensity; part.glow.push(m); } }
    };
    part.root.traverse(visit); if (part.carNode) part.carNode.traverse(visit);
    for (const m of seen) for (const k of MAPS) if (m[k] && k !== 'lightMap') { m[k] = this.share(m[k], part); if (k === 'map') m[k].anisotropy = this.sharpness; }
  }

  /** For a device that ran out of memory: every larger picture at half its width, a quarter of its memory. */
  async shrink(part) {
    for (const t of part.textures) {
      const i = t.image; if (!i || t.source.half || Math.max(i.width, i.height) <= 512) continue;
      try { t.image = await createImageBitmap(i, { resizeWidth: i.width >> 1, resizeHeight: i.height >> 1, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); t.source.half = true; t.needsUpdate = true; if (i.close) i.close(); } catch { /* it stays as it is */ }
    }
  }

  /** What the part costs on the graphics chip, in bytes. */
  weigh(part) {
    let n = 0; const geo = new Set();
    for (const top of [part.root, part.carNode]) if (top) top.traverse((o) => { if (o.isMesh) geo.add(o.geometry); });
    for (const g of geo) { for (const a of Object.values(g.attributes)) n += a.array.byteLength; if (g.index) n += g.index.array.byteLength; }
    for (const t of part.textures) if (t.image && !(t.userData.uses > 1)) n += t.image.width * t.image.height * 4 * (t.generateMipmaps ? 4 / 3 : 1);
    part.bytes = n;
  }

  /** A mirror is a polished plate, and for the nearest one a real reflection drawn on a plane just in front of it. */
  addMirror(o, part) {
    list(o.material).forEach((m) => part.loose.push(m));
    o.material = new MeshStandardMaterial({ name: 'mirror', color: 0xcfd6d8, roughness: 0.06, metalness: 1 }); o.castShadow = false; part.materials.add(o.material);
    const box = new Box3().setFromObject(o), size = box.getSize(new Vector3()), mid = box.getCenter(new Vector3()), d = size.toArray();
    const given = this.data.mirrors.find((m) => { for (let p = o; p; p = p.parent) if (nameOf(p) === m.node) return true; return false; }), n = given && toView(given.normal);
    const thin = n ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : d.indexOf(Math.min(...d));
    if (thin === 1 || Math.max(...d) > 6 || d[thin] > (n ? 0.4 : 0.12)) return;   // a mirror cabinet is as deep as a hand; the export says which side is the glass
    let inCar = false; for (let p = o; p; p = p.parent) if (p === part.carNode) inCar = true;
    part.mirrors.push({ plate: o, car: inCar, mid, w: thin === 0 ? size.z : size.x, h: size.y, thin, half: d[thin] / 2, side: Math.sign(n ? n[thin] : 0), part });
  }

  /** Decides which side of each mirror faces the room: the side with more free space. */
  faceMirrors(world) {
    for (const m of this.each('mirrors')) if (!m.side) {
      const p = toPlan(m.mid.toArray()), n = m.thin === 0 ? [1, 0, 0] : [0, 1, 0];
      m.side = world.ray(p, n, 3) >= world.ray(p, n.map((v) => -v), 3) ? 1 : -1;
    }
  }

  /** Draws the reflection of the one mirror the viewer is nearest to, if any. size 0 turns reflections off. */
  updateMirrors(eye, size) {
    let best = null, d = MIRROR_NEAR; const all = this.each('mirrors');
    if (size > 0) for (const m of all) {
      const at = m.car ? m.mid.clone().add(this.car.position) : m.mid, k = at.distanceTo(eye), front = (m.thin === 0 ? eye.x - at.x : eye.z - at.z) * m.side;
      if (k < d && front > 0.02 && Math.abs(eye.y - at.y) < 1.8) { best = m; d = k; }
    }
    for (const m of all) if (m.live) m.live.visible = m === best;
    if (!best) return;
    const tall = Math.round(Math.min(2, best.h / best.w) * size);
    if (!best.live) {
      const r = new Reflector(new PlaneGeometry(best.w, best.h), { textureWidth: size, textureHeight: tall, multisample: 4, clipBias: 0.001, color: 0xb9bcbc });
      // The library's own mixing would brighten or darken by the picture's values; a mirror takes a little light, no more.
      r.material.fragmentShader = r.material.fragmentShader.replace('blendOverlay( base.rgb, color )', 'base.rgb * 0.9');
      r.position.copy(best.mid); r.position.setComponent(best.thin, best.mid.getComponent(best.thin) + best.side * (best.half + 0.003));
      r.rotation.y = best.thin === 0 ? (best.side * Math.PI) / 2 : best.side > 0 ? 0 : Math.PI;
      (best.car ? this.car : best.part.root).add(r); best.live = r; best.size = size;
    } else if (best.size !== size) { best.live.getRenderTarget().setSize(size, tall); best.size = size; }
  }

  /** Reflections must show the person even when the eyes' own camera does not. */
  prepareMirrors(camera) { for (const m of this.each('mirrors')) if (m.live && m.live.visible) m.live.getReflectionCamera(camera).layers.enableAll(); }

  move(sim) {
    for (const p of this.parts.values()) for (const d of sim.doors) { const g = p.doors.get(d.id); if (g) g.rotation.y = d.yaw; }
    if (!sim.lift) return;
    this.car.position.y = sim.lift.offset;
    for (const l of this.each('leaves')) {
      const open = l.level === 'car' || (l.level === sim.lift.level && sim.lift.phase !== 'moving') ? sim.lift.open : 0;
      l.o.position.copy(l.from).addScaledVector(l.way, open);
    }
  }
}

// Polished level surfaces: how much they mirror is left in the picture's fourth number, for view/finish.js.
const POLISHED = /terrazzo|granite|^water/;
const GLOSS = '{ vec3 up_ = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ); float level_ = smoothstep( 0.9, 0.97, dot( normal, up_ ) ), f_ = 1.0 - saturate( dot( up_, normalize( vViewPosition ) ) ); gl_FragColor.a = 1.0 - level_ * ( 0.16 + 0.60 * f_ * f_ * f_ ); }';

// A rough surface is full of small pits that see no sky: with the smooth formula's shine alone earth and asphalt turned slate blue under a blue sky.
const ROUGH_SHINE = '\n{ float rough_ = smoothstep( 0.5, 0.8, material.roughness ) * ( 1.0 - metalnessFactor ); reflectedLight.indirectSpecular = mix( reflectedLight.indirectSpecular, vec3( 0.3 * dot( reflectedLight.indirectSpecular, vec3( 0.2126, 0.7152, 0.0722 ) ) ), rough_ ); }';

const POINT = 'getPointLightInfo( pointLight, geometryPosition, directLight );';

// Shadows of what moves (the person, a turning door) on surfaces whose own light is in the map: a soft one from the
// ceiling everywhere, and by day a clear one from the sun, but only where the map says that the sun falls.
const MOVING = `
uniform vec3 fenceLow; uniform vec3 fenceHigh; uniform vec3 lampLow[ ${LAMPS} ]; uniform vec3 lampHigh[ ${LAMPS} ]; uniform float lampKind[ ${LAMPS} ];
// Where a lamp sends its light: a ceiling lamp (1) mostly down into the room, a downlight (2) in a cone, any other (0) all round.
float thrown( const in float kind, const in vec3 toLamp ) {
  float under = dot( toLamp, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) );
  return kind < 0.5 ? 1.0 : kind < 1.5 ? mix( 0.30, 1.25, smoothstep( -0.25, 0.35, under ) ) : 0.10 + 1.5 * smoothstep( 0.30, 0.88, under );
}
// Lamps have no shadows, so their light would go out through the walls and light the neighbours: it ends at the storey's outer wall.
float within( const in vec3 low, const in vec3 high ) {
  if ( liveShare == 0.0 ) return 0.0;
  vec3 at = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz, out3 = max( vec3( 0.0 ), max( low - at, at - high ) );
  return exp( - 9.0 * ( out3.x + out3.y + out3.z ) );
}
float movingShade( const in float day ) {
  float shade = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    shade = 0.65 + 0.35 * getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, 1.0, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
    #if NUM_DIR_LIGHT_SHADOWS > 1
      float sunny = smoothstep( 0.22, 0.36, day ) * ( 1.0 - liveShare );
      if ( sunny > 0.0 ) shade *= 1.0 - sunny * 0.78 * ( 1.0 - getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, 1.0, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ) );
    #endif
  #endif
  return shade;
}
`;

function travelOf(table, name, level, leaf) {
  if (!table) return null;
  for (const k of [name, `${level}:${leaf}`, `leaf:${leaf}`, leaf]) if (table[k] !== undefined) return table[k];
  const inner = table[level]; return inner && inner[leaf] !== undefined ? inner[leaf] : null;
}
