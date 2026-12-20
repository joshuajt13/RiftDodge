/**
 * RiftDodge — Deterministic fixed-timestep simulation engine
 * -----------------------------------------------------------------------------
 * 100% pure TypeScript: no DOM, Canvas, React, or browser globals. The engine
 * owns all gameplay rules:
 *   - Tier-1-boots grounded movement, right-click move, immediate `S` Stop
 *   - Q Tide Harpoon (instant-cast linear skillshot bolt)
 *   - W Abyssal Surge (decaying +40% movespeed burst)
 *   - E Riptide Echo (dash + delayed spectral echo stun line)
 *   - R Deep X Execute (X-shaped telegraph, guaranteed execute, blink, reset)
 *   - Flash blink, practice cooldown reset
 *   - Enemy dummies with execute thresholds and hostile telegraphed skillshots
 *
 * Events are never cleared by the tick loop. Consumers call `drainEvents(state)`
 * once per frame after ticking so command + tick events are delivered once.
 */

import type {
  DifficultyId,
  EnemyDummy,
  EnemyProjectile,
  ExecuteZone,
  GameEvent,
  GameModeId,
  GameState,
  HarpoonProjectile,
  InputCommand,
  MoveMarker,
  PlayerCastKind,
  RunStats,
  UndertowEcho,
  Vec2,
} from '../types/game';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  TICK_DT,
  TIER1_BOOTS_SPEED,
  VAELOR_CHAMPION,
  createEmptyRunStats,
  getDifficulty,
  getGameMode,
} from '../types/game';
import {
  clamp,
  clampToArenaPoint,
  dist,
  normalize,
  pointToSegmentDistance,
} from './math';
import {
  createModeDummies,
  defaultIncomingEnabled,
  getModeSpawnConfig,
  updateAmbushers,
  updateDummies,
  updateSpawner,
} from './spawner';

/* ========================================================================== *
 * Tuning constants
 * ========================================================================== */

const ARENA_MARGIN = 36;
const MAX_STEP_SECONDS = 5;
const MAX_SUBSTEP = TICK_DT;

const GRAZE_RADIUS_BONUS = 34;
const PLAYER_MAX_HP = 3;
const HIT_INVULN = 1.0;
const HIT_FLASH = 0.35;
const HIT_SHAKE = 14;

const Q_MAX_COOLDOWN = 0.18;
const Q_MAX_CHARGE = 1.6;
const Q_MAX_HOLD = 2.6;
const Q_BOLT_RANGE = 820;
const Q_BOLT_SPEED = 1650;
const Q_BOLT_RADIUS = 16;
const Q_HIT_CD_REFUND = 1.0;
const Q_CAST_ANIM = 0.1;
const HOOK_SCORE = 220;

const W_DURATION = 4.0;
const W_MAX_COOLDOWN = 8.5;
const W_MS_BONUS = 0.4;
const W_CAST_ANIM = 0.22;

const E_DASH_DURATION = 0.2;
const E_DASH_SPEED = 1450;
const E_MAX_COOLDOWN = 9.5;
const E_ECHO_DELAY = 0.85;
const E_ECHO_SPEED = 1280;
const E_STUN_RADIUS = 40;
const E_DAMAGE = 180;
const E_STUN_TIME = 1.25;
const E_SCORE = 240;
const E_CAST_ANIM = 0.25;

const R_MAX_COOLDOWN = 14.0;
const R_RESET_MAX_TIMER = 10.0;
const R_RANGE = 560;
const R_DELAY = 0.4;
const R_ARM_LENGTH = 115;
const R_ARM_WIDTH = 38;
const R_FADE = 0.55;
const R_EXECUTE_SCORE = 500;
const R_BLINK_SHAKE = 12;
const R_CAST_ANIM = 0.25;
const DUMMY_RESPAWN_TIME = 2.4;

const BLINK_RANGE = 250;
const BLINK_COOLDOWN = 10.0;
const BLINK_INVULN = 0.16;

const GRAZE_SCORE = 60;
const DODGE_SCORE = 40;
const APM_WINDOW = 15;

const FOOTSTEP_DISTANCE = 38;
const FOOTSTEP_MAX_AGE = 2.2;
const MAX_FOOTSTEPS = 40;
const MAX_MOVE_MARKERS = 64;
const MAX_AFTERIMAGES = 32;

/* ========================================================================== *
 * Per-entity bookkeeping (never stored on the serializable state contract)
 * ========================================================================== */

const entityCounters = new WeakMap<GameState, number>();
const harpoonHits = new WeakMap<HarpoonProjectile, Set<string>>();
const projectilesThatHit = new WeakSet<EnemyProjectile>();

function nextId(state: GameState, prefix: string): string {
  const seq = (entityCounters.get(state) ?? 0) + 1;
  entityCounters.set(state, seq);
  return `${prefix}-${state.tick}-${seq}`;
}

function emit(state: GameState, event: GameEvent): void {
  state.events.push(event);
}

/* ========================================================================== *
 * Creation
 * ========================================================================== */

