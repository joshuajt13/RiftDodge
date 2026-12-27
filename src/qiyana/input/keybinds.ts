/**
 * Rebindable key map, D/F summoner swap, and localStorage persistence.
 *
 * Storage is best-effort: if `localStorage` is unavailable (privacy mode, SSR,
 * sandboxed iframe) we silently fall back to the built-in defaults.
 */

export interface KeybindConfig {
  Q: string;
  W: string;
  E: string;
  R: string;
  /** Summoner spell 1 — Ignite by default. */
  D: string;
  /** Summoner spell 2 — Flash by default. */
  F: string;
  /** Active item — Profane Hydra / Tiamat. */
  HYDRA: string;
  ATTACK_MOVE: string;
  STOP: string;
  /** Instant retry (`Tab`; `Space` is reserved for hold-to-center camera). */
  RETRY: string;
  /** Hold to snap/follow the camera while in Free Cam. */
  CENTER_CAMERA: string;
  /** Toggle Locked / Free camera mode. */
  TOGGLE_CAM_LOCK: string;
  /** Free-cam edge-pan speed in world units per second (clamped 800–3200). */
  edgePanSpeed: number;
  /** Whether turret attack range rings are always shown. */
  showTurretRanges: boolean;
  /** When true `Q/W/E/R` preview on keydown and cast on keyup. */
  quickCastWithIndicator: boolean;
}

/** Default League-authentic bindings, keyed by physical `KeyboardEvent.code`. */
export const DEFAULT_KEYBINDS: KeybindConfig = Object.freeze({
  Q: 'KeyQ',
  W: 'KeyW',
  E: 'KeyE',
  R: 'KeyR',
  D: 'KeyD',
  F: 'KeyF',
  HYDRA: 'Digit1',
  ATTACK_MOVE: 'KeyA',
  STOP: 'KeyS',
  RETRY: 'Tab',
  CENTER_CAMERA: 'Space',
  TOGGLE_CAM_LOCK: 'KeyY',
  edgePanSpeed: 1800,
  showTurretRanges: true,
  quickCastWithIndicator: false,
});

const STORAGE_KEY = 'qiyana-combo-trainer.keybinds';

const STRING_KEYS = [
  'Q',
  'W',
  'E',
  'R',
  'D',
  'F',
  'HYDRA',
  'ATTACK_MOVE',
  'STOP',
  'RETRY',
  'CENTER_CAMERA',
  'TOGGLE_CAM_LOCK',
] as const;

const EDGE_PAN_SPEED_MIN = 800;
const EDGE_PAN_SPEED_MAX = 3200;

function clampEdgePanSpeed(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_KEYBINDS.edgePanSpeed;
  return Math.max(EDGE_PAN_SPEED_MIN, Math.min(EDGE_PAN_SPEED_MAX, Math.round(value)));
}

function cloneDefaults(): KeybindConfig {
  return { ...DEFAULT_KEYBINDS };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function getStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

/** Load saved keybinds, merging valid fields over defaults; corrupted data resets cleanly. */
export function loadKeybinds(): KeybindConfig {
  const cfg = cloneDefaults();
  const storage = getStorage();
  if (!storage) return cfg;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return cfg;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return cfg;
    for (const key of STRING_KEYS) {
      const value = parsed[key];
      if (typeof value === 'string' && value.length > 0) {
        cfg[key] = value;
      }
    }
    if (typeof parsed.quickCastWithIndicator === 'boolean') {
      cfg.quickCastWithIndicator = parsed.quickCastWithIndicator;
    }
    if (typeof parsed.edgePanSpeed === 'number' && Number.isFinite(parsed.edgePanSpeed)) {
      cfg.edgePanSpeed = clampEdgePanSpeed(parsed.edgePanSpeed);
    }
    if (typeof parsed.showTurretRanges === 'boolean') {
      cfg.showTurretRanges = parsed.showTurretRanges;
    }
    // Migration for configs saved before D-014: Space now belongs to CENTER_CAMERA,
    // so any legacy RETRY='Space' binding migrates back to Tab.
    if (cfg.RETRY === 'Space') {
      cfg.RETRY = DEFAULT_KEYBINDS.RETRY;
    }
    return cfg;
  } catch {
    return cloneDefaults();
  }
}

/** Persist keybinds locally; never throws if storage is blocked or full. */
export function saveKeybinds(cfg: KeybindConfig): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const payload: KeybindConfig = {
      Q: cfg.Q,
      W: cfg.W,
      E: cfg.E,
      R: cfg.R,
      D: cfg.D,
      F: cfg.F,
      HYDRA: cfg.HYDRA,
      ATTACK_MOVE: cfg.ATTACK_MOVE,
      STOP: cfg.STOP,
      RETRY: cfg.RETRY === 'Space' ? DEFAULT_KEYBINDS.RETRY : cfg.RETRY,
      CENTER_CAMERA: cfg.CENTER_CAMERA,
      TOGGLE_CAM_LOCK: cfg.TOGGLE_CAM_LOCK,
      edgePanSpeed: clampEdgePanSpeed(cfg.edgePanSpeed),
      showTurretRanges: !!cfg.showTurretRanges,
      quickCastWithIndicator: !!cfg.quickCastWithIndicator,
    };
    storage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Storage may be unavailable or over quota — ignore.
  }
}

/** Returns a copy with the `D` (Ignite) and `F` (Flash) slots swapped. */
export function swapSummonerKeys(cfg: KeybindConfig): KeybindConfig {
  return { ...cfg, D: cfg.F, F: cfg.D };
}

const KEY_LABELS: Record<string, string> = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  NumpadEnter: 'Num Enter',
  Escape: 'Esc',
  Backspace: 'Backspace',
  CapsLock: 'Caps',
  ShiftLeft: 'L Shift',
  ShiftRight: 'R Shift',
  ControlLeft: 'L Ctrl',
  ControlRight: 'R Ctrl',
  AltLeft: 'L Alt',
  AltRight: 'R Alt',
  MetaLeft: 'L Meta',
  MetaRight: 'R Meta',
  ContextMenu: 'Menu',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Insert: 'Ins',
  Delete: 'Del',
  Home: 'Home',
  End: 'End',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
};

/** Human-readable label for a `KeyboardEvent.code` (e.g. `KeyQ` → `Q`, `Digit1` → `1`). */
export function formatKeyCode(code: string): string {
  if (!code) return '';
  const known = KEY_LABELS[code];
  if (known) return known;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return `Num ${code.slice(6)}`;
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  return code;
}
