/**
 * Faithful Qiyana mechanics: Terrashape (`W`), Edge of Ixtal / Elemental Wrath (`Q`),
 * Audacity (`E`) with `E-Q` auto-aim buffer, Supreme Display of Talent (`R`) with
 * terrain detonation + `R-Flash`, 4-phase auto-attacks with animation cancels,
 * Flash, Ignite, Profane Hydra, stealth canopies, and dummy behavior.
 */

import {
  DUMMY_RADIUS,
  QIYANA_RADIUS,
  TERRAIN_ZONES,
  W_DASH_DIST,
  W_DASH_DURATION,
  W_GRAB_RANGE,
  add,
  clamp,
  closestBoundaryPoint,
  closestPointOnZone,
  cross,
  distance,
  distancePointToSegment,
  distanceToZone,
  dot,
  findZoneById,
  isWalkable,
  lerp,
  moveCircleWithSliding,
  normalize,
  perp,
  pointInPolygon,
  queryTerrainAtPoint,
  resolveCircleCollisions,
  resolveDashDestination,
  scale,
  segmentIntersectsZone,
  sub,
  v2,
} from './arena';
import type {
  AaCancelQuality,
  AttemptTracker,
  BootsTier,
  ChampionState,
  DamageOptions,
  DummyBehavior,
  DummyState,
  Element,
  LevelProfile,
  Projectile,
  SimRuntime,
  SimState,
  StealthCanopy,
  TerrainType,
  Vec2,
  VisualEffect,
} from './types';

// ---------------------------------------------------------------------------
// Combat constants (League units / seconds / ms)
// ---------------------------------------------------------------------------

export const Q_COOLDOWN_S = 7;
export const W_COOLDOWN_S = 7;
export const E_COOLDOWN_S = 10;
export const R_COOLDOWN_S = 100;
export const FLASH_COOLDOWN_S = 300;
export const IGNITE_COOLDOWN_S = 180;
export const HYDRA_COOLDOWN_S = 10;

export const Q_BASE_RANGE = 525;
export const Q_BASE_SPEED = 2200;
export const Q_BASE_HALF_WIDTH = 70;
export const Q_ELEM_PHASE1_RANGE = 525;
export const Q_ELEM_PHASE2_RANGE = 340;
export const Q_ELEM_SPEED = 2000;
export const Q_ELEM_HALF_WIDTH_1 = 70;
export const Q_ELEM_HALF_WIDTH_2 = 85;

export const E_DASH_DISTANCE = 650;
export const E_RANGE = 650;
export const E_HOVER_TOLERANCE = 85;
export const E_HIT_RADIUS = 120;
export const E_DASH_BASE_SPEED = 1100;

export const R_WINDUP_MS = 250;
export const R_RANGE = 875;
export const R_SPEED = 2000;
export const R_HALF_WIDTH = 140;
export const R_KNOCKBACK_DISTANCE = 450;
export const R_KNOCKBACK_SPEED = 1800;
export const R_ROCK_PRIME_MS = 100;
export const R_OTHER_PRIME_MS = 120;
export const R_ROCK_BLAST_THICKNESS = 175;
export const R_ROCK_PERIMETER_REACH = 1200;
export const R_ROCK_PROPAGATION_SPEED = 3000;
export const R_OTHER_BLAST_RADIUS = 650;
export const R_OTHER_EDGE_MARGIN = 120;
export const R_STUN_MS = 1000;

export const QIYANA_BASE_MS = 335;
export const BOOTS_MS_BONUS: Record<BootsTier, number> = { none: 0, tier1: 25, tier2: 45 };
/** Duration (ms) of the W terrain->ring-blade elemental siphon beam VFX. */
export const W_SIPHON_DURATION_MS = 320;

export const FLASH_RANGE = 400;

export const IGNITE_RANGE = 600;
export const IGNITE_HOVER_TOLERANCE = 95;
export const IGNITE_INSTANT_DAMAGE = 34;
export const IGNITE_TICK_DAMAGE = 34;
export const IGNITE_TICKS = 4;
export const IGNITE_TICK_INTERVAL_MS = 1000;

export const HYDRA_RADIUS = 450;
export const HYDRA_ANIM_MS = 120;

export const AA_EDGE_RANGE = 150;
/** W passive empowered attack range bonus while holding an element (175 u edge / 305 u center). */
export const AA_EMPOWERED_BONUS_RANGE = 25;
export const AA_CENTER_RANGE = AA_EDGE_RANGE + QIYANA_RADIUS + DUMMY_RADIUS; // 280 u unempowered

export function aaCenterRange(champ: ChampionState): number {
  const bonus = champ.element !== 'none' ? AA_EMPOWERED_BONUS_RANGE : 0;
  return AA_EDGE_RANGE + bonus + QIYANA_RADIUS + DUMMY_RADIUS;
}
export const AA_BACKSWING_MS = 140;
export const AA_HOVER_RADIUS = 80;

export const W_TERRAIN_PROXIMITY_RANGE = 250;
export const W_TERRAIN_MS_MULTIPLIER = 1.08;
export const STEALTH_MS_MULTIPLIER = 1.2;
export const STEALTH_CANOPY_LENGTH = 360;
export const STEALTH_CANOPY_WIDTH = 200;
export const STEALTH_CANOPY_DURATION_MS = 3000;

export const ROYAL_PRIVILEGE_COOLDOWN_MS = 25000;

// ---------------------------------------------------------------------------
// Stat profiles
// ---------------------------------------------------------------------------

export interface ChampionProfile {
  level: number;
  baseAD: number;
  bonusAD: number;
  totalAD: number;
  baseMS: number;
  baseAS: number;
  baseWindupMs: number;
  empoweredAS: number;
  empoweredWindupMs: number;
}

export const PRE6_PROFILE: ChampionProfile = {
  level: 4,
  baseAD: 72,
  bonusAD: 18,
  totalAD: 90,
  baseMS: QIYANA_BASE_MS + BOOTS_MS_BONUS.tier1,
  baseAS: 0.72,
  baseWindupMs: 200,
  empoweredAS: 0.83,
  empoweredWindupMs: 175,
};

export const LV6_PROFILE: ChampionProfile = {
  level: 7,
  baseAD: 84,
  bonusAD: 76,
  totalAD: 160,
  baseMS: QIYANA_BASE_MS + BOOTS_MS_BONUS.tier2,
  baseAS: 0.85,
  baseWindupMs: 180,
  empoweredAS: 0.98,
  empoweredWindupMs: 160,
};

export function profileFor(profile: LevelProfile): ChampionProfile {
  return profile === 'lv6' ? LV6_PROFILE : PRE6_PROFILE;
}

export function createChampion(
  profileName: LevelProfile,
  startElement: Element,
  pos: Vec2,
  bootsTier?: BootsTier,
): ChampionState {
  const profile = profileFor(profileName);
  const resolvedBoots: BootsTier = bootsTier ?? (profileName === 'lv6' ? 'tier2' : 'tier1');
  const champ: ChampionState = {
    id: 'qiyana',
    pos: { x: pos.x, y: pos.y },
    radius: QIYANA_RADIUS,
    element: startElement,
    level: profile.level,
    profile: profileName,
    hp: 2400,
    maxHp: 2400,
    baseAD: profile.baseAD,
    bonusAD: profile.bonusAD,
    totalAD: profile.totalAD,
    bootsTier: resolvedBoots,
    baseMS: QIYANA_BASE_MS + BOOTS_MS_BONUS[resolvedBoots],
    currentMS: QIYANA_BASE_MS + BOOTS_MS_BONUS[resolvedBoots],
    baseAS: profile.baseAS,
    currentAS: profile.baseAS,
    windupMs: profile.baseWindupMs,
    terrainMsBoost: false,
    stealthMsBoost: false,
    stealthed: false,
    stealthBroken: false,
    passiveReady: true,
    lastElementUsedOnTarget: startElement,
    cooldowns: { q: 0, w: 0, e: 0, r: 0, flash: 0, ignite: 0, hydra: 0 },
    moveTarget: null,
    attackTargetId: null,
    pendingAutoAttackTargetId: null,
    pendingETargetId: null,
    aa: {
      phase: 'idle',
      targetId: null,
      elapsedMs: 0,
      windupMs: profile.baseWindupMs,
      backswingMs: AA_BACKSWING_MS,
      damageFrameMs: null,
      damageApplied: false,
      aaCooldownMs: 0,
      lastCancelQuality: null,
      lastCancelDeltaMs: null,
    },
    eDash: null,
    wDash: null,
    rCast: null,
    lastRWindupEndMs: null,
    hydraAnimMs: 0,
    state: 'idle',
    facing: { x: 1, y: 0 },
    facingAngle: 0,
    isMoving: false,
    velocity: { x: 0, y: 0 },
  };
  refreshChampionStats(champ);
  return champ;
}

export function createDummy(
  id: string,
  pos: Vec2,
  maxHp: number,
  hp: number,
  behavior: DummyBehavior,
): DummyState {
  return {
    id,
    pos: { x: pos.x, y: pos.y },
    radius: DUMMY_RADIUS,
    hp,
    maxHp,
    alive: true,
    behavior,
    anchor: { x: pos.x, y: pos.y },
    patrolIndex: 0,
    strafeSign: 1,
    rootTimer: 0,
    slowTimer: 0,
    stunTimer: 0,
    knockback: null,
    isRooted: false,
    isStunned: false,
    isSlowed: false,
    lastHitAtMs: null,
    totalDamageTaken: 0,
  };
}

// ---------------------------------------------------------------------------
// Damage formulas
// ---------------------------------------------------------------------------

export function royalPrivilegeDamage(champ: ChampionState): number {
  return 15 + 0.3 * champ.bonusAD;
}

