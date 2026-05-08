/**
 * PlayerController — First-person movement, looking, head bob, sprint, crouch.
 *
 * WHY: The player's body in the world. Handles camera control via PointerLock,
 * WASD movement with proper collision stub, head bob for immersion, sprint,
 * crouch, and camera shake for cinematic events.
 *
 * ARCHITECTURE: The controller owns a camera and a "body" (a simple group
 * with position/collision). This separation means you can later add a physics
 * body (Rapier/Cannon) without rewriting the controller — just swap the
 * movement logic.
 */

import * as THREE from 'three';
import { InputManager } from './InputManager';
import { EventBus } from './EventBus';
import { GameState } from './GameState';

export interface PlayerConfig {
  height: number;
  crouchHeight: number;
  moveSpeed: number;
  sprintMultiplier: number;
  crouchMultiplier: number;
  mouseSensitivity: number;
  headBobSpeed: number;
  headBobAmount: number;
  gravity: number;
}

const DEFAULT_CONFIG: PlayerConfig = {
  height: 1.7,
  crouchHeight: 1.0,
  moveSpeed: 4.0,
  sprintMultiplier: 1.6,
  crouchMultiplier: 0.5,
  mouseSensitivity: 0.002,
  headBobSpeed: 12,
  headBobAmount: 0.04,
  gravity: 15,
};

export class PlayerController {
  readonly camera: THREE.PerspectiveCamera;
  readonly body: THREE.Group;
  
  private config: PlayerConfig;
  private velocity = new THREE.Vector3();
  private direction = new THREE.Vector3();
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');

  // Head bob
  private bobTime = 0;
  private currentBob = 0;

  // Camera shake
  private shakeIntensity = 0;
  private shakeDuration = 0;
  private shakeTimer = 0;

  // Crouch
  private isCrouching = false;
  private currentHeight: number;
  private targetHeight: number;

  // State
  private isGrounded = true;
  private verticalVelocity = 0;
  private enabled = true;

  // Raycaster for floor detection & collision
  private raycaster = new THREE.Raycaster();
  private collisionObjects: THREE.Object3D[] = [];

  // Flashlight and battery
  private flashlight?: THREE.SpotLight;
  private flashlightHalo?: THREE.SpotLight;
  private isFlashlightOn = false;
  private flashlightBattery = 1.0;

  constructor(config: Partial<PlayerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.currentHeight = this.config.height;
    this.targetHeight = this.config.height;

    // Camera
    this.camera = new THREE.PerspectiveCamera(
      72, window.innerWidth / window.innerHeight, 0.05, 500
    );

    // Body group — position represents feet
    this.body = new THREE.Group();
    this.body.position.set(0, 0, 0);
    this.body.add(this.camera);
    this.camera.position.y = this.config.height;

    // ─── Flashlight Setup ───
    const targetObject = new THREE.Object3D();
    targetObject.position.set(0, 0, -1);
    this.camera.add(targetObject);

    // Primary tactical beam: bright, focused white light
    this.flashlight = new THREE.SpotLight(0xeaf2ff, 4.5, 25, Math.PI / 5, 0.4, 1.2);
    this.flashlight.castShadow = true;
    this.flashlight.shadow.mapSize.set(1024, 1024);
    this.flashlight.shadow.bias = -0.001;
    this.flashlight.position.set(0, 0, 0);
    this.flashlight.target = targetObject;
    this.flashlight.visible = false;
    this.camera.add(this.flashlight);

    // Secondary ambient halo: wide, soft cyan glow to simulate lens/air scattering
    this.flashlightHalo = new THREE.SpotLight(0x6688ff, 1.2, 12, Math.PI / 2.5, 0.8, 1.5);
    this.flashlightHalo.position.set(0, 0, 0);
    this.flashlightHalo.target = targetObject;
    this.flashlightHalo.visible = false;
    this.camera.add(this.flashlightHalo);

    // Listen for camera events
    EventBus.on('camera:shake', (e) => {
      this.triggerShake(e.data?.intensity ?? 0.1, e.data?.duration ?? 0.5);
    });
    EventBus.on('camera:lock', () => this.enabled = false);
    EventBus.on('camera:unlock', () => this.enabled = true);

    // Resize
    window.addEventListener('resize', this.onResize);
  }

  /** Set collidable objects for basic collision detection. */
  setCollisionObjects(objects: THREE.Object3D[]): void {
    this.collisionObjects = objects;
  }

  /** Set player position directly (for teleportation, level starts). */
  setPosition(x: number, y: number, z: number): void {
    this.body.position.set(x, y, z);
    this.verticalVelocity = 0;
  }

  /** Set player look direction. */
  setRotation(yaw: number, pitch: number = 0): void {
    this.euler.set(pitch, yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);
  }

