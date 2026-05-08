/**
 * ParticleSystem — Atmospheric floating particles (dust, sparks, embers).
 * Uses instanced meshes for performance.
 */

import * as THREE from 'three';

export interface ParticleConfig {
  count: number;
  area: THREE.Vector3;    // Spawn volume
  center: THREE.Vector3;
  size: number;
  color: number;
  speed: number;
  opacity: number;
}

export class ParticleSystem {
  private mesh: THREE.InstancedMesh;
  private velocities: Float32Array;
  private offsets: Float32Array;
  private config: ParticleConfig;
  private dummy = new THREE.Object3D();

  constructor(config: ParticleConfig) {
    this.config = config;
    const geo = new THREE.SphereGeometry(config.size, 4, 4);
    const mat = new THREE.MeshBasicMaterial({
      color: config.color,
      transparent: true,
      opacity: config.opacity,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, config.count);
    this.mesh.frustumCulled = false;

    this.velocities = new Float32Array(config.count * 3);
    this.offsets = new Float32Array(config.count * 3);

    for (let i = 0; i < config.count; i++) {
      const i3 = i * 3;
      this.offsets[i3] = (Math.random() - 0.5) * config.area.x + config.center.x;
      this.offsets[i3 + 1] = Math.random() * config.area.y + config.center.y;
      this.offsets[i3 + 2] = (Math.random() - 0.5) * config.area.z + config.center.z;
      this.velocities[i3] = (Math.random() - 0.5) * config.speed;
      this.velocities[i3 + 1] = (Math.random() - 0.3) * config.speed * 0.5;
      this.velocities[i3 + 2] = (Math.random() - 0.5) * config.speed;
    }
    this.updateMatrices();
  }

  getMesh(): THREE.InstancedMesh { return this.mesh; }

  update(delta: number): void {
    const { area, center } = this.config;
    for (let i = 0; i < this.config.count; i++) {
      const i3 = i * 3;
      this.offsets[i3] += this.velocities[i3] * delta;
      this.offsets[i3 + 1] += this.velocities[i3 + 1] * delta;
      this.offsets[i3 + 2] += this.velocities[i3 + 2] * delta;
      // Wrap around
      if (this.offsets[i3] > center.x + area.x / 2) this.offsets[i3] = center.x - area.x / 2;
      if (this.offsets[i3] < center.x - area.x / 2) this.offsets[i3] = center.x + area.x / 2;
      if (this.offsets[i3 + 1] > center.y + area.y) this.offsets[i3 + 1] = center.y;
      if (this.offsets[i3 + 1] < center.y) this.offsets[i3 + 1] = center.y + area.y;
      if (this.offsets[i3 + 2] > center.z + area.z / 2) this.offsets[i3 + 2] = center.z - area.z / 2;
      if (this.offsets[i3 + 2] < center.z - area.z / 2) this.offsets[i3 + 2] = center.z + area.z / 2;
    }
    this.updateMatrices();
  }

  private updateMatrices(): void {
    for (let i = 0; i < this.config.count; i++) {
      const i3 = i * 3;
      this.dummy.position.set(this.offsets[i3], this.offsets[i3 + 1], this.offsets[i3 + 2]);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
