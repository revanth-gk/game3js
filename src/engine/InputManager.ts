/**
 * InputManager — Unified input abstraction layer.
 * 
 * WHY: Raw keyboard/mouse events are scattered and unreliable for game input.
 * The InputManager provides a clean API: isKeyDown('KeyW'), isActionPressed('interact').
 * It also handles pointer lock, mouse delta, and action binding remapping.
 * 
 * HOW: Captures all keyboard/mouse events, stores state in maps.
 * Systems query input state each frame rather than listening to raw events.
 */

export interface InputAction {
  keys: string[];          // KeyboardEvent.code values
  mouseButton?: number;    // 0=left, 1=middle, 2=right
}

const DEFAULT_BINDINGS: Record<string, InputAction> = {
  forward:    { keys: ['KeyW', 'ArrowUp'] },
  backward:   { keys: ['KeyS', 'ArrowDown'] },
  left:       { keys: ['KeyA', 'ArrowLeft'] },
  right:      { keys: ['KeyD', 'ArrowRight'] },
  jump:       { keys: ['Space'] },
  sprint:     { keys: ['ShiftLeft', 'ShiftRight'] },
  crouch:     { keys: ['KeyC', 'ControlLeft'] },
  interact:   { keys: ['KeyE'] },
  flashlight: { keys: ['KeyF'] },
  pause:      { keys: ['Escape'] },
  advance:    { keys: ['Space', 'Enter'] },
};

class InputManagerImpl {
  private keysDown: Set<string> = new Set();
  private keysJustPressed: Set<string> = new Set();
  private keysJustReleased: Set<string> = new Set();
  
  private mouseButtons: Set<number> = new Set();
  private mouseDelta = { x: 0, y: 0 };
  private mousePosition = { x: 0, y: 0 };
  
  private bindings: Record<string, InputAction>;
  private isPointerLocked = false;
  private enabled = true;

  constructor() {
    this.bindings = { ...DEFAULT_BINDINGS };
  }

  /** Initialize listeners. Call once at startup. */
  init(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  /** Call at end of each frame to clear per-frame state. */
  endFrame(): void {
    this.keysJustPressed.clear();
    this.keysJustReleased.clear();
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;
  }

  /** Enable/disable input processing. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /** Is a raw key currently held? */
  isKeyDown(code: string): boolean {
    return this.enabled && this.keysDown.has(code);
  }

  /** Was a raw key just pressed this frame? */
  isKeyJustPressed(code: string): boolean {
    return this.enabled && this.keysJustPressed.has(code);
  }

  /** Is a named action currently held? */
  isActionDown(action: string): boolean {
    if (!this.enabled) return false;
    const binding = this.bindings[action];
    if (!binding) return false;
    return binding.keys.some(k => this.keysDown.has(k)) ||
           (binding.mouseButton !== undefined && this.mouseButtons.has(binding.mouseButton));
  }

  /** Was a named action just pressed this frame? */
  isActionJustPressed(action: string): boolean {
    if (!this.enabled) return false;
    const binding = this.bindings[action];
    if (!binding) return false;
    return binding.keys.some(k => this.keysJustPressed.has(k));
  }

  /** Get mouse delta (only meaningful when pointer is locked). */
  getMouseDelta(): { x: number; y: number } {
    return this.enabled ? { ...this.mouseDelta } : { x: 0, y: 0 };
  }

  /** Is pointer lock active? */
  getPointerLocked(): boolean {
    return this.isPointerLocked;
  }

  /** Request pointer lock on the canvas. */
  requestPointerLock(element: HTMLElement): void {
    element.requestPointerLock();
  }

  /** Exit pointer lock. */
  exitPointerLock(): void {
    document.exitPointerLock();
  }

  /** Rebind an action. */
  rebind(action: string, binding: InputAction): void {
    this.bindings[action] = binding;
  }

  /** Cleanup. */
  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }

  // ─── Private Event Handlers ───

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.keysDown.has(e.code)) {
      this.keysJustPressed.add(e.code);
    }
    this.keysDown.add(e.code);
    e.preventDefault();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
    this.keysJustReleased.add(e.code);
  };

  private onMouseDown = (e: MouseEvent): void => {
    this.mouseButtons.add(e.button);
  };

  private onMouseUp = (e: MouseEvent): void => {
    this.mouseButtons.delete(e.button);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.isPointerLocked) {
      this.mouseDelta.x += e.movementX;
      this.mouseDelta.y += e.movementY;
    }
    this.mousePosition.x = e.clientX;
    this.mousePosition.y = e.clientY;
  };

  private onPointerLockChange = (): void => {
    this.isPointerLocked = document.pointerLockElement !== null;
  };
}

export const InputManager = new InputManagerImpl();
