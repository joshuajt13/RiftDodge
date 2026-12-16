import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYBINDS,
  DEFAULT_MOUSE_SETTINGS,
  SETTING_LIMITS,
  type HighScoreEntry,
  type Keybinds,
  type MouseSettings,
} from '../src/types/game';
import {
  HIGHSCORES_STORAGE_KEY,
  MAX_HIGH_SCORES,
  SETTINGS_STORAGE_KEY,
  getBestScore,
  loadHighScores,
  loadSettings,
  recordHighScore,
  resetSettings,
  sanitizeSettings,
  saveSettings,
} from '../src/settings/storage';
import {
  formatKeybind,
  screenToWorld,
  updateCamera,
} from '../src/input/controller';

const KEYBIND_FIELDS: (keyof Keybinds)[] = [
  'stop',
  'skillQ',
  'skillW',
  'skillE',
  'skillR',
  'blink',
  'centerCamera',
  'toggleCameraLock',
  'quickRestart',
  'resetCooldowns',
];

function defaults(): MouseSettings {
  return {
    ...DEFAULT_MOUSE_SETTINGS,
    keybinds: { ...DEFAULT_KEYBINDS },
  };
}

beforeEach(() => {
  localStorage.clear();
});

/* ========================================================================== *
 * sanitizeSettings
 * ========================================================================== */

describe('sanitizeSettings', () => {
  it('uses the RiftDodge storage keys', () => {
    expect(SETTINGS_STORAGE_KEY).toBe('riftdodge:settings:v1');
    expect(HIGHSCORES_STORAGE_KEY).toBe('riftdodge:highscores:v1');
  });

  it('clamps out-of-range numeric settings to SETTING_LIMITS bounds', () => {
    const high = sanitizeSettings({
      cursorScale: 99,
      mouseSpeed: 99,
      cameraMoveSpeed: 99,
      sfxVolume: 99,
    });
    expect(high.cursorScale).toBe(SETTING_LIMITS.cursorScale.max);
    expect(high.mouseSpeed).toBe(SETTING_LIMITS.mouseSpeed.max);
    expect(high.cameraMoveSpeed).toBe(SETTING_LIMITS.cameraMoveSpeed.max);
    expect(high.sfxVolume).toBe(SETTING_LIMITS.sfxVolume.max);

    const low = sanitizeSettings({
      cursorScale: -99,
      mouseSpeed: -99,
      cameraMoveSpeed: -99,
      sfxVolume: -99,
    });
    expect(low.cursorScale).toBe(SETTING_LIMITS.cursorScale.min);
    expect(low.mouseSpeed).toBe(SETTING_LIMITS.mouseSpeed.min);
    expect(low.cameraMoveSpeed).toBe(SETTING_LIMITS.cameraMoveSpeed.min);
    expect(low.sfxVolume).toBe(SETTING_LIMITS.sfxVolume.min);
  });

  it('preserves valid keybinds across all 10 fields and defaults corrupt/missing ones', () => {
    const settings = sanitizeSettings({
      cursorScale: 'not-a-number',
      mouseSpeed: Number.NaN,
      cameraMoveSpeed: Infinity,
      sfxVolume: undefined,
      cameraLocked: 'yes',
      usePointerLock: 1,
      sfxMuted: null,
      zeroCooldowns: 'yes',
      keybinds: {
        stop: 'KeyX',
        skillQ: '  KeyZ  ',
        skillW: '',
        skillE: 'Mouse4',
        skillR: 'KeyR',
        blink: 42,
        centerCamera: 'KeyV',
        toggleCameraLock: undefined,
        quickRestart: 'F5',
        resetCooldowns: '  ',
      },
    });

    expect(Object.keys(settings.keybinds).sort()).toEqual([...KEYBIND_FIELDS].sort());

    expect(settings.cursorScale).toBe(DEFAULT_MOUSE_SETTINGS.cursorScale);
    expect(settings.mouseSpeed).toBe(DEFAULT_MOUSE_SETTINGS.mouseSpeed);
    expect(settings.cameraMoveSpeed).toBe(DEFAULT_MOUSE_SETTINGS.cameraMoveSpeed);
    expect(settings.sfxVolume).toBe(DEFAULT_MOUSE_SETTINGS.sfxVolume);
    expect(settings.cameraLocked).toBe(DEFAULT_MOUSE_SETTINGS.cameraLocked);
    expect(settings.usePointerLock).toBe(DEFAULT_MOUSE_SETTINGS.usePointerLock);
    expect(settings.sfxMuted).toBe(DEFAULT_MOUSE_SETTINGS.sfxMuted);
    expect(settings.zeroCooldowns).toBe(DEFAULT_MOUSE_SETTINGS.zeroCooldowns);

    expect(settings.keybinds.stop).toBe('KeyX');
    expect(settings.keybinds.skillQ).toBe('KeyZ');
    expect(settings.keybinds.skillW).toBe(DEFAULT_KEYBINDS.skillW);
    expect(settings.keybinds.skillE).toBe('Mouse4');
    expect(settings.keybinds.skillR).toBe('KeyR');
    expect(settings.keybinds.blink).toBe(DEFAULT_KEYBINDS.blink);
    expect(settings.keybinds.centerCamera).toBe('KeyV');
    expect(settings.keybinds.toggleCameraLock).toBe(DEFAULT_KEYBINDS.toggleCameraLock);
    expect(settings.keybinds.quickRestart).toBe('F5');
    expect(settings.keybinds.resetCooldowns).toBe(DEFAULT_KEYBINDS.resetCooldowns);
  });

  it('defaults zeroCooldowns to false and rejects non-boolean corrupt values', () => {
    expect(sanitizeSettings({}).zeroCooldowns).toBe(false);
    expect(sanitizeSettings({ zeroCooldowns: 'true' }).zeroCooldowns).toBe(false);
    expect(sanitizeSettings({ zeroCooldowns: 1 }).zeroCooldowns).toBe(false);
    expect(sanitizeSettings({ zeroCooldowns: null }).zeroCooldowns).toBe(false);
    expect(sanitizeSettings({ zeroCooldowns: undefined }).zeroCooldowns).toBe(false);
    expect(sanitizeSettings({ zeroCooldowns: true }).zeroCooldowns).toBe(true);
  });

  it('returns complete defaults for non-object input or missing keybinds', () => {
    expect(sanitizeSettings(null)).toEqual(defaults());
    expect(sanitizeSettings(undefined)).toEqual(defaults());
    expect(sanitizeSettings('garbage')).toEqual(defaults());
    expect(sanitizeSettings([])).toEqual(defaults());
    expect(sanitizeSettings({ keybinds: null })).toEqual(defaults());
    expect(sanitizeSettings({ keybinds: {} })).toEqual(defaults());
  });
});

