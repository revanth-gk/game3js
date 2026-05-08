/**
 * InteractionSystem — Raycaster-based object interaction.
 *
 * WHY: The player needs to interact with doors, terminals, switches, logs.
 * A unified interaction system means every interactable uses the same interface,
 * making it trivial to add new interactive object types.
 *
 * HOW: Every frame, a raycaster shoots from the camera center. If it hits
 * an object with an `interactable` userData property, the UI shows a prompt.
 * When the player presses [E], the interaction callback fires.
 */

import * as THREE from 'three';
import { InputManager } from '../engine/InputManager';
import { EventBus } from '../engine/EventBus';

export interface Interactable {
  /** Prompt text shown to the player, e.g. "Open Door" */
  prompt: string;
  /** Max distance for interaction (world units). */
  distance: number;
  /** Whether this interaction is currently enabled. */
  enabled: boolean;
  /** Callback when player interacts. */
  onInteract: () => void;
  /** Optional: callback when player looks at this object. */
  onHover?: () => void;
  /** Optional: callback when player looks away. */
  onLeave?: () => void;
}

export class InteractionSystem {
  private raycaster = new THREE.Raycaster();
  private interactables: Map<string, { object: THREE.Object3D; data: Interactable }> = new Map();
  private currentTarget: string | null = null;
  private camera: THREE.PerspectiveCamera;
  private scene: THREE.Scene;
  
  // UI references
  private promptEl: HTMLElement | null;

  constructor(camera: THREE.PerspectiveCamera, scene: THREE.Scene) {
    this.camera = camera;
    this.scene = scene;
    this.promptEl = document.getElementById('interact-prompt');
    this.raycaster.far = 5;
  }

  /** Register an object as interactable. */
  register(id: string, object: THREE.Object3D, data: Interactable): void {
    object.userData.interactableId = id;
    this.interactables.set(id, { object, data });
  }

  /** Unregister an interactable. */
  unregister(id: string): void {
    this.interactables.delete(id);
    if (this.currentTarget === id) {
      this.currentTarget = null;
      this.hidePrompt();
    }
  }

  /** Enable/disable a specific interactable. */
  setEnabled(id: string, enabled: boolean): void {
    const entry = this.interactables.get(id);
    if (entry) entry.data.enabled = enabled;
  }

  /** Update — call every frame. */
  update(): void {
    // Cast ray from screen center
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);

    // Collect all interactable meshes
    const objects: THREE.Object3D[] = [];
    this.interactables.forEach(({ object }) => {
      object.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) objects.push(child);
      });
    });

    const intersects = this.raycaster.intersectObjects(objects, false);
    
    let foundTarget: string | null = null;

    for (const hit of intersects) {
      // Walk up parents to find the interactable root
      let obj: THREE.Object3D | null = hit.object;
      while (obj) {
        const id = obj.userData.interactableId;
        if (id) {
          const entry = this.interactables.get(id);
          if (entry && entry.data.enabled && hit.distance <= entry.data.distance) {
            foundTarget = id;
          }
          break;
        }
        obj = obj.parent;
      }
      if (foundTarget) break;
    }

    // Handle hover transitions
    if (foundTarget !== this.currentTarget) {
      if (this.currentTarget) {
        const prev = this.interactables.get(this.currentTarget);
        prev?.data.onLeave?.();
        EventBus.emit('interact:leave', { id: this.currentTarget });
      }
      if (foundTarget) {
        const next = this.interactables.get(foundTarget)!;
        this.showPrompt(next.data.prompt);
        next.data.onHover?.();
        EventBus.emit('interact:hover', { id: foundTarget });
      } else {
        this.hidePrompt();
      }
      this.currentTarget = foundTarget;
    }

    // Execute interaction
    if (this.currentTarget && InputManager.isActionJustPressed('interact')) {
      const entry = this.interactables.get(this.currentTarget);
      if (entry) {
        entry.data.onInteract();
        EventBus.emit('interact:execute', { id: this.currentTarget });
      }
    }
  }

  /** Dispose. */
  dispose(): void {
    this.interactables.clear();
    this.hidePrompt();
  }

  private showPrompt(text: string): void {
    if (this.promptEl) {
      this.promptEl.textContent = `[E] ${text}`;
      this.promptEl.classList.add('visible');
    }
  }

  private hidePrompt(): void {
    if (this.promptEl) {
      this.promptEl.classList.remove('visible');
    }
  }
}
