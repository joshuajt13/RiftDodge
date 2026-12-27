import { useCallback, useEffect, useRef, useState } from 'react';
import { applyCommand, createGameState, drainEvents, stepSimulation } from './engine';
import { InputController, updateCamera, formatKeybind } from './input/controller';
import { SfxEngine } from './audio/sfx';
import { VfxSystem, renderGameFrame } from './render';
import {
  loadHighScores,
  loadSettings,
  recordHighScore,
  resetSettings,
  saveSettings,
  getBestScore,
} from './settings/storage';
import {
  DEFAULT_DIFFICULTY,
  DEFAULT_GAME_MODE,
  TICK_DT,
  getRankForScore,
  type DifficultyId,
  type GameModeId,
  type GameState,
  type HighScoreEntry,
  type MouseSettings,
} from './types/game';
import { MainMenu } from './components/MainMenu';
import { Hud } from './components/Hud';
import { SettingsDrawer } from './components/SettingsDrawer';
import { GameOverModal } from './components/GameOverModal';
import { QiyanaTrainerView } from './components/QiyanaTrainerView';

export type ActiveApp = 'riftdodge' | 'qiyana';

/** Resolve the active app from a URL hash. `#qiyana` opens the trainer; anything else opens RiftDodge. */
export function resolveAppFromHash(hash: string): ActiveApp {
  const normalized = hash.replace(/^#/, '').trim().toLowerCase();
  return normalized === 'qiyana' ? 'qiyana' : 'riftdodge';
}

/** Canonical URL hash for each app entry point. */
export function appToHash(app: ActiveApp): string {
  return app === 'qiyana' ? '#qiyana' : '#riftdodge';
}

function makeMenuState(mode: GameModeId, difficulty: DifficultyId): GameState {
  const s = createGameState(mode, difficulty);
  s.phase = 'menu';
  return s;
}

interface RiftDodgeAppProps {
  onOpenQiyana: () => void;
}

function RiftDodgeApp({ onOpenQiyana }: RiftDodgeAppProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [settings, setSettings] = useState<MouseSettings>(() => loadSettings());
  const [highScores, setHighScores] = useState<HighScoreEntry[]>(() => loadHighScores());
  const [mode, setMode] = useState<GameModeId>(DEFAULT_GAME_MODE);
  const [difficulty, setDifficulty] = useState<DifficultyId>(DEFAULT_DIFFICULTY);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isNewBest, setIsNewBest] = useState(false);
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [, setHudTick] = useState(0);

  const stateRef = useRef<GameState>(null as unknown as GameState);
  if (stateRef.current === null) stateRef.current = makeMenuState(DEFAULT_GAME_MODE, DEFAULT_DIFFICULTY);
  const settingsRef = useRef(settings);
  const settingsOpenRef = useRef(false);
  const selRef = useRef({ mode, difficulty });
  const vfxRef = useRef<VfxSystem>(null as unknown as VfxSystem);
  if (vfxRef.current === null) vfxRef.current = new VfxSystem();
  const sfxRef = useRef<SfxEngine>(null as unknown as SfxEngine);
  if (sfxRef.current === null) sfxRef.current = new SfxEngine({ volume: settings.sfxVolume, muted: settings.sfxMuted });
  const inputRef = useRef<InputController | null>(null);
  const viewportRef = useRef({ width: window.innerWidth, height: window.innerHeight });
  const syncRef = useRef<() => void>(() => undefined);

  settingsRef.current = settings;
  settingsOpenRef.current = settingsOpen;
  selRef.current = { mode, difficulty };

  const bump = useCallback(() => setHudTick((n) => n + 1), []);

  const exitLock = useCallback(() => {
    try {
      document.exitPointerLock?.();
    } catch {
      /* ignore */
    }
  }, []);

  const startRun = useCallback(
    (m?: GameModeId, d?: DifficultyId) => {
      const sel = selRef.current;
      const next = createGameState(m ?? sel.mode, d ?? sel.difficulty);
      next.zeroCooldowns = settingsRef.current.zeroCooldowns;
      stateRef.current = next;
      vfxRef.current.clear();
      next.camera.x = next.player.pos.x;
      next.camera.y = next.player.pos.y;
      inputRef.current?.setCamera(next.camera);
      setIsNewBest(false);
      setSettingsOpen(false);
      settingsOpenRef.current = false;
      sfxRef.current.unlock();
      bump();
    },
    [bump],
  );

  const returnToMenu = useCallback(() => {
    const sel = selRef.current;
    const next = makeMenuState(sel.mode, sel.difficulty);
    stateRef.current = next;
    vfxRef.current.clear();
    inputRef.current?.setCamera(next.camera);
    setSettingsOpen(false);
    setIsNewBest(false);
    exitLock();
    bump();
  }, [bump, exitLock]);

  const togglePause = useCallback(() => {
    if (settingsOpenRef.current) {
      setSettingsOpen(false);
      return;
    }
    const s = stateRef.current;
    if (s.phase === 'playing') {
      s.phase = 'paused';
      exitLock();
    } else if (s.phase === 'paused') {
      s.phase = 'playing';
    } else return;
    bump();
  }, [bump, exitLock]);

  const quickRestart = useCallback(() => {
    const p = stateRef.current.phase;
    if (p === 'playing' || p === 'paused' || p === 'gameover') {
      const s = stateRef.current;
      startRun(s.mode, s.difficulty);
    }
  }, [startRun]);

  const openSettings = useCallback(() => {
    setSettingsOpen(true);
    exitLock();
  }, [exitLock]);

  const persistSettings = useCallback((next: MouseSettings) => {
    setSettings(next);
    settingsRef.current = next;
    saveSettings(next);
  }, []);

  // Selection changes on the menu refresh the backdrop state.
  useEffect(() => {
    if (stateRef.current.phase === 'menu') {
      stateRef.current = makeMenuState(mode, difficulty);
      inputRef.current?.setCamera(stateRef.current.camera);
      bump();
    }
  }, [mode, difficulty, bump]);

  // Input controller + resize + game loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      viewportRef.current = { width: w, height: h };
      inputRef.current?.setViewport(w, h);
    };
    resize();
    window.addEventListener('resize', resize);

    const input = new InputController({
      canvas,
      settings: settingsRef.current,
      camera: stateRef.current.camera,
      viewport: viewportRef.current,
      window,
      document,
      getCamera: () => stateRef.current.camera,
      getViewport: () => viewportRef.current,
      onCommand: (cmd) => {
        sfxRef.current.unlock();
        if (stateRef.current.phase === 'playing' && !settingsOpenRef.current) {
          applyCommand(stateRef.current, cmd);
        }
      },
      onToggleCameraLock: () => {
        persistSettings({ ...settingsRef.current, cameraLocked: !settingsRef.current.cameraLocked });
      },
      onQuickRestart: quickRestart,
      onTogglePause: togglePause,
    });
    inputRef.current = input;
    input.setViewport(viewportRef.current.width, viewportRef.current.height);

    const onLockChange = () => setIsPointerLocked(document.pointerLockElement === canvas);
    document.addEventListener('pointerlockchange', onLockChange);

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let lastHud = 0;
    let lastPhase = stateRef.current.phase;
    const t0 = last;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const state = stateRef.current;
      const st = settingsRef.current;
      const open = settingsOpenRef.current;

      if (state.phase === 'playing' && !open) {
        acc += dt;
        while (acc >= TICK_DT && state.phase === 'playing') {
          stepSimulation(state, TICK_DT);
          acc -= TICK_DT;
        }
      } else {
        acc = 0;
      }

      const events = drainEvents(state);
      if (events.length) {
        vfxRef.current.ingestEvents(events);
        sfxRef.current.playEvents(events);
      }
      vfxRef.current.update(dt);

      input.setPaused(state.phase !== 'playing' || open);
      const view = viewportRef.current;
      const cursor = input.cursorScreen;
      if (state.phase === 'menu') {
        state.camera.x = state.arenaWidth / 2 + Math.cos((now - t0) / 9000) * 260;
        state.camera.y = state.arenaHeight / 2 + Math.sin((now - t0) / 7000) * 160;
      } else {
        updateCamera(
          state.camera,
          state.player.pos,
          cursor,
          view.width,
          view.height,
          st,
          input.isCenterCameraHeld,
          dt,
          state.arenaWidth,
          state.arenaHeight,
        );
      }

      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderGameFrame(ctx, state, vfxRef.current, st, cursor, view.width, view.height, (now - t0) / 1000);

      canvas.style.cursor = state.phase === 'playing' && !open ? 'none' : 'default';

      if (lastPhase === 'playing' && state.phase === 'gameover') {
        const score = state.stats.score;
        const res = recordHighScore({
          mode: state.mode,
          difficulty: state.difficulty,
          score: Math.round(score),
          executes: state.stats.executesLanded,
          date: new Date().toISOString(),
          rank: getRankForScore(score).name,
        });
        setHighScores(res.entries);
        setIsNewBest(res.isNewBest);
        document.exitPointerLock?.();
      }

      if (state.phase !== lastPhase || now - lastHud >= 50) {
        lastPhase = state.phase;
        lastHud = now;
        syncRef.current();
      }
    };
    syncRef.current = bump;
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('pointerlockchange', onLockChange);
      try {
        document.exitPointerLock?.();
      } catch {
        /* ignore */
      }
      input.destroy();
      inputRef.current = null;
    };
  }, [bump, persistSettings, quickRestart, togglePause]);

  // Keep controller + audio synced with settings.
  useEffect(() => {
    inputRef.current?.setSettings(settings);
    sfxRef.current.setConfig(settings.sfxVolume, settings.sfxMuted);
    applyCommand(stateRef.current, { type: 'set_zero_cooldowns', enabled: settings.zeroCooldowns });
  }, [settings]);

  // Debug hook for automated playtests.
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(w, '__RIFTDODGE__', {
      configurable: true,
      get: () => {
        const s = stateRef.current;
        return {
          phase: s.phase,
          mode: s.mode,
          playerPos: { x: s.player.pos.x, y: s.player.pos.y },
          playerVel: { x: s.player.vel.x, y: s.player.vel.y },
          isMoving: s.player.isMoving,
          isStopped: s.player.isStopped,
          currentSpeed: s.player.currentSpeed,
          baseSpeed: s.player.baseSpeed,
          qCharging: s.player.qCharging,
          hooksFired: s.stats.hooksFired,
          hooksLanded: s.stats.hooksLanded,
          wActiveTimer: s.player.wActiveTimer,
          echoesCount: s.echoes.length,
          executeZonesCount: s.executeZones.length,
          executesLanded: s.stats.executesLanded,
          rResetTimer: s.player.rResetTimer,
          score: s.stats.score,
          hp: s.player.hp,
          zeroCooldowns: s.zeroCooldowns,
          settings: settingsRef.current,
        };
      },
    });
    return () => {
      delete w.__RIFTDODGE__;
    };
  }, []);

  const state = stateRef.current;
  const phase = state.phase;

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: '#03050c' }}>
      <canvas
        ref={canvasRef}
        data-testid="arena-canvas"
        style={{
          position: 'absolute',
          inset: 0,
          display: 'block',
          cursor: phase === 'playing' && !settingsOpen ? 'none' : 'default',
        }}
      />
      {phase === 'menu' && (
        <MainMenu
          selectedMode={mode}
          selectedDifficulty={difficulty}
          highScores={highScores}
          settings={settings}
          onSelectMode={setMode}
          onSelectDifficulty={setDifficulty}
          onStart={() => startRun(mode, difficulty)}
          onOpenSettings={openSettings}
          onOpenQiyana={onOpenQiyana}
        />
      )}
      {phase !== 'menu' && (
        <Hud
          state={state}
          settings={settings}
          isPointerLocked={isPointerLocked}
          onOpenSettings={openSettings}
          onTogglePause={togglePause}
          onRestart={quickRestart}
          onReturnMenu={returnToMenu}
          onResetCooldowns={() => {
            applyCommand(stateRef.current, { type: 'reset_cooldowns' });
            bump();
          }}
          onToggleIncoming={() => {
            stateRef.current.incomingEnabled = !stateRef.current.incomingEnabled;
            bump();
          }}
          onToggleZeroCooldowns={() => {
            persistSettings({ ...settingsRef.current, zeroCooldowns: !settingsRef.current.zeroCooldowns });
          }}
        />
      )}
      {phase === 'gameover' && (
        <GameOverModal
          state={state}
          isNewBest={isNewBest}
          bestScore={getBestScore(state.mode, state.difficulty, highScores)}
          onRestart={quickRestart}
          onReturnMenu={returnToMenu}
          onOpenSettings={openSettings}
          restartKey={formatKeybind(settings.keybinds.quickRestart)}
        />
      )}
      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        onChange={persistSettings}
        onReset={() => persistSettings(resetSettings())}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}

export default function App() {
  const [activeApp, setActiveApp] = useState<ActiveApp>(() =>
    typeof window === 'undefined' ? 'riftdodge' : resolveAppFromHash(window.location.hash),
  );

  useEffect(() => {
    const onHashChange = () => {
      setActiveApp(resolveAppFromHash(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const switchApp = useCallback((next: ActiveApp) => {
    setActiveApp(next);
    const nextHash = appToHash(next);
    if (typeof window !== 'undefined' && window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, []);

  const openQiyana = useCallback(() => switchApp('qiyana'), [switchApp]);
  const backToRiftDodge = useCallback(() => switchApp('riftdodge'), [switchApp]);

  if (activeApp === 'qiyana') {
    return <QiyanaTrainerView onBack={backToRiftDodge} />;
  }

  return <RiftDodgeApp onOpenQiyana={openQiyana} />;
}