/* ========================================================================== *
 * Settings persistence
 * ========================================================================== */

describe('settings persistence', () => {
  it('round-trips saveSettings -> loadSettings under riftdodge:settings:v1', () => {
    const settings: MouseSettings = {
      ...DEFAULT_MOUSE_SETTINGS,
      cursorScale: 1.5,
      mouseSpeed: 2.0,
      cameraMoveSpeed: 0.5,
      cameraLocked: true,
      usePointerLock: true,
      clickDragMove: false,
      showHitboxes: true,
      showRangeIndicators: false,
      sfxVolume: 0.25,
      sfxMuted: true,
      zeroCooldowns: true,
      keybinds: {
        stop: 'KeyX',
        skillQ: 'KeyQ',
        skillW: 'KeyW',
        skillE: 'KeyE',
        skillR: 'KeyR',
        blink: 'Space',
        centerCamera: 'KeyV',
        toggleCameraLock: 'KeyL',
        quickRestart: 'F5',
        resetCooldowns: 'KeyC',
      },
    };

    saveSettings(settings);
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).not.toBeNull();
    expect(loadSettings()).toEqual(settings);
  });

  it('saves sanitized values and falls back to defaults on missing or corrupt storage', () => {
    const dirty: MouseSettings = {
      ...DEFAULT_MOUSE_SETTINGS,
      cursorScale: 99,
      keybinds: { ...DEFAULT_KEYBINDS },
    };
    saveSettings(dirty);
    expect(loadSettings().cursorScale).toBe(SETTING_LIMITS.cursorScale.max);

    localStorage.setItem(SETTINGS_STORAGE_KEY, '{not valid json');
    expect(loadSettings()).toEqual(defaults());

    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ cursorScale: 'bad', keybinds: null }),
    );
    expect(loadSettings()).toEqual(defaults());

    localStorage.removeItem(SETTINGS_STORAGE_KEY);
    expect(loadSettings()).toEqual(defaults());
  });

  it('resetSettings returns defaults and persists them', () => {
    saveSettings({
      ...DEFAULT_MOUSE_SETTINGS,
      cursorScale: 1.8,
      sfxMuted: true,
      zeroCooldowns: true,
      keybinds: { ...DEFAULT_KEYBINDS, stop: 'KeyX' },
    });
    expect(loadSettings().zeroCooldowns).toBe(true);

    const reset = resetSettings();
    expect(reset).toEqual(defaults());
    expect(reset.zeroCooldowns).toBe(false);
    expect(loadSettings()).toEqual(defaults());
    expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? 'null')).toEqual(defaults());
  });
});

