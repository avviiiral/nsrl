import { Color, Material, MeshStandardMaterial, Vector3, Vector4 } from 'three';

/**
 * Makes truck materials look used rather than rendered: road dust that is
 * heaviest low down, dirt runs, patchy colour and gloss, dusty clear-coat,
 * and ambient occlusion from the body and cab above, so the chassis, inner
 * wheels and underside sit in shade instead of being lit by the whole sky.
 *
 * Everything is computed in the truck's own space from world position, so it
 * works the same on merged parts, the container and the instanced wheels.
 */
export interface Weathering {
  /** Dust strength at road level, 0–1. */
  dust?: number;
  /** Height (m) where dust has faded out. */
  dustTop?: number;
  /** Vertical dirt runs, 0–1. */
  runs?: number;
  /** Patchy variation in colour and gloss, 0–1. */
  mottle?: number;
  dustColor?: string;
}

/** Shared by every weathered material of one truck. */
export interface WeatherContext {
  /** World position of the truck's origin. */
  origin: { value: Vector3 };
  /** Occluders as (half width, z min, z max, underside height) in truck space. */
  occluders: { value: Vector4[] };
  /** How much occlusion also dims direct light: used when there are no shadow maps. */
  directOcclusion: { value: number };
}

export function weatherContext(occluders: Vector4[], directOcclusion: number): WeatherContext {
  return { origin: { value: new Vector3() }, occluders: { value: occluders }, directOcclusion: { value: directOcclusion } };
}

const NOISE = /* glsl */ `
  varying vec3 vTruckPos;
  uniform vec4 uOccluders[2];
  uniform float uDirectOcc;
  uniform vec3 uDustColor;
  float wHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float wNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(wHash(i), wHash(i + vec3(1, 0, 0)), f.x), mix(wHash(i + vec3(0, 1, 0)), wHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(wHash(i + vec3(0, 0, 1)), wHash(i + vec3(1, 0, 1)), f.x), mix(wHash(i + vec3(0, 1, 1)), wHash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float wOccBox(vec3 q, vec4 b) {
    float inX = smoothstep(-0.15, 0.9, b.x - abs(q.x));
    float inZ = smoothstep(-0.15, 0.9, q.z - b.y) * smoothstep(-0.15, 0.9, b.z - q.z);
    float below = smoothstep(b.w + 0.03, b.w - 0.03, q.y);
    return inX * inZ * below;
  }
`;

export function weather<T extends MeshStandardMaterial>(mat: T, ctx: WeatherContext, o: Weathering = {}): T {
  const dust = (o.dust ?? 0.25).toFixed(3);
  const top = (o.dustTop ?? 1.6).toFixed(3);
  const runs = (o.runs ?? 0.25).toFixed(3);
  const mottle = (o.mottle ?? 0.25).toFixed(3);
  const dustColor = new Color(o.dustColor ?? '#8a7458');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uTruckOrigin'] = ctx.origin;
    shader.uniforms['uOccluders'] = ctx.occluders;
    shader.uniforms['uDirectOcc'] = ctx.directOcclusion;
    shader.uniforms['uDustColor'] = { value: dustColor };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTruckPos;\nuniform vec3 uTruckOrigin;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 wPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wPos = instanceMatrix * wPos;
        #endif
        vTruckPos = (modelMatrix * wPos).xyz - uTruckOrigin;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 wq = vTruckPos;
        float wM = wNoise(wq * 2.3) * 0.6 + wNoise(wq * 9.0) * 0.4;
        float wDust = ${dust} * (1.0 - smoothstep(0.0, ${top}, wq.y + (wM - 0.5) * 0.45));
        float wRun = smoothstep(0.6, 0.95, wNoise(vec3(wq.x * 17.0, wq.y * 0.8, wq.z * 17.0)));
        wDust = clamp(wDust + wRun * ${runs} * (1.0 - smoothstep(0.5, 3.8, wq.y)) * 0.6, 0.0, 0.85);
        diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + ${mottle} * (wM - 0.5)), uDustColor, wDust);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + ${mottle} * 0.7 * (wM - 0.5) + wDust * 0.55, 0.04, 1.0);`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= 1.0 - min(1.0, wDust * 1.8);
        #endif`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        float wOcc = max(wOccBox(wq, uOccluders[0]), wOccBox(wq, uOccluders[1]));
        float wAO = (1.0 - 0.78 * wOcc) * mix(0.72, 1.0, smoothstep(0.0, 0.55, wq.y));
        reflectedLight.indirectDiffuse *= wAO;
        reflectedLight.indirectSpecular *= wAO * wAO;
        reflectedLight.directDiffuse *= mix(1.0, wAO, uDirectOcc);
        reflectedLight.directSpecular *= mix(1.0, wAO, uDirectOcc);`,
      );
  };
  mat.customProgramCacheKey = () => `weather:${dust}:${top}:${runs}:${mottle}`;
  return mat;
}

/** Apply the same weathering to several materials. */
export function weatherAll(mats: Material[], ctx: WeatherContext, o: Weathering = {}): void {
  for (const m of mats) if (m instanceof MeshStandardMaterial) weather(m, ctx, o);
}
