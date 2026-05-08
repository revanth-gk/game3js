/**
 * Level1_Awakening — "AWAKENING"
 * 
 * The player wakes from a charging pod in emergency lighting.
 * Goal: Restore power to the station sector.
 * 
 * Layout: Charging bay → Corridor → Generator room → Main hall with space window
 */

import * as THREE from 'three';
import { GameLevel } from '../engine/SceneManager';
import { EventBus } from '../engine/EventBus';
import { GameState } from '../engine/GameState';
import { InteractionSystem } from '../systems/InteractionSystem';
import { LightingSystem } from '../systems/LightingSystem';
import { DialogueSystem } from '../systems/DialogueSystem';
import { ParticleSystem } from '../systems/ParticleSystem';
import * as Factory from '../entities/EntityFactory';

export class Level1 implements GameLevel {
  readonly id = 'level1';
  readonly name = 'AWAKENING';

  private interactionSystem!: InteractionSystem;
  private lightingSystem = new LightingSystem();
  private dialogueSystem = new DialogueSystem();
  private particles!: ParticleSystem;
  private camera!: THREE.PerspectiveCamera;
  private scene!: THREE.Scene;

  // Door animation state
  private doors: { panel: THREE.Mesh; open: boolean; progress: number; targetX: number }[] = [];
  // Collision walls
  private collisionWalls: THREE.Object3D[] = [];
  // Generator state
  private generatorPowered = false;

