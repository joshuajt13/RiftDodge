/**
 * RiftDodge — Input & Camera Controller
 * -----------------------------------------------------------------------------
 * Pure helpers for keybind labels, screen→world projection, and camera motion,
 * plus a DOM `InputController` that translates pointer/keyboard events into
 * engine `InputCommand`s with League-style right-click movement, hold-to-drag
 * pathing, optional Pointer Lock virtual cursor, S-key Stop, and Vaelor's
 * Q hold-to-charge & release harpoon controls.
 */

import {
  DEFAULT_KEYBINDS,
  DEFAULT_MOUSE_SETTINGS,
  type CameraState,
  type InputCommand,
  type MouseSettings,
  type Vec2,
} from '../types/game';

/* ========================================================================== *
 * Tuning constants
 * ========================================================================== */

const EDGE_MARGIN = 36;
const CAMERA_PAN_SPEED = 820;
const CAMERA_BOUND_PADDING = 100;
const CAMERA_LOCK_SMOOTHING = 14;
const SHAKE_DECAY_PER_SECOND = 38;
const DRAG_THROTTLE_MS = 45;
const POINTER_LOCK_ESCAPE_GRACE_MS = 200;

/* ========================================================================== *
 * Small helpers
 * ========================================================================== */

function clamp(value: number, min: number, max: number): number {
  if (min > max) return (min + max) / 2;
  return Math.min(max, Math.max(min, value));
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function isMouseSettingsLike(value: unknown): value is MouseSettings {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    'keybinds' in record ||
    'cursorScale' in record ||
    'mouseSpeed' in record ||
    'usePointerLock' in record ||
    'cameraLocked' in record ||
    'sfxVolume' in record
  );
}

/* ========================================================================== *
 * Keybind formatting
 * ========================================================================== */

const KEY_LABELS: Record<string, string> = {
  Space: 'SPACE',
  Enter: 'ENTER',
  NumpadEnter: 'NUM ENTER',
  Escape: 'ESC',
  Tab: 'TAB',
  Backspace: 'BACKSPACE',
  Delete: 'DELETE',
  Insert: 'INSERT',
  Home: 'HOME',
  End: 'END',
  PageUp: 'PG UP',
  PageDown: 'PG DN',
  CapsLock: 'CAPS',
  NumLock: 'NUM LOCK',
  ScrollLock: 'SCROLL LOCK',
  PrintScreen: 'PRT SCR',
  Pause: 'PAUSE',
  ContextMenu: 'MENU',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ShiftLeft: 'L-SHIFT',
  ShiftRight: 'R-SHIFT',
  ControlLeft: 'L-CTRL',
  ControlRight: 'R-CTRL',
  AltLeft: 'L-ALT',
  AltRight: 'R-ALT',
  MetaLeft: 'L-META',
  MetaRight: 'R-META',
  OsLeft: 'L-META',
  OsRight: 'R-META',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  IntlBackslash: '\\',
};

/** Turn a DOM `KeyboardEvent.code` into a compact human-readable label. */
export function formatKeybind(code: string): string {
  if (typeof code !== 'string' || code.length === 0) return '—';

  if (KEY_LABELS[code]) return KEY_LABELS[code];

  if (code.startsWith('Key') && code.length > 3) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit') && code.length > 5) return code.slice(5);
  if (code.startsWith('Numpad') && code.length > 6) return `NUM ${code.slice(6).toUpperCase()}`;
  if (/^F\d{1,2}$/.test(code)) return code.toUpperCase();

  // Split camelCase fallbacks (e.g. 'Mouse0' → 'MOUSE 0') for unknown codes.
  return code
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .toUpperCase();
}

/* ========================================================================== *
 * Projection & camera
 * ========================================================================== */

/**
 * Convert canvas-local CSS pixel coordinates into arena world coordinates.
 * The camera position is the center of the viewport.
 */
export function screenToWorld(
  screenPos: Vec2,
  camera: CameraState,
  viewportW: number,
  viewportH: number,
): Vec2 {
  return {
    x: camera.x + (screenPos.x - viewportW / 2),
    y: camera.y + (screenPos.y - viewportH / 2),
  };
}

/**
 * Advance the camera for one frame.
 *
 * - Locked or `Space` held: smoothly track the player, clamped inside the arena.
 * - Unlocked: League-style edge panning when the cursor sits inside the 36px
 *   screen-edge margin, scaled by `settings.cameraMoveSpeed * 820 * dt`.
 * - Always decays screen shake.
 */
