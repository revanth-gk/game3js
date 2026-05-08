import * as THREE from 'three';
import { GameLevel } from '../engine/SceneManager';
import { EventBus } from '../engine/EventBus';
import { GameState } from '../engine/GameState';
import { InteractionSystem } from '../systems/InteractionSystem';
import { LightingSystem } from '../systems/LightingSystem';
import { DialogueSystem } from '../systems/DialogueSystem';
import { ParticleSystem } from '../systems/ParticleSystem';
import * as Factory from '../entities/EntityFactory';

export class Level2 implements GameLevel {
  readonly id = 'level2';
  readonly name = 'THE DESCENT';

  private interactionSystem!: InteractionSystem;
  private lightingSystem = new LightingSystem();
  private dialogueSystem = new DialogueSystem();
  private particles!: ParticleSystem;
  private camera!: THREE.PerspectiveCamera;
  private scene!: THREE.Scene;

  private doors: { panel: THREE.Mesh; open: boolean; progress: number; targetX: number }[] = [];
  private collisionWalls: THREE.Object3D[] = [];
  private keycardFound = false;

  async init(scene: THREE.Scene): Promise<void> {
    this.scene = scene;
    // Fog similar to level 1 but slightly denser for atmosphere
    scene.fog = new THREE.FogExp2(0x020008, 0.018);

    // Build Level 2
    this.buildElevator(scene);
    this.buildMaintenanceShaft(scene);

    // Ambient light - high enough to see without flashlight
    const ambient = new THREE.AmbientLight(0xffffff, 1.5);
    scene.add(ambient);

    this.particles = new ParticleSystem({
      count: 200,
      area: new THREE.Vector3(20, 4, 30),
      center: new THREE.Vector3(0, 0, -15),
      size: 0.02,
      color: 0x4466aa,
      speed: 0.05,
      opacity: 0.4,
    });
    scene.add(this.particles.getMesh());

    setTimeout(() => {
      this.dialogueSystem.queueMultiple([
        { speaker: 'EREBUS-AI', text: 'Elevator stalled. Lower levels are structurally compromised.', duration: 5, typeSpeed: 30 },
        { speaker: 'EREBUS-AI', text: 'You must find an override keycard to bypass the blast doors.', duration: 5, typeSpeed: 30, onComplete: () => {
          GameState.setObjective('find_keycard', 'Find a security keycard in the maintenance shaft');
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
  }

  getCollisionWalls(): THREE.Object3D[] {
    return this.collisionWalls;
  }

  dispose(): void {
    this.lightingSystem.dispose();
    this.interactionSystem?.dispose();
    this.particles.dispose();
  }

  private buildElevator(scene: THREE.Scene): void {
    const { group: corridor, walls } = Factory.createCorridor(6, 3, 3);
    corridor.position.set(0, 0, -3);
    scene.add(corridor);
    this.collisionWalls.push(...walls);

    // Back wall
    const backWall = Factory.createWallPanel(3, 3);
    backWall.position.set(0, 1.5, 0);
    scene.add(backWall);
    this.collisionWalls.push(backWall);

    this.lightingSystem.createFlickeringLight(scene, new THREE.Vector3(0, 2.8, -3), 'elev_light', 0xddddff);

    const { group: door, panel } = Factory.createDoor();
    door.position.set(0, 0, -6);
    scene.add(door);
    this.doors.push({ panel, open: false, progress: 0, targetX: -1.1 });
    this.collisionWalls.push(panel);
  }

  private buildMaintenanceShaft(scene: THREE.Scene): void {
    const { group: corridor, walls } = Factory.createCorridor(20, 4, 3);
    corridor.position.set(0, 0, -16);
    scene.add(corridor);
    this.collisionWalls.push(...walls);

    // Red emergency lighting
    for (let i = 0; i < 3; i++) {
      this.lightingSystem.createEmergencyLight(scene, new THREE.Vector3(0, 2.5, -10 - i * 6), `maint_emerg_${i}`);
    }

    // Dead crewmate / terminal
    const { group: terminal, screen } = Factory.createTerminal();
    terminal.position.set(1, 0, -20);
    terminal.rotation.y = -Math.PI / 4;
    scene.add(terminal);
    terminal.userData.interactableId = 'dead_crewmate';
    
    // Blast door at end
    const { group: blastDoor, panel } = Factory.createDoor(2.5, 3);
    blastDoor.position.set(0, 0, -26);
    scene.add(blastDoor);
    blastDoor.userData.interactableId = 'blast_door';
    this.collisionWalls.push(panel);
    this.doors.push({ panel, open: false, progress: 0, targetX: -1.3 });
  }

  registerInteractables(): void {
    if (!this.interactionSystem) return;

    // Elevator door
    this.interactionSystem.register('door_0', this.doors[0].panel.parent!, {
      prompt: 'OPEN ELEVATOR DOOR',
      distance: 3,
      enabled: true,
      onInteract: () => {
        if (!this.doors[0].open) {
          this.doors[0].open = true;
          EventBus.emit('door:open', { id: 'door_0' });
          EventBus.emit('audio:play', { sound: 'door' });
        }
      },
    });

    const termObjects = this.scene.children.filter(c => c.userData.interactableId === 'dead_crewmate');
    if (termObjects.length > 0) {
      this.interactionSystem.register('dead_crewmate', termObjects[0], {
        prompt: 'SEARCH REMAINS',
        distance: 2.5,
        enabled: true,
        onInteract: () => {
          if (this.keycardFound) return;
          this.keycardFound = true;
          GameState.completeObjective('find_keycard');
          EventBus.emit('audio:play', { sound: 'powerup' });
          
          this.dialogueSystem.queueMultiple([
            { speaker: 'SYSTEM', text: 'Secured Level 3 Override Keycard.', duration: 3, typeSpeed: 40 },
            { speaker: 'EREBUS-AI', text: 'Good. Now proceed through the blast door to the Core.', duration: 4, typeSpeed: 30, onComplete: () => {
              GameState.setObjective('enter_core', 'Bypass the blast doors and enter the Core');
            }}
          ]);
        },
      });
    }

    const blastDoorObjects = this.scene.children.filter(c => c.userData.interactableId === 'blast_door');
    if (blastDoorObjects.length > 0) {
      this.interactionSystem.register('blast_door', blastDoorObjects[0], {
        prompt: 'UNLOCK BLAST DOOR',
        distance: 3,
        enabled: true,
        onInteract: () => {
          if (!this.keycardFound) {
            this.dialogueSystem.show({ speaker: 'SYSTEM', text: 'ACCESS DENIED. Level 3 Keycard Required.', duration: 3, typeSpeed: 40 });
            EventBus.emit('audio:play', { sound: 'terminal' });
            return;
          }
          if (!this.doors[1].open) {
            this.doors[1].open = true;
            EventBus.emit('door:open', { id: 'blast_door' });
            EventBus.emit('audio:play', { sound: 'powerup' });
            
            GameState.completeObjective('enter_core');
            
            setTimeout(() => {
              // Transition to Level 3
              EventBus.emit('level:change', { levelId: 'level3' });
            }, 2000);
          }
        },
      });
    }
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
