/**
 * AudioManager — Procedural audio and Web Audio API integration.
 *
 * WHY: Sound is 50% of atmosphere. Without real audio files, we generate
 * ambient drones, machine hums, and signal tones using oscillators and
 * noise generators. When real assets arrive, the same API plays them.
 *
 * HOW: Web Audio API with oscillators for procedural sounds, and
 * AudioBuffer/HTML5 Audio for loaded files. Supports positional audio
 * through Three.js AudioListener/PositionalAudio.
 */

import * as THREE from 'three';
import { EventBus } from '../EventBus';

export class AudioManager {
  private context: AudioContext;
  private masterGain: GainNode;
  private listener: THREE.AudioListener;
  
  // Active procedural sounds
  private drones: Map<string, OscillatorNode> = new Map();
  private droneGains: Map<string, GainNode> = new Map();

  private initialized = false;

  constructor() {
    this.context = new AudioContext();
    this.masterGain = this.context.createGain();
    this.masterGain.gain.value = 0.4;
    this.masterGain.connect(this.context.destination);

    this.listener = new THREE.AudioListener();

    // Resume AudioContext on user interaction (browser policy)
    const resume = () => {
      if (this.context.state === 'suspended') {
        this.context.resume();
      }
    };
    window.addEventListener('click', resume, { once: true });
    window.addEventListener('keydown', resume, { once: true });
  }

  /** Get the Three.js AudioListener (attach to camera). */
  getListener(): THREE.AudioListener {
    return this.listener;
  }

  /** Initialize ambient drones — call after game starts. */
  initAmbience(): void {
    if (this.initialized) return;
    this.initialized = true;

    // Deep space drone (very low frequency)
    this.createDrone('space_drone', 38, 'sine', 0.15);

    // Station hum (electrical 60Hz-ish)
    this.createDrone('station_hum', 55, 'sawtooth', 0.03);

    // High-frequency tension tone
    this.createDrone('tension', 2200, 'sine', 0.0);
  }

  /** Create a continuous oscillator drone. */
  createDrone(id: string, frequency: number, type: OscillatorType, volume: number): void {
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.value = volume;

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();

    this.drones.set(id, osc);
    this.droneGains.set(id, gain);
  }

  /** Smoothly adjust a drone's volume. */
  setDroneVolume(id: string, volume: number, fadeTime: number = 1): void {
    const gain = this.droneGains.get(id);
    if (gain) {
      gain.gain.linearRampToValueAtTime(volume, this.context.currentTime + fadeTime);
    }
  }

  /** Set drone frequency. */
  setDroneFrequency(id: string, freq: number, rampTime: number = 0.5): void {
    const osc = this.drones.get(id);
    if (osc) {
      osc.frequency.linearRampToValueAtTime(freq, this.context.currentTime + rampTime);
    }
  }

  /** Play a short procedural beep/click. */
  playTone(frequency: number, duration: number = 0.1, volume: number = 0.2, type: OscillatorType = 'sine'): void {
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();

    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.value = volume;
    gain.gain.exponentialRampToValueAtTime(0.001, this.context.currentTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    osc.stop(this.context.currentTime + duration + 0.05);
  }

  /** Play "signal received" sound effect — eerie ascending tones. */
  playSignalSound(): void {
    const now = this.context.currentTime;
    for (let i = 0; i < 5; i++) {
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      
      osc.type = 'sine';
      osc.frequency.value = 400 + i * 200;
      osc.frequency.linearRampToValueAtTime(800 + i * 300, now + 0.5 + i * 0.15);
      
      gain.gain.value = 0;
      gain.gain.linearRampToValueAtTime(0.08, now + i * 0.15);
      gain.gain.linearRampToValueAtTime(0, now + 0.8 + i * 0.15);
      
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + i * 0.15);
      osc.stop(now + 1.2 + i * 0.15);
    }
  }

  /** Play a "door opening" mechanical sound. */
  playDoorSound(): void {
    // Low rumble
    this.playTone(80, 0.8, 0.15, 'sawtooth');
    // Metallic click
    setTimeout(() => this.playTone(1200, 0.05, 0.1, 'square'), 100);
    setTimeout(() => this.playTone(800, 0.05, 0.08, 'square'), 200);
  }

  /** Play a terminal activation sound. */
  playTerminalSound(): void {
    this.playTone(800, 0.08, 0.12, 'sine');
    setTimeout(() => this.playTone(1200, 0.08, 0.1, 'sine'), 100);
    setTimeout(() => this.playTone(1600, 0.15, 0.08, 'sine'), 200);
  }

  /** Play a power-up sound. */
  playPowerUpSound(): void {
    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    
    osc.type = 'sawtooth';
    osc.frequency.value = 60;
    osc.frequency.exponentialRampToValueAtTime(200, now + 2);
    
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.15, now + 0.3);
    gain.gain.linearRampToValueAtTime(0.1, now + 1.5);
    gain.gain.linearRampToValueAtTime(0, now + 2.5);
    
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    osc.stop(now + 3);
  }

  /** Set master volume (0–1). */
  setMasterVolume(volume: number): void {
    this.masterGain.gain.value = volume;
  }

  /** Increase tension audio dynamically. */
  setTensionLevel(level: number): void {
    // 0 = calm, 1 = max tension
    this.setDroneVolume('tension', level * 0.06, 2);
    this.setDroneFrequency('tension', 2200 + level * 800, 2);
  }

  /** Cleanup all audio. */
  dispose(): void {
    this.drones.forEach(osc => {
      try { osc.stop(); } catch (e) { /* already stopped */ }
    });
    this.drones.clear();
    this.droneGains.clear();
    this.context.close();
  }
}
