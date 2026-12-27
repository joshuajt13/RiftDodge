/**
 * Canvas 2D frame orchestrator for the Qiyana Combo Trainer.
 *
 * Public contract consumed by `src/main.ts`:
 *   - `RenderOptions`
 *   - `CanvasRenderer` (`resize`, `screenToWorld`, `worldToScreen`, `render`,
 *     `minimapHitTest`, `minimapClientToWorld`, `getCameraMode`)
 */

import {
  distanceToZone,
  findZoneById,
  queryTerrainAtPoint,
} from '../sim/arena';
import type {
  DrillDef,
  DrillStepDef,
  Element,
  FlickArrow,
  GhostWaypoint,
  SimEvent,
  SimState,
  TerrainType,
  TerrainZone,
  Vec2,
} from '../sim/types';
import { ArenaRenderer } from './arenaRenderer';
import { Camera } from './camera';
import type { CameraMode } from './camera';
import { MinimapRenderer } from './minimapRenderer';
import type { CanvasClientRect } from './minimapRenderer';
import { VfxRenderer } from './vfxRenderer';

export type IndicatorAbility = 'Q' | 'W' | 'E' | 'R' | null;

export interface RenderOptions {
  showGhostHints: boolean;
  showMouseTrail: boolean;
  aimIndicator?: { action: 'Q' | 'W' | 'E' | 'R'; cursorWorld: Vec2 } | null;
  terrainMissFeedback?: {
    cursorWorld: Vec2;
    nearestPoint: Vec2;
    missDistance: number;
    label: string;
    expiresAtMs: number;
  } | null;
  showTurretRanges?: boolean;
  indicatorAbility?: IndicatorAbility;
}

export interface HoverInfo {
  showPreview: boolean;
  valid: boolean;
  zone: TerrainZone | null;
  element: TerrainType | null;
  dryFloor: boolean;
  wReady: boolean;
  expectsTerrain: boolean;
}

export interface GuidedInfo {
  active: boolean;
  activeStepId: string | null;
  activeStep: DrillStepDef | null;
  activeStepIndex: number;
  totalSteps: number;
  completedStepIds: string[];
  targetZone: TerrainZone | null;
  targetElement: Element | null;
  activeWaypoints: GhostWaypoint[];
  activeArrows: FlickArrow[];
  allArrows: FlickArrow[];
  reticle: { center: Vec2; radius: number } | null;
  promptIndex: number | null;
  promptTotal: number | null;
}

export interface RenderFrameInfo {
  timeMs: number;
  hover: HoverInfo;
  guided: GuidedInfo;
  showTurretRanges: boolean;
  indicatorAbility: IndicatorAbility;
}

/** Frame context passed to arena / VFX / minimap renderers. */
export type RenderFrameContext = RenderFrameInfo;

function emptyGuidedInfo(): GuidedInfo {
  return {
    active: false,
    activeStepId: null,
    activeStep: null,
    activeStepIndex: 0,
    totalSteps: 0,
    completedStepIds: [],
    targetZone: null,
    targetElement: null,
    activeWaypoints: [],
    activeArrows: [],
    allArrows: [],
    reticle: null,
    promptIndex: null,
    promptTotal: null,
  };
}

function nearestZoneToPoint(
  state: SimState,
  point: Vec2,
  element: Element | null | undefined,
): TerrainZone | null {
  let best: TerrainZone | null = null;
  let bestDist = Infinity;
  for (const zone of state.terrain) {
    if (element && element !== 'none' && zone.element !== element) continue;
    const d = distanceToZone(point, zone);
    if (d < bestDist) {
      bestDist = d;
      best = zone;
    }
  }
  return best;
}

function defaultZoneForElement(state: SimState, element: Element): TerrainZone | null {
  const preferredId =
    element === 'rock'
      ? 'wall_ne'
      : element === 'ice'
        ? 'river_nw'
        : element === 'grass'
          ? 'bush_nw'
          : null;
  if (preferredId) {
    const found = state.terrain.find((z) => z.id === preferredId);
    if (found) return found;
  }
  if (element === 'none') return null;
  return state.terrain.find((z) => z.element === element) ?? null;
}

function eventMatchesStep(ev: SimEvent, step: DrillStepDef): boolean {
  switch (step.action) {
    case 'E':
      return ev.type === 'E_START' || (ev.type === 'E_CAST' && ev.data?.['pendingWalk'] !== true);
    case 'Q': {
      if (ev.type !== 'Q_HIT') return false;
      if (step.element && step.element !== 'none' && ev.element !== step.element) return false;
      return true;
    }
    case 'W': {
      if (ev.type !== 'W_GRABBED') return false;
      if (step.element && step.element !== 'none' && ev.element !== step.element) return false;
      // `step.zoneId` is the suggested target for coaching arrows, not a strict
      // requirement — any valid terrain of the required element completes the step.
      return true;
    }
    case 'R':
      return ev.type === 'R_CAST';
    case 'AA':
      return ev.type === 'AA_DAMAGE';
    case 'F':
      return ev.type === 'FLASH_CAST';
    case 'D':
      return ev.type === 'IGNITE_CAST';
    case '1':
      return ev.type === 'HYDRA_CAST';
    // 'FLICK' is a continuous cursor motion hint with no discrete completion event;
    // it only appears as a trailing step (Drill 3) and keeps its arrow visible.
    case 'FLICK':
      return false;
    default:
      return false;
  }
}