export function qBaseDamage(champ: ChampionState): number {
  return 95 + 0.75 * champ.bonusAD;
}

export function qElementalDamage(champ: ChampionState): number {
  return 105 + 0.75 * champ.bonusAD;
}

export function eDamage(champ: ChampionState): number {
  return 85 + 0.5 * champ.bonusAD;
}

export function rDetonationDamage(champ: ChampionState, dummy: DummyState): number {
  return 150 + 1.25 * champ.bonusAD + 0.1 * dummy.maxHp;
}

export function hydraDamage(champ: ChampionState, dummy: DummyState): { damage: number; execute: boolean } {
  const execute = dummy.hp / dummy.maxHp < 0.5;
  return { damage: champ.totalAD * (execute ? 1.3 : 1), execute };
}

export function aaDamage(champ: ChampionState): number {
  const wOnHit = champ.element !== 'none' ? 12 + 0.1 * champ.bonusAD : 0;
  return champ.totalAD + wOnHit;
}

export function computeWindupMs(champ: ChampionState): number {
  const profile = profileFor(champ.profile);
  return champ.element !== 'none' ? profile.empoweredWindupMs : profile.baseWindupMs;
}

export function computeCurrentAS(champ: ChampionState): number {
  const profile = profileFor(champ.profile);
  return champ.element !== 'none' ? profile.empoweredAS : profile.baseAS;
}

export function computeCurrentMS(champ: ChampionState): {
  ms: number;
  terrainMsBoost: boolean;
  stealthMsBoost: boolean;
} {
  let terrainMsBoost = false;
  if (champ.element !== 'none') {
    for (const zone of TERRAIN_ZONES) {
      if (zone.element === champ.element && distanceToZone(champ.pos, zone) <= W_TERRAIN_PROXIMITY_RANGE) {
        terrainMsBoost = true;
        break;
      }
    }
  }
  const stealthMsBoost = champ.stealthed;
  let ms = champ.baseMS;
  if (terrainMsBoost) ms *= W_TERRAIN_MS_MULTIPLIER;
  if (stealthMsBoost) ms *= STEALTH_MS_MULTIPLIER;
  return { ms, terrainMsBoost, stealthMsBoost };
}

export function refreshChampionStats(champ: ChampionState): void {
  const profile = profileFor(champ.profile);
  champ.level = profile.level;
  champ.baseAD = profile.baseAD;
  champ.bonusAD = profile.bonusAD;
  champ.totalAD = profile.totalAD;
  champ.baseMS = QIYANA_BASE_MS + BOOTS_MS_BONUS[champ.bootsTier];
  champ.facingAngle = Math.atan2(champ.facing.y, champ.facing.x);
  champ.baseAS = profile.baseAS;
  champ.currentAS = computeCurrentAS(champ);
  champ.windupMs = computeWindupMs(champ);
  const msInfo = computeCurrentMS(champ);
  champ.currentMS = msInfo.ms;
  champ.terrainMsBoost = msInfo.terrainMsBoost;
  champ.stealthMsBoost = msInfo.stealthMsBoost;

  if (champ.wDash) champ.state = 'dashing_w';
  else if (champ.eDash) champ.state = 'dashing_e';
  else if (champ.rCast && champ.rCast.phase === 'windup') champ.state = 'casting_r';
  else if (champ.aa.phase === 'windup' || champ.aa.phase === 'backswing') champ.state = 'attacking';
  else if (champ.pendingETargetId) champ.state = 'walk_to_e';
  else if (champ.moveTarget) champ.state = 'moving';
  else champ.state = 'idle';
}

export function refreshDummyStatus(dummy: DummyState): void {
  dummy.isStunned = dummy.stunTimer > 0;
  dummy.isRooted = dummy.rootTimer > 0;
  dummy.isSlowed = dummy.slowTimer > 0 && !dummy.isRooted && !dummy.isStunned;
}

function breakStealth(rt: SimRuntime): void {
  const champ = rt.state.qiyana;
  if (champ.stealthed) {
    champ.stealthed = false;
    champ.stealthBroken = true;
    rt.emit('STEALTH_BROKEN', { pos: { ...champ.pos } });
  }
}

function applyDamage(
  rt: SimRuntime,
  baseAmount: number,
  source: string,
  opts: DamageOptions = {},
): number {
  const champ = rt.state.qiyana;
  let total = baseAmount;
  const element = opts.element ?? champ.element;
  if (opts.applyPassive && champ.passiveReady) {
    const passiveBonus = royalPrivilegeDamage(champ);
    total += passiveBonus;
    champ.passiveReady = false;
    rt.tracker.passiveProcs += 1;
    rt.emit(
      'PASSIVE_PROCCED',
      { source, amount: passiveBonus, total },
      { damage: passiveBonus },
    );
  }
  if (rt.state.dummy) {
    champ.lastElementUsedOnTarget = element;
  }
  return rt.dealDummyDamage(total, source, {
    element,
    execute: opts.execute,
    autoAimed: opts.autoAimed,
    applyPassive: false,
    source,
  });
}

// ---------------------------------------------------------------------------
// Stealth canopy + passive tick upkeep
// ---------------------------------------------------------------------------

export function spawnGrassCanopy(rt: SimRuntime, origin: Vec2, dir: Vec2): StealthCanopy {
  const d = normalize(dir);
  const center = add(origin, scale(d, STEALTH_CANOPY_LENGTH / 2));
  const perpDir = perp(d);
  const halfL = STEALTH_CANOPY_LENGTH / 2;
  const halfW = STEALTH_CANOPY_WIDTH / 2;
  const corners: Vec2[] = [
    add(add(origin, scale(perpDir, -halfW)), v2(0, 0)),
    add(add(origin, scale(d, STEALTH_CANOPY_LENGTH)), scale(perpDir, -halfW)),
    add(add(origin, scale(d, STEALTH_CANOPY_LENGTH)), scale(perpDir, halfW)),
    add(origin, scale(perpDir, halfW)),
  ];
  void center;
  void halfL;
  const now = rt.state.timeMs;
  const canopy: StealthCanopy = {
    id: `canopy_${rt.state.timeMs.toFixed(2)}_${rt.state.tick}`,
    element: 'grass',
    polygon: corners,
    center: add(origin, scale(d, STEALTH_CANOPY_LENGTH / 2)),
    origin: { ...origin },
    dir: d,
    length: STEALTH_CANOPY_LENGTH,
    width: STEALTH_CANOPY_WIDTH,
    createdAtMs: now,
    expiresAtMs: now + STEALTH_CANOPY_DURATION_MS,
  };
  rt.state.stealthCanopies.push(canopy);
  rt.addEffect('grass_canopy', canopy.center, STEALTH_CANOPY_DURATION_MS, {
    element: 'grass',
    data: { canopyId: canopy.id, polygon: corners },
  });
  rt.emit('GRASS_CANOPY', { canopyId: canopy.id, center: canopy.center, durationMs: STEALTH_CANOPY_DURATION_MS });
  return canopy;
}

export function updateStealth(rt: SimRuntime, dt: number): void {
  const state = rt.state;
  const champ = state.qiyana;
  const now = state.timeMs;

  // Expire canopies.
  if (state.stealthCanopies.length > 0) {
    state.stealthCanopies = state.stealthCanopies.filter((c) => c.expiresAtMs > now);
  }

  let insideAny = false;
  for (const canopy of state.stealthCanopies) {
    if (pointInPolygon(champ.pos, canopy.polygon)) {
      insideAny = true;
      break;
    }
  }
  if (!insideAny) {
    champ.stealthBroken = false;
    if (champ.stealthed) {
      champ.stealthed = false;
    }
  } else if (!champ.stealthBroken) {
    if (!champ.stealthed) {
      champ.stealthed = true;
      rt.emit('STEALTH_ENTERED', { pos: { ...champ.pos } });
    }
  } else {
    champ.stealthed = false;
  }
  void dt;
}

export function tickCooldowns(rt: SimRuntime, dt: number): void {
  const cd = rt.state.qiyana.cooldowns;
  cd.q = Math.max(0, cd.q - dt);
  cd.w = Math.max(0, cd.w - dt);
  cd.e = Math.max(0, cd.e - dt);
  cd.r = Math.max(0, cd.r - dt);
  cd.flash = Math.max(0, cd.flash - dt);
  cd.ignite = Math.max(0, cd.ignite - dt);
  cd.hydra = Math.max(0, cd.hydra - dt);
}

// ---------------------------------------------------------------------------
// W — Terrashape
// ---------------------------------------------------------------------------

export interface WInputResult {
  ok: boolean;
  element?: TerrainType;
  zoneId?: string;
  reason?: string;
}