export function createGameState(
  mode: GameModeId,
  difficulty: DifficultyId,
  seed?: number,
): GameState {
  const modeDef = getGameMode(mode);
  const diffDef = getDifficulty(difficulty);
  const spawnCfg = getModeSpawnConfig(modeDef.id);

  const arenaWidth = ARENA_WIDTH;
  const arenaHeight = ARENA_HEIGHT;
  const centerX = arenaWidth / 2;
  const centerY = arenaHeight / 2;

  // Explicit seeds keep runs 100% reproducible; omitted seeds get a fresh run seed.
  const rngState = (seed ?? (Date.now() >>> 0)) >>> 0;

  const state: GameState = {
    phase: 'playing',
    mode: modeDef.id,
    difficulty: diffDef.id,
    arenaWidth,
    arenaHeight,
    tick: 0,
    player: {
      pos: { x: centerX, y: centerY },
      vel: { x: 0, y: 0 },
      facingAngle: 0,
      moveTarget: null,
      isMoving: false,
      isStopped: false,
      stopPoseTimer: 0,
      walkPhase: 0,
      footstepDistAcc: 0,
      lastFootSide: 'right',
      baseSpeed: TIER1_BOOTS_SPEED,
      currentSpeed: TIER1_BOOTS_SPEED,
      radius: VAELOR_CHAMPION.hitboxRadius,
      grazeRadius: VAELOR_CHAMPION.hitboxRadius + GRAZE_RADIUS_BONUS,
      hp: PLAYER_MAX_HP,
      maxHp: PLAYER_MAX_HP,
      invulnTimer: 0,
      hitFlashTimer: 0,
      castAnimTimer: 0,
      castKind: null,
      qCooldown: 0,
      qMaxCooldown: Q_MAX_COOLDOWN,
      qCharging: false,
      qChargeTime: 0,
      qMaxCharge: Q_MAX_CHARGE,
      qMaxHold: Q_MAX_HOLD,
      qAimAngle: 0,
      wCooldown: 0,
      wMaxCooldown: W_MAX_COOLDOWN,
      wActiveTimer: 0,
      wDuration: W_DURATION,
      eCooldown: 0,
      eMaxCooldown: E_MAX_COOLDOWN,
      eDashTimer: 0,
      eDashDir: { x: 1, y: 0 },
      rCooldown: 0,
      rMaxCooldown: R_MAX_COOLDOWN,
      rResetTimer: 0,
      rResetMaxTimer: R_RESET_MAX_TIMER,
      rResetCharges: 0,
      blinkCooldown: 0,
      blinkMaxCooldown: BLINK_COOLDOWN,
      afterimages: [],
    },
    camera: {
      x: centerX,
      y: centerY,
      locked: true,
      shake: 0,
    },
    harpoons: [],
    echoes: [],
    executeZones: [],
    dummies: [],
    ambushers: [],
    ambusherTimer: 3.0,
    projectiles: [],
    moveMarkers: [],
    footsteps: [],
    stats: createEmptyRunStats(),
    spawnTimer: spawnCfg.initialDelay,
    incomingEnabled: defaultIncomingEnabled(modeDef.id),
    difficultyScale: 1,
    events: [],
    rngState,
    zeroCooldowns: false,
  };

  createModeDummies(state);
  return state;
}

/* ========================================================================== *
 * Commands
 * ========================================================================== */

function updateApm(state: GameState): void {
  const stats = state.stats;
  const cutoff = stats.elapsed - APM_WINDOW;
  while (stats.inputTimestamps.length > 0 && stats.inputTimestamps[0] < cutoff - 1e-9) {
    stats.inputTimestamps.shift();
  }
  const apm = stats.inputTimestamps.length * (60 / APM_WINDOW);
  stats.currentApm = apm;
  if (apm > stats.peakApm) stats.peakApm = apm;
}

function recordInput(state: GameState): void {
  state.stats.inputTimestamps.push(state.stats.elapsed);
  updateApm(state);
}

function addCombo(state: GameState, amount = 1): void {
  const stats = state.stats;
  stats.combo += amount;
  if (stats.combo > stats.maxCombo) stats.maxCombo = stats.combo;
}

function addMoveMarker(
  state: GameState,
  kind: MoveMarker['kind'],
  pos: Vec2,
  maxAge: number,
): void {
  state.moveMarkers.push({
    id: nextId(state, 'marker'),
    pos: { x: pos.x, y: pos.y },
    age: 0,
    maxAge,
    kind,
  });
  if (state.moveMarkers.length > MAX_MOVE_MARKERS) {
    state.moveMarkers.splice(0, state.moveMarkers.length - MAX_MOVE_MARKERS);
  }
}

function spawnAfterimage(state: GameState, pos: Vec2, alpha: number): void {
  const player = state.player;
  player.afterimages.push({
    pos: { x: pos.x, y: pos.y },
    angle: player.facingAngle,
    alpha,
    color: VAELOR_CHAMPION.primaryColor,
  });
  if (player.afterimages.length > MAX_AFTERIMAGES) {
    player.afterimages.splice(0, player.afterimages.length - MAX_AFTERIMAGES);
  }
}

function spawnBlinkAfterimages(state: GameState, from: Vec2, to: Vec2): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const previousFacing = state.player.facingAngle;
  for (let i = 1; i <= 4; i++) {
    const t = i / 5;
    const pos = {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    };
    state.player.afterimages.push({
      pos,
      angle: dist(from, to) > 1e-6 ? angle : previousFacing,
      alpha: 0.75 - i * 0.08,
      color: VAELOR_CHAMPION.primaryColor,
    });
  }
  if (state.player.afterimages.length > MAX_AFTERIMAGES) {
    state.player.afterimages.splice(0, state.player.afterimages.length - MAX_AFTERIMAGES);
  }
}

