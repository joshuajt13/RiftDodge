/**
 * Deterministic fixed-120 Hz Qiyana simulation engine.
 * Pure TypeScript — zero DOM / Canvas / browser / wall-clock dependencies.
 */

import {
  LANE_NX,
  LANE_NY,
  SIM_DT,
  TERRAIN_ZONES,
  distance,
  stToWorld,
} from './arena';
import {
  buildTracker,
  cancelAAForAction,
  createChampion,
  createDummy,
  handleAttackInput,
  handleEInput,
  handleFlashInput,
  handleHydraInput,
  handleIgniteInput,
  handleQInput,
  handleRInput,
  handleWInput,
  makeVisualEffect,
  refreshChampionStats,
  tickCooldowns,
  updateAA,
  updateChampionMovement,
  updateDummy,
  updateEDash,
  updateIgnite,
  updateProjectiles,
  updateRCast,
  updateStealth,
  updateVisualEffects,
  updateWDash,
} from './qiyana';
import {
  buildAttemptReport,
  evaluateDrillObjective,
  generateDrill1Sequence,
  getDrillById,
} from './drills';
import type {
  AttemptTracker,
  BootsTier,
  DamageOptions,
  DrillDef,
  DrillMode,
  DrillPromptState,
  InputCommand,
  InputAction,
  SimEvent,
  SimEventType,
  SimRuntime,
  SimState,
  Vec2,
  VisualEffect,
} from './types';

export const SIM_DT_DEFAULT = SIM_DT;

export interface EngineOptions {
  drillId?: number;
  mode?: DrillMode;
  seed?: number;
}

export interface SandboxOptions {
  seed?: number;
  profile?: 'pre6' | 'lv6';
  startElement?: 'none' | 'rock' | 'ice' | 'grass';
  bootsTier?: BootsTier;
  maxHp?: number;
  dummyBehavior?: 'stationary' | 'strafe' | 'chase';
  startPos?: Vec2;
  dummyPos?: Vec2;
}

export type SandboxConfig = SandboxOptions;

function angleBetweenDeg(a: Vec2, b: Vec2): number {
  const la = Math.hypot(a.x, a.y);
  const lb = Math.hypot(b.x, b.y);
  if (la < 1e-9 || lb < 1e-9) return 0;
  const cos = Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y) / (la * lb)));
  return (Math.acos(cos) * 180) / Math.PI;
}

const FIRST_INPUT_ACTIONS: ReadonlySet<InputAction> = new Set<InputAction>([
  'q',
  'w',
  'e',
  'r',
  'flash',
  'ignite',
  'hydra',
  'attack',
  'attackMove',
]);

export class QiyanaSimEngine {
  public state: SimState;
  public tracker: AttemptTracker;
  private queue: InputCommand[] = [];
  private currentDrill: DrillDef | null = null;
  private mode: DrillMode = 'guided';
  private seed = 12345;
  private sandboxOptions: SandboxOptions = {};
  private runtime!: SimRuntime;
  private snapRadiusOverride: number | undefined;
  private lastUpdateMeta: { completedEvent?: SimEvent } | null = null;

  constructor(options: EngineOptions = {}) {
    const drillId = options.drillId ?? 1;
    this.mode = options.mode ?? 'guided';
    this.seed = options.seed ?? 12345;
    this.state = this.createEmptyState();
    this.tracker = buildTracker(drillId, this.mode);
    this.bindRuntime();
    this.loadDrill(drillId, this.mode, this.seed);
  }

  // -------------------------------------------------------------------------
  // Initialization
  // -------------------------------------------------------------------------

  private createEmptyState(): SimState {
    const drill: DrillDef = getDrillById(1)!;
    const qiyana = createChampion(drill.profile, 'none', drill.qiyanaStart, drill.bootsTier);
    return {
      time: 0,
      timeMs: 0,
      tick: 0,
      mode: this.mode,
      drillId: 1,
      drill: drill,
      status: 'idle',
      seed: this.seed,
      rngState: this.seed,
      cursor: { ...drill.qiyanaStart },
      cursorTrail: [{ pos: { ...drill.qiyanaStart }, timeMs: 0, speedUPerSec: 0 }],
      qiyana,
      dummy: null,
      projectiles: [],
      visualEffects: [],
      stealthCanopies: [],
      wSiphon: null,
      terrain: TERRAIN_ZONES,
      events: [],
      completedStepIds: [],
      prompt: null,
      ignite: null,
      inputLog: [],
    };
  }