export function handleWInput(rt: SimRuntime, cursor: Vec2, snapRadiusOverride?: number): WInputResult {
  const state = rt.state;
  const champ = state.qiyana;
  if (champ.cooldowns.w > 0) {
    rt.tracker.wastedInputs += 1;
    return { ok: false, reason: 'COOLDOWN' };
  }

  const query = queryTerrainAtPoint(cursor, champ.pos, state.mode, snapRadiusOverride);
  if (!query.ok || !query.zone || !query.element) {
    rt.tracker.wAttempts += 1;
    rt.tracker.wRejected += 1;
    rt.tracker.wastedInputs += 1;
    const reason = query.reason ?? 'NO_TERRAIN_UNDER_CURSOR';
    const missDistance = query.missDistance ?? 0;
    rt.tracker.wRejections.push({
      timeMs: state.timeMs,
      reason,
      cursor: { ...cursor },
      nearestTerrain: query.nearestTerrain ?? null,
      nearestZoneId: query.nearestZoneId ?? null,
      missDistanceU: missDistance,
      distanceU: query.distanceU,
    });
    const boundaryPoint = query.nearestBoundaryPoint ?? null;
    rt.emit(
      'W_REJECTED',
      {
        reason,
        cursor: { ...cursor },
        qiyanaPos: { ...champ.pos },
        nearestTerrain: query.nearestTerrain ?? null,
        nearestZoneId: query.nearestZoneId ?? null,
        missDistance,
        missDistanceU: missDistance,
        nearestBoundaryPoint: boundaryPoint,
        distanceU: query.distanceU ?? null,
        terrainElement: query.element ?? null,
        zoneId: query.zoneId ?? null,
      },
      { pos: { ...cursor }, element: query.nearestTerrain ?? undefined },
    );
    rt.addEffect('w_rejected', { ...cursor }, 320, {
      radius: query.nearestBoundaryPoint ? missDistance : undefined,
      element: query.nearestTerrain ?? undefined,
    });
    return { ok: false, reason, element: query.nearestTerrain ?? undefined, zoneId: query.nearestZoneId ?? undefined };
  }

  const zone = query.zone;
  const element = zone.element;
  const matchedPoint = query.matchedPoint ?? { ...cursor };
  const prevElement = champ.element;

  breakStealth(rt);

  rt.tracker.wAttempts += 1;
  rt.tracker.wValid += 1;
  rt.tracker.wCasts += 1;

  // Equip element.
  champ.element = element;

  // Royal Privilege resets only on a DIFFERENT element than last used on target.
  let passiveReset = false;
  if (!champ.passiveReady) {
    if (element !== champ.lastElementUsedOnTarget) {
      champ.passiveReady = true;
      passiveReset = true;
      rt.tracker.passiveResets += 1;
      rt.tracker.passiveResetInDrill = true;
      rt.emit('PASSIVE_RESET', { element, lastElementUsed: champ.lastElementUsedOnTarget });
    } else {
      rt.tracker.noPassiveResetCount += 1;
      rt.emit('NO_PASSIVE_RESET', { element, lastElementUsed: champ.lastElementUsedOnTarget });
    }
  }

  // Reset Q cooldown immediately.
  champ.cooldowns.q = 0;
  // W cooldown.
  const wCd = state.drill?.wCooldownOverride ?? W_COOLDOWN_S;
  champ.cooldowns.w = wCd;

  // Cancel pending commands/dashes.
  champ.moveTarget = null;
  champ.pendingETargetId = null;
  champ.pendingAutoAttackTargetId = null;
  champ.eDash = null;
  champ.attackTargetId = null;
  if (champ.aa.phase === 'approach') {
    champ.aa.phase = 'idle';
    champ.aa.elapsedMs = 0;
  }

  // Dash 300 u toward cursor.
  let dashDir = sub(cursor, champ.pos);
  if (Math.hypot(dashDir.x, dashDir.y) < 1e-6) {
    dashDir = sub(matchedPoint, champ.pos);
  }
  if (Math.hypot(dashDir.x, dashDir.y) < 1e-6) {
    dashDir = sub(zone.center, champ.pos);
  }
  const dir = Math.hypot(dashDir.x, dashDir.y) < 1e-6 ? { ...champ.facing } : normalize(dashDir);
  const intended = add(champ.pos, scale(dir, W_DASH_DIST));
  const resolved = resolveDashDestination(champ.pos, intended, champ.radius);
  const from = { ...champ.pos };

  champ.wDash = {
    element,
    zoneId: zone.id,
    grabPoint: { ...matchedPoint },
    from,
    to: resolved,
    dir,
    elapsed: 0,
    duration: W_DASH_DURATION,
    qBuffered: false,
    qBufferTimeMs: null,
    qBufferCursor: null,
  };
  champ.facing = dir;
  state.wSiphon = {
    grabPoint: { ...matchedPoint },
    element,
    startedAtMs: state.timeMs,
    durationMs: W_SIPHON_DURATION_MS,
  };

  rt.tracker.grabs.push({
    timeMs: state.timeMs,
    element,
    zoneId: zone.id,
    prevElement,
    passiveReset,
  });
  if (element === 'rock') rt.tracker.wToRockInDrill = true;

  rt.emit(
    'W_GRABBED',
    {
      zoneId: zone.id,
      zoneName: zone.name,
      element,
      prevElement,
      passiveReset,
      qReset: true,
      matchedPoint,
      cursor: { ...cursor },
      distanceToQiyana: query.distanceToQiyana ?? 0,
      from,
      to: resolved,
      dir,
    },
    { pos: { ...champ.pos }, element },
  );
  rt.addEffect('w_grab', { ...champ.pos }, 260, { element, endPos: matchedPoint });

  return { ok: true, element, zoneId: zone.id };
}

export function updateWDash(rt: SimRuntime, dt: number): void {
  const champ = rt.state.qiyana;
  const w = champ.wDash;
  if (!w) return;
  w.elapsed += dt;
  const progress = clamp(w.elapsed / w.duration, 0, 1);
  champ.pos = lerp(w.from, w.to, progress);
  if (w.elapsed >= w.duration - 1e-9) {
    champ.pos = { ...w.to };
    const buffered = w.qBuffered;
    const bufferCursor = w.qBufferCursor ?? { ...rt.state.cursor };
    const element = w.element;
    const zoneId = w.zoneId;
    champ.wDash = null;
    rt.emit('W_END', { element, zoneId, pos: { ...champ.pos } });
    if (buffered) {
      rt.emit('W_Q_BUFFERED', { element, cursor: bufferCursor, firedAtEnd: true });
      castQ(rt, bufferCursor);
    }
  }
}

// ---------------------------------------------------------------------------
// Q — Edge of Ixtal / Elemental Wrath
// ---------------------------------------------------------------------------

export function castQ(rt: SimRuntime, cursor: Vec2, aimedAtPos?: Vec2, autoAimed = false): boolean {
  const state = rt.state;
  const champ = state.qiyana;
  if (champ.cooldowns.q > 1e-9) return false;

  breakStealth(rt);
  const castElement = champ.element;
  const elemental = castElement !== 'none';
  const aimPoint = aimedAtPos ?? cursor;
  const toAim = sub(aimPoint, champ.pos);
  const aimDir = Math.hypot(toAim.x, toAim.y) < 1e-6 ? { ...champ.facing } : normalize(toAim);

  champ.cooldowns.q = Q_COOLDOWN_S;
  if (elemental) {
    champ.element = 'none';
  }
  champ.facing = aimDir;

  const id = `q_${state.tick}_${state.projectiles.length}`;
  const projectile: Projectile = {
    id,
    kind: 'q',
    owner: 'qiyana',
    pos: { ...champ.pos },
    origin: { ...champ.pos },
    dir: aimDir,
    speed: elemental ? Q_ELEM_SPEED : Q_BASE_SPEED,
    remainingRange: elemental ? Q_ELEM_PHASE1_RANGE : Q_BASE_RANGE,
    halfWidth: elemental ? Q_ELEM_HALF_WIDTH_1 : Q_BASE_HALF_WIDTH,
    element: castElement,
    phase: 1,
    elemental,
    autoAimed,
    cursorAtCast: { ...cursor },
    castAtMs: state.timeMs,
    hitIds: [],
    minDistanceToDummy: Infinity,
    hitDamageApplied: false,
  };
  state.projectiles.push(projectile);
  rt.tracker.qCasts += 1;

  if (castElement === 'grass') {
    spawnGrassCanopy(rt, { ...champ.pos }, aimDir);
  }

  rt.emit(
    'Q_CAST',
    {
      element: castElement,
      elemental,
      autoAimed,
      aimDir,
      cursor: { ...cursor },
      aimPoint,
      projectileId: id,
    },
    { pos: { ...champ.pos }, element: castElement },
  );
  if (autoAimed) {
    rt.emit('Q_AUTO_AIMED', { element: castElement, aimDir, projectileId: id }, { element: castElement });
  }
  rt.addEffect('q_cast', { ...champ.pos }, 180, { element: castElement, endPos: add(champ.pos, scale(aimDir, 130)) });
  return true;
}

export function handleQInput(rt: SimRuntime, cursor: Vec2): boolean {
  const champ = rt.state.qiyana;

  // W dash buffers Q only in the final 100 ms.
  if (champ.wDash) {
    const remaining = champ.wDash.duration - champ.wDash.elapsed;
    if (remaining <= 0.1 + 1e-9) {
      if (champ.cooldowns.q > 1e-9) {
        rt.tracker.wastedInputs += 1;
        return false;
      }
      champ.wDash.qBuffered = true;
      champ.wDash.qBufferTimeMs = rt.state.timeMs;
      champ.wDash.qBufferCursor = { ...cursor };
      rt.emit('W_Q_BUFFERED', { element: champ.wDash.element, cursor: { ...cursor }, firedAtEnd: false });
      return true;
    }
    return false;
  }

  // E dash buffers Q for auto-aim release at 75% of the dash.
  if (champ.eDash) {
    if (champ.cooldowns.q > 1e-9) {
      rt.tracker.wastedInputs += 1;
      return false;
    }
    if (!champ.eDash.qBuffered) {
      champ.eDash.qBuffered = true;
      champ.eDash.qBufferTimeMs = rt.state.timeMs;
      champ.eDash.qBufferCursor = { ...cursor };
      rt.tracker.eqBufferSetCount += 1;
      rt.emit(
        'EQ_BUFFER_SET',
        {
          cursor: { ...cursor },
          elapsedMs: champ.eDash.elapsed * 1000,
          targetId: champ.eDash.targetId,
        },
        { pos: { ...cursor } },
      );
    }
    return true;
  }

  if (champ.cooldowns.q > 1e-9) {
    rt.tracker.wastedInputs += 1;
    return false;
  }
  return castQ(rt, cursor);
}

