/**
 * EntityFactory — Creates placeholder game entities using only primitive geometry.
 * Every entity is designed for future asset replacement.
 */

import * as THREE from 'three';

/** Create a sliding door with frame. */
export function createDoor(width = 1.8, height = 2.6): { group: THREE.Group; panel: THREE.Mesh; frame: THREE.Group } {
  const group = new THREE.Group();
  // Frame
  const frame = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1a1a2e, metalness: 0.8, roughness: 0.3 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.15, 0.3), frameMat);
  top.position.y = height;
  frame.add(top);
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.15, height, 0.3), frameMat);
  left.position.set(-width / 2 - 0.075, height / 2, 0);
  frame.add(left);
  const right = left.clone();
  right.position.x = width / 2 + 0.075;
  frame.add(right);
  frame.traverse(c => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  group.add(frame);

  // Panel (the part that slides)
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x0a0a1a, metalness: 0.9, roughness: 0.2, emissive: 0x001122, emissiveIntensity: 0.1 });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(width, height - 0.15, 0.08), panelMat);
  panel.position.y = (height - 0.15) / 2;
  panel.castShadow = true;
  panel.receiveShadow = true;
  group.add(panel);

  // Emissive strip on door
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xff1a1a });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(width * 0.8, 0.02, 0.09), stripMat);
  strip.position.set(0, height * 0.5, 0.01);
  panel.add(strip);

  return { group, panel, frame };
}

/** Create a terminal console. */
export function createTerminal(): { group: THREE.Group; screen: THREE.Mesh } {
  const group = new THREE.Group();
  // Base
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1a1a2e, metalness: 0.7, roughness: 0.4 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.0, 0.5), baseMat);
  base.position.y = 0.5;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);
  // Screen
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x003322 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.4), screenMat);
  screen.position.set(0, 0.85, 0.26);
  screen.rotation.x = -0.15;
  group.add(screen);
  // Keyboard
  const kbMat = new THREE.MeshStandardMaterial({ color: 0x111122, metalness: 0.5, roughness: 0.6 });
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.2), kbMat);
  kb.position.set(0, 1.01, 0.05);
  group.add(kb);
  return { group, screen };
}

/** Create a power generator unit. */
export function createGenerator(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2a2a3e, metalness: 0.8, roughness: 0.3 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2, 1), mat);
  body.position.y = 1;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  // Pipes
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x444466, metalness: 0.9, roughness: 0.2 });
  for (let i = 0; i < 3; i++) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 8), pipeMat);
    pipe.position.set(-0.5 + i * 0.5, 1.25, 0.55);
    group.add(pipe);
  }
  // Indicator light
  const indMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
  const ind = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), indMat);
  ind.position.set(0, 1.8, 0.51);
  ind.userData.indicator = true;
  group.add(ind);
  return group;
}

/** Create a wall panel segment. */
export function createWallPanel(w: number, h: number): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({ color: 0x8c94a8, metalness: 0.1, roughness: 0.7, emissive: 0x151c2d, emissiveIntensity: 0.25 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Create a floor tile. */
export function createFloor(w: number, d: number): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({ color: 0x7a8095, metalness: 0.1, roughness: 0.8 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return mesh;
}

/** Create a ceiling tile. */
export function createCeiling(w: number, d: number, h: number): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({ color: 0x70768a, metalness: 0.1, roughness: 0.8 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.y = h;
  mesh.receiveShadow = true;
  return mesh;
}

/** Create a corridor section. */
export function createCorridor(length: number, width: number, height: number): { group: THREE.Group, walls: THREE.Mesh[] } {
  const group = new THREE.Group();
  const walls: THREE.Mesh[] = [];
  group.add(createFloor(width, length));
  group.add(createCeiling(width, length, height));
  const leftWall = createWallPanel(length, height);
  leftWall.position.set(-width / 2, height / 2, 0);
  leftWall.rotation.y = Math.PI / 2;
  group.add(leftWall);
  walls.push(leftWall);
  const rightWall = createWallPanel(length, height);
  rightWall.position.set(width / 2, height / 2, 0);
  rightWall.rotation.y = -Math.PI / 2;
  group.add(rightWall);
  walls.push(rightWall);
  // Wall trim strips (emissive)
  const trimMat = new THREE.MeshBasicMaterial({ color: 0x001a33 });
  [-1, 1].forEach(side => {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, length), trimMat);
    trim.position.set(side * (width / 2 - 0.05), 0.9, 0);
    trim.rotation.y = 0;
    group.add(trim);
  });
  return { group, walls };
}

/** Create space window (viewport to the void). */
export function createSpaceWindow(w: number, h: number): THREE.Group {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1a1a2e, metalness: 0.9, roughness: 0.2 });
  const f = 0.1;
  [[-w/2-f/2, h/2, f, h+f*2], [w/2+f/2, h/2, f, h+f*2], [0, -f/2, w, f], [0, h+f/2, w, f]].forEach(([x,y,bw,bh]) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(bw as number, bh as number, 0.15), frameMat);
    bar.position.set(x as number, y as number, 0);
    group.add(bar);
  });
  // Glass — dark blue transparent
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x000820, transparent: true, opacity: 0.3, metalness: 0.1, roughness: 0.05, transmission: 0.6 });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
  glass.position.set(0, h / 2, -0.05);
  group.add(glass);
  return group;
}

/** Charging pod — where the player wakes up. */
export function createChargingPod(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x1a1a2e, metalness: 0.8, roughness: 0.3 });
  // Base
  const base = new THREE.Mesh(new THREE.BoxGeometry(1, 0.3, 2.2), mat);
  base.position.y = 0.15;
  base.castShadow = true;
  group.add(base);
  // Back panel
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2, 0.1), mat);
  back.position.set(0, 1.15, -1.05);
  back.castShadow = true;
  group.add(back);
  // Side panels
  [-1, 1].forEach(side => {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 2), mat);
    panel.position.set(side * 0.54, 1.05, 0);
    panel.castShadow = true;
    group.add(panel);
  });
  // Emissive interior strips
  const emMat = new THREE.MeshBasicMaterial({ color: 0x00ffcc });
  [-0.45, 0.45].forEach(x => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.5, 0.02), emMat);
    strip.position.set(x, 1, -1);
    group.add(strip);
  });

  // Neon glowing pod interior light to cast bright sci-fi light on start
  const podLight = new THREE.PointLight(0x00ffcc, 4.0, 7, 1.2);
  podLight.position.set(0, 1.2, -0.6);
  podLight.castShadow = true;
  group.add(podLight);

  return group;
}
