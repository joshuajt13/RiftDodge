import { describe, expect, it } from 'vitest';
import {
  ARENA_MAX_X,
  ARENA_MAX_Y,
  ARENA_MIN_X,
  ARENA_MIN_Y,
  BRAZIER_ANCHORS,
  DUMMY_RADIUS,
  LANE_NX,
  LANE_NY,
  LANE_UX,
  LANE_UY,
  QIYANA_RADIUS,
  SIM_DT,
  SR_MID_ORIGIN_X,
  SR_MID_ORIGIN_Y,
  TERRAIN_ZONES,
  TURRET_AGGRO_CENTER_DIST,
  TURRET_ATTACK_RANGE_EDGE,
  TURRET_RADIUS,
  TURRET_RING_RADIUS,
  add,
  closestBoundaryPoint,
  distance,
  distanceToPolygon,
  distanceToZone,
  findZoneById,
  lerp,
  normalize,
  pointInPolygon,
  pointInZone,
  queryTerrainAtPoint,
  scale,
  srToWorld,
  stToWorld,
  sub,
  worldToSR,
  worldToST,
  zonesOfElement,
} from '../src/qiyana/sim/arena';
import { QiyanaSimEngine } from '../src/qiyana/sim/engine';
import { DRILLS, DRILL_COUNT, getDrillById } from '../src/qiyana/sim/drills';
import {
  AA_EDGE_RANGE,
  AA_EMPOWERED_BONUS_RANGE,
  BOOTS_MS_BONUS,
  E_DASH_DISTANCE,
  QIYANA_BASE_MS,
  Q_BASE_RANGE,
  Q_ELEM_PHASE1_RANGE,
  Q_ELEM_PHASE2_RANGE,
  R_ROCK_PERIMETER_REACH,
  W_SIPHON_DURATION_MS,
  aaCenterRange,
  createChampion,
} from '../src/qiyana/sim/qiyana';
import type {
  InputAction,
  SimEvent,
  SimState,
  TerrainType,
  TerrainZone,
  Vec2,
} from '../src/qiyana/sim/types';

const DT = SIM_DT;

function st(s: number, t: number): Vec2 {
  return stToWorld(s, t);
}

function eventsOfType(state: SimState, type: SimEvent['type']): SimEvent[] {
  return state.events.filter((e) => e.type === type);
}

function pointInsideZoneNear(zone: TerrainZone, from: Vec2, inset = 12): Vec2 {
  if (zone.shape === 'circle') {
    const dir = normalize(sub(from, zone.center));
    return add(zone.center, scale(dir, Math.max(1, (zone.radius ?? 40) - inset)));
  }
  const bp = closestBoundaryPoint(from, zone);
  const preferred = normalize(sub(zone.center, bp));
  const matchesZone = (c: Vec2): boolean =>
    pointInPolygon(c, zone.polygon) &&
    queryTerrainAtPoint(c, c, 'guided').zoneId === zone.id;
  // Fan inward from the closest boundary point until a point strictly inside is found.
  for (const angleDeg of [0, 15, -15, 30, -30, 45, -45, 60, -60, 90, -90, 120, -120, 150, -150, 180]) {
    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dir = {
      x: preferred.x * cos - preferred.y * sin,
      y: preferred.x * sin + preferred.y * cos,
    };
    const candidate = add(bp, scale(dir, inset));
    if (matchesZone(candidate)) return candidate;
  }
  const distCenter = distance(bp, zone.center);
  for (let step = 2; step <= Math.max(4, distCenter); step += 2) {
    const candidate = add(bp, scale(preferred, Math.min(step, distCenter)));
    if (matchesZone(candidate)) return candidate;
  }
  return { ...zone.center };
}

function nearestZoneOfElement(element: TerrainType, from: Vec2): TerrainZone {
  const zones = zonesOfElement(element);
  let best = zones[0]!;
  let bestDist = Infinity;
  for (const z of zones) {
    const d = distanceToZone(from, z);
    if (d < bestDist) {
      bestDist = d;
      best = z;
    }
  }
  return best;
}

class Sim {
  engine: QiyanaSimEngine;
  cursor: Vec2;

  constructor(drillId: number, seed = 20261222, mode: 'guided' | 'challenge' = 'guided') {
    this.engine = new QiyanaSimEngine({ drillId, mode, seed });
    this.cursor = { ...this.engine.state.cursor };
  }

  get state(): SimState {
    return this.engine.state;
  }

  step(n = 1): void {
    for (let i = 0; i < n; i += 1) {
      this.engine.recordCursor(this.cursor);
      this.engine.step();
    }
  }

  moveTo(target: Vec2, ticks = 8): void {
    const from = { ...this.cursor };
    for (let i = 1; i <= ticks; i += 1) {
      this.cursor = lerp(from, target, i / ticks);
      this.engine.recordCursor(this.cursor);
      this.engine.step();
    }
  }

  press(action: InputAction, target?: Vec2): void {
    if (target) this.cursor = { ...target };
    this.engine.recordCursor(this.cursor);
    this.engine.enqueueCommand({ action, cursor: this.cursor });
    this.engine.step();
  }

  waitFor(predicate: (engine: QiyanaSimEngine) => boolean, maxTicks = 1600, label = 'condition'): void {
    for (let i = 0; i < maxTicks; i += 1) {
      if (predicate(this.engine)) return;
      if (this.engine.state.status !== 'running') return;
      this.step();
    }
    throw new Error(`Timed out waiting for ${label}`);
  }
}

function expectPass(report: NonNullable<ReturnType<QiyanaSimEngine['getReport']>>, drillId: number): void {
  expect(report.drillId).toBe(drillId);
  expect(report.completed).toBe(true);
  expect(report.passed).toBe(true);
  expect(['S+', 'S', 'A']).toContain(report.grade);
}

// ============================================================================
// 1. Arena geometry & strict terrain hit-testing
// ============================================================================