function spawnFootstep(state: GameState): void {
  const player = state.player;
  const side = player.lastFootSide === 'left' ? 'right' : 'left';
  player.lastFootSide = side;
  state.footsteps.push({
    pos: { x: player.pos.x, y: player.pos.y },
    angle: player.facingAngle,
    side,
    age: 0,
    maxAge: FOOTSTEP_MAX_AGE,
  });
  if (state.footsteps.length > MAX_FOOTSTEPS) {
    state.footsteps.splice(0, state.footsteps.length - MAX_FOOTSTEPS);
  }
}

function applyDamageToDummy(dummy: EnemyDummy, amount: number): void {
  if (!dummy.alive) return;
  dummy.hp = Math.max(0, dummy.hp - amount);
  dummy.hitFlash = 1;
  if (dummy.hp <= 0) {
    dummy.alive = false;
    dummy.respawnTimer = DUMMY_RESPAWN_TIME;
    dummy.pulledTimer = 0;
    dummy.pullDest = null;
    dummy.vel = { x: 0, y: 0 };
  }
}

function aimAngleFrom(playerPos: Vec2, target: Vec2, fallback: number): number {
  const dx = target.x - playerPos.x;
  const dy = target.y - playerPos.y;
  if (Math.hypot(dx, dy) <= 1e-9) return fallback;
  return Math.atan2(dy, dx);
}

function fireHarpoon(state: GameState): void {
  const p = state.player;
  const stats = state.stats;

  p.qCharging = false;
  p.qChargeTime = 0;
  p.qCooldown = state.zeroCooldowns ? 0 : p.qMaxCooldown;
  p.castAnimTimer = Q_CAST_ANIM;
  p.castKind = 'q_cast';
  stats.hooksFired += 1;

  const angle = p.qAimAngle;
  p.facingAngle = angle;
  const dir = { x: Math.cos(angle), y: Math.sin(angle) };

  state.harpoons.push({
    id: nextId(state, 'harpoon'),
    pos: { ...p.pos },
    origin: { ...p.pos },
    vel: { x: dir.x * Q_BOLT_SPEED, y: dir.y * Q_BOLT_SPEED },
    angle,
    speed: Q_BOLT_SPEED,
    maxRange: Q_BOLT_RANGE,
    traveled: 0,
    radius: Q_BOLT_RADIUS,
    age: 0,
    maxAge: Q_BOLT_RANGE / Q_BOLT_SPEED + 0.25,
    isTapSkewer: false,
    hitTargetId: null,
    pulling: false,
    pullTimer: 0,
  });

  emit(state, {
    type: 'q_cast',
    pos: { ...p.pos },
    angle,
    value: Q_BOLT_RANGE,
  });
}

function setCastKind(player: GameState['player'], kind: PlayerCastKind, timer: number): void {
  player.castKind = kind;
  player.castAnimTimer = timer;
}

/**
 * Apply a player command. Emits events onto `state.events` (drained by the
 * consumer, never wiped by `stepSimulation`).
 */
