import {
  Camera,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';

/**
 * What a camera adds to a dusk shot, for the full tier only. The scene is
 * drawn in linear HDR; a half-resolution bright pass keeps only what is
 * genuinely bright (lamps, the sun, glints), and its mip chain supplies the
 * blur, so there are no separate blur passes. The composite adds that bloom,
 * tone-maps exactly as the renderer would, and lays fine animated grain on top.
 */
export class Lens {
  private readonly target: WebGLRenderTarget;
  private readonly bright: WebGLRenderTarget;
  private readonly brightPass: ShaderMaterial;
  private readonly material: ShaderMaterial;
  private readonly quad: Mesh;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new Vector2();

  constructor(private readonly renderer: WebGLRenderer) {
    this.target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, minFilter: LinearFilter, magFilter: LinearFilter });
    this.bright = new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
    });
    const vertexShader = /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `;
    this.brightPass = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { tScene: { value: this.target.texture } },
      vertexShader,
      fragmentShader: /* glsl */ `
        uniform sampler2D tScene;
        varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tScene, vUv).rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          // Soft knee: lamps and the sun pass, the evening sky does not.
          gl_FragColor = vec4(c * smoothstep(0.95, 2.2, l), 1.0);
        }
      `,
    });
    this.material = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: this.target.texture },
        tBright: { value: this.bright.texture },
        uExposure: { value: renderer.toneMappingExposure },
        uTime: { value: 0 },
        uRes: { value: new Vector2(1, 1) },
      },
      vertexShader,
      fragmentShader: /* glsl */ `
        uniform sampler2D tScene;
        uniform sampler2D tBright;
        uniform float uExposure;
        uniform float uTime;
        uniform vec2 uRes;
        varying vec2 vUv;

        // The renderer's own ACES fit, so the grade matches the phone tier.
        vec3 rrtOdt(vec3 v) {
          vec3 a = v * (v + 0.0245786) - 0.000090537;
          vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
          return a / b;
        }
        vec3 aces(vec3 c) {
          const mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
          const mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
          c *= uExposure / 0.6;
          return clamp(outM * rrtOdt(inM * c), 0.0, 1.0);
        }
        vec3 toSRGB(vec3 c) {
          return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        }
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
        }
        void main() {
          vec3 col = texture2D(tScene, vUv).rgb;
          // Bloom: a tight halo plus a wide, faint veil, from the bright pass's mips.
          vec3 bloom = textureLod(tBright, vUv, 1.5).rgb * 0.5
            + textureLod(tBright, vUv, 3.0).rgb * 0.45
            + textureLod(tBright, vUv, 4.5).rgb * 0.4
            + textureLod(tBright, vUv, 6.0).rgb * 0.3;
          col += bloom * 0.45;
          col = toSRGB(aces(col));
          // Film grain: finer and fainter in the highlights, as on a sensor.
          float l = dot(col, vec3(0.299, 0.587, 0.114));
          float n = hash(vUv * uRes + fract(uTime * 7.31) * 113.0) - 0.5;
          col += n * mix(0.045, 0.012, l);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Match the renderer's drawing buffer (call after any size or pixel-ratio change). */
  resize(): void {
    this.renderer.getDrawingBufferSize(this.size);
    this.target.setSize(this.size.x, this.size.y);
    this.bright.setSize(Math.max(1, Math.floor(this.size.x / 2)), Math.max(1, Math.floor(this.size.y / 2)));
    this.material.uniforms['uRes'].value.copy(this.size);
  }

  render(scene: Scene, camera: Camera, time: number): void {
    this.material.uniforms['uTime'].value = time;
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.quad.material = this.brightPass;
    this.renderer.setRenderTarget(this.bright);
    this.renderer.render(this.scene, this.camera);
    this.quad.material = this.material;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.target.dispose();
    this.bright.dispose();
    this.brightPass.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}