  private bindRuntime(): void {
    this.runtime = {
      state: this.state,
      tracker: this.tracker,
      emit: (type, data, extra) => this.emit(type, data, extra),
      addEffect: (kind, pos, durationMs, extra) => this.addEffect(kind, pos, durationMs, extra),
      dealDummyDamage: (amount, source, opts) => this.dealDummyDamage(amount, source, opts),
    };
  }

  private emit(
    type: SimEventType,
    data?: Record<string, unknown>,
    extra?: Partial<SimEvent>,
  ): SimEvent {
    const ev: SimEvent = {
      type,
      timeMs: this.state.timeMs,
    };
    if (extra?.pos) ev.pos = { ...extra.pos };
    if (extra?.element !== undefined) ev.element = extra.element;
    if (extra?.damage !== undefined) ev.damage = extra.damage;
    if (extra?.targetId !== undefined) ev.targetId = extra.targetId;
    if (data !== undefined) ev.data = data;
    this.state.events.push(ev);
    return ev;
  }

  private addEffect(
    kind: string,
    pos: Vec2,
    durationMs: number,
    extra?: Partial<VisualEffect>,
  ): VisualEffect {
    const fx = makeVisualEffect(this.state, kind, pos, durationMs, extra);
    this.state.visualEffects.push(fx);
    return fx;
  }

  private dealDummyDamage(amount: number, source: string, opts?: DamageOptions): number {
    const dummy = this.state.dummy;
    if (!dummy || !dummy.alive) return 0;
    const actual = Math.min(amount, dummy.hp);
    dummy.hp = Math.max(0, dummy.hp - amount);
    dummy.lastHitAtMs = this.state.timeMs;
    dummy.totalDamageTaken += actual;
    this.tracker.totalDamage += actual;
    this.tracker.dummyDamageLog.push({
      timeMs: this.state.timeMs,
      source,
      amount: actual,
      hpAfter: dummy.hp,
      element: opts?.element,
      execute: opts?.execute,
    });
    this.emit(
      'DUMMY_DAMAGED',
      {
        targetId: dummy.id,
        amount: actual,
        source,
        hpAfter: dummy.hp,
        maxHp: dummy.maxHp,
        element: opts?.element ?? null,
        execute: !!opts?.execute,
        autoAimed: !!opts?.autoAimed,
      },
      { pos: { ...dummy.pos }, damage: actual, targetId: dummy.id, element: opts?.element },
    );
    if (dummy.hp <= 1e-9 && dummy.alive) {
      dummy.hp = 0;
      dummy.alive = false;
      dummy.knockback = null;
      this.tracker.dummyKilled = true;
      this.tracker.dummyDeathAtMs = this.state.timeMs;
      this.tracker.killConfirmedAtMs = this.state.timeMs;
      this.emit('DUMMY_DIED', { targetId: dummy.id, hp: 0 }, { pos: { ...dummy.pos }, targetId: dummy.id });
    }
    return actual;
  }

