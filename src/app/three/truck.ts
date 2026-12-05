import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SpotLight,
  Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { radialTexture, rng } from './textures';
import {
  boxFrontTexture,
  boxRearTexture,
  boxSideTexture,
  boxSideBumpTexture,
  bumperArtTexture,
  cabSideTexture,
  glareTexture,
  hazardStripeTexture,
  plateTexture,
  rimTexture,
  tyreTexture,
  windscreenTexture,
} from './truck-textures';
import { weather, weatherContext } from './weather';

/**
 * An Indian medium-duty box truck, modelled on the NSRL Eicher in the
 * company's own photograph: a semi-forward rust-red cab, black grille, yellow
 * commercial plate, a painted bumper insert, black tassels at the front
 * corners, and a white body lettered "GOODS CARRIER" with the original logo.
 * Underneath, the parts Indian rules ask for: side and rear under-run guards,
 * retro-reflective tape, mud flaps.
 *
 * Two axles, six tyres (8.25-20 on steel disc wheels), right-hand drive.
 * Built from primitives at runtime so it costs nothing to download; static
 * parts are merged per material, so the whole truck is a few dozen draw calls.
 * Origin is on the ground at the centre of the truck; the cab faces −Z.
 */
export interface Truck {
  group: Group;
  update(time: number, distance: number): void;
}

/** Tyre radius (m). */
const R = 0.49;
const FRONT_AXLE = -3.2;
const REAR_AXLE = 2.0;
/** Cab, measured as distance forward (+) along the truck, so z = −s. */
const CAB = { front: 4.45, back: 2.72, width: 2.2, floor: 1.12, roof: 3.0 };
const BOX = { front: -2.42, rear: 3.9, width: 2.45, bottom: 1.2, top: 4.0 };
/** Where the windscreen meets the front panel, and its rake back to the roof. */
const SCREEN = { base: 2.02, top: 2.86, setBack: 0.25 };

export const TRUCK = {
  wheelRadius: R,
  width: BOX.width,
};

const KEEP = ['position', 'normal', 'uv'] as const;

/** Bring a geometry to the common non-indexed position/normal/uv layout so it can be merged. */
function normalise(geo: BufferGeometry): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!(KEEP as readonly string[]).includes(k)) g.deleteAttribute(k);
  if (!g.attributes['uv']) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.attributes['position'].count * 2), 2));
  g.clearGroups();
  return g;
}

/** Mirror a non-indexed geometry across x = 0, keeping its faces outward. */
function mirrorX(g: BufferGeometry): void {
  g.scale(-1, 1, 1);
  for (const name of KEEP) {
    const a = g.attributes[name];
    if (!a) continue;
    const n = a.itemSize;
    const arr = a.array as Float32Array;
    for (let i = 0; i < a.count; i += 3) {
      for (let k = 0; k < n; k++) {
        const t = arr[(i + 1) * n + k];
        arr[(i + 1) * n + k] = arr[(i + 2) * n + k];
        arr[(i + 2) * n + k] = t;
      }
    }
    a.needsUpdate = true;
  }
}

function merge(list: BufferGeometry[]): BufferGeometry {
  const parts = list.map(normalise);
  const out = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  list.forEach((p) => p.dispose());
  return out;
}

/** Collects static parts and merges them into one mesh per material. */
class Kit {
  private readonly parts = new Map<Material, BufferGeometry[]>();
  private readonly o = new Object3D();

  add(geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): void {
    this.o.position.set(x, y, z);
    this.o.rotation.set(rx, ry, rz);
    this.o.updateMatrix();
    this.place(geo, mat, this.o.matrix);
  }

  /** A symmetric part and its twin on the other side of the truck. */
  pair(geo: BufferGeometry, mat: Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
    this.add(geo, mat, x, y, z, rx, ry, rz);
    this.add(geo, mat, -x, y, z, rx, -ry, -rz);
  }

  place(geo: BufferGeometry, mat: Material, m: Matrix4, mirror = false): void {
    const g = normalise(geo);
    g.applyMatrix4(m);
    if (mirror) mirrorX(g);
    let list = this.parts.get(mat);
    if (!list) this.parts.set(mat, (list = []));
    list.push(g);
  }

  build(parent: Group): void {
    for (const [mat, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (merged) parent.add(new Mesh(merged, mat));
    }
    this.parts.clear();
  }
}

/** A flat rounded rectangle centred on the origin, facing +Z, with 0–1 UVs. */
function roundedRect(w: number, h: number, r: number, segments = 6): ShapeGeometry {
  const s = new Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  const g = new ShapeGeometry(s, segments);
  const uv = g.attributes['uv'];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - x) / w, (uv.getY(i) - y) / h);
  return g;
}

