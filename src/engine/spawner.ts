/**
 * RiftDodge — Modes, dummies & telegraphed hostile skillshots
 * -----------------------------------------------------------------------------
 * Pure TypeScript. Every random decision comes from the seeded PRNG on
 * `GameState.rngState`, so identical seeds + inputs replay identically.
 */

import type {
  Ambusher,
  AmbusherKind,
  EnemyDummy,
  EnemyProjectile,
  GameModeId,
  GameState,
  ProjectileKind,
  Vec2,
} from '../types/game';
import { getDifficulty, getGameMode } from '../types/game';
import {
  clamp,
  clampToArenaPoint,
  dist,
  nextRandom,
  randInt,
  randRange,
} from './math';

/* ========================================================================== *
 * Constants
 * ========================================================================== */

export const PROJECTILE_COLORS: Record<ProjectileKind, string> = {
  bolt: '#ff5a1f',
  aoe_ring: '#ff7b1c',
  beam: '#c084fc',
  grab_arm: '#e8b954',
  spear: '#5eead4',
};

const MAX_LIVE_PROJECTILES = 80;
const ARENA_EDGE_MARGIN = 30;
const RING_ACTIVE_WINDOW = 0.18;
const BEAM_ACTIVE_WINDOW = 0.28;
const BEAM_LENGTH = 2400;

const DUMMY_RADIUS = 26;
const DUMMY_EXECUTE_THRESHOLD = 360;
const DUMMY_STRAFE_RADIUS = 110;
const DUMMY_STRAFE_Y_RATIO = 0.62;
const DUMMY_DETECT_RANGE = 680;
const DUMMY_CHASE_BASE_SPEED = 95;
export const MIN_DUMMY_SPAWN_DIST = 460;

/* Fog-of-war ambushers (D-010) */
const AMBUSHER_BASE_INTERVAL = 4.2;
const AMBUSHER_MIN_INTERVAL = 2.1;
const AMBUSHER_INITIAL_DELAY = 3.0;
const MAX_LIVE_AMBUSHERS = 3;
const AMBUSHER_MIN_SPAWN_DIST = 460;
const AMBUSHER_MIN_STOP_DIST = 230;

/* ========================================================================== *
 * Per-state deterministic id counters
 * ========================================================================== */

const idCounters = new WeakMap<GameState, number>();

function nextId(state: GameState, prefix: string): string {
  const seq = (idCounters.get(state) ?? 0) + 1;
  idCounters.set(state, seq);
  return `${prefix}-${state.tick}-${seq}`;
}

/* ========================================================================== *
 * Mode spawn configuration
 * ========================================================================== */

export interface ModeSpawnConfig {
  /** Seconds between waves at scale 1. */
  baseInterval: number;
  /** Lower bound for the wave interval as difficulty ramps. */
  minInterval: number;
  /** Base projectiles per wave (inclusive range). */
  countMin: number;
  countMax: number;
  /** Relative likelihood for each skillshot archetype. */
  weights: Record<ProjectileKind, number>;
  /** Grace delay before the first wave. */
  initialDelay: number;
}

export const MODE_SPAWN_CONFIGS: Record<GameModeId, ModeSpawnConfig> = {
  'hook-arena': {
    baseInterval: 1.7,
    minInterval: 0.65,
    countMin: 1,
    countMax: 2,
    weights: { bolt: 0.5, aoe_ring: 0.28, beam: 0.22, grab_arm: 0, spear: 0 },
    initialDelay: 1.6,
  },
  'hook-drill': {
    baseInterval: 3.2,
    minInterval: 2.0,
    countMin: 1,
    countMax: 1,
    weights: { bolt: 1, aoe_ring: 0, beam: 0, grab_arm: 0, spear: 0 },
    initialDelay: 2.2,
  },
  'combo-chain': {
    baseInterval: 2.3,
    minInterval: 1.1,
    countMin: 1,
    countMax: 1,
    weights: { bolt: 1, aoe_ring: 0, beam: 0, grab_arm: 0, spear: 0 },
    initialDelay: 2.0,
  },
  practice: {
    baseInterval: 2.2,
    minInterval: 1.0,
    countMin: 1,
    countMax: 1,
    weights: { bolt: 1, aoe_ring: 0, beam: 0, grab_arm: 0, spear: 0 },
    initialDelay: 1.8,
  },
};

export function getModeSpawnConfig(mode: GameModeId): ModeSpawnConfig {
  return MODE_SPAWN_CONFIGS[getGameMode(mode).id];
}