  public loadDrill(drillId: number, mode?: DrillMode, seed?: number): void {
    const drill = getDrillById(drillId);
    if (!drill) throw new Error(`Unknown drill id: ${drillId}`);
    this.currentDrill = drill;
    this.mode = mode ?? this.mode;
    this.seed = seed ?? this.seed;

    const qiyana = createChampion(drill.profile, drill.startElement, drill.qiyanaStart, drill.bootsTier);
    refreshChampionStats(qiyana);
    const dummy = drill.dummy
      ? createDummy('dummy_1', drill.dummy.pos, drill.dummy.maxHp, drill.dummy.hp ?? drill.dummy.maxHp, drill.dummy.behavior)
      : null;

    let prompt: DrillPromptState | null = null;
    if (drill.id === 1) {
      const sequence = generateDrill1Sequence(this.seed);
      prompt = {
        index: 0,
        total: 9,
        sequence,
        element: sequence[0]!,
        awaitingReticle: false,
        flickStartAtMs: null,
        flicksMs: [],
        wrongElements: 0,
      };
    }

    const startCursor = { ...drill.startCursor };
    this.state = {
      time: 0,
      timeMs: 0,
      tick: 0,
      mode: this.mode,
      drillId: drill.id,
      drill,
      status: 'running',
      seed: this.seed,
      rngState: this.seed >>> 0,
      cursor: startCursor,
      cursorTrail: [{ pos: { ...startCursor }, timeMs: 0, speedUPerSec: 0 }],
      qiyana,
      dummy,
      projectiles: [],
      visualEffects: [],
      stealthCanopies: [],
      wSiphon: null,
      terrain: TERRAIN_ZONES,
      events: [],
      completedStepIds: [],
      prompt,
      ignite: null,
      inputLog: [],
    };
    this.tracker = buildTracker(drill.id, this.mode);
    if (prompt) this.tracker.promptIndex = 0;
    this.queue = [];
    this.bindRuntime();
  }

  public loadSandbox(options: SandboxOptions = {}): void {
    this.sandboxOptions = { ...options };
    this.currentDrill = null;
    this.mode = 'sandbox';
    this.seed = options.seed ?? this.seed;

    const startPos = options.startPos ?? stToWorld(0, 0);
    const dummyPos = options.dummyPos ?? stToWorld(360, -220);
    const qiyana = createChampion(
      options.profile ?? 'pre6',
      options.startElement ?? 'none',
      startPos,
      options.bootsTier,
    );
    refreshChampionStats(qiyana);
    const maxHp = options.maxHp ?? 1200;
    let behavior: DrillDef['dummy'] extends undefined ? never : NonNullable<DrillDef['dummy']>['behavior'];
    switch (options.dummyBehavior) {
      case 'strafe':
        behavior = { type: 'strafe', speed: 320, dir: { x: LANE_NX, y: LANE_NY }, bounds: 280 };
        break;
      case 'chase':
        behavior = { type: 'chase', speed: 340, stopDistance: 95 };
        break;
      default:
        behavior = { type: 'stationary' };
        break;
    }
    const dummy = createDummy('dummy_1', dummyPos, maxHp, maxHp, behavior);

    const startCursor = { ...startPos };
    this.state = {
      time: 0,
      timeMs: 0,
      tick: 0,
      mode: 'sandbox',
      drillId: null,
      drill: null,
      status: 'running',
      seed: this.seed,
      rngState: this.seed >>> 0,
      cursor: startCursor,
      cursorTrail: [{ pos: { ...startCursor }, timeMs: 0, speedUPerSec: 0 }],
      qiyana,
      dummy,
      projectiles: [],
      visualEffects: [],
      stealthCanopies: [],
      wSiphon: null,
      terrain: TERRAIN_ZONES,
      events: [],
      completedStepIds: [],
      prompt: null,
      ignite: null,
      inputLog: [],
    };
    this.tracker = buildTracker(null, 'sandbox');
    this.queue = [];
    this.bindRuntime();
  }

  /** Resets the current drill attempt (or loads the specified drill) with zero teardown. */
  public reset(drillId?: number, mode?: DrillMode, seed?: number): void {
    if (drillId !== undefined) {
      this.loadDrill(drillId, mode ?? this.mode, seed ?? this.seed);
      return;
    }
    if (this.currentDrill) {
      this.loadDrill(this.currentDrill.id, this.mode, seed ?? this.seed);
    } else {
      this.loadSandbox(this.sandboxOptions);
    }
  }

  /** Alias used by UI/retry hotkeys. */
  public resetAttempt(): void {
    this.reset();
  }