/**
 * Infers which drill step is currently active by matching telemetry events in
 * order. `state.completedStepIds` is reserved by the sim contract but may be
 * empty during a live run, so the renderer reconstructs progress defensively.
 */
function computeStepProgress(
  drill: DrillDef,
  state: SimState,
): { completedStepIds: string[]; activeIndex: number } {
  const completed: string[] = [];
  let searchIdx = 0;
  for (let i = 0; i < drill.steps.length; i += 1) {
    const step = drill.steps[i];
    if (!step) break;
    // Ignite (`D`) is intentionally non-interrupting and accepted at any point
    // (e.g. Drill 10 opens E → Ignite → R), so match it anywhere in the log.
    const scanFrom = step.action === 'D' ? 0 : searchIdx;
    let foundIdx = -1;
    for (let j = scanFrom; j < state.events.length; j += 1) {
      const ev = state.events[j];
      if (!ev) continue;
      if (eventMatchesStep(ev, step)) {
        foundIdx = j;
        break;
      }
    }
    if (foundIdx < 0) break;
    completed.push(step.id);
    if (foundIdx >= searchIdx) searchIdx = foundIdx + 1;
  }
  return { completedStepIds: completed, activeIndex: completed.length };
}

function computeGuidedInfo(state: SimState): GuidedInfo {
  const drill = state.drill;
  if (!drill || state.mode !== 'guided') return emptyGuidedInfo();

  if (drill.id === 1 && state.prompt) {
    const prompt = state.prompt;
    const totalSteps = drill.steps.length;
    const idx = Math.max(0, Math.min(totalSteps, prompt.index));
    const completedStepIds = drill.steps.slice(0, idx).map((s) => s.id);
    const activeStep = idx < totalSteps ? (drill.steps[idx] ?? null) : null;
    const activeStepId = activeStep ? activeStep.id : null;

    let targetZone: TerrainZone | null = null;
    let targetElement: Element | null = null;
    if (prompt.index < prompt.total) {
      targetElement = prompt.element;
      const waypoint = drill.ghostWaypoints.find(
        (w) => w.stepId === activeStepId && w.kind === 'terrain' && w.element === prompt.element,
      );
      targetZone = waypoint
        ? nearestZoneToPoint(state, waypoint.pos, prompt.element)
        : defaultZoneForElement(state, prompt.element);
    }

    const activeWaypoints = activeStepId
      ? drill.ghostWaypoints.filter((w) => w.stepId === activeStepId)
      : [];
    const activeArrows = activeStepId
      ? drill.flickArrows.filter(
          (a) => a.stepId === activeStepId && (!a.element || a.element === prompt.element),
        )
      : [];

    return {
      active: true,
      activeStepId,
      activeStep,
      activeStepIndex: idx,
      totalSteps,
      completedStepIds,
      targetZone,
      targetElement,
      activeWaypoints,
      activeArrows,
      allArrows: drill.flickArrows,
      reticle: drill.reticle ?? null,
      promptIndex: prompt.index < prompt.total ? prompt.index + 1 : null,
      promptTotal: prompt.total,
    };
  }

  const { completedStepIds, activeIndex } = computeStepProgress(drill, state);
  const activeStep = activeIndex < drill.steps.length ? (drill.steps[activeIndex] ?? null) : null;
  const activeStepId = activeStep ? activeStep.id : null;
  const activeWaypoints = activeStepId
    ? drill.ghostWaypoints.filter((w) => w.stepId === activeStepId)
    : [];
  const activeArrows = activeStepId
    ? drill.flickArrows.filter((a) => a.stepId === activeStepId)
    : [];

  let targetZone: TerrainZone | null = null;
  let targetElement: Element | null = activeStep?.element ?? null;
  if (activeStep) {
    if (activeStep.zoneId) {
      targetZone = findZoneById(activeStep.zoneId) ?? null;
    }
    if (
      !targetZone &&
      activeStep.element &&
      activeStep.element !== 'none' &&
      (activeStep.action === 'W' || activeStep.action === 'R' || activeStep.action === 'FLICK')
    ) {
      const wp = drill.ghostWaypoints.find(
        (w) => w.stepId === activeStep.id && w.kind === 'terrain',
      );
      targetZone = wp
        ? nearestZoneToPoint(state, wp.pos, activeStep.element)
        : defaultZoneForElement(state, activeStep.element);
    }
    if (!targetElement && targetZone) targetElement = targetZone.element;
  }

  return {
    active: true,
    activeStepId,
    activeStep,
    activeStepIndex: activeIndex,
    totalSteps: drill.steps.length,
    completedStepIds,
    targetZone,
    targetElement,
    activeWaypoints,
    activeArrows,
    allArrows: drill.flickArrows,
    reticle: drill.reticle ?? null,
    promptIndex: null,
    promptTotal: null,
  };
}

