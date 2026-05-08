/**
 * SceneManager — Manages level loading, transitions, and active scene graph.
 * 
 * WHY: Games have multiple levels/scenes. The SceneManager handles loading,
 * unloading, transitions, and ensures proper cleanup between levels to
 * prevent memory leaks.
 * 
 * HOW: Each level is a class that implements the GameLevel interface.
 * SceneManager orchestrates their lifecycle: init → update → dispose.
 */

import * as THREE from 'three';
import { EventBus } from './EventBus';
import { GameState } from './GameState';

export interface GameLevel {
  /** Unique level identifier. */
  readonly id: string;
  /** Display name. */
  readonly name: string;

  /** Called once to build the level geometry, lights, entities. */
  init(scene: THREE.Scene): Promise<void>;
  /** Called every frame with delta time (seconds). */
  update(delta: number, elapsed: number): void;
  /** Called when leaving the level. Dispose all resources. */
  dispose(): void;
}

export class SceneManager {
  readonly scene: THREE.Scene;
  private levels: Map<string, GameLevel> = new Map();
  private activeLevel: GameLevel | null = null;
  private isTransitioning = false;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.scene.fog = new THREE.FogExp2(0x000508, 0.035);
  }

  /** Register a level class. */
  register(level: GameLevel): void {
    this.levels.set(level.id, level);
  }

  /** Load a level by ID. Handles cleanup of previous level. */
  async loadLevel(levelId: string): Promise<void> {
    if (this.isTransitioning) return;
    this.isTransitioning = true;

    const level = this.levels.get(levelId);
    if (!level) {
      console.error(`[SceneManager] Level "${levelId}" not found.`);
      this.isTransitioning = false;
      return;
    }

    // Cleanup previous level
    if (this.activeLevel) {
      this.activeLevel.dispose();
      this.clearScene();
    }

    // Load new level
    EventBus.emit('level:load', { levelId });
    await level.init(this.scene);
    this.activeLevel = level;
    GameState.set({ currentLevel: levelId });
    EventBus.emit('level:ready', { levelId });

    this.isTransitioning = false;
  }

  /** Update the active level. */
  update(delta: number, elapsed: number): void {
    if (this.activeLevel && !this.isTransitioning) {
      this.activeLevel.update(delta, elapsed);
    }
  }

  /** Get the active level. */
  getActiveLevel(): GameLevel | null {
    return this.activeLevel;
  }

  /** Clear all objects from scene (preserving camera). */
  private clearScene(): void {
    const toRemove: THREE.Object3D[] = [];
    this.scene.traverse((child) => {
      if (child !== this.scene) {
        toRemove.push(child);
      }
    });
    // Remove top-level children only (traverse found nested too)
    while (this.scene.children.length > 0) {
      const child = this.scene.children[0];
      this.scene.remove(child);
      this.disposeObject(child);
    }
  }

  /** Recursively dispose geometry, materials, textures. */
  private disposeObject(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).geometry) {
        (child as THREE.Mesh).geometry.dispose();
      }
      const material = (child as THREE.Mesh).material;
      if (material) {
        if (Array.isArray(material)) {
          material.forEach(m => this.disposeMaterial(m));
        } else {
          this.disposeMaterial(material as THREE.Material);
        }
      }
    });
  }

  private disposeMaterial(material: THREE.Material): void {
    material.dispose();
    // Dispose any textures on the material
    for (const key of Object.keys(material)) {
      const value = (material as any)[key];
      if (value && typeof value === 'object' && typeof value.dispose === 'function') {
        if (value instanceof THREE.Texture) {
          value.dispose();
        }
      }
    }
  }
}