describe('arena terrain & strict W hit-testing', () => {
  it('builds all 22 D-014 terrain zones (12 walls + 2 turrets, 2 rivers, 6 bushes)', () => {
    expect(TERRAIN_ZONES.length).toBe(22);
    expect(TERRAIN_ZONES.filter((z) => z.element === 'rock' && z.impassable).length).toBe(14);
    expect(TERRAIN_ZONES.filter((z) => z.kind === 'wall').length).toBe(12);
    expect(TERRAIN_ZONES.filter((z) => z.kind === 'turret').length).toBe(2);
    expect(TERRAIN_ZONES.filter((z) => z.element === 'ice').length).toBe(2);
    expect(TERRAIN_ZONES.filter((z) => z.element === 'grass').length).toBe(6);
    expect(TERRAIN_ZONES.filter((z) => z.kind === 'river').length).toBe(2);
    expect(TERRAIN_ZONES.filter((z) => z.kind === 'bush').length).toBe(6);
    expect(BRAZIER_ANCHORS.length).toBe(4);
    // Mid lane center is clear of all terrain; S14 bushes start 490u from center.
    for (const z of TERRAIN_ZONES) {
      expect(pointInZone(st(0, 0), z)).toBe(false);
    }
  });

  it('rejects empty mid-lane floor with NO_TERRAIN_UNDER_CURSOR + missDistance', () => {
    const center = st(0, 0);
    const res = queryTerrainAtPoint(center, center, 'guided');
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('NO_TERRAIN_UNDER_CURSOR');
    expect(res.nearestTerrain).toBe('grass');
    expect(res.missDistance).toBeCloseTo(490, 1);
    expect(res.nearestBoundaryPoint).toBeTruthy();
    expect(res.cursorStrictlyInside).toBe(false);
  });

  it('applies strict 24u guided vs 14u challenge snap radii on wall_ne (t = -480)', () => {
    // Point 20u outside wall_ne mid-lane face (wall_ne spans s=[495,1320] at t=-480).
    const cursor = st(700, -480 + 20);
    const qiyana = st(0, 0);
    const guided = queryTerrainAtPoint(cursor, qiyana, 'guided');
    expect(guided.ok).toBe(true);
    expect(guided.element).toBe('rock');
    expect(guided.zoneId).toBe('wall_ne');

    const challenge = queryTerrainAtPoint(cursor, qiyana, 'challenge');
    expect(challenge.ok).toBe(false);
    expect(challenge.reason).toBe('NO_TERRAIN_UNDER_CURSOR');
    expect(challenge.nearestTerrain).toBe('rock');
    expect(challenge.missDistance).toBeCloseTo(20, 1);

    const justInsideChallenge = st(700, -480 + 13);
    expect(queryTerrainAtPoint(justInsideChallenge, qiyana, 'challenge').ok).toBe(true);
  });

  it('uses priority Grass > Rock > Ice for layered terrain (pixel bush over river)', () => {
    const pixelBush = findZoneById('bush_pixel_nw')!;
    const pixelProbe = pixelBush.center;
    const pixelRes = queryTerrainAtPoint(pixelProbe, pixelProbe, 'guided');
    expect(pixelRes.ok).toBe(true);
    expect(pixelRes.element).toBe('grass');
    expect(pixelRes.zoneId).toBe('bush_pixel_nw');

    const riverProbe = st(0, -800);
    const riverRes = queryTerrainAtPoint(riverProbe, riverProbe, 'guided');
    expect(riverRes.ok).toBe(true);
    expect(riverRes.element).toBe('ice');
    expect(riverRes.zoneId).toBe('river_nw');

    const wallProbe = st(900, -680);
    const wallRes = queryTerrainAtPoint(wallProbe, wallProbe, 'guided');
    expect(wallRes.ok).toBe(true);
    expect(wallRes.element).toBe('rock');
    expect(wallRes.zoneId).toBe('wall_ne');

    const turretProbe = findZoneById('turret_red')!.center;
    const turretRes = queryTerrainAtPoint(turretProbe, turretProbe, 'guided');
    expect(turretRes.ok).toBe(true);
    expect(turretRes.element).toBe('rock');
    expect(turretRes.zoneId).toBe('turret_red');
  });

  it('rejects valid terrain beyond 1100u grab range with TERRAIN_OUT_OF_RANGE', () => {
    const redTurret = findZoneById('turret_red')!;
    const blueTurret = findZoneById('turret_blue')!;
    const res = queryTerrainAtPoint(blueTurret.center, redTurret.center, 'guided');
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('TERRAIN_OUT_OF_RANGE');
    expect(res.zoneId).toBe('turret_blue');
    expect(res.distanceU).toBeGreaterThan(1100);
    expect(Math.abs((res.distanceU ?? 0) - 3759.64)).toBeLessThanOrEqual(0.5);
  });

  it('rejects W on empty lane floor without cast, cooldown, or movement', () => {
    const engine = new QiyanaSimEngine({ drillId: 2, mode: 'guided', seed: 1 });
    // Move cursor to empty lane center (0,0) and press W.
    engine.recordCursor(st(0, 0));
    engine.enqueueCommand({ action: 'w', cursor: st(0, 0) });
    const posBefore = { ...engine.state.qiyana.pos };
    const wCdBefore = engine.state.qiyana.cooldowns.w;
    engine.step();
    expect(engine.state.qiyana.wDash).toBeNull();
    expect(engine.state.qiyana.cooldowns.w).toBe(wCdBefore);
    expect(distance(engine.state.qiyana.pos, posBefore)).toBeLessThan(1e-6);
    const reject = eventsOfType(engine.state, 'W_REJECTED')[0];
    expect(reject).toBeTruthy();
    expect(reject!.data?.reason).toBe('NO_TERRAIN_UNDER_CURSOR');
    expect(Number(reject!.data?.missDistance)).toBeCloseTo(490, 1);
    expect(reject!.data?.nearestTerrain).toBe('grass');
  });
});

// ============================================================================
// 2. W Terrashape, Q reset, Royal Privilege & terrain MS
// ============================================================================

describe('W — Terrashape, element swap, Q reset & Royal Privilege', () => {
  it('dashes 300u toward cursor, equips element and immediately resets Q cooldown', () => {
    const engine = new QiyanaSimEngine({ drillId: 2, mode: 'guided', seed: 1 });
    engine.loadSandbox({
      profile: 'pre6',
      startElement: 'none',
      startPos: st(0, 0),
      dummyPos: st(200, 200),
      maxHp: 900,
      dummyBehavior: 'stationary',
    });
    engine.state.qiyana.cooldowns.q = 5;
    const startPos = { ...engine.state.qiyana.pos };
    // Aim at the 1:1 wall_ne face; the 300 u dash ends in open lane floor well before the wall.
    const cursor = pointInsideZoneNear(findZoneById('wall_ne')!, startPos, 14);
    engine.recordCursor(cursor);
    engine.enqueueCommand({ action: 'w', cursor });
    engine.step();
    // W equip + Q reset happen immediately on cast.
    expect(engine.state.qiyana.cooldowns.q).toBe(0);
    expect(engine.state.qiyana.element).toBe('rock');
    expect(engine.state.qiyana.wDash).not.toBeNull();
    // Dash completes after 200ms (24 ticks at 120Hz).
    for (let i = 0; i < 30; i += 1) engine.step();
    expect(engine.state.qiyana.wDash).toBeNull();
    const dashDist = distance(startPos, engine.state.qiyana.pos);
    expect(dashDist).toBeGreaterThan(250);
    expect(dashDist).toBeLessThanOrEqual(301);
  });

  it('resets Royal Privilege only when W grabs a DIFFERENT element', () => {
    // Engine A: start Ice, Q(Ice) consumes passive, W(Ice) does NOT reset.
    const engine = new QiyanaSimEngine({ drillId: 1, mode: 'guided', seed: 1 });
    engine.loadSandbox({
      profile: 'pre6',
      startElement: 'ice',
      startPos: st(-120, -40),
      dummyPos: st(90, -40),
      maxHp: 900,
      dummyBehavior: 'stationary',
    });
    const dummyPos = { ...engine.state.dummy!.pos };
    // Q(Ice) hits dummy and consumes Royal Privilege.
    engine.recordCursor(dummyPos);
    engine.enqueueCommand({ action: 'q', cursor: dummyPos });
    for (let i = 0; i < 30 && eventsOfType(engine.state, 'Q_HIT').length === 0; i += 1) engine.step();
    expect(eventsOfType(engine.state, 'Q_HIT').length).toBe(1);
    expect(eventsOfType(engine.state, 'PASSIVE_PROCCED').length).toBe(1);
    expect(engine.state.qiyana.passiveReady).toBe(false);

    // W grabs Ice again (same element as last used on target) -> NO reset.
    engine.state.qiyana.cooldowns.w = 0;
    // Strictly inside river_nw and clear of the overlapping bush_nw grass zone.
    const iceCursor = st(300, -800);
    engine.recordCursor(iceCursor);
    engine.enqueueCommand({ action: 'w', cursor: iceCursor });
    engine.step();
    expect(engine.state.qiyana.element).toBe('ice');
    expect(engine.state.qiyana.passiveReady).toBe(false);
    expect(eventsOfType(engine.state, 'NO_PASSIVE_RESET').length).toBe(1);
    expect(eventsOfType(engine.state, 'PASSIVE_RESET').length).toBe(0);

    // W grabs Rock (different) -> Royal Privilege resets.
    engine.state.qiyana.cooldowns.w = 0;
    engine.state.qiyana.cooldowns.q = 4;
    const rockCursor = pointInsideZoneNear(findZoneById('wall_ne')!, engine.state.qiyana.pos, 16);
    engine.recordCursor(rockCursor);
    engine.enqueueCommand({ action: 'w', cursor: rockCursor });
    engine.step();
    expect(engine.state.qiyana.element).toBe('rock');
    expect(engine.state.qiyana.passiveReady).toBe(true);
    expect(eventsOfType(engine.state, 'PASSIVE_RESET').length).toBe(1);
    expect(engine.state.qiyana.cooldowns.q).toBe(0);
  });

  it('grants +8% terrain-proximity MS while holding a matching element within 250u', () => {
    // Near wall_ne (st(700,-350), 130u from t=-480 face) with Rock held -> boosted.
    const near = new QiyanaSimEngine({ drillId: 2, mode: 'guided', seed: 1 });
    near.loadSandbox({
      profile: 'pre6',
      startElement: 'rock',
      startPos: st(700, -350),
      dummyPos: st(900, -200),
    });
    near.step();
    expect(near.state.qiyana.terrainMsBoost).toBe(true);
    expect(near.state.qiyana.currentMS).toBeCloseTo(360 * 1.08, 3);

    // Center of mid lane > 250u from any terrain -> no boost.
    const far = new QiyanaSimEngine({ drillId: 2, mode: 'guided', seed: 1 });
    far.loadSandbox({
      profile: 'pre6',
      startElement: 'rock',
      startPos: st(0, 0),
      dummyPos: st(900, -200),
    });
    far.step();
    expect(far.state.qiyana.terrainMsBoost).toBe(false);
    expect(far.state.qiyana.currentMS).toBeCloseTo(360, 3);
  });
});