/** Difficulty scale multiplied by the run's accumulated ramp (bounded). */
function combinedScale(state: GameState): number {
  const diff = getDifficulty(state.difficulty);
  const ramp = Number.isFinite(state.difficultyScale) ? Math.max(1, state.difficultyScale) : 1;
  return Math.min(2.6, diff.scale * ramp);
}

/* ========================================================================== *
 * Dummies
 * ========================================================================== */

interface DummySpawnOptions {
  pos: Vec2;
  hp: number;
  executeThreshold?: number;
  strafeSpeed?: number;
  radius?: number;
}

/** Create and register a single enemy dummy. */
export function spawnDummy(state: GameState, opts: DummySpawnOptions): EnemyDummy {
  const pos = clampToArenaPoint(
    state.arenaWidth,
    state.arenaHeight,
    opts.pos,
    DUMMY_RADIUS + 40,
  );
  const maxHp = Math.max(1, Math.round(opts.hp));
  const dummy: EnemyDummy = {
    id: nextId(state, 'dummy'),
    pos: { ...pos },
    vel: { x: 0, y: 0 },
    homePos: { ...pos },
    strafePhase: 0,
    strafeSpeed: opts.strafeSpeed ?? 0,
    radius: opts.radius ?? DUMMY_RADIUS,
    hp: maxHp,
    maxHp,
    executeThreshold: opts.executeThreshold ?? DUMMY_EXECUTE_THRESHOLD,
    stunnedTimer: 0,
    pulledTimer: 0,
    pullDest: null,
    hitFlash: 0,
    value: 100,
    alive: true,
    respawnTimer: 0,
  };
  state.dummies.push(dummy);
  return dummy;
}

/**
 * Deterministically pick a dummy spawn position at least `minDist` px from the
 * player. Tries random arena candidates, then falls back to a point along
 * `fallbackAngle`, then the farthest arena corner.
 */
export function pickFarDummyPos(
  state: GameState,
  minDist = MIN_DUMMY_SPAWN_DIST,
  fallbackAngle = 0,
): Vec2 {
  const w = state.arenaWidth;
  const h = state.arenaHeight;
  const margin = DUMMY_RADIUS + 80;
  const playerPos = state.player.pos;

  for (let attempt = 0; attempt < 16; attempt++) {
    const candidate = clampToArenaPoint(
      w,
      h,
      { x: nextRandom(state) * w, y: nextRandom(state) * h },
      margin,
    );
    if (dist(candidate, playerPos) >= minDist) return candidate;
  }

  const along = clampToArenaPoint(
    w,
    h,
    {
      x: playerPos.x + Math.cos(fallbackAngle) * (minDist + 80),
      y: playerPos.y + Math.sin(fallbackAngle) * (minDist + 80),
    },
    margin,
  );
  if (dist(along, playerPos) >= minDist) return along;

  const corners: Vec2[] = [
    { x: margin, y: margin },
    { x: w - margin, y: margin },
    { x: margin, y: h - margin },
    { x: w - margin, y: h - margin },
  ];
  let farthest = corners[0];
  let farthestDist = dist(farthest, playerPos);
  for (let i = 1; i < corners.length; i++) {
    const d = dist(corners[i], playerPos);
    if (d > farthestDist) {
      farthest = corners[i];
      farthestDist = d;
    }
  }
  return { ...farthest };
}

/** Compute a spread-out deterministic arena position around the center. */
function ringPosition(state: GameState, index: number, total: number): Vec2 {
  const cx = state.arenaWidth / 2;
  const cy = state.arenaHeight / 2;
  const angle = (index / Math.max(1, total)) * Math.PI * 2 + randRange(state, -0.18, 0.18);
  const rx = randRange(state, 340, 500);
  const ry = randRange(state, 230, 340);
  const candidate = clampToArenaPoint(
    state.arenaWidth,
    state.arenaHeight,
    { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry },
    DUMMY_RADIUS + 100,
  );
  if (dist(candidate, state.player.pos) >= MIN_DUMMY_SPAWN_DIST) return candidate;
  return pickFarDummyPos(state, MIN_DUMMY_SPAWN_DIST, angle);
}

function randomStrafe(state: GameState, min: number, max: number): number {
  const sign = nextRandom(state) < 0.5 ? -1 : 1;
  return sign * randRange(state, min, max);
}