export function applyCommand(state: GameState, cmd: InputCommand): void {
  if (cmd.type === 'set_zero_cooldowns') {
    state.zeroCooldowns = cmd.enabled;
    if (cmd.enabled) {
      state.player.qCooldown = 0;
      state.player.wCooldown = 0;
      state.player.eCooldown = 0;
      state.player.rCooldown = 0;
      state.player.blinkCooldown = 0;
    }
    return;
  }
  if (state.phase !== 'playing') return;
  const player = state.player;
  const stats = state.stats;
  recordInput(state);

  switch (cmd.type) {
    case 'move': {
      const clamped = clampToArenaPoint(
        state.arenaWidth,
        state.arenaHeight,
        cmd.worldPos,
        ARENA_MARGIN,
      );
      player.moveTarget = clamped;
      player.isStopped = false;
      addMoveMarker(state, 'move', clamped, 0.42);
      emit(state, { type: 'move_click', pos: { ...clamped } });
      break;
    }

    case 'stop': {
      player.vel = { x: 0, y: 0 };
      player.moveTarget = null;
      player.isMoving = false;
      player.isStopped = true;
      player.stopPoseTimer = 0.42;
      addMoveMarker(state, 'stop', player.pos, 0.42);
      emit(state, { type: 'stop_cmd', pos: { ...player.pos } });
      break;
    }

    case 'q_press': {
      if (player.qCooldown <= 0) {
        const angle = aimAngleFrom(player.pos, cmd.worldPos, player.facingAngle);
        player.qAimAngle = angle;
        player.facingAngle = angle;
        player.wActiveTimer = 0;
        player.qCharging = false;
        player.qChargeTime = 0;
        fireHarpoon(state);
      }
      break;
    }

    case 'q_aim': {
      // Instant-cast Q has no charging/aim phase; kept for API compatibility.
      break;
    }

    case 'q_release': {
      // Instant-cast Q fires on press; kept for API compatibility.
      break;
    }

    case 'cast_w': {
      if (player.wCooldown <= 0) {
        player.wActiveTimer = player.wDuration;
        player.wCooldown = state.zeroCooldowns ? 0 : player.wMaxCooldown;
        player.castAnimTimer = W_CAST_ANIM;
        player.castKind = 'w';
        emit(state, {
          type: 'w_surge',
          pos: { ...player.pos },
          value: W_MS_BONUS * 100,
        });
      }
      break;
    }

    case 'cast_e': {
      if (player.eCooldown <= 0) {
        player.wActiveTimer = 0;
        player.qCharging = false;
        player.qChargeTime = 0;

        let dir = normalize({
          x: cmd.worldPos.x - player.pos.x,
          y: cmd.worldPos.y - player.pos.y,
        });
        if (dir.x === 0 && dir.y === 0) {
          dir = { x: Math.cos(player.facingAngle), y: Math.sin(player.facingAngle) };
        }

        player.eDashDir = dir;
        player.eDashTimer = E_DASH_DURATION;
        player.eCooldown = state.zeroCooldowns ? 0 : player.eMaxCooldown;
        player.moveTarget = null;
        player.isStopped = false;
        player.facingAngle = Math.atan2(dir.y, dir.x);
        setCastKind(player, 'e', E_CAST_ANIM);

        const echo: UndertowEcho = {
          id: nextId(state, 'echo'),
          originPos: { ...player.pos },
          pos: { ...player.pos },
          delayTimer: 0,
          maxDelay: E_ECHO_DELAY,
          returning: false,
          speed: E_ECHO_SPEED,
          stunRadius: E_STUN_RADIUS,
          hitTargetIds: [],
          trailPoints: [{ ...player.pos }],
        };
        state.echoes.push(echo);

        emit(state, {
          type: 'e_dash',
          pos: { ...player.pos },
          angle: player.facingAngle,
        });

        const dashMarkerPos = clampToArenaPoint(
          state.arenaWidth,
          state.arenaHeight,
          {
            x: player.pos.x + dir.x * E_DASH_SPEED * E_DASH_DURATION,
            y: player.pos.y + dir.y * E_DASH_SPEED * E_DASH_DURATION,
          },
          ARENA_MARGIN,
        );
        addMoveMarker(state, 'dash', dashMarkerPos, 0.4);
      }
      break;
    }

    case 'cast_r': {
      if (player.rCooldown <= 0 || player.rResetTimer > 0) {
        player.wActiveTimer = 0;
        player.qCharging = false;
        player.qChargeTime = 0;

        let target: Vec2 = { x: cmd.worldPos.x, y: cmd.worldPos.y };
        const dx = target.x - player.pos.x;
        const dy = target.y - player.pos.y;
        const d = Math.hypot(dx, dy);
        if (d > R_RANGE) {
          target.x = player.pos.x + (dx / d) * R_RANGE;
          target.y = player.pos.y + (dy / d) * R_RANGE;
        }
        target = clampToArenaPoint(state.arenaWidth, state.arenaHeight, target, ARENA_MARGIN);

        if (player.rResetTimer > 0) {
          player.rResetTimer = 0;
        }
        player.rCooldown = state.zeroCooldowns ? 0 : player.rMaxCooldown;
        setCastKind(player, 'r', R_CAST_ANIM);

        const zone: ExecuteZone = {
          id: nextId(state, 'zone'),
          pos: { ...target },
          age: 0,
          delay: R_DELAY,
          detonated: false,
          armLength: R_ARM_LENGTH,
          armWidth: R_ARM_WIDTH,
          executedCount: 0,
          fadeTimer: 0,
          maxFade: R_FADE,
        };
        state.executeZones.push(zone);

        emit(state, {
          type: 'r_cast',
          pos: { ...target },
          value: R_DELAY,
        });
      }
      break;
    }

    case 'blink': {
      if (player.blinkCooldown <= 0) {
        const from = { ...player.pos };
        const dx = cmd.worldPos.x - player.pos.x;
        const dy = cmd.worldPos.y - player.pos.y;
        const d = Math.hypot(dx, dy);
        let dest = { ...player.pos };
        if (d > 1e-6) {
          const travel = Math.min(BLINK_RANGE, d);
          dest = {
            x: player.pos.x + (dx / d) * travel,
            y: player.pos.y + (dy / d) * travel,
          };
          player.facingAngle = Math.atan2(dy, dx);
        }
        const clamped = clampToArenaPoint(
          state.arenaWidth,
          state.arenaHeight,
          dest,
          ARENA_MARGIN,
        );
        player.pos = { ...clamped };
        player.blinkCooldown = state.zeroCooldowns ? 0 : player.blinkMaxCooldown;
        spawnBlinkAfterimages(state, from, player.pos);
        player.invulnTimer = Math.max(player.invulnTimer, BLINK_INVULN);
        setCastKind(player, 'blink', 0.2);
        addMoveMarker(state, 'blink', player.pos, 0.5);
        emit(state, {
          type: 'blink',
          pos: { ...player.pos },
          angle: player.facingAngle,
          value: BLINK_RANGE,
        });
      }
      break;
    }

    case 'reset_cooldowns': {
      if (state.mode === 'practice') {
        player.qCooldown = 0;
        player.wCooldown = 0;
        player.eCooldown = 0;
        player.rCooldown = 0;
        player.blinkCooldown = 0;
        player.hp = player.maxHp;
      }
      break;
    }

    default:
      break;
  }
}

/* ========================================================================== *
 * Tick loop
 * ========================================================================== */

/**
 * Advance the simulation by `dt` seconds. Internally sub-steps at 60 Hz so
 * frame-rate spikes or headless test calls with larger dt stay accurate.
 */
export function stepSimulation(state: GameState, dt: number): void {
  if (state.phase !== 'playing') return;
  if (!Number.isFinite(dt) || dt <= 0) return;

  let remaining = Math.min(dt, MAX_STEP_SECONDS);
  while (remaining > 1e-9 && state.phase === 'playing') {
    const step = Math.min(remaining, MAX_SUBSTEP);
    stepOnce(state, step);
    remaining -= step;
  }
}

