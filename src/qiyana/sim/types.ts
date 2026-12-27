/**
 * Shared types for the pure deterministic 120 Hz Qiyana simulation engine.
 *
 * `src/sim/` MUST NOT import DOM, Canvas, window, document, or wall-clock APIs.
 * All distances are canonical League units (`1 u` = `1` LoL world unit).
 * World coordinates: origin `(0, 0)` at Mid Lane center, `+x` right, `+y` down.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export type Element = 'none' | 'rock' | 'ice' | 'grass';
export type ElementType = Element;
export type TerrainType = 'rock' | 'ice' | 'grass';
export type BootsTier = 'none' | 'tier1' | 'tier2';
export type DrillMode = 'guided' | 'challenge' | 'sandbox';
export type LevelProfile = 'pre6' | 'lv6';
export type Grade = 'S+' | 'S' | 'A' | 'B' | 'C' | 'FAIL';
export type AaCancelQuality = 'perfect' | 'good' | 'slow';

export type InputAction =
  | 'move'
  | 'attack'
  | 'attackMove'
  | 'stop'
  | 'q'
  | 'w'
  | 'e'
  | 'r'
  | 'flash'
  | 'ignite'
  | 'hydra'
  | 'retry';

/** A timestamp-ordered input command consumed by the simulation on the next 120 Hz tick. */
export interface InputCommand {
  action: InputAction;
  /** Cursor world position at the instant of the input. Required for all commands. */
  cursor: Vec2;
  /** Optional logical input timestamp in ms (for diagnostics/replays); simulation uses step time. */
  timeMs?: number;
  /** Optional target id override (defaults to the hovered dummy). */
  targetId?: string;
}

export interface CursorSample {
  pos: Vec2;
  timeMs: number;
  /** Cursor speed in League units per second relative to the previous sample. */
  speedUPerSec: number;
}

export interface TerrainBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface TerrainZone {
  id: string;
  name: string;
  element: TerrainType;
  kind: 'wall' | 'river' | 'bush' | 'turret';
  impassable: boolean;
  rDetonates: boolean;
  shape: 'polygon' | 'circle';
  /** World-space polygon (empty for circular turrets). */
  polygon: Vec2[];
  center: Vec2;
  /** Turret radius for circle zones. */
  radius?: number;
  bounds: TerrainBounds;
}

export type TerrainRejectReason = 'NO_TERRAIN_UNDER_CURSOR' | 'TERRAIN_OUT_OF_RANGE';

/**
 * Result of strict `W` terrain hit-testing. When rejected on empty lane floor it includes
 * `nearestTerrain` and `missDistance` so the HUD can show
 * `"W missed Rock Wall by 42 px!"`-style feedback.
 */
export interface TerrainQueryResult {
  ok: boolean;
  reason?: TerrainRejectReason;
  zone?: TerrainZone;
  element?: TerrainType;
  zoneId?: string;
  /** Element of the nearest terrain zone (valid matched zone or nearest miss). */
  nearestTerrain?: TerrainType | null;
  nearestZoneId?: string | null;
  /** Distance in `u` from cursor to the nearest terrain boundary on a floor miss. */
  missDistance?: number;
  missDistanceU?: number;
  nearestBoundaryPoint?: Vec2 | null;
  /** Cursor if strictly inside a zone, otherwise the nearest matched boundary point. */
  matchedPoint?: Vec2 | null;
  distanceToQiyana?: number;
  distanceU?: number;
  cursorStrictlyInside?: boolean;
  snapRadius?: number;
}