/** Populate the arena with the mode's starting dummy roster. */
export function createModeDummies(state: GameState): EnemyDummy[] {
  state.dummies = [];

  switch (state.mode) {
    case 'hook-arena': {
      // 4 strafing dummies: two at 450–650 HP, two tanky at 900 HP.
      for (let i = 0; i < 4; i++) {
        const hp = i < 2 ? Math.round(randRange(state, 450, 650)) : 900;
        spawnDummy(state, {
          pos: ringPosition(state, i, 4),
          hp,
          executeThreshold: DUMMY_EXECUTE_THRESHOLD,
          strafeSpeed: randomStrafe(state, 0.55, 0.9),
        });
      }
      break;
    }

    case 'hook-drill': {
      // 5 agile strafing dummies, no incoming fire.
      for (let i = 0; i < 5; i++) {
        spawnDummy(state, {
          pos: ringPosition(state, i, 5),
          hp: 900,
          executeThreshold: DUMMY_EXECUTE_THRESHOLD,
          strafeSpeed: randomStrafe(state, 0.95, 1.45),
        });
      }
      break;
    }

    case 'combo-chain': {
      // 5 dummies at 320–520 HP, right at/near execute threshold for R chains.
      for (let i = 0; i < 5; i++) {
        const hp = Math.round(randRange(state, 320, 520));
        spawnDummy(state, {
          pos: ringPosition(state, i, 5),
          hp,
          executeThreshold: DUMMY_EXECUTE_THRESHOLD,
          strafeSpeed: randomStrafe(state, 0.45, 0.78),
        });
      }
      break;
    }

    case 'practice':
    default: {
      // 4 dummies: 1 stationary, 2 strafing, 1 low-HP (280) execute dummy.
      spawnDummy(state, {
        pos: ringPosition(state, 0, 4),
        hp: 900,
        executeThreshold: DUMMY_EXECUTE_THRESHOLD,
        strafeSpeed: 0,
      });
      spawnDummy(state, {
        pos: ringPosition(state, 1, 4),
        hp: 900,
        executeThreshold: DUMMY_EXECUTE_THRESHOLD,
        strafeSpeed: randomStrafe(state, 0.45, 0.72),
      });
      spawnDummy(state, {
        pos: ringPosition(state, 2, 4),
        hp: 900,
        executeThreshold: DUMMY_EXECUTE_THRESHOLD,
        strafeSpeed: randomStrafe(state, 0.45, 0.72),
      });
      spawnDummy(state, {
        pos: ringPosition(state, 3, 4),
        hp: 280,
        executeThreshold: DUMMY_EXECUTE_THRESHOLD,
        strafeSpeed: 0,
      });
      break;
    }
  }

  return state.dummies;
}