  /** Trigger camera shake. */
  triggerShake(intensity: number, duration: number): void {
    this.shakeIntensity = intensity;
    this.shakeDuration = duration;
    this.shakeTimer = 0;
  }

  /** Main update — call every frame. */
  update(delta: number): void {
    if (!this.enabled) return;

    this.updateLook();
    this.updateMovement(delta);
    this.updateHeadBob(delta);
    this.updateCrouch(delta);
    this.updateShake(delta);
    this.updateGravity(delta);
    this.updateFlashlight(delta);

    // Sync state
    const pos = this.body.position;
    GameState.set({
      playerPosition: { x: pos.x, y: pos.y, z: pos.z },
      playerRotation: { x: this.euler.x, y: this.euler.y },
    });
  }

  toggleFlashlight(): void {
    this.isFlashlightOn = !this.isFlashlightOn;
    
    // Ensure the visibility reflects the state if battery is not fully depleted
    const hasBattery = this.flashlightBattery > 0;
    if (this.flashlight) this.flashlight.visible = this.isFlashlightOn && hasBattery;
    if (this.flashlightHalo) this.flashlightHalo.visible = this.isFlashlightOn && hasBattery;

    // Play switch sound
    EventBus.emit('audio:play', { sound: 'flashlight' });
  }

  private updateFlashlight(delta: number): void {
    // Flashlight toggle input
    if (InputManager.isActionJustPressed('flashlight')) {
      this.toggleFlashlight();
    }

    // Battery depletion/recharge logic
    if (this.isFlashlightOn) {
      this.flashlightBattery = Math.max(0, this.flashlightBattery - delta / 90); // 90 seconds of continuous use
      
      const hasBattery = this.flashlightBattery > 0;
      
      // Flicker when battery is below 20%
      if (this.flashlightBattery < 0.20 && hasBattery) {
        const flickerChance = Math.sin(performance.now() * 0.05) > 0.2 ? 1.0 : 0.15;
        const fade = this.flashlightBattery / 0.20;
        if (this.flashlight) {
          this.flashlight.visible = true;
          this.flashlight.intensity = 4.5 * flickerChance * fade;
        }
        if (this.flashlightHalo) {
          this.flashlightHalo.visible = true;
          this.flashlightHalo.intensity = 1.2 * flickerChance * fade;
        }
      } else if (!hasBattery) {
        // Battery depleted! Turn off flashlight
        this.isFlashlightOn = false;
        if (this.flashlight) this.flashlight.visible = false;
        if (this.flashlightHalo) this.flashlightHalo.visible = false;
        
        EventBus.emit('dialogue:start', {
          speaker: 'SUIT OS',
          text: 'WARNING: Auxiliary power depleted. Flashlight offline. Core recharge required.',
          duration: 4,
          typeSpeed: 30
        });
      } else {
        // Normal state
        if (this.flashlight) {
          this.flashlight.visible = true;
          this.flashlight.intensity = 4.5;
        }
        if (this.flashlightHalo) {
          this.flashlightHalo.visible = true;
          this.flashlightHalo.intensity = 1.2;
        }
      }
    } else {
      // Slow recharge when off
      this.flashlightBattery = Math.min(1.0, this.flashlightBattery + delta / 45); // 45 seconds to fully recharge
    }

    // Emit battery status update for HUD
    EventBus.emit('flashlight:battery', {
      battery: this.flashlightBattery,
      active: this.isFlashlightOn
    });
  }

  /** Get world-space forward direction. */
  getForward(): THREE.Vector3 {
    const forward = new THREE.Vector3(0, 0, -1);
    forward.applyQuaternion(this.camera.quaternion);
    forward.y = 0;
    forward.normalize();
    return forward;
  }

  /** Get world position of camera. */
  getWorldPosition(): THREE.Vector3 {
    const pos = new THREE.Vector3();
    this.camera.getWorldPosition(pos);
    return pos;
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
  }

  // ─── Private Methods ───