// ============================================================================
// 3. E-Q Auto-Aim Buffer
// ============================================================================

describe('E-Q auto-aim buffer', () => {
  it('buffers Q during E dash and auto-aims at dummy even after cursor flicks 500u off-target', () => {
    const engine = new QiyanaSimEngine({ drillId: 3, mode: 'guided', seed: 1 });
    engine.loadSandbox({
      profile: 'pre6',
      startElement: 'ice',
      startPos: st(-220, 0),
      dummyPos: st(180, -30),
      maxHp: 900,
      dummyBehavior: 'stationary',
    });
    const dummy = engine.state.dummy!;
    // E on dummy.
    engine.recordCursor(dummy.pos);
    engine.enqueueCommand({ action: 'e', cursor: dummy.pos });
    engine.step();
    expect(engine.state.qiyana.eDash).not.toBeNull();
    // Move cursor far off-target to wall_ne and press Q during E dash.
    const wallPt = findZoneById('wall_ne')!.center;
    for (let i = 1; i <= 4; i += 1) {
      const p = lerp(dummy.pos, wallPt, i / 4);
      engine.recordCursor(p);
      engine.step();
    }
    engine.recordCursor(wallPt);
    engine.enqueueCommand({ action: 'q', cursor: wallPt });
    engine.step();
    expect(engine.state.qiyana.eDash?.qBuffered).toBe(true);
    expect(eventsOfType(engine.state, 'EQ_BUFFER_SET').length).toBe(1);
    // Continue stepping until Q hits.
    for (let i = 0; i < 40 && eventsOfType(engine.state, 'Q_HIT').length === 0; i += 1) {
      engine.recordCursor(wallPt);
      engine.step();
    }
    const qHit = eventsOfType(engine.state, 'Q_HIT')[0]!;
    expect(qHit).toBeTruthy();
    expect(qHit.data?.autoAimed).toBe(true);
    expect(qHit.data?.element).toBe('ice');
    expect(eventsOfType(engine.state, 'Q_AUTO_AIMED').length).toBe(1);
    expect(eventsOfType(engine.state, 'ICE_ROOT').length).toBe(1);
    expect(dummy.rootTimer).toBeGreaterThan(0.8);
    expect(dummy.hp).toBeLessThan(900);
  });

  it('unbuffered Q follows cursor strictly and misses when cursor is on a Wall', () => {
    const engine = new QiyanaSimEngine({ drillId: 2, mode: 'guided', seed: 1 });
    engine.loadSandbox({
      profile: 'pre6',
      startElement: 'ice',
      startPos: st(-220, 0),
      dummyPos: st(180, -30),
      maxHp: 900,
      dummyBehavior: 'stationary',
    });
    const wallPt = findZoneById('wall_ne')!.center;
    engine.recordCursor(wallPt);
    engine.enqueueCommand({ action: 'q', cursor: wallPt });
    for (let i = 0; i < 60; i += 1) {
      engine.recordCursor(wallPt);
      engine.step();
    }
    expect(eventsOfType(engine.state, 'Q_HIT').length).toBe(0);
    expect(eventsOfType(engine.state, 'Q_MISS').length).toBeGreaterThanOrEqual(1);
    expect(engine.state.dummy!.hp).toBe(900);
  });

  it('roots a moving/strafing dummy for 1.0s and slows it afterwards', () => {
    const engine = new QiyanaSimEngine({ drillId: 1, mode: 'guided', seed: 7 });
    engine.loadSandbox({
      profile: 'pre6',
      startElement: 'ice',
      startPos: st(-220, 0),
      dummyPos: st(180, -30),
      maxHp: 2000,
      dummyBehavior: 'strafe',
    });
    const dummy0 = { ...engine.state.dummy!.pos };
    engine.recordCursor(engine.state.dummy!.pos);
    engine.enqueueCommand({ action: 'e', cursor: engine.state.dummy!.pos });
    engine.step();
    for (let i = 0; i < 5; i += 1) engine.step();
    const wallPt = findZoneById('wall_ne')!.center;
    engine.recordCursor(wallPt);
    engine.enqueueCommand({ action: 'q', cursor: wallPt });
    for (let i = 0; i < 60 && eventsOfType(engine.state, 'ICE_ROOT').length === 0; i += 1) {
      engine.recordCursor(wallPt);
      engine.step();
    }
    expect(eventsOfType(engine.state, 'ICE_ROOT').length).toBe(1);
    const rootedPos = { ...engine.state.dummy!.pos };
    expect(distance(rootedPos, dummy0)).toBeGreaterThan(10);
    expect(engine.state.dummy!.isRooted).toBe(true);
    // Step 0.5s: dummy should not move while rooted.
    for (let i = 0; i < 60; i += 1) {
      engine.recordCursor(wallPt);
      engine.step();
    }
    expect(distance(engine.state.dummy!.pos, rootedPos)).toBeLessThan(0.5);
    // After 1.0s root expires; slow applies (0.8x speed) for 0.5s.
    for (let i = 0; i < 65; i += 1) {
      engine.recordCursor(wallPt);
      engine.step();
    }
    expect(engine.state.dummy!.isRooted).toBe(false);
    expect(engine.state.dummy!.slowTimer).toBeGreaterThan(0);
    expect(engine.state.dummy!.isSlowed).toBe(true);
    // Slow ends 0.5s after root expiry.
    for (let i = 0; i < 70; i += 1) {
      engine.recordCursor(wallPt);
      engine.step();
    }
    expect(engine.state.dummy!.slowTimer).toBe(0);
    expect(engine.state.dummy!.isSlowed).toBe(false);
  });
});

// ============================================================================
// 4. R shockwave, terrain detonation & stun
// ============================================================================

describe('R — shockwave, terrain detonation & stun', () => {
  it('deals 0 damage and 0 stun on open lane floor and logs R_NO_TERRAIN_HIT', () => {
    const engine = new QiyanaSimEngine({ drillId: 1, mode: 'guided', seed: 1 });
    engine.loadSandbox({
      profile: 'pre6',
      startElement: 'none',
      startPos: st(-300, 0),
      dummyPos: st(100, 0),
      maxHp: 1200,
      dummyBehavior: 'stationary',
    });
    const hpBefore = engine.state.dummy!.hp;
    const aim = st(575, 0); // straight down open mid lane (ends before turret_red)
    engine.recordCursor(aim);
    engine.enqueueCommand({ action: 'r', cursor: aim });
    for (let i = 0; i < 120; i += 1) {
      engine.recordCursor(aim);
      engine.step();
    }
    expect(eventsOfType(engine.state, 'R_NO_TERRAIN_HIT').length).toBe(1);
    expect(eventsOfType(engine.state, 'R_DETONATED').length).toBe(0);
    expect(eventsOfType(engine.state, 'R_HIT_KNOCKBACK').length).toBe(1);
    expect(engine.state.dummy!.hp).toBe(hpBefore);
    expect(engine.state.dummy!.stunTimer).toBe(0);
    expect(engine.state.qiyana.lastRWindupEndMs).not.toBeNull();
  });

  it('detonates Rock Wall, River (Ice) and Brush (Grass) for damage + 1.0s stun', () => {
    const cases: Array<{
      name: string;
      qStart: Vec2;
      dummyPos: Vec2;
      aim: Vec2;
      zoneId: string;
    }> = [
      {
        name: 'Rock Wall',
        qStart: st(700, -180),
        dummyPos: st(700, -380),
        aim: st(700, -520),
        zoneId: 'wall_ne',
      },
      {
        name: 'River (Ice)',
        qStart: st(318, -100),
        dummyPos: st(318, -500),
        aim: st(318, -800),
        zoneId: 'river_nw',
      },
      {
        name: 'Brush (Grass)',
        qStart: st(0, -150),
        dummyPos: st(0, -430),
        aim: st(0, -560),
        zoneId: 'bush_nw',
      },
    ];

    for (const c of cases) {
      const engine = new QiyanaSimEngine({ drillId: 1, mode: 'guided', seed: 1 });
      engine.loadSandbox({
        profile: 'pre6',
        startElement: 'none',
        startPos: c.qStart,
        dummyPos: c.dummyPos,
        maxHp: 2000,
        dummyBehavior: 'stationary',
      });
      const hpBefore = engine.state.dummy!.hp;
      engine.recordCursor(c.aim);
      engine.enqueueCommand({ action: 'r', cursor: c.aim });
      for (let i = 0; i < 150 && eventsOfType(engine.state, 'R_DETONATED').length === 0; i += 1) {
        engine.recordCursor(c.aim);
        engine.step();
      }
      const det = eventsOfType(engine.state, 'R_DETONATED')[0];
      expect(det, c.name).toBeTruthy();
      expect(det!.data?.terrainElement, c.name).toBe(
        findZoneById(c.zoneId)!.element,
      );
      expect(det!.data?.zoneId, c.name).toBe(c.zoneId);
      const damage = hpBefore - engine.state.dummy!.hp;
      const expectedBase = 150 + 1.25 * 18 + 0.1 * 2000 + (15 + 0.3 * 18);
      expect(damage, c.name).toBeCloseTo(expectedBase, 1);
      expect(engine.state.dummy!.isStunned, c.name).toBe(true);
      expect(engine.state.dummy!.stunTimer, c.name).toBeGreaterThan(0.85);
      expect(eventsOfType(engine.state, 'R_STUN').length, c.name).toBe(1);
    }
  });
});

