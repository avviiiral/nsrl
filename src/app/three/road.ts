import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { vec3 } from './environment';
import { ROAD, leafTexture, radialTexture, rng, roadTextures } from './textures';

/**
 * The carriageway and everything that streams past the truck.
 *
 * The truck never moves; the world does. The road surface scrolls its
 * texture, and roadside furniture is instanced and recycled as it passes the
 * camera, so the cost is fixed no matter how long the page stays open.
 */
export interface Road {
  group: Group;
  update(dt: number, speed: number): void;
}

// Props are recycled this far behind the truck and reappear this far ahead:
// both just beyond the ring of hills (radius 250), so none ever pops in view.
const NEAR = 262;
const FAR = -262;
const SPAN = NEAR - FAR;

interface Stream {
  mesh: InstancedMesh;
  z: Float32Array;
  place: (i: number, z: number, m: Matrix4) => void;
}

export function buildRoad(opts: { quality: 'full' | 'lite'; anisotropy: number }): Road {
  const group = new Group();
  const full = opts.quality === 'full';

  // --- Surface ----------------------------------------------------------------
  const { map: tex, roughness: gloss } = roadTextures(opts.anisotropy);
  const length = SPAN + 40;
  tex.repeat.set(1, length / ROAD.tile);
  gloss.repeat.copy(tex.repeat);
  const surface = new Mesh(
    new PlaneGeometry(ROAD.width, length),
    new MeshStandardMaterial({ map: tex, roughnessMap: gloss, roughness: 1, metalness: 0, bumpMap: opts.quality === 'full' ? tex : null, bumpScale: 0.6 }),
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.set(0, 0, (NEAR + FAR) / 2);
  surface.receiveShadow = true;
  group.add(surface);

  // Verge and farmland out to the hills, drawn procedurally and moved with the road.
  const fields = fieldsMaterial();
  const verge = new Mesh(new PlaneGeometry(2 * NEAR, 2 * NEAR), fields.material);
  verge.rotation.x = -Math.PI / 2;
  verge.position.y = -0.03;
  verge.receiveShadow = true;
  group.add(verge);

  // --- Street furniture ----------------------------------------------------------
  const streams: Stream[] = [];
  const stream = (mesh: InstancedMesh, spacing: number, offset: number, place: Stream['place']) => {
    const z = new Float32Array(mesh.count);
    const m = new Matrix4();
    for (let i = 0; i < mesh.count; i++) {
      z[i] = NEAR - offset - i * spacing;
      place(i, z[i], m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    streams.push({ mesh, z, place });
  };
  const at = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) =>
    new Matrix4().compose(new Vector3(x, y, z), new Quaternion(), new Vector3(sx, sy, sz));

  // Kilometre stones on the left verge: white body, yellow national-highway cap.
  const stoneGap = 40;
  const stoneCount = Math.ceil(SPAN / stoneGap);
  const stoneBody = new InstancedMesh(new BoxGeometry(0.42, 0.62, 0.18), new MeshStandardMaterial({ color: '#e9e7e1', roughness: 0.8 }), stoneCount);
  const capGeo = new CylinderGeometry(0.21, 0.21, 0.18, 16, 1, false, 0, Math.PI);
  capGeo.rotateZ(Math.PI / 2);
  capGeo.rotateY(Math.PI / 2);
  const stoneCap = new InstancedMesh(capGeo, new MeshStandardMaterial({ color: '#f6b900', roughness: 0.6 }), stoneCount);
  const stoneX = -ROAD.width / 2 - 0.8;
  stream(stoneBody, stoneGap, 6, (i, z, m) => stoneBody.setMatrixAt(i, m.copy(at(stoneX, 0.31, z))));
  stream(stoneCap, stoneGap, 6, (i, z, m) => stoneCap.setMatrixAt(i, m.copy(at(stoneX, 0.62, z))));

  // Delineator posts on both verges, with a reflector that catches the headlamps.
  const postGap = full ? 16 : 24;
  const postCount = Math.ceil(SPAN / postGap) * 2;
  const posts = new InstancedMesh(new BoxGeometry(0.1, 0.9, 0.1), new MeshStandardMaterial({ color: '#d8d6cf', roughness: 0.7 }), postCount);
  const reflectors = new InstancedMesh(new BoxGeometry(0.11, 0.12, 0.11), new MeshBasicMaterial({ color: '#ffb02e' }), postCount);
  const postX = (i: number) => (i % 2 ? 1 : -1) * (ROAD.width / 2 + 0.25);
  stream(posts, postGap / 2, 0, (i, z, m) => posts.setMatrixAt(i, m.copy(at(postX(i), 0.45, z))));
  stream(reflectors, postGap / 2, 0, (i, z, m) => reflectors.setMatrixAt(i, m.copy(at(postX(i), 0.78, z))));

  // Street lights on the far (left) verge, arms reaching over the carriageway.
  // Every camera shot sits on the near side, so no pole ever crosses the lens.
  const lampGap = full ? 46 : 64;
  const lampCount = Math.ceil(SPAN / lampGap);
  const poleMat = new MeshStandardMaterial({ color: '#4a4f53', roughness: 0.6, metalness: 0.5 });
  const poles = new InstancedMesh(new CylinderGeometry(0.09, 0.13, 9, 8), poleMat, lampCount);
  const arms = new InstancedMesh(new BoxGeometry(2.4, 0.1, 0.12), poleMat, lampCount);
  const heads = new InstancedMesh(new BoxGeometry(0.7, 0.14, 0.32), new MeshBasicMaterial({ color: '#ffe2b0' }), lampCount);
  const glowMat = new MeshBasicMaterial({
    map: radialTexture('rgba(255,200,130,0.9)', 'rgba(255,200,130,0)'),
    transparent: true,
    depthWrite: false,
    blending: 2,
  });
  const glows = new InstancedMesh(new PlaneGeometry(2.3, 2.3), glowMat, lampCount);
  const poolMat = new MeshBasicMaterial({
    map: radialTexture('rgba(255,190,120,0.28)', 'rgba(255,190,120,0)'),
    transparent: true,
    depthWrite: false,
    blending: 2,
  });
  const poolGeo = new PlaneGeometry(9, 9);
  poolGeo.rotateX(-Math.PI / 2);
  const pools = new InstancedMesh(poolGeo, poolMat, lampCount);
  const poleX = -(ROAD.width / 2 + 1.1);
  glows.visible = pools.visible = false; // daylight: street lamps are off
  const rail = new MeshStandardMaterial({ color: '#b9c0c4', metalness: 0.7, roughness: 0.35 });
  for (const x of [-9, 9]) {
    const beam = new Mesh(new BoxGeometry(0.08, 0.3, 600), rail);
    beam.position.set(x, 0.7, 0);
    group.add(beam);
  }
  stream(poles, lampGap, 20, (i, z, m) => poles.setMatrixAt(i, m.copy(at(poleX, 4.5, z))));
  stream(arms, lampGap, 20, (i, z, m) => arms.setMatrixAt(i, m.copy(at(poleX + 1.15, 8.95, z))));
  stream(heads, lampGap, 20, (i, z, m) => heads.setMatrixAt(i, m.copy(at(poleX + 2.2, 8.85, z))));
  stream(glows, lampGap, 20, (i, z, m) => glows.setMatrixAt(i, m.copy(at(poleX + 2.2, 8.7, z))));
  stream(pools, lampGap, 20, (i, z, m) => pools.setMatrixAt(i, m.copy(at(poleX + 3.2, 0.015, z))));

  // Oncoming traffic in the right-hand lane (India drives on the left): just
  // headlamp pairs, which is all you see of a lorry at dusk. They appear far
  // off and dip away (shrink) before they reach the cameras, as if over a crest.
  const carCount = full ? 3 : 2;
  const carLamps = new InstancedMesh(new PlaneGeometry(1.6, 1.6), glowMat.clone(), carCount * 2);
  carLamps.visible = false;
  (carLamps.material as MeshBasicMaterial).map = radialTexture('rgba(255,248,230,1)', 'rgba(255,248,230,0)');
  const carGap = SPAN / carCount;
  stream(carLamps, carGap / 2, 30, (i, z, m) => {
    const car = Math.floor(i / 2);
    const side = i % 2 ? 0.8 : -0.8;
    carLamps.setMatrixAt(i, m.copy(at(1.8 + side, 0.9, NEAR - 30 - car * carGap)));
  });
  const CAR_GONE = -55;
  const carZ = new Float32Array(carCount).map((_, c) => CAR_GONE - 10 - c * ((CAR_GONE - FAR) / carCount));

  // Trees: a whitewashed avenue on the left verge, a set-back row on the right
  // (beyond every camera position, so none crosses the lens), and neem and
  // eucalyptus standing alone in the fields.
  const barkMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.5 });
  const leafMat = new MeshStandardMaterial({
    vertexColors: true,
    map: leafTexture(),
    alphaTest: 0.45,
    side: DoubleSide,
    roughness: 1,
    envMapIntensity: 0.5,
  });
  // Keep the crown's rounded normals on both faces of each card (three.js flips them on back faces).
  leafMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;');
  };
  leafMat.customProgramCacheKey = () => 'leaf-cards';
  const treeRand = rng(23);
  const up = new Vector3(0, 1, 0);
  const trees = (kind: TreeKind, spacing: number, offset: number) => {
    const count = Math.ceil(SPAN / spacing);
    const mesh = new InstancedMesh(treeGeometry(kind, full), [barkMat, leafMat], count);
    const spots = Array.from({ length: count }, (_, i) => {
      const side = treeRand() < 0.5 ? -1 : 1;
      const x = i % 4 === 0 ? -(26 + treeRand() * 6) : i % 4 === 1 ? 24 + treeRand() * 6 : side * (30 + treeRand() * 150);
      const s = 0.75 + treeRand() * 0.5;
      const v = 0.8 + treeRand() * 0.35;
      mesh.setColorAt(i, new Color(v, v * (0.92 + treeRand() * 0.16), v * 0.95));
      return { x, q: new Quaternion().setFromAxisAngle(up, treeRand() * Math.PI * 2), s: new Vector3(s, s * (0.85 + treeRand() * 0.3), s) };
    });
    const p = new Vector3();
    stream(mesh, spacing, offset, (i, z, m) => mesh.setMatrixAt(i, m.compose(p.set(spots[i].x, 0, z), spots[i].q, spots[i].s)));
  };
  trees('neem', full ? 6 : 10, 3);
  trees('eucalyptus', full ? 8 : 13, 7);

  // Glow sprites face the camera by facing +Z; good enough for a chase camera,
  // and they are additive, so seen edge-on they simply vanish.
  const scratch = new Matrix4();
  const pos = new Vector3();
  const quat = new Quaternion();
  const scl = new Vector3();
  const dummy = new Object3D();

  return {
    group,
    update(dt: number, speed: number) {
      const move = speed * dt;
      tex.offset.y = (tex.offset.y + move / ROAD.tile) % 1;
      gloss.offset.y = tex.offset.y;
      fields.drive.value += move;

      for (const s of streams) {
        if (s.mesh === carLamps) continue;
        for (let i = 0; i < s.z.length; i++) {
          s.z[i] += move;
          if (s.z[i] > NEAR) s.z[i] -= SPAN;
          s.mesh.getMatrixAt(i, scratch);
          scratch.decompose(pos, quat, scl);
          pos.z = s.z[i];
          scratch.compose(pos, quat, scl);
          s.mesh.setMatrixAt(i, scratch);
        }
        s.mesh.instanceMatrix.needsUpdate = true;
      }

      // Oncoming vehicles close at their own speed plus ours.
      for (let c = 0; c < carZ.length; c++) {
        carZ[c] += move + 22 * dt;
        if (carZ[c] > CAR_GONE) carZ[c] -= CAR_GONE - FAR;
        const fade = Math.min(1, Math.max(0, (CAR_GONE - carZ[c]) / 40));
        for (const side of [-0.8, 0.8]) {
          dummy.position.set(1.8 + side, 0.9, carZ[c]);
          dummy.scale.setScalar(fade);
          dummy.updateMatrix();
          carLamps.setMatrixAt(c * 2 + (side > 0 ? 1 : 0), dummy.matrix);
        }
      }
      carLamps.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * Farmland on the Malwa plateau in December, drawn in the shader so it never
 * tiles: plots of ploughed black soil, young wheat, pale stubble and fallow
 * scrub, with furrows and grass bunds between them, behind a verge of dust
 * and dry grass. `drive` (metres travelled) slides it all toward the camera.
 * Detail finer than a pixel fades to its average, so distant fields never shimmer.
 */
function fieldsMaterial(): { material: MeshStandardMaterial; drive: { value: number } } {
  // shortcut: float precision blurs the finest detail after several hours of continuous driving; wrap `drive` if a page is ever left open that long.
  const drive = { value: 0 };
  const c = (hex: string) => vec3(new Color(hex));
  const glsl = /* glsl */ `
    uniform float uDrive;
    varying vec2 vGround;
    float fHash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float fNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(fHash(i), fHash(i + vec2(1, 0)), f.x), mix(fHash(i + vec2(0, 1)), fHash(i + vec2(1, 1)), f.x), f.y);
    }
    vec3 fields(vec2 p, float px) {
      // px: metres per pixel here. lod(period) is 1 while a pattern spans several pixels.
      #define lod(period) (1.0 - smoothstep(0.25, 0.7, px / (period)))
      const vec3 DUST = ${c('#7d6b54')};
      const vec3 GRASS = ${c('#6a5f40')};
      const vec3 SOIL = ${c('#29231e')};
      const vec3 WHEAT = ${c('#5b7330')};
      const vec3 STUBBLE = ${c('#a48d5e')};
      const vec3 BUND = ${c('#464b29')};
      float grain = (fNoise(p * 3.1) - 0.5) * lod(0.32) + (fNoise(p * 0.9) - 0.5) * 0.6 * lod(1.1);
      float ax = abs(p.x);

      // Verge: compacted dust beside the tarmac, then dry grass with bare patches.
      vec3 col = mix(DUST, GRASS, smoothstep(6.5, 9.0, ax + (fNoise(p * 0.35) - 0.5) * 2.5));
      col = mix(col, SOIL, smoothstep(0.55, 0.8, fNoise(p * 0.22 + 9.0)) * 0.45 * step(9.0, ax));

      // Plots from 14 m out: columns 34 m wide, cut into 38–72 m lengths.
      float u = ax - 14.0;
      if (u > 0.0) {
        float side = step(0.0, p.x);
        float cIdx = floor(u / 34.0);
        float len = 38.0 + 34.0 * fHash(vec2(cIdx, side + 4.0));
        float zz = p.y + 211.0 * fHash(vec2(cIdx + 9.0, side));
        float rIdx = floor(zz / len);
        vec2 id = vec2(cIdx + side * 61.0, rIdx);
        vec2 f = vec2(u - cIdx * 34.0, zz - rIdx * len);
        float kind = fHash(id);
        float along = fHash(id + 17.0) < 0.5 ? f.x : f.y;
        float furrow = cos(6.2832 * along / 0.8) * lod(0.8);
        vec3 crop;
        if (kind < 0.34) {
          crop = SOIL * (1.0 + 0.4 * furrow + 0.5 * grain);
        } else if (kind < 0.68) {
          float stand = smoothstep(0.2, 0.6, fNoise(p * 0.12 + kind * 50.0)) * (0.8 + 0.2 * cos(6.2832 * along / 0.3) * lod(0.3));
          crop = mix(SOIL, WHEAT * (1.0 + 0.35 * grain), stand);
        } else if (kind < 0.88) {
          crop = mix(SOIL, STUBBLE, 0.75 + 0.25 * furrow) * (1.0 + 0.45 * grain);
        } else {
          crop = mix(GRASS, SOIL, smoothstep(0.35, 0.7, fNoise(p * 0.5 + kind * 30.0))) * (1.0 + 0.4 * grain);
        }
        float edge = min(min(f.x, 34.0 - f.x), min(f.y, len - f.y));
        crop = mix(BUND * (1.0 + 0.4 * grain), crop, smoothstep(0.6 - px, 0.6 + px, edge));
        col = mix(col, crop, smoothstep(0.0, 1.5, u));
      }
      // Broad differences in moisture and soil, so no two stretches match.
      return col * (0.85 + 0.3 * fNoise(p * 0.017 + 5.0)) * (1.0 + 0.3 * grain);
    }
  `;
  const material = new MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uDrive'] = drive;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${glsl}`)
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nvec2 gp = vec2(vGround.x, vGround.y - uDrive);\ndiffuseColor.rgb = fields(gp, length(fwidth(gp)));',
      );
  };
  return { material, drive };
}