/** Advance dummy strafing, pulls, stuns, hit flashes, and respawns. */
export function updateDummies(state: GameState, dt: number): void {
  const w = state.arenaWidth;
  const h = state.arenaHeight;

  for (const dummy of state.dummies) {
    if (!dummy.alive) {
      dummy.respawnTimer = Math.max(0, dummy.respawnTimer - dt);
      if (dummy.respawnTimer <= 0) {
        const respawnPos = pickFarDummyPos(
          state,
          MIN_DUMMY_SPAWN_DIST,
          nextRandom(state) * Math.PI * 2,
        );
        dummy.alive = true;
        dummy.hp = dummy.maxHp;
        dummy.homePos = { ...respawnPos };
        dummy.pos = { ...respawnPos };
        dummy.vel = { x: 0, y: 0 };
        dummy.stunnedTimer = 0;
        dummy.pulledTimer = 0;
        dummy.pullDest = null;
        dummy.hitFlash = 0;
        dummy.strafePhase = 0;
      }
      continue;
    }

    if (dummy.hitFlash > 0) dummy.hitFlash = Math.max(0, dummy.hitFlash - dt * 4);
    if (dummy.stunnedTimer > 0) {
      dummy.stunnedTimer = Math.max(0, dummy.stunnedTimer - dt);
    }

    if (dummy.pulledTimer > 0) {
      dummy.pulledTimer = Math.max(0, dummy.pulledTimer - dt);
      dummy.pos.x += dummy.vel.x * dt;
      dummy.pos.y += dummy.vel.y * dt;
      const clamped = clampToArenaPoint(w, h, dummy.pos, DUMMY_RADIUS + 8);
      dummy.pos.x = clamped.x;
      dummy.pos.y = clamped.y;
      if (dummy.pulledTimer <= 0) {
        if (dummy.pullDest) {
          const settled = clampToArenaPoint(w, h, dummy.pullDest, DUMMY_RADIUS + 8);
          dummy.pos.x = settled.x;
          dummy.pos.y = settled.y;
        }
        dummy.homePos = { ...dummy.pos };
        dummy.strafePhase = 0;
        dummy.vel = { x: 0, y: 0 };
        dummy.pullDest = null;
      }
      continue;
    }

    if (dummy.stunnedTimer > 0) {
      dummy.vel = { x: 0, y: 0 };
      continue;
    }

    if (dummy.strafeSpeed === 0) {
      dummy.pos.x = dummy.homePos.x;
      dummy.pos.y = dummy.homePos.y;
      dummy.vel = { x: 0, y: 0 };
      continue;
    }

    const dx = state.player.pos.x - dummy.pos.x;
    const dy = state.player.pos.y - dummy.pos.y;
    const d = Math.hypot(dx, dy);

    if (d <= DUMMY_DETECT_RANGE && d > 1e-4) {
      dummy.strafePhase += dummy.strafeSpeed * dt;
      const chaseSpeed = clamp(
        DUMMY_CHASE_BASE_SPEED * (0.75 + 0.35 * Math.abs(dummy.strafeSpeed)),
        80,
        140,
      );
      const nx = dx / d;
      const ny = dy / d;
      const weave = Math.sin(dummy.strafePhase * 2) * 26;
      const vx = nx * chaseSpeed + -ny * weave;
      const vy = ny * chaseSpeed + nx * weave;
      dummy.pos.x = clamp(
        dummy.pos.x + vx * dt,
        DUMMY_RADIUS + 24,
        w - DUMMY_RADIUS - 24,
      );
      dummy.pos.y = clamp(
        dummy.pos.y + vy * dt,
        DUMMY_RADIUS + 24,
        h - DUMMY_RADIUS - 24,
      );
      dummy.vel.x = vx;
      dummy.vel.y = vy;
      continue;
    }

    dummy.strafePhase += dummy.strafeSpeed * dt;
    const ph = dummy.strafePhase;
    const rx = DUMMY_STRAFE_RADIUS;
    const ry = DUMMY_STRAFE_RADIUS * DUMMY_STRAFE_Y_RATIO;
    const targetX = clamp(
      dummy.homePos.x + Math.cos(ph) * rx,
      DUMMY_RADIUS + 24,
      w - DUMMY_RADIUS - 24,
    );
    const targetY = clamp(
      dummy.homePos.y + Math.sin(ph) * ry,
      DUMMY_RADIUS + 24,
      h - DUMMY_RADIUS - 24,
    );
    const pdx = targetX - dummy.pos.x;
    const pdy = targetY - dummy.pos.y;
    const pd = Math.hypot(pdx, pdy);
    const maxStep =
      Math.max(120, Math.abs(dummy.strafeSpeed) * DUMMY_STRAFE_RADIUS) * dt;

    if (pd <= maxStep || pd < 1e-4) {
      dummy.pos.x = targetX;
      dummy.pos.y = targetY;
      dummy.vel.x = dt > 0 ? pdx / dt : 0;
      dummy.vel.y = dt > 0 ? pdy / dt : 0;
    } else {
      const speed = dt > 0 ? maxStep / dt : 0;
      const nx = pdx / pd;
      const ny = pdy / pd;
      const next = clampToArenaPoint(
        w,
        h,
        { x: dummy.pos.x + nx * maxStep, y: dummy.pos.y + ny * maxStep },
        DUMMY_RADIUS + 24,
      );
      dummy.pos.x = next.x;
      dummy.pos.y = next.y;
      dummy.vel.x = nx * speed;
      dummy.vel.y = ny * speed;
    }
  }
}

/* ========================================================================== *
 * Hostile skillshot spawners
 * ========================================================================== */

export interface BoltSpawnOptions {
  origin?: Vec2;
  angle?: number;
  speed?: number;
  radius?: number;
  telegraphDuration?: number;
  maxAge?: number;
  color?: string;
}

function pickRingPoint(state: GameState, minDistance: number, maxDistance: number): Vec2 {
  const playerPos = state.player.pos;
  for (let attempt = 0; attempt < 8; attempt++) {
    const angle = nextRandom(state) * Math.PI * 2;
    const distance = randRange(state, minDistance, maxDistance);
    const candidate = clampToArenaPoint(
      state.arenaWidth,
      state.arenaHeight,
      {
        x: playerPos.x + Math.cos(angle) * distance,
        y: playerPos.y + Math.sin(angle) * distance,
      },
      ARENA_EDGE_MARGIN,
    );
    if (dist(candidate, playerPos) >= 180) return candidate;
  }
  return clampToArenaPoint(
    state.arenaWidth,
    state.arenaHeight,
    { x: state.arenaWidth / 2, y: state.arenaHeight / 2 },
    ARENA_EDGE_MARGIN,
  );
}

