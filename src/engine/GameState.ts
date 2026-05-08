/**
 * GameState — Centralized reactive state management (Zustand-like).
 * 
 * WHY: Every system needs to read/write game state — current level,
 * player inventory, objectives, flags. A centralized store prevents
 * spaghetti state and enables save/load by serializing one object.
 * 
 * HOW: Simple observable state with getters/setters and change
 * notifications via the EventBus. State is a plain object that
 * can be serialized to JSON for saves.
 */

import { EventBus } from './EventBus';

export interface ObjectiveData {
  id: string;
  text: string;
  completed: boolean;
}

export interface GameStateData {
  // Core game state
  currentLevel: string;
  isPlaying: boolean;
  isPaused: boolean;
  isInCutscene: boolean;
  isInDialogue: boolean;
  
  // Player state
  playerPosition: { x: number; y: number; z: number };
  playerRotation: { x: number; y: number };
  
  // Inventory / flags
  inventory: string[];
  gameFlags: Record<string, boolean>;
  
  // Objectives
  objectives: ObjectiveData[];
  currentObjective: string | null;
  
  // Session
  playTime: number;
  saveTimestamp: number;
}

function createDefaultState(): GameStateData {
  return {
    currentLevel: 'level1',
    isPlaying: false,
    isPaused: false,
    isInCutscene: false,
    isInDialogue: false,
    playerPosition: { x: 0, y: 1.7, z: 0 },
    playerRotation: { x: 0, y: 0 },
    inventory: [],
    gameFlags: {},
    objectives: [],
    currentObjective: null,
    playTime: 0,
    saveTimestamp: 0,
  };
}

class GameStateManager {
  private state: GameStateData;
  private listeners: Set<(state: GameStateData) => void> = new Set();

  constructor() {
    this.state = createDefaultState();
  }

  /** Get current state (read-only snapshot). */
  get(): Readonly<GameStateData> {
    return this.state;
  }

  /** Update partial state and notify listeners. */
  set(partial: Partial<GameStateData>): void {
    Object.assign(this.state, partial);
    this.notify();
  }

  /** Set a game flag (e.g., 'reactorRestored', 'door_A3_opened'). */
  setFlag(key: string, value: boolean = true): void {
    this.state.gameFlags[key] = value;
    this.notify();
  }

  /** Check if a game flag is set. */
  hasFlag(key: string): boolean {
    return this.state.gameFlags[key] === true;
  }

  /** Add item to inventory. */
  addItem(itemId: string): void {
    if (!this.state.inventory.includes(itemId)) {
      this.state.inventory.push(itemId);
      this.notify();
    }
  }

  /** Check if player has item. */
  hasItem(itemId: string): boolean {
    return this.state.inventory.includes(itemId);
  }

  /** Remove item from inventory. */
  removeItem(itemId: string): void {
    this.state.inventory = this.state.inventory.filter(i => i !== itemId);
    this.notify();
  }

  /** Add/update an objective. */
  setObjective(id: string, text: string): void {
    const existing = this.state.objectives.find(o => o.id === id);
    if (existing) {
      existing.text = text;
      existing.completed = false;
    } else {
      this.state.objectives.push({ id, text, completed: false });
    }
    this.state.currentObjective = id;
    EventBus.emit('objective:set', { id, text });
    this.notify();
  }

  /** Complete an objective. */
  completeObjective(id: string): void {
    const obj = this.state.objectives.find(o => o.id === id);
    if (obj) {
      obj.completed = true;
      EventBus.emit('objective:complete', { id });
      this.notify();
    }
  }

  /** Subscribe to state changes. Returns unsubscribe function. */
  subscribe(listener: (state: GameStateData) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Serialize state to JSON for saving. */
  serialize(): string {
    return JSON.stringify({
      ...this.state,
      saveTimestamp: Date.now(),
    });
  }

  /** Restore state from JSON. */
  deserialize(json: string): void {
    try {
      const data = JSON.parse(json);
      this.state = { ...createDefaultState(), ...data };
      this.notify();
    } catch (e) {
      console.error('[GameState] Failed to deserialize:', e);
    }
  }

  /** Reset to defaults. */
  reset(): void {
    this.state = createDefaultState();
    this.notify();
  }

  private notify(): void {
    this.listeners.forEach(fn => fn(this.state));
  }
}

export const GameState = new GameStateManager();