  private updateLook(): void {
    const delta = InputManager.getMouseDelta();
    if (delta.x === 0 && delta.y === 0) return;

    this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.euler.y -= delta.x * this.config.mouseSensitivity;
    this.euler.x -= delta.y * this.config.mouseSensitivity;
    
    // Clamp vertical look
    this.euler.x = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, this.euler.x));
    
    this.camera.quaternion.setFromEuler(this.euler);
  }

  private updateMovement(delta: number): void {
    // Compute movement direction from input
    this.direction.set(0, 0, 0);

    if (InputManager.isActionDown('forward'))  this.direction.z -= 1;
    if (InputManager.isActionDown('backward')) this.direction.z += 1;
    if (InputManager.isActionDown('left'))     this.direction.x -= 1;
    if (InputManager.isActionDown('right'))    this.direction.x += 1;

    this.direction.normalize();

    // Speed modifiers
    let speed = this.config.moveSpeed;
    if (InputManager.isActionDown('sprint') && !this.isCrouching) {
      speed *= this.config.sprintMultiplier;
    }
    if (this.isCrouching) {
      speed *= this.config.crouchMultiplier;
    }

    // Transform direction to world space based on camera yaw
    const yaw = this.euler.y;
    const moveX = this.direction.x * Math.cos(yaw) - this.direction.z * Math.sin(yaw);
    const moveZ = this.direction.x * Math.sin(yaw) + this.direction.z * Math.cos(yaw);

    const deltaX = moveX * speed * delta;
    const deltaZ = moveZ * speed * delta;

    if (this.collisionObjects.length > 0 && (Math.abs(deltaX) > 0 || Math.abs(deltaZ) > 0)) {
      const origin = new THREE.Vector3(this.body.position.x, this.body.position.y + 0.8, this.body.position.z);
      const radius = 0.3; // Player radius
      
      let canMoveX = true;
      let canMoveZ = true;

      // Check X axis
      if (Math.abs(deltaX) > 0) {
        this.raycaster.set(origin, new THREE.Vector3(Math.sign(deltaX), 0, 0));
        this.raycaster.far = Math.abs(deltaX) + radius;
        if (this.raycaster.intersectObjects(this.collisionObjects, true).length > 0) {
          canMoveX = false;
        }
      }
      
      // Check Z axis
      if (Math.abs(deltaZ) > 0) {
        this.raycaster.set(origin, new THREE.Vector3(0, 0, Math.sign(deltaZ)));
        this.raycaster.far = Math.abs(deltaZ) + radius;
        if (this.raycaster.intersectObjects(this.collisionObjects, true).length > 0) {
          canMoveZ = false;
        }
      }

      // Corner collision check if moving diagonally
      if (canMoveX && canMoveZ && Math.abs(deltaX) > 0 && Math.abs(deltaZ) > 0) {
        const moveDir = new THREE.Vector3(deltaX, 0, deltaZ).normalize();
        this.raycaster.set(origin, moveDir);
        this.raycaster.far = Math.sqrt(deltaX * deltaX + deltaZ * deltaZ) + radius;
        if (this.raycaster.intersectObjects(this.collisionObjects, true).length > 0) {
          // Hit a corner, stop moving in the dominant direction or both
          canMoveX = false;
          canMoveZ = false;
        }
      }

      if (canMoveX) this.body.position.x += deltaX;
      if (canMoveZ) this.body.position.z += deltaZ;
    } else {
      this.body.position.x += deltaX;
      this.body.position.z += deltaZ;
    }
  }

  private updateHeadBob(delta: number): void {
    const isMoving = InputManager.isActionDown('forward') ||
                     InputManager.isActionDown('backward') ||
                     InputManager.isActionDown('left') ||
                     InputManager.isActionDown('right');

    if (isMoving && this.isGrounded) {
      const speed = InputManager.isActionDown('sprint') ? this.config.headBobSpeed * 1.3 : this.config.headBobSpeed;
      this.bobTime += delta * speed;
      this.currentBob = Math.sin(this.bobTime) * this.config.headBobAmount;
    } else {
      // Smoothly return to neutral
      this.currentBob *= 0.9;
      this.bobTime = 0;
    }
  }

  private updateCrouch(delta: number): void {
    if (InputManager.isActionJustPressed('KeyC') || InputManager.isActionJustPressed('ControlLeft')) {
      this.isCrouching = !this.isCrouching;
      this.targetHeight = this.isCrouching ? this.config.crouchHeight : this.config.height;
    }

    // Smooth transition
    this.currentHeight += (this.targetHeight - this.currentHeight) * Math.min(delta * 10, 1);
    this.camera.position.y = this.currentHeight + this.currentBob;
  }

  private updateShake(delta: number): void {
    if (this.shakeTimer < this.shakeDuration) {
      this.shakeTimer += delta;
      const progress = this.shakeTimer / this.shakeDuration;
      const falloff = 1 - progress;
      const intensity = this.shakeIntensity * falloff;

      this.camera.position.x += (Math.random() - 0.5) * intensity;
      this.camera.position.y += (Math.random() - 0.5) * intensity * 0.5;
    }
  }

  private updateGravity(delta: number): void {
    // Simple gravity — replace with physics engine later
    if (!this.isGrounded) {
      this.verticalVelocity -= this.config.gravity * delta;
      this.body.position.y += this.verticalVelocity * delta;
    }

    // Simple floor check
    if (this.body.position.y <= 0) {
      this.body.position.y = 0;
      this.verticalVelocity = 0;
      this.isGrounded = true;
    }

    // Jump
    if (InputManager.isActionJustPressed('Space') && this.isGrounded) {
      this.verticalVelocity = 5;
      this.isGrounded = false;
    }
  }

  private onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  };
}