export interface StealthCanopy {
  id: string;
  element: 'grass';
  polygon: Vec2[];
  center: Vec2;
  origin: Vec2;
  dir: Vec2;
  length: number;
  width: number;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface VisualEffect {
  id: string;
  kind: string;
  pos: Vec2;
  endPos?: Vec2;
  radius?: number;
  element?: Element;
  createdAtMs: number;
  durationMs: number;
  data?: Record<string, unknown>;
}

export interface Projectile {
  id: string;
  kind: 'q' | 'q_phase2';
  owner: 'qiyana';
  pos: Vec2;
  origin: Vec2;
  dir: Vec2;
  speed: number;
  remainingRange: number;
  halfWidth: number;
  element: Element;
  phase: 1 | 2;
  elemental: boolean;
  autoAimed: boolean;
  cursorAtCast: Vec2;
  castAtMs: number;
  hitIds: string[];
  /** Closest perpendicular/segment distance to the dummy during flight (miss diagnostics). */
  minDistanceToDummy: number;
  /** Damage payload carried for phase-1 vs phase-2 collisions. */
  hitDamageApplied: boolean;
}

export interface AttackState {
  phase: 'idle' | 'approach' | 'windup' | 'backswing';
  targetId: string | null;
  /** Milliseconds since windup began (continues into backswing; damage at `windupMs`). */
  elapsedMs: number;
  windupMs: number;
  backswingMs: number;
  /** Sim time (ms) of the last applied damage frame. */
  damageFrameMs: number | null;
  damageApplied: boolean;
  aaCooldownMs: number;
  lastCancelQuality: AaCancelQuality | null;
  lastCancelDeltaMs: number | null;
}

export interface EDashState {
  targetId: string;
  from: Vec2;
  to: Vec2;
  dir: Vec2;
  elapsed: number;
  duration: number;
  startTargetPos: Vec2;
  hitTarget: boolean;
  qBuffered: boolean;
  qReleased: boolean;
  qBufferTimeMs: number | null;
  qBufferCursor: Vec2 | null;
}

export interface WDashState {
  element: TerrainType;
  zoneId: string;
  /** Exact terrain point grabbed by W (terrain face or cursor when strictly inside). */
  grabPoint: Vec2;
  from: Vec2;
  to: Vec2;
  dir: Vec2;
  elapsed: number;
  duration: number;
  qBuffered: boolean;
  qBufferTimeMs: number | null;
  qBufferCursor: Vec2 | null;
}

/** Timed elemental siphon beam from the grabbed terrain point into Qiyana's ring-blade. */
export interface ActiveWSiphonVfx {
  grabPoint: Vec2;
  element: ElementType;
  startedAtMs: number;
  durationMs: number;
}

export interface RTerrainHit {
  zoneId: string;
  element: TerrainType;
  impact: Vec2;
  hitAtMs: number;
  detonateAtMs: number;
  primeMs: number;
  perimeterReach: number;
}

export interface RCastState {
  phase: 'windup' | 'shockwave' | 'detonating' | 'done';
  aimDir: Vec2;
  castCursor: Vec2;
  castOrigin: Vec2;
  /** Current launch origin (updated if `R-Flash` fires during windup). */
  origin: Vec2;
  windupMs: number;
  elapsedWindupMs: number;
  windupStartMs: number;
  windupEndMs: number | null;
  rFlashUsed: boolean;
  rFlashOffsetMs: number | null;
  shockwaveDistance: number;
  maxRange: number;
  hitDummyKnockback: boolean;
  terrainHit: RTerrainHit | null;
  detonationReach: number;
  damageApplied: boolean;
  stunApplied: boolean;
}

export interface ChampionState {
  id: 'qiyana';
  pos: Vec2;
  radius: number;
  element: Element;
  level: number;
  profile: LevelProfile;
  hp: number;
  maxHp: number;
  baseAD: number;
  bonusAD: number;
  totalAD: number;
  bootsTier: BootsTier;
  baseMS: number;
  currentMS: number;
  baseAS: number;
  currentAS: number;
  windupMs: number;
  terrainMsBoost: boolean;
  stealthMsBoost: boolean;
  stealthed: boolean;
  stealthBroken: boolean;
  passiveReady: boolean;
  lastElementUsedOnTarget: Element;
  cooldowns: {
    q: number;
    w: number;
    e: number;
    r: number;
    flash: number;
    ignite: number;
    hydra: number;
  };
  moveTarget: Vec2 | null;
  attackTargetId: string | null;
  pendingAutoAttackTargetId: string | null;
  pendingETargetId: string | null;
  aa: AttackState;
  eDash: EDashState | null;
  wDash: WDashState | null;
  rCast: RCastState | null;
  /** Sim time (ms) when the last R windup ended, for the 150 ms R-Flash late diagnostic. */
  lastRWindupEndMs: number | null;
  hydraAnimMs: number;
  /** Derived high-level action summary for HUD/render. */
  state: 'idle' | 'moving' | 'dashing_w' | 'dashing_e' | 'casting_r' | 'attacking' | 'walk_to_e';
  facing: Vec2;
  /** Facing angle in radians (`atan2(facing.y, facing.x)`) for the 2.5D walking model. */
  facingAngle: number;
  /** True while Qiyana translated this tick (walking / sliding / dashing). */
  isMoving: boolean;
  /** Ground velocity in League units per second (derived from per-tick displacement). */
  velocity: Vec2;
}

export type DummyBehavior =
  | { type: 'stationary' }
  | { type: 'strafe'; speed: number; dir: Vec2; bounds: number }
  | { type: 'chase'; speed: number; stopDistance: number }
  | { type: 'patrol'; speed: number; points: Vec2[] }
  | { type: 'retreat'; speed: number; target: Vec2 };

export interface KnockbackState {
  dir: Vec2;
  remainingU: number;
  speedUPerSec: number;
}

export interface DummyState {
  id: string;
  pos: Vec2;
  radius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  behavior: DummyBehavior;
  anchor: Vec2;
  patrolIndex: number;
  strafeSign: 1 | -1;
  rootTimer: number;
  slowTimer: number;
  stunTimer: number;
  knockback: KnockbackState | null;
  isRooted: boolean;
  isStunned: boolean;
  isSlowed: boolean;
  lastHitAtMs: number | null;
  totalDamageTaken: number;
}

export type DiagnosticCode =
  | 'W_MISSED_FLOOR'
  | 'W_OUT_OF_RANGE'
  | 'W_WRONG_ELEMENT'
  | 'Q2_EARLY_CURSOR'
  | 'EQ_BUFFER_MISSED'
  | 'EQ_ACCIDENTAL_BUFFER'
  | 'AA_CANCELED_EARLY'
  | 'R_NO_TERRAIN_HIT'
  | 'R_FLASH_LATE'
  | 'ROCK_NO_EXECUTE'
  | 'NO_PASSIVE_RESET';

export interface DiagnosticIssue {
  code: DiagnosticCode;
  message: string;
  timeMs: number;
  severity: 'error' | 'warning' | 'info';
  data?: Record<string, unknown>;
}

export type SimEventType =
  | 'W_REJECTED'
  | 'W_CAST'
  | 'W_GRABBED'
  | 'W_Q_BUFFERED'
  | 'W_END'
  | 'Q_CAST'
  | 'Q_PHASE2'
  | 'Q_HIT'
  | 'Q_MISS'
  | 'Q_AUTO_AIMED'
  | 'EQ_BUFFER_SET'
  | 'E_CAST'
  | 'E_START'
  | 'E_HIT'
  | 'E_END'
  | 'E_REJECTED'
  | 'R_CAST'
  | 'R_SHOCKWAVE_LAUNCH'
  | 'R_TERRAIN_HIT'
  | 'R_HIT_KNOCKBACK'
  | 'R_DETONATED'
  | 'R_STUN'
  | 'R_NO_TERRAIN_HIT'
  | 'R_FLASH_EXECUTED'
  | 'R_FLASH_LATE'
  | 'PASSIVE_PROCCED'
  | 'PASSIVE_RESET'
  | 'NO_PASSIVE_RESET'
  | 'ROCK_EXECUTE'
  | 'ICE_ROOT'
  | 'GRASS_CANOPY'
  | 'AA_WINDUP'
  | 'AA_DAMAGE'
  | 'AA_CANCEL'
  | 'AA_CANCELED_EARLY'
  | 'STEALTH_ENTERED'
  | 'STEALTH_BROKEN'
  | 'FLASH_CAST'
  | 'IGNITE_CAST'
  | 'IGNITE_TICK'
  | 'HYDRA_CAST'
  | 'HYDRA_HIT'
  | 'DUMMY_DAMAGED'
  | 'DUMMY_DIED'
  | 'DRILL_COMPLETED'
  | 'DRILL_FAILED'
  | 'PROMPT_ADVANCED'
  | 'STOP'
  | 'MOVE'
  | 'ATTACK_COMMAND';

export interface SimEvent {
  type: SimEventType;
  timeMs: number;
  pos?: Vec2;
  element?: Element;
  damage?: number;
  targetId?: string;
  data?: Record<string, unknown>;
}

export interface DrillPar {
  /** Max total time (ms) for S+ / S / A / B. Above `b` is C. */
  sPlus: number;
  s: number;
  a: number;
  b: number;
}

export interface DrillStepDef {
  id: string;
  label: string;
  action: string;
  element?: Element;
  zoneId?: string;
  note?: string;
}

export interface DummySetup {
  pos: Vec2;
  maxHp: number;
  hp?: number;
  behavior: DummyBehavior;
}

export interface GhostWaypoint {
  index: number;
  label: string;
  pos: Vec2;
  element?: Element;
  kind?: 'target' | 'terrain' | 'reticle' | 'flash';
  stepId?: string;
}

export interface FlickArrow {
  from: Vec2;
  to: Vec2;
  element?: Element;
  label?: string;
  stepId?: string;
}

export interface DrillDef {
  id: number;
  name: string;
  profile: LevelProfile;
  description: string;
  qiyanaStart: Vec2;
  dummy?: DummySetup;
  startElement: Element;
  startCursor: Vec2;
  wCooldownOverride?: number;
  requiresKill: boolean;
  bootsTier?: BootsTier;
  expectedCombo: string[];
  steps: DrillStepDef[];
  ghostWaypoints: GhostWaypoint[];
  flickArrows: FlickArrow[];
  par: DrillPar;
  /** Average flick-score par for Drill 1 (or round-trip flick par when applicable). */
  flickPar?: DrillPar;
  requiresBufferedQ?: boolean;
  forbidsBufferedQ?: boolean;
  requiresRDetonation?: boolean;
  requiresRFlash?: boolean;
  requiresRockExecute?: boolean;
  requiresPassiveReset?: boolean;
  /** Minimum angle (degrees) between aim-at-dummy and W direction for kite drills. */
  minBackwardsWAngleDeg?: number;
  /** Drill 1: 9-grab prompt sequence reticle. */
  reticle?: { center: Vec2; radius: number };
  promptSequence?: TerrainType[];
  timeoutMs: number;
}

export interface DrillPromptState {
  index: number;
  total: number;
  sequence: TerrainType[];
  element: TerrainType;
  awaitingReticle: boolean;
  flickStartAtMs: number | null;
  flicksMs: number[];
  wrongElements: number;
}

export interface IgniteRuntime {
  targetId: string;
  castAtMs: number;
  nextTickAtMs: number;
  ticksRemaining: number;
  tickIntervalMs: number;
  tickDamage: number;
}

export interface AttemptTracker {
  drillId: number | null;
  mode: DrillMode;
  startedAtMs: number | null;
  endedAtMs: number | null;
  totalTimeMs: number;
  totalDamage: number;
  wAttempts: number;
  wValid: number;
  wRejected: number;
  wWrongElement: number;
  wRejections: Array<{
    timeMs: number;
    reason: string;
    cursor: Vec2;
    nearestTerrain: TerrainType | null;
    nearestZoneId: string | null;
    missDistanceU: number;
    distanceU?: number;
  }>;
  grabs: Array<{
    timeMs: number;
    element: TerrainType;
    zoneId: string;
    prevElement: Element;
    passiveReset: boolean;
  }>;
  passiveProcs: number;
  passiveResets: number;
  noPassiveResetCount: number;
  rockExecutes: number;
  rockNoExecute: Array<{ timeMs: number; hpPct: number }>;
  rDetonations: number;
  rNoTerrainHits: number;
  rFlashOffsetsMs: number[];
  rFlashLateMs: number | null;
  eqBufferSetCount: number;
  eqAutoAimHits: number;
  eqBufferMissedAtMs: number | null;
  eqAccidentalBufferCount: number;
  qCasts: number;
  qHits: Array<{
    timeMs: number;
    element: Element;
    damage: number;
    autoAimed: boolean;
    execute: boolean;
    phase: 1 | 2;
  }>;
  qMisses: Array<{
    timeMs: number;
    element: Element;
    cursorAtCast: Vec2;
    aimDir: Vec2;
    origin: Vec2;
    autoAimed: boolean;
    phase: 1 | 2;
    minDistanceToDummy: number;
  }>;
  eCasts: number;
  eHits: number;
  wCasts: number;
  rCasts: number;
  flashes: Array<{
    timeMs: number;
    from: Vec2;
    to: Vec2;
    rFlashOffsetMs?: number;
    rFlashLate?: boolean;
  }>;
  hydraCasts: Array<{ timeMs: number; damage: number; execute: boolean }>;
  igniteCastAtMs: number | null;
  igniteTicksApplied: number;
  igniteDamage: number;
  aaDamages: Array<{ timeMs: number; damage: number; targetId: string }>;
  aaCanceledEarlyCount: number;
  aaCancelEvents: Array<{
    timeMs: number;
    deltaMs: number;
    quality: AaCancelQuality;
    action: string;
  }>;
  canceledAAs: number;
  dummyKilled: boolean;
  dummyDeathAtMs: number | null;
  dummyDamageLog: Array<{
    timeMs: number;
    source: string;
    amount: number;
    hpAfter: number;
    element?: Element;
    execute?: boolean;
  }>;
  flick: {
    targetLeftAtMs: number | null;
    targetToTerrainMs: number | null;
    wAtMs: number | null;
    terrainToTargetMs: number | null;
    q2AtMs: number | null;
    roundTripMs: number | null;
    peakCursorSpeed: number;
    pathDistanceU: number;
    directDistanceU: number;
    straightness: number | null;
    q2CastFound: boolean;
  };
  promptFlicksMs: number[];
  promptIndex: number;
  promptWrongElements: number;
  defenseAngleDeg: number | null;
  wastedInputs: number;
  firstInputAtMs: number | null;
  q1Hit: boolean;
  q2Hit: boolean;
  eQBufferedHit: boolean;
  aaHitCount: number;
  hydraHitCount: number;
  rDetonationHit: boolean;
  rFlashExecuted: boolean;
  rockExecuteInDrill: boolean;
  passiveResetInDrill: boolean;
  wToRockInDrill: boolean;
  killConfirmedAtMs: number | null;
  cursorSamples: CursorSample[];
}

export interface AttemptAxes {
  sequenceComplete: boolean;
  timePassed: boolean;
  flickPassed: boolean;
  accuracyPassed: boolean;
  cleanlinessPassed: boolean;
  elementPassed: boolean;
}

export interface AttemptReport {
  drillId: number;
  drillName: string;
  mode: DrillMode;
  grade: Grade;
  passed: boolean;
  completed: boolean;
  totalTimeMs: number;
  totalDamage: number;
  dummyHp: number;
  dummyMaxHp: number;
  dummyKilled: boolean;
  dummyDeathAtMs: number | null;
  flickTimeMs: number | null;
  targetToTerrainMs: number | null;
  terrainToTargetMs: number | null;
  avgPromptFlickMs: number | null;
  promptFlicksMs: number[];
  peakCursorSpeed: number;
  straightness: number | null;
  aaCancelQuality: AaCancelQuality | null;
  aaCancelDeltaMs: number | null;
  canceledAAs: number;
  wAttempts: number;
  wValid: number;
  wRejected: number;
  wWrongElement: number;
  passiveProcs: number;
  passiveResets: number;
  rockExecutes: number;
  rDetonations: number;
  rNoTerrainHits: number;
  rFlashOffsetMs: number | null;
  rFlashLateMs: number | null;
  eqBufferSetCount: number;
  eqAutoAimHits: number;
  qHitCount: number;
  qMissCount: number;
  aaDamageCount: number;
  hydraCastCount: number;
  igniteCastAtMs: number | null;
  defenseAngleDeg: number | null;
  wastedInputs: number;
  axes: AttemptAxes;
  mistakes: DiagnosticIssue[];
  diagnostics: DiagnosticIssue[];
  events: SimEvent[];
  par: DrillPar;
  flickPar?: DrillPar;
}

export interface SimState {
  time: number;
  timeMs: number;
  tick: number;
  mode: DrillMode;
  drillId: number | null;
  drill: DrillDef | null;
  status: 'idle' | 'running' | 'passed' | 'failed';
  seed: number;
  rngState: number;
  cursor: Vec2;
  cursorTrail: CursorSample[];
  qiyana: ChampionState;
  dummy: DummyState | null;
  projectiles: Projectile[];
  visualEffects: VisualEffect[];
  stealthCanopies: StealthCanopy[];
  /** Active W terrain->ring-blade siphon beam (cleared once its duration elapses). */
  wSiphon: ActiveWSiphonVfx | null;
  terrain: TerrainZone[];
  events: SimEvent[];
  completedStepIds: string[];
  prompt: DrillPromptState | null;
  ignite: IgniteRuntime | null;
  inputLog: InputCommand[];
}

export interface DamageOptions {
  element?: Element;
  execute?: boolean;
  autoAimed?: boolean;
  applyPassive?: boolean;
  source?: string;
}

/** Internal runtime contract passed from the engine into pure mechanics helpers. */
export interface SimRuntime {
  state: SimState;
  tracker: AttemptTracker;
  emit: (type: SimEventType, data?: Record<string, unknown>, extra?: Partial<SimEvent>) => SimEvent;
  addEffect: (
    kind: string,
    pos: Vec2,
    durationMs: number,
    extra?: Partial<VisualEffect>,
  ) => VisualEffect;
  dealDummyDamage: (amount: number, source: string, opts?: DamageOptions) => number;
}