export function updateCamera(
  camera: CameraState,
  playerPos: Vec2,
  cursorScreen: Vec2,
  viewportW: number,
  viewportH: number,
  settings: MouseSettings,
  isCenterHeld: boolean,
  dt: number,
  arenaW: number,
  arenaH: number,
): void {
  const stepDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;

  const padX = Math.min(CAMERA_BOUND_PADDING, Math.max(0, arenaW) / 2);
  const padY = Math.min(CAMERA_BOUND_PADDING, Math.max(0, arenaH) / 2);
  const minX = padX;
  const maxX = Math.max(padX, arenaW - padX);
  const minY = padY;
  const maxY = Math.max(padY, arenaH - padY);

  camera.locked = settings.cameraLocked;

  if (settings.cameraLocked || isCenterHeld) {
    const alpha = 1 - Math.exp(-CAMERA_LOCK_SMOOTHING * stepDt);
    camera.x += (playerPos.x - camera.x) * alpha;
    camera.y += (playerPos.y - camera.y) * alpha;
  } else if (stepDt > 0 && viewportW > 0 && viewportH > 0) {
    const step = settings.cameraMoveSpeed * CAMERA_PAN_SPEED * stepDt;
    let panX = 0;
    let panY = 0;

    if (cursorScreen.x < EDGE_MARGIN) panX = -1;
    else if (cursorScreen.x > viewportW - EDGE_MARGIN) panX = 1;

    if (cursorScreen.y < EDGE_MARGIN) panY = -1;
    else if (cursorScreen.y > viewportH - EDGE_MARGIN) panY = 1;

    camera.x += panX * step;
    camera.y += panY * step;
  }

  camera.x = clamp(camera.x, minX, maxX);
  camera.y = clamp(camera.y, minY, maxY);

  const shake = typeof camera.shake === 'number' && Number.isFinite(camera.shake) ? camera.shake : 0;
  camera.shake = Math.max(0, shake - stepDt * SHAKE_DECAY_PER_SECOND);
}

/* ========================================================================== *
 * InputController
 * ========================================================================== */

export interface InputControllerCallbacks {
  onCommand?: (command: InputCommand) => void;
  onToggleCameraLock?: () => void;
  onQuickRestart?: () => void;
  onTogglePause?: () => void;
  /** Supplies the live camera used to project cursor → world coordinates. */
  getCamera?: () => CameraState;
  /** Alias for `getCamera`. */
  getCameraState?: () => CameraState;
  /** Supplies the live canvas viewport size in CSS pixels. */
  getViewport?: () => { width: number; height: number };
  /** Alias for `getViewport`. */
  getViewportSize?: () => { width: number; height: number };
}

export interface InputControllerOptions extends InputControllerCallbacks {
  canvas: HTMLCanvasElement;
  settings?: MouseSettings;
  camera?: CameraState;
  viewport?: { width: number; height: number };
  window?: Window;
  document?: Document;
}

const DEFAULT_CAMERA: CameraState = { x: 0, y: 0, locked: false, shake: 0 };

export class InputController {
  public readonly canvas: HTMLCanvasElement;
  public settings: MouseSettings;

  /** Current cursor position in canvas-local CSS pixels. */
  public cursorScreen: Vec2 = { x: 0, y: 0 };
  public isPointerLocked = false;
  public isRightMouseDown = false;
  public isCenterCameraHeld = false;
  /** True while the harpoon key is held down (charging Q). */
  public isQHeld = false;

  private callbacks: InputControllerCallbacks;
  private cameraRef: CameraState | null = null;
  private viewportOverride: { width: number; height: number } | null = null;
  private win: Window;
  private doc: Document;

  private paused = false;
  private capturingKeybind = false;
  private destroyed = false;
  private lastDragEmitTime = -Infinity;
  private lastPointerLockExitTime = -Infinity;

