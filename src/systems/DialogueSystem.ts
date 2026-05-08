/**
 * DialogueSystem — Typewriter-style dialogue and narration display.
 *
 * WHY: Story delivery requires showing text to the player — AI voice lines,
 * environmental logs, transmission messages. The dialogue system handles
 * the visual presentation, timing, and sequencing of these messages.
 *
 * HOW: Queue dialogue entries. Each entry types out character by character
 * with a configurable speed. Player can advance or skip. The system
 * integrates with the EventBus so other systems can trigger dialogue.
 */

import { EventBus } from '../engine/EventBus';
import { GameState } from '../engine/GameState';
import { InputManager } from '../engine/InputManager';

export interface DialogueEntry {
  speaker: string;       // e.g., "EREBUS-AI", "UNKNOWN SIGNAL", "SYSTEM"
  text: string;
  duration?: number;     // Auto-dismiss after N seconds (0 = wait for input)
  typeSpeed?: number;    // Characters per second (default: 40)
  onComplete?: () => void;
}

export class DialogueSystem {
  private queue: DialogueEntry[] = [];
  private currentEntry: DialogueEntry | null = null;
  private displayedText = '';
  private charIndex = 0;
  private charTimer = 0;
  private autoTimer = 0;
  private isTyping = false;
  private isVisible = false;

  // DOM refs
  private boxEl: HTMLElement | null;
  private speakerEl: HTMLElement | null;
  private contentEl: HTMLElement | null;

  constructor() {
    this.boxEl = document.getElementById('dialogue-box');
    this.speakerEl = document.getElementById('dialogue-speaker');
    this.contentEl = document.getElementById('dialogue-content');

    // External triggers
    EventBus.on('dialogue:start', (e) => {
      if (Array.isArray(e.data)) {
        this.queueMultiple(e.data);
      } else {
        this.show(e.data);
      }
    });
  }

  /** Show a single dialogue entry. */
  show(entry: DialogueEntry): void {
    this.queue.push(entry);
    if (!this.currentEntry) {
      this.advanceQueue();
    }
  }

  /** Queue multiple entries. */
  queueMultiple(entries: DialogueEntry[]): void {
    this.queue.push(...entries);
    if (!this.currentEntry) {
      this.advanceQueue();
    }
  }

  /** Update — call every frame. */
  update(delta: number): void {
    if (!this.currentEntry) return;

    const speed = this.currentEntry.typeSpeed ?? 40;

    // Typewriter effect
    if (this.isTyping) {
      this.charTimer += delta * speed;
      while (this.charTimer >= 1 && this.charIndex < this.currentEntry.text.length) {
        this.charIndex++;
        this.charTimer -= 1;
        this.displayedText = this.currentEntry.text.slice(0, this.charIndex);
        if (this.contentEl) this.contentEl.textContent = this.displayedText;
      }
      if (this.charIndex >= this.currentEntry.text.length) {
        this.isTyping = false;
      }
    }

    // Skip typing on interact
    if (InputManager.isActionJustPressed('advance') || InputManager.isActionJustPressed('interact')) {
      if (this.isTyping) {
        // Finish typing immediately
        this.charIndex = this.currentEntry.text.length;
        this.displayedText = this.currentEntry.text;
        if (this.contentEl) this.contentEl.textContent = this.displayedText;
        this.isTyping = false;
      } else {
        // Advance to next entry
        this.currentEntry.onComplete?.();
        this.advanceQueue();
      }
    }

    // Auto-dismiss
    if (this.currentEntry && !this.isTyping && this.currentEntry.duration && this.currentEntry.duration > 0) {
      this.autoTimer += delta;
      if (this.autoTimer >= this.currentEntry.duration) {
        this.currentEntry.onComplete?.();
        this.advanceQueue();
      }
    }
  }

  /** Is dialogue currently showing? */
  isActive(): boolean {
    return this.currentEntry !== null;
  }

  /** Clear all queued dialogue. */
  clear(): void {
    this.queue = [];
    this.currentEntry = null;
    this.hide();
  }

  private advanceQueue(): void {
    if (this.queue.length === 0) {
      this.currentEntry = null;
      this.hide();
      GameState.set({ isInDialogue: false });
      EventBus.emit('dialogue:end');
      return;
    }

    this.currentEntry = this.queue.shift()!;
    this.charIndex = 0;
    this.charTimer = 0;
    this.autoTimer = 0;
    this.displayedText = '';
    this.isTyping = true;

    if (this.speakerEl) this.speakerEl.textContent = this.currentEntry.speaker;
    if (this.contentEl) this.contentEl.textContent = '';

    this.showBox();
    GameState.set({ isInDialogue: true });
  }

  private showBox(): void {
    if (this.boxEl) this.boxEl.classList.add('visible');
    this.isVisible = true;
  }

  private hide(): void {
    if (this.boxEl) this.boxEl.classList.remove('visible');
    this.isVisible = false;
  }
}