function computeHover(
  state: SimState,
  options: RenderOptions,
  guided: GuidedInfo,
): HoverInfo {
  const showPreview = state.mode !== 'challenge';
  const champ = state.qiyana;
  const wReady = champ.cooldowns.w <= 1e-9 && !champ.wDash;
  const expectsTerrain =
    showPreview &&
    ((guided.activeStep !== null &&
      (guided.activeStep.action === 'W' ||
        guided.activeStep.action === 'R' ||
        guided.activeStep.action === 'FLICK')) ||
      (state.drill?.id === 1 &&
        state.prompt !== null &&
        state.prompt.index < state.prompt.total) ||
      state.mode === 'sandbox' ||
      options.aimIndicator?.action === 'W');

  if (!showPreview) {
    return {
      showPreview,
      valid: false,
      zone: null,
      element: null,
      dryFloor: false,
      wReady,
      expectsTerrain,
    };
  }

  const query = queryTerrainAtPoint(state.cursor, champ.pos, state.mode);
  if (query.ok && query.zone && query.element) {
    return {
      showPreview,
      valid: true,
      zone: query.zone,
      element: query.element,
      dryFloor: false,
      wReady,
      expectsTerrain,
    };
  }

  return {
    showPreview,
    valid: false,
    zone: null,
    element: null,
    dryFloor: !query.cursorStrictlyInside,
    wReady,
    expectsTerrain,
  };
}

export class CanvasRenderer {
  public readonly canvas: HTMLCanvasElement;
  public readonly camera: Camera;

  private readonly ctx: CanvasRenderingContext2D;
  private readonly arenaRenderer: ArenaRenderer;
  private readonly vfxRenderer: VfxRenderer;
  private readonly minimapRenderer: MinimapRenderer;
  private readonly handleResize: () => void;
  private resizeObserver: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('CanvasRenderer: 2D context unavailable');
    this.ctx = ctx;
    this.camera = new Camera(canvas);
    this.arenaRenderer = new ArenaRenderer();
    this.vfxRenderer = new VfxRenderer();
    this.minimapRenderer = new MinimapRenderer();

    this.handleResize = () => this.resize();
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', this.handleResize);
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
    }
  }

  public resize(): void {
    this.camera.resize();
  }

  public screenToWorld(clientX: number, clientY: number): Vec2 {
    return this.camera.screenToWorld(clientX, clientY);
  }

  public worldToScreen(world: Vec2): Vec2 {
    return this.camera.worldToScreen(world);
  }

  public getCameraMode(): CameraMode {
    return this.camera.mode;
  }

  private readCanvasClientRect(): CanvasClientRect {
    if (typeof this.canvas.getBoundingClientRect === 'function') {
      const rect = this.canvas.getBoundingClientRect();
      return {
        left: Number(rect.left) || 0,
        top: Number(rect.top) || 0,
        width: Number(rect.width) || 0,
        height: Number(rect.height) || 0,
      };
    }
    return { left: 0, top: 0, width: this.camera.width, height: this.camera.height };
  }

  /** True when browser client coordinates fall over the bottom-right minimap. */
  public minimapHitTest(clientX: number, clientY: number): boolean {
    return this.minimapRenderer.hitTest(
      this.camera,
      clientX,
      clientY,
      this.readCanvasClientRect(),
    );
  }

  /** Browser client coordinates -> world coordinate when over the minimap, else `null`. */
  public minimapClientToWorld(clientX: number, clientY: number): Vec2 | null {
    return this.minimapRenderer.clientToWorld(
      this.camera,
      clientX,
      clientY,
      this.readCanvasClientRect(),
    );
  }

  public render(state: SimState, options: RenderOptions): void {
    this.camera.syncSize();
    const ctx = this.ctx;
    const camera = this.camera;

    camera.applyBaseTransform(ctx);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';

    const guided = computeGuidedInfo(state);
    const hover = computeHover(state, options, guided);
    const frame: RenderFrameContext = {
      timeMs: state.timeMs,
      hover,
      guided,
      showTurretRanges: options.showTurretRanges ?? true,
      indicatorAbility: options.indicatorAbility ?? null,
    };

    this.arenaRenderer.render(ctx, state, camera, frame);
    this.vfxRenderer.render(ctx, state, camera, options, frame);
    this.minimapRenderer.render(ctx, camera, state);
  }

  /** Optional teardown for hot-reload / remount scenarios. */
  public dispose(): void {
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('resize', this.handleResize);
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }
}