function stepOnce(state: GameState, dt: number): void {
  state.tick += 1;
  state.stats.elapsed += dt;
  updateApm(state);

  state.difficultyScale = 1 + Math.min(0.8, state.stats.elapsed * 0.0085);

  if (state.camera.shake > 0) {
    state.camera.shake = Math.max(0, state.camera.shake - dt * 42);
  }

  updatePlayerTimers(state, dt);
  updatePlayerMovement(state, dt);
  updateDummies(state, dt);
  checkDummyContact(state);
  updateHarpoons(state, dt);
  updateEchoes(state, dt);
  updateExecuteZones(state, dt);
  updateEnemyProjectiles(state, dt);
  updateSpawner(state, dt);
  updateAmbushers(state, dt);
  updateVisuals(state, dt);
}

/* ========================================================================== *
 * Player timers & movement
 * ========================================================================== */

function updatePlayerTimers(state: GameState, dt: number): void {
  const p = state.player;

  if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
  if (p.stopPoseTimer > 0) p.stopPoseTimer = Math.max(0, p.stopPoseTimer - dt);

  if (p.castAnimTimer > 0) {
    p.castAnimTimer = Math.max(0, p.castAnimTimer - dt);
    if (p.castAnimTimer === 0 && p.castKind && p.castKind !== 'q_charge') {
      p.castKind = null;
    }
  }

  if (p.qCooldown > 0) p.qCooldown = Math.max(0, p.qCooldown - dt);
  if (p.wCooldown > 0) p.wCooldown = Math.max(0, p.wCooldown - dt);
  if (p.eCooldown > 0) p.eCooldown = Math.max(0, p.eCooldown - dt);
  if (p.rCooldown > 0) p.rCooldown = Math.max(0, p.rCooldown - dt);
  if (p.blinkCooldown > 0) p.blinkCooldown = Math.max(0, p.blinkCooldown - dt);
  if (p.rResetTimer > 0) p.rResetTimer = Math.max(0, p.rResetTimer - dt);

  if (p.wActiveTimer > 0) {
    p.wActiveTimer = Math.max(0, p.wActiveTimer - dt);
  }

}

function computeCurrentSpeed(p: GameState['player']): number {
  let speed = p.baseSpeed;
  if (p.wActiveTimer > 0 && p.wDuration > 0) {
    speed *= 1 + W_MS_BONUS * clamp(p.wActiveTimer / p.wDuration, 0, 1);
  }
  return speed;
}

function updatePlayerMovement(state: GameState, dt: number): void {
  const p = state.player;
  p.currentSpeed = computeCurrentSpeed(p);

  let movedDist = 0;
  let isDashing = false;

  if (p.eDashTimer > 0) {
    isDashing = true;
    const moveTime = Math.min(dt, p.eDashTimer);
    p.eDashTimer = Math.max(0, p.eDashTimer - dt);
    const step = E_DASH_SPEED * moveTime;
    p.pos.x += p.eDashDir.x * step;
    p.pos.y += p.eDashDir.y * step;
    p.vel = { x: p.eDashDir.x * E_DASH_SPEED, y: p.eDashDir.y * E_DASH_SPEED };
    p.isMoving = true;
    p.facingAngle = Math.atan2(p.eDashDir.y, p.eDashDir.x);
    spawnAfterimage(state, p.pos, 0.65);
    if (p.eDashTimer <= 1e-9) {
      p.eDashTimer = 0;
      p.vel = { x: 0, y: 0 };
      p.isMoving = false;
    }
  } else if (p.moveTarget && !p.isStopped) {
    const dx = p.moveTarget.x - p.pos.x;
    const dy = p.moveTarget.y - p.pos.y;
    const d = Math.hypot(dx, dy);
    const maxStep = p.currentSpeed * dt;
    if (d <= maxStep || d < 1e-6) {
      p.pos.x = p.moveTarget.x;
      p.pos.y = p.moveTarget.y;
      movedDist = d;
      p.moveTarget = null;
      p.vel = { x: 0, y: 0 };
      p.isMoving = false;
    } else {
      const nx = dx / d;
      const ny = dy / d;
      p.pos.x += nx * maxStep;
      p.pos.y += ny * maxStep;
      movedDist = maxStep;
      p.vel = { x: nx * p.currentSpeed, y: ny * p.currentSpeed };
      p.isMoving = true;
      p.facingAngle = Math.atan2(ny, nx);
    }
  } else {
    p.vel = { x: 0, y: 0 };
    p.isMoving = false;
  }

  if (!isDashing && movedDist > 0) {
    p.walkPhase += dt * (p.currentSpeed / 42);
    p.footstepDistAcc += movedDist;
    while (p.footstepDistAcc >= FOOTSTEP_DISTANCE) {
      p.footstepDistAcc -= FOOTSTEP_DISTANCE;
      spawnFootstep(state);
    }
  }

  const clamped = clampToArenaPoint(
    state.arenaWidth,
    state.arenaHeight,
    p.pos,
    ARENA_MARGIN,
  );
  p.pos.x = clamped.x;
  p.pos.y = clamped.y;
}

/* ========================================================================== *
 * Q — Tide Harpoon update
 * ========================================================================== */

