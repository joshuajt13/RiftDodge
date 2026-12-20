/**
 * RiftDodge — Shared Contract
 * -----------------------------------------------------------------------------
 * Single source of truth for types, data tables, and tuning constants shared by
 * the simulation engine, input layer, renderer/characters, VFX, audio, UI,
 * persistence, and tests.
 *
 * Keep this file dependency-free (no React, no DOM, no engine imports) so it
 * can be imported from anywhere including headless Vitest runs.
 */

/* ========================================================================== *
 * Geometry & fundamentals
 * ========================================================================== */

export interface Vec2 {
  x: number;
  y: number;
}

/** Fixed simulation step (seconds). The engine ticks at 60 Hz. */
export const TICK_RATE = 60;
export const TICK_DT = 1 / TICK_RATE;

/** Default arena dimensions in world units (pixels at 1x camera zoom) — confined pirate-harbor mid-lane corridor (1600×820). */
export const ARENA_WIDTH = 1600;
export const ARENA_HEIGHT = 820;

/** Tier 1 boots movement speed baseline in world units per second — calibrated to true League Tier 1 boots pacing (~38% slower than 355) for the 30px-diameter champion canvas: 220 world px/s. */
export const TIER1_BOOTS_SPEED = 220;

/* ========================================================================== *
 * Champion
 * ========================================================================== */

export interface ChampionDef {
  id: 'vaelor';
  name: string;
  title: string;
  archetype: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  executeColor: string;
  baseSpeed: number;
  hitboxRadius: number;
}

export const VAELOR_CHAMPION: ChampionDef = {
  id: 'vaelor',
  name: 'Vaelor',
  title: 'Abyssal Harpooner',
  archetype: 'Hook Assassin',
  primaryColor: '#10b981',
  secondaryColor: '#063b33',
  accentColor: '#e8b954',
  executeColor: '#f43f5e',
  baseSpeed: TIER1_BOOTS_SPEED,
  hitboxRadius: 15,
};

/* ========================================================================== *
 * Game modes
 * ========================================================================== */

export type GameModeId = 'hook-arena' | 'hook-drill' | 'combo-chain' | 'practice';

export interface GameModeDef {
  id: GameModeId;
  name: string;
  subtitle: string;
  description: string;
  /** Whether enemy skillshots are spawned during the mode. */
  hasIncomingShots: boolean;
  /** Sandbox mode: no failure state, free cooldown resets. */
  isSandbox: boolean;
  accentColor: string;
}

export const GAME_MODES: GameModeDef[] = [
  {
    id: 'hook-arena',
    name: 'Hook Arena',
    subtitle: 'Dodge, hook, execute',
    description:
      'Dodge incoming skillshots, land Tide Bolts, and chain Deep X 1-shot executes.',
    hasIncomingShots: true,
    isSandbox: false,
    accentColor: '#2ef2b2',
  },
  {
    id: 'hook-drill',
    name: 'Hook Drill',
    subtitle: 'Sharpen the harpoon',
    description:
      'No incoming fire — pure Tide Bolt aim, cooldown refund, and Riptide Echo stun practice on strafing dummies.',
    hasIncomingShots: false,
    isSandbox: false,
    accentColor: '#e8b954',
  },
  {
    id: 'combo-chain',
    name: 'Combo Chain',
    subtitle: 'Hook, dash, execute',
    description:
      'Tight combo windows under live fire. Chain Tide Bolts into Riptide Echo stuns and Deep X 1-shot executes for bonus score.',
    hasIncomingShots: true,
    isSandbox: false,
    accentColor: '#f43f5e',
  },
  {
    id: 'practice',
    name: 'Practice Range',
    subtitle: 'Open grounds, zero pressure',
    description:
      'A sandbox arena with toggled incoming shots, free cooldown resets, and static dummies for testing every tool.',
    hasIncomingShots: false,
    isSandbox: true,
    accentColor: '#34d399',
  },
];

export const DEFAULT_GAME_MODE: GameModeId = 'hook-arena';

export function getGameMode(id: GameModeId): GameModeDef {
  return GAME_MODES.find((m) => m.id === id) ?? GAME_MODES[0];
}

/* ========================================================================== *
 * Difficulty
 * ========================================================================== */

export type DifficultyId = 'chill' | 'standard' | 'intense' | 'apex';

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  description: string;
  /** Multiplier applied to spawn rate and projectile speed. */
  scale: number;
  /** Score multiplier for leaderboards. */
  scoreMultiplier: number;
  accentColor: string;
}