/** Spawn a telegraphed linear bolt aimed at the player. */
export function spawnBolt(state: GameState, opts: BoltSpawnOptions = {}): EnemyProjectile {
  const scale = combinedScale(state);
  const player = state.player;
  const origin = opts.origin ? { ...opts.origin } : pickRingPoint(state, 480, 760);
  const speed = opts.speed ?? randRange(state, 250, 350) * scale;
  const radius = opts.radius ?? 19;
  const telegraphDuration = opts.telegraphDuration ?? 0.22;
  const maxAge = opts.maxAge ?? 5.0;

  let angle: number;
  if (opts.angle !== undefined) {
    angle = opts.angle;
  } else {
    angle = Math.atan2(player.pos.y - origin.y, player.pos.x - origin.x);
    angle += randRange(state, -0.035, 0.035);
  }

  const projectile: EnemyProjectile = {
    id: nextId(state, 'bolt'),
    kind: 'bolt',
    pos: { ...origin },
    vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
    origin: { ...origin },
    radius,
    width: radius * 2,
    angle,
    speed,
    age: 0,
    maxAge,
    telegraphDuration,
    active: false,
    grazed: false,
    dodged: false,
    color: opts.color ?? PROJECTILE_COLORS.bolt,
  };
  state.projectiles.push(projectile);
  return projectile;
}

export interface AoeRingSpawnOptions {
  pos?: Vec2;
  radius?: number;
  telegraphDuration?: number;
  activeDuration?: number;
  color?: string;
}

/** Spawn a delayed ground AoE ring near the player. */
export function spawnAoeRing(state: GameState, opts: AoeRingSpawnOptions = {}): EnemyProjectile {
  const scale = combinedScale(state);
  const player = state.player;
  const telegraphDuration =
    opts.telegraphDuration ?? Math.max(0.3, 0.95 / Math.max(0.35, scale));
  const activeDuration = opts.activeDuration ?? RING_ACTIVE_WINDOW;
  const radius = opts.radius ?? randRange(state, 68, 95);

  let center: Vec2;
  if (opts.pos) {
    center = clampToArenaPoint(state.arenaWidth, state.arenaHeight, opts.pos, 34);
  } else {
    const lead = randRange(state, 0.22, 0.55);
    const offsetAngle = nextRandom(state) * Math.PI * 2;
    const offsetMag = randRange(state, 140, 300);
    center = clampToArenaPoint(
      state.arenaWidth,
      state.arenaHeight,
      {
        x: player.pos.x + player.vel.x * lead + Math.cos(offsetAngle) * offsetMag,
        y: player.pos.y + player.vel.y * lead + Math.sin(offsetAngle) * offsetMag,
      },
      34,
    );
  }

  const projectile: EnemyProjectile = {
    id: nextId(state, 'aoe'),
    kind: 'aoe_ring',
    pos: { ...center },
    origin: { ...center },
    vel: { x: 0, y: 0 },
    radius,
    angle: nextRandom(state) * Math.PI * 2,
    speed: 0,
    age: 0,
    maxAge: telegraphDuration + activeDuration,
    telegraphDuration,
    active: false,
    grazed: false,
    dodged: false,
    color: opts.color ?? PROJECTILE_COLORS.aoe_ring,
  };
  state.projectiles.push(projectile);
  return projectile;
}

export interface BeamSpawnOptions {
  origin?: Vec2;
  angle?: number;
  width?: number;
  telegraphDuration?: number;
  activeDuration?: number;
  length?: number;
  color?: string;
}

function pickBeamOrigin(state: GameState): Vec2 {
  const player = state.player.pos;
  const w = state.arenaWidth;
  const h = state.arenaHeight;
  const edge = randInt(state, 0, 3);
  if (edge === 0 || edge === 1) {
    const y = clamp(player.y + randRange(state, -300, 300), 80, h - 80);
    return { x: edge === 0 ? 0 : w, y };
  }
  const x = clamp(player.x + randRange(state, -340, 340), 80, w - 80);
  return { x, y: edge === 2 ? 0 : h };
}