  public setMode(mode: DrillMode): void {
    this.mode = mode;
    this.state.mode = mode;
    this.tracker.mode = mode;
    if (mode === 'sandbox' && this.currentDrill) {
      const opts: SandboxOptions = {
        seed: this.seed,
        profile: this.currentDrill.profile,
        startElement: this.currentDrill.startElement,
        startPos: { ...this.currentDrill.qiyanaStart },
        dummyPos: this.currentDrill.dummy ? { ...this.currentDrill.dummy.pos } : undefined,
        bootsTier: this.currentDrill.bootsTier,
        maxHp: this.currentDrill.dummy?.maxHp,
      };
      this.loadSandbox(opts);
    }
  }

  /** Live toggle Qiyana's boots tier (335 / 360 / 380 base MS) in any mode. */
  public setBootsTier(tier: BootsTier): void {
    this.state.qiyana.bootsTier = tier;
    refreshChampionStats(this.state.qiyana);
    if (this.mode === 'sandbox') {
      this.sandboxOptions.bootsTier = tier;
    }
  }

  public getBootsTier(): BootsTier {
    return this.state.qiyana.bootsTier;
  }

  public setSnapRadiusOverride(value: number | undefined): void {
    if (value === undefined) {
      this.snapRadiusOverride = undefined;
    } else {
      this.snapRadiusOverride = Math.max(0, Math.min(32, value));
    }
  }

  public getSnapRadiusOverride(): number | undefined {
    return this.snapRadiusOverride;
  }

  public getDrill(): DrillDef | null {
    return this.currentDrill;
  }

  public getState(): SimState {
    return this.state;
  }

  public getReport(): ReturnType<typeof buildAttemptReport> | null {
    if (!this.currentDrill) return null;
    return buildAttemptReport(this.currentDrill, this.state, this.tracker);
  }

  // -------------------------------------------------------------------------
  // Input capture
  // -------------------------------------------------------------------------

  public enqueueCommand(cmd: InputCommand): void {
    this.queue.push({
      action: cmd.action,
      cursor: { ...cmd.cursor },
      timeMs: cmd.timeMs,
      targetId: cmd.targetId,
    });
    this.state.inputLog.push({
      action: cmd.action,
      cursor: { ...cmd.cursor },
      timeMs: cmd.timeMs,
      targetId: cmd.targetId,
    });
  }

  public recordCursor(pos: Vec2): void {
    this.updateCursor(pos);
  }

  private updateCursor(pos: Vec2): void {
    const state = this.state;
    const tracker = this.tracker;
    const prev = state.cursor;
    const moved = distance(prev, pos);
    state.cursor = { x: pos.x, y: pos.y };

    const samples = state.cursorTrail;
    const last = samples[samples.length - 1];
    const dtMs = last ? state.timeMs - last.timeMs : 0;
    const speed = dtMs > 1e-9 ? (moved / dtMs) * 1000 : 0;
    const sample = { pos: { x: pos.x, y: pos.y }, timeMs: state.timeMs, speedUPerSec: speed };
    samples.push(sample);
    // Keep ~1 second of trail in state for render/diagnostics.
    while (samples.length > 2 && state.timeMs - samples[0]!.timeMs > 1000) {
      samples.shift();
    }
    tracker.cursorSamples.push(sample);
    if (speed > tracker.flick.peakCursorSpeed) tracker.flick.peakCursorSpeed = speed;

    // Flick off-target tracking for round-trip metrics.
    const dummy = state.dummy;
    if (dummy && this.currentDrill && this.currentDrill.id !== 1) {
      if (tracker.flick.targetLeftAtMs === null && distance(pos, dummy.pos) > 80) {
        tracker.flick.targetLeftAtMs = state.timeMs;
      }
    }

    // Drill 1 reticle prompt state.
    const prompt = state.prompt;
    const drill = this.currentDrill;
    if (prompt && drill?.reticle) {
      const dReticle = distance(pos, drill.reticle.center);
      if (prompt.awaitingReticle) {
        if (dReticle <= drill.reticle.radius) {
          prompt.awaitingReticle = false;
          prompt.flickStartAtMs = null;
        }
      } else if (prompt.flickStartAtMs === null && dReticle > drill.reticle.radius) {
        prompt.flickStartAtMs = state.timeMs;
      }
    }
  }