export const DIFFICULTIES: DifficultyDef[] = [
  {
    id: 'chill',
    name: 'Chill',
    description: 'Wide telegraphs and generous gaps. Learn the harpoon.',
    scale: 0.78,
    scoreMultiplier: 0.8,
    accentColor: '#34d399',
  },
  {
    id: 'standard',
    name: 'Standard',
    description: 'The tuned baseline experience.',
    scale: 1,
    scoreMultiplier: 1,
    accentColor: '#14b8a6',
  },
  {
    id: 'intense',
    name: 'Intense',
    description: 'Faster patterns, tighter windows, smarter leads.',
    scale: 1.28,
    scoreMultiplier: 1.35,
    accentColor: '#fb923c',
  },
  {
    id: 'apex',
    name: 'Apex',
    description: 'Maximum pressure for players chasing Leviathan rank.',
    scale: 1.6,
    scoreMultiplier: 1.75,
    accentColor: '#fb7185',
  },
];

export const DEFAULT_DIFFICULTY: DifficultyId = 'standard';

export function getDifficulty(id: DifficultyId): DifficultyDef {
  return DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[1];
}

/* ========================================================================== *
 * Rank tiers
 * ========================================================================== */

export interface RankTier {
  name: string;
  minScore: number;
  color: string;
}

export const RANK_TIERS: RankTier[] = [
  { name: 'Spark', minScore: 0, color: '#94a3b8' },
  { name: 'Tide', minScore: 1500, color: '#38bdf8' },
  { name: 'Riptide', minScore: 4000, color: '#14b8a6' },
  { name: 'Phantom', minScore: 8000, color: '#a78bfa' },
  { name: 'Abyssal', minScore: 14000, color: '#f5c86b' },
  { name: 'Leviathan', minScore: 22000, color: '#f43f5e' },
];

/** Returns the highest rank tier unlocked by the given score. */
export function getRankForScore(score: number): RankTier {
  let tier = RANK_TIERS[0];
  for (const candidate of RANK_TIERS) {
    if (score >= candidate.minScore) tier = candidate;
    else break;
  }
  return tier;
}

/* ========================================================================== *
 * Settings
 * ========================================================================== */

/**
 * Keybind values are DOM `KeyboardEvent.code` strings (physical keys),
 * e.g. 'KeyS', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyF', 'Space', 'KeyY', 'KeyT', 'KeyC'.
 */
export interface Keybinds {
  stop: string;
  skillQ: string;
  skillW: string;
  skillE: string;
  skillR: string;
  blink: string;
  centerCamera: string;
  toggleCameraLock: string;
  quickRestart: string;
  resetCooldowns: string;
}

export const DEFAULT_KEYBINDS: Keybinds = {
  stop: 'KeyS',
  skillQ: 'KeyQ',
  skillW: 'KeyW',
  skillE: 'KeyE',
  skillR: 'KeyR',
  blink: 'KeyF',
  centerCamera: 'Space',
  toggleCameraLock: 'KeyY',
  quickRestart: 'KeyT',
  resetCooldowns: 'KeyC',
};

export interface MouseSettings {
  /** Cursor reticle scale multiplier (0.5 – 2.0). */
  cursorScale: number;
  /** Pointer movement sensitivity multiplier (0.2 – 2.5). */
  mouseSpeed: number;
  /** Edge-pan / unlocked camera speed multiplier (0.2 – 2.0). */
  cameraMoveSpeed: number;
  cameraLocked: boolean;
  usePointerLock: boolean;
  clickDragMove: boolean;
  showHitboxes: boolean;
  showRangeIndicators: boolean;
  /** 0 – 1. */
  sfxVolume: number;
  sfxMuted: boolean;
  /** D-006: zero ability cooldowns (Q tracks auto-attack cadence). */
  zeroCooldowns: boolean;
  keybinds: Keybinds;
}

export const DEFAULT_MOUSE_SETTINGS: MouseSettings = {
  cursorScale: 1,
  mouseSpeed: 1,
  cameraMoveSpeed: 1,
  cameraLocked: false,
  usePointerLock: false,
  clickDragMove: true,
  showHitboxes: false,
  showRangeIndicators: true,
  sfxVolume: 0.7,
  sfxMuted: false,
  zeroCooldowns: false,
  keybinds: { ...DEFAULT_KEYBINDS },
};

/** Clamp ranges for settings sliders; shared by UI + persistence sanitizers. */
export const SETTING_LIMITS = {
  cursorScale: { min: 0.5, max: 2, step: 0.05 },
  mouseSpeed: { min: 0.2, max: 2.5, step: 0.05 },
  cameraMoveSpeed: { min: 0.2, max: 2, step: 0.05 },
  sfxVolume: { min: 0, max: 1, step: 0.05 },
} as const;

/* ========================================================================== *
 * Simulation entities
 * ========================================================================== */

export type ProjectileKind = 'bolt' | 'aoe_ring' | 'beam' | 'grab_arm' | 'spear';

