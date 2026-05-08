/**
 * Renderer — Three.js rendering pipeline with postprocessing.
 *
 * WHY: Centralized rendering pipeline means one place to control quality,
 * postprocessing, resize, and cinematic effects. All visual systems route
 * through here.
 *
 * Includes:
 * - WebGLRenderer with shadow maps
 * - EffectComposer with bloom, film grain, vignette, chromatic aberration
 * - Custom glitch/CRT/signal distortion passes
 * - Resize handling
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GlitchPass } from 'three/addons/postprocessing/GlitchPass.js';
import { FilmPass } from 'three/addons/postprocessing/FilmPass.js';
import { EventBus } from '../EventBus';

// ─── Custom Shaders ───

const ChromaticAberrationShader = {
  uniforms: {
    tDiffuse: { value: null },
    amount: { value: 0.003 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float amount;
    varying vec2 vUv;
    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);
      float r = texture2D(tDiffuse, vUv - dir * amount * dist).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv + dir * amount * dist).b;
      gl_FragColor = vec4(r, g, b, 1.0);
    }
  `,
};

const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    offset: { value: 1.0 },
    darkness: { value: 0.8 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float offset;
    uniform float darkness;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec2 uv = (vUv - vec2(0.5)) * vec2(offset);
      float vig = clamp(1.0 - dot(uv, uv), 0.0, 1.0);
      texel.rgb *= mix(1.0, vig, darkness);
      gl_FragColor = texel;
    }
  `,
};

const ScanlineShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    intensity: { value: 0.08 },
    count: { value: 800.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float intensity;
    uniform float count;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float scanline = sin(vUv.y * count + time * 2.0) * intensity;
      color.rgb -= scanline;
      // Subtle horizontal distortion
      float noise = fract(sin(dot(vUv + time * 0.001, vec2(12.9898, 78.233))) * 43758.5453);
      color.rgb += (noise - 0.5) * 0.015;
      gl_FragColor = color;
    }
  `,
};

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly composer: EffectComposer;

  private bloomPass: UnrealBloomPass;
  private filmPass: FilmPass;
  private glitchPass: GlitchPass;
  private chromaticPass: ShaderPass;
  private vignettePass: ShaderPass;
  private scanlinePass: ShaderPass;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.scene = scene;
    this.camera = camera;

    // ─── Renderer Setup ───
    this.renderer = new THREE.WebGLRenderer({
      antialias: false, // FXAA via postprocessing instead
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.5;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 1);

    document.body.appendChild(this.renderer.domElement);

    // ─── Effect Composer ───
    this.composer = new EffectComposer(this.renderer);

    // 1. Render pass
    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    // 2. Bloom — makes emissive materials glow
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.8,   // strength
      0.4,   // radius
      0.7,   // threshold
    );
    this.composer.addPass(this.bloomPass);

    // 3. Film grain — adds gritty analog feel
    try {
      this.filmPass = new FilmPass(0.15, false);
      this.composer.addPass(this.filmPass);
    } catch {
      this.filmPass = null as any;
    }

    // 4. Scanlines — CRT monitor feel
    this.scanlinePass = new ShaderPass(ScanlineShader);
    this.composer.addPass(this.scanlinePass);

    // 5. Chromatic aberration — subtle color fringing
    this.chromaticPass = new ShaderPass(ChromaticAberrationShader);
    this.composer.addPass(this.chromaticPass);

    // 6. Vignette — darkened edges
    this.vignettePass = new ShaderPass(VignetteShader);
    this.composer.addPass(this.vignettePass);

    // 7. Glitch — triggered dynamically
    this.glitchPass = new GlitchPass();
    this.glitchPass.enabled = false;
    this.composer.addPass(this.glitchPass);

    // ─── Event Listeners ───
    window.addEventListener('resize', this.onResize);
    
    // Listen for glitch events
    EventBus.on('effect:glitch', (e) => {
      this.triggerGlitch(e.data?.duration ?? 500);
    });
  }

  /** Render one frame. */
  render(): void {
    this.composer.render();
  }

  /** Update time-based shader uniforms. */
  update(elapsed: number): void {
    this.scanlinePass.uniforms['time'].value = elapsed;
  }

  /** Set bloom intensity (0–3). */
  setBloom(strength: number, radius?: number, threshold?: number): void {
    this.bloomPass.strength = strength;
    if (radius !== undefined) this.bloomPass.radius = radius;
    if (threshold !== undefined) this.bloomPass.threshold = threshold;
  }

  /** Set chromatic aberration amount (0–0.05). */
  setChromaticAberration(amount: number): void {
    this.chromaticPass.uniforms['amount'].value = amount;
  }

  /** Trigger a brief glitch effect. */
  triggerGlitch(durationMs: number = 500): void {
    this.glitchPass.enabled = true;
    setTimeout(() => {
      this.glitchPass.enabled = false;
    }, durationMs);
  }

  /** Set film grain intensity. */
  setFilmGrain(intensity: number): void {
    (this.filmPass as any).uniforms?.['nIntensity']?.value !== undefined 
      ? (this.filmPass as any).uniforms['nIntensity'].value = intensity 
      : null;
  }

  /** Get the DOM canvas element. */
  getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /** Cleanup all resources. */
  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
    this.composer.dispose();
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);

    this.bloomPass.resolution.set(w, h);
  };
}