function onQHit(rt: SimRuntime, proj: Projectile, dummy: DummyState): void {
  const champ = rt.state.qiyana;
  const now = rt.state.timeMs;
  let base = proj.elemental ? qElementalDamage(champ) : qBaseDamage(champ);
  let execute = false;
  if (proj.element === 'rock' && dummy.hp / dummy.maxHp < 0.5) {
    base *= 1.6;
    execute = true;
    rt.tracker.rockExecutes += 1;
    rt.tracker.rockExecuteInDrill = true;
    rt.emit('ROCK_EXECUTE', { damageBase: base, hpPct: dummy.hp / dummy.maxHp, targetId: dummy.id });
    rt.addEffect('rock_execute', { ...dummy.pos }, 380, { element: 'rock', radius: 90 });
  } else if (proj.element === 'rock') {
    rt.tracker.rockNoExecute.push({ timeMs: now, hpPct: dummy.hp / dummy.maxHp });
  }

  const dealt = applyDamage(rt, base, 'q', {
    element: proj.element,
    applyPassive: true,
    execute,
    autoAimed: proj.autoAimed,
  });

  if (proj.element === 'ice') {
    dummy.rootTimer = Math.max(dummy.rootTimer, 1.0);
    dummy.slowTimer = Math.max(dummy.slowTimer, 1.5);
    refreshDummyStatus(dummy);
    rt.emit('ICE_ROOT', { targetId: dummy.id, rootMs: 1000, slowMs: 500 });
    rt.addEffect('ice_root', { ...dummy.pos }, 1000, { element: 'ice', radius: 80 });
  }

  const hitInfo = {
    character: 'qiyana',
    element: proj.element,
    damage: dealt,
    autoAimed: proj.autoAimed,
    execute,
    phase: proj.phase,
    targetId: dummy.id,
    hpAfter: dummy.hp,
    hpPct: dummy.hp / dummy.maxHp,
    cursorAtCast: proj.cursorAtCast,
    origin: proj.origin,
    aimDir: proj.dir,
    minDistanceToDummy: proj.minDistanceToDummy,
  };
  rt.tracker.qHits.push({
    timeMs: now,
    element: proj.element,
    damage: dealt,
    autoAimed: proj.autoAimed,
    execute,
    phase: proj.phase,
  });
  if (proj.autoAimed) {
    rt.tracker.eqAutoAimHits += 1;
    rt.tracker.eQBufferedHit = true;
  }
  rt.tracker.q1Hit = true;
  if (rt.tracker.qHits.length >= 2) rt.tracker.q2Hit = true;

  rt.emit('Q_HIT', hitInfo, { pos: { ...dummy.pos }, element: proj.element, damage: dealt, targetId: dummy.id });
  rt.addEffect('q_hit', { ...dummy.pos }, 260, { element: proj.element, radius: 95 });
}

function makePhase2Projectile(proj: Projectile, pos: Vec2): Projectile {
  return {
    ...proj,
    id: `${proj.id}_p2`,
    kind: 'q_phase2',
    pos: { ...pos },
    speed: Q_ELEM_SPEED,
    remainingRange: Q_ELEM_PHASE2_RANGE,
    halfWidth: Q_ELEM_HALF_WIDTH_2,
    phase: 2,
    hitIds: [...proj.hitIds],
    minDistanceToDummy: Infinity,
    hitDamageApplied: false,
  };
}

export function updateProjectiles(rt: SimRuntime, dt: number): void {
  const state = rt.state;
  const current = state.projectiles;
  state.projectiles = [];
  for (const proj of current) {
    const dummy = state.dummy;
    const moveDist = Math.min(proj.remainingRange, proj.speed * dt);
    const oldPos = { ...proj.pos };
    const newPos = add(oldPos, scale(proj.dir, moveDist));
    proj.pos = newPos;
    proj.remainingRange -= moveDist;

    let collided = false;
    if (dummy && dummy.alive) {
      const segDist = distancePointToSegment(dummy.pos, oldPos, newPos);
      if (segDist < proj.minDistanceToDummy) proj.minDistanceToDummy = segDist;
      const hitRadius = proj.halfWidth + dummy.radius;
      if (!proj.hitIds.includes(dummy.id) && segDist <= hitRadius) {
        collided = true;
        proj.hitIds.push(dummy.id);
        proj.hitDamageApplied = true;
        onQHit(rt, proj, dummy);
        if (proj.elemental && proj.phase === 1) {
          const p2 = makePhase2Projectile(proj, newPos);
          state.projectiles.push(p2);
          rt.emit(
            'Q_PHASE2',
            { element: proj.element, origin: { ...newPos }, dir: proj.dir, range: Q_ELEM_PHASE2_RANGE },
            { pos: { ...newPos }, element: proj.element },
          );
          rt.addEffect('q_phase2', { ...newPos }, 280, { element: proj.element, endPos: add(newPos, scale(proj.dir, Q_ELEM_PHASE2_RANGE)) });
        }
        // Phase-1 or base projectile is consumed on hit.
        continue;
      }
    }

    if (!collided && proj.remainingRange <= 1e-6) {
      if (proj.elemental && proj.phase === 1) {
        const p2 = makePhase2Projectile(proj, newPos);
        state.projectiles.push(p2);
        rt.emit(
          'Q_PHASE2',
          { element: proj.element, origin: { ...newPos }, dir: proj.dir, range: Q_ELEM_PHASE2_RANGE },
          { pos: { ...newPos }, element: proj.element },
        );
        rt.addEffect('q_phase2', { ...newPos }, 280, { element: proj.element, endPos: add(newPos, scale(proj.dir, Q_ELEM_PHASE2_RANGE)) });
        continue;
      }
      if (proj.phase === 2 && proj.hitIds.length > 0) {
        // Extended elemental trail after a confirmed hit; not a miss.
        continue;
      }
      // True miss.
      const missInfo = {
        element: proj.element,
        phase: proj.phase,
        autoAimed: proj.autoAimed,
        cursorAtCast: proj.cursorAtCast,
        origin: proj.origin,
        aimDir: proj.dir,
        minDistanceToDummy: Number.isFinite(proj.minDistanceToDummy) ? proj.minDistanceToDummy : Infinity,
      };
      rt.tracker.qMisses.push({ timeMs: state.timeMs, ...missInfo });
      rt.emit('Q_MISS', missInfo, { pos: { ...proj.pos }, element: proj.element });
      rt.addEffect('q_miss', { ...proj.pos }, 260, { element: proj.element });
      continue;
    }

    state.projectiles.push(proj);
  }
}

// ---------------------------------------------------------------------------
// E — Audacity + E-Q Auto-Aim Buffer
// ---------------------------------------------------------------------------

function startEDash(rt: SimRuntime, dummy: DummyState): void {
  const state = rt.state;
  const champ = state.qiyana;
  refreshChampionStats(champ);
  const toTarget = sub(dummy.pos, champ.pos);
  const dir = Math.hypot(toTarget.x, toTarget.y) < 1e-6 ? { ...champ.facing } : normalize(toTarget);
  const duration = E_DASH_DISTANCE / (E_DASH_BASE_SPEED + champ.currentMS);
  const intended = add(champ.pos, scale(dir, E_DASH_DISTANCE));
  const resolved = resolveDashDestination(champ.pos, intended, champ.radius);
  const from = { ...champ.pos };

  champ.eDash = {
    targetId: dummy.id,
    from,
    to: resolved,
    dir,
    elapsed: 0,
    duration,
    startTargetPos: { ...dummy.pos },
    hitTarget: false,
    qBuffered: false,
    qReleased: false,
    qBufferTimeMs: null,
    qBufferCursor: null,
  };
  champ.cooldowns.e = E_COOLDOWN_S;
  champ.moveTarget = null;
  champ.pendingETargetId = null;
  champ.attackTargetId = null;
  champ.aa.phase = 'idle';
  champ.aa.elapsedMs = 0;
  champ.facing = dir;

  rt.tracker.eCasts += 1;
  if (rt.tracker.firstInputAtMs === null) rt.tracker.firstInputAtMs = state.timeMs;
  rt.emit(
    'E_CAST',
    {
      targetId: dummy.id,
      dir,
      from,
      to: resolved,
      durationMs: duration * 1000,
      speed: E_DASH_BASE_SPEED + champ.currentMS,
    },
    { pos: { ...champ.pos } },
  );
  rt.emit('E_START', { targetId: dummy.id, durationMs: duration * 1000 });
}

export function handleEInput(rt: SimRuntime, cursor: Vec2): boolean {
  const state = rt.state;
  const champ = state.qiyana;
  const dummy = state.dummy;

  if (champ.eDash) return false;
  if (champ.cooldowns.e > 1e-9) {
    rt.tracker.wastedInputs += 1;
    return false;
  }
  if (!dummy || !dummy.alive) {
    rt.tracker.wastedInputs += 1;
    rt.emit('E_REJECTED', { reason: 'NO_TARGET' }, { pos: { ...cursor } });
    return false;
  }
  if (distance(cursor, dummy.pos) > E_HOVER_TOLERANCE) {
    rt.tracker.wastedInputs += 1;
    rt.emit('E_REJECTED', { reason: 'NO_TARGET_HOVERED', cursor: { ...cursor } }, { pos: { ...cursor } });
    return false;
  }

  breakStealth(rt);
  if (champ.aa.phase === 'idle' || champ.aa.phase === 'approach') {
    champ.attackTargetId = null;
  }
  champ.pendingAutoAttackTargetId = null;

  if (distance(champ.pos, dummy.pos) > E_RANGE) {
    champ.pendingETargetId = dummy.id;
    champ.moveTarget = { ...dummy.pos };
    rt.emit('E_CAST', { targetId: dummy.id, pendingWalk: true, distanceU: distance(champ.pos, dummy.pos) });
    return true;
  }

  startEDash(rt, dummy);
  return true;
}

