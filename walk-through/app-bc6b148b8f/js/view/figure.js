// The little person: a simple figure made of rounded parts, with a walk that follows the distance really covered, so the
// feet do not slide. The figure stands at the origin, faces +Z, and is built to the sizes in core/people.js.
import { CapsuleGeometry, CatmullRomCurve3, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3, CanvasTexture } from 'three';

const LOOK = {
  adult: { top: 0x2f7f79, legs: 0x39424c, shoes: 0xe9e2d4, skin: 0xd9a47c, hair: 0x3a2a22 },
  child: { top: 0xe0a83a, legs: 0x4c6a86, shoes: 0xc85a45, skin: 0xe0ad86, hair: 0x4a3224 },
  wheelchair: { top: 0xb5613f, legs: 0x4a4a55, shoes: 0x2c2f33, skin: 0xcf9a74, hair: 0x6a655f },
};

export const FIGURE_LAYER = 1;

const cloth = (color, roughness = 0.85) => new MeshStandardMaterial({ color, roughness });

function limb(material, length, r0) {
  // A joint at the top, the limb hanging down from it.
  const g = new Group(), m = new Mesh(new CapsuleGeometry(r0, Math.max(0.01, length - r0 * 0.6), 6, 14), material);
  m.position.y = -length / 2; g.add(m);
  return g;
}

function torso(material, h, waist, chest, shoulder) {
  // A soft outline through a few widths: hem, waist, chest, shoulders, neck.
  const line = new CatmullRomCurve3([[waist * 1.06, 0], [waist * 1.02, h * 0.12], [waist * 0.98, h * 0.3], [chest, h * 0.6], [shoulder, h * 0.8], [shoulder * 0.86, h * 0.92], [shoulder * 0.45, h * 0.99], [0.001, h * 1.02]].map(([x, y]) => new Vector3(x, y, 0)));
  const pts = [new Vector2(0.001, 0.004), ...line.getPoints(26).map((p) => new Vector2(Math.max(0.001, p.x), p.y))];
  const m = new Mesh(new LatheGeometry(pts, 32), material);
  m.scale.z = 0.68;
  return m;
}

function head(look, r) {
  const g = new Group(), skin = cloth(look.skin, 0.65), dark = cloth(0x2a211d, 0.4), hair = cloth(look.hair, 0.95);
  const skull = new Mesh(new SphereGeometry(r, 28, 22), skin); skull.scale.set(0.92, 1.06, 0.96); g.add(skull);
  const cap = new Mesh(new SphereGeometry(r * 1.07, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), hair); cap.scale.set(0.95, 1.06, 1.0); cap.rotation.x = -0.42; cap.position.set(0, r * 0.03, -r * 0.03); g.add(cap);
  for (const s of [-1, 1]) {
    const eye = new Mesh(new SphereGeometry(r * 0.085, 10, 8), dark); eye.position.set(s * r * 0.34, r * 0.06, r * 0.9); eye.scale.set(1, 1.3, 0.5); g.add(eye);
    const ear = new Mesh(new SphereGeometry(r * 0.2, 10, 8), skin); ear.position.set(s * r * 0.92, -r * 0.02, 0); ear.scale.set(0.5, 1, 0.8); g.add(ear);
  }
  const nose = new Mesh(new SphereGeometry(r * 0.11, 10, 8), skin); nose.position.set(0, -r * 0.12, r * 0.97); g.add(nose);
  const smile = new Mesh(new TorusGeometry(r * 0.26, r * 0.028, 6, 14, Math.PI * 0.7), dark); smile.rotation.z = Math.PI + Math.PI * 0.15; smile.position.set(0, -r * 0.24, r * 0.86); smile.rotation.x = 0.25; g.add(smile);
  return g;
}

function shoe(material, len, w) { const m = new Mesh(new SphereGeometry(1, 16, 10), material); m.scale.set(w, w * 0.72, len / 2); m.position.set(0, -w * 0.05, len * 0.2); return m; }

function softSpot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.55, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

