import * as THREE from 'three';
import { GameLevel } from '../engine/SceneManager';
import { EventBus } from '../engine/EventBus';
import { GameState } from '../engine/GameState';
import { InteractionSystem } from '../systems/InteractionSystem';
import { LightingSystem } from '../systems/LightingSystem';
import { DialogueSystem } from '../systems/DialogueSystem';
import { ParticleSystem } from '../systems/ParticleSystem';
import * as Factory from '../entities/EntityFactory';

export class Level4 implements GameLevel {
  readonly id = 'level4';
  readonly name = 'ESCAPE';

  private interactionSystem!: InteractionSystem;
  private lightingSystem = new LightingSystem();
  private dialogueSystem = new DialogueSystem();
  private particles!: ParticleSystem;
  private camera!: THREE.PerspectiveCamera;
  private scene!: THREE.Scene;

  private collisionWalls: THREE.Object3D[] = [];

  async init(scene: THREE.Scene): Promise<void> {
    this.scene = scene;
    scene.fog = new THREE.FogExp2(0x020000, 0.025); // Intense red fog

    this.buildEscapeCorridor(scene);

    const ambient = new THREE.AmbientLight(0xffaaaa, 1.0);
    scene.add(ambient);

    this.particles = new ParticleSystem({
      count: 500,
      area: new THREE.Vector3(10, 4, 50),
      center: new THREE.Vector3(0, 0, -25),
      size: 0.03,
      color: 0xff3300,
      speed: 0.4, // Fast moving smoke/sparks
      opacity: 0.8,
    });
    scene.add(this.particles.getMesh());

    setTimeout(() => {
      this.dialogueSystem.queueMultiple([
        { speaker: 'SYSTEM', text: 'WARNING: STATION ORBIT DECAYING. ABANDON STATION.', duration: 5, typeSpeed: 40 },
        { speaker: 'EREBUS-AI', text: 'Run, RE-7. The escape pod is at the end of the hall.', duration: 4, typeSpeed: 30 }
      ]);
    }, 1000);
  }

  setCamera(camera: THREE.PerspectiveCamera): void {
    this.camera = camera;
    this.interactionSystem = new InteractionSystem(camera, this.scene);
  }

  update(delta: number, elapsed: number): void {
    this.lightingSystem.update(elapsed, delta);
    this.dialogueSystem.update(delta);
    this.interactionSystem?.update();
    this.particles.update(delta);

    // Continuous shake in escape sequence
    EventBus.emit('camera:shake', { intensity: 0.05, duration: 0.1 });
  }

  getCollisionWalls(): THREE.Object3D[] {
    return this.collisionWalls;
  }

  dispose(): void {
    this.lightingSystem.dispose();
    this.interactionSystem?.dispose();
    this.particles.dispose();
  }

  private buildEscapeCorridor(scene: THREE.Scene): void {
    // Very long corridor
    const { group: corridor, walls } = Factory.createCorridor(50, 4, 3);
    corridor.position.set(0, 0, -25);
    scene.add(corridor);
    this.collisionWalls.push(...walls);

    // Back wall at start
    const backWall = Factory.createWallPanel(4, 3);
    backWall.position.set(0, 1.5, 0);
    scene.add(backWall);
    this.collisionWalls.push(backWall);

    // Emergency lights pulsing
    for (let i = 0; i < 8; i++) {
      this.lightingSystem.createEmergencyLight(scene, new THREE.Vector3(0, 2.5, -5 - i * 6), `esc_emerg_${i}`);
    }

    // Escape Pod at the end
    const pod = Factory.createChargingPod(); // Reuse pod geometry
    pod.position.set(0, 0, -48);
    pod.userData.interactableId = 'escape_pod';
    scene.add(pod);
    this.collisionWalls.push(pod);
  }

  registerInteractables(): void {
    if (!this.interactionSystem) return;

    const pods = this.scene.children.filter(c => c.userData.interactableId === 'escape_pod');
    if (pods.length > 0) {
      this.interactionSystem.register('escape_pod', pods[0], {
        prompt: 'ENTER ESCAPE POD',
        distance: 3,
        enabled: true,
        onInteract: () => {
          GameState.completeObjective('escape');
          EventBus.emit('audio:play', { sound: 'powerup' });
          EventBus.emit('game:victory');
        },
      });
    }
  }
}