export function updateEDash(rt: SimRuntime, dt: number): void {
  const state = rt.state;
  const champ = state.qiyana;
  const e = champ.eDash;
  if (!e) return;
  const dummy = state.dummy;
  e.elapsed += dt;
  const progress = clamp(e.elapsed / e.duration, 0, 1);
  champ.pos = lerp(e.from, e.to, progress);

  if (dummy && dummy.alive) {
    if (!e.hitTarget && distance(champ.pos, dummy.pos) <= E_HIT_RADIUS) {
      e.hitTarget = true;
      const dealt = applyDamage(rt, eDamage(champ), 'e', {
        element: champ.element,
        applyPassive: true,
        autoAimed: false,
      });
      rt.tracker.eHits += 1;
      rt.emit(
        'E_HIT',
        {
          targetId: dummy.id,
          damage: dealt,
          hpAfter: dummy.hp,
          element: champ.element,
        },
        { pos: { ...dummy.pos }, damage: dealt, targetId: dummy.id },
      );
      rt.addEffect('e_hit', { ...dummy.pos }, 220, { element: champ.element, radius: 75 });
    }

    // E-Q buffer release at >= 75% dash.
    if (e.qBuffered && !e.qReleased && progress >= 0.75) {
      e.qReleased = true;
      const movedFar = distance(dummy.pos, e.startTargetPos) > 400;
      const aimPos = movedFar ? e.startTargetPos : dummy.pos;
      const bufferCursor = e.qBufferCursor ?? { ...state.cursor };
      castQ(rt, bufferCursor, aimPos, true);
    }
  }

  if (e.elapsed >= e.duration - 1e-9) {
    champ.pos = { ...e.to };
    const targetId = e.targetId;
    const qReleased = e.qReleased;
    champ.eDash = null;
    rt.emit('E_END', {
      targetId,
      hitTarget: e.hitTarget,
      qReleased,
      pos: { ...champ.pos },
    });
    if (dummy && dummy.alive && dummy.id === targetId) {
      champ.pendingAutoAttackTargetId = targetId;
    }
  }
}

// ---------------------------------------------------------------------------
// R — Supreme Display of Talent + terrain detonation + R-Flash
// ---------------------------------------------------------------------------

export function handleRInput(rt: SimRuntime, cursor: Vec2): boolean {
  const state = rt.state;
  const champ = state.qiyana;
  if (champ.rCast) return false;
  if (champ.cooldowns.r > 1e-9) {
    rt.tracker.wastedInputs += 1;
    return false;
  }
  breakStealth(rt);
  const toCursor = sub(cursor, champ.pos);
  const aimDir = Math.hypot(toCursor.x, toCursor.y) < 1e-6 ? { ...champ.facing } : normalize(toCursor);
  champ.facing = aimDir;
  champ.cooldowns.r = R_COOLDOWN_S;
  champ.lastRWindupEndMs = null;
  champ.rCast = {
    phase: 'windup',
    aimDir,
    castCursor: { ...cursor },
    castOrigin: { ...champ.pos },
    origin: { ...champ.pos },
    windupMs: R_WINDUP_MS,
    elapsedWindupMs: 0,
    windupStartMs: state.timeMs,
    windupEndMs: null,
    rFlashUsed: false,
    rFlashOffsetMs: null,
    shockwaveDistance: 0,
    maxRange: R_RANGE,
    hitDummyKnockback: false,
    terrainHit: null,
    detonationReach: 0,
    damageApplied: false,
    stunApplied: false,
  };
  champ.moveTarget = null;
  champ.pendingETargetId = null;
  champ.pendingAutoAttackTargetId = null;
  champ.attackTargetId = null;
  champ.aa.phase = 'idle';
  champ.aa.elapsedMs = 0;

  rt.tracker.rCasts += 1;
  if (rt.tracker.firstInputAtMs === null) rt.tracker.firstInputAtMs = state.timeMs;
  rt.emit(
    'R_CAST',
    {
      aimDir,
      cursor: { ...cursor },
      origin: { ...champ.pos },
      windupMs: R_WINDUP_MS,
    },
    { pos: { ...champ.pos } },
  );
  rt.addEffect('r_cast', { ...champ.pos }, R_WINDUP_MS, { element: champ.element });
  return true;
}

function tryApplyRDetonation(rt: SimRuntime, rCastNonNil: NonNullable<ChampionState['rCast']>): void {
  const state = rt.state;
  const champ = state.qiyana;
  const dummy = state.dummy;
  const hit = rCastNonNil.terrainHit;
  if (!hit || !dummy || !dummy.alive) return;

  const zone = findZoneById(hit.zoneId);
  if (!zone) return;

  let inBlast = false;
  if (zone.element === 'rock') {
    const distToZone = distanceToZone(dummy.pos, zone);
    if (distToZone <= R_ROCK_BLAST_THICKNESS + dummy.radius) {
      const boundaryPoint = closestBoundaryPoint(dummy.pos, zone);
      const perimDist = distance(hit.impact, boundaryPoint);
      if (perimDist <= rCastNonNil.detonationReach + 1e-6) {
        inBlast = true;
      }
    }
  } else {
    const distToZone = distanceToZone(dummy.pos, zone);
    if (
      distToZone <= R_OTHER_EDGE_MARGIN + dummy.radius &&
      distance(hit.impact, dummy.pos) <= R_OTHER_BLAST_RADIUS + dummy.radius
    ) {
      inBlast = true;
    }
  }

  if (!inBlast) return;

  rCastNonNil.damageApplied = true;
  rCastNonNil.stunApplied = true;
  const base = rDetonationDamage(champ, dummy);
  dummy.knockback = null;
  dummy.stunTimer = Math.max(dummy.stunTimer, R_STUN_MS / 1000);
  refreshDummyStatus(dummy);
  const dealt = applyDamage(rt, base, 'r', {
    element: champ.element,
    applyPassive: true,
    autoAimed: false,
  });
  rt.tracker.rDetonations += 1;
  rt.tracker.rDetonationHit = true;
  rt.emit(
    'R_DETONATED',
    {
      zoneId: hit.zoneId,
      terrainElement: hit.element,
      impact: hit.impact,
      blast: zone.element === 'rock' ? 'perimeter_band' : 'area',
      damage: dealt,
      targetId: dummy.id,
      hpAfter: dummy.hp,
    },
    { pos: { ...dummy.pos }, element: hit.element, damage: dealt, targetId: dummy.id },
  );
  rt.emit('R_STUN', { targetId: dummy.id, durationMs: R_STUN_MS }, { pos: { ...dummy.pos }, targetId: dummy.id });
  rt.addEffect('r_detonation', { ...hit.impact }, 700, {
    element: hit.element,
    radius: zone.element === 'rock' ? 200 : 320,
  });
}

export function updateRCast(rt: SimRuntime, dt: number): void {
  const state = rt.state;
  const champ = state.qiyana;
  const r = champ.rCast;
  if (!r) return;
  const dtMs = dt * 1000;
  const dummy = state.dummy;

  if (r.phase === 'windup') {
    r.elapsedWindupMs += dtMs;
    if (r.elapsedWindupMs >= r.windupMs - 1e-9) {
      r.phase = 'shockwave';
      r.origin = { ...champ.pos };
      r.windupEndMs = state.timeMs;
      champ.lastRWindupEndMs = state.timeMs;
      r.shockwaveDistance = 0;
      rt.emit(
        'R_SHOCKWAVE_LAUNCH',
        {
          origin: { ...r.origin },
          aimDir: r.aimDir,
          range: r.maxRange,
          rFlashUsed: r.rFlashUsed,
          rFlashOffsetMs: r.rFlashOffsetMs,
        },
        { pos: { ...r.origin } },
      );
    }
    return;
  }

  if (r.phase === 'shockwave') {
    const prevD = r.shockwaveDistance;
    const nextD = Math.min(r.maxRange, prevD + R_SPEED * dt);
    r.shockwaveDistance = nextD;

    // Knockback any enemy intersected by the shockwave corridor.
    if (!r.hitDummyKnockback && dummy && dummy.alive) {
      const v = sub(dummy.pos, r.origin);
      const along = dot(v, r.aimDir);
      const perpendicular = Math.abs(cross(v, r.aimDir));
      if (
        along >= -dummy.radius &&
        along <= nextD + dummy.radius &&
        perpendicular <= R_HALF_WIDTH + dummy.radius
      ) {
        r.hitDummyKnockback = true;
        dummy.knockback = {
          dir: { ...r.aimDir },
          remainingU: R_KNOCKBACK_DISTANCE,
          speedUPerSec: R_KNOCKBACK_SPEED,
        };
        rt.emit(
          'R_HIT_KNOCKBACK',
          {
            targetId: dummy.id,
            dir: r.aimDir,
            distanceU: R_KNOCKBACK_DISTANCE,
            damage: 0,
            stun: false,
          },
          { pos: { ...dummy.pos }, targetId: dummy.id },
        );
      }
    }

    // Terrain intersection along the shockwave front (280 u wide).
    const frontCenter = add(r.origin, scale(r.aimDir, nextD));
    const perpDir = perp(r.aimDir);
    const p1 = add(frontCenter, scale(perpDir, -R_HALF_WIDTH));
    const p2 = add(frontCenter, scale(perpDir, R_HALF_WIDTH));
    const candidates = TERRAIN_ZONES.filter((z) => z.rDetonates && segmentIntersectsZone(p1, p2, z));
    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const rank = (el: Element): number => (el === 'rock' ? 3 : el === 'grass' ? 2 : 1);
        const diff = rank(b.element) - rank(a.element);
        if (diff !== 0) return diff;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
      const zone = candidates[0]!;
      const primeMs = zone.element === 'rock' ? R_ROCK_PRIME_MS : R_OTHER_PRIME_MS;
      r.terrainHit = {
        zoneId: zone.id,
        element: zone.element,
        impact: { ...frontCenter },
        hitAtMs: state.timeMs,
        detonateAtMs: state.timeMs + primeMs,
        primeMs,
        perimeterReach: R_ROCK_PERIMETER_REACH,
      };
      r.phase = 'detonating';
      r.detonationReach = 0;
      rt.emit(
        'R_TERRAIN_HIT',
        {
          zoneId: zone.id,
          element: zone.element,
          impact: { ...frontCenter },
          primeMs,
          hitAtMs: state.timeMs,
          detonateAtMs: state.timeMs + primeMs,
        },
        { pos: { ...frontCenter }, element: zone.element },
      );
      rt.addEffect('r_terrain_hit', { ...frontCenter }, primeMs + 500, { element: zone.element, radius: 120 });
      return;
    }

    if (nextD >= r.maxRange - 1e-9) {
      rt.tracker.rNoTerrainHits += 1;
      rt.emit(
        'R_NO_TERRAIN_HIT',
        { origin: { ...r.origin }, aimDir: r.aimDir, range: r.maxRange },
        { pos: { ...frontCenter } },
      );
      r.phase = 'done';
      return;
    }
    return;
  }

  if (r.phase === 'detonating') {
    const hit = r.terrainHit;
    if (!hit) {
      r.phase = 'done';
      return;
    }
    if (state.timeMs < hit.detonateAtMs - 1e-9) return;
    if (hit.element === 'rock') {
      r.detonationReach = Math.min(
        R_ROCK_PERIMETER_REACH,
        r.detonationReach + R_ROCK_PROPAGATION_SPEED * dt,
      );
      tryApplyRDetonation(rt, r);
      if (r.damageApplied || r.detonationReach >= R_ROCK_PERIMETER_REACH - 1e-9) {
        r.phase = 'done';
        rt.addEffect('r_shock_band', { ...hit.impact }, 600, {
          element: 'rock',
          radius: r.detonationReach,
          endPos: hit.impact,
        });
      }
    } else {
      tryApplyRDetonation(rt, r);
      rt.addEffect('r_area_blast', { ...hit.impact }, 520, {
        element: hit.element,
        radius: R_OTHER_BLAST_RADIUS,
      });
      r.phase = 'done';
    }
    return;
  }

  if (r.phase === 'done') {
    champ.rCast = null;
  }
}