// ============================================================================
// 5. Auto-attack windup & backswing cancels
// ============================================================================

describe('Auto-attack 4-phase state machine & animation cancels', () => {
  function setupAA(startElement: 'none' | 'ice' = 'none'): QiyanaSimEngine {
    const engine = new QiyanaSimEngine({ drillId: 1, mode: 'guided', seed: 1 });
    engine.loadSandbox({
      profile: 'pre6',
      startElement,
      startPos: st(-120, 0),
      dummyPos: st(60, 0),
      maxHp: 1500,
      dummyBehavior: 'stationary',
    });
    return engine;
  }

  it('early cancel during AA windup deals 0 AA damage and emits AA_CANCELED_EARLY', () => {
    const engine = setupAA('none');
    const dummy = engine.state.dummy!;
    engine.recordCursor(dummy.pos);
    engine.enqueueCommand({ action: 'attack', cursor: dummy.pos });
    engine.step();
    expect(eventsOfType(engine.state, 'AA_WINDUP').length).toBe(1);
    // Step ~80ms into the 200ms windup.
    for (let i = 0; i < 9; i += 1) {
      engine.recordCursor(dummy.pos);
      engine.step();
    }
    expect(eventsOfType(engine.state, 'AA_DAMAGE').length).toBe(0);
    engine.enqueueCommand({ action: 'q', cursor: dummy.pos });
    engine.step();
    const early = eventsOfType(engine.state, 'AA_CANCELED_EARLY')[0]!;
    expect(early).toBeTruthy();
    expect(Number(early.data?.remainingMs)).toBeGreaterThan(50);
    expect(eventsOfType(engine.state, 'AA_DAMAGE').length).toBe(0);
    // Q did fire and hit, so only the Q damage (~108.5) landed, never the AA (90).
    for (let i = 0; i < 20 && eventsOfType(engine.state, 'Q_HIT').length === 0; i += 1) {
      engine.recordCursor(dummy.pos);
      engine.step();
    }
    expect(eventsOfType(engine.state, 'Q_HIT').length).toBe(1);
    expect(eventsOfType(engine.state, 'AA_DAMAGE').length).toBe(0);
    expect(1500 - engine.state.dummy!.hp).toBeCloseTo(95 + 0.75 * 18 + (15 + 0.3 * 18), 1);
  });

  it('backswing cancel into Q is perfect (0-80ms) and lands both AA + Q damage', () => {
    const engine = setupAA('none');
    const dummy = engine.state.dummy!;
    engine.recordCursor(dummy.pos);
    engine.enqueueCommand({ action: 'attack', cursor: dummy.pos });
    for (let i = 0; i < 80 && eventsOfType(engine.state, 'AA_DAMAGE').length === 0; i += 1) {
      engine.recordCursor(dummy.pos);
      engine.step();
    }
    expect(eventsOfType(engine.state, 'AA_DAMAGE').length).toBe(1);
    expect(engine.state.qiyana.aa.phase).toBe('backswing');
    // Next tick press Q: cancels AA backswing.
    engine.enqueueCommand({ action: 'q', cursor: dummy.pos });
    engine.step();
    const cancel = eventsOfType(engine.state, 'AA_CANCEL')[0]!;
    expect(cancel).toBeTruthy();
    expect(cancel.data?.quality).toBe('perfect');
    expect(Number(cancel.data?.deltaMs)).toBeLessThanOrEqual(80);
    expect(eventsOfType(engine.state, 'AA_CANCELED_EARLY').length).toBe(0);
    expect(eventsOfType(engine.state, 'Q_CAST').length).toBe(1);
    for (let i = 0; i < 20 && eventsOfType(engine.state, 'Q_HIT').length === 0; i += 1) {
      engine.recordCursor(dummy.pos);
      engine.step();
    }
    expect(eventsOfType(engine.state, 'AA_DAMAGE').length).toBe(1);
    expect(eventsOfType(engine.state, 'Q_HIT').length).toBe(1);
    expect(1500 - engine.state.dummy!.hp).toBeCloseTo(90 + (15 + 0.3 * 18) + (95 + 0.75 * 18), 1);
  });

  it('backswing cancel into Hydra cancels recovery and applies cleave', () => {
    const engine = setupAA('ice');
    const dummy = engine.state.dummy!;
    engine.recordCursor(dummy.pos);
    engine.enqueueCommand({ action: 'attack', cursor: dummy.pos });
    for (let i = 0; i < 80 && eventsOfType(engine.state, 'AA_DAMAGE').length === 0; i += 1) {
      engine.recordCursor(dummy.pos);
      engine.step();
    }
    expect(eventsOfType(engine.state, 'AA_DAMAGE').length).toBe(1);
    engine.enqueueCommand({ action: 'hydra', cursor: dummy.pos });
    engine.step();
    const cancel = eventsOfType(engine.state, 'AA_CANCEL')[0]!;
    expect(cancel).toBeTruthy();
    expect(['perfect', 'good']).toContain(cancel.data?.quality);
    expect(eventsOfType(engine.state, 'AA_CANCELED_EARLY').length).toBe(0);
    expect(eventsOfType(engine.state, 'HYDRA_CAST').length).toBe(1);
    expect(eventsOfType(engine.state, 'HYDRA_HIT').length).toBe(1);
    // Dummy stays above 50% -> no Hydra execute.
    expect(eventsOfType(engine.state, 'HYDRA_HIT')[0]!.data?.execute).toBe(false);
    // AA(90+13.8) + Royal Privilege(20.4) + Hydra(90) = 214.2
    expect(1500 - engine.state.dummy!.hp).toBeCloseTo(90 + 13.8 + (15 + 0.3 * 18) + 90, 1);
  });
});

// ============================================================================
// 6. Golden replays: all 10 drills PASS + determinism
// ============================================================================

