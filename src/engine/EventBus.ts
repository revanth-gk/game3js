/**
 * EventBus — Central pub/sub message system for decoupled communication.
 * 
 * WHY: Every game system needs to talk to others without direct coupling.
 * A door opening triggers sounds, lights, objectives, dialogue — all without
 * the door knowing about any of those systems. The EventBus is the nervous
 * system of the entire game.
 * 
 * HOW: Systems subscribe to event types. When any system emits an event,
 * all subscribers receive it. This allows adding new systems without
 * modifying existing ones.
 */

export type GameEventType =
  | 'game:start' | 'game:pause' | 'game:resume'
  | 'level:load' | 'level:ready' | 'level:complete'
  | 'player:move' | 'player:interact' | 'player:look'
  | 'interact:hover' | 'interact:leave' | 'interact:execute'
  | 'door:open' | 'door:close'
  | 'power:restored' | 'power:lost'
  | 'terminal:activate' | 'terminal:deactivate'
  | 'objective:set' | 'objective:complete' | 'objective:update'
  | 'dialogue:start' | 'dialogue:end' | 'dialogue:advance'
  | 'signal:received' | 'signal:distortion'
  | 'audio:play' | 'audio:stop'
  | 'camera:shake' | 'camera:lock' | 'camera:unlock'
  | 'effect:glitch' | 'effect:flash' | 'effect:scanline'
  | 'cutscene:start' | 'cutscene:end'
  | 'save:request' | 'save:complete' | 'load:request'
  | string;  // Allow custom events for extensibility

export interface GameEvent {
  type: GameEventType;
  data?: any;
  timestamp: number;
}

type EventCallback = (event: GameEvent) => void;

class EventBusImpl {
  private listeners: Map<string, Set<EventCallback>> = new Map();
  private eventLog: GameEvent[] = [];
  private maxLogSize = 200;

  /**
   * Subscribe to an event type. Returns unsubscribe function.
   */
  on(type: GameEventType, callback: EventCallback): () => void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(callback);

    // Return unsubscribe function for cleanup
    return () => this.off(type, callback);
  }

  /**
   * Subscribe to an event type, auto-unsubscribe after first fire.
   */
  once(type: GameEventType, callback: EventCallback): () => void {
    const wrapper: EventCallback = (event) => {
      this.off(type, wrapper);
      callback(event);
    };
    return this.on(type, wrapper);
  }

  /**
   * Unsubscribe from an event type.
   */
  off(type: GameEventType, callback: EventCallback): void {
    this.listeners.get(type)?.delete(callback);
  }

  /**
   * Emit an event to all subscribers.
   */
  emit(type: GameEventType, data?: any): void {
    const event: GameEvent = {
      type,
      data,
      timestamp: performance.now(),
    };

    // Log for debugging and replay
    this.eventLog.push(event);
    if (this.eventLog.length > this.maxLogSize) {
      this.eventLog.shift();
    }

    const callbacks = this.listeners.get(type);
    if (callbacks) {
      callbacks.forEach(cb => {
        try {
          cb(event);
        } catch (err) {
          console.error(`[EventBus] Error in handler for "${type}":`, err);
        }
      });
    }
  }

  /**
   * Get recent event log (useful for debugging / save system).
   */
  getLog(): ReadonlyArray<GameEvent> {
    return this.eventLog;
  }

  /**
   * Remove all listeners. Call during cleanup.
   */
  clear(): void {
    this.listeners.clear();
    this.eventLog = [];
  }
}

// Singleton instance — the entire game shares one event bus
export const EventBus = new EventBusImpl();