export interface EnemyProjectile {
  id: string;
  kind: ProjectileKind;
  pos: Vec2;
  vel: Vec2;
  /** Spawn point, used for beam origins and AoE ring centers. */
  origin: Vec2;
  /** Collision radius for bolts/rings; visual thickness hint otherwise. */
  radius: number;
  /** Beam length in world units (beam only). */
  length?: number;
  /** Beam / trail width (beam / bolt). */
  width?: number;
  /** Direction of travel or beam aim, in radians. */
  angle: number;
  /** Scalar speed (world units / second). */
  speed: number;
  /** Seconds since spawn. */
  age: number;
  /** Lifetime in seconds; projectile expires when age >= maxAge. */
  maxAge: number;
  /** Seconds of warning/pre-fire before the hitbox becomes live. */
  telegraphDuration: number;
  /** True once the projectile is live and can damage the player. */
  active: boolean;
  /** Already rewarded a graze this projectile. */
  grazed: boolean;
  /** Already counted as a dodge (expired or passed without hitting). */
  dodged: boolean;
  color: string;
}

export interface HarpoonProjectile {
  id: string;
  pos: Vec2;
  origin: Vec2;
  vel: Vec2;
  angle: number;
  speed: number;
  maxRange: number;
  traveled: number;
  radius: number;
  age: number;
  maxAge: number;
  /** Legacy compatibility field for the linear Tide Bolt (tap skewer timing). */
  isTapSkewer: boolean;
  /** Enemy dummy currently hooked/pulled, if any. */
  hitTargetId: string | null;
  pulling: boolean;
  pullTimer: number;
}

export interface UndertowEcho {
  id: string;
  originPos: Vec2;
  pos: Vec2;
  delayTimer: number;
  maxDelay: number;
  returning: boolean;
  speed: number;
  stunRadius: number;
  hitTargetIds: string[];
  trailPoints: Vec2[];
}

export interface ExecuteZone {
  id: string;
  pos: Vec2;
  age: number;
  delay: number;
  detonated: boolean;
  armLength: number;
  armWidth: number;
  executedCount: number;
  fadeTimer: number;
  maxFade: number;
}

export interface EnemyDummy {
  id: string;
  pos: Vec2;
  vel: Vec2;
  homePos: Vec2;
  strafePhase: number;
  strafeSpeed: number;
  radius: number;
  hp: number;
  maxHp: number;
  /** Fraction of max HP below which Deep X executes. */
  executeThreshold: number;
  stunnedTimer: number;
  pulledTimer: number;
  pullDest: Vec2 | null;
  hitFlash: number;
  value: number;
  alive: boolean;
  respawnTimer: number;
}

export type AmbusherKind = 'dredger' | 'stalker';
export type AmbusherPhase = 'entering' | 'windup' | 'recover' | 'retreating';

/** Fog-of-war edge ambusher that steps into view, fires a skillshot, and retreats. */
export interface Ambusher {
  id: string;
  kind: AmbusherKind;
  phase: AmbusherPhase;
  pos: Vec2;
  spawnPos: Vec2;
  stopPos: Vec2;
  facingAngle: number;
  radius: number;
  phaseTimer: number;
  windupDuration: number;
  recoverDuration: number;
  speed: number;
  fogAlpha: number;
  fired: boolean;
}

export interface FootstepDecal {
  pos: Vec2;
  angle: number;
  side: 'left' | 'right';
  age: number;
  maxAge: number;
}

export type MoveMarkerKind = 'move' | 'stop' | 'blink' | 'dash';

export interface MoveMarker {
  id: string;
  pos: Vec2;
  age: number;
  maxAge: number;
  kind: MoveMarkerKind;
}

export interface Afterimage {
  pos: Vec2;
  angle: number;
  alpha: number;
  color: string;
}

export type PlayerCastKind = 'q_charge' | 'q_cast' | 'w' | 'e' | 'r' | 'blink';

export interface PlayerState {
  pos: Vec2;
  vel: Vec2;
  facingAngle: number;
  moveTarget: Vec2 | null;
  isMoving: boolean;
  isStopped: boolean;
  stopPoseTimer: number;
  walkPhase: number;
  footstepDistAcc: number;
  lastFootSide: 'left' | 'right';
  baseSpeed: number;
  currentSpeed: number;
  radius: number;
  grazeRadius: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  hitFlashTimer: number;
  castAnimTimer: number;
  castKind: PlayerCastKind | null;
  qCooldown: number;
  qMaxCooldown: number;
  qCharging: boolean;
  qChargeTime: number;
  qMaxCharge: number;
  qMaxHold: number;
  qAimAngle: number;
  wCooldown: number;
  wMaxCooldown: number;
  wActiveTimer: number;
  wDuration: number;
  eCooldown: number;
  eMaxCooldown: number;
  eDashTimer: number;
  eDashDir: Vec2;
  rCooldown: number;
  rMaxCooldown: number;
  rResetTimer: number;
  rResetMaxTimer: number;
  rResetCharges: number;
  blinkCooldown: number;
  blinkMaxCooldown: number;
  afterimages: Afterimage[];
}