describe('10 progressive drills — deterministic golden replays', () => {
  it('Drill 1 — W Terrain Grab Accuracy: 9 prompted grabs, 3 Rock / 3 Ice / 3 Grass, fast flicks', () => {
    const sim = new Sim(1, 424242);
    const drill = getDrillById(1)!;
    const reticle = drill.reticle!.center;
    for (let i = 0; i < 9; i += 1) {
      const prompt = sim.state.prompt!;
      const element = prompt.element;
      // Return cursor to center reticle and wait W cooldown ready.
      sim.moveTo(reticle, 8);
      sim.step(2);
      let guard = 0;
      while (sim.state.qiyana.cooldowns.w > 1e-6 && guard < 120) {
        sim.step(1);
        guard += 1;
      }
      expect(sim.state.qiyana.cooldowns.w).toBeLessThanOrEqual(1e-6);
      const zone = nearestZoneOfElement(element, sim.state.qiyana.pos);
      const target = pointInsideZoneNear(zone, sim.state.qiyana.pos, 14);
      sim.moveTo(target, 10);
      sim.press('w', target);
      expect(sim.state.prompt?.index).toBe(i + 1);
    }
    const report = sim.engine.getReport()!;
    expectPass(report, 1);
    expect(report.wRejected).toBe(0);
    expect(report.wWrongElement).toBe(0);
    expect(report.avgPromptFlickMs).not.toBeNull();
    expect(report.avgPromptFlickMs!).toBeLessThanOrEqual(220);
    const counts: Record<string, number> = {};
    for (const g of sim.state.events.filter((e) => e.type === 'W_GRABBED')) {
      const el = String(g.data?.element);
      counts[el] = (counts[el] ?? 0) + 1;
    }
    expect(counts).toEqual({ rock: 3, ice: 3, grass: 3 });
  });

  it('Drill 2 — Q-W-Q Fast Trade Flick', () => {
    const sim = new Sim(2);
    const dummy = sim.state.dummy!;
    const wallNE = findZoneById('wall_ne')!;
    const terrainPt = pointInsideZoneNear(wallNE, sim.state.qiyana.pos, 12);
    const startDummyPos = { ...dummy.pos };
    sim.press('q', startDummyPos);
    sim.moveTo(terrainPt, 8);
    sim.waitFor((e) => eventsOfType(e.state, 'Q_HIT').some((ev) => ev.data?.element === 'grass'), 200, 'Q1 grass hit');
    sim.press('w', terrainPt);
    sim.moveTo({ ...sim.state.dummy!.pos }, 8);
    sim.waitFor((e) => e.state.qiyana.wDash === null, 200, 'W dash end');
    sim.press('q', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => eventsOfType(e.state, 'Q_HIT').some((ev) => ev.data?.element === 'rock'), 200, 'Q2 rock hit');
    const report = sim.engine.getReport()!;
    expectPass(report, 2);
    expect(report.wValid).toBe(1);
    expect(report.wRejected).toBe(0);
    expect(report.flickTimeMs).not.toBeNull();
  });

  it('Drill 3 — E-Q Auto-Aim Buffer on strafing dummy', () => {
    const sim = new Sim(3);
    const dummyPos = { ...sim.state.dummy!.pos };
    sim.press('e', dummyPos);
    sim.step(6);
    const wallPt = findZoneById('wall_ne')!.center;
    sim.moveTo(wallPt, 6);
    sim.press('q', wallPt);
    sim.waitFor((e) => e.state.status !== 'running', 300, 'drill 3 pass');
    const report = sim.engine.getReport()!;
    expectPass(report, 3);
    expect(report.eqBufferSetCount).toBe(1);
    expect(report.eqAutoAimHits).toBeGreaterThanOrEqual(1);
    expect(eventsOfType(sim.state, 'ICE_ROOT').length).toBe(1);
    expect(eventsOfType(sim.state, 'Q_AUTO_AIMED').length).toBe(1);
  });

  it('Drill 4 — E-Q-W-Q Pre-6 Kill (Ice -> Rock execute, passive reset)', () => {
    const sim = new Sim(4);
    const dummyPos = { ...sim.state.dummy!.pos };
    const wallNE = findZoneById('wall_ne')!;
    sim.press('e', dummyPos);
    sim.step(4);
    sim.press('q', dummyPos);
    // Post-E lands at st(788,-269) (~211u from wall_ne face t=-480).
    const terrainPt = pointInsideZoneNear(wallNE, st(788, -269), 12);
    sim.moveTo(terrainPt, 8);
    sim.waitFor((e) => e.state.qiyana.eDash === null, 200, 'E end');
    sim.press('w', terrainPt);
    sim.moveTo({ ...sim.state.dummy!.pos }, 6);
    sim.waitFor((e) => e.state.qiyana.wDash === null, 200, 'W end');
    sim.press('q', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => e.state.dummy?.alive === false || e.state.status !== 'running', 200, 'kill');
    const report = sim.engine.getReport()!;
    expectPass(report, 4);
    expect(report.dummyKilled).toBe(true);
    expect(report.rockExecutes).toBeGreaterThanOrEqual(1);
    expect(report.passiveResets).toBeGreaterThanOrEqual(1);
    expect(report.eqAutoAimHits).toBeGreaterThanOrEqual(1);
  });

  it('Drill 5 — E-AA-Q-W-Q Auto-Weave (no accidental Q buffer, AA lands)', () => {
    const sim = new Sim(5);
    const dummyPos = { ...sim.state.dummy!.pos };
    const wallNE = findZoneById('wall_ne')!;
    sim.press('e', dummyPos);
    sim.waitFor((e) => eventsOfType(e.state, 'AA_WINDUP').length >= 1, 200, 'AA windup');
    sim.waitFor((e) => eventsOfType(e.state, 'AA_DAMAGE').length >= 1, 200, 'AA damage');
    sim.press('q', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => eventsOfType(e.state, 'Q_HIT').some((ev) => ev.data?.element === 'ice'), 100, 'Q1 ice hit');
    const terrainPt = pointInsideZoneNear(wallNE, sim.state.qiyana.pos, 12);
    sim.moveTo(terrainPt, 8);
    sim.press('w', terrainPt);
    sim.moveTo({ ...sim.state.dummy!.pos }, 6);
    sim.waitFor((e) => e.state.qiyana.wDash === null, 200, 'W end');
    sim.press('q', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => e.state.dummy?.alive === false || e.state.status !== 'running', 200, 'kill');
    const report = sim.engine.getReport()!;
    expectPass(report, 5);
    expect(report.dummyKilled).toBe(true);
    expect(report.canceledAAs).toBe(0);
    expect(report.aaCancelQuality).toBe('perfect');
    expect(report.eqBufferSetCount).toBe(0);
    expect(report.eqAutoAimHits).toBe(0);
    expect(report.rockExecutes).toBeGreaterThanOrEqual(1);
  });

  it('Drill 6 — W-Backwards + Q-Forward Kite Flick (>=115° defensive W)', () => {
    const sim = new Sim(6);
    const dummyPos = { ...sim.state.dummy!.pos };
    const wallNW = findZoneById('wall_nw')!;
    const terrainPt = pointInsideZoneNear(wallNW, sim.state.qiyana.pos, 12);
    sim.press('q', dummyPos);
    sim.moveTo(terrainPt, 8);
    sim.waitFor((e) => eventsOfType(e.state, 'Q_HIT').some((ev) => ev.data?.element === 'grass'), 200, 'Q1 grass hit');
    sim.press('w', terrainPt);
    sim.step(4);
    sim.waitFor((e) => e.state.qiyana.wDash === null, 200, 'W end');
    sim.press('q', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => e.state.status !== 'running', 200, 'drill 6 pass');
    const report = sim.engine.getReport()!;
    expectPass(report, 6);
    expect(report.qHitCount).toBeGreaterThanOrEqual(2);
    expect(report.defenseAngleDeg).not.toBeNull();
    expect(report.defenseAngleDeg!).toBeGreaterThanOrEqual(115);
    const wGrab = eventsOfType(sim.state, 'W_GRABBED')[0]!;
    expect(['rock', 'grass']).toContain(wGrab.data?.element);
  });

  it('Drill 7 — E-Q(Ice)-R-W-Q Level 6 One-Shot (Wall detonation + Rock execute)', () => {
    const sim = new Sim(7);
    const dummyPos = { ...sim.state.dummy!.pos };
    const wallNE = findZoneById('wall_ne')!;
    sim.press('e', dummyPos);
    sim.step(4);
    sim.press('q', dummyPos);
    const wallCenter = wallNE.center;
    sim.moveTo(wallCenter, 8);
    sim.waitFor((e) => e.state.qiyana.eDash === null, 200, 'E end');
    sim.press('r', wallCenter);
    sim.waitFor((e) => eventsOfType(e.state, 'R_DETONATED').length >= 1, 300, 'R wall detonation');
    const terrainPt = pointInsideZoneNear(wallNE, sim.state.qiyana.pos, 12);
    sim.press('w', terrainPt);
    sim.moveTo({ ...sim.state.dummy!.pos }, 6);
    sim.waitFor((e) => e.state.qiyana.wDash === null, 200, 'W end');
    sim.press('q', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => e.state.dummy?.alive === false || e.state.status !== 'running', 300, 'kill');
    const report = sim.engine.getReport()!;
    expectPass(report, 7);
    expect(report.dummyKilled).toBe(true);
    expect(report.rDetonations).toBeGreaterThanOrEqual(1);
    expect(report.rNoTerrainHits).toBe(0);
    expect(report.rockExecutes).toBeGreaterThanOrEqual(1);
    expect(report.eqAutoAimHits).toBeGreaterThanOrEqual(1);
    expect(eventsOfType(sim.state, 'R_DETONATED')[0]!.data?.terrainElement).toBe('rock');
  });

  it('Drill 8 — Flash-E-Q(Ice)-R-AA-W-Q Full-HP Delete', () => {
    const sim = new Sim(8);
    const dummyPos = { ...sim.state.dummy!.pos };
    const wallNE = findZoneById('wall_ne')!;
    sim.press('flash', dummyPos);
    expect(distance(sim.state.qiyana.pos, sim.state.dummy!.pos)).toBeLessThanOrEqual(650);
    sim.press('e', { ...sim.state.dummy!.pos });
    sim.step(4);
    sim.press('q', { ...sim.state.dummy!.pos });
    sim.moveTo(wallNE.center, 8);
    sim.waitFor((e) => e.state.qiyana.eDash === null, 200, 'E end');
    sim.press('r', wallNE.center);
    sim.waitFor((e) => eventsOfType(e.state, 'R_DETONATED').length >= 1, 300, 'R detonation');
    sim.press('attack', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => eventsOfType(e.state, 'AA_DAMAGE').length >= 1, 300, 'AA1 damage');
    const terrainPt = pointInsideZoneNear(wallNE, sim.state.qiyana.pos, 12);
    sim.press('w', terrainPt);
    sim.moveTo({ ...sim.state.dummy!.pos }, 6);
    sim.waitFor((e) => e.state.qiyana.wDash === null, 200, 'W end');
    sim.press('q', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => e.state.dummy?.alive === false || e.state.status !== 'running', 300, 'kill');
    const report = sim.engine.getReport()!;
    expectPass(report, 8);
    expect(report.dummyKilled).toBe(true);
    expect(report.rDetonations).toBeGreaterThanOrEqual(1);
    expect(report.rockExecutes).toBeGreaterThanOrEqual(1);
    expect(report.aaDamageCount).toBeGreaterThanOrEqual(1);
    expect(report.canceledAAs).toBe(0);
    expect(report.rFlashLateMs).toBeNull();
  });

  it('Drill 9 — R-Flash / Wall-R River Ambush (Flash inside 250ms R windup)', () => {
    const sim = new Sim(9);
    const wallNE = findZoneById('wall_ne')!;
    const flashDest = st(330, -520);
    sim.press('r', wallNE.center);
    sim.moveTo(flashDest, 6);
    sim.press('flash', flashDest);
    const rf = eventsOfType(sim.state, 'R_FLASH_EXECUTED')[0]!;
    expect(rf).toBeTruthy();
    expect(Number(rf.data?.flashOffsetMs)).toBeGreaterThan(0);
    expect(Number(rf.data?.flashOffsetMs)).toBeLessThanOrEqual(250);
    sim.waitFor((e) => eventsOfType(e.state, 'R_DETONATED').length >= 1, 300, 'R detonation');
    const det = eventsOfType(sim.state, 'R_DETONATED')[0]!;
    expect(['rock', 'ice', 'grass']).toContain(det.data?.terrainElement);
    expect(sim.state.dummy!.isStunned).toBe(true);
    // W Rock + Q execute for lethal.
    const wPt = pointInsideZoneNear(wallNE, sim.state.qiyana.pos, 12);
    sim.moveTo(wPt, 4);
    sim.press('w', wPt);
    sim.moveTo({ ...sim.state.dummy!.pos }, 6);
    sim.waitFor((e) => e.state.qiyana.wDash === null, 200, 'W end');
    sim.press('q', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => e.state.dummy?.alive === false || e.state.status !== 'running', 300, 'kill');
    const report = sim.engine.getReport()!;
    expectPass(report, 9);
    expect(report.dummyKilled).toBe(true);
    expect(report.rFlashOffsetMs).not.toBeNull();
    expect(report.rFlashOffsetMs!).toBeLessThanOrEqual(250);
    expect(report.rDetonations).toBeGreaterThanOrEqual(1);
    expect(report.rockExecutes).toBeGreaterThanOrEqual(1);
  });

  it('Drill 10 — Full E-R-Ignite-AA-Hydra-Q-W-AA-Q Burst (capstone)', () => {
    const sim = new Sim(10);
    const dummyPos = { ...sim.state.dummy!.pos };
    const wallNE = findZoneById('wall_ne')!;
    sim.press('e', dummyPos);
    sim.step(3);
    sim.press('ignite', { ...sim.state.dummy!.pos });
    expect(eventsOfType(sim.state, 'IGNITE_CAST').length).toBe(1);
    sim.moveTo(wallNE.center, 8);
    sim.waitFor((e) => e.state.qiyana.eDash === null, 200, 'E end');
    sim.press('r', wallNE.center);
    sim.waitFor((e) => eventsOfType(e.state, 'R_DETONATED').length >= 1, 300, 'R wall detonation');
    expect(sim.state.dummy!.isStunned).toBe(true);
    const d1 = { ...sim.state.dummy!.pos };
    sim.press('attack', d1);
    sim.waitFor((e) => eventsOfType(e.state, 'AA_DAMAGE').length >= 1, 300, 'AA1 damage');
    sim.press('hydra', d1);
    expect(eventsOfType(sim.state, 'HYDRA_HIT').length).toBe(1);
    expect(eventsOfType(sim.state, 'HYDRA_HIT')[0]!.data?.execute).toBe(true);
    sim.press('q', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => eventsOfType(e.state, 'Q_HIT').some((ev) => ev.data?.element === 'ice'), 200, 'Q1 ice hit');
    // W Rock near the wall_ne lane face, landing in-range for AA2.
    const wCorner = st(820, -495);
    sim.moveTo(wCorner, 6);
    sim.press('w', wCorner);
    sim.moveTo({ ...sim.state.dummy!.pos }, 6);
    sim.waitFor((e) => e.state.qiyana.wDash === null, 200, 'W end');
    expect(sim.state.qiyana.element).toBe('rock');
    // AA2 (Royal Privilege reset by W).
    sim.press('attack', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => eventsOfType(e.state, 'AA_DAMAGE').length >= 2, 300, 'AA2 damage');
    sim.press('q', { ...sim.state.dummy!.pos });
    sim.waitFor((e) => e.state.dummy?.alive === false || e.state.status !== 'running', 300, 'kill');
    const report = sim.engine.getReport()!;
    expectPass(report, 10);
    expect(report.dummyKilled).toBe(true);
    expect(report.rDetonations).toBeGreaterThanOrEqual(1);
    expect(report.igniteCastAtMs).not.toBeNull();
    expect(report.hydraCastCount).toBeGreaterThanOrEqual(1);
    expect(report.aaDamageCount).toBeGreaterThanOrEqual(2);
    expect(report.canceledAAs).toBe(0);
    expect(report.eqBufferSetCount).toBe(0);
    expect(report.rockExecutes).toBeGreaterThanOrEqual(1);
    expect(report.passiveResets).toBeGreaterThanOrEqual(1);
  });

  it('all 10 drill definitions are present with ghost waypoints + flick arrows', () => {
    expect(DRILL_COUNT).toBe(10);
    for (const d of DRILLS) {
      expect(d.steps.length).toBeGreaterThan(0);
      expect(d.ghostWaypoints.length).toBeGreaterThan(0);
      expect(d.flickArrows.length).toBeGreaterThan(0);
      expect(d.par.sPlus).toBeLessThan(d.par.s);
      expect(d.par.s).toBeLessThan(d.par.a);
      expect(d.par.a).toBeLessThan(d.par.b);
    }
  });

  it('determinism: identical input stream produces bit-for-bit identical state and report', () => {
    function runDrill10(): { state: string; report: string } {
      const sim = new Sim(10, 777);
      const dummyPos = { ...sim.state.dummy!.pos };
      const wallNE = findZoneById('wall_ne')!;
      sim.press('e', dummyPos);
      sim.step(3);
      sim.press('ignite', { ...sim.state.dummy!.pos });
      sim.moveTo(wallNE.center, 8);
      sim.waitFor((e) => e.state.qiyana.eDash === null, 200, 'E end');
      sim.press('r', wallNE.center);
      sim.waitFor((e) => eventsOfType(e.state, 'R_DETONATED').length >= 1, 300, 'R detonation');
      const d1 = { ...sim.state.dummy!.pos };
      sim.press('attack', d1);
      sim.waitFor((e) => eventsOfType(e.state, 'AA_DAMAGE').length >= 1, 300, 'AA1');
      sim.press('hydra', d1);
      sim.press('q', { ...sim.state.dummy!.pos });
      sim.waitFor((e) => eventsOfType(e.state, 'Q_HIT').some((ev) => ev.data?.element === 'ice'), 200, 'Q1');
      sim.moveTo(st(820, -495), 6);
      sim.press('w', st(820, -495));
      sim.moveTo({ ...sim.state.dummy!.pos }, 6);
      sim.waitFor((e) => e.state.qiyana.wDash === null, 200, 'W end');
      sim.press('attack', { ...sim.state.dummy!.pos });
      sim.waitFor((e) => eventsOfType(e.state, 'AA_DAMAGE').length >= 2, 300, 'AA2');
      sim.press('q', { ...sim.state.dummy!.pos });
      sim.waitFor((e) => e.state.dummy?.alive === false || e.state.status !== 'running', 300, 'kill');
      return {
        state: JSON.stringify(sim.engine.getState()),
        report: JSON.stringify(sim.engine.getReport()),
      };
    }
    const a = runDrill10();
    const b = runDrill10();
    expect(a.state).toBe(b.state);
    expect(a.report).toBe(b.report);
    expect(a.state.length).toBeGreaterThan(500);
  });
});