  private markFirstInput(action: InputAction): void {
    if (!FIRST_INPUT_ACTIONS.has(action)) return;
    if (this.tracker.firstInputAtMs === null) {
      this.tracker.firstInputAtMs = this.state.timeMs;
      this.tracker.startedAtMs = this.state.timeMs;
    }
  }

  private recordWEventsAndPrompt(res: ReturnType<typeof handleWInput>, cursor: Vec2): void {
    const state = this.state;
    const tracker = this.tracker;
    const champ = state.qiyana;
    if (!res.ok) return;

    // Round-trip flick metric (cursor leaves dummy → valid W).
    if (tracker.flick.wAtMs === null && tracker.flick.targetLeftAtMs !== null) {
      tracker.flick.wAtMs = state.timeMs;
      tracker.flick.targetToTerrainMs = state.timeMs - tracker.flick.targetLeftAtMs;
    } else if (tracker.flick.wAtMs === null) {
      tracker.flick.wAtMs = state.timeMs;
      tracker.flick.targetToTerrainMs = 0;
    }

    // Drill 6 backwards kite flick angle.
    if (state.dummy && this.currentDrill?.minBackwardsWAngleDeg !== undefined) {
      const toDummy = { x: state.dummy.pos.x - champ.pos.x, y: state.dummy.pos.y - champ.pos.y };
      const toTerrain = { x: cursor.x - champ.pos.x, y: cursor.y - champ.pos.y };
      tracker.defenseAngleDeg = angleBetweenDeg(toDummy, toTerrain);
    }

    const prompt = state.prompt;
    const drill = this.currentDrill;
    if (prompt && drill?.reticle) {
      if (res.element === prompt.element) {
        const flickMs = prompt.flickStartAtMs !== null ? Math.max(0, state.timeMs - prompt.flickStartAtMs) : 0;
        prompt.flicksMs.push(flickMs);
        prompt.index += 1;
        tracker.promptFlicksMs.push(flickMs);
        tracker.promptIndex = prompt.index;
        this.emit('PROMPT_ADVANCED', {
          index: prompt.index,
          total: prompt.total,
          flickMs,
          element: res.element,
          nextElement: prompt.index < prompt.total ? prompt.sequence[prompt.index] : null,
        });
        if (prompt.index < prompt.total) {
          prompt.element = prompt.sequence[prompt.index]!;
          prompt.awaitingReticle = true;
          prompt.flickStartAtMs = null;
        } else {
          prompt.awaitingReticle = false;
          prompt.flickStartAtMs = null;
        }
      } else {
        prompt.wrongElements += 1;
        tracker.promptWrongElements += 1;
        tracker.wWrongElement += 1;
        prompt.awaitingReticle = true;
        prompt.flickStartAtMs = null;
      }
    }
  }