/** Spawn a charging wide beam fired from the arena edge across the arena. */
export function spawnBeam(state: GameState, opts: BeamSpawnOptions = {}): EnemyProjectile {
  const scale = combinedScale(state);
  const player = state.player;
  const telegraphDuration =
    opts.telegraphDuration ?? Math.max(0.28, 0.85 / Math.max(0.35, scale));
  const activeDuration = opts.activeDuration ?? BEAM_ACTIVE_WINDOW;
  const width = opts.width ?? randRange(state, 38, 52);
  const length = opts.length ?? BEAM_LENGTH;
  const origin = opts.origin ? { ...opts.origin } : pickBeamOrigin(state);

  let angle: number;
  if (opts.angle !== undefined) {
    angle = opts.angle;
  } else {
    angle = Math.atan2(player.pos.y - origin.y, player.pos.x - origin.x);
    angle += randRange(state, -0.02, 0.02);
  }

  const projectile: EnemyProjectile = {
    id: nextId(state, 'beam'),
    kind: 'beam',
    pos: { ...origin },
    origin: { ...origin },
    vel: { x: 0, y: 0 },
    radius: width / 2,
    length,
    width,
    angle,
    speed: 0,
    age: 0,
    maxAge: telegraphDuration + activeDuration,
    telegraphDuration,
    active: false,
    grazed: false,
    dodged: false,
    color: opts.color ?? PROJECTILE_COLORS.beam,
  };
  state.projectiles.push(projectile);
  return projectile;
}

/* ========================================================================== *
 * Fog-of-war ambushers (D-010)
 * ========================================================================== */

/** Spawn a fog-of-war ambusher that approaches, telegraphs, fires, and retreats. */
export function spawnAmbusher(
  state: GameState,
  kind?: AmbusherKind,
  angleOverride?: number,
): Ambusher {
  const chosenKind: AmbusherKind =
    kind ?? (nextRandom(state) < 0.5 ? 'dredger' : 'stalker');
  const baseAngle = angleOverride ?? nextRandom(state) * Math.PI * 2;
  const playerPos = state.player.pos;
  const distance = randRange(state, 520, 600);

  // Try the requested angle first, then rotate around the player until a
  // candidate clears the fog distance even when the player hugs a wall/corner.
  let spawnPos: Vec2 | null = null;
  let bestCandidate: Vec2 = { ...playerPos };
  let bestDist = -1;
  for (let i = 0; i <= 12; i++) {
    const candidateAngle =
      i === 0 ? baseAngle : baseAngle + (i * Math.PI * 2) / 12;
    const clamped = clampToArenaPoint(
      state.arenaWidth,
      state.arenaHeight,
      {
        x: playerPos.x + Math.cos(candidateAngle) * distance,
        y: playerPos.y + Math.sin(candidateAngle) * distance,
      },
      36,
    );
    const d = dist(clamped, playerPos);
    if (d > bestDist) {
      bestDist = d;
      bestCandidate = clamped;
    }
    if (d >= AMBUSHER_MIN_SPAWN_DIST) {
      spawnPos = clamped;
      break;
    }
  }
  const chosenSpawn = spawnPos ?? bestCandidate;

  const toPlayerX = playerPos.x - chosenSpawn.x;
  const toPlayerY = playerPos.y - chosenSpawn.y;
  const spawnDist = Math.hypot(toPlayerX, toPlayerY);
  const dirX = spawnDist > 1e-6 ? toPlayerX / spawnDist : -Math.cos(baseAngle);
  const dirY = spawnDist > 1e-6 ? toPlayerY / spawnDist : -Math.sin(baseAngle);

  const targetStopDist = randRange(state, 240, 300);
  const desiredWalkIn = Math.max(80, spawnDist - targetStopDist);
  let walkIn = desiredWalkIn;
  let stopPos: Vec2 = clampToArenaPoint(
    state.arenaWidth,
    state.arenaHeight,
    { x: chosenSpawn.x + dirX * walkIn, y: chosenSpawn.y + dirY * walkIn },
    60,
  );
  const stopDistInit = dist(stopPos, playerPos);
  if (stopDistInit < AMBUSHER_MIN_STOP_DIST || stopDistInit >= spawnDist) {
    // Margin clamping pushed the stop point too close to the player or back
    // onto the spawn ring: pull it back toward the spawn until it is valid.
    for (let step = 1; step <= 12; step++) {
      const candidateWalk = desiredWalkIn * (1 - step / 12);
      const candidate = clampToArenaPoint(
        state.arenaWidth,
        state.arenaHeight,
        { x: chosenSpawn.x + dirX * candidateWalk, y: chosenSpawn.y + dirY * candidateWalk },
        60,
      );
      const cd = dist(candidate, playerPos);
      if (cd >= AMBUSHER_MIN_STOP_DIST && cd < spawnDist) {
        walkIn = candidateWalk;
        stopPos = candidate;
        break;
      }
    }
    const fallbackDist = dist(stopPos, playerPos);
    if (fallbackDist < AMBUSHER_MIN_STOP_DIST || fallbackDist >= spawnDist) {
      const safeStopDist = Math.min(
        spawnDist - 1,
        Math.max(AMBUSHER_MIN_STOP_DIST, spawnDist - walkIn),
      );
      stopPos = {
        x: playerPos.x - dirX * safeStopDist,
        y: playerPos.y - dirY * safeStopDist,
      };
    }
  }

  const facingAngle = Math.atan2(playerPos.y - chosenSpawn.y, playerPos.x - chosenSpawn.x);
  const isDredger = chosenKind === 'dredger';
  const ambusher: Ambusher = {
    id: nextId(state, 'ambusher'),
    kind: chosenKind,
    phase: 'entering',
    pos: { ...chosenSpawn },
    spawnPos: { ...chosenSpawn },
    stopPos: { ...stopPos },
    facingAngle,
    radius: isDredger ? 26 : 20,
    phaseTimer: 0,
    windupDuration: isDredger ? 0.55 : 0.45,
    recoverDuration: isDredger ? 0.6 : 0.45,
    speed: isDredger ? 215 : 260,
    fogAlpha: 0,
    fired: false,
  };
  state.ambushers.push(ambusher);
  state.events.push({
    type: 'ambusher_appear',
    pos: { ...chosenSpawn },
    angle: facingAngle,
  });
  return ambusher;
}