// ============================================================================
// 7. Diagnostics fault injection (rule-based mistake codes)
// ============================================================================

describe('grader diagnostics & fault injection', () => {
  it('W_MISSED_FLOOR diagnostic on empty-floor W with exact miss distance', () => {
    const engine = new QiyanaSimEngine({ drillId: 2, mode: 'guided', seed: 1 });
    engine.recordCursor(st(0, 0));
    engine.enqueueCommand({ action: 'w', cursor: st(0, 0) });
    engine.step();
    const report = engine.getReport()!;
    const diag = report.diagnostics.find((d) => d.code === 'W_MISSED_FLOOR');
    expect(diag).toBeTruthy();
    expect(diag!.message).toContain('490u');
    expect(report.axes.accuracyPassed).toBe(false);
  });

  it('AA_CANCELED_EARLY and EQ_ACCIDENTAL_BUFFER / EQ_BUFFER_MISSED diagnostics appear', () => {
    // Run Drill 5 and buffer Q during E -> accidental buffer diagnostic.
    const sim = new Sim(5);
    const dummyPos = { ...sim.state.dummy!.pos };
    sim.press('e', dummyPos);
    sim.step(4);
    sim.press('q', dummyPos);
    sim.step(60);
    const report = sim.engine.getReport()!;
    expect(report.diagnostics.some((d) => d.code === 'EQ_ACCIDENTAL_BUFFER')).toBe(true);

    // Run Drill 3 but press Q after E ends -> EQ_BUFFER_MISSED.
    const sim3 = new Sim(3);
    sim3.press('e', { ...sim3.state.dummy!.pos });
    sim3.waitFor((e) => e.state.qiyana.eDash === null, 200, 'E end');
    sim3.press('q', { ...sim3.state.dummy!.pos });
    sim3.step(30);
    const report3 = sim3.engine.getReport()!;
    expect(report3.diagnostics.some((d) => d.code === 'EQ_BUFFER_MISSED')).toBe(true);
  });

  it('R_FLASH_LATE diagnostic when Flash fires 1-150ms after R windup ends', () => {
    const engine = new QiyanaSimEngine({ drillId: 9, mode: 'guided', seed: 1 });
    const wallNE = findZoneById('wall_ne')!;
    engine.recordCursor(wallNE.center);
    engine.enqueueCommand({ action: 'r', cursor: wallNE.center });
    engine.step();
    // Let R windup complete (250ms) and then press Flash within 150ms after.
    for (let i = 0; i < 30; i += 1) {
      engine.recordCursor(wallNE.center);
      engine.step();
    }
    expect(eventsOfType(engine.state, 'R_SHOCKWAVE_LAUNCH').length).toBe(1);
    // Step ~40ms into shockwave then Flash.
    for (let i = 0; i < 5; i += 1) engine.step();
    engine.enqueueCommand({ action: 'flash', cursor: st(330, -520) });
    engine.step();
    expect(eventsOfType(engine.state, 'R_FLASH_LATE').length).toBe(1);
    for (let i = 0; i < 400 && engine.state.status === 'running'; i += 1) engine.step();
    const report = engine.getReport()!;
    expect(report.diagnostics.some((d) => d.code === 'R_FLASH_LATE')).toBe(true);
  });

  it('fault-injection: missing E-Q buffer on Drill 4 cannot kill (FAIL)', () => {
    const sim = new Sim(4);
    const dummyPos = { ...sim.state.dummy!.pos };
    sim.press('e', dummyPos);
    sim.waitFor((e) => e.state.qiyana.eDash === null, 200, 'E end');
    sim.press('q', { ...sim.state.dummy!.pos }); // Q after E -> misses buffer
    sim.step(1500);
    const report = sim.engine.getReport()!;
    expect(report.passed).toBe(false);
    expect(report.diagnostics.some((d) => d.code === 'EQ_BUFFER_MISSED')).toBe(true);
  });

  it('Engine.reset() re-initializes instantly for retry', () => {
    const engine = new QiyanaSimEngine({ drillId: 4, mode: 'guided', seed: 9 });
    engine.recordCursor(st(0, 0));
    engine.enqueueCommand({ action: 'w', cursor: st(0, 0) });
    engine.step();
    expect(eventsOfType(engine.state, 'W_REJECTED').length).toBe(1);
    engine.reset();
    expect(engine.state.tick).toBe(0);
    expect(engine.state.timeMs).toBe(0);
    expect(engine.state.events.length).toBe(0);
    expect(engine.state.qiyana.cooldowns.w).toBe(0);
    expect(engine.state.dummy?.hp).toBe(425);
    expect(engine.state.status).toBe('running');
  });
});

