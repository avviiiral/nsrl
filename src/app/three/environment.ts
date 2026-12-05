import {
  BackSide,
  BufferAttribute,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  ShaderChunk,
  SphereGeometry,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { horizonLightsTexture } from './textures';

/**
 * Dusk on an open highway: a clouded sky with a low sun ahead, hills on the
 * horizon, town lights, haze that is warm toward the sun and cool away from
 * it, and the lights that model the truck.
 */
export const PALETTE = {
  zenith: new Color('#0a0f1c'),
  upper: new Color('#1d2440'),
  horizon: new Color('#c9683f'),
  /** Horizon with the sun behind you: dusty peach under a faint warm band. */
  horizonAway: new Color('#9a6048'),
  belt: new Color('#a8705e'),
  haze: new Color('#3b2f36'),
  hazeAway: new Color('#302a32'),
  sun: new Color('#ffb27a'),
  cloudSun: new Color('#d9845a'),
  cloudAway: new Color('#76606a'),
  cloudHigh: new Color('#262638'),
};

export interface Environment {
  group: Group;
  envMap: Texture;
  /** The low sun ahead of the truck; the scene may let it cast the truck's shadow. */
  sun: DirectionalLight;
  dispose(): void;
}

const SUN_DIR = new Vector3(-0.35, 0.06, -1).normalize();

/** A colour (linear) or vector as a GLSL literal. */
export const vec3 = (v: Color | Vector3) => `vec3(${v.toArray().join(', ')})`;

/**
 * Colour of the air at a given view direction: what the sky shows below the
 * horizon and what distant land fades into. Toward the sun it glows warm;
 * with the sun behind you it is cool and dim. Shared by the sky and the fog,
 * so hills and fields always melt into the sky behind them.
 */
const HAZE = /* glsl */ `
  vec3 hazeColor(vec3 d) {
    float mu = dot(d, ${vec3(SUN_DIR)});
    vec3 c = mix(${vec3(PALETTE.hazeAway)}, ${vec3(PALETTE.haze)}, smoothstep(-0.7, 0.8, mu));
    float s = max(mu, 0.0);
    return c + ${vec3(PALETTE.sun)} * (pow(s, 24.0) * 0.3 + pow(s, 5.0) * 0.12);
  }
`;

// Directional haze for every fogged material in the scene (three.js is only used here).
ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth;\n varying vec3 vFogDir;\n#endif';
ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z;\n vFogDir = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif';
ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogNear;
  uniform float fogFar;
  varying float vFogDepth;
  varying vec3 vFogDir;
  ${HAZE}
#endif`;
ShaderChunk.fog_fragment = `#ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor(normalize(vFogDir)), smoothstep(fogNear, fogFar, vFogDepth));
#endif`;

function skyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: PALETTE.zenith },
      upper: { value: PALETTE.upper },
      horizon: { value: PALETTE.horizon },
      horizonAway: { value: PALETTE.horizonAway },
      belt: { value: PALETTE.belt },
      sun: { value: PALETTE.sun },
      sunDir: { value: SUN_DIR },
      cloudSun: { value: PALETTE.cloudSun },
      cloudAway: { value: PALETTE.cloudAway },
      cloudHigh: { value: PALETTE.cloudHigh },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
        vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith, upper, horizon, horizonAway, belt, sun, sunDir, cloudSun, cloudAway, cloudHigh;
      varying vec3 vDir;
      ${HAZE}
      float sHash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float sNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * sNoise(p);
          p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.1;
          a *= 0.5;
        }
        return v;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float mu = dot(d, sunDir);
        float toward = smoothstep(-0.9, 0.9, mu);
        vec3 col = mix(hazeColor(d), mix(horizonAway, horizon, toward), smoothstep(-0.02, 0.035, h));
        // Opposite the sun, a faint pink band rides above the cool horizon.
        col = mix(col, belt, (1.0 - toward) * smoothstep(0.03, 0.1, h) * (1.0 - smoothstep(0.14, 0.32, h)) * 0.35);
        col = mix(col, upper, smoothstep(0.03, 0.28 + 0.12 * toward, h));
        col = mix(col, zenith, smoothstep(0.25, 0.85, h));
        float s = max(mu, 0.0);
        col += sun * (pow(s, 24.0) * 0.35 + pow(s, 4.0) * 0.12) * smoothstep(-0.05, 0.02, h);

        // Broken stratocumulus on a flat layer overhead, stretched by the wind and
        // thinning into the haze at the horizon. Undersides catch the low sun:
        // gold near it, mauve away from it, slate overhead; thin edges near the sun glow.
        vec2 uv = d.xz / (h + 0.09) * vec2(0.55, 1.25) + vec2(4.0, 9.0);
        float n = fbm(uv + 0.7 * fbm(uv * 0.45 + 3.7));
        float cover = smoothstep(0.42, 0.74, n) * smoothstep(0.015, 0.11, h) * (0.55 + 0.45 * sNoise(uv * 0.12));
        float thin = 1.0 - smoothstep(0.5, 0.85, n);
        vec3 cloud = mix(cloudAway, cloudSun, toward * toward);
        cloud = mix(cloud, cloudHigh, smoothstep(0.08, 0.55, h) * (1.0 - 0.6 * toward));
        cloud += sun * (pow(s, 7.0) * (0.5 + 1.6 * thin) + pow(s, 60.0) * 1.5 * thin);
        col = mix(col, cloud, cover * 0.94);
        col += sun * pow(s, 380.0) * 2.4 * (1.0 - cover);
        // Dither (about one 8-bit step, scaled to the colour) so the gradient never bands.
        col *= 1.0 + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * A ring of hills, built as a cylinder wall well inside the fog. The ridge is
 * periodic fractal noise (broad masses, then shoulders, then small breaks),
 * and the colour lifts toward the haze at the crest, as distance does to hills.
 */