/** Advance ambusher spawning and each ambusher's approach/fire/retreat cycle. */
export function updateAmbushers(state: GameState, dt: number): void {
  if (state.phase === 'playing' && state.incomingEnabled) {
    state.ambusherTimer -= dt;
    if (state.ambusherTimer <= 0 && state.ambushers.length < MAX_LIVE_AMBUSHERS) {
      spawnAmbusher(state);
      state.ambusherTimer = Math.max(
        AMBUSHER_MIN_INTERVAL,
        AMBUSHER_BASE_INTERVAL / Math.max(0.45, combinedScale(state)),
      );
    }
  }

  if (state.ambushers.length === 0) return;
  const remaining: Ambusher[] = [];
  const playerPos = state.player.pos;

  for (const amb of state.ambushers) {
    switch (amb.phase) {
      case 'entering': {
        const dx = amb.stopPos.x - amb.pos.x;
        const dy = amb.stopPos.y - amb.pos.y;
        const d = Math.hypot(dx, dy);
        const step = amb.speed * dt;
        if (d <= step || d < 1e-6) {
          amb.pos = { ...amb.stopPos };
          amb.phase = 'windup';
          amb.phaseTimer = 0;
          amb.fogAlpha = 1;
        } else {
          amb.pos.x += (dx / d) * step;
          amb.pos.y += (dy / d) * step;
          const totalWalk = Math.max(1, dist(amb.spawnPos, amb.stopPos));
          amb.fogAlpha = clamp(1 - dist(amb.pos, amb.stopPos) / totalWalk, 0, 1);
        }
        amb.facingAngle = Math.atan2(
          playerPos.y - amb.pos.y,
          playerPos.x - amb.pos.x,
        );
        remaining.push(amb);
        break;
      }

      case 'windup': {
        amb.pos = { ...amb.stopPos };
        amb.facingAngle = Math.atan2(
          playerPos.y - amb.pos.y,
          playerPos.x - amb.pos.x,
        );
        amb.phaseTimer += dt;
        if (amb.phaseTimer >= amb.windupDuration) {
          const isDredger = amb.kind === 'dredger';
          const speed = isDredger
            ? 560 * clamp(combinedScale(state), 0.85, 1.35)
            : 390 * clamp(combinedScale(state), 0.85, 1.25);
          const length = isDredger ? 760 : 1050;
          const angle = amb.facingAngle;
          const projectile: EnemyProjectile = {
            id: nextId(state, isDredger ? 'grab' : 'spear'),
            kind: isDredger ? 'grab_arm' : 'spear',
            pos: { ...amb.pos },
            origin: { ...amb.pos },
            angle,
            speed,
            vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
            radius: isDredger ? 17 : 11,
            width: isDredger ? 34 : 22,
            length,
            telegraphDuration: isDredger ? 0.06 : 0.05,
            active: false,
            age: 0,
            maxAge: length / speed,
            grazed: false,
            dodged: false,
            color: isDredger
              ? PROJECTILE_COLORS.grab_arm
              : PROJECTILE_COLORS.spear,
          };
          state.projectiles.push(projectile);
          state.events.push({
            type: isDredger ? 'grab_cast' : 'spear_cast',
            pos: { ...amb.pos },
            angle,
          });
          amb.fired = true;
          amb.phase = 'recover';
          amb.phaseTimer = 0;
        }
        remaining.push(amb);
        break;
      }

      case 'recover': {
        amb.phaseTimer += dt;
        if (amb.phaseTimer >= amb.recoverDuration) {
          amb.phase = 'retreating';
          amb.phaseTimer = 0;
        }
        remaining.push(amb);
        break;
      }

      case 'retreating': {
        const dx = amb.spawnPos.x - amb.pos.x;
        const dy = amb.spawnPos.y - amb.pos.y;
        const d = Math.hypot(dx, dy);
        const step = amb.speed * 1.05 * dt;
        if (d <= step || d <= 10) {
          amb.pos = { ...amb.spawnPos };
          break;
        }
        amb.pos.x += (dx / d) * step;
        amb.pos.y += (dy / d) * step;
        amb.facingAngle = Math.atan2(dy, dx);
        const totalWalk = Math.max(1, dist(amb.spawnPos, amb.stopPos));
        amb.fogAlpha = clamp(dist(amb.pos, amb.spawnPos) / totalWalk, 0, 1);
        if (dist(amb.pos, amb.spawnPos) <= 10) break;
        remaining.push(amb);
        break;
      }
    }
  }

  state.ambushers = remaining;
}

