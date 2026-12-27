/**
 * Qiyana Combo Trainer — mountable module entry point.
 *
 * Mounts a fully self-contained, leak-free instance of the trainer into a host
 * element. Nothing boots on import; call `mountQiyanaTrainer(container, options)`
 * and keep the returned instance to `destroy()` it later.
 *
 * Wires the pure 120 Hz simulation engine to the Canvas renderer, browser input
 * pipeline, procedural Web Audio SFX, HUD, diagnostics modal and settings panel:
 *  - Fixed-timestep accumulator at 1/120 s, scaled by Guided tempo (0.5x / 0.75x / 1.0x).
 *  - Feeds new SimEvents to SfxEngine and the HUD ticker.
 *  - Catches W_REJECTED / NO_TERRAIN_UNDER_CURSOR to trigger canvas red-X miss
 *    feedback (1.2 s) plus a toast with the exact miss distance.
 *  - Shows the post-attempt diagnostics report on status -> 'passed' | 'failed'.
 *  - Instant Tab retry (routed through InputManager), window resize, pause
 *    while the settings modal is open.
 *  - League camera controls (Y lock/free, hold Space to center, edge-pan, wheel
 *    zoom) and interactive bottom-right SR minimap (LMB pan / RMB move).
 */

import './ui/styles.css';
import { SIM_DT } from './sim/arena';
import { DRILL_COUNT } from './sim/drills';
import { QiyanaSimEngine } from './sim/engine';
import type {
  DrillMode,
  Element,
  InputCommand,
  SimEvent,
  SimState,
  Vec2,
} from './sim/types';
import { SfxEngine } from './audio/sfx';
import { InputManager } from './input/inputManager';
import { loadKeybinds, saveKeybinds } from './input/keybinds';
import type { KeybindConfig } from './input/keybinds';
import { CanvasRenderer } from './render/renderer';
import type { RenderOptions } from './render/renderer';
import { DiagnosticsModal } from './ui/diagnosticsModal';
import { Hud } from './ui/hud';
import { SettingsPanel } from './ui/settingsPanel';

// ---------------------------------------------------------------------------
// Public contract
// ---------------------------------------------------------------------------

export interface QiyanaMountOptions {
  onBack?: () => void;
}

export interface QiyanaTrainerInstance {
  destroy(): void;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STEP_SECONDS = SIM_DT; // 1/120 s
const MAX_STEPS_PER_FRAME = 16;
const MISS_FEEDBACK_MS = 1200;
const RETRY_DEBOUNCE_MS = 40;
const MUTE_STORAGE_KEY = 'qiyana-combo-trainer.muted';
const ROOT_CLASS = 'qiyana-trainer-root';

type AimIndicator = { action: 'Q' | 'W' | 'E' | 'R'; cursorWorld: Vec2 };

interface TerrainMissFeedback {
  cursorWorld: Vec2;
  nearestPoint: Vec2;
  missDistance: number;
  label: string;
  expiresAtMs: number;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function randomSeed(): number {
  const value = Math.floor(Math.random() * 0xffffffff);
  return value >>> 0 || 1;
}

function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    /* storage unavailable — ignore */
  }
}

function asVec2(value: unknown): Vec2 | null {
  if (value && typeof value === 'object') {
    const candidate = value as { x?: unknown; y?: unknown };
    if (typeof candidate.x === 'number' && typeof candidate.y === 'number') {
      return { x: candidate.x, y: candidate.y };
    }
  }
  return null;
}

function asElement(value: unknown): Element | null {
  if (value === 'rock' || value === 'ice' || value === 'grass' || value === 'none') {
    return value;
  }
  return null;
}

function elementFromZoneId(zoneId: string): Element | null {
  if (!zoneId) return null;
  if (zoneId.startsWith('wall') || zoneId.startsWith('turret')) return 'rock';
  if (zoneId.startsWith('river')) return 'ice';
  if (zoneId.startsWith('bush')) return 'grass';
  return null;
}

function terrainLabelFor(element: Element | null, zoneId: string): string {
  if (zoneId.startsWith('turret') || zoneId.startsWith('wall')) return 'Rock Wall';
  if (zoneId.startsWith('river')) return 'River (Ice)';
  if (zoneId.startsWith('bush')) return 'Brush (Grass)';
  switch (element) {
    case 'rock':
      return 'Rock Wall';
    case 'ice':
      return 'River (Ice)';
    case 'grass':
      return 'Brush (Grass)';
    default:
      return 'terrain';
  }
}

// ---------------------------------------------------------------------------
// Mount
// ---------------------------------------------------------------------------

