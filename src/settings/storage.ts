/**
 * RiftDodge — Settings & High-Score Persistence
 * -----------------------------------------------------------------------------
 * Versioned localStorage persistence for control/audio settings and the local
 * high-score table. Every storage access is defensive so the game keeps working
 * in private-browsing modes, jsdom, or any environment without localStorage.
 */

import {
  DEFAULT_KEYBINDS,
  DEFAULT_MOUSE_SETTINGS,
  DIFFICULTIES,
  GAME_MODES,
  SETTING_LIMITS,
  type DifficultyId,
  type GameModeId,
  type HighScoreEntry,
  type Keybinds,
  type MouseSettings,
} from '../types/game';

export const SETTINGS_STORAGE_KEY = 'riftdodge:settings:v1';
export const HIGHSCORES_STORAGE_KEY = 'riftdodge:highscores:v1';

/** Shared key table for consumers that want to inspect/clear persistence. */
export const STORAGE_KEYS = {
  settings: SETTINGS_STORAGE_KEY,
  highScores: HIGHSCORES_STORAGE_KEY,
} as const;

export const MAX_HIGH_SCORES = 30;

const KEYBIND_KEYS = Object.keys(DEFAULT_KEYBINDS) as (keyof Keybinds)[];

const VALID_MODE_IDS = new Set<string>(GAME_MODES.map((mode) => mode.id));
const VALID_DIFFICULTY_IDS = new Set<string>(DIFFICULTIES.map((difficulty) => difficulty.id));

/* ========================================================================== *
 * Storage access helpers
 * ========================================================================== */

function getStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function readStorage(key: string): string | null {
  try {
    const storage = getStorage();
    if (!storage) return null;
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    const storage = getStorage();
    if (!storage) return;
    storage.setItem(key, value);
  } catch {
    // Storage unavailable / quota exceeded / private mode: fail silently.
  }
}

/* ========================================================================== *
 * Settings
 * ========================================================================== */

function defaultSettings(): MouseSettings {
  return {
    ...DEFAULT_MOUSE_SETTINGS,
    keybinds: { ...DEFAULT_KEYBINDS },
  };
}

function clampSetting(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

/**
 * Coerce arbitrary parsed JSON (or a partial settings object) into a complete,
 * valid `MouseSettings` value. Numbers are clamped to `SETTING_LIMITS`, booleans
 * must be real booleans, and keybinds fall back per-field to `DEFAULT_KEYBINDS`.
 */
export function sanitizeSettings(raw: unknown): MouseSettings {
  const source = asRecord(raw);
  const rawKeybinds = asRecord(source.keybinds);

  const keybinds = {} as Keybinds;
  for (const key of KEYBIND_KEYS) {
    const candidate = rawKeybinds[key];
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      keybinds[key] = candidate.trim();
    } else {
      keybinds[key] = DEFAULT_KEYBINDS[key];
    }
  }

  const readBoolean = (key: keyof MouseSettings, fallback: boolean): boolean => {
    const value = source[key];
    return typeof value === 'boolean' ? value : fallback;
  };

  return {
    cursorScale: clampSetting(
      source.cursorScale,
      SETTING_LIMITS.cursorScale.min,
      SETTING_LIMITS.cursorScale.max,
      DEFAULT_MOUSE_SETTINGS.cursorScale,
    ),
    mouseSpeed: clampSetting(
      source.mouseSpeed,
      SETTING_LIMITS.mouseSpeed.min,
      SETTING_LIMITS.mouseSpeed.max,
      DEFAULT_MOUSE_SETTINGS.mouseSpeed,
    ),
    cameraMoveSpeed: clampSetting(
      source.cameraMoveSpeed,
      SETTING_LIMITS.cameraMoveSpeed.min,
      SETTING_LIMITS.cameraMoveSpeed.max,
      DEFAULT_MOUSE_SETTINGS.cameraMoveSpeed,
    ),
    cameraLocked: readBoolean('cameraLocked', DEFAULT_MOUSE_SETTINGS.cameraLocked),
    usePointerLock: readBoolean('usePointerLock', DEFAULT_MOUSE_SETTINGS.usePointerLock),
    clickDragMove: readBoolean('clickDragMove', DEFAULT_MOUSE_SETTINGS.clickDragMove),
    showHitboxes: readBoolean('showHitboxes', DEFAULT_MOUSE_SETTINGS.showHitboxes),
    showRangeIndicators: readBoolean('showRangeIndicators', DEFAULT_MOUSE_SETTINGS.showRangeIndicators),
    sfxVolume: clampSetting(
      source.sfxVolume,
      SETTING_LIMITS.sfxVolume.min,
      SETTING_LIMITS.sfxVolume.max,
      DEFAULT_MOUSE_SETTINGS.sfxVolume,
    ),
    sfxMuted: readBoolean('sfxMuted', DEFAULT_MOUSE_SETTINGS.sfxMuted),
    zeroCooldowns: readBoolean('zeroCooldowns', DEFAULT_MOUSE_SETTINGS.zeroCooldowns),
    keybinds,
  };
}