  private applyCommand(cmd: InputCommand): void {
    const state = this.state;
    const tracker = this.tracker;
    const champ = state.qiyana;
    const action = cmd.action;
    const cursor = cmd.cursor ? { ...cmd.cursor } : { ...state.cursor };

    if (champ.cooldowns.w > 0) {
      // no-op
    }

    // Ensure cursor reflects the input's world position.
    if (distance(state.cursor, cursor) > 1e-9) {
      this.updateCursor(cursor);
    } else if (state.cursorTrail.length === 0) {
      this.updateCursor(cursor);
    }

    if (action === 'retry') {
      this.reset();
      return;
    }

    switch (action) {
      case 'move': {
        this.markFirstInput(action);
        cancelAAForAction(this.runtime, 'move');
        champ.moveTarget = { ...cursor };
        champ.attackTargetId = null;
        champ.pendingETargetId = null;
        champ.pendingAutoAttackTargetId = null;
        this.emit('MOVE', { cursor: { ...cursor } }, { pos: { ...cursor } });
        break;
      }
      case 'stop': {
        cancelAAForAction(this.runtime, 'stop');
        champ.moveTarget = null;
        champ.attackTargetId = null;
        champ.pendingETargetId = null;
        champ.pendingAutoAttackTargetId = null;
        this.emit('STOP', {}, { pos: { ...champ.pos } });
        break;
      }
      case 'attack':
      case 'attackMove': {
        this.markFirstInput(action);
        champ.pendingAutoAttackTargetId = null;
        handleAttackInput(this.runtime, cursor, action === 'attackMove');
        break;
      }
      case 'q': {
        this.markFirstInput(action);
        cancelAAForAction(this.runtime, 'q');
        champ.pendingAutoAttackTargetId = null;
        const qCastsBefore = tracker.qCasts;
        handleQInput(this.runtime, cursor);
        if (
          tracker.qCasts > qCastsBefore &&
          tracker.flick.wAtMs !== null &&
          !tracker.flick.q2CastFound &&
          state.prompt === null
        ) {
          tracker.flick.q2CastFound = true;
          tracker.flick.q2AtMs = state.timeMs;
          tracker.flick.terrainToTargetMs = state.timeMs - tracker.flick.wAtMs;
          if (tracker.flick.targetLeftAtMs !== null) {
            tracker.flick.roundTripMs = state.timeMs - tracker.flick.targetLeftAtMs;
          }
          // Straightness over the flick window.
          const windowSamples = tracker.cursorSamples.filter(
            (s) => tracker.flick.targetLeftAtMs === null || s.timeMs >= tracker.flick.targetLeftAtMs,
          );
          if (windowSamples.length >= 2) {
            const first = windowSamples[0]!;
            const lastS = windowSamples[windowSamples.length - 1]!;
            let path = 0;
            for (let i = 1; i < windowSamples.length; i += 1) {
              path += distance(windowSamples[i - 1]!.pos, windowSamples[i]!.pos);
            }
            const direct = distance(first.pos, lastS.pos);
            tracker.flick.pathDistanceU = path;
            tracker.flick.directDistanceU = direct;
            tracker.flick.straightness = path > 1e-6 ? Math.max(0, Math.min(1, direct / path)) : null;
          }
        }
        break;
      }
      case 'w': {
        this.markFirstInput(action);
        cancelAAForAction(this.runtime, 'w');
        champ.pendingAutoAttackTargetId = null;
        const res = handleWInput(this.runtime, cursor, this.snapRadiusOverride);
        this.recordWEventsAndPrompt(res, cursor);
        break;
      }
      case 'e': {
        this.markFirstInput(action);
        cancelAAForAction(this.runtime, 'e');
        champ.pendingAutoAttackTargetId = null;
        handleEInput(this.runtime, cursor);
        break;
      }
      case 'r': {
        this.markFirstInput(action);
        cancelAAForAction(this.runtime, 'r');
        champ.pendingAutoAttackTargetId = null;
        handleRInput(this.runtime, cursor);
        break;
      }
      case 'flash': {
        this.markFirstInput(action);
        cancelAAForAction(this.runtime, 'flash');
        handleFlashInput(this.runtime, cursor);
        break;
      }
      case 'ignite': {
        this.markFirstInput(action);
        handleIgniteInput(this.runtime, cursor);
        break;
      }
      case 'hydra': {
        this.markFirstInput(action);
        cancelAAForAction(this.runtime, 'hydra');
        champ.pendingAutoAttackTargetId = null;
        handleHydraInput(this.runtime, cursor);
        break;
      }
      default:
        break;
    }
  }

  // -------------------------------------------------------------------------
  // Fixed 120 Hz step
  // -------------------------------------------------------------------------

