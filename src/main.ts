/**
 * main.ts — Game entry point. Orchestrates all systems.
 *
 * ARCHITECTURE:
 * 1. Initialize renderer, scene, camera
 * 2. Initialize input, audio, player controller
 * 3. Load Level 1
 * 4. Start game loop: input → update → render
 * 5. Handle title screen, loading, pause
 */

import * as THREE from 'three';
import { GameRenderer } from './engine/rendering/Renderer';
import { SceneManager } from './engine/SceneManager';
import { PlayerController } from './engine/PlayerController';
import { InputManager } from './engine/InputManager';
import { EventBus } from './engine/EventBus';
import { GameState } from './engine/GameState';
import { AudioManager } from './engine/audio/AudioManager';
import { Level1 } from './levels/Level1_Awakening';

// ─── DOM Elements ───
const loadingScreen = document.getElementById('loading-screen')!;
const loadBar = document.getElementById('load-bar')!;
const titleScreen = document.getElementById('title-screen')!;
const gameUI = document.getElementById('game-ui')!;
const objectiveText = document.getElementById('objective-text')!;

// ─── Core Systems ───
const sceneManager = new SceneManager();
const player = new PlayerController();
const audio = new AudioManager();

// Add audio listener to camera
player.camera.add(audio.getListener());

// ─── Renderer ───
const gameRenderer = new GameRenderer(sceneManager.scene, player.camera);

// ─── Game Clock ───
const clock = new THREE.Clock(false);
let isRunning = false;

// ─── Loading Sequence ───
async function boot(): Promise<void> {
  // Simulate loading with progress
  for (let i = 0; i <= 100; i += 5) {
    loadBar.style.width = `${i}%`;
    await sleep(40);
  }

  // Register levels
  const level1 = new Level1();
  sceneManager.register(level1);

  // Load Level 1
  await sceneManager.loadLevel('level1');

  // Set camera on level
  level1.setCamera(player.camera);

  // Set player start position (inside charging pod)
  player.setPosition(0, 0, 1.5);
  player.setRotation(Math.PI); // Facing away from pod

  // Add player body to scene
  sceneManager.scene.add(player.body);

  // Set collision walls
  player.setCollisionObjects(level1.getCollisionWalls());

  // Register interactables (needs camera)
  level1.registerInteractables();

  // Show title screen
  await sleep(500);
  loadingScreen.classList.add('hidden');
  titleScreen.style.display = 'flex';
}

// ─── Start Game ───
function startGame(): void {
  titleScreen.classList.add('hidden');
  gameUI.style.display = 'block';

  // Initialize input
  InputManager.init();

  // Request pointer lock on click
  gameRenderer.getCanvas().addEventListener('click', () => {
    if (!InputManager.getPointerLocked()) {
      InputManager.requestPointerLock(gameRenderer.getCanvas());
    }
  });

  // Start audio
  audio.initAmbience();

  // Start clock
  clock.start();
  isRunning = true;
  GameState.set({ isPlaying: true });
  EventBus.emit('game:start');

  // Start game loop
  gameLoop();
}

// ─── Game Loop ───
function gameLoop(): void {
  if (!isRunning) return;
  requestAnimationFrame(gameLoop);

  const delta = Math.min(clock.getDelta(), 0.1); // Cap delta to prevent huge jumps
  const elapsed = clock.getElapsedTime();

  // ─── Update Phase ───
  // Input is read by systems directly via InputManager

  // Player controller
  if (!GameState.get().isPaused && !GameState.get().isInCutscene) {
    player.update(delta);
  }

  // Scene/level update
  sceneManager.update(delta, elapsed);

  // Renderer shader updates
  gameRenderer.update(elapsed);

  // ─── Render Phase ───
  gameRenderer.render();

  // ─── End Frame ───
  InputManager.endFrame();

  // Update objective display
  const state = GameState.get();
  if (state.currentObjective) {
    const obj = state.objectives.find(o => o.id === state.currentObjective);
    if (obj) {
      objectiveText.textContent = obj.completed ? `✓ ${obj.text}` : obj.text;
      objectiveText.style.opacity = obj.completed ? '0.4' : '0.85';
    }
  }
}

// ─── Audio Event Handlers ───
EventBus.on('audio:play', (e) => {
  switch (e.data?.sound) {
    case 'door': audio.playDoorSound(); break;
    case 'terminal': audio.playTerminalSound(); break;
    case 'powerup': audio.playPowerUpSound(); break;
    case 'signal': audio.playSignalSound(); break;
    case 'flashlight': audio.playTone(1600, 0.05, 0.12, 'square'); break;
  }
});

// ─── Flashlight HUD Updates ───
const batteryFill = document.getElementById('flashlight-battery');
const statusText = document.getElementById('flashlight-status');
const stateText = document.getElementById('flashlight-state-text');

EventBus.on('flashlight:battery', (e) => {
  const battery = e.data?.battery ?? 1.0;
  const active = e.data?.active ?? false;

  if (batteryFill) {
    batteryFill.style.width = `${battery * 100}%`;
    if (battery < 0.25) {
      batteryFill.style.background = '#ff3333';
      batteryFill.style.boxShadow = '0 0 10px rgba(255, 51, 51, 0.6)';
    } else {
      batteryFill.style.background = '#00ffcc';
      batteryFill.style.boxShadow = '0 0 10px rgba(0, 255, 204, 0.6)';
    }
  }

  if (statusText) {
    statusText.textContent = `${Math.round(battery * 100)}%`;
  }

  if (stateText) {
    stateText.textContent = active ? 'ACTIVE' : 'OFF';
    stateText.className = active ? 'status-on' : 'status-off';
  }
});

EventBus.on('signal:received', () => {
  audio.playSignalSound();
  audio.setTensionLevel(0.6);
});

EventBus.on('power:restored', () => {
  // Reduce fog density
  if (sceneManager.scene.fog instanceof THREE.FogExp2) {
    const startDensity = sceneManager.scene.fog.density;
    const targetDensity = 0.015;
    const startTime = performance.now();
    const animate = () => {
      const p = Math.min((performance.now() - startTime) / 3000, 1);
      (sceneManager.scene.fog as THREE.FogExp2).density = THREE.MathUtils.lerp(startDensity, targetDensity, p);
      if (p < 1) requestAnimationFrame(animate);
    };
    animate();
  }
  // Increase bloom briefly
  gameRenderer.setBloom(1.2);
  setTimeout(() => gameRenderer.setBloom(0.6), 3000);
  // Increase chromatic aberration briefly
  gameRenderer.setChromaticAberration(0.01);
  setTimeout(() => gameRenderer.setChromaticAberration(0.003), 2000);
});

// ─── Pause System ───
EventBus.on('game:pause', () => {
  GameState.set({ isPaused: true });
  clock.stop();
});

EventBus.on('game:resume', () => {
  GameState.set({ isPaused: false });
  clock.start();
});

// Escape to release pointer lock
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && InputManager.getPointerLocked()) {
    InputManager.exitPointerLock();
  }
});

// ─── Title Screen Click Handler ───
titleScreen.addEventListener('click', () => {
  startGame();
});

// ─── Utility ───
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── Boot ───
boot().catch(err => console.error('[BOOT ERROR]', err));