  async init(scene: THREE.Scene): Promise<void> {
    this.scene = scene;
    // Camera ref is set externally via setCamera
    scene.fog = new THREE.FogExp2(0x020008, 0.012);

    // ─── Build Station Geometry ───
    this.buildChargingBay(scene);
    this.buildCorridor1(scene);
    this.buildGeneratorRoom(scene);
    this.buildMainHall(scene);

    // ─── Ambient Light (maximized baseline visibility) ───
    const ambient = new THREE.AmbientLight(0xffffff, 2.5);
    scene.add(ambient);

    // ─── Particles (dust motes) ───
    this.particles = new ParticleSystem({
      count: 300,
      area: new THREE.Vector3(30, 4, 40),
      center: new THREE.Vector3(0, 0.5, -15),
      size: 0.015,
      color: 0xaabbcc,
      speed: 0.1,
      opacity: 0.3,
    });
    scene.add(this.particles.getMesh());

    // ─── Initial Dialogue ───
    setTimeout(() => {
      this.dialogueSystem.queueMultiple([
        { speaker: 'SYSTEM', text: 'EMERGENCY PROTOCOL ACTIVE. All primary systems offline. Press [F] to toggle tactical flashlight.', duration: 5, typeSpeed: 35 },
        { speaker: 'SYSTEM', text: 'Android unit RE-7 — reboot sequence complete. Motor functions restored.', duration: 5, typeSpeed: 35 },
        { speaker: 'SYSTEM', text: 'Directive: Locate auxiliary generator. Restore power to Sector 7G.', duration: 0, typeSpeed: 30 },
      ]);
    }, 2000);

    // ─── Initial Objective ───
    setTimeout(() => {
      GameState.setObjective('find_generator', 'Locate the auxiliary generator and restore power');
    }, 8000);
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

  // ─── ROOM BUILDERS ───

  private buildChargingBay(scene: THREE.Scene): void {
    // Room: 6x3x6, has back door (to corridor)
    const room = this.buildRoom(scene, 6, 3, 6, 0, 0, 0, false, true);
    
    // Charging pod
    const pod = Factory.createChargingPod();
    pod.position.set(0, 0, 1);
    pod.rotation.y = Math.PI;
    scene.add(pod);

    // Emergency lights
    this.lightingSystem.createEmergencyLight(scene, new THREE.Vector3(-2, 2.7, 0), 'bay_emerg_1');
    this.lightingSystem.createEmergencyLight(scene, new THREE.Vector3(2, 2.7, 0), 'bay_emerg_2');

    // Standby overhead ceiling panel flickering light (adds gorgeous cool white-blue atmosphere)
    this.lightingSystem.createFlickeringLight(scene, new THREE.Vector3(0, 2.8, 0), 'bay_ceiling_standby', 0x99ccff);

    // Main overhead room light (floods the starting room with clear, bright white light)
    const overheadMainLight = new THREE.PointLight(0xffffff, 6.0, 15, 1.0);
    overheadMainLight.position.set(0, 2.8, 0);
    overheadMainLight.castShadow = true;
    scene.add(overheadMainLight);

    // Door to corridor (south wall, centered)
    const { group: door1, panel: panel1 } = Factory.createDoor();
    door1.position.set(0, 0, -3);
    scene.add(door1);
    this.doors.push({ panel: panel1, open: false, progress: 0, targetX: -1.1 });
    this.collisionWalls.push(panel1);

    // InteractionSystem is created in setCamera() after camera is available
  }

  private buildCorridor1(scene: THREE.Scene): void {
    // Corridor: 3 wide x 3 tall x 12 long, extending south from charging bay
    const { group: corridor, walls } = Factory.createCorridor(12, 3, 3);
    corridor.position.set(0, 0, -9); // Center of corridor
    scene.add(corridor);
    this.collisionWalls.push(...walls);

    // Flickering lights along corridor
    for (let i = 0; i < 4; i++) {
      const z = -4 - i * 2.5;
      this.lightingSystem.createFlickeringLight(scene, new THREE.Vector3(0, 2.8, z), `corr_light_${i}`);
    }

    // Pipes and details
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x222244, metalness: 0.9, roughness: 0.2 });
    for (let i = 0; i < 5; i++) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3, 6), pipeMat);
      pipe.position.set(-1.4, 1.5, -4 - i * 2);
      pipe.rotation.z = Math.PI / 2;
      scene.add(pipe);
    }

    // Sparking light (one broken light)
    const sparkLight = new THREE.PointLight(0x4488ff, 0, 5, 2);
    sparkLight.position.set(0, 2.8, -8);
    scene.add(sparkLight);
    this.lightingSystem.register('spark_light', sparkLight, {
      flicker: { minIntensity: 0, maxIntensity: 8, speed: 25, irregularity: 0.95 }
    });
  }

  private buildGeneratorRoom(scene: THREE.Scene): void {
    // Room: 8x3.5x6, has front door (from corridor) and back door (to main hall)
    const room = this.buildRoom(scene, 8, 3.5, 6, 0, 0, -18, true, true);

    // Door to generator room
    const { group: door2, panel: panel2 } = Factory.createDoor();
    door2.position.set(0, 0, -15);
    scene.add(door2);
    this.doors.push({ panel: panel2, open: false, progress: 0, targetX: -1.1 });
    this.collisionWalls.push(panel2);

    // Generator
    const generator = Factory.createGenerator();
    generator.position.set(2, 0, -19);
    scene.add(generator);

    // Register generator interaction
    // (Will be registered when camera is set)
    generator.userData.interactableId = 'generator';
    generator.userData.entityType = 'generator';

    // Terminal
    const { group: terminal, screen } = Factory.createTerminal();
    terminal.position.set(-2.5, 0, -19.5);
    terminal.rotation.y = Math.PI / 4;
    scene.add(terminal);
    terminal.userData.interactableId = 'gen_terminal';

    // Dim red light
    this.lightingSystem.createEmergencyLight(scene, new THREE.Vector3(0, 3.2, -18), 'gen_emerg');

    // Accent cyan light near generator
    this.lightingSystem.createAccentLight(scene, new THREE.Vector3(2, 1.5, -18.5), 0x00ffcc, 0.5, 'gen_accent');
  }

  private buildMainHall(scene: THREE.Scene): void {
    // Large room after generator: 12x4x10, has front door (from generator room)
    const room = this.buildRoom(scene, 12, 4, 10, 0, 0, -27, true, false);

    // Door to main hall
    const { group: door3, panel: panel3 } = Factory.createDoor(2.2, 3.2);
    door3.position.set(0, 0, -22);
    scene.add(door3);
    this.doors.push({ panel: panel3, open: false, progress: 0, targetX: -1.3 });
    this.collisionWalls.push(panel3);

    // Space window on far wall
    const window1 = Factory.createSpaceWindow(8, 3);
    window1.position.set(0, 0.5, -31.9);
    scene.add(window1);

    // Starfield behind window (particle backdrop)
    const starGeo = new THREE.BufferGeometry();
    const starCount = 500;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 100;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 100;
      positions[i * 3 + 2] = -35 - Math.random() * 50;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.1, transparent: true, opacity: 0.8 });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Main hall lighting (off until power restored)
    const mainLight1 = this.lightingSystem.createAccentLight(scene, new THREE.Vector3(-3, 3.5, -25), 0x2244aa, 0, 'hall_light_1');
    const mainLight2 = this.lightingSystem.createAccentLight(scene, new THREE.Vector3(3, 3.5, -25), 0x2244aa, 0, 'hall_light_2');
    const mainLight3 = this.lightingSystem.createAccentLight(scene, new THREE.Vector3(0, 3.5, -29), 0x00ffcc, 0, 'hall_light_3');

    // Emergency light in hall
    this.lightingSystem.createEmergencyLight(scene, new THREE.Vector3(0, 3.8, -27), 'hall_emerg');
  }

  /** Build a simple rectangular room with collision walls and door gaps. */
  private buildRoom(scene: THREE.Scene, w: number, h: number, d: number, x: number, y: number, z: number, hasFrontDoor = false, hasBackDoor = false): THREE.Group {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const floor = Factory.createFloor(w, d);
    group.add(floor);

    const ceiling = Factory.createCeiling(w, d, h);
    group.add(ceiling);

    // Walls - highly light-reflective, industrial steel
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x8c94a8, metalness: 0.1, roughness: 0.7, emissive: 0x151c2d, emissiveIntensity: 0.25 });

    // Left wall
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.1, h, d), wallMat);
    left.position.set(-w / 2, h / 2, 0);
    left.castShadow = true;
    left.receiveShadow = true;
    group.add(left);
    this.collisionWalls.push(left);

    // Right wall
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.1, h, d), wallMat);
    right.position.set(w / 2, h / 2, 0);
    right.castShadow = true;
    right.receiveShadow = true;
    group.add(right);
    this.collisionWalls.push(right);

    // Back wall (z = -d / 2)
    if (hasBackDoor) {
      const sideWidth = (w - 1.8) / 2;

      const leftPart = new THREE.Mesh(new THREE.BoxGeometry(sideWidth, h, 0.1), wallMat);
      leftPart.position.set(-w / 2 + sideWidth / 2, h / 2, -d / 2);
      leftPart.castShadow = true;
      leftPart.receiveShadow = true;
      group.add(leftPart);
      this.collisionWalls.push(leftPart);

      const rightPart = new THREE.Mesh(new THREE.BoxGeometry(sideWidth, h, 0.1), wallMat);
      rightPart.position.set(w / 2 - sideWidth / 2, h / 2, -d / 2);
      rightPart.castShadow = true;
      rightPart.receiveShadow = true;
      group.add(rightPart);
      this.collisionWalls.push(rightPart);

      // Top header above door
      if (h > 2.6) {
        const headerHeight = h - 2.6;
        const headerPart = new THREE.Mesh(new THREE.BoxGeometry(1.8, headerHeight, 0.1), wallMat);
        headerPart.position.set(0, h - headerHeight / 2, -d / 2);
        headerPart.castShadow = true;
        headerPart.receiveShadow = true;
        group.add(headerPart);
        this.collisionWalls.push(headerPart);
      }
    } else {
      const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), wallMat);
      back.position.set(0, h / 2, -d / 2);
      back.castShadow = true;
      back.receiveShadow = true;
      group.add(back);
      this.collisionWalls.push(back);
    }

    // Front wall (z = d / 2)
    if (hasFrontDoor) {
      const sideWidth = (w - 1.8) / 2;

      const leftPart = new THREE.Mesh(new THREE.BoxGeometry(sideWidth, h, 0.1), wallMat);
      leftPart.position.set(-w / 2 + sideWidth / 2, h / 2, d / 2);
      leftPart.castShadow = true;
      leftPart.receiveShadow = true;
      group.add(leftPart);
      this.collisionWalls.push(leftPart);

      const rightPart = new THREE.Mesh(new THREE.BoxGeometry(sideWidth, h, 0.1), wallMat);
      rightPart.position.set(w / 2 - sideWidth / 2, h / 2, d / 2);
      rightPart.castShadow = true;
      rightPart.receiveShadow = true;
      group.add(rightPart);
      this.collisionWalls.push(rightPart);

      // Top header above door
      if (h > 2.6) {
        const headerHeight = h - 2.6;
        const headerPart = new THREE.Mesh(new THREE.BoxGeometry(1.8, headerHeight, 0.1), wallMat);
        headerPart.position.set(0, h - headerHeight / 2, d / 2);
        headerPart.castShadow = true;
        headerPart.receiveShadow = true;
        group.add(headerPart);
        this.collisionWalls.push(headerPart);
      }
    } else {
      const front = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), wallMat);
      front.position.set(0, h / 2, d / 2);
      front.castShadow = true;
      front.receiveShadow = true;
      group.add(front);
      this.collisionWalls.push(front);
    }

    // Wall trim (emissive stripe at waist height)
    const trimMat = new THREE.MeshBasicMaterial({ color: 0x001a33 });
    [-w / 2 + 0.06, w / 2 - 0.06].forEach(xp => {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, d - 0.2), trimMat);
      trim.position.set(xp, 0.9, 0);
      group.add(trim);
    });

    scene.add(group);
    return group;
  }

  /** Register all interactables (call after camera is set). */
  registerInteractables(): void {
    if (!this.interactionSystem) return;

    // Door interactions
    this.doors.forEach((door, i) => {
      const parentGroup = door.panel.parent!;
      this.interactionSystem.register(`door_${i}`, parentGroup, {
        prompt: 'OPEN DOOR',
        distance: 3,
        enabled: true,
        onInteract: () => {
          if (!door.open) {
            door.open = true;
            EventBus.emit('door:open', { id: `door_${i}` });
            // Play door sound via audio manager (handled in main)
            EventBus.emit('audio:play', { sound: 'door' });
          }
        },
      });
    });

    // Generator interaction
    const genObjects = this.scene.children.filter(c => c.userData.entityType === 'generator');
    if (genObjects.length > 0) {
      this.interactionSystem.register('generator', genObjects[0], {
        prompt: 'ACTIVATE GENERATOR',
        distance: 3,
        enabled: true,
        onInteract: () => {
          if (this.generatorPowered) return;
          this.generatorPowered = true;
          GameState.setFlag('reactorRestored');
          GameState.completeObjective('find_generator');
          EventBus.emit('power:restored');
          EventBus.emit('audio:play', { sound: 'powerup' });
          EventBus.emit('effect:glitch', { duration: 800 });
          EventBus.emit('camera:shake', { intensity: 0.15, duration: 1.5 });

          // Change generator indicator to green
          genObjects[0].traverse(c => {
            if (c.userData.indicator) {
              (c as THREE.Mesh).material = new THREE.MeshBasicMaterial({ color: 0x00ff88 });
            }
          });

          // Turn on main hall lights
          setTimeout(() => {
            this.lightingSystem.setEnabled('hall_light_1', true);
            this.lightingSystem.setEnabled('hall_light_2', true);
            this.lightingSystem.setEnabled('hall_light_3', true);
            // Update their base intensities
            const lm = this.lightingSystem as any;
            ['hall_light_1', 'hall_light_2', 'hall_light_3'].forEach(id => {
              const m = lm.lights?.get(id);
              if (m) m.baseIntensity = 2;
            });
          }, 2000);

          // Post-power dialogue
          setTimeout(() => {
            this.dialogueSystem.queueMultiple([
              { speaker: 'EREBUS-AI', text: 'Power restored to Sector 7G. Welcome back, RE-7.', duration: 4, typeSpeed: 35 },
              { speaker: 'EREBUS-AI', text: 'I have been... waiting. There is something you need to see.', duration: 5, typeSpeed: 30 },
              { speaker: 'EREBUS-AI', text: 'Proceed to the observation deck. An unknown signal has been detected.', duration: 0, typeSpeed: 30,
                onComplete: () => {
                  GameState.setObjective('reach_observation', 'Proceed to the observation deck');
                  // Open all doors
                  this.doors.forEach(d => { d.open = true; });
                }
              },
            ]);
          }, 3000);

          // Signal event after more time
          setTimeout(() => {
            EventBus.emit('signal:received');
            EventBus.emit('effect:glitch', { duration: 1500 });
            this.dialogueSystem.show({
              speaker: '??? UNKNOWN SIGNAL ???',
              text: '... do not ... trust ... the silence ... we are ... you are ...',
              duration: 6,
              typeSpeed: 20,
              onComplete: () => {
                EventBus.emit('level:change', { levelId: 'level2' });
              }
            });
          }, 15000);
        },
      });
    }

    // Terminal interaction
    const termObjects = this.scene.children.filter(c => c.userData.interactableId === 'gen_terminal');
    if (termObjects.length > 0) {
      this.interactionSystem.register('gen_terminal', termObjects[0], {
        prompt: 'ACCESS TERMINAL',
        distance: 2.5,
        enabled: true,
        onInteract: () => {
          EventBus.emit('audio:play', { sound: 'terminal' });
          this.dialogueSystem.queueMultiple([
            { speaker: 'TERMINAL LOG', text: 'Station Erebus — Day 847. Crew rotation cancelled indefinitely.', duration: 4, typeSpeed: 35 },
            { speaker: 'TERMINAL LOG', text: 'Automated systems degrading. Multiple hull breach warnings in Sectors 3, 5, 12.', duration: 5, typeSpeed: 35 },
            { speaker: 'TERMINAL LOG', text: 'NOTE: All crew pods show EMPTY status. No life signs aboard.', duration: 0, typeSpeed: 30 },
          ]);
        },
      });
    }
  }

  /** Animate sliding doors. */
  private updateDoors(delta: number): void {
    for (const door of this.doors) {
      if (door.open && door.progress < 1) {
        door.progress = Math.min(door.progress + delta * 0.8, 1);
        const eased = 1 - Math.pow(1 - door.progress, 3); // easeOutCubic
        door.panel.position.x = eased * door.targetX;
      }
    }
  }
}