function hills(radius: number, height: number, seed: number, color: string, crest: string): Mesh {
  const seg = 420;
  const geo = new CylinderGeometry(radius, radius, height, seg, 1, true);
  const pos = geo.attributes['position'];
  let s = seed;
  const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const octaves: [number, number][] = [
    [5, 0.5],
    [11, 0.26],
    [23, 0.13],
    [53, 0.07],
    [127, 0.035],
  ];
  const tables = octaves.map(([n]) => Array.from({ length: n }, rand));
  const ridge = (u: number) => {
    let v = 0;
    octaves.forEach(([n, amp], o) => {
      const x = u * n;
      const i = Math.floor(x);
      const f = x - i;
      const t = f * f * (3 - 2 * f);
      v += amp * (tables[o][i % n] * (1 - t) + tables[o][(i + 1) % n] * t);
    });
    return Math.pow(v / 1.0, 1.35);
  };
  const base = new Color(color);
  const top = new Color(crest);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const up = pos.getY(i) > 0;
    if (up) {
      const u = (Math.atan2(pos.getZ(i), pos.getX(i)) + Math.PI) / (Math.PI * 2);
      pos.setY(i, -height / 2 + height * (0.12 + 0.88 * ridge(u % 1)));
    }
    (up ? top : base).toArray(colors, i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new Mesh(geo, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: true }));
  mesh.position.y = height / 2 - 0.5;
  return mesh;
}

export function buildEnvironment(renderer: WebGLRenderer, scene: Scene): Environment {
  const group = new Group();

  const sky = new Mesh(new SphereGeometry(480, 32, 16), skyMaterial());
  sky.renderOrder = -1;
  group.add(sky);

  scene.fog = new Fog(PALETTE.haze, 45, 300);
  scene.background = PALETTE.haze;

  group.add(hills(330, 44, 3, '#211c26', '#3a2f38'));
  group.add(hills(250, 24, 11, '#19161d', '#2a2329'));

  // Distant town lights, just above the horizon line.
  const townTex = horizonLightsTexture();
  townTex.repeat.set(3, 1);
  const town = new Mesh(
    new CylinderGeometry(240, 240, 6, 96, 1, true),
    new MeshBasicMaterial({ map: townTex, transparent: true, side: BackSide, depthWrite: false, blending: 2, fog: false, opacity: 0.8 }),
  );
  town.position.y = 1.4;
  group.add(town);

  // Lights: dusk sky fill, a low warm sun from ahead, a cool kicker from behind.
  group.add(new HemisphereLight('#a497ad', '#2e2420', 0.85));
  const sun = new DirectionalLight('#ffb07e', 2.8);
  sun.position.copy(SUN_DIR).multiplyScalar(60).setY(9);
  group.add(sun);
  const kicker = new DirectionalLight('#a9bcff', 0.9);
  kicker.position.set(14, 10, 18);
  group.add(kicker);

  // Reflections for paint and glass come from the same sky, prefiltered once.
  const pmrem = new PMREMGenerator(renderer);
  const envScene = new Scene();
  envScene.add(new Mesh(new SphereGeometry(10, 32, 16), skyMaterial()));
  const envMap = pmrem.fromScene(envScene, 0.02).texture;
  envScene.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      (o.material as ShaderMaterial).dispose();
    }
  });
  pmrem.dispose();
  scene.environment = envMap;

  return {
    group,
    envMap,
    sun,
    dispose() {
      envMap.dispose();
      townTex.dispose();
      sun.dispose();
    },
  };
}