export interface CameraState {
  x: number;
  y: number;
  locked: boolean;
  shake: number;
}

/* ========================================================================== *
 * Run statistics
 * ========================================================================== */

export interface RunStats {
  /** Seconds survived this run. */
  elapsed: number;
  score: number;
  hooksLanded: number;
  hooksFired: number;
  stunsLanded: number;
  executesLanded: number;
  executeChain: number;
  maxExecuteChain: number;
  dodges: number;
  grazes: number;
  hitsTaken: number;
  combo: number;
  maxCombo: number;
  /** Run-clock timestamps (seconds) of player input commands, for APM calc. */
  inputTimestamps: number[];
  currentApm: number;
  peakApm: number;
}

export function createEmptyRunStats(): RunStats {
  return {
    elapsed: 0,
    score: 0,
    hooksLanded: 0,
    hooksFired: 0,
    stunsLanded: 0,
    executesLanded: 0,
    executeChain: 0,
    maxExecuteChain: 0,
    dodges: 0,
    grazes: 0,
    hitsTaken: 0,
    combo: 0,
    maxCombo: 0,
    inputTimestamps: [],
    currentApm: 0,
    peakApm: 0,
  };
}

/* ========================================================================== *
 * Events (VFX / audio / UI feedback bus)
 * ========================================================================== */

export type GameEventType =
  | 'move_click'
  | 'stop_cmd'
  | 'q_charge_start'
  | 'q_cast'
  | 'q_hook_hit'
  | 'w_surge'
  | 'e_dash'
  | 'e_echo_return'
  | 'e_stun'
  | 'r_cast'
  | 'r_execute'
  | 'r_hit'
  | 'blink'
  | 'graze'
  | 'player_hit'
  | 'game_over'
  | 'ambusher_appear'
  | 'grab_cast'
  | 'spear_cast';

/**
 * Structured event emitted by the simulation tick.
 * `pos` is in world coordinates; `value` carries event-specific magnitude
 * (score delta, damage, combo, etc.).
 */
export interface GameEvent {
  type: GameEventType;
  pos?: Vec2;
  angle?: number;
  color?: string;
  value?: number;
}

/* ========================================================================== *
 * Game state
 * ========================================================================== */

export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover';

export interface GameState {
  phase: GamePhase;
  mode: GameModeId;
  difficulty: DifficultyId;
  arenaWidth: number;
  arenaHeight: number;
  /** Simulation tick counter (monotonic within a run). */
  tick: number;
  player: PlayerState;
  camera: CameraState;
  harpoons: HarpoonProjectile[];
  echoes: UndertowEcho[];
  executeZones: ExecuteZone[];
  dummies: EnemyDummy[];
  ambushers: Ambusher[];
  /** Countdown to next fog-of-war ambusher spawn, in seconds. */
  ambusherTimer: number;
  projectiles: EnemyProjectile[];
  moveMarkers: MoveMarker[];
  footsteps: FootstepDecal[];
  stats: RunStats;
  /** Countdown to next enemy projectile spawn, in seconds. */
  spawnTimer: number;
  incomingEnabled: boolean;
  /** D-006: zero ability cooldowns active for this run. */
  zeroCooldowns: boolean;
  /** Difficulty ramp accumulated over the run. */
  difficultyScale: number;
  /** Events emitted during the current tick; consumers drain + clear. */
  events: GameEvent[];
  /** Deterministic PRNG state (seeded per run). */
  rngState: number;
}

/* ========================================================================== *
 * Persistence
 * ========================================================================== */

export interface HighScoreEntry {
  mode: GameModeId;
  difficulty: DifficultyId;
  score: number;
  executes: number;
  /** ISO-8601 timestamp. */
  date: string;
  rank: string;
}

/* ========================================================================== *
 * Input commands
 * ========================================================================== */

export type InputCommand =
  | { type: 'move'; worldPos: Vec2 }
  | { type: 'stop' }
  | { type: 'q_press'; worldPos: Vec2 }
  | { type: 'q_aim'; worldPos: Vec2 }
  | { type: 'q_release'; worldPos: Vec2 }
  | { type: 'cast_w' }
  | { type: 'cast_e'; worldPos: Vec2 }
  | { type: 'cast_r'; worldPos: Vec2 }
  | { type: 'blink'; worldPos: Vec2 }
  | { type: 'reset_cooldowns' }
  | { type: 'set_zero_cooldowns'; enabled: boolean };
