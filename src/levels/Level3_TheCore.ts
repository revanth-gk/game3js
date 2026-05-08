import * as THREE from 'three';
import { GameLevel } from '../engine/SceneManager';
import { EventBus } from '../engine/EventBus';
import { GameState } from '../engine/GameState';
import { InteractionSystem } from '../systems/InteractionSystem';
import { LightingSystem } from '../systems/LightingSystem';
import { DialogueSystem } from '../systems/DialogueSystem';
import { ParticleSystem } from '../systems/ParticleSystem';
import * as Factory from '../entities/EntityFactory';

export class Level3 implements GameLevel {
  readonly id = 'level3';
  readonly name = 'THE CORE';

  private interactionSystem!: InteractionSystem;
  private lightingSystem = new LightingSystem();
  private dialogueSystem = new DialogueSystem();
  private particles!: ParticleSystem;
  private camera!: THREE.PerspectiveCamera;
  private scene!: THREE.Scene;

  private collisionWalls: THREE.Object3D[] = [];
  private coreMesh!: THREE.Mesh;
  private activeTerminals = 0;
  private doors: { panel: THREE.Mesh; open: boolean; progress: number; targetX: number }[] = [];

  async init(scene: THREE.Scene): Promise<void> {
    this.scene = scene;
    scene.fog = new THREE.FogExp2(0x000810, 0.015);

    this.buildCoreRoom(scene);

    const ambient = new THREE.AmbientLight(0xffffff, 1.5);
    scene.add(ambient);

    this.particles = new ParticleSystem({
      count: 400,
      area: new THREE.Vector3(40, 10, 40),
      center: new THREE.Vector3(0, 0, -20),
      size: 0.03,
      color: 0xcc4400,
      speed: 0.15,
      opacity: 0.6,
    });
    scene.add(this.particles.getMesh());

    setTimeout(() => {
      this.dialogueSystem.queueMultiple([
        { speaker: 'EREBUS-AI', text: 'The main cooling loop has collapsed. A meltdown is imminent.', duration: 5, typeSpeed: 30 },
        { speaker: 'EREBUS-AI', text: 'Activate the three manual override terminals to purge the core and unlock the escape pods.', duration: 6, typeSpeed: 30, onComplete: () => {
          GameState.setObjective('activate_core', `Activate Cooling Terminals (0/3)`);
        }},
      ]);
    }, 2000);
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
    this.updateDoors(delta);
    
    if (this.coreMesh) {
      this.coreMesh.rotation.y += delta * 0.2;
      const mat = this.coreMesh.material as THREE.MeshStandardMaterial;
      // Pulse emission based on active terminals
      const pulseSpeed = this.activeTerminals === 3 ? 1.0 : (3 - this.activeTerminals) * 2;
      mat.emissiveIntensity = 0.5 + Math.sin(elapsed * pulseSpeed) * 0.3;
    }
  }

  getCollisionWalls(): THREE.Object3D[] {
    return this.collisionWalls;
  }

  dispose(): void {
    this.lightingSystem.dispose();
    this.interactionSystem?.dispose();
    this.particles.dispose();
  }

  private buildCoreRoom(scene: THREE.Scene): void {
    // Huge square room
    const floor = Factory.createFloor(40, 40);
    floor.position.set(0, 0, -20);
    scene.add(floor);
    
    const ceiling = Factory.createCeiling(40, 40, 10);
    ceiling.position.set(0, 0, -20);
    scene.add(ceiling);

    const walls = [
      { x: -20, z: -20, w: 0.2, d: 40 },
      { x: 20, z: -20, w: 0.2, d: 40 },
      { x: 0, z: 0, w: 40, d: 0.2 },
      { x: 0, z: -40, w: 40, d: 0.2 },
    ];

    walls.forEach(w => {
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(w.w, 10, w.d),
        new THREE.MeshStandardMaterial({ color: 0x111122, roughness: 0.7 })
      );
      wall.position.set(w.x, 5, w.z);
      scene.add(wall);
      this.collisionWalls.push(wall);
    });