function updateHarpoons(state: GameState, dt: number): void {
  if (state.harpoons.length === 0) return;
  const remaining: HarpoonProjectile[] = [];

  for (const harpoon of state.harpoons) {
    let done = false;
    harpoon.age += dt;

    if (harpoon.pulling) {
      harpoon.pullTimer = Math.max(0, harpoon.pullTimer - dt);
      if (harpoon.pullTimer <= 0) harpoon.pulling = false;
    }

    const prevPos = { x: harpoon.pos.x, y: harpoon.pos.y };
    const dirX = Math.cos(harpoon.angle);
    const dirY = Math.sin(harpoon.angle);
    const remainingRange = Math.max(0, harpoon.maxRange - harpoon.traveled);
    const step = Math.min(harpoon.speed * dt, remainingRange);
    harpoon.pos.x += dirX * step;
    harpoon.pos.y += dirY * step;
    harpoon.traveled += step;

    let hits = harpoonHits.get(harpoon);
    if (!hits) {
      hits = new Set<string>();
      harpoonHits.set(harpoon, hits);
    }

    // Select the dummy whose collision is earliest along this travel segment,
    // independent of array order, so the physically nearest target is hit.
    let bestDummy: EnemyDummy | null = null;
    let bestEntryT = Infinity;
    let bestProj = Infinity;
    for (const dummy of state.dummies) {
      if (!dummy.alive || hits.has(dummy.id)) continue;
      const hitRadius = harpoon.radius + dummy.radius;
      const distance = pointToSegmentDistance(dummy.pos, prevPos, harpoon.pos);
      if (distance > hitRadius) continue;

      const dx = dummy.pos.x - prevPos.x;
      const dy = dummy.pos.y - prevPos.y;
      const proj = dx * dirX + dy * dirY;
      const perpSq = Math.max(0, dx * dx + dy * dy - proj * proj);
      const entryT = proj - Math.sqrt(Math.max(0, hitRadius * hitRadius - perpSq));

      if (
        entryT < bestEntryT - 1e-9 ||
        (Math.abs(entryT - bestEntryT) <= 1e-9 && proj < bestProj)
      ) {
        bestDummy = dummy;
        bestEntryT = entryT;
        bestProj = proj;
      }
    }

    if (bestDummy) {
      const dummy = bestDummy;
      hits.add(dummy.id);
      const lethalDamage = Math.max(dummy.hp, dummy.maxHp);
      applyDamageToDummy(dummy, lethalDamage);

      const p = state.player;
      p.wCooldown = Math.max(0, p.wCooldown - Q_HIT_CD_REFUND);
      p.eCooldown = Math.max(0, p.eCooldown - Q_HIT_CD_REFUND);
      p.rCooldown = Math.max(0, p.rCooldown - Q_HIT_CD_REFUND);

      state.stats.hooksLanded += 1;
      addCombo(state, 1);
      state.stats.score += HOOK_SCORE;
      emit(state, {
        type: 'q_hook_hit',
        pos: { ...dummy.pos },
        angle: harpoon.angle,
        value: lethalDamage,
      });

      harpoon.hitTargetId = dummy.id;
      done = true;
    }

    if (
      done ||
      harpoon.traveled >= harpoon.maxRange - 1e-6 ||
      harpoon.age >= harpoon.maxAge
    ) {
      continue;
    }
    remaining.push(harpoon);
  }

  state.harpoons = remaining;
}

/* ========================================================================== *
 * E — Riptide Echo echo update
 * ========================================================================== */

function updateEchoes(state: GameState, dt: number): void {
  if (state.echoes.length === 0) return;
  const remaining: UndertowEcho[] = [];

  for (const echo of state.echoes) {
    echo.delayTimer += dt;

    if (!echo.returning) {
      if (echo.delayTimer >= echo.maxDelay) {
        echo.returning = true;
        emit(state, { type: 'e_echo_return', pos: { ...echo.pos } });
      } else {
        remaining.push(echo);
        continue;
      }
    }

    const prevPos = { x: echo.pos.x, y: echo.pos.y };
    const toPlayer = {
      x: state.player.pos.x - echo.pos.x,
      y: state.player.pos.y - echo.pos.y,
    };
    const d = Math.hypot(toPlayer.x, toPlayer.y);
    if (d <= 28) {
      // Reached the caster — remove the echo.
      continue;
    }

    const step = Math.min(echo.speed * dt, d);
    const dirX = toPlayer.x / d;
    const dirY = toPlayer.y / d;
    echo.pos.x += dirX * step;
    echo.pos.y += dirY * step;
    echo.trailPoints.push({ x: echo.pos.x, y: echo.pos.y });
    if (echo.trailPoints.length > 64) {
      echo.trailPoints.splice(0, echo.trailPoints.length - 64);
    }

    for (const dummy of state.dummies) {
      if (!dummy.alive || echo.hitTargetIds.includes(dummy.id)) continue;
      const hitDist = pointToSegmentDistance(dummy.pos, prevPos, echo.pos);
      if (hitDist > echo.stunRadius + dummy.radius) continue;

      echo.hitTargetIds.push(dummy.id);
      applyDamageToDummy(dummy, E_DAMAGE);
      dummy.stunnedTimer = E_STUN_TIME;
      state.stats.stunsLanded += 1;
      addCombo(state, 1);
      state.stats.score += E_SCORE;
      emit(state, {
        type: 'e_stun',
        pos: { ...dummy.pos },
        value: E_DAMAGE,
      });
    }

    if (dist(echo.pos, state.player.pos) <= 28) {
      continue;
    }
    remaining.push(echo);
  }

  state.echoes = remaining;
}