type TreeKind = 'neem' | 'eucalyptus';

/**
 * One tree, in two groups: wood (group 0) and leaves (group 1). Neem: a short
 * trunk, two limbs and a broad crown. Eucalyptus: a tall pale trunk with a
 * thin, high crown. Both trunks are whitewashed at the base with a red band,
 * as roadside trees are in India. The crown is crossed cards of leaves
 * scattered through an ellipsoid; their normals point out from its centre, so
 * it shades as one rounded mass, darker underneath and inside.
 */
function treeGeometry(kind: TreeKind, full: boolean): BufferGeometry {
  const neem = kind === 'neem';
  const rand = rng(neem ? 5 : 9);
  const colour = (g: BufferGeometry, at: (p: Vector3) => Color) => {
    const pos = g.attributes['position'];
    const cols = new Float32Array(pos.count * 3);
    const p = new Vector3();
    for (let i = 0; i < pos.count; i++) at(p.fromBufferAttribute(pos, i)).toArray(cols, i * 3);
    g.setAttribute('color', new BufferAttribute(cols, 3));
    return g;
  };

  const white = new Color('#d8d4c8');
  const red = new Color('#9a3328');
  const bark = new Color(neem ? '#3a2f27' : '#8f8a7c');
  const trunkH = neem ? 3.4 : 8;
  const [rTop, rBase] = neem ? [0.17, 0.27] : [0.11, 0.18];
  const radius = (y: number) => rBase + ((rTop - rBase) * y) / trunkH;
  // The trunk in three painted lengths: whitewash, red band, bark.
  const wood: BufferGeometry[] = ([[0, 0.9, white], [0.9, 1.15, red], [1.15, trunkH, bark]] as const).map(([y0, y1, c]) => {
    const part = new CylinderGeometry(radius(y1), radius(y0), y1 - y0, 8, 1, true);
    part.translate(0, (y0 + y1) / 2, 0);
    return colour(part, () => c);
  });
  if (neem) {
    for (const a of [0.7, -0.9]) {
      const limb = new CylinderGeometry(0.08, 0.13, 2.2, 6, 1, true);
      limb.translate(0, 1.1, 0);
      limb.rotateZ(a);
      limb.rotateY(rand() * 6.28);
      limb.translate(0, trunkH - 0.6, 0);
      wood.push(colour(limb, () => bark));
    }
  }

  const leaf = new Color(neem ? '#34431f' : '#56603e');
  const shade = leaf.clone().multiplyScalar(0.3);
  const [cy, rx, ry, clumps, size] = neem ? [5.2, 2.6, 1.3, full ? 18 : 11, 2.3] : [8.6, 1.2, 2.4, full ? 13 : 8, 1.5];
  const centre = new Vector3(0, cy, 0);
  const radii = new Vector3(rx, ry, rx);
  const leaves: BufferGeometry[] = [];
  for (let n = 0; n < clumps; n++) {
    const at = new Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize().multiplyScalar(0.35 + 0.65 * Math.cbrt(rand())).multiply(radii).add(centre);
    const s = size * (0.75 + rand() * 0.5);
    const yaw = rand() * Math.PI;
    for (let k = 0; k < 3; k++) {
      const card = new PlaneGeometry(s, s);
      card.rotateX((rand() - 0.5) * 0.9);
      card.rotateY(yaw + (k * Math.PI) / 3);
      card.translate(at.x, at.y, at.z);
      const pos = card.attributes['position'];
      const nrm = card.attributes['normal'];
      const p = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).sub(centre).divide(radii);
        p.y += 0.35; // a little sky light from above on every leaf
        p.normalize();
        nrm.setXYZ(i, p.x, p.y, p.z);
      }
      leaves.push(colour(card, (q) => {
        const e = q.clone().sub(centre).divide(radii);
        return shade.clone().lerp(leaf, Math.min(1, Math.max(0, 0.5 + 0.4 * e.y + 0.15 * (Math.min(1, e.length()) - 0.6))));
      }));
    }
  }
  return mergeGeometries([mergeGeometries(wood, false)!, mergeGeometries(leaves, false)!], true)!;
}