    // The Core
    const coreMat = new THREE.MeshStandardMaterial({ 
      color: 0xff3300, 
      emissive: 0xff1100, 
      emissiveIntensity: 0.8,
      metalness: 0.8,
      roughness: 0.2
    });
    this.coreMesh = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 10, 32), coreMat);
    this.coreMesh.position.set(0, 5, -20);
    scene.add(this.coreMesh);
    this.collisionWalls.push(this.coreMesh); // cylindrical collision box is slightly inaccurate but works

    // Huge core light
    this.lightingSystem.createAccentLight(scene, new THREE.Vector3(0, 5, -20), 0xff3300, 6, 'core_light');

    // Terminals
    const termPositions = [
      { x: -10, z: -20, rot: Math.PI / 2 },
      { x: 10, z: -20, rot: -Math.PI / 2 },
      { x: 0, z: -30, rot: 0 }
    ];

    termPositions.forEach((pos, i) => {
      const { group: terminal } = Factory.createTerminal();
      terminal.position.set(pos.x, 0, pos.z);
      terminal.rotation.y = pos.rot;
      scene.add(terminal);
      terminal.userData.interactableId = `core_term_${i}`;
      terminal.userData.active = false;
      this.collisionWalls.push(terminal);
    });

    // Escape Door
    const { group: door, panel } = Factory.createDoor(2.5, 3.5);
    door.position.set(0, 0, -39.8);
    scene.add(door);
    this.collisionWalls.push(panel);
    door.userData.interactableId = 'escape_door';
    this.doors.push({ panel, open: false, progress: 0, targetX: -1.3 });
  }

  registerInteractables(): void {
    if (!this.interactionSystem) return;

    for (let i = 0; i < 3; i++) {
      const termObjects = this.scene.children.filter(c => c.userData.interactableId === `core_term_${i}`);
      if (termObjects.length > 0) {
        this.interactionSystem.register(`core_term_${i}`, termObjects[0], {
          prompt: 'ACTIVATE COOLING PROTOCOL',
          distance: 3,
          enabled: true,
          onInteract: () => {
            if (termObjects[0].userData.active) return;
            termObjects[0].userData.active = true;
            this.activeTerminals++;
            
            EventBus.emit('audio:play', { sound: 'terminal' });
            GameState.setObjective('activate_core', `Activate Cooling Terminals (${this.activeTerminals}/3)`);

            // Change terminal screen to blue
            termObjects[0].traverse(child => {
              if (child instanceof THREE.Mesh && child.geometry instanceof THREE.PlaneGeometry) {
                child.material = new THREE.MeshBasicMaterial({ color: 0x00aaff });
              }
            });

            if (this.activeTerminals === 3) {
              this.coreRestored();
            }
          },
        });
      }
    }

    const escapeDoors = this.scene.children.filter(c => c.userData.interactableId === 'escape_door');
    if (escapeDoors.length > 0) {
      this.interactionSystem.register('escape_door', escapeDoors[0], {
        prompt: 'ENTER ESCAPE CORRIDOR',
        distance: 4,
        enabled: true,
        onInteract: () => {
          if (this.activeTerminals < 3) {
            this.dialogueSystem.show({ speaker: 'SYSTEM', text: 'LOCKDOWN ACTIVE. Core stabilization required.', duration: 3, typeSpeed: 40 });
            EventBus.emit('audio:play', { sound: 'terminal' });
            return;
          }
          if (!this.doors[0].open) {
            this.doors[0].open = true;
            EventBus.emit('door:open', { id: 'escape_door' });
            EventBus.emit('audio:play', { sound: 'powerup' });
            
            setTimeout(() => {
              EventBus.emit('level:change', { levelId: 'level4' });
            }, 2000);
          }
        },
      });
    }
  }

  private coreRestored(): void {
    GameState.completeObjective('activate_core');
    EventBus.emit('effect:glitch', { duration: 1000 });
    EventBus.emit('camera:shake', { intensity: 0.2, duration: 2.0 });

    // Change core color to cool blue
    (this.coreMesh.material as THREE.MeshStandardMaterial).color.setHex(0x00aaff);
    (this.coreMesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x0055ff);
    
    // Update lighting
    const lm = this.lightingSystem as any;
    const cl = lm.lights?.get('core_light');
    if (cl) cl.color.setHex(0x00aaff);

    // Update particles
    this.particles.dispose();
    this.particles = new ParticleSystem({
      count: 200,
      area: new THREE.Vector3(40, 10, 40),
      center: new THREE.Vector3(0, 0, -20),
      size: 0.02,
      color: 0x00aaff,
      speed: 0.05,
      opacity: 0.4,
    });
    this.scene.add(this.particles.getMesh());

    this.dialogueSystem.queueMultiple([
      { speaker: 'EREBUS-AI', text: 'Core temperatures stabilizing. Lockdown lifted.', duration: 4, typeSpeed: 30 },
      { speaker: 'EREBUS-AI', text: 'Proceed to the escape pods immediately. I will... remain behind.', duration: 5, typeSpeed: 30, onComplete: () => {
        GameState.setObjective('escape', 'Reach the Escape Pods');
      }}
    ]);
  }

  private updateDoors(delta: number): void {
    for (const door of this.doors) {
      if (door.open && door.progress < 1) {
        door.progress = Math.min(door.progress + delta * 0.8, 1);
        const eased = 1 - Math.pow(1 - door.progress, 3);
        door.panel.position.x = eased * door.targetX;
      }
    }
  }
}