/* ========================================================================== *
 * R — Deep X Execute geometry & update
 * ========================================================================== */

/**
 * Exact X hitbox test. The X is the union of two crossed diagonals:
 *   (-d,-d) -> (+d,+d) and (-d,+d) -> (+d,-d), where d = armLength / sqrt(2).
 * A point is inside when its distance to either diagonal segment is at most
 * armWidth / 2 + extraRadius.
 */
export function pointInExecuteX(
  point: Vec2,
  center: Vec2,
  armLength: number,
  armWidth: number,
  extraRadius = 0,
): boolean {
  const d = armLength * Math.SQRT1_2;
  const a1 = { x: center.x - d, y: center.y - d };
  const b1 = { x: center.x + d, y: center.y + d };
  const a2 = { x: center.x - d, y: center.y + d };
  const b2 = { x: center.x + d, y: center.y - d };
  const d1 = pointToSegmentDistance(point, a1, b1);
  const d2 = pointToSegmentDistance(point, a2, b2);
  return Math.min(d1, d2) <= armWidth / 2 + extraRadius;
}

function updateExecuteZones(state: GameState, dt: number): void {
  if (state.executeZones.length === 0) return;
  const remaining: ExecuteZone[] = [];

  for (const zone of state.executeZones) {
    if (!zone.detonated) {
      zone.age += dt;
      if (zone.age >= zone.delay) {
        zone.detonated = true;
        zone.executedCount = 0;

        for (const dummy of state.dummies) {
          if (!dummy.alive) continue;
          if (
            !pointInExecuteX(
              dummy.pos,
              zone.pos,
              zone.armLength,
              zone.armWidth,
              dummy.radius,
            )
          ) {
            continue;
          }

          // Deep X Execute is a guaranteed execute: any alive dummy in the X dies.
          dummy.hp = 0;
          dummy.alive = false;
          dummy.respawnTimer = DUMMY_RESPAWN_TIME;
          dummy.pulledTimer = 0;
          dummy.pullDest = null;
          dummy.vel = { x: 0, y: 0 };
          zone.executedCount += 1;

          state.stats.executesLanded += 1;
          state.stats.executeChain += 1;
          if (state.stats.executeChain > state.stats.maxExecuteChain) {
            state.stats.maxExecuteChain = state.stats.executeChain;
          }
          addCombo(state, 2);
          const gain = R_EXECUTE_SCORE * Math.max(1, state.stats.executeChain);
          state.stats.score += gain;
          emit(state, {
            type: 'r_execute',
            pos: { ...dummy.pos },
            value: gain,
          });
        }

        if (zone.executedCount > 0) {
          const p = state.player;
          const from = { ...p.pos };
          const dest = clampToArenaPoint(
            state.arenaWidth,
            state.arenaHeight,
            zone.pos,
            ARENA_MARGIN,
          );
          p.pos = { ...dest };
          p.moveTarget = null;
          p.vel = { x: 0, y: 0 };
          p.isMoving = false;
          p.isStopped = false;
          spawnBlinkAfterimages(state, from, dest);
          p.rResetTimer = p.rResetMaxTimer;
          p.rResetCharges += 1;
          p.rCooldown = 0;
          state.camera.shake = R_BLINK_SHAKE;
        } else if (state.player.rResetTimer <= 0) {
          state.stats.executeChain = 0;
        }
      }
    } else {
      zone.fadeTimer += dt;
      if (zone.fadeTimer >= zone.maxFade) {
        continue;
      }
    }

    remaining.push(zone);
  }

  state.executeZones = remaining;
}

/* ========================================================================== *
 * Hostile projectiles
 * ========================================================================== */

function updateEnemyProjectiles(state: GameState, dt: number): void {
  const player = state.player;
  if (state.projectiles.length === 0) return;
  const remaining: EnemyProjectile[] = [];

  for (const proj of state.projectiles) {
    proj.age += dt;

    if (proj.kind === 'bolt' || proj.kind === 'grab_arm' || proj.kind === 'spear') {
      proj.pos.x += proj.vel.x * dt;
      proj.pos.y += proj.vel.y * dt;
    }

    if (!proj.active && proj.age >= proj.telegraphDuration) {
      proj.active = true;
    }

    if (proj.active && !projectilesThatHit.has(proj)) {
      let hitDist: number;
      let grazeDist: number;

      if (proj.kind === 'beam') {
        const length = proj.length ?? 2400;
        const end = {
          x: proj.pos.x + Math.cos(proj.angle) * length,
          y: proj.pos.y + Math.sin(proj.angle) * length,
        };
        const halfWidth = (proj.width ?? proj.radius * 2) / 2;
        const d = pointToSegmentDistance(player.pos, proj.pos, end);
        hitDist = halfWidth + player.radius;
        grazeDist = halfWidth + player.grazeRadius;
        if (d <= hitDist) {
          // handled below
          if (player.invulnTimer <= 0) {
            handlePlayerHit(state, proj, proj.pos);
          }
        } else if (d <= grazeDist && !proj.grazed) {
          grantGraze(state, proj);
        }
      } else {
        const d = dist(player.pos, proj.pos);
        hitDist = proj.radius + player.radius;
        grazeDist = proj.radius + player.grazeRadius;
        if (d <= hitDist) {
          if (player.invulnTimer <= 0) {
            handlePlayerHit(state, proj, proj.pos);
          }
        } else if (d <= grazeDist && !proj.grazed) {
          grantGraze(state, proj);
        }
      }

      if (state.phase !== 'playing') break;
    }

    if (proj.age >= proj.maxAge) {
      if (!proj.dodged && !projectilesThatHit.has(proj)) {
        proj.dodged = true;
        state.stats.dodges += 1;
        state.stats.score += DODGE_SCORE;
      }
      continue;
    }

    remaining.push(proj);
  }

  state.projectiles = remaining;
}