export class Figure {
  constructor(person) {
    this.person = person; this.root = new Group(); this.root.name = 'person';
    const look = LOOK[person.id], H = person.height;
    this.seated = person.id === 'wheelchair';
    if (this.seated) this.buildSeated(look); else this.buildStanding(look, H, person.id === 'child');
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.layers.set(FIGURE_LAYER); } });
    // A soft dark spot where the feet meet the floor: it holds the figure to the ground whatever the light is.
    const size = this.seated ? 1.15 : H * 0.42;
    this.spot = new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map: softSpot(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false }));
    this.spot.rotation.x = -Math.PI / 2; this.spot.position.y = 0.012; this.spot.renderOrder = 2; this.spot.layers.set(FIGURE_LAYER); this.root.add(this.spot);
    this.time = 0;
  }

  buildStanding(look, H, child) {
    const r = child ? 0.112 : 0.118, hip = H * (child ? 0.45 : 0.485), top = H - r * 2.1 - H * 0.025, body = top - hip, w = H * (child ? 0.078 : 0.082);
    const cl = cloth(look.top), legs = cloth(look.legs), shoes = cloth(look.shoes, 0.6), skin = cloth(look.skin, 0.65);
    this.hips = new Group(); this.hips.position.y = hip; this.root.add(this.hips); this.hipY = hip;
    this.chest = new Group(); this.hips.add(this.chest);
    const t = torso(cl, body + H * 0.045, w * 1.24, w * 1.3, w * 1.5); t.position.y = -H * 0.045; this.chest.add(t);
    const neck = new Mesh(new CylinderGeometry(r * 0.38, r * 0.44, H * 0.06, 14), skin); neck.position.y = body + H * 0.01; this.chest.add(neck);
    this.head = head(look, r); this.head.position.y = H - r * 1.06 - hip; this.chest.add(this.head);
    this.legs = [-1, 1].map((s) => {
      const thigh = limb(legs, hip * 0.56, w * 0.64); thigh.position.set(s * w * 0.62, 0, 0);
      const shin = limb(legs, hip * 0.5, w * 0.53); shin.position.y = -hip * 0.5; thigh.add(shin);
      const foot = shoe(shoes, H * 0.135, H * 0.029); foot.position.y = -hip * 0.47; shin.add(foot);
      this.hips.add(thigh); return { thigh, shin };
    });
    this.arms = [-1, 1].map((s) => {
      const upper = limb(cl, H * 0.175, w * 0.42); upper.position.set(s * w * 1.36, body * 0.83, 0); upper.rotation.z = s * 0.13;
      const lower = limb(cl, H * 0.155, w * 0.36); lower.position.y = -H * 0.155; upper.add(lower);
      const hand = new Mesh(new SphereGeometry(w * 0.36, 12, 10), skin); hand.position.y = -H * 0.155; lower.add(hand);
      this.chest.add(upper); return { upper, lower };
    });
    if (child) { // a small backpack
      const bag = new Mesh(new CapsuleGeometry(w * 0.8, body * 0.32, 6, 14), cloth(0xb04a3e)); bag.position.set(0, body * 0.5, -w * 1.15); bag.scale.z = 0.62; this.chest.add(bag);
    }
    this.stride = H * 0.8; this.w = w;
  }

  buildSeated(look) {
    const skin = cloth(look.skin, 0.65), cl = cloth(look.top), legs = cloth(look.legs), shoes = cloth(look.shoes, 0.6);
    const metal = new MeshStandardMaterial({ color: 0x8d979c, roughness: 0.35, metalness: 0.85 }), black = cloth(0x24282b, 0.7), seat = 0.5, r = 0.118;
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); this.root.add(m); return m; };
    add(new CapsuleGeometry(0.03, 0.36, 4, 10), black, 0, seat - 0.03, 0.02, 0, 0, Math.PI / 2).scale.set(1, 1, 7);
    add(new CapsuleGeometry(0.025, 0.36, 4, 10), black, 0, seat + 0.22, -0.22, 0, 0, Math.PI / 2).scale.set(8, 1, 1);
    for (const s of [-1, 1]) {
      add(new CylinderGeometry(0.011, 0.011, 0.95, 8), metal, s * 0.215, seat + 0.0, -0.225);
      add(new CylinderGeometry(0.011, 0.011, 0.5, 8), metal, s * 0.215, seat - 0.06, 0.02, Math.PI / 2);
      add(new CylinderGeometry(0.011, 0.011, 0.42, 8), metal, s * 0.2, 0.3, 0.36, 0.45);
      add(new CylinderGeometry(0.016, 0.016, 0.1, 8), black, s * 0.215, seat + 0.47, -0.27, Math.PI / 2);
      add(new CapsuleGeometry(0.02, 0.24, 4, 8), black, s * 0.235, seat + 0.2, 0.0, Math.PI / 2);
      add(new TorusGeometry(0.055, 0.018, 8, 18), black, s * 0.2, 0.073, 0.3, 0, Math.PI / 2);
    }
    this.wheels = [-1, 1].map((s) => {
      const g = new Group(); g.position.set(s * 0.285, 0.3, -0.1); this.root.add(g);
      const put = (geo, mat, x = 0, rx = 0) => { const m = new Mesh(geo, mat); m.position.x = x; m.rotation.set(rx, Math.PI / 2, 0); g.add(m); return m; };
      put(new TorusGeometry(0.282, 0.016, 10, 40), black); put(new TorusGeometry(0.25, 0.008, 8, 36), metal, s * 0.035);
      for (let i = 0; i < 6; i++) { const m = new Mesh(new CylinderGeometry(0.003, 0.003, 0.55, 5), metal); m.rotation.x = (i * Math.PI) / 6; g.add(m); }
      const hub = new Mesh(new CylinderGeometry(0.03, 0.03, 0.05, 12), metal); hub.rotation.z = Math.PI / 2; g.add(hub);
      return g;
    });
    add(new CapsuleGeometry(0.014, 0.3, 4, 8), metal, 0, 0.115, 0.47, 0, 0, Math.PI / 2).scale.set(1, 1, 4);
    this.hips = new Group(); this.hips.position.set(0, seat + 0.05, -0.08); this.root.add(this.hips); this.hipY = seat + 0.05;
    this.chest = new Group(); this.hips.add(this.chest);
    const body = 0.5, w = 0.14; this.w = w;
    const t = torso(cl, body, w * 1.12, w * 1.2, w * 1.45); this.chest.add(t);
    const neck = new Mesh(new CylinderGeometry(0.045, 0.052, 0.1, 14), skin); neck.position.y = body + 0.02; this.chest.add(neck);
    this.head = head(look, r); this.head.position.y = this.person.height - r * 1.06 - this.hipY; this.chest.add(this.head);
    for (const s of [-1, 1]) {
      const thigh = limb(legs, 0.42, 0.075); thigh.position.set(s * 0.09, 0.03, 0.03); thigh.rotation.x = -Math.PI / 2 + 0.03; this.hips.add(thigh);
      const shin = limb(legs, 0.4, 0.058); shin.position.y = -0.41; shin.rotation.x = Math.PI / 2 - 0.12; thigh.add(shin);
      const foot = shoe(shoes, 0.24, 0.05); foot.position.y = -0.41; shin.add(foot);
    }
    this.arms = [-1, 1].map((s) => {
      const upper = limb(cl, 0.28, 0.052); upper.position.set(s * w * 1.32, body * 0.83, 0); upper.rotation.z = s * 0.2;
      const lower = limb(cl, 0.25, 0.043); lower.position.y = -0.265; upper.add(lower);
      const hand = new Mesh(new SphereGeometry(0.047, 12, 10), skin); hand.position.y = -0.27; lower.add(hand);
      this.chest.add(upper); return { upper, lower };
    });
  }

  /** speed in m/s, travelled in m (for the step), dt in s. calm: reduced motion. */
  update(speed, travelled, dt, calm) {
    this.time += dt;
    const breath = calm ? 0 : Math.sin(this.time * 1.7) * 0.006;
    this.chest.scale.y = 1 + breath;
    if (this.seated) {
      for (const wheel of this.wheels) wheel.rotation.x = travelled / 0.3;
      const go = Math.min(1, speed / 0.8), a = travelled * 4.2;
      this.arms.forEach(({ upper, lower }) => { upper.rotation.x = 0.35 - Math.cos(a) * 0.38 * go; lower.rotation.x = -0.95 - Math.sin(a) * 0.25 * go; });
      this.chest.rotation.x = 0.03 + go * 0.05;
      return;
    }
    const go = Math.min(1.35, speed / 1.4), phase = (travelled / this.stride) * Math.PI, swing = 0.52 * Math.min(1.25, go);
    this.legs.forEach(({ thigh, shin }, i) => {
      const a = phase + i * Math.PI, s = Math.sin(a);
      thigh.rotation.x = -s * swing - 0.04 * go;
      shin.rotation.x = Math.max(0, Math.cos(a)) * 0.95 * Math.min(1, go) + 0.06 * go;   // the knee bends while the leg comes forward
    });
    this.arms.forEach(({ upper, lower }, i) => { upper.rotation.x = Math.sin(phase + i * Math.PI) * swing * 0.8; lower.rotation.x = -0.12 - 0.35 * go; });
    this.hips.position.y = this.hipY - Math.abs(Math.sin(phase)) * 0.03 * Math.min(1, go);
    this.hips.rotation.y = Math.sin(phase) * 0.07 * go; this.chest.rotation.y = -this.hips.rotation.y * 1.8; this.chest.rotation.x = 0.05 * go;
  }

  dispose() { this.root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); }
}