// ============================================================================
// 8. D-014 — 1:1 Summoner's Rift Mid Lane dimensions & constants
// ============================================================================

describe('D-014 — 1:1 Summoner\'s Rift Mid Lane dimensions & turrets', () => {
  it('srToWorld / worldToSR round-trip and exact Blue/Red T1 distance 3759.64 ± 0.5 u', () => {
    expect(SR_MID_ORIGIN_X).toBe(7400.5);
    expect(SR_MID_ORIGIN_Y).toBe(7453);
    const blue = srToWorld(5846, 6396);
    const red = srToWorld(8955, 8510);
    expect(blue.x).toBeCloseTo(-1554.5, 6);
    expect(blue.y).toBeCloseTo(1057, 6);
    expect(red.x).toBeCloseTo(1554.5, 6);
    expect(red.y).toBeCloseTo(-1057, 6);
    const d = distance(blue, red);
    expect(Math.abs(d - 3759.64)).toBeLessThanOrEqual(0.5);

    const samples: Vec2[] = [
      { x: 0, y: 0 },
      { x: 1234.5, y: -987.25 },
      blue,
      red,
    ];
    for (const p of samples) {
      const sr = worldToSR(p);
      const back = srToWorld(sr.x, sr.y);
      expect(back.x).toBeCloseTo(p.x, 6);
      expect(back.y).toBeCloseTo(p.y, 6);
    }
    // 45° lane-aligned orthonormal basis.
    expect(LANE_UX).toBeCloseTo(Math.SQRT1_2, 12);
    expect(LANE_UY).toBeCloseTo(-Math.SQRT1_2, 12);
    expect(LANE_NX).toBeCloseTo(Math.SQRT1_2, 12);
    expect(LANE_NY).toBeCloseTo(Math.SQRT1_2, 12);
    const blueZone = findZoneById('turret_blue')!;
    const redZone = findZoneById('turret_red')!;
    expect(distance(blueZone.center, blue)).toBeLessThan(1e-6);
    expect(distance(redZone.center, red)).toBeLessThan(1e-6);
    // 5600 x 4800 playable arena bounds.
    expect(ARENA_MIN_X).toBe(-2800);
    expect(ARENA_MAX_X).toBe(2800);
    expect(ARENA_MIN_Y).toBe(-2400);
    expect(ARENA_MAX_Y).toBe(2400);
  });

  it('uses exact SR turret constants 88.4 / 750 / 838.4 / 903.4', () => {
    expect(TURRET_RADIUS).toBe(88.4);
    expect(TURRET_ATTACK_RANGE_EDGE).toBe(750);
    expect(TURRET_RING_RADIUS).toBeCloseTo(838.4, 6);
    expect(TURRET_AGGRO_CENTER_DIST).toBeCloseTo(903.4, 6);
    expect(TURRET_RING_RADIUS).toBe(TURRET_ATTACK_RANGE_EDGE + TURRET_RADIUS);
    expect(TURRET_AGGRO_CENTER_DIST).toBe(TURRET_RING_RADIUS + QIYANA_RADIUS);
    expect(findZoneById('turret_blue')!.radius).toBe(88.4);
    expect(findZoneById('turret_red')!.radius).toBe(88.4);
  });

  it('has S14 mid-lane width 960 u and S14 bush clearance 980 u', () => {
    const wallNE = findZoneById('wall_ne')!;
    const wallSE = findZoneById('wall_se')!;
    const bushNW = findZoneById('bush_nw')!;
    const bushSE = findZoneById('bush_se')!;

    // wall_ne mid-lane face (t=-480) to wall_se mid-lane face (t=+480) = 960 u.
    const laneFace = st(700, -480);
    expect(pointInPolygon(laneFace, wallNE.polygon)).toBe(true);
    expect(distanceToPolygon(laneFace, wallSE.polygon)).toBeCloseTo(960, 2);

    // bush_nw near edge (t=-490) to bush_se near edge (t=+490) = 980 u.
    const bushFace = st(0, -490);
    expect(pointInPolygon(bushFace, bushNW.polygon)).toBe(true);
    expect(distanceToPolygon(bushFace, bushSE.polygon)).toBeCloseTo(980, 2);
    expect(distanceToPolygon(st(0, 490), bushNW.polygon)).toBeCloseTo(980, 2);
  });
});