// ---------------------------------------------------------------------------
// Flash / Ignite / Hydra
// ---------------------------------------------------------------------------

export function handleFlashInput(rt: SimRuntime, cursor: Vec2): boolean {
  const state = rt.state;
  const champ = state.qiyana;
  if (champ.cooldowns.flash > 1e-9) {
    rt.tracker.wastedInputs += 1;
    return false;
  }
  breakStealth(rt);
  champ.cooldowns.flash = FLASH_COOLDOWN_S;

  const from = { ...champ.pos };
  const toCursor = sub(cursor, champ.pos);
  const distCursor = Math.hypot(toCursor.x, toCursor.y);
  const dir = distCursor < 1e-6 ? { ...champ.facing } : normalize(toCursor);
  const blinkDist = Math.min(FLASH_RANGE, distCursor);
  const intended = add(champ.pos, scale(dir, blinkDist));
  const resolved = resolveDashDestination(champ.pos, intended, champ.radius);
  champ.pos = resolved;
  if (blinkDist > 0) champ.facing = dir;

  let rFlashOffsetMs: number | undefined;
  let rFlashLate: boolean | undefined;
  const r = champ.rCast;
  if (r && r.phase === 'windup') {
    r.rFlashUsed = true;
    r.rFlashOffsetMs = r.elapsedWindupMs;
    r.origin = { ...champ.pos };
    rFlashOffsetMs = r.elapsedWindupMs;
    rt.tracker.rFlashOffsetsMs.push(rFlashOffsetMs);
    rt.tracker.rFlashExecuted = true;
    rt.emit(
      'R_FLASH_EXECUTED',
      {
        flashOffsetMs: rFlashOffsetMs,
        from,
        to: resolved,
        origin: { ...r.origin },
        aimDir: r.aimDir,
        aimLocked: true,
      },
      { pos: { ...resolved } },
    );
  } else if (
    champ.lastRWindupEndMs !== null &&
    state.timeMs > champ.lastRWindupEndMs &&
    state.timeMs - champ.lastRWindupEndMs <= 150 + 1e-9
  ) {
    const lateMs = state.timeMs - champ.lastRWindupEndMs;
    rFlashLate = true;
    rt.tracker.rFlashLateMs = lateMs;
    rt.emit('R_FLASH_LATE', { lateMs, windupEndMs: champ.lastRWindupEndMs }, { pos: { ...resolved } });
  }

  rt.tracker.flashes.push({
    timeMs: state.timeMs,
    from,
    to: { ...resolved },
    rFlashOffsetMs,
    rFlashLate,
  });
  if (rt.tracker.firstInputAtMs === null) rt.tracker.firstInputAtMs = state.timeMs;
  rt.emit(
    'FLASH_CAST',
    {
      from,
      to: { ...resolved },
      distanceU: distance(from, resolved),
      rFlash: rFlashOffsetMs !== undefined,
      rFlashLate: !!rFlashLate,
    },
    { pos: { ...resolved } },
  );
  rt.addEffect('flash', from, 260, { endPos: { ...resolved } });
  rt.addEffect('flash', { ...resolved }, 260, { radius: 55 });
  return true;
}

export function handleIgniteInput(rt: SimRuntime, cursor: Vec2): boolean {
  const state = rt.state;
  const champ = state.qiyana;
  const dummy = state.dummy;
  if (champ.cooldowns.ignite > 1e-9) {
    rt.tracker.wastedInputs += 1;
    return false;
  }
  if (!dummy || !dummy.alive) {
    rt.tracker.wastedInputs += 1;
    return false;
  }
  if (distance(cursor, dummy.pos) > IGNITE_HOVER_TOLERANCE || distance(champ.pos, dummy.pos) > IGNITE_RANGE) {
    rt.tracker.wastedInputs += 1;
    return false;
  }
  breakStealth(rt);
  champ.cooldowns.ignite = IGNITE_COOLDOWN_S;
  rt.tracker.igniteCastAtMs = state.timeMs;
  if (rt.tracker.firstInputAtMs === null) rt.tracker.firstInputAtMs = state.timeMs;
  rt.emit(
    'IGNITE_CAST',
    { targetId: dummy.id, instantDamage: IGNITE_INSTANT_DAMAGE, totalDamage: IGNITE_INSTANT_DAMAGE + IGNITE_TICK_DAMAGE * IGNITE_TICKS },
    { pos: { ...dummy.pos }, targetId: dummy.id },
  );
  const dealt = rt.dealDummyDamage(IGNITE_INSTANT_DAMAGE, 'ignite', { element: 'none', source: 'ignite' });
  rt.tracker.igniteDamage += dealt;
  state.ignite = {
    targetId: dummy.id,
    castAtMs: state.timeMs,
    nextTickAtMs: state.timeMs + IGNITE_TICK_INTERVAL_MS,
    ticksRemaining: IGNITE_TICKS,
    tickIntervalMs: IGNITE_TICK_INTERVAL_MS,
    tickDamage: IGNITE_TICK_DAMAGE,
  };
  rt.addEffect('ignite', { ...dummy.pos }, 5000, { element: 'rock', radius: 50 });
  return true;
}

export function updateIgnite(rt: SimRuntime): void {
  const state = rt.state;
  const ignite = state.ignite;
  if (!ignite) return;
  const dummy = state.dummy;
  if (!dummy || !dummy.alive) {
    state.ignite = null;
    return;
  }
  while (ignite.ticksRemaining > 0 && state.timeMs >= ignite.nextTickAtMs - 1e-9) {
    const dealt = rt.dealDummyDamage(ignite.tickDamage, 'ignite', { element: 'none', source: 'ignite' });
    rt.tracker.igniteTicksApplied += 1;
    rt.tracker.igniteDamage += dealt;
    rt.emit('IGNITE_TICK', { targetId: dummy.id, damage: dealt, ticksRemaining: ignite.ticksRemaining - 1 }, {
      pos: { ...dummy.pos },
      damage: dealt,
      targetId: dummy.id,
    });
    ignite.ticksRemaining -= 1;
    ignite.nextTickAtMs += ignite.tickIntervalMs;
    if (!dummy.alive) break;
  }
  if (ignite.ticksRemaining <= 0 || !dummy.alive) state.ignite = null;
}

export function handleHydraInput(rt: SimRuntime, _cursor: Vec2): boolean {
  const state = rt.state;
  const champ = state.qiyana;
  if (champ.cooldowns.hydra > 1e-9) {
    rt.tracker.wastedInputs += 1;
    return false;
  }
  breakStealth(rt);
  champ.cooldowns.hydra = HYDRA_COOLDOWN_S;
  champ.hydraAnimMs = HYDRA_ANIM_MS;
  if (rt.tracker.firstInputAtMs === null) rt.tracker.firstInputAtMs = state.timeMs;
  rt.emit('HYDRA_CAST', { radius: HYDRA_RADIUS, pos: { ...champ.pos } }, { pos: { ...champ.pos } });
  rt.addEffect('hydra', { ...champ.pos }, 220, { radius: HYDRA_RADIUS, element: 'rock' });

  const dummy = state.dummy;
  let dealt = 0;
  let execute = false;
  if (dummy && dummy.alive && distance(champ.pos, dummy.pos) <= HYDRA_RADIUS + dummy.radius) {
    const info = hydraDamage(champ, dummy);
    execute = info.execute;
    dealt = rt.dealDummyDamage(info.damage, 'hydra', {
      element: champ.element,
      execute,
      source: 'hydra',
    });
    rt.tracker.hydraHitCount += 1;
    rt.emit(
      'HYDRA_HIT',
      { targetId: dummy.id, damage: dealt, execute, hpAfter: dummy.hp },
      { pos: { ...dummy.pos }, damage: dealt, targetId: dummy.id },
    );
  }
  rt.tracker.hydraCasts.push({ timeMs: state.timeMs, damage: dealt, execute });
  return true;
}