/** The cab shell: its side profile, extruded across the width with rounded edges. */
function cabShell(full: boolean): BufferGeometry {
  const { front: F, back: B, floor: Y0, roof: Y1 } = CAB;
  const sh = new Shape();
  sh.moveTo(B, Y0);
  sh.lineTo(F, Y0);
  sh.lineTo(F, SCREEN.base);
  sh.lineTo(F - SCREEN.setBack, SCREEN.top);
  sh.quadraticCurveTo(F - SCREEN.setBack - 0.06, Y1, F - 0.52, Y1);
  sh.lineTo(B + 0.14, Y1);
  sh.quadraticCurveTo(B, Y1, B, Y1 - 0.14);
  sh.lineTo(B, Y0);
  const bevel = 0.15; // the real cab's front corners are well rounded, not a box
  const depth = CAB.width - 2 * bevel;
  const geo = new ExtrudeGeometry(sh, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: full ? 5 : 3,
    curveSegments: full ? 12 : 6,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(Math.PI / 2); // profile's forward distance → −Z, extrusion → X
  const out = toCreasedNormals(geo, 0.62);
  geo.dispose();
  return out;
}

/** Side window glass outline, in the cab-profile plane (s forward, y up). */
function sideWindow(inset: number): ShapeGeometry {
  const rake = (y: number) => CAB.front - (y - SCREEN.base) * (SCREEN.setBack / (SCREEN.top - SCREEN.base)) - 0.13;
  const y0 = 2.06 - inset;
  const y1 = 2.8 + inset;
  const back = CAB.back + 0.33 - inset;
  const s = new Shape();
  s.moveTo(back, y0);
  s.lineTo(rake(y0) + inset, y0);
  s.lineTo(rake(y1) + inset, y1);
  s.lineTo(back, y1);
  s.lineTo(back, y0);
  return new ShapeGeometry(s);
}

/** Tassels: a hanging string of black pom-poms, as tied to the front of Indian trucks. */
function tasselGeometry(seed: number): BufferGeometry {
  const rand = rng(seed);
  const balls: BufferGeometry[] = [];
  for (const strand of [-1, 1]) {
    for (let i = 0; i < 15; i++) {
      const r = 0.028 + rand() * 0.02;
      const g = new IcosahedronGeometry(r, 1);
      g.translate(strand * 0.014 + (rand() - 0.5) * 0.03, -i * 0.047 - (strand > 0 ? 0.02 : 0), (rand() - 0.5) * 0.03);
      balls.push(g);
    }
  }
  const end = new IcosahedronGeometry(0.06, 1);
  end.translate(0, -0.75, 0);
  balls.push(end);
  return merge(balls);
}

export function buildTruck(opts: { logo: HTMLImageElement | null; quality: 'full' | 'lite'; anisotropy: number; laneX: number }): Truck {
  const full = opts.quality === 'full';
  const seg = (hi: number, lo: number) => (full ? hi : lo);
  const group = new Group();
  group.position.x = opts.laneX;
  const body = new Group(); // sprung mass: everything above the axles
  group.add(body);
  const kit = new Kit();
  // Body and cab shade what is under them. Without shadow maps (phones) that
  // occlusion also dims the sun, which would otherwise light the underside.
  const wx = weatherContext(
    [new Vector4(BOX.width / 2, BOX.front, BOX.rear, BOX.bottom), new Vector4(CAB.width / 2, -CAB.front, -CAB.back, CAB.floor)],
    full ? 0 : 0.85,
  );
  wx.origin.value.set(opts.laneX, 0, 0);
  const axleKit = new Kit();

  // --- Materials -----------------------------------------------------------
  const paintColor = new Color('#923627'); // the rust red of the company's Eicher
  const paint = weather(
    full
      ? new MeshPhysicalMaterial({ color: paintColor, roughness: 0.5, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.35 })
      : new MeshStandardMaterial({ color: paintColor, roughness: 0.5, metalness: 0.1 }),
    wx,
    { dust: 0.42, dustTop: 2.0, runs: 0.45, mottle: 0.3 },
  );
  const plastic = weather(new MeshStandardMaterial({ color: '#19191a', roughness: 0.62, metalness: 0 }), wx, { dust: 0.24, dustTop: 1.5, mottle: 0.3 });
  const plastic2 = weather(new MeshStandardMaterial({ color: '#171718', roughness: 0.7, metalness: 0, side: DoubleSide }), wx, { dust: 0.3, dustTop: 1.3, mottle: 0.3 });
  const chassis = weather(new MeshStandardMaterial({ color: '#1e1f20', roughness: 0.78, metalness: 0.3 }), wx, { dust: 0.5, dustTop: 1.4, runs: 0.1, mottle: 0.4 });
  const slat = weather(new MeshStandardMaterial({ color: '#2b2e31', roughness: 0.45, metalness: 0.35 }), wx, { dust: 0.15, mottle: 0.3 });
  const alu = weather(new MeshStandardMaterial({ color: '#a4a8ab', roughness: 0.5, metalness: 0.7 }), wx, { dust: 0.25, dustTop: 1.5, runs: 0.3, mottle: 0.5 });
  const galv = weather(new MeshStandardMaterial({ color: '#65696b', roughness: 0.62, metalness: 0.55 }), wx, { dust: 0.45, dustTop: 1.2, mottle: 0.5 });
  const chrome = weather(new MeshStandardMaterial({ color: '#d6dadd', roughness: 0.16, metalness: 1 }), wx, { dust: 0.12, dustTop: 1.2, mottle: 0.3 });
  const glass = full
    ? new MeshPhysicalMaterial({ map: windscreenTexture(), roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2, reflectivity: 1 })
    : new MeshStandardMaterial({ map: windscreenTexture(), roughness: 0.05, metalness: 0.45, envMapIntensity: 1.6 });
  const sideGlass = full
    ? new MeshPhysicalMaterial({ color: '#0d1215', roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2, reflectivity: 1 })
    : new MeshStandardMaterial({ color: '#141a1e', roughness: 0.05, metalness: 0.45, envMapIntensity: 1.6 });
  const whiteTrim = weather(new MeshStandardMaterial({ color: '#e2e0d9', roughness: 0.45 }), wx, { dust: 0.2, mottle: 0.2 });
  const headlamp = new MeshBasicMaterial({ color: '#fff4dd' });
  const taillamp = new MeshBasicMaterial({ color: '#ff2a1a' });
  const markerAmber = new MeshBasicMaterial({ color: new Color('#ffae2a').multiplyScalar(0.7) });
  const markerRed = new MeshBasicMaterial({ color: new Color('#ff2a1a').multiplyScalar(0.65) });
  const amberLens = new MeshStandardMaterial({ color: '#d98a1c', roughness: 0.15, emissive: '#6a3400', emissiveIntensity: 0.7 });
  const clearLens = new MeshStandardMaterial({ color: '#dcd8cf', roughness: 0.12, metalness: 0.2 });
  const reflYellow = new MeshStandardMaterial({ color: '#f2b705', roughness: 0.35, emissive: '#f2b705', emissiveIntensity: 0.22 });
  const reflRed = new MeshStandardMaterial({ color: '#c8170f', roughness: 0.35, emissive: '#c8170f', emissiveIntensity: 0.3 });
  const tasselMat = new MeshStandardMaterial({ color: '#0c0c0d', roughness: 1 });
  const plateMat = weather(new MeshStandardMaterial({ map: plateTexture(), roughness: 0.45 }), wx, { dust: 0.2, mottle: 0.2 });
  const bumperArt = weather(new MeshStandardMaterial({ map: bumperArtTexture(), roughness: 0.45 }), wx, { dust: 0.22, mottle: 0.2 });
  const hazard = weather(new MeshStandardMaterial({ map: hazardStripeTexture(), roughness: 0.5 }), wx, { dust: 0.35, dustTop: 0.9, mottle: 0.3 });
  const decal = new MeshStandardMaterial({
    map: cabSideTexture(CAB),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    roughness: 0.5,
  });

  // --- Cab -------------------------------------------------------------------
  const zF = -CAB.front;
  kit.add(cabShell(full), paint);
  kit.add(new BoxGeometry(CAB.width - 0.3, 0.05, 1.0), paint, 0, CAB.roof + 0.02, -3.45); // roof panel pressing

  // Windscreen: rubber surround, glass and wipers, on the raked plane.
  // Outward normal of the raked glass: forward and a little up.
  const screenN = new Vector3(0, SCREEN.setBack, -(SCREEN.top - SCREEN.base)).normalize();
  const screenC = new Vector3(0, (SCREEN.base + SCREEN.top) / 2, -(CAB.front - SCREEN.setBack / 2));
  const onScreen = (offset: number, x = 0, y = 0, rz = 0) => {
    const o = new Object3D();
    o.position.copy(screenC).addScaledVector(screenN, offset);
    o.lookAt(o.position.clone().add(screenN));
    o.translateX(x);
    o.translateY(y);
    o.rotateZ(rz);
    o.updateMatrix();
    return o.matrix.clone();
  };
  kit.place(roundedRect(1.92, 0.84, 0.08), plastic, onScreen(0.004));
  kit.place(roundedRect(1.84, 0.75, 0.07), glass, onScreen(0.008));
  // Wipers parked along the bottom of the glass (local +x is the truck's left).
  kit.place(new BoxGeometry(0.8, 0.02, 0.016), plastic, onScreen(0.022, -0.46, -0.31, 0.05));
  kit.place(new BoxGeometry(0.8, 0.02, 0.016), plastic, onScreen(0.022, 0.42, -0.31, 0.05));

  // Side windows and door detail on both sides.
  const sideM = new Matrix4().makeRotationY(Math.PI / 2); // profile plane → +X face, forward → −Z
  const atSide = (x: number) => new Matrix4().makeTranslation(x, 0, 0).multiply(sideM);
  for (const mirror of [false, true]) {
    kit.place(sideWindow(0.04), plastic, atSide(CAB.width / 2 + 0.003), mirror);
    kit.place(sideWindow(0), sideGlass, atSide(CAB.width / 2 + 0.006), mirror);
    const d = new PlaneGeometry(CAB.front - CAB.back, CAB.roof - CAB.floor);
    d.translate((CAB.front + CAB.back) / 2, (CAB.roof + CAB.floor) / 2, 0);
    kit.place(d, decal, atSide(CAB.width / 2 + 0.004), mirror);
  }
  for (const s of [-1, 1]) {
    kit.add(new BoxGeometry(0.035, 0.035, 1.1), plastic, s * (CAB.width / 2 + 0.02), 2.86, -3.62); // rain visor
    kit.add(new BoxGeometry(0.02, 0.05, 0.1), amberLens, s * (CAB.width / 2 + 0.01), 1.62, -4.28); // side indicator
    kit.add(new CylinderGeometry(0.016, 0.016, 0.7, 8), chrome, s * (CAB.width / 2 + 0.035), 1.95, -2.86); // grab handle
    for (const y of [1.62, 2.28]) kit.add(new BoxGeometry(0.04, 0.03, 0.03), chrome, s * (CAB.width / 2 + 0.02), y, -2.86);
  }

  // Front panel: white accent strip, black cowl, grille, lamps.
  kit.add(new BoxGeometry(1.9, 0.035, 0.014), whiteTrim, 0, 1.9, zF - 0.007);
  kit.add(new BoxGeometry(1.9, 0.1, 0.03), plastic, 0, 1.97, zF - 0.012);
  kit.add(new RoundedBoxGeometry(1.16, 0.5, 0.06, 2, 0.025), plastic, 0, 1.47, zF - 0.012);
  for (let i = 0; i < 5; i++) kit.add(new BoxGeometry(1.06, 0.028, 0.03), slat, 0, 1.29 + i * 0.09, zF - 0.048);
  kit.add(new BoxGeometry(1.0, 0.045, 0.02), chrome, 0, 1.36, zF - 0.07);
  kit.add(new BoxGeometry(1.12, 0.02, 0.02), chrome, 0, 1.71, zF - 0.045);
  const lens = (r: number) => new CylinderGeometry(r, r, 0.02, seg(24, 14)).rotateX(Math.PI / 2);
  for (const s of [-1, 1]) {
    const x = s * 0.86;
    kit.add(new RoundedBoxGeometry(0.36, 0.3, 0.08, 2, 0.03), plastic, x, 1.44, zF - 0.02);
    kit.add(new BoxGeometry(0.31, 0.25, 0.02), chrome, x, 1.44, zF - 0.06);
    kit.add(lens(0.064), headlamp, s * 0.8, 1.41, zF - 0.075);
    kit.add(lens(0.047), headlamp, s * 0.93, 1.41, zF - 0.075);
    kit.add(new BoxGeometry(0.27, 0.045, 0.02), amberLens, x, 1.545, zF - 0.075);
    // Clearance lamps at the top corners of the front panel.
    kit.add(lens(0.032), amberLens, s * 0.98, 1.84, zF - 0.012);
  }

  // Bumper: body colour, painted insert, yellow plate, fog lamps, black lip.
  const zB = zF - 0.13;
  kit.add(new RoundedBoxGeometry(2.24, 0.38, 0.26, 3, 0.05), paint, 0, 0.93, zF);
  kit.add(new PlaneGeometry(1.14, 0.22), bumperArt, 0, 0.95, zB - 0.003, 0, Math.PI, 0);
  kit.add(new PlaneGeometry(0.5, 0.125), plateMat, 0, 0.95, zB - 0.007, 0, Math.PI, 0);
  for (const s of [-1, 1]) {
    kit.add(lens(0.068), chrome, s * 0.86, 0.93, zB - 0.006);
    kit.add(lens(0.052), clearLens, s * 0.86, 0.93, zB - 0.012);
  }
  kit.add(new BoxGeometry(2.04, 0.05, 0.16), plastic, 0, 0.735, zF - 0.05);
  kit.add(new BoxGeometry(0.08, 0.07, 0.1), chassis, 0.62, 0.79, zB - 0.02);

  // Mirrors on long arms, Indian style, with a spotter below each.
  for (const s of [-1, 1]) {
    kit.add(new CylinderGeometry(0.017, 0.017, 0.42, 8), plastic, s * 1.29, 2.42, zF + 0.12, 0, 0, Math.PI / 2);
    kit.add(new CylinderGeometry(0.017, 0.017, 0.42, 8), plastic, s * 1.29, 1.98, zF + 0.12, 0, 0, Math.PI / 2);
    kit.add(new CylinderGeometry(0.02, 0.02, 0.56, 8), plastic, s * 1.49, 2.22, zF + 0.1);
    kit.add(new RoundedBoxGeometry(0.08, 0.44, 0.25, 2, 0.03), plastic, s * 1.52, 2.36, zF + 0.04);
    kit.add(new PlaneGeometry(0.06, 0.4), sideGlass, s * 1.52, 2.36, zF + 0.166);
    kit.add(new RoundedBoxGeometry(0.07, 0.17, 0.17, 2, 0.03), plastic, s * 1.52, 1.98, zF + 0.04);
  }

  // Steps ahead of the front wheels, and the front mudguards.
  for (const s of [-1, 1]) {
    kit.add(new BoxGeometry(0.03, 0.6, 0.58), plastic, s * 0.95, 0.8, -4.06);
    kit.add(new BoxGeometry(0.19, 0.035, 0.5), galv, s * 1.0, 0.58, -4.06);
    kit.add(new BoxGeometry(0.19, 0.035, 0.5), galv, s * 1.0, 0.86, -4.06);
  }
  const frontGuard = new CylinderGeometry(0.58, 0.58, 0.34, seg(28, 16), 1, true, 0.25, Math.PI - 0.5).rotateZ(Math.PI / 2);
  kit.pair(frontGuard, plastic2, 0.99, R, FRONT_AXLE);
  kit.pair(new BoxGeometry(0.3, 0.38, 0.012), plastic, 0.99, 0.62, FRONT_AXLE + 0.64);

  // Air intake behind the cab, right-hand side.
  kit.add(new CylinderGeometry(0.1, 0.1, 1.9, seg(18, 10)), plastic, 0.86, 2.0, -2.57);
  kit.add(new CylinderGeometry(0.135, 0.12, 0.1, seg(18, 10)), plastic, 0.86, 3.0, -2.57);

  // Tassels at the front corners: their own small meshes so they can sway.
  const tassels: Group[] = [];
  for (const s of [-1, 1]) {
    const pivot = new Group();
    pivot.position.set(s * 1.075, 1.9, zF - 0.05);
    pivot.add(new Mesh(tasselGeometry(s > 0 ? 41 : 43), tasselMat));
    body.add(pivot);
    tassels.push(pivot);
  }

  // --- Chassis -------------------------------------------------------------
  for (const s of [-1, 1]) kit.add(new BoxGeometry(0.075, 0.26, 8.0), chassis, s * 0.45, 0.91, -0.15);
  for (const z of [-3.95, -2.55, -1.1, 0.4, 1.4, 2.6, 3.75]) kit.add(new BoxGeometry(0.83, 0.16, 0.07), chassis, 0, 0.9, z);
  kit.add(new BoxGeometry(0.72, 0.5, 1.25), chassis, 0, 0.82, -3.55); // engine under the cab
  kit.add(new BoxGeometry(0.42, 0.36, 0.62), chassis, 0, 0.78, -2.62); // gearbox
  kit.add(new CylinderGeometry(0.045, 0.045, 4.0, 10), galv, 0, 0.62, -0.35, Math.PI / 2);

  // Right side (seen in the hero): battery box and fuel tank. Left: silencer, air tanks, tool box.
  kit.add(new BoxGeometry(0.42, 0.4, 0.56), plastic, 0.72, 0.82, -2.15);
  kit.add(new RoundedBoxGeometry(0.46, 0.48, 1.0, 3, 0.06), alu, 0.75, 0.8, -1.0);
  for (const z of [-1.3, -0.7]) kit.add(new BoxGeometry(0.48, 0.5, 0.04), chassis, 0.75, 0.8, z);
  kit.add(new CylinderGeometry(0.05, 0.05, 0.05, 12), chrome, 0.75, 1.06, -1.32);
  kit.add(new CylinderGeometry(0.16, 0.16, 0.7, seg(18, 10)), chassis, -0.72, 0.75, -2.1, Math.PI / 2);
  for (const z of [-1.1, -0.2]) kit.add(new CylinderGeometry(0.12, 0.12, 0.75, seg(18, 10)), galv, -0.72, 0.8, z, Math.PI / 2);
  kit.add(new BoxGeometry(0.46, 0.38, 0.7), plastic, -0.75, 0.8, 0.85);

  // Side under-run guards between the axles.
  for (const s of [-1, 1]) {
    for (const y of [0.5, 0.8]) kit.add(new BoxGeometry(0.05, 0.1, 3.9), galv, s * 1.17, y, -0.55);
    for (const z of [-2.3, -0.6, 1.2]) kit.add(new BoxGeometry(0.04, 0.72, 0.06), galv, s * 1.15, 0.84, z);
  }

  // Axles and leaf springs: they stay put while the body rides on them.
  axleKit.add(new BoxGeometry(1.62, 0.1, 0.11), chassis, 0, R, FRONT_AXLE);
  axleKit.add(new CylinderGeometry(0.085, 0.085, 1.5, 14), chassis, 0, R, REAR_AXLE, 0, 0, Math.PI / 2);
  axleKit.add(new SphereGeometry(0.21, 16, 12), chassis, 0, R, REAR_AXLE + 0.04);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) axleKit.add(new BoxGeometry(0.07, 0.03, 1.2 - k * 0.28), galv, s * 0.45, 0.66 - k * 0.035, FRONT_AXLE);
    for (let k = 0; k < 4; k++) axleKit.add(new BoxGeometry(0.08, 0.035, 1.5 - k * 0.3), galv, s * 0.45, 0.7 - k * 0.04, REAR_AXLE);
  }

  // --- Body ------------------------------------------------------------------
  const boxLen = BOX.rear - BOX.front;
  const boxH = BOX.top - BOX.bottom;
  const boxCZ = (BOX.front + BOX.rear) / 2;
  const boxCY = (BOX.top + BOX.bottom) / 2;
  // The painted panels carry their own dust; here they get gloss variation and occlusion.
  // Semi-gloss: painted panels show a soft reflection of the sky, which is most of what makes them read as metal.
  const panel = (map: Texture, bumpMap: Texture | null = null) =>
    weather(new MeshStandardMaterial({ color: '#ffffff', map, bumpMap, bumpScale: 1.5, roughness: 0.3, metalness: 0.05 }), wx, { dust: 0, runs: 0, mottle: 0.3 });
  const sideBump = full ? boxSideBumpTexture() : null;
  const roof = weather(new MeshStandardMaterial({ color: '#c8c6bf', roughness: 0.65, metalness: 0.2 }), wx, { dust: 0.1, mottle: 0.5 });
  const container = new Mesh(new BoxGeometry(BOX.width, boxH, boxLen), [
    panel(boxSideTexture(opts.logo, 'right', opts.anisotropy), sideBump), // +X face reads rear → cab
    panel(boxSideTexture(opts.logo, 'left', opts.anisotropy), sideBump),
    roof,
    chassis,
    panel(boxRearTexture(opts.logo, opts.anisotropy)),
    panel(boxFrontTexture(opts.logo, opts.anisotropy)),
  ]);
  container.position.set(0, boxCY, boxCZ);
  body.add(container);

  // Aluminium extrusions: top and bottom rails, headers, corner posts.
  const hw = BOX.width / 2;
  for (const s of [-1, 1]) {
    kit.add(new BoxGeometry(0.07, 0.11, boxLen + 0.04), alu, s * (hw + 0.01), BOX.top - 0.045, boxCZ);
    kit.add(new BoxGeometry(0.08, 0.18, boxLen + 0.04), alu, s * (hw + 0.015), BOX.bottom + 0.08, boxCZ);
    for (const z of [BOX.front - 0.005, BOX.rear + 0.005]) kit.add(new BoxGeometry(0.09, boxH, 0.09), alu, s * (hw + 0.005), boxCY, z);
  }
  for (const z of [BOX.front - 0.015, BOX.rear + 0.015]) kit.add(new BoxGeometry(BOX.width + 0.06, 0.11, 0.07), alu, 0, BOX.top - 0.045, z);
  kit.add(new BoxGeometry(BOX.width + 0.06, 0.18, 0.08), alu, 0, BOX.bottom + 0.08, BOX.rear + 0.02);

  // Floor cross-bearers on a sub-frame over the chassis rails.
  const bearers = 17;
  for (let i = 0; i < bearers; i++) {
    const z = BOX.front + 0.2 + (i * (boxLen - 0.4)) / (bearers - 1);
    kit.add(new BoxGeometry(BOX.width - 0.04, 0.09, 0.07), chassis, 0, BOX.bottom - 0.045, z);
  }
  for (const s of [-1, 1]) kit.add(new BoxGeometry(0.12, 0.07, boxLen - 0.1), chassis, s * 0.45, 1.075, boxCZ);

  // Retro-reflective tape: yellow along the sides, red across the back.
  for (const s of [-1, 1]) {
    for (let z = BOX.front + 0.35; z < BOX.rear - 0.3; z += 0.75) kit.add(new BoxGeometry(0.006, 0.05, 0.46), reflYellow, s * (hw + 0.058), BOX.bottom + 0.08, z);
    for (const z of [BOX.front + 0.6, boxCZ, BOX.rear - 0.6]) kit.add(new BoxGeometry(0.012, 0.035, 0.08), markerAmber, s * (hw + 0.058), BOX.bottom + 0.145, z);
    // Clearance lamps at the top corners: amber ahead, red behind (dimmer than the tail lamps).
    kit.add(new BoxGeometry(0.09, 0.05, 0.03), markerAmber, s * (hw - 0.09), BOX.top - 0.13, BOX.front - 0.02);
    kit.add(new BoxGeometry(0.09, 0.05, 0.03), markerRed, s * (hw - 0.09), BOX.top - 0.13, BOX.rear + 0.035);
  }
  for (let x = -hw + 0.1; x < hw - 0.3; x += 0.5) kit.add(new BoxGeometry(0.4, 0.05, 0.006), reflRed, x + 0.2, BOX.bottom + 0.08, BOX.rear + 0.062);

  // Rear door hardware: hinges, four lock rods with keepers and handles.
  const zR = BOX.rear;
  for (const s of [-1, 1]) for (const y of [1.55, 2.25, 2.95, 3.6]) kit.add(new BoxGeometry(0.1, 0.07, 0.05), galv, s * (hw - 0.06), y, zR + 0.03);
  for (const x of [-0.9, -0.32, 0.32, 0.9]) {
    kit.add(new CylinderGeometry(0.017, 0.017, boxH - 0.27, 8), galv, x, boxCY - 0.02, zR + 0.045);
    for (const y of [BOX.bottom + 0.24, BOX.top - 0.2]) kit.add(new BoxGeometry(0.07, 0.06, 0.05), galv, x, y, zR + 0.03);
    kit.add(new BoxGeometry(0.035, 0.26, 0.03), galv, x + 0.05, 1.72, zR + 0.075);
    kit.add(new BoxGeometry(0.06, 0.035, 0.04), galv, x + 0.025, 1.84, zR + 0.06);
  }

  // Lamp bar, combination lamps, rear plate, and the striped rear under-run bar.
  kit.add(new BoxGeometry(2.3, 0.05, 0.05), galv, 0, 1.1, zR - 0.02);
  for (const s of [-1, 1]) {
    kit.add(new BoxGeometry(0.44, 0.17, 0.07), plastic, s * 0.9, 1.0, zR - 0.01);
    kit.add(new BoxGeometry(0.17, 0.12, 0.012), taillamp, s * 1.02, 1.0, zR + 0.03);
    kit.add(new BoxGeometry(0.09, 0.12, 0.012), amberLens, s * 0.87, 1.0, zR + 0.03);
    kit.add(new BoxGeometry(0.08, 0.12, 0.012), clearLens, s * 0.76, 1.0, zR + 0.03);
  }
  kit.add(new PlaneGeometry(0.5, 0.125), plateMat, 0, 1.0, zR + 0.03);
  kit.add(new BoxGeometry(2.3, 0.14, 0.1), hazard, 0, 0.48, zR + 0.04);
  for (const s of [-1, 1]) kit.add(new BoxGeometry(0.09, 0.6, 0.09), chassis, s * 0.62, 0.76, zR - 0.02);

  // Rear mudguards over the duals, and mud flaps with red reflectors.
  const rearGuard = new CylinderGeometry(0.56, 0.56, 0.64, seg(28, 16), 1, true, 0.35, Math.PI - 0.7).rotateZ(Math.PI / 2);
  kit.pair(rearGuard, plastic2, 0.95, R, REAR_AXLE);
  for (const s of [-1, 1]) {
    kit.add(new BoxGeometry(0.58, 0.5, 0.012), plastic, s * 0.95, 0.47, REAR_AXLE + 0.62);
    kit.add(lens(0.035), reflRed, s * 0.95, 0.62, REAR_AXLE + 0.632);
  }

  kit.build(body);
  axleKit.build(group);

  // --- Wheels: one instanced mesh per part, six instances each ---------------
  const slots: { x: number; z: number; flip: boolean }[] = [];
  for (const s of [-1, 1]) {
    slots.push({ x: s * 0.99, z: FRONT_AXLE, flip: s < 0 });
    slots.push({ x: s * 1.1, z: REAR_AXLE, flip: s < 0 });
    slots.push({ x: s * 0.8, z: REAR_AXLE, flip: s < 0 });
  }
  const profile = [
    [0.27, -0.1],
    [0.33, -0.121],
    [0.4, -0.128],
    [0.452, -0.121],
    [0.477, -0.106],
    [0.489, -0.082],
    [0.492, 0],
    [0.489, 0.082],
    [0.477, 0.106],
    [0.452, 0.121],
    [0.4, 0.128],
    [0.33, 0.121],
    [0.27, 0.1],
  ].map(([r, a]) => new Vector2(r, a));
  const tyreTex = tyreTexture();
  const rubber = weather(new MeshStandardMaterial({ map: tyreTex, bumpMap: full ? tyreTex : null, bumpScale: 4, roughness: 0.92 }), wx, {
    dust: 0.2,
    dustTop: 1.1,
    mottle: 0.25,
    dustColor: '#8c765c',
  });
  const steel = weather(new MeshStandardMaterial({ color: '#5c6062', roughness: 0.55, metalness: 0.7, side: DoubleSide }), wx, { dust: 0.4, dustTop: 1 });
  const rimFace = weather(new MeshStandardMaterial({ color: '#9a9a9a', map: rimTexture(), roughness: 0.55, metalness: 0.45 }), wx, { dust: 0.4, dustTop: 1, mottle: 0.3 });
  const toAxle = (g: BufferGeometry) => g.rotateZ(-Math.PI / 2); // Y-axis primitives → axle along X, outer face +X

  const nuts: BufferGeometry[] = [toAxle(new CylinderGeometry(0.095, 0.1, 0.09, 18)).translate(0.115, 0, 0)];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    nuts.push(toAxle(new CylinderGeometry(0.018, 0.018, 0.035, 6)).translate(0.088, Math.cos(a) * 0.145, Math.sin(a) * 0.145));
  }
  const cap = merge([
    toAxle(new CylinderGeometry(0.07, 0.075, 0.06, 20)).translate(0.19, 0, 0),
    toAxle(new SphereGeometry(0.07, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2)).scale(0.6, 1, 1).translate(0.22, 0, 0),
  ]);
  const wheelParts: [BufferGeometry, Material][] = [
    [toAxle(new LatheGeometry(profile, seg(56, 30))), rubber],
    [toAxle(new CylinderGeometry(0.268, 0.268, 0.2, seg(28, 16), 1, true)), steel],
    [new CircleGeometry(0.268, seg(32, 18)).rotateY(Math.PI / 2).translate(0.07, 0, 0), rimFace],
    [merge(nuts), steel],
    [cap, chrome],
  ];
  const wheelMeshes = wheelParts.map(([geo, mat]) => {
    const m = new InstancedMesh(geo, mat, slots.length);
    m.frustumCulled = false;
    group.add(m);
    return m;
  });
  const wm = new Matrix4();
  const flipY = new Matrix4().makeRotationY(Math.PI);
  const placeWheels = (spin: number) => {
    slots.forEach((w, i) => {
      wm.makeRotationX(spin);
      if (w.flip) wm.multiply(flipY);
      wm.setPosition(w.x, R, w.z);
      for (const m of wheelMeshes) m.setMatrixAt(i, wm);
    });
    for (const m of wheelMeshes) m.instanceMatrix.needsUpdate = true;
  };
  placeWheels(0);

  // --- Light: contact shadow, headlamp glow and beams on the road ------------
  const truckLen = -zB + BOX.rear;
  const shadow = new Mesh(
    new PlaneGeometry(3.4, truckLen + 1.6),
    new MeshBasicMaterial({ map: radialTexture('rgba(0,0,0,0.78)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.012, (zB + BOX.rear) / 2);
  group.add(shadow);

  // Headlamps light the road for real. Each lamp is a focused warm halogen
  // beam down the lane; a wide, dim spill between them lights the first few
  // metres and is what the polished wheel tracks reflect back toward a camera
  // off to the side. Spot lights face forward, so none of it lands on the cab.
  for (const s of [-1, 1]) {
    const lamp = new SpotLight('#ffe2b4', full ? 260 : 220, 80, 0.4, 0.8, 1);
    lamp.position.set(s * 0.84, 1.41, zF - 0.16);
    lamp.target.position.set(s * 0.55, 0, zF - 16);
    group.add(lamp, lamp.target);
  }
  const spill = new SpotLight('#ffe6c0', full ? 26 : 22, 30, 1.2, 1, 1.6);
  spill.position.set(0, 1.35, zF - 0.3);
  spill.target.position.set(0, 0, zF - 6);
  group.add(spill, spill.target);

  // Glare: a hot core with a quick falloff, as a camera sees a lamp, rather than a broad disc.
  const glowMat = new MeshBasicMaterial({ map: glareTexture(), transparent: true, depthWrite: false, blending: 2, side: DoubleSide });
  const glows = new InstancedMesh(new PlaneGeometry(1, 1), glowMat, 4);
  const m4 = new Matrix4();
  [-0.8, -0.93, 0.8, 0.93].forEach((x, i) => {
    const big = i % 2 === 0;
    m4.compose(new Vector3(x, 1.41, zF - 0.1), group.quaternion, new Vector3(big ? 1.1 : 0.8, big ? 0.62 : 0.46, 1));
    glows.setMatrixAt(i, m4);
  });
  group.add(glows);

  const tailGlowMat = glowMat.clone();
  tailGlowMat.map = radialTexture('rgba(255,60,40,0.55)', 'rgba(255,60,40,0)');
  for (const s of [-1, 1]) {
    const tg = new Mesh(new PlaneGeometry(0.5, 0.32), tailGlowMat);
    tg.position.set(s * 1.0, 1.0, zR + 0.08);
    tg.renderOrder = 2;
    group.add(tg);
  }

  return {
    group,
    update(time: number, distance: number) {
      placeWheels(-distance / R);
      // Suspension: a slow heave with a quicker road-texture shimmer, and a little roll.
      body.position.y = Math.sin(time * 1.7) * 0.012 + Math.sin(time * 9.3) * 0.004;
      body.rotation.z = Math.sin(time * 0.9) * 0.004;
      body.rotation.x = Math.sin(time * 1.3 + 1) * 0.0025;
      // Tassels swing a beat behind the cab.
      tassels.forEach((t, i) => {
        t.rotation.x = Math.sin(time * 2.1 + i) * 0.05 + 0.03;
        t.rotation.z = Math.sin(time * 1.6 + i * 2) * 0.03;
      });
    },
  };
}