  public step(dt: number = SIM_DT): void {
    const state = this.state;
    if (state.status === 'passed' || state.status === 'failed') return;
    if (dt <= 0) return;

    const runtime = this.runtime;
    const champ = state.qiyana;

    // 1) Apply queued commands in strict timestamp order.
    const commands = this.queue.splice(0, this.queue.length);
    for (const cmd of commands) {
      if ((state.status as SimState['status']) === 'passed' || (state.status as SimState['status']) === 'failed') break;
      this.applyCommand(cmd);
    }

    // 2) Convert post-E auto-attack acquisition unless overridden this tick.
    if (
      champ.pendingAutoAttackTargetId &&
      state.dummy &&
      state.dummy.alive &&
      champ.pendingAutoAttackTargetId === state.dummy.id &&
      !champ.eDash
    ) {
      champ.attackTargetId = champ.pendingAutoAttackTargetId;
      champ.pendingAutoAttackTargetId = null;
    } else if (champ.pendingAutoAttackTargetId && (!state.dummy || !state.dummy.alive)) {
      champ.pendingAutoAttackTargetId = null;
    }

    // 3) Tick cooldowns.
    tickCooldowns(runtime, dt);

    // 4) Update timed dashes / casts / AA / dummy / movement / projectiles.
    const prevPosX = champ.pos.x;
    const prevPosY = champ.pos.y;
    updateWDash(runtime, dt);
    updateEDash(runtime, dt);
    updateRCast(runtime, dt);
    updateAA(runtime, dt);
    updateDummy(runtime, dt);
    updateChampionMovement(runtime, dt);
    updateProjectiles(runtime, dt);
    updateIgnite(runtime);
    updateStealth(runtime, dt);
    refreshChampionStats(champ);
    const dx = champ.pos.x - prevPosX;
    const dy = champ.pos.y - prevPosY;
    champ.velocity = dt > 1e-9 ? { x: dx / dt, y: dy / dt } : { x: 0, y: 0 };
    champ.isMoving = dx * dx + dy * dy > 1e-8;
    updateVisualEffects(state);

    // 5) Evaluate drill objective/failure.
    if (this.currentDrill && state.mode !== 'sandbox') {
      const evalResult = evaluateDrillObjective(this.currentDrill, state, this.tracker);
      if (evalResult.complete && state.status === 'running') {
        state.status = 'passed';
        this.tracker.endedAtMs = state.timeMs;
        if (this.tracker.startedAtMs === null) this.tracker.startedAtMs = state.timeMs;
        this.tracker.totalTimeMs = Math.max(0, state.timeMs - this.tracker.startedAtMs);
        this.emit('DRILL_COMPLETED', {
          drillId: this.currentDrill.id,
          totalTimeMs: this.tracker.totalTimeMs,
        });
      } else if (evalResult.failed && state.status === 'running') {
        state.status = 'failed';
        this.tracker.endedAtMs = state.timeMs;
        if (this.tracker.startedAtMs === null) this.tracker.startedAtMs = state.timeMs;
        this.tracker.totalTimeMs = Math.max(0, state.timeMs - this.tracker.startedAtMs);
        this.emit('DRILL_FAILED', { drillId: this.currentDrill.id, reason: evalResult.failReason ?? 'FAILED' });
      }
    }

    // 6) Advance simulation clock.
    state.time += dt;
    state.timeMs = state.time * 1000;
    state.tick += 1;
    state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
    void this.lastUpdateMeta;
  }

  /** Convenience: advance `seconds` at the fixed 120 Hz timestep. */
  public advance(seconds: number): void {
    const ticks = Math.max(0, Math.round(seconds / SIM_DT));
    for (let i = 0; i < ticks; i += 1) this.step(SIM_DT);
  }

  /** Convenience: run ticks until predicate true or maxTicks reached. Returns ticks run. */
  public stepUntil(predicate: (state: SimState) => boolean, maxTicks = 6000): number {
    let ran = 0;
    while (ran < maxTicks && !predicate(this.state)) {
      if (this.state.status === 'passed' || this.state.status === 'failed') break;
      this.step(SIM_DT);
      ran += 1;
    }
    return ran;
  }

  /** Convenience for tests/tools: world positions accessible via state. */
  public getCursor(): Vec2 {
    return { ...this.state.cursor };
  }
}

export type { AttemptTracker, InputCommand, SimState };
