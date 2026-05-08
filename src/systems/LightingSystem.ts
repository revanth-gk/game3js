/**
 * LightingSystem — Cinematic lighting controller.
 * Manages flickering, pulsing, emergency, and accent lights.
 */

import * as THREE from 'three';
import { EventBus } from '../engine/EventBus';

export interface FlickerConfig {
  minIntensity: number;
  maxIntensity: number;
  speed: number;
  irregularity: number;
}

export interface ManagedLight {
  light: THREE.Light;
  baseIntensity: number;
  flicker?: FlickerConfig;
  pulse?: { speed: number; min: number; max: number };
  enabled: boolean;
}

export class LightingSystem {
  private lights: Map<string, ManagedLight> = new Map();
  private globalMul = 1.0;

  constructor() {
    EventBus.on('power:restored', () => this.fadeGlobal(1.0, 3));
    EventBus.on('power:lost', () => this.fadeGlobal(0.15, 0.5));
  }

  register(id: string, light: THREE.Light, config?: { flicker?: FlickerConfig; pulse?: { speed: number; min: number; max: number } }): void {
    this.lights.set(id, { light, baseIntensity: light.intensity, flicker: config?.flicker, pulse: config?.pulse, enabled: true });
  }

  createEmergencyLight(scene: THREE.Scene, pos: THREE.Vector3, id: string): THREE.PointLight {
    const light = new THREE.PointLight(0xff3333, 3.0, 18, 1.5);
    light.position.copy(pos);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.bias = -0.003;
    scene.add(light);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 16), new THREE.MeshBasicMaterial({ color: 0xff3333 }));
    bulb.position.copy(pos);
    scene.add(bulb);
    this.register(id, light, { pulse: { speed: 1.8, min: 0.8, max: 3.5 } });
    return light;
  }

  createFlickeringLight(scene: THREE.Scene, pos: THREE.Vector3, id: string, color = 0xeeffff): THREE.PointLight {
    const light = new THREE.PointLight(color, 2, 12, 2);
    light.position.copy(pos);
    light.castShadow = true;
    light.shadow.mapSize.set(512, 512);
    scene.add(light);
    this.register(id, light, { flicker: { minIntensity: 0, maxIntensity: 2.5, speed: 15, irregularity: 0.8 } });
    return light;
  }

  createAccentLight(scene: THREE.Scene, pos: THREE.Vector3, color: number, intensity: number, id: string): THREE.PointLight {
    const light = new THREE.PointLight(color, intensity, 10, 2);
    light.position.copy(pos);
    scene.add(light);
    this.register(id, light);
    return light;
  }

  update(elapsed: number, _delta: number): void {
    this.lights.forEach((m) => {
      if (!m.enabled) { m.light.intensity = 0; return; }
      let i = m.baseIntensity;
      if (m.flicker) {
        const f = m.flicker;
        const n1 = Math.sin(elapsed * f.speed), n2 = Math.sin(elapsed * f.speed * 2.7 + 1.3), n3 = Math.sin(elapsed * f.speed * 4.1 + 3.7);
        const smooth = (n1 + 1) * 0.5, chaotic = Math.abs(n1 * n2 * n3);
        const mix = smooth * (1 - f.irregularity) + chaotic * f.irregularity;
        const cutoff = Math.sin(elapsed * f.speed * 0.3) > 0.7 ? 0 : 1;
        i = THREE.MathUtils.lerp(f.minIntensity, f.maxIntensity, mix * cutoff);
      }
      if (m.pulse) { const t = (Math.sin(elapsed * m.pulse.speed) + 1) * 0.5; i = THREE.MathUtils.lerp(m.pulse.min, m.pulse.max, t); }
      m.light.intensity = i * this.globalMul;
    });
  }

  setEnabled(id: string, enabled: boolean): void { const m = this.lights.get(id); if (m) m.enabled = enabled; }

  fadeGlobal(target: number, dur: number): void {
    const start = this.globalMul, t0 = performance.now();
    const step = () => { const p = Math.min((performance.now() - t0) / (dur * 1000), 1); this.globalMul = THREE.MathUtils.lerp(start, target, p); if (p < 1) requestAnimationFrame(step); };
    step();
  }

  dispose(): void { this.lights.clear(); }
}