// ============================================================================
// 9. D-014 — Qiyana 1:1 mechanics, wall-hop & W terrain siphon
// ============================================================================

describe('D-014 — Qiyana 1:1 stats, W wall-hop & wSiphon VFX', () => {
  it('W wall-hop succeeds flush across 370u-thick wall_ne and clamps lane-side from 200u off-wall', () => {
    function runWFrom(startT: number): Vec2 {
      const engine = new QiyanaSimEngine({ drillId: 1, mode: 'guided', seed: 1 });
      engine.loadSandbox({
        profile: 'pre6',
        startElement: 'none',
        startPos: st(700, startT),
        dummyPos: st(0, 0),
        maxHp: 900,
        dummyBehavior: 'stationary',
      });
      const cursor = st(700, -700);
      engine.recordCursor(cursor);
      engine.enqueueCommand({ action: 'w', cursor });
      engine.step();
      expect(engine.state.qiyana.wDash).not.toBeNull();
      expect(engine.state.qiyana.element).toBe('rock');
      for (let i = 0; i < 40; i += 1) engine.step();
      expect(engine.state.qiyana.wDash).toBeNull();
      return engine.state.qiyana.pos;
    }

    // Flush against wall_ne mid-lane face (center at t=-415 = -480 + 65 radius).
    const hopPos = runWFrom(-415);
    const hopST = worldToST(hopPos);
    expect(hopST.t).toBeLessThan(-850);
    expect(hopST.t).toBeGreaterThan(-960);
    expect(pointInPolygon(hopPos, findZoneById('wall_ne')!.polygon)).toBe(false);

    // 200 u off the wall (center at t=-280): clamps lane-side, never crosses.
    const clampPos = runWFrom(-280);
    const clampST = worldToST(clampPos);
    expect(clampST.t).toBeGreaterThan(-480);
    expect(clampST.t).toBeLessThan(-350);
    expect(distance(clampPos, st(700, -280))).toBeLessThan(160);
  });

  it('wSiphon records grabPoint & element on W cast and clears after duration', () => {
    const engine = new QiyanaSimEngine({ drillId: 1, mode: 'guided', seed: 1 });
    engine.loadSandbox({
      profile: 'pre6',
      startElement: 'none',
      startPos: st(700, -300),
      dummyPos: st(0, 0),
      maxHp: 900,
      dummyBehavior: 'stationary',
    });
    expect(engine.state.wSiphon).toBeNull();
    const cursor = st(700, -550);
    engine.recordCursor(cursor);
    engine.enqueueCommand({ action: 'w', cursor });
    engine.step();
    const siphon = engine.state.wSiphon;
    expect(siphon).not.toBeNull();
    expect(siphon!.element).toBe('rock');
    expect(siphon!.grabPoint.x).toBeCloseTo(cursor.x, 6);
    expect(siphon!.grabPoint.y).toBeCloseTo(cursor.y, 6);
    expect(siphon!.durationMs).toBe(W_SIPHON_DURATION_MS);
    expect(W_SIPHON_DURATION_MS).toBeGreaterThan(0);

    // Still active before the 320 ms siphon duration elapses.
    for (let i = 0; i < 20; i += 1) engine.step();
    expect(engine.state.wSiphon).not.toBeNull();
    // Clears once the siphon duration has elapsed.
    for (let i = 0; i < 60; i += 1) engine.step();
    expect(engine.state.wSiphon).toBeNull();
  });

  it('matches 1:1 Qiyana stats: Q 525/865, E 650, empowered AA 305 vs 280, boots 335/360/380', () => {
    expect(Q_BASE_RANGE).toBe(525);
    expect(Q_ELEM_PHASE1_RANGE).toBe(525);
    expect(Q_ELEM_PHASE2_RANGE).toBe(340);
    expect(Q_ELEM_PHASE1_RANGE + Q_ELEM_PHASE2_RANGE).toBe(865);
    expect(E_DASH_DISTANCE).toBe(650);
    expect(R_ROCK_PERIMETER_REACH).toBe(1200);
    expect(QIYANA_RADIUS).toBe(65);
    expect(DUMMY_RADIUS).toBe(65);

    expect(AA_EDGE_RANGE).toBe(150);
    expect(AA_EMPOWERED_BONUS_RANGE).toBe(25);
    const baseChamp = createChampion('pre6', 'none', st(0, 0));
    const rockChamp = createChampion('pre6', 'rock', st(0, 0));
    const iceChamp = createChampion('pre6', 'ice', st(0, 0));
    const grassChamp = createChampion('pre6', 'grass', st(0, 0));
    expect(aaCenterRange(baseChamp)).toBe(280);
    expect(aaCenterRange(rockChamp)).toBe(305);
    expect(aaCenterRange(iceChamp)).toBe(305);
    expect(aaCenterRange(grassChamp)).toBe(305);

    expect(QIYANA_BASE_MS).toBe(335);
    expect(BOOTS_MS_BONUS).toEqual({ none: 0, tier1: 25, tier2: 45 });

    const pre6 = new QiyanaSimEngine({ drillId: 1, mode: 'guided', seed: 1 });
    expect(pre6.state.qiyana.bootsTier).toBe('tier1');
    expect(pre6.state.qiyana.baseMS).toBe(360);
    pre6.setBootsTier('none');
    expect(pre6.state.qiyana.bootsTier).toBe('none');
    expect(pre6.state.qiyana.baseMS).toBe(335);
    expect(pre6.state.qiyana.currentMS).toBeCloseTo(335, 6);
    pre6.setBootsTier('tier1');
    expect(pre6.state.qiyana.baseMS).toBe(360);
    pre6.setBootsTier('tier2');
    expect(pre6.state.qiyana.baseMS).toBe(380);

    const lv6 = new QiyanaSimEngine({ drillId: 7, mode: 'guided', seed: 1 });
    expect(lv6.state.qiyana.bootsTier).toBe('tier2');
    expect(lv6.state.qiyana.baseMS).toBe(380);
  });
});