/** Load persisted settings; missing or corrupt data yields safe defaults. */
export function loadSettings(): MouseSettings {
  const stored = readStorage(SETTINGS_STORAGE_KEY);
  if (stored == null) return defaultSettings();
  try {
    return sanitizeSettings(JSON.parse(stored) as unknown);
  } catch {
    return defaultSettings();
  }
}

/** Persist settings (sanitized) to localStorage; no-op if storage is unavailable. */
export function saveSettings(settings: MouseSettings): void {
  const sanitized = sanitizeSettings(settings);
  writeStorage(SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
}

/** Restore defaults, persist them, and return a fresh copy. */
export function resetSettings(): MouseSettings {
  const defaults = defaultSettings();
  saveSettings(defaults);
  return defaults;
}

/* ========================================================================== *
 * High scores
 * ========================================================================== */

function sanitizeHighScoreEntry(raw: unknown): HighScoreEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const source = raw as Record<string, unknown>;

  if (typeof source.mode !== 'string' || !VALID_MODE_IDS.has(source.mode)) return null;
  if (typeof source.difficulty !== 'string' || !VALID_DIFFICULTY_IDS.has(source.difficulty)) return null;
  if (typeof source.score !== 'number' || !Number.isFinite(source.score)) return null;

  const executes =
    typeof source.executes === 'number' && Number.isFinite(source.executes)
      ? Math.max(0, Math.floor(source.executes))
      : 0;

  return {
    mode: source.mode as GameModeId,
    difficulty: source.difficulty as DifficultyId,
    score: Math.max(0, Math.round(source.score)),
    executes,
    date: typeof source.date === 'string' && source.date.length > 0 ? source.date : new Date(0).toISOString(),
    rank: typeof source.rank === 'string' ? source.rank : '',
  };
}

function sortAndLimitHighScores(entries: HighScoreEntry[]): HighScoreEntry[] {
  return entries
    .slice()
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_HIGH_SCORES);
}

/** Load the local high-score table, sorted descending and capped at 30. */
export function loadHighScores(): HighScoreEntry[] {
  const stored = readStorage(HIGHSCORES_STORAGE_KEY);
  if (stored == null) return [];
  try {
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    const entries: HighScoreEntry[] = [];
    for (const item of parsed) {
      const entry = sanitizeHighScoreEntry(item);
      if (entry) entries.push(entry);
    }
    return sortAndLimitHighScores(entries);
  } catch {
    return [];
  }
}

/**
 * Insert a run into the local high-score table. Keeps the top 30 entries sorted
 * descending by score and reports whether `entry.score` beat the previous best
 * for the same (mode, difficulty) pairing.
 */
export function recordHighScore(entry: HighScoreEntry): {
  entries: HighScoreEntry[];
  isNewBest: boolean;
} {
  const existing = loadHighScores();
  const previousBest = getBestScore(entry.mode, entry.difficulty, existing);

  const cleanEntry: HighScoreEntry = {
    mode: entry.mode,
    difficulty: entry.difficulty,
    score: typeof entry.score === 'number' && Number.isFinite(entry.score) ? Math.max(0, Math.round(entry.score)) : 0,
    executes:
      typeof entry.executes === 'number' && Number.isFinite(entry.executes)
        ? Math.max(0, Math.floor(entry.executes))
        : 0,
    date: typeof entry.date === 'string' && entry.date.length > 0 ? entry.date : new Date().toISOString(),
    rank: typeof entry.rank === 'string' ? entry.rank : '',
  };

  const isNewBest = cleanEntry.score > previousBest;
  const entries = sortAndLimitHighScores([...existing, cleanEntry]);
  writeStorage(HIGHSCORES_STORAGE_KEY, JSON.stringify(entries));
  return { entries, isNewBest };
}

/** Best score for a mode/difficulty pair (0 when no run has been recorded). */
export function getBestScore(
  mode: GameModeId,
  difficulty: DifficultyId,
  entries?: HighScoreEntry[],
): number {
  const source = entries ?? loadHighScores();
  let best = 0;
  for (const entry of source) {
    if (entry.mode === mode && entry.difficulty === difficulty) {
      if (typeof entry.score === 'number' && Number.isFinite(entry.score) && entry.score > best) {
        best = entry.score;
      }
    }
  }
  return best;
}