function grantGraze(state: GameState, proj: EnemyProjectile): void {
  proj.grazed = true;
  state.stats.grazes += 1;
  state.stats.score += GRAZE_SCORE;
  emit(state, {
    type: 'graze',
    pos: { ...proj.pos },
    value: GRAZE_SCORE,
  });
}

function applyPlayerHit(state: GameState, at: Vec2): void {
  const player = state.player;
  if (player.invulnTimer > 0) return;

  player.hp = Math.max(0, player.hp - 1);
  state.stats.hitsTaken += 1;
  state.stats.combo = 0;
  player.invulnTimer = HIT_INVULN;
  player.hitFlashTimer = HIT_FLASH;
  state.camera.shake = HIT_SHAKE;

  emit(state, {
    type: 'player_hit',
    pos: { x: at.x, y: at.y },
    value: 1,
  });

  if (player.hp <= 0 && state.phase === 'playing') {
    state.phase = 'gameover';
    emit(state, {
      type: 'game_over',
      pos: { ...player.pos },
      value: state.stats.score,
    });
  }
}

function handlePlayerHit(state: GameState, proj: EnemyProjectile, at: Vec2): void {
  if (state.player.invulnTimer > 0) return;
  projectilesThatHit.add(proj);
  applyPlayerHit(state, at);

  if (proj.kind === 'grab_arm') {
    const player = state.player;
    const dx = proj.origin.x - player.pos.x;
    const dy = proj.origin.y - player.pos.y;
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) {
      const pull = Math.min(150, d);
      const dest = clampToArenaPoint(
        state.arenaWidth,
        state.arenaHeight,
        {
          x: player.pos.x + (dx / d) * pull,
          y: player.pos.y + (dy / d) * pull,
        },
        ARENA_MARGIN,
      );
      player.pos.x = dest.x;
      player.pos.y = dest.y;
    }
    player.moveTarget = null;
  }
}

function checkDummyContact(state: GameState): void {
  if (state.phase !== 'playing' || !state.incomingEnabled) return;
  const player = state.player;

  for (const dummy of state.dummies) {
    if (!dummy.alive) continue;
    if (dummy.strafeSpeed === 0) continue;
    if (dummy.stunnedTimer > 0 || dummy.pulledTimer > 0) continue;
    if (dist(dummy.pos, player.pos) > dummy.radius + player.radius) continue;
    if (player.invulnTimer > 0) return;

    applyPlayerHit(state, dummy.pos);

    const dx = dummy.pos.x - player.pos.x;
    const dy = dummy.pos.y - player.pos.y;
    const d = Math.hypot(dx, dy);
    const ux = d > 1e-4 ? dx / d : 1;
    const uy = d > 1e-4 ? dy / d : 0;
    const pushed = clampToArenaPoint(
      state.arenaWidth,
      state.arenaHeight,
      { x: dummy.pos.x + ux * 90, y: dummy.pos.y + uy * 90 },
      dummy.radius + 24,
    );
    dummy.pos.x = pushed.x;
    dummy.pos.y = pushed.y;
    dummy.vel = { x: 0, y: 0 };
    break;
  }
}

/* ========================================================================== *
 * Visual timers & camera
 * ========================================================================== */

function updateVisuals(state: GameState, dt: number): void {
  const player = state.player;

  for (const marker of state.moveMarkers) marker.age += dt;
  if (state.moveMarkers.length > 0) {
    state.moveMarkers = state.moveMarkers.filter((m) => m.age < m.maxAge);
    if (state.moveMarkers.length > MAX_MOVE_MARKERS) {
      state.moveMarkers.splice(0, state.moveMarkers.length - MAX_MOVE_MARKERS);
    }
  }

  for (const foot of state.footsteps) foot.age += dt;
  if (state.footsteps.length > 0) {
    state.footsteps = state.footsteps.filter((f) => f.age < f.maxAge);
    if (state.footsteps.length > MAX_FOOTSTEPS) {
      state.footsteps.splice(0, state.footsteps.length - MAX_FOOTSTEPS);
    }
  }

  if (player.afterimages.length > 0) {
    for (const img of player.afterimages) img.alpha -= dt * 2.2;
    player.afterimages = player.afterimages.filter((img) => img.alpha > 0);
  }

  const cam = state.camera;
  const follow = 1 - Math.exp(-dt * 12);
  cam.x += (player.pos.x - cam.x) * follow;
  cam.y += (player.pos.y - cam.y) * follow;
}

/* ========================================================================== *
 * Derived readouts & event draining
 * ========================================================================== */

/** Hook accuracy as a 0–100 percentage (0 when nothing was fired). */
export function getHookAccuracyPct(stats: RunStats): number {
  if (stats.hooksFired <= 0) return 0;
  return clamp((stats.hooksLanded / stats.hooksFired) * 100, 0, 100);
}

/**
 * Return all pending events and clear `state.events`.
 * Call after ticking/commands and before rendering/audio consumption.
 */
export function drainEvents(state: GameState): GameEvent[] {
  const events = state.events;
  state.events = [];
  return events;
}