// ---------------------------------------------------------------------------
// Auto-Attack 4-phase state machine & cancels
// ---------------------------------------------------------------------------

export function cancelAAForAction(
  rt: SimRuntime,
  action: string,
): 'early' | 'backswing' | 'none' {
  const state = rt.state;
  const champ = state.qiyana;
  const aa = champ.aa;
  if (aa.phase === 'windup' && aa.elapsedMs < aa.windupMs - 1e-9) {
    if (action === 'flash' || action === 'ignite') {
      return 'none';
    }
    const remainingMs = aa.windupMs - aa.elapsedMs;
    rt.emit(
      'AA_CANCELED_EARLY',
      {
        remainingMs,
        windupMs: aa.windupMs,
        elapsedMs: aa.elapsedMs,
        action,
      },
      { pos: { ...champ.pos } },
    );
    rt.tracker.aaCanceledEarlyCount += 1;
    rt.tracker.canceledAAs += 1;
    rt.tracker.wastedInputs += 1;
    aa.phase = 'idle';
    aa.elapsedMs = 0;
    aa.damageApplied = false;
    champ.attackTargetId = null;
    return 'early';
  }
  if (aa.phase === 'backswing') {
    const now = state.timeMs;
    const deltaMs = aa.damageFrameMs !== null ? now - aa.damageFrameMs : 0;
    const quality: AaCancelQuality = deltaMs <= 80 ? 'perfect' : deltaMs <= 160 ? 'good' : 'slow';
    rt.emit(
      'AA_CANCEL',
      {
        deltaMs,
        quality,
        action,
        windupMs: aa.windupMs,
        targetId: aa.targetId,
      },
      { pos: { ...champ.pos } },
    );
    rt.tracker.aaCancelEvents.push({
      timeMs: now,
      deltaMs,
      quality,
      action,
    });
    aa.lastCancelQuality = quality;
    aa.lastCancelDeltaMs = deltaMs;
    aa.phase = 'idle';
    aa.elapsedMs = 0;
    champ.attackTargetId = null;
    return 'backswing';
  }
  if (aa.phase === 'approach') {
    aa.phase = 'idle';
    aa.elapsedMs = 0;
  }
  return 'none';
}

export function handleAttackInput(
  rt: SimRuntime,
  cursor: Vec2,
  attackMove: boolean,
): boolean {
  const state = rt.state;
  const champ = state.qiyana;
  const dummy = state.dummy;
  if (!dummy || !dummy.alive) {
    rt.tracker.wastedInputs += 1;
    return false;
  }
  const hovered = distance(cursor, dummy.pos) <= AA_HOVER_RADIUS;
  if (!hovered && !attackMove) {
    rt.tracker.wastedInputs += 1;
    return false;
  }
  if (attackMove && !hovered) {
    // Move toward cursor while keeping acquisition on the enemy dummy.
    champ.moveTarget = { ...cursor };
    champ.attackTargetId = dummy.id;
    champ.pendingETargetId = null;
    rt.emit('ATTACK_COMMAND', { targetId: dummy.id, attackMove: true, cursor: { ...cursor } }, { pos: { ...cursor } });
    return true;
  }
  breakStealth(rt);
  champ.attackTargetId = dummy.id;
  champ.moveTarget = null;
  champ.pendingETargetId = null;
  champ.pendingAutoAttackTargetId = null;
  if (champ.aa.phase !== 'windup' && champ.aa.phase !== 'backswing') {
    champ.aa.phase = 'idle';
    champ.aa.elapsedMs = 0;
  }
  if (rt.tracker.firstInputAtMs === null) rt.tracker.firstInputAtMs = state.timeMs;
  rt.emit('ATTACK_COMMAND', { targetId: dummy.id, cursor: { ...cursor } }, { pos: { ...cursor } });
  return true;
}

function startAAWindup(rt: SimRuntime, dummy: DummyState): void {
  const champ = rt.state.qiyana;
  breakStealth(rt);
  const windupMs = computeWindupMs(champ);
  champ.aa.phase = 'windup';
  champ.aa.targetId = dummy.id;
  champ.aa.elapsedMs = 0;
  champ.aa.windupMs = windupMs;
  champ.aa.backswingMs = AA_BACKSWING_MS;
  champ.aa.damageApplied = false;
  champ.aa.damageFrameMs = null;
  if (rt.tracker.firstInputAtMs === null) rt.tracker.firstInputAtMs = rt.state.timeMs;
  rt.emit(
    'AA_WINDUP',
    {
      targetId: dummy.id,
      windupMs,
      element: champ.element,
      aaCooldownMs: champ.aa.aaCooldownMs,
    },
    { pos: { ...champ.pos } },
  );
}

export function updateAA(rt: SimRuntime, dt: number): void {
  const state = rt.state;
  const champ = state.qiyana;
  const aa = champ.aa;
  const dtMs = dt * 1000;
  const dummy = state.dummy;

  if (aa.aaCooldownMs > 0) aa.aaCooldownMs = Math.max(0, aa.aaCooldownMs - dtMs);
  if (champ.hydraAnimMs > 0) champ.hydraAnimMs = Math.max(0, champ.hydraAnimMs - dtMs);

  if (champ.attackTargetId && (!dummy || !dummy.alive || dummy.id !== champ.attackTargetId)) {
    champ.attackTargetId = null;
    if (aa.phase === 'windup' || aa.phase === 'backswing' || aa.phase === 'approach') {
      aa.phase = 'idle';
      aa.elapsedMs = 0;
    }
  }
  if (!dummy || !dummy.alive) return;

  if (aa.phase === 'idle' || aa.phase === 'approach') {
    if (champ.attackTargetId === dummy.id) {
      const dist = distance(champ.pos, dummy.pos);
      const aaRange = aaCenterRange(champ);
      if (dist <= aaRange + 1e-6 && aa.aaCooldownMs <= 1e-6) {
        startAAWindup(rt, dummy);
      } else if (dist > aaRange + 1e-6) {
        aa.phase = 'approach';
      } else {
        aa.phase = 'idle';
      }
    } else {
      aa.phase = 'idle';
    }
    return;
  }

  if (aa.phase === 'windup') {
    aa.elapsedMs += dtMs;
    if (aa.elapsedMs >= aa.windupMs - 1e-9) {
      const base = aaDamage(champ);
      const dealt = applyDamage(rt, base, 'aa', {
        element: champ.element,
        applyPassive: true,
        autoAimed: false,
      });
      aa.damageApplied = true;
      aa.elapsedMs = aa.windupMs;
      aa.damageFrameMs = state.timeMs;
      const as = computeCurrentAS(champ);
      aa.aaCooldownMs = Math.max(0, (1000 / as) - aa.windupMs);
      aa.phase = 'backswing';
      rt.tracker.aaDamages.push({ timeMs: state.timeMs, damage: dealt, targetId: dummy.id });
      rt.tracker.aaHitCount += 1;
      rt.emit(
        'AA_DAMAGE',
        {
          targetId: dummy.id,
          damage: dealt,
          element: champ.element,
          windupMs: aa.windupMs,
          hpAfter: dummy.hp,
        },
        { pos: { ...dummy.pos }, damage: dealt, targetId: dummy.id },
      );
      rt.addEffect('aa_hit', { ...dummy.pos }, 180, { element: champ.element, radius: 55 });
    }
    return;
  }

  if (aa.phase === 'backswing') {
    aa.elapsedMs += dtMs;
    if (aa.elapsedMs >= aa.windupMs + AA_BACKSWING_MS - 1e-9) {
      aa.phase = 'idle';
      aa.elapsedMs = 0;
    }
  }
}

// ---------------------------------------------------------------------------
// Movement & Dummy AI
// ---------------------------------------------------------------------------

export function updateChampionMovement(rt: SimRuntime, dt: number): void {
  const state = rt.state;
  const champ = state.qiyana;
  if (champ.wDash || champ.eDash) return;

  // R windup locks movement; AA windup/backswing roots Qiyana in place.
  if (champ.rCast && champ.rCast.phase === 'windup') return;
  if (champ.aa.phase === 'windup' || champ.aa.phase === 'backswing') return;

  refreshChampionStats(champ);
  const step = champ.currentMS * dt;
  if (step <= 0) return;

  const dummy = state.dummy;

  // Walk-to-E queue.
  if (champ.pendingETargetId && dummy && dummy.alive && dummy.id === champ.pendingETargetId) {
    const d = distance(champ.pos, dummy.pos);
    if (d <= E_RANGE) {
      startEDash(rt, dummy);
      return;
    }
    const dir = normalize(sub(dummy.pos, champ.pos));
    champ.facing = dir;
    champ.facingAngle = Math.atan2(dir.y, dir.x);
    champ.pos = moveCircleWithSliding(champ.pos, scale(dir, Math.min(step, d)), champ.radius);
    return;
  }

  // Auto-attack approach.
  const aaRange = aaCenterRange(champ);
  if (champ.attackTargetId === dummy?.id && dummy && dummy.alive) {
    const a = champ.aa;
    if (a.phase === 'approach' || (a.phase === 'idle' && distance(champ.pos, dummy.pos) > aaRange)) {
      const d = distance(champ.pos, dummy.pos);
      if (d > aaRange) {
        const dir = normalize(sub(dummy.pos, champ.pos));
        const moveStep = Math.min(step, Math.max(0, d - (aaRange - 4)));
        if (moveStep > 0) {
          champ.facing = dir;
          champ.facingAngle = Math.atan2(dir.y, dir.x);
          champ.pos = moveCircleWithSliding(champ.pos, scale(dir, moveStep), champ.radius);
        }
      }
      return;
    }
  }

  // Move command.
  if (champ.moveTarget) {
    const d = distance(champ.pos, champ.moveTarget);
    if (d <= 3) {
      champ.moveTarget = null;
      return;
    }
    const dir = normalize(sub(champ.moveTarget, champ.pos));
    champ.facing = dir;
    champ.facingAngle = Math.atan2(dir.y, dir.x);
    const moveStep = Math.min(step, d);
    champ.pos = moveCircleWithSliding(champ.pos, scale(dir, moveStep), champ.radius);
    if (distance(champ.pos, champ.moveTarget) <= 3) {
      champ.pos = { ...champ.moveTarget };
      champ.moveTarget = null;
    }
  }
}

