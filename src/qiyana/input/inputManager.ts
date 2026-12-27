/**
 * Zero-latency browser input pipeline:
 * - Coalesced `pointermove` sampling (`getCoalescedEvents`) for 500–1000 Hz mouse trails.
 * - League-style `RMB` move, `A` quick attack-move, `S` stop, `Q/W/E/R`, `D`/`F`, `1`.
 * - Quick Cast (default, fires on keydown), Quick Cast with Indicator setting
 *   (preview on keydown, cast on keyup), and League-authentic Shift+Q/W/E/R
 *   Quick Cast with Indicator; cancelled by RMB/Esc without casting.
 * - League camera hotkeys: hold `Space` to center camera, `Y` toggles camera lock,
 *   and mouse-wheel zoom on the canvas.
 * - Minimap LMB pan / RMB move interception so minimap clicks never leak into
 *   arena clicks; pointer client coordinates are forwarded for edge-panning.
 * - Instant `Tab` retry, suppressed while typing or capturing a rebind.
 *
 * Commands are emitted using the exact `InputCommand` / `InputAction` contract
 * from `src/sim/types.ts`.
 */

import type { InputAction, InputCommand, Vec2 } from '../sim/types';
import type { KeybindConfig } from './keybinds';

/** Ability whose Shift-held indicator preview is currently active, if any. */
export type IndicatorAbility = 'Q' | 'W' | 'E' | 'R' | null;

export interface InputCallbacks {
  screenToWorld: (clientX: number, clientY: number) => Vec2;
  onCommand: (cmd: InputCommand) => void;
  onCursorMove: (worldPos: Vec2, timestampMs: number) => void;
  onRetry: () => void;
  onAimIndicatorChange: (
    indicator: { action: 'Q' | 'W' | 'E' | 'R'; cursorWorld: Vec2 } | null,
  ) => void;
  onSpaceCameraChange?: (held: boolean) => void;
  onToggleCameraLock?: () => void;
  onZoomWheel?: (deltaY: number) => void;
  onPointerClientMove?: (clientX: number, clientY: number) => void;
  minimapHitTest?: (clientX: number, clientY: number) => boolean;
  onMinimapPan?: (clientX: number, clientY: number) => void;
  onMinimapMoveCommand?: (clientX: number, clientY: number) => void;
  onIndicatorChange?: (ability: IndicatorAbility) => void;
}

type AimAction = 'Q' | 'W' | 'E' | 'R';
type BoundAction = AimAction | 'D' | 'F' | 'HYDRA' | 'ATTACK_MOVE' | 'STOP';

const ACTION_FOR_BOUND: Record<BoundAction, InputAction> = {
  Q: 'q',
  W: 'w',
  E: 'e',
  R: 'r',
  D: 'ignite',
  F: 'flash',
  HYDRA: 'hydra',
  ATTACK_MOVE: 'attackMove',
  STOP: 'stop',
};

const REBIND_CAPTURE_SELECTOR =
  '[data-rebind-capture], [data-keybind-capture], [data-input-capture]';

/** Minimum interval between continuous RMB-drag move waypoint updates. */
const HELD_MOVE_INTERVAL_MS = 33;
/** Minimum cursor travel before sending another continuous move waypoint. */
const HELD_MOVE_MIN_DIST_U = 4;

interface PointerSample {
  clientX: number;
  clientY: number;
  timeStamp: number;
}

function cloneVec(v: Vec2): Vec2 {
  return { x: v.x, y: v.y };
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/** High-resolution event timestamp normalized to `performance.now()` timebase. */
function eventTimestampMs(ev: { timeStamp: number }): number {
  const ts = ev.timeStamp;
  if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
    // Some engines report Unix epoch milliseconds; normalize to monotonic now.
    if (ts > 1e11) return nowMs();
    return ts;
  }
  return nowMs();
}