export function mountQiyanaTrainer(
  container: HTMLElement,
  options?: QiyanaMountOptions,
): QiyanaTrainerInstance {
  // Remove any previous content and attach the scoped root class.
  container.replaceChildren();
  container.classList.add(ROOT_CLASS);

  const canvas = document.createElement('canvas');
  canvas.id = 'arena-canvas';
  container.appendChild(canvas);

  const uiLayer = document.createElement('div');
  uiLayer.className = 'ui-layer';
  container.appendChild(uiLayer);

  const listenerController = new AbortController();
  const { signal } = listenerController;

  let destroyed = false;
  let rafId = 0;

  // -------------------------------------------------------------------------
  // Core services
  // -------------------------------------------------------------------------

  const engine = new QiyanaSimEngine({ drillId: 1, mode: 'guided', seed: randomSeed() });
  const renderer = new CanvasRenderer(canvas);
  const sfx = new SfxEngine();

  let keybinds: KeybindConfig = loadKeybinds();
  let currentMode: DrillMode = 'guided';
  let lastDrillId = 1;
  let tempo = 1;
  let ghostHintsEnabled = true;
  let muted = loadMuted();
  sfx.setMuted(muted);

  let aimIndicator: AimIndicator | null = null;
  let activeIndicator: 'Q' | 'W' | 'E' | 'R' | null = null;
  let terrainMissFeedback: TerrainMissFeedback | null = null;
  let lastPointerClient: { x: number; y: number } | null = null;

  let processedEventCount = 0;
  let lastStateRef: SimState | null = null;
  let lastStatus: SimState['status'] = 'idle';
  let settingsOpen = false;
  let accumulator = 0;
  let lastFrame = performance.now();
  let lastRetryAt = -Infinity;

  // -------------------------------------------------------------------------
  // UI components
  // -------------------------------------------------------------------------

  const hud = new Hud(uiLayer, {
    onDrillSelect: (drillId) => {
      if (drillId === null) {
        enterSandbox();
      } else {
        selectDrill(drillId);
      }
    },
    onModeSelect: (mode) => setMode(mode),
    onTempoSelect: (value) => setTempo(value),
    onGhostHintsToggle: (enabled) => {
      ghostHintsEnabled = enabled;
      hud.setGhostHints(enabled);
    },
    onToggleCameraLock: () => {
      const mode = renderer.camera.toggleLock();
      hud.setCameraMode(mode);
    },
    onToggleTurretRanges: () => {
      updateKeybinds({ ...keybinds, showTurretRanges: !keybinds.showTurretRanges });
    },
    onBootsTierChange: (tier) => {
      engine.setBootsTier(tier);
      hud.setBootsTier(tier);
      settings.refresh();
    },
    onMuteToggle: (nextMuted) => setMuted(nextMuted),
    onOpenSettings: () => settings.open(),
    onRetry: () => requestRetry(),
  });

  // Optional RiftDodge back button, injected into the top-left of the HUD topbar.
  if (options?.onBack) {
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'qiyana-back-btn';
    backBtn.textContent = '← RiftDodge';
    backBtn.title = 'Back to RiftDodge';
    backBtn.setAttribute('aria-label', 'Back to RiftDodge');
    const handleBack = (e: MouseEvent): void => {
      e.preventDefault();
      e.stopPropagation();
      options.onBack?.();
    };
    const stopPointer = (e: Event): void => {
      e.stopPropagation();
    };
    backBtn.addEventListener('pointerdown', stopPointer, { signal });
    backBtn.addEventListener('mousedown', stopPointer, { signal });
    backBtn.addEventListener('click', handleBack, { signal });
    const topbar = uiLayer.querySelector('.topbar');
    if (topbar) {
      topbar.insertBefore(backBtn, topbar.firstChild);
    } else {
      uiLayer.appendChild(backBtn);
    }
  }

  const diagnostics = new DiagnosticsModal(container, {
    onRetry: () => requestRetry(),
    onNextDrill: () => {
      if (currentMode === 'sandbox') return;
      const nextId = lastDrillId >= DRILL_COUNT ? 1 : lastDrillId + 1;
      selectDrill(nextId);
    },
    onClose: () => diagnostics.hide(),
  });

  const settings = new SettingsPanel({
    container,
    getKeybinds: () => keybinds,
    onKeybindsChange: (cfg) => updateKeybinds(cfg),
    getBootsTier: () => engine.getBootsTier(),
    onBootsTierChange: (tier) => {
      engine.setBootsTier(tier);
      hud.setBootsTier(tier);
    },
    onOpenChange: (open) => {
      if (destroyed) return;
      settingsOpen = open;
      inputManager.setEnabled(!open);
      if (open) {
        aimIndicator = null;
        activeIndicator = null;
      } else {
        accumulator = 0;
        lastFrame = performance.now();
      }
    },
  });

  const inputManager = new InputManager(canvas, keybinds, {
    screenToWorld: (clientX, clientY) => renderer.screenToWorld(clientX, clientY),
    onCommand: (cmd) => handleCommand(cmd),
    onCursorMove: (world) => {
      engine.recordCursor({ x: world.x, y: world.y });
    },
    onRetry: () => requestRetry(),
    onAimIndicatorChange: (indicator) => {
      aimIndicator = indicator ? { action: indicator.action, cursorWorld: { ...indicator.cursorWorld } } : null;
      activeIndicator = indicator ? indicator.action : null;
    },
    onIndicatorChange: (ability) => {
      activeIndicator = ability;
    },
    onSpaceCameraChange: (held) => renderer.camera.setSpaceHeld(held),
    onToggleCameraLock: () => {
      const mode = renderer.camera.toggleLock();
      hud.setCameraMode(mode);
    },
    onZoomWheel: (deltaY) => renderer.camera.adjustZoom(deltaY),
    onPointerClientMove: (clientX, clientY) => {
      lastPointerClient = { x: clientX, y: clientY };
    },
    minimapHitTest: (clientX, clientY) => renderer.minimapHitTest(clientX, clientY),
    onMinimapPan: (clientX, clientY) => {
      const world = renderer.minimapClientToWorld(clientX, clientY);
      if (!world) return;
      renderer.camera.setMode('free');
      renderer.camera.centerOn(world);
      hud.setCameraMode('free');
    },
    onMinimapMoveCommand: (clientX, clientY) => {
      const world = renderer.minimapClientToWorld(clientX, clientY);
      if (!world) return;
      handleCommand({ action: 'move', cursor: world, timeMs: engine.state.timeMs });
    },
  });

  // -------------------------------------------------------------------------
  // State transitions
  // -------------------------------------------------------------------------

  function getEffectiveTempo(): number {
    return currentMode === 'guided' ? tempo : 1;
  }

  function updateKeybinds(next: KeybindConfig): void {
    keybinds = next;
    saveKeybinds(next);
    inputManager.setKeybinds(next);
    hud.setKeybinds(next);
    hud.setTurretRanges(next.showTurretRanges);
  }

  function applyModeChrome(): void {
    hud.setMode(currentMode);
    hud.setTempo(getEffectiveTempo());
    hud.setGhostHints(ghostHintsEnabled);
    hud.setMuted(muted);
    hud.setKeybinds(keybinds);
    hud.setTurretRanges(keybinds.showTurretRanges);
    hud.setDrill(engine.getDrill());
    hud.setSelectedDrill(currentMode === 'sandbox' ? null : lastDrillId);
    accumulator = 0;
    lastFrame = performance.now();
  }

  function syncAttemptUiAfterLoad(): void {
    diagnostics.hide();
    hud.clearTicker();
    terrainMissFeedback = null;
    aimIndicator = null;
    activeIndicator = null;
    processedEventCount = 0;
    lastStateRef = engine.state;
    lastStatus = engine.state.status;
    accumulator = 0;
    lastFrame = performance.now();

    // Auto-frame the 1:1 SR camera on every drill / sandbox load and retry.
    const currentDrillId = currentMode === 'sandbox' ? null : lastDrillId;
    renderer.camera.setMode('locked');
    renderer.camera.frameDrill(
      currentDrillId,
      engine.state.qiyana.pos,
      engine.state.dummy?.pos ?? null,
    );
    hud.setCameraMode('locked');
    hud.setTurretRanges(keybinds.showTurretRanges);
    hud.setBootsTier(engine.state.qiyana.bootsTier);

    hud.setDrill(engine.getDrill());
    hud.setSelectedDrill(currentMode === 'sandbox' ? null : lastDrillId);
    hud.update(engine.state, engine.tracker);
  }

  function selectDrill(drillId: number): void {
    const clamped = Math.max(1, Math.min(DRILL_COUNT, Math.round(drillId)));
    lastDrillId = clamped;
    if (currentMode === 'sandbox') currentMode = 'guided';
    engine.reset(clamped, currentMode, randomSeed());
    applyModeChrome();
    syncAttemptUiAfterLoad();
  }

  function enterSandbox(): void {
    const wasSandbox = currentMode === 'sandbox';
    currentMode = 'sandbox';
    if (!wasSandbox) {
      engine.setMode('sandbox');
    } else {
      engine.reset();
    }
    applyModeChrome();
    syncAttemptUiAfterLoad();
  }

  function setMode(mode: DrillMode): void {
    if (mode === 'sandbox') {
      enterSandbox();
      return;
    }
    currentMode = mode;
    engine.reset(lastDrillId, mode, randomSeed());
    applyModeChrome();
    syncAttemptUiAfterLoad();
  }

  function setTempo(value: number): void {
    if (currentMode !== 'guided') return;
    tempo = value === 0.5 || value === 0.75 ? value : 1;
    hud.setTempo(tempo);
  }

  function setMuted(nextMuted: boolean): void {
    muted = nextMuted;
    sfx.setMuted(muted);
    saveMuted(muted);
    hud.setMuted(muted);
  }

  function requestRetry(): void {
    if (settingsOpen) return;
    const now = performance.now();
    if (now - lastRetryAt < RETRY_DEBOUNCE_MS) return;
    lastRetryAt = now;

    // Cancel any held Quick-Cast-with-Indicator preview across the reset.
    inputManager.setEnabled(false);
    inputManager.setEnabled(true);

    if (currentMode === 'sandbox') {
      engine.reset();
    } else {
      engine.reset(lastDrillId, currentMode, randomSeed());
    }
    syncAttemptUiAfterLoad();
  }

  // -------------------------------------------------------------------------
  // Input commands
  // -------------------------------------------------------------------------

  function handleCommand(cmd: InputCommand): void {
    if (settingsOpen) return;
    if (cmd.action === 'retry') {
      requestRetry();
      return;
    }
    if (engine.state.status !== 'running') return;
    const simTimeMs = engine.state.timeMs;
    engine.enqueueCommand({
      action: cmd.action,
      cursor: { x: cmd.cursor.x, y: cmd.cursor.y },
      timeMs: simTimeMs,
    });
    hud.pushAction(cmd.action, simTimeMs);
  }

  // -------------------------------------------------------------------------
  // Sim event processing
  // -------------------------------------------------------------------------

  function handleWRejected(ev: SimEvent): void {
    const data = ev.data ?? {};
    const reason = typeof data.reason === 'string' ? data.reason : 'NO_TERRAIN_UNDER_CURSOR';
    const cursorWorld =
      asVec2(data.cursor) ?? asVec2(ev.pos) ?? { ...engine.state.cursor };
    const nearestPoint = asVec2(data.nearestBoundaryPoint) ?? { ...cursorWorld };
    const nearestZoneId = typeof data.nearestZoneId === 'string' ? data.nearestZoneId : '';
    const nearestElement =
      asElement(data.nearestTerrain) ?? elementFromZoneId(nearestZoneId);
    const labelTerrain = terrainLabelFor(nearestElement, nearestZoneId);

    let missDistance = 0;
    let feedbackLabel: string;
    let toastMessage: string;

    if (reason === 'NO_TERRAIN_UNDER_CURSOR') {
      missDistance = Math.max(
        0,
        Number(data.missDistance ?? data.missDistanceU ?? 0) || 0,
      );
      const rounded = Math.round(missDistance);
      feedbackLabel = `W MISSED ${labelTerrain.toUpperCase()} BY ${rounded}u`;
      toastMessage = `W missed ${labelTerrain} by ${rounded}u — cursor landed on neutral lane floor!`;
    } else {
      const outOfRange = Math.round(Number(data.distanceU ?? data.missDistanceU ?? 0) || 0);
      feedbackLabel = `TERRAIN OUT OF RANGE (${outOfRange}u)`;
      toastMessage = `W targeted ${labelTerrain} ${outOfRange}u away — max grab range is 1100u!`;
    }

    terrainMissFeedback = {
      cursorWorld: { ...cursorWorld },
      nearestPoint: { ...nearestPoint },
      missDistance,
      label: feedbackLabel,
      expiresAtMs: engine.state.timeMs + MISS_FEEDBACK_MS,
    };

    hud.showToast(toastMessage, 'error', 2200);
  }

  function processNewEvents(): void {
    const state = engine.state;
    if (state !== lastStateRef) {
      lastStateRef = state;
      processedEventCount = 0;
    }
    const events = state.events;
    if (events.length < processedEventCount) processedEventCount = 0;
    if (events.length === processedEventCount) return;

    const fresh = events.slice(processedEventCount);
    processedEventCount = events.length;

    const sfxEvents: SimEvent[] = [];
    for (const ev of fresh) {
      hud.pushEvent(ev);
      if (ev.type === 'W_REJECTED') {
        handleWRejected(ev);
        sfx.playTerrainMiss();
      } else {
        sfxEvents.push(ev);
      }
    }
    if (sfxEvents.length > 0) sfx.playForEvents(sfxEvents);
  }

  function checkAttemptEnd(): void {
    const state = engine.state;
    const status = state.status;
    if (status === lastStatus) return;
    const previous = lastStatus;
    lastStatus = status;

    if (previous === 'passed' || previous === 'failed') return;
    if (status !== 'passed' && status !== 'failed') return;
    if (state.mode === 'sandbox') return;

    const report = engine.getReport();
    if (!report) return;

    diagnostics.show(report, { inputLog: state.inputLog.slice() });
    aimIndicator = null;
    activeIndicator = null;

    if (status === 'passed') {
      sfx.playDrillPass(report.grade);
    }
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  function render(): void {
    const state = engine.state;
    if (terrainMissFeedback && state.timeMs >= terrainMissFeedback.expiresAtMs) {
      terrainMissFeedback = null;
    }

    const renderOptions: RenderOptions = {
      showGhostHints: state.mode === 'guided' && ghostHintsEnabled,
      showMouseTrail: true,
      showTurretRanges: keybinds.showTurretRanges,
      indicatorAbility: activeIndicator,
      aimIndicator: aimIndicator
        ? { action: aimIndicator.action, cursorWorld: aimIndicator.cursorWorld }
        : null,
      terrainMissFeedback: terrainMissFeedback ? { ...terrainMissFeedback } : null,
    };

    renderer.render(state, renderOptions);
  }

  // -------------------------------------------------------------------------
  // Main loop (fixed 1/120 s accumulator)
  // -------------------------------------------------------------------------

  function frame(now: number): void {
    if (destroyed) return;
    rafId = requestAnimationFrame(frame);

    let dt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.25) dt = 0.25;

    if (!settingsOpen) {
      accumulator += dt * getEffectiveTempo();
      let steps = 0;
      while (accumulator >= STEP_SECONDS && steps < MAX_STEPS_PER_FRAME) {
        engine.step(STEP_SECONDS);
        accumulator -= STEP_SECONDS;
        steps += 1;
        const status = engine.state.status;
        if (status === 'passed' || status === 'failed') {
          accumulator = 0;
          break;
        }
      }
      if (steps >= MAX_STEPS_PER_FRAME) accumulator = 0;

      processNewEvents();
      checkAttemptEnd();
    }

    const isModalOpen = settingsOpen || diagnostics.isOpen();
    const isPointerOverMinimap =
      !isModalOpen &&
      lastPointerClient !== null &&
      renderer.minimapHitTest(lastPointerClient.x, lastPointerClient.y);
    renderer.camera.update(
      dt,
      engine.state.qiyana.pos,
      lastPointerClient,
      keybinds.edgePanSpeed,
      isModalOpen || isPointerOverMinimap,
    );

    render();
    hud.update(engine.state, engine.tracker);
  }

  // -------------------------------------------------------------------------
  // Global listeners (aborted on destroy)
  // -------------------------------------------------------------------------

  window.addEventListener(
    'resize',
    () => {
      if (destroyed) return;
      renderer.resize();
    },
    { signal },
  );

  canvas.addEventListener(
    'pointerleave',
    () => {
      lastPointerClient = null;
    },
    { signal },
  );

  // Settings hotkey: Esc / P opens settings; the settings panel owns keys while open.
  window.addEventListener(
    'keydown',
    (e) => {
      if (destroyed) return;
      if (settingsOpen) return;
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }
      if (e.code === 'KeyP' || e.code === 'Escape') {
        e.preventDefault();
        settings.open();
      }
    },
    { signal },
  );

  document.addEventListener(
    'visibilitychange',
    () => {
      if (destroyed) return;
      lastFrame = performance.now();
      accumulator = 0;
    },
    { signal },
  );

  // -------------------------------------------------------------------------
  // Start
  // -------------------------------------------------------------------------

  renderer.resize();
  applyModeChrome();
  syncAttemptUiAfterLoad();
  rafId = requestAnimationFrame(frame);

  // -------------------------------------------------------------------------
  // Teardown
  // -------------------------------------------------------------------------

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;

    cancelAnimationFrame(rafId);
    lastPointerClient = null;
    activeIndicator = null;

    // Remove every listener registered during boot (window/document/back button).
    listenerController.abort();

    // Tear down UI modals first (settings.close may touch input manager).
    settings.destroy();
    diagnostics.destroy();
    hud.destroy();

    inputManager.destroy();
    renderer.dispose();
    sfx.dispose();

    container.replaceChildren();
    container.classList.remove(ROOT_CLASS);
  }

  return { destroy };
}