  constructor(options: InputControllerOptions);
  constructor(canvas: HTMLCanvasElement, settings: MouseSettings, callbacks?: InputControllerCallbacks);
  constructor(canvas: HTMLCanvasElement, callbacks: InputControllerCallbacks, settings: MouseSettings);
  constructor(
    canvas: HTMLCanvasElement,
    settings: MouseSettings,
    callbacks: InputControllerCallbacks,
    camera: CameraState,
  );
  constructor(
    first: HTMLCanvasElement | InputControllerOptions,
    second?: MouseSettings | InputControllerCallbacks,
    third?: InputControllerCallbacks | MouseSettings | CameraState,
    fourth?: CameraState,
  ) {
    let canvas: HTMLCanvasElement;
    let settings: MouseSettings | undefined;
    let callbacks: InputControllerCallbacks = {};
    let camera: CameraState | undefined;
    let viewport: { width: number; height: number } | undefined;
    let winOption: Window | undefined;
    let docOption: Document | undefined;

    if (first && typeof first === 'object' && 'canvas' in first) {
      const options = first as InputControllerOptions;
      canvas = options.canvas;
      settings = options.settings;
      callbacks = options;
      camera = options.camera;
      viewport = options.viewport;
      winOption = options.window;
      docOption = options.document;
    } else {
      canvas = first as HTMLCanvasElement;
      if (isMouseSettingsLike(second)) {
        settings = second;
        if (third && typeof third === 'object' && !isMouseSettingsLike(third)) {
          const thirdRecord = third as Record<string, unknown>;
          if (
            'x' in thirdRecord &&
            'y' in thirdRecord &&
            !('onCommand' in thirdRecord) &&
            !('getCamera' in thirdRecord) &&
            !('onTogglePause' in thirdRecord)
          ) {
            camera = third as CameraState;
          } else {
            callbacks = third as InputControllerCallbacks;
          }
        }
        if (fourth) camera = fourth;
      } else if (second && typeof second === 'object') {
        callbacks = second as InputControllerCallbacks;
        if (isMouseSettingsLike(third)) {
          settings = third;
        } else if (third && typeof third === 'object') {
          const thirdRecord = third as Record<string, unknown>;
          if ('x' in thirdRecord && 'y' in thirdRecord) camera = third as CameraState;
        }
        if (fourth) camera = fourth;
      }
    }

    this.canvas = canvas;
    this.settings =
      settings ?? { ...DEFAULT_MOUSE_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } };
    this.callbacks = callbacks;
    this.cameraRef = camera ?? null;
    this.viewportOverride = viewport ?? null;