/* ========================================================================== *
 * High scores
 * ========================================================================== */

describe('high score persistence & reporting', () => {
  const base: Omit<HighScoreEntry, 'mode' | 'difficulty' | 'score'> = {
    executes: 3,
    date: '2026-12-15T00:00:00.000Z',
    rank: 'Spark',
  };

  it('sorts descending, reports isNewBest per (mode, difficulty), and tracks best scores', () => {
    let result = recordHighScore({
      ...base,
      mode: 'hook-arena',
      difficulty: 'standard',
      score: 1000,
    });
    expect(result.isNewBest).toBe(true);
    expect(getBestScore('hook-arena', 'standard')).toBe(1000);

    result = recordHighScore({
      ...base,
      mode: 'hook-arena',
      difficulty: 'standard',
      score: 800,
    });
    expect(result.isNewBest).toBe(false);
    expect(getBestScore('hook-arena', 'standard')).toBe(1000);

    result = recordHighScore({
      ...base,
      mode: 'hook-arena',
      difficulty: 'standard',
      score: 1500,
    });
    expect(result.isNewBest).toBe(true);
    expect(getBestScore('hook-arena', 'standard')).toBe(1500);

    // Equal score does not beat the previous best.
    result = recordHighScore({
      ...base,
      mode: 'hook-arena',
      difficulty: 'standard',
      score: 1500,
    });
    expect(result.isNewBest).toBe(false);

    // Different mode / difficulty pairings have independent bests.
    result = recordHighScore({
      ...base,
      mode: 'hook-drill',
      difficulty: 'standard',
      score: 500,
    });
    expect(result.isNewBest).toBe(true);
    result = recordHighScore({
      ...base,
      mode: 'hook-arena',
      difficulty: 'intense',
      score: 200,
    });
    expect(result.isNewBest).toBe(true);
    result = recordHighScore({
      ...base,
      mode: 'practice',
      difficulty: 'chill',
      score: 50,
    });
    expect(result.isNewBest).toBe(true);

    expect(getBestScore('hook-drill', 'standard')).toBe(500);
    expect(getBestScore('hook-arena', 'intense')).toBe(200);
    expect(getBestScore('practice', 'chill')).toBe(50);
    expect(getBestScore('combo-chain', 'apex')).toBe(0);

    const entries = loadHighScores();
    const scores = entries.map((e) => e.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(scores[0]).toBe(1500);
    expect(localStorage.getItem(HIGHSCORES_STORAGE_KEY)).not.toBeNull();
  });

  it('caps stored entries at MAX_HIGH_SCORES while keeping the highest scores', () => {
    for (let i = 1; i <= 35; i++) {
      recordHighScore({
        ...base,
        mode: 'hook-drill',
        difficulty: 'standard',
        score: i * 100,
      });
    }

    const entries = loadHighScores();
    expect(entries.length).toBe(MAX_HIGH_SCORES);
    expect(entries[0].score).toBe(3500);
    expect(entries[entries.length - 1].score).toBe(600);
    expect(getBestScore('hook-drill', 'standard')).toBe(3500);

    const stored = JSON.parse(localStorage.getItem(HIGHSCORES_STORAGE_KEY) ?? '[]') as unknown[];
    expect(stored.length).toBe(MAX_HIGH_SCORES);
  });

  it('ignores invalid stored entries and corrupt storage', () => {
    localStorage.setItem(HIGHSCORES_STORAGE_KEY, '{broken');
    expect(loadHighScores()).toEqual([]);

    localStorage.setItem(
      HIGHSCORES_STORAGE_KEY,
      JSON.stringify([
        { mode: 'not-a-mode', difficulty: 'standard', score: 999, executes: 0, date: '', rank: '' },
        { mode: 'hook-arena', difficulty: 'bogus', score: 999, executes: 0, date: '', rank: '' },
        { mode: 'hook-arena', difficulty: 'standard', score: 300, executes: 1, date: '', rank: 'Spark' },
      ]),
    );
    const entries = loadHighScores();
    expect(entries.length).toBe(1);
    expect(entries[0].score).toBe(300);
  });
});

/* ========================================================================== *
 * Input helpers
 * ========================================================================== */

describe('formatKeybind', () => {
  it('formats KeyboardEvent codes into compact labels', () => {
    expect(formatKeybind('KeyS')).toBe('S');
    expect(formatKeybind('KeyQ')).toBe('Q');
    expect(formatKeybind('KeyW')).toBe('W');
    expect(formatKeybind('KeyE')).toBe('E');
    expect(formatKeybind('KeyR')).toBe('R');
    expect(formatKeybind('KeyF')).toBe('F');
    expect(formatKeybind('KeyC')).toBe('C');
    expect(formatKeybind('Space')).toBe('SPACE');
    expect(formatKeybind('Enter')).toBe('ENTER');
    expect(formatKeybind('Escape')).toBe('ESC');
    expect(formatKeybind('ArrowUp')).toBe('↑');
    expect(formatKeybind('ArrowLeft')).toBe('←');
    expect(formatKeybind('ShiftLeft')).toBe('L-SHIFT');
    expect(formatKeybind('ShiftRight')).toBe('R-SHIFT');
    expect(formatKeybind('ControlLeft')).toBe('L-CTRL');
    expect(formatKeybind('Digit4')).toBe('4');
    expect(formatKeybind('Numpad7')).toBe('NUM 7');
    expect(formatKeybind('F2')).toBe('F2');
    expect(formatKeybind('Mouse0')).toBe('MOUSE 0');
    expect(formatKeybind('')).toBe('—');
  });
});

describe('screenToWorld', () => {
  it('maps viewport center to camera position and applies screen offsets', () => {
    const camera = { x: 500, y: 400, locked: false, shake: 0 };

    expect(screenToWorld({ x: 640, y: 360 }, camera, 1280, 720)).toEqual({ x: 500, y: 400 });
    expect(screenToWorld({ x: 740, y: 560 }, camera, 1280, 720)).toEqual({ x: 600, y: 600 });
    expect(screenToWorld({ x: 0, y: 0 }, camera, 1280, 720)).toEqual({ x: -140, y: 40 });
    expect(screenToWorld({ x: 400, y: 300 }, camera, 800, 600)).toEqual({ x: 500, y: 400 });
  });
});

describe('updateCamera', () => {
  const arenaW = 2200;
  const arenaH = 1400;
  const viewW = 1280;
  const viewH = 720;

  function settingsWith(overrides: Partial<MouseSettings>): MouseSettings {
    return { ...defaults(), ...overrides };
  }

  it('follows the player when camera is locked', () => {
    const camera = { x: 500, y: 400, locked: false, shake: 0 };
    const settings = settingsWith({ cameraLocked: true });

    updateCamera(
      camera,
      { x: 1000, y: 800 },
      { x: 640, y: 360 },
      viewW,
      viewH,
      settings,
      false,
      1 / 60,
      arenaW,
      arenaH,
    );

    expect(camera.locked).toBe(true);
    expect(camera.x).toBeGreaterThan(500);
    expect(camera.x).toBeLessThan(1000);
    expect(camera.y).toBeGreaterThan(400);
    expect(camera.y).toBeLessThan(800);

    for (let i = 0; i < 180; i++) {
      updateCamera(
        camera,
        { x: 1000, y: 800 },
        { x: 640, y: 360 },
        viewW,
        viewH,
        settings,
        false,
        1 / 60,
        arenaW,
        arenaH,
      );
    }
    expect(camera.x).toBeCloseTo(1000, 2);
    expect(camera.y).toBeCloseTo(800, 2);
  });

  it('edge-pans in every direction when unlocked, scaled by cameraMoveSpeed', () => {
    const dt = 1 / 60;
    const settings = settingsWith({ cameraLocked: false, cameraMoveSpeed: 1 });
    const expected = 1 * 820 * dt;

    // Left edge
    let cam = { x: 1000, y: 700, locked: false, shake: 0 };
    updateCamera(cam, { x: 1100, y: 700 }, { x: 0, y: 360 }, viewW, viewH, settings, false, dt, arenaW, arenaH);
    expect(cam.locked).toBe(false);
    expect(cam.x).toBeCloseTo(1000 - expected, 5);
    expect(cam.y).toBeCloseTo(700, 5);

    // Right edge
    cam = { x: 1000, y: 700, locked: false, shake: 0 };
    updateCamera(cam, { x: 1100, y: 700 }, { x: 1279, y: 360 }, viewW, viewH, settings, false, dt, arenaW, arenaH);
    expect(cam.x).toBeCloseTo(1000 + expected, 5);
    expect(cam.y).toBeCloseTo(700, 5);

    // Top edge
    cam = { x: 1000, y: 700, locked: false, shake: 0 };
    updateCamera(cam, { x: 1100, y: 700 }, { x: 640, y: 0 }, viewW, viewH, settings, false, dt, arenaW, arenaH);
    expect(cam.x).toBeCloseTo(1000, 5);
    expect(cam.y).toBeCloseTo(700 - expected, 5);

    // Bottom edge
    cam = { x: 1000, y: 700, locked: false, shake: 0 };
    updateCamera(cam, { x: 1100, y: 700 }, { x: 640, y: 719 }, viewW, viewH, settings, false, dt, arenaW, arenaH);
    expect(cam.x).toBeCloseTo(1000, 5);
    expect(cam.y).toBeCloseTo(700 + expected, 5);

    // Scaled by cameraMoveSpeed
    const fastSettings = settingsWith({ cameraLocked: false, cameraMoveSpeed: 2 });
    cam = { x: 1000, y: 700, locked: false, shake: 0 };
    updateCamera(cam, { x: 1100, y: 700 }, { x: 1279, y: 360 }, viewW, viewH, fastSettings, false, dt, arenaW, arenaH);
    expect(cam.x).toBeCloseTo(1000 + 2 * 820 * dt, 5);

    // Center cursor does not pan.
    cam = { x: 1000, y: 700, locked: false, shake: 0 };
    updateCamera(cam, { x: 1100, y: 700 }, { x: 640, y: 360 }, viewW, viewH, settings, false, dt, arenaW, arenaH);
    expect(cam.x).toBe(1000);
    expect(cam.y).toBe(700);
  });

  it('recenters on the player while Spacebar (isCenterHeld) is held even when unlocked', () => {
    const camera = { x: 200, y: 200, locked: false, shake: 0 };
    const settings = settingsWith({ cameraLocked: false });
    const dt = 1 / 60;
    const alpha = 1 - Math.exp(-14 * dt);

    updateCamera(
      camera,
      { x: 1000, y: 800 },
      { x: 1279, y: 719 },
      viewW,
      viewH,
      settings,
      true,
      dt,
      arenaW,
      arenaH,
    );

    expect(camera.locked).toBe(false);
    expect(camera.x).toBeCloseTo(200 + (1000 - 200) * alpha, 5);
    expect(camera.y).toBeCloseTo(200 + (800 - 200) * alpha, 5);

    for (let i = 0; i < 180; i++) {
      updateCamera(
        camera,
        { x: 1000, y: 800 },
        { x: 1279, y: 719 },
        viewW,
        viewH,
        settings,
        true,
        dt,
        arenaW,
        arenaH,
      );
    }
    expect(camera.x).toBeCloseTo(1000, 2);
    expect(camera.y).toBeCloseTo(800, 2);
  });

  it('decays camera shake', () => {
    const camera = { x: 1000, y: 700, locked: false, shake: 10 };
    const settings = settingsWith({ cameraLocked: false });

    updateCamera(camera, { x: 1000, y: 700 }, { x: 640, y: 360 }, viewW, viewH, settings, false, 0.1, arenaW, arenaH);
    expect(camera.shake).toBeCloseTo(10 - 38 * 0.1, 5);

    updateCamera(camera, { x: 1000, y: 700 }, { x: 640, y: 360 }, viewW, viewH, settings, false, 1, arenaW, arenaH);
    expect(camera.shake).toBe(0);
  });

  it('clamps camera inside arena bounds during edge panning', () => {
    const camera = { x: 110, y: 110, locked: false, shake: 0 };
    const settings = settingsWith({ cameraLocked: false, cameraMoveSpeed: 2 });

    updateCamera(camera, { x: 1000, y: 700 }, { x: 0, y: 0 }, viewW, viewH, settings, false, 0.5, arenaW, arenaH);
    expect(camera.x).toBe(100);
    expect(camera.y).toBe(100);
  });
});