export function updateDummy(rt: SimRuntime, dt: number): void {
  const state = rt.state;
  const dummy = state.dummy;
  if (!dummy) return;
  refreshDummyStatus(dummy);

  const dtMs = dt * 1000;
  if (dummy.stunTimer > 0) dummy.stunTimer = Math.max(0, dummy.stunTimer - dt);
  if (dummy.rootTimer > 0) dummy.rootTimer = Math.max(0, dummy.rootTimer - dt);
  if (dummy.slowTimer > 0) dummy.slowTimer = Math.max(0, dummy.slowTimer - dt);
  refreshDummyStatus(dummy);

  if (!dummy.alive) {
    dummy.knockback = null;
    return;
  }

  // Knockback takes precedence over AI movement and is clamped by walls.
  if (dummy.knockback) {
    const kb = dummy.knockback;
    const stepU = Math.min(kb.remainingU, kb.speedUPerSec * dt);
    const intended = add(dummy.pos, scale(kb.dir, stepU));
    const next = moveCircleWithSliding(dummy.pos, scale(kb.dir, stepU), dummy.radius);
    const moved = distance(dummy.pos, next);
    dummy.pos = next;
    if (moved < stepU * 0.25 && distance(next, intended) > stepU * 0.5) {
      // Slammed into impassable terrain / arena wall.
      dummy.knockback = null;
    } else {
      kb.remainingU -= stepU;
      if (kb.remainingU <= 1e-6) dummy.knockback = null;
    }
    refreshDummyStatus(dummy);
    return;
  }

  if (dummy.isStunned || dummy.isRooted) {
    refreshDummyStatus(dummy);
    return;
  }

  const speedMult = dummy.isSlowed ? 0.8 : 1;
  const speed = (behaviorSpeed(dummy.behavior) ?? 0) * speedMult;
  if (speed <= 0) return;
  const step = speed * dt;

  const b = dummy.behavior;
  switch (b.type) {
    case 'stationary':
      break;
    case 'strafe': {
      const dir = normalize(b.dir);
      let sign = dummy.strafeSign;
      let next = add(dummy.pos, scale(dir, sign * step));
      if (distance(dummy.anchor, next) > b.bounds) {
        sign = (sign * -1) as 1 | -1;
        dummy.strafeSign = sign;
        next = add(dummy.pos, scale(dir, sign * step));
        if (distance(dummy.anchor, next) > b.bounds) {
          next = add(dummy.anchor, scale(dir, sign * b.bounds));
        }
      }
      const delta = sub(next, dummy.pos);
      dummy.pos = moveCircleWithSliding(dummy.pos, delta, dummy.radius);
      break;
    }
    case 'chase': {
      const target = state.qiyana.pos;
      const d = distance(dummy.pos, target);
      const stopDist = b.stopDistance;
      if (d > stopDist + 1e-6) {
        const moveStep = Math.min(step, d - stopDist);
        const dir = normalize(sub(target, dummy.pos));
        dummy.pos = moveCircleWithSliding(dummy.pos, scale(dir, moveStep), dummy.radius);
      }
      break;
    }
    case 'patrol': {
      if (b.points.length === 0) break;
      let target = b.points[dummy.patrolIndex % b.points.length]!;
      let d = distance(dummy.pos, target);
      if (d <= step) {
        dummy.pos = { ...target };
        dummy.patrolIndex = (dummy.patrolIndex + 1) % b.points.length;
        target = b.points[dummy.patrolIndex]!;
        d = distance(dummy.pos, target);
      }
      if (d > 1e-6) {
        const dir = normalize(sub(target, dummy.pos));
        dummy.pos = moveCircleWithSliding(dummy.pos, scale(dir, Math.min(step, d)), dummy.radius);
      }
      break;
    }
    case 'retreat': {
      const target = b.target;
      const d = distance(dummy.pos, target);
      if (d > 1e-6) {
        const dir = normalize(sub(target, dummy.pos));
        dummy.pos = moveCircleWithSliding(dummy.pos, scale(dir, Math.min(step, d)), dummy.radius);
      }
      break;
    }
    default:
      break;
  }
  void dtMs;
  refreshDummyStatus(dummy);
}

function behaviorSpeed(b: DummyBehavior): number | null {
  switch (b.type) {
    case 'stationary':
      return null;
    case 'strafe':
    case 'chase':
    case 'patrol':
    case 'retreat':
      return b.speed;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Visual effect upkeep
// ---------------------------------------------------------------------------

export function updateVisualEffects(state: SimState): void {
  if (state.wSiphon && state.timeMs >= state.wSiphon.startedAtMs + state.wSiphon.durationMs) {
    state.wSiphon = null;
  }
  if (state.visualEffects.length === 0) return;
  state.visualEffects = state.visualEffects.filter((fx) => fx.createdAtMs + fx.durationMs > state.timeMs);
}

// ---------------------------------------------------------------------------
// Utility exports for engine / tests
// ---------------------------------------------------------------------------

export function isPointWalkable(pos: Vec2, radius: number = QIYANA_RADIUS): boolean {
  return isWalkable(pos, radius);
}

export function resolveChampionDash(from: Vec2, intended: Vec2): Vec2 {
  return resolveDashDestination(from, intended, QIYANA_RADIUS);
}

export function clampChampion(pos: Vec2): Vec2 {
  return resolveCircleCollisions(pos, QIYANA_RADIUS);
}

export function makeVisualEffect(
  state: SimState,
  kind: string,
  pos: Vec2,
  durationMs: number,
  extra?: Partial<VisualEffect>,
): VisualEffect {
  const fx: VisualEffect = {
    id: `fx_${state.tick}_${state.visualEffects.length}_${kind}`,
    kind,
    pos: { ...pos },
    createdAtMs: state.timeMs,
    durationMs,
  };
  if (extra) {
    if (extra.endPos) fx.endPos = { ...extra.endPos };
    if (extra.radius !== undefined) fx.radius = extra.radius;
    if (extra.element !== undefined) fx.element = extra.element;
    if (extra.data !== undefined) fx.data = extra.data;
  }
  return fx;
}

export function buildTracker(drillId: number | null, mode: AttemptTracker['mode']): AttemptTracker {
  return {
    drillId,
    mode,
    startedAtMs: null,
    endedAtMs: null,
    totalTimeMs: 0,
    totalDamage: 0,
    wAttempts: 0,
    wValid: 0,
    wRejected: 0,
    wWrongElement: 0,
    wRejections: [],
    grabs: [],
    passiveProcs: 0,
    passiveResets: 0,
    noPassiveResetCount: 0,
    rockExecutes: 0,
    rockNoExecute: [],
    rDetonations: 0,
    rNoTerrainHits: 0,
    rFlashOffsetsMs: [],
    rFlashLateMs: null,
    eqBufferSetCount: 0,
    eqAutoAimHits: 0,
    eqBufferMissedAtMs: null,
    eqAccidentalBufferCount: 0,
    qCasts: 0,
    qHits: [],
    qMisses: [],
    eCasts: 0,
    eHits: 0,
    wCasts: 0,
    rCasts: 0,
    flashes: [],
    hydraCasts: [],
    igniteCastAtMs: null,
    igniteTicksApplied: 0,
    igniteDamage: 0,
    aaDamages: [],
    aaCanceledEarlyCount: 0,
    aaCancelEvents: [],
    canceledAAs: 0,
    dummyKilled: false,
    dummyDeathAtMs: null,
    dummyDamageLog: [],
    flick: {
      targetLeftAtMs: null,
      targetToTerrainMs: null,
      wAtMs: null,
      terrainToTargetMs: null,
      q2AtMs: null,
      roundTripMs: null,
      peakCursorSpeed: 0,
      pathDistanceU: 0,
      directDistanceU: 0,
      straightness: null,
      q2CastFound: false,
    },
    promptFlicksMs: [],
    promptIndex: 0,
    promptWrongElements: 0,
    defenseAngleDeg: null,
    wastedInputs: 0,
    firstInputAtMs: null,
    q1Hit: false,
    q2Hit: false,
    eQBufferedHit: false,
    aaHitCount: 0,
    hydraHitCount: 0,
    rDetonationHit: false,
    rFlashExecuted: false,
    rockExecuteInDrill: false,
    passiveResetInDrill: false,
    wToRockInDrill: false,
    killConfirmedAtMs: null,
    cursorSamples: [],
  };
}

export { clamp, pointInPolygon, closestPointOnZone, resolveCircleCollisions };