    this.doc = docOption ?? canvas.ownerDocument ?? document;
    this.win = winOption ?? this.doc.defaultView ?? window;

    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    this.win.addEventListener('mousemove', this.handleMouseMove);
    this.win.addEventListener('mouseup', this.handleMouseUp);
    this.win.addEventListener('blur', this.handleWindowBlur);
    this.win.addEventListener('keydown', this.handleKeyDown);
    this.win.addEventListener('keyup', this.handleKeyUp);
    this.doc.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.doc.addEventListener('pointerlockerror', this.handlePointerLockError);
  }

  /* ----------------------------- public API ------------------------------ */

  setSettings(settings: MouseSettings): void {
    this.settings = settings;
  }

  setCamera(camera: CameraState): void {
    this.cameraRef = camera;
  }

  setViewport(width: number, height: number): void {
    this.viewportOverride = { width, height };
  }

  /** Pause (true) suppresses gameplay input; unpause (false) restores it. */
  setPaused(paused: boolean): void {
    this.paused = Boolean(paused);
    if (this.paused) {
      this.isCenterCameraHeld = false;
      this.isRightMouseDown = false;
      if (this.isQHeld) {
        this.isQHeld = false;
        this.callbacks.onCommand?.({ type: 'q_release', worldPos: this.currentWorldPos() });
      }
    }
  }

  /** Suppress input while a keybind-capture widget is listening for a key. */
  setCapturingKeybind(active: boolean): void {
    this.capturingKeybind = Boolean(active);
    if (this.capturingKeybind) this.isCenterCameraHeld = false;
  }

  /** Alias for `setCapturingKeybind`. */
  setKeybindCapture(active: boolean): void {
    this.setCapturingKeybind(active);
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get isCapturingKeybind(): boolean {
    return this.capturingKeybind;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    this.win.removeEventListener('mousemove', this.handleMouseMove);
    this.win.removeEventListener('mouseup', this.handleMouseUp);
    this.win.removeEventListener('blur', this.handleWindowBlur);
    this.win.removeEventListener('keydown', this.handleKeyDown);
    this.win.removeEventListener('keyup', this.handleKeyUp);
    this.doc.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.doc.removeEventListener('pointerlockerror', this.handlePointerLockError);

    this.isRightMouseDown = false;
    this.isCenterCameraHeld = false;
    this.isQHeld = false;

    if (this.doc.pointerLockElement === this.canvas) {
      try {
        this.doc.exitPointerLock?.();
      } catch {
        // Ignore: pointer lock may already be gone.
      }
    }
    this.isPointerLocked = false;
  }

  /** Alias for `destroy`. */
  detach(): void {
    this.destroy();
  }

  /* ------------------------------ internals ------------------------------ */

  private getViewportSize(): { width: number; height: number } {
    const getter = this.callbacks.getViewport ?? this.callbacks.getViewportSize;
    if (getter) {
      try {
        const size = getter();
        if (
          size &&
          typeof size.width === 'number' &&
          typeof size.height === 'number' &&
          Number.isFinite(size.width) &&
          Number.isFinite(size.height)
        ) {
          return { width: size.width, height: size.height };
        }
      } catch {
        // Fall through to canvas measurements.
      }
    }

    if (this.viewportOverride) return this.viewportOverride;

    let rectWidth = 0;
    let rectHeight = 0;
    try {
      const rect = this.canvas.getBoundingClientRect?.();
      if (rect) {
        rectWidth = rect.width;
        rectHeight = rect.height;
      }
    } catch {
      // Ignore measurement failures.
    }

    const width =
      rectWidth || this.canvas.clientWidth || this.canvas.width || this.win.innerWidth || 1280;
    const height =
      rectHeight || this.canvas.clientHeight || this.canvas.height || this.win.innerHeight || 720;
    return { width, height };
  }

  private getCamera(): CameraState {
    const getter = this.callbacks.getCamera ?? this.callbacks.getCameraState;
    if (getter) {
      try {
        const camera = getter();
        if (camera) return camera;
      } catch {
        // Fall through to stored reference.
      }
    }
    return this.cameraRef ?? DEFAULT_CAMERA;
  }

  private currentWorldPos(): Vec2 {
    const viewport = this.getViewportSize();
    return screenToWorld(this.cursorScreen, this.getCamera(), viewport.width, viewport.height);
  }

  private updateCursorFromMouseEvent(event: MouseEvent): void {
    const locked = this.isPointerLocked || this.doc.pointerLockElement === this.canvas;
    if (locked) {
      const viewport = this.getViewportSize();
      const dx = Number.isFinite(event.movementX) ? event.movementX : 0;
      const dy = Number.isFinite(event.movementY) ? event.movementY : 0;
      this.cursorScreen = {
        x: clamp(this.cursorScreen.x + dx * this.settings.mouseSpeed, 0, viewport.width),
        y: clamp(this.cursorScreen.y + dy * this.settings.mouseSpeed, 0, viewport.height),
      };
      return;
    }

    let rectLeft = 0;
    let rectTop = 0;
    try {
      const rect = this.canvas.getBoundingClientRect?.();
      if (rect) {
        rectLeft = rect.left;
        rectTop = rect.top;
      }
    } catch {
      // Treat canvas as positioned at the origin.
    }
    this.cursorScreen = {
      x: event.clientX - rectLeft,
      y: event.clientY - rectTop,
    };
  }

  private emitMove(force: boolean): void {
    if (this.paused) return;
    const timestamp = nowMs();
    if (!force) {
      if (!this.settings.clickDragMove) return;
      if (timestamp - this.lastDragEmitTime < DRAG_THROTTLE_MS) return;
    }
    this.lastDragEmitTime = timestamp;
    this.callbacks.onCommand?.({ type: 'move', worldPos: this.currentWorldPos() });
  }

  private requestPointerLockSafe(): void {
    if (!this.settings.usePointerLock) return;
    try {
      const request = (
        this.canvas as HTMLCanvasElement & {
          requestPointerLock?: () => void | Promise<void>;
        }
      ).requestPointerLock;
      if (typeof request !== 'function') return;
      const result = request.call(this.canvas);
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => {
          this.isPointerLocked = false;
        });
      }
    } catch {
      this.isPointerLocked = false;
    }
  }

  private isEditableTarget(target: EventTarget | null): boolean {
    if (!target || typeof target !== 'object') return false;
    const element = target as HTMLElement;
    const tag = typeof element.tagName === 'string' ? element.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (element.isContentEditable) return true;
    return false;
  }

  /* ------------------------------ listeners ------------------------------ */

  private readonly handleContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    this.updateCursorFromMouseEvent(event);

    if (event.button === 0) {
      if (!this.paused && this.settings.usePointerLock && !this.isPointerLocked) {
        this.requestPointerLockSafe();
      }
      return;
    }

    if (event.button === 2) {
      event.preventDefault();
      if (this.paused) return;
      this.isRightMouseDown = true;
      this.emitMove(true);
    }
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    this.updateCursorFromMouseEvent(event);
    if (this.paused) return;
    if (this.isQHeld && !this.capturingKeybind) {
      this.callbacks.onCommand?.({ type: 'q_aim', worldPos: this.currentWorldPos() });
    }
    if (this.isRightMouseDown && this.settings.clickDragMove) {
      this.emitMove(false);
    }
  };

  private readonly handleMouseUp = (event: MouseEvent): void => {
    if (event.button === 2) this.isRightMouseDown = false;
  };

  private readonly handleWindowBlur = (): void => {
    this.isRightMouseDown = false;
    this.isCenterCameraHeld = false;
    if (this.isQHeld) {
      this.isQHeld = false;
      this.callbacks.onCommand?.({ type: 'q_release', worldPos: this.currentWorldPos() });
    }
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.capturingKeybind) return;
    if (this.isEditableTarget(event.target)) return;

    if (event.code === 'Escape') {
      // While pointer-locked, Escape is owned by the browser (exit lock);
      // do not also toggle pause on the same press.
      if (this.isPointerLocked || this.doc.pointerLockElement === this.canvas) return;
      if (nowMs() - this.lastPointerLockExitTime < POINTER_LOCK_ESCAPE_GRACE_MS) return;
      event.preventDefault?.();
      if (!event.repeat) this.callbacks.onTogglePause?.();
      return;
    }

    const binds = this.settings.keybinds ?? DEFAULT_KEYBINDS;

    if (event.code === binds.quickRestart) {
      // Quick restart stays available while paused or on game over.
      event.preventDefault?.();
      if (!event.repeat) this.callbacks.onQuickRestart?.();
      return;
    }

    if (this.paused) return;

    if (event.code === binds.centerCamera) {
      this.isCenterCameraHeld = true;
      event.preventDefault?.();
      return;
    }

    if (event.code === binds.stop) {
      event.preventDefault?.();
      if (!event.repeat) this.callbacks.onCommand?.({ type: 'stop' });
      return;
    }

    if (event.code === binds.skillQ) {
      event.preventDefault?.();
      if (!event.repeat) {
        this.isQHeld = true;
        this.callbacks.onCommand?.({ type: 'q_press', worldPos: this.currentWorldPos() });
      }
      return;
    }

    if (event.code === binds.skillW) {
      event.preventDefault?.();
      if (!event.repeat) {
        this.callbacks.onCommand?.({ type: 'cast_w' });
      }
      return;
    }

    if (event.code === binds.skillE) {
      event.preventDefault?.();
      if (!event.repeat) {
        this.callbacks.onCommand?.({ type: 'cast_e', worldPos: this.currentWorldPos() });
      }
      return;
    }

    if (event.code === binds.skillR) {
      event.preventDefault?.();
      if (!event.repeat) {
        this.callbacks.onCommand?.({ type: 'cast_r', worldPos: this.currentWorldPos() });
      }
      return;
    }

    if (event.code === binds.blink) {
      event.preventDefault?.();
      if (!event.repeat) {
        this.callbacks.onCommand?.({ type: 'blink', worldPos: this.currentWorldPos() });
      }
      return;
    }

    if (event.code === binds.resetCooldowns) {
      event.preventDefault?.();
      if (!event.repeat) this.callbacks.onCommand?.({ type: 'reset_cooldowns' });
      return;
    }

    if (event.code === binds.toggleCameraLock) {
      event.preventDefault?.();
      if (!event.repeat) this.callbacks.onToggleCameraLock?.();
      return;
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    const binds = this.settings.keybinds ?? DEFAULT_KEYBINDS;
    if (event.code === binds.centerCamera) {
      this.isCenterCameraHeld = false;
    }
    if (event.code === binds.skillQ && !this.capturingKeybind) {
      if (this.isQHeld) {
        this.isQHeld = false;
        this.callbacks.onCommand?.({ type: 'q_release', worldPos: this.currentWorldPos() });
      }
    }
  };

  private readonly handlePointerLockChange = (): void => {
    const locked = this.doc.pointerLockElement === this.canvas;
    const wasLocked = this.isPointerLocked;
    this.isPointerLocked = locked;
    if (locked && !wasLocked) {
      const viewport = this.getViewportSize();
      this.cursorScreen = { x: viewport.width / 2, y: viewport.height / 2 };
    }
    if (!locked) {
      if (wasLocked) this.lastPointerLockExitTime = nowMs();
      this.isRightMouseDown = false;
    }
  };

  private readonly handlePointerLockError = (): void => {
    this.isPointerLocked = false;
  };
}