function isEditableElement(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined') return false;
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  const role = target.getAttribute('role');
  if (role === 'textbox' || role === 'combobox') return true;
  return false;
}

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: InputCallbacks;
  private readonly keyTarget: Window | null;

  private keybinds: KeybindConfig;
  private enabled = true;
  private destroyed = false;

  private lastCursorWorld: Vec2 = { x: 0, y: 0 };
  private activeAim: { action: AimAction; code: string } | null = null;
  private activeIndicator: IndicatorAbility = null;
  private activeIndicatorCode: string | null = null;
  private minimapDragging = false;
  private spaceCameraHeld = false;

  private rmbDown = false;
  private activePointerId: number | null = null;
  private lastHeldMoveAtMs = 0;
  private lastHeldMoveWorld: Vec2 = { x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement, keybinds: KeybindConfig, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.keybinds = { ...keybinds };
    this.keyTarget = typeof window !== 'undefined' ? window : null;

    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('lostpointercapture', this.onLostPointerCapture);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('mousedown', this.onMouseDown);
    canvas.addEventListener('mousemove', this.onMouseMove);

    if (this.keyTarget) {
      this.keyTarget.addEventListener('keydown', this.onKeyDown);
      this.keyTarget.addEventListener('keyup', this.onKeyUp);
      this.keyTarget.addEventListener('blur', this.onWindowBlur);
      this.keyTarget.addEventListener('mousemove', this.onMouseMove);
      this.keyTarget.addEventListener('mouseup', this.onMouseUp);
    }
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  public setKeybinds(keybinds: KeybindConfig): void {
    this.keybinds = { ...keybinds };
    const aim = this.activeAim;
    if (aim) {
      const stillAiming =
        this.keybinds.quickCastWithIndicator && this.keybinds[aim.action] === aim.code;
      if (!stillAiming) {
        this.cancelAim();
      }
    }
    const indicator = this.activeIndicator;
    if (indicator && this.keybinds[indicator] !== this.activeIndicatorCode) {
      this.setIndicator(null, null);
    }
  }

  public setEnabled(enabled: boolean): void {
    const next = !!enabled;
    if (next === this.enabled) return;
    this.enabled = next;
    if (!next) {
      this.rmbDown = false;
      this.activePointerId = null;
      this.minimapDragging = false;
      this.cancelAim();
      if (this.activeIndicator !== null) {
        this.setIndicator(null, null);
      }
      if (this.spaceCameraHeld) {
        this.spaceCameraHeld = false;
        this.callbacks.onSpaceCameraChange?.(false);
      }
    }
  }

  public getLastCursorWorld(): Vec2 {
    return cloneVec(this.lastCursorWorld);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.enabled = false;
    this.rmbDown = false;
    this.activePointerId = null;
    this.minimapDragging = false;
    this.cancelAim();
    if (this.activeIndicator !== null) {
      this.setIndicator(null, null);
    }
    if (this.spaceCameraHeld) {
      this.spaceCameraHeld = false;
      this.callbacks.onSpaceCameraChange?.(false);
    }

    const canvas = this.canvas;
    canvas.removeEventListener('contextmenu', this.onContextMenu);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerUp);
    canvas.removeEventListener('lostpointercapture', this.onLostPointerCapture);
    canvas.removeEventListener('wheel', this.onWheel);
    canvas.removeEventListener('mousedown', this.onMouseDown);
    canvas.removeEventListener('mousemove', this.onMouseMove);

    if (this.keyTarget) {
      this.keyTarget.removeEventListener('keydown', this.onKeyDown);
      this.keyTarget.removeEventListener('keyup', this.onKeyUp);
      this.keyTarget.removeEventListener('blur', this.onWindowBlur);
      this.keyTarget.removeEventListener('mousemove', this.onMouseMove);
      this.keyTarget.removeEventListener('mouseup', this.onMouseUp);
    }
  }

  // -------------------------------------------------------------------------
  // Pointer handling
  // -------------------------------------------------------------------------

  private readonly onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private readonly onWheel = (e: WheelEvent): void => {
    if (!this.enabled || this.destroyed) return;
    e.preventDefault();
    this.callbacks.onZoomWheel?.(e.deltaY);
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    if (!this.enabled || this.destroyed) return;
    this.callbacks.onPointerClientMove?.(e.clientX, e.clientY);
    if (this.minimapDragging) {
      this.callbacks.onMinimapPan?.(e.clientX, e.clientY);
    }
  };

  private readonly onMouseDown = (e: MouseEvent): void => {
    if (!this.enabled || this.destroyed) return;
    if (this.isMinimapHit(e.clientX, e.clientY)) {
      if (e.button === 0) {
        e.preventDefault();
        this.minimapDragging = true;
        this.callbacks.onMinimapPan?.(e.clientX, e.clientY);
        return;
      }
      if (e.button === 2) {
        e.preventDefault();
        this.callbacks.onMinimapMoveCommand?.(e.clientX, e.clientY);
        return;
      }
      return;
    }
    // Right-click on the arena cancels a Shift-held indicator preview while
    // still letting the arena pointer pipeline issue the move order.
    if (e.button === 2 && this.activeIndicator !== null) {
      this.setIndicator(null, null);
    }
  };

  private readonly onMouseUp = (): void => {
    this.minimapDragging = false;
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (!this.enabled || this.destroyed) return;
    // Minimap clicks are owned by the minimap mousedown handler; never leak to arena.
    if (this.isMinimapHit(e.clientX, e.clientY)) return;
    const ts = eventTimestampMs(e);

    if (e.button === 2) {
      e.preventDefault();
      // RMB cancels an in-progress Quick Cast with Indicator preview without casting.
      this.cancelAim();
      if (this.activeIndicator !== null) {
        this.setIndicator(null, null);
      }
    }

    const world = this.updateCursorFromClient(e.clientX, e.clientY, ts);

    if (e.button === 2) {
      this.rmbDown = true;
      this.activePointerId = e.pointerId;
      if (typeof this.canvas.setPointerCapture === 'function') {
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // Pointer capture is best-effort (synthetic events may not be capturable).
        }
      }
      this.emitCommand('move', world, ts);
      this.lastHeldMoveAtMs = nowMs();
      this.lastHeldMoveWorld = cloneVec(world);
    }
    // LMB alone has no LoL default command; A quick attack-move fires on A keydown.
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.enabled || this.destroyed) return;
    // While dragging on the minimap, arena cursor/move handling is suspended.
    if (this.minimapDragging) return;

    const coalesced =
      typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : undefined;
    const samples: ReadonlyArray<PointerSample> =
      coalesced && coalesced.length > 0 ? coalesced : [e];

    let latest: Vec2 | null = null;
    let latestTs = eventTimestampMs(e);

    for (const sample of samples) {
      const ts = eventTimestampMs(sample);
      const world = this.callbacks.screenToWorld(sample.clientX, sample.clientY);
      this.lastCursorWorld = cloneVec(world);
      this.callbacks.onCursorMove(cloneVec(world), ts);
      latest = world;
      latestTs = ts;
    }

    if (!latest) return;

    if (this.activeAim) {
      this.callbacks.onAimIndicatorChange({
        action: this.activeAim.action,
        cursorWorld: cloneVec(latest),
      });
    }

    // Holding RMB continuously updates the move waypoint (throttled to stay clean).
    if (this.rmbDown) {
      const wallNow = nowMs();
      const dx = latest.x - this.lastHeldMoveWorld.x;
      const dy = latest.y - this.lastHeldMoveWorld.y;
      const moved = Math.hypot(dx, dy);
      if (wallNow - this.lastHeldMoveAtMs >= HELD_MOVE_INTERVAL_MS && moved >= HELD_MOVE_MIN_DIST_U) {
        this.lastHeldMoveAtMs = wallNow;
        this.lastHeldMoveWorld = cloneVec(latest);
        this.emitCommand('move', latest, latestTs);
      }
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    const matchesHeld = e.button === 2 || (this.activePointerId !== null && e.pointerId === this.activePointerId);
    if (matchesHeld) {
      this.rmbDown = false;
      this.activePointerId = null;
    }
    if (typeof this.canvas.releasePointerCapture === 'function') {
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Not captured — ignore.
      }
    }
  };

  private readonly onLostPointerCapture = (e: PointerEvent): void => {
    if (this.activePointerId !== null && e.pointerId === this.activePointerId) {
      this.rmbDown = false;
      this.activePointerId = null;
    }
  };

  // -------------------------------------------------------------------------
  // Keyboard handling
  // -------------------------------------------------------------------------

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled || this.destroyed) return;
    if (this.isTypingOrRebindContext(e)) return;

    const code = e.code || e.key;
    if (!code) return;

    // Never hijack browser/OS modifier shortcuts (e.g. Ctrl+Tab).
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    // Esc cancels an active indicator preview without casting or toggling pause.
    if (code === 'Escape') {
      if (this.activeIndicator !== null) {
        e.preventDefault();
        this.setIndicator(null, null);
        return;
      }
      if (this.activeAim) {
        e.preventDefault();
        this.cancelAim();
        return;
      }
    }

    // League hold-to-center camera (Space by default).
    if (this.keybinds.CENTER_CAMERA.length > 0 && code === this.keybinds.CENTER_CAMERA) {
      e.preventDefault();
      if (!e.repeat) {
        this.spaceCameraHeld = true;
        this.callbacks.onSpaceCameraChange?.(true);
      }
      return;
    }

    // League camera lock toggle (Y by default).
    if (this.keybinds.TOGGLE_CAM_LOCK.length > 0 && code === this.keybinds.TOGGLE_CAM_LOCK) {
      e.preventDefault();
      if (!e.repeat) {
        this.callbacks.onToggleCameraLock?.();
      }
      return;
    }

    // Instant retry stays on Tab (or the configured RETRY key). Space is no
    // longer a retry fallback — it is reserved for CENTER_CAMERA above.
    const retryMatches =
      !e.shiftKey &&
      (code === 'Tab' ||
        (this.keybinds.RETRY.length > 0 && code === this.keybinds.RETRY));
    if (retryMatches) {
      e.preventDefault();
      if (!e.repeat) {
        this.cancelAim();
        if (this.activeIndicator !== null) {
          this.setIndicator(null, null);
        }
        this.callbacks.onRetry();
      }
      return;
    }

    if (e.repeat) return;

    const bound = this.resolveKeyAction(code);
    if (!bound) return;

    e.preventDefault();
    const ts = eventTimestampMs(e);

    if (this.isAimAction(bound)) {
      // Shift + Q/W/E/R = Quick Cast with Indicator (hold to preview, release to cast).
      if (e.shiftKey) {
        this.cancelAim();
        this.setIndicator(bound, code);
        return;
      }

      // Plain Q/W/E/R cancels any lingering indicator and uses instant Quick Cast
      // (or the optional press-preview setting when enabled).
      if (this.activeIndicator !== null) {
        this.setIndicator(null, null);
      }
      if (this.keybinds.quickCastWithIndicator) {
        this.cancelAim();
        this.activeAim = { action: bound, code };
        this.callbacks.onAimIndicatorChange({
          action: bound,
          cursorWorld: cloneVec(this.lastCursorWorld),
        });
        return;
      }
      this.emitCommand(ACTION_FOR_BOUND[bound], this.lastCursorWorld, ts);
      return;
    }

    // Quick Cast: fire immediately on keydown using the latest cursor world pos.
    this.emitCommand(ACTION_FOR_BOUND[bound], this.lastCursorWorld, ts);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    if (this.destroyed) return;
    const code = e.code || e.key;
    if (!code) return;

    // Always release hold-to-center camera, even if input became disabled.
    if (this.keybinds.CENTER_CAMERA.length > 0 && code === this.keybinds.CENTER_CAMERA) {
      this.spaceCameraHeld = false;
      this.callbacks.onSpaceCameraChange?.(false);
      return;
    }

    if (!this.enabled) return;

    // Shift + Q/W/E/R release: cast the previewed ability toward latest cursor.
    const indicatorAbility = this.activeIndicator;
    if (indicatorAbility !== null && code === this.activeIndicatorCode) {
      const ts = eventTimestampMs(e);
      this.setIndicator(null, null);
      this.emitCommand(ACTION_FOR_BOUND[indicatorAbility], this.lastCursorWorld, ts);
      return;
    }

    const aim = this.activeAim;
    if (!aim || aim.code !== code) return;

    const ts = eventTimestampMs(e);
    this.activeAim = null;
    this.callbacks.onAimIndicatorChange(null);
    // Cast at the latest cursor world position (updated by coalesced pointermove).
    this.emitCommand(ACTION_FOR_BOUND[aim.action], this.lastCursorWorld, ts);
  };

  private readonly onWindowBlur = (): void => {
    this.rmbDown = false;
    this.activePointerId = null;
    this.minimapDragging = false;
    this.cancelAim();
    if (this.activeIndicator !== null) {
      this.setIndicator(null, null);
    }
    this.spaceCameraHeld = false;
    this.callbacks.onSpaceCameraChange?.(false);
  };

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private resolveKeyAction(code: string): BoundAction | null {
    const kb = this.keybinds;
    if (code === kb.Q) return 'Q';
    if (code === kb.W) return 'W';
    if (code === kb.E) return 'E';
    if (code === kb.R) return 'R';
    if (code === kb.F) return 'F';
    if (code === kb.D) return 'D';
    if (code === kb.HYDRA) return 'HYDRA';
    if (code === kb.ATTACK_MOVE) return 'ATTACK_MOVE';
    if (code === kb.STOP) return 'STOP';
    return null;
  }

  private isAimAction(action: BoundAction): action is AimAction {
    return action === 'Q' || action === 'W' || action === 'E' || action === 'R';
  }

  private isTypingOrRebindContext(e: KeyboardEvent): boolean {
    if (isEditableElement(e.target)) return true;
    if (typeof document === 'undefined') return false;
    const active = document.activeElement;
    if (isEditableElement(active)) return true;
    try {
      if (document.querySelector(REBIND_CAPTURE_SELECTOR)) return true;
      if (active && typeof (active as Element).closest === 'function') {
        if ((active as Element).closest(REBIND_CAPTURE_SELECTOR)) return true;
      }
      if (e.target instanceof Element && e.target.closest(REBIND_CAPTURE_SELECTOR)) return true;
    } catch {
      // Selector unsupported in exotic DOM mocks — ignore.
    }
    return false;
  }

  private updateCursorFromClient(clientX: number, clientY: number, ts: number): Vec2 {
    const world = this.callbacks.screenToWorld(clientX, clientY);
    this.lastCursorWorld = cloneVec(world);
    this.callbacks.onCursorMove(cloneVec(world), ts);
    if (this.activeAim) {
      this.callbacks.onAimIndicatorChange({
        action: this.activeAim.action,
        cursorWorld: cloneVec(world),
      });
    }
    return world;
  }

  private isMinimapHit(clientX: number, clientY: number): boolean {
    const hitTest = this.callbacks.minimapHitTest;
    if (!hitTest) return false;
    try {
      return !!hitTest(clientX, clientY);
    } catch {
      return false;
    }
  }

  private setIndicator(next: IndicatorAbility, code: string | null): void {
    const changed = this.activeIndicator !== next;
    this.activeIndicator = next;
    this.activeIndicatorCode = next === null ? null : code;
    if (changed) {
      this.callbacks.onIndicatorChange?.(next);
    }
  }

  private cancelAim(): void {
    if (!this.activeAim) return;
    this.activeAim = null;
    this.callbacks.onAimIndicatorChange(null);
  }

  private emitCommand(action: InputAction, cursor: Vec2, timeMs: number): void {
    const cmd: InputCommand = {
      action,
      cursor: cloneVec(cursor),
      timeMs,
    };
    this.callbacks.onCommand(cmd);
  }
}