const KIND_ORDER: ProjectileKind[] = ['bolt', 'aoe_ring', 'beam'];

function pickWeightedKind(
  state: GameState,
  weights: Record<ProjectileKind, number>,
): ProjectileKind {
  let total = 0;
  for (const kind of KIND_ORDER) total += Math.max(0, weights[kind] ?? 0);
  if (total <= 0) return 'bolt';
  let roll = nextRandom(state) * total;
  for (const kind of KIND_ORDER) {
    roll -= Math.max(0, weights[kind] ?? 0);
    if (roll <= 0) return kind;
  }
  return KIND_ORDER[KIND_ORDER.length - 1];
}

/** Spawn one projectile of the requested archetype. */
export function spawnProjectileOfKind(
  state: GameState,
  kind: ProjectileKind,
): EnemyProjectile {
  switch (kind) {
    case 'aoe_ring':
      return spawnAoeRing(state);
    case 'beam':
      return spawnBeam(state);
    case 'bolt':
    default:
      return spawnBolt(state);
  }
}

/**
 * Advance the hostile wave timer and spawn mode-appropriate skillshots.
 * Practice mode starts with incoming shots disabled; the HUD may toggle
 * `state.incomingEnabled` on at any time.
 */
export function updateSpawner(state: GameState, dt: number): void {
  if (state.phase !== 'playing') return;
  if (!state.incomingEnabled) return;

  const cfg = getModeSpawnConfig(state.mode);
  const diff = getDifficulty(state.difficulty);
  const ramp = Number.isFinite(state.difficultyScale) ? Math.max(1, state.difficultyScale) : 1;
  const scale = Math.min(2.6, diff.scale * ramp);

  state.spawnTimer -= dt;
  if (state.spawnTimer > 0) return;

  const baseCount = randInt(state, cfg.countMin, cfg.countMax);
  const extra = Math.floor(Math.max(0, ramp - 1) * 1.6);
  const count = Math.min(4, baseCount + extra);
  for (let i = 0; i < count; i++) {
    if (state.projectiles.length >= MAX_LIVE_PROJECTILES) break;
    const kind = pickWeightedKind(state, cfg.weights);
    spawnProjectileOfKind(state, kind);
  }

  const interval = Math.max(cfg.minInterval, cfg.baseInterval / Math.max(0.35, scale));
  state.spawnTimer += interval;
  if (state.spawnTimer <= 0) state.spawnTimer = interval;
}

/** Expose the mode's default incoming-shot setting. */
export function defaultIncomingEnabled(mode: GameModeId): boolean {
  if (mode === 'practice') return false;
  if (mode === 'hook-drill') return false;
  return getGameMode(mode).hasIncomingShots;
}
