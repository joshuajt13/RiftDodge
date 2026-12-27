/**
 * Pure geometry, arena terrain model, and strict `W` terrain hit-testing.
 * Zero DOM / Canvas / browser dependencies — runs identically in Node and the browser.
 *
 * Summoner's Rift Mid Lane is parameterized in lane-aligned `(s, t)` coordinates:
 *   ud = (5/√34, -3/√34)  ≈ (0.8575, -0.5145)  Blue→Red lane direction (-30.96°)
 *   nt = (3/√34,  5/√34)  ≈ (0.5145,  0.8575)  lane-perpendicular (NW→SE river)
 *   world(s, t) = (0.8575*s + 0.5145*t, -0.5145*s + 0.8575*t)
 */

import type {
  Element,
  TerrainBounds,
  TerrainQueryResult,
  TerrainType,
  TerrainZone,
  Vec2,
} from './types';

export const SIM_DT = 1 / 120;
export const SIM_HZ = 120;

export const ARENA_MIN_X = -1200;
export const ARENA_MAX_X = 1200;
export const ARENA_MIN_Y = -800;
export const ARENA_MAX_Y = 800;

export const QIYANA_RADIUS = 65;
export const DUMMY_RADIUS = 65;

export const W_GRAB_RANGE = 1100;
export const W_SNAP_GUIDED = 24;
export const W_SNAP_CHALLENGE = 14;
export const W_DASH_DIST = 300;
export const W_DASH_SPEED = 1500;
export const W_DASH_DURATION = W_DASH_DIST / W_DASH_SPEED;

const SQRT34 = Math.sqrt(34);
export const LANE_UX = 5 / SQRT34;
export const LANE_UY = -3 / SQRT34;
export const LANE_NX = 3 / SQRT34;
export const LANE_NY = 5 / SQRT34;

export interface STPoint {
  s: number;
  t: number;
}

export function v2(x: number, y: number): Vec2 {
  return { x, y };
}

export function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(a: Vec2, k: number): Vec2 {
  return { x: a.x * k, y: a.y * k };
}

export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function cross(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

export function length(a: Vec2): number {
  return Math.hypot(a.x, a.y);
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function normalize(a: Vec2): Vec2 {
  const len = Math.hypot(a.x, a.y);
  if (len < 1e-9) return { x: 1, y: 0 };
  return { x: a.x / len, y: a.y / len };
}

export function perp(a: Vec2): Vec2 {
  return { x: -a.y, y: a.x };
}

export function lerp(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function stToWorld(s: number, t: number): Vec2 {
  return {
    x: LANE_UX * s + LANE_NX * t,
    y: LANE_UY * s + LANE_NY * t,
  };
}

export function worldToST(p: Vec2): STPoint {
  return {
    s: LANE_UX * p.x + LANE_UY * p.y,
    t: LANE_NX * p.x + LANE_NY * p.y,
  };
}

/** Deterministic seeded PRNG (mulberry32). Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clampToArena(pos: Vec2, radius: number): Vec2 {
  return {
    x: clamp(pos.x, ARENA_MIN_X + radius, ARENA_MAX_X - radius),
    y: clamp(pos.y, ARENA_MIN_Y + radius, ARENA_MAX_Y - radius),
  };
}

// ---------------------------------------------------------------------------
// Polygon / circle geometry
// ---------------------------------------------------------------------------

export function pointOnSegment(p: Vec2, a: Vec2, b: Vec2, eps = 1e-6): boolean {
  const ab = sub(b, a);
  const ap = sub(p, a);
  const abLenSq = dot(ab, ab);
  if (abLenSq < eps) return distance(p, a) <= eps;
  const t = dot(ap, ab) / abLenSq;
  if (t < -eps || t > 1 + eps) return false;
  const projected = add(a, scale(ab, clamp(t, 0, 1)));
  return distance(p, projected) <= eps;
}

export function pointInPolygon(p: Vec2, polygon: Vec2[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if (pointOnSegment(p, a, b, 1e-7)) return true;
    const intersects =
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-12) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function closestPointOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const ab = sub(b, a);
  const abLenSq = dot(ab, ab);
  if (abLenSq < 1e-12) return { x: a.x, y: a.y };
  const t = clamp(dot(sub(p, a), ab) / abLenSq, 0, 1);
  return add(a, scale(ab, t));
}

export function distancePointToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  return distance(p, closestPointOnSegment(p, a, b));
}

export function closestPointOnPolygonBoundary(p: Vec2, polygon: Vec2[]): Vec2 {
  if (polygon.length === 0) return { x: p.x, y: p.y };
  if (polygon.length === 1) return { x: polygon[0]!.x, y: polygon[0]!.y };
  let best = polygon[0]!;
  let bestDist = Infinity;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    const q = closestPointOnSegment(p, a, b);
    const d = distance(p, q);
    if (d < bestDist) {
      bestDist = d;
      best = q;
    }
  }
  return { x: best.x, y: best.y };
}

export function distanceToPolygon(p: Vec2, polygon: Vec2[]): number {
  if (polygon.length < 3) return Infinity;
  if (pointInPolygon(p, polygon)) return 0;
  return distance(p, closestPointOnPolygonBoundary(p, polygon));
}

export function closestPointOnCircleBoundary(p: Vec2, center: Vec2, radius: number): Vec2 {
  const d = sub(p, center);
  const len = length(d);
  if (len < 1e-9) return { x: center.x + radius, y: center.y };
  return add(center, scale(scale(d, 1 / len), radius));
}

export function pointInZone(p: Vec2, zone: TerrainZone): boolean {
  if (zone.shape === 'circle') {
    return distance(p, zone.center) <= (zone.radius ?? 0);
  }
  return pointInPolygon(p, zone.polygon);
}

export function distanceToZone(p: Vec2, zone: TerrainZone): number {
  if (zone.shape === 'circle') {
    return Math.max(0, distance(p, zone.center) - (zone.radius ?? 0));
  }
  return distanceToPolygon(p, zone.polygon);
}

/** Closest point on the zone: `p` itself if strictly inside, else nearest boundary point. */
export function closestPointOnZone(p: Vec2, zone: TerrainZone): Vec2 {
  if (zone.shape === 'circle') {
    const r = zone.radius ?? 0;
    if (distance(p, zone.center) <= r) return { x: p.x, y: p.y };
    return closestPointOnCircleBoundary(p, zone.center, r);
  }
  if (pointInPolygon(p, zone.polygon)) return { x: p.x, y: p.y };
  return closestPointOnPolygonBoundary(p, zone.polygon);
}

export function closestBoundaryPoint(p: Vec2, zone: TerrainZone): Vec2 {
  if (zone.shape === 'circle') {
    return closestPointOnCircleBoundary(p, zone.center, zone.radius ?? 0);
  }
  return closestPointOnPolygonBoundary(p, zone.polygon);
}

export function segmentIntersectsSegment(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o1 = cross(sub(b, a), sub(c, a));
  const o2 = cross(sub(b, a), sub(d, a));
  const o3 = cross(sub(d, c), sub(a, c));
  const o4 = cross(sub(d, c), sub(b, c));
  const EPS = 1e-7;
  if (((o1 > EPS && o2 < -EPS) || (o1 < -EPS && o2 > EPS)) &&
      ((o3 > EPS && o4 < -EPS) || (o3 < -EPS && o4 > EPS))) {
    return true;
  }
  if (Math.abs(o1) <= EPS && pointOnSegment(c, a, b)) return true;
  if (Math.abs(o2) <= EPS && pointOnSegment(d, a, b)) return true;
  if (Math.abs(o3) <= EPS && pointOnSegment(a, c, d)) return true;
  if (Math.abs(o4) <= EPS && pointOnSegment(b, c, d)) return true;
  return false;
}

export function segmentIntersectsPolygon(a: Vec2, b: Vec2, polygon: Vec2[]): boolean {
  if (polygon.length < 3) return false;
  if (pointInPolygon(a, polygon) || pointInPolygon(b, polygon)) return true;
  for (let i = 0; i < polygon.length; i += 1) {
    const c = polygon[i]!;
    const d = polygon[(i + 1) % polygon.length]!;
    if (segmentIntersectsSegment(a, b, c, d)) return true;
  }
  return false;
}

export function segmentIntersectsZone(a: Vec2, b: Vec2, zone: TerrainZone): boolean {
  if (zone.shape === 'circle') {
    return distancePointToSegment(zone.center, a, b) <= (zone.radius ?? 0);
  }
  return segmentIntersectsPolygon(a, b, zone.polygon);
}

// ---------------------------------------------------------------------------
// Arena terrain zones
// ---------------------------------------------------------------------------

const ELEMENT_PRIORITY: Record<TerrainType, number> = {
  grass: 3,
  rock: 2,
  ice: 1,
};

function chamferedRectST(s0: number, s1: number, t0: number, t1: number, c: number): STPoint[] {
  const cc = Math.min(c, (s1 - s0) / 2 - 0.001, (t1 - t0) / 2 - 0.001);
  if (cc <= 0) {
    return [
      { s: s0, t: t0 },
      { s: s1, t: t0 },
      { s: s1, t: t1 },
      { s: s0, t: t1 },
    ];
  }
  return [
    { s: s0 + cc, t: t0 },
    { s: s1 - cc, t: t0 },
    { s: s1, t: t0 + cc },
    { s: s1, t: t1 - cc },
    { s: s1 - cc, t: t1 },
    { s: s0 + cc, t: t1 },
    { s: s0, t: t1 - cc },
    { s: s0, t: t0 + cc },
  ];
}

function computeBounds(polygon: Vec2[], center: Vec2, radius?: number): TerrainBounds {
  if (polygon.length === 0 && radius !== undefined) {
    return {
      minX: center.x - radius,
      minY: center.y - radius,
      maxX: center.x + radius,
      maxY: center.y + radius,
    };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of polygon) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

function polygonCentroid(polygon: Vec2[]): Vec2 {
  let x = 0;
  let y = 0;
  for (const p of polygon) {
    x += p.x;
    y += p.y;
  }
  const n = Math.max(1, polygon.length);
  return { x: x / n, y: y / n };
}

function makePolygonZone(
  id: string,
  name: string,
  kind: TerrainZone['kind'],
  element: TerrainType,
  impassable: boolean,
  rDetonates: boolean,
  pointsST: STPoint[],
): TerrainZone {
  const polygon = pointsST.map((pt) => stToWorld(pt.s, pt.t));
  const center = polygonCentroid(polygon);
  return {
    id,
    name,
    element,
    kind,
    impassable,
    rDetonates,
    shape: 'polygon',
    polygon,
    center,
    bounds: computeBounds(polygon, center),
  };
}

function makeCircleZone(
  id: string,
  name: string,
  kind: TerrainZone['kind'],
  element: TerrainType,
  impassable: boolean,
  rDetonates: boolean,
  centerST: STPoint,
  radius: number,
): TerrainZone {
  const center = stToWorld(centerST.s, centerST.t);
  return {
    id,
    name,
    element,
    kind,
    impassable,
    rDetonates,
    shape: 'circle',
    polygon: [],
    center,
    radius,
    bounds: computeBounds([], center, radius),
  };
}

function buildTerrainZones(): TerrainZone[] {
  const bushNW = chamferedRectST(-110, 110, -285, -210, 22);
  const bushSE = chamferedRectST(-110, 110, 210, 285, 22);
  const pixelNW = chamferedRectST(-55, 55, -560, -475, 14);
  const pixelSE = chamferedRectST(-55, 55, 475, 560, 14);

  const riverNW: STPoint[] = [
    { s: -225, t: -295 },
    { s: 225, t: -295 },
    { s: 225, t: -560 },
    { s: 420, t: -560 },
    { s: 420, t: -950 },
    { s: -420, t: -950 },
    { s: -420, t: -560 },
    { s: -225, t: -560 },
  ];
  const riverSE: STPoint[] = [
    { s: -225, t: 295 },
    { s: 225, t: 295 },
    { s: 225, t: 560 },
    { s: 420, t: 560 },
    { s: 420, t: 950 },
    { s: -420, t: 950 },
    { s: -420, t: 560 },
    { s: -225, t: 560 },
  ];

  const wallNE = chamferedRectST(235, 660, -560, -245, 55);
  const wallNW = chamferedRectST(-660, -235, -560, -245, 55);
  const wallSE = chamferedRectST(235, 660, 245, 560, 55);
  const wallSW = chamferedRectST(-660, -235, 245, 560, 55);

  return [
    makePolygonZone('bush_nw', 'NW Mid Side Bush', 'bush', 'grass', false, true, bushNW),
    makePolygonZone('bush_se', 'SE Mid Side Bush', 'bush', 'grass', false, true, bushSE),
    makePolygonZone('river_nw', 'NW River', 'river', 'ice', false, true, riverNW),
    makePolygonZone('river_se', 'SE River', 'river', 'ice', false, true, riverSE),
    makePolygonZone('bush_pixel_nw', 'NW River Pixel Bush', 'bush', 'grass', false, true, pixelNW),
    makePolygonZone('bush_pixel_se', 'SE River Pixel Bush', 'bush', 'grass', false, true, pixelSE),
    makePolygonZone('wall_ne', 'NE Raptor Wall', 'wall', 'rock', true, true, wallNE),
    makePolygonZone('wall_nw', 'NW Banana Wall', 'wall', 'rock', true, true, wallNW),
    makePolygonZone('wall_se', 'SE Banana Wall', 'wall', 'rock', true, true, wallSE),
    makePolygonZone('wall_sw', 'SW Raptor Wall', 'wall', 'rock', true, true, wallSW),
    makeCircleZone('turret_blue', 'Blue Mid T1 Turret', 'turret', 'rock', true, true, { s: -860, t: 0 }, 88),
    makeCircleZone('turret_red', 'Red Mid T1 Turret', 'turret', 'rock', true, true, { s: 860, t: 0 }, 88),
  ];
}

export const TERRAIN_ZONES: TerrainZone[] = buildTerrainZones();
export const IMPASSABLE_ZONES: TerrainZone[] = TERRAIN_ZONES.filter((z) => z.impassable);

export function getTerrainZones(): TerrainZone[] {
  return TERRAIN_ZONES;
}

export function findZoneById(id: string): TerrainZone | undefined {
  return TERRAIN_ZONES.find((z) => z.id === id);
}

export function zonesOfElement(element: Element | TerrainType): TerrainZone[] {
  if (element === 'none') return [];
  return TERRAIN_ZONES.filter((z) => z.element === element);
}

// ---------------------------------------------------------------------------
// Strict cursor terrain query (`W` acquisition)
// ---------------------------------------------------------------------------

export function snapRadiusForMode(mode: 'guided' | 'challenge' | 'sandbox', override?: number): number {
  if (mode === 'challenge') return W_SNAP_CHALLENGE;
  if (override !== undefined && Number.isFinite(override)) {
    return clamp(override, 0, 32);
  }
  return W_SNAP_GUIDED;
}

function betterCandidate(
  a: { zone: TerrainZone; d: number },
  b: { zone: TerrainZone; d: number },
): boolean {
  // True if `a` is a better (nearest) candidate than `b`.
  if (Math.abs(a.d - b.d) > 1e-6) return a.d < b.d;
  const pa = ELEMENT_PRIORITY[a.zone.element];
  const pb = ELEMENT_PRIORITY[b.zone.element];
  if (pa !== pb) return pa > pb;
  return a.zone.id < b.zone.id;
}

/**
 * Strict `W` terrain hit-testing:
 *  - If cursor is strictly inside any terrain zone, containment priority is Grass > Rock > Ice.
 *  - Otherwise finds the closest zone boundary and requires `d_edge <= snapRadius`
 *    (`24 u` Guided/Sandbox, locked `14 u` Challenge).
 *  - Empty lane floor returns `{ ok: false, reason: 'NO_TERRAIN_UNDER_CURSOR', nearestTerrain, missDistance }`.
 *  - A valid terrain match farther than `W_GRAB_RANGE = 1100 u` from Qiyana is rejected with
 *    `'TERRAIN_OUT_OF_RANGE'`.
 */
export function queryTerrainAtPoint(
  pos: Vec2,
  qiyanaPos: Vec2,
  mode: 'guided' | 'challenge' | 'sandbox',
  snapRadiusOverride?: number,
): TerrainQueryResult {
  const snapRadius = snapRadiusForMode(mode, snapRadiusOverride);

  // 1) Strict containment, priority Grass > Rock > Ice.
  const contained: TerrainZone[] = [];
  for (const zone of TERRAIN_ZONES) {
    if (pointInZone(pos, zone)) contained.push(zone);
  }
  if (contained.length > 0) {
    contained.sort((a, b) => {
      const p = ELEMENT_PRIORITY[b.element] - ELEMENT_PRIORITY[a.element];
      if (p !== 0) return p;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    const zone = contained[0]!;
    const matchedPoint = { x: pos.x, y: pos.y };
    const distQ = distance(qiyanaPos, matchedPoint);
    if (distQ > W_GRAB_RANGE) {
      return {
        ok: false,
        reason: 'TERRAIN_OUT_OF_RANGE',
        zone,
        element: zone.element,
        zoneId: zone.id,
        nearestTerrain: zone.element,
        nearestZoneId: zone.id,
        missDistance: 0,
        missDistanceU: 0,
        nearestBoundaryPoint: closestBoundaryPoint(pos, zone),
        matchedPoint,
        distanceToQiyana: distQ,
        distanceU: distQ,
        cursorStrictlyInside: true,
        snapRadius,
      };
    }
    return {
      ok: true,
      zone,
      element: zone.element,
      zoneId: zone.id,
      nearestTerrain: zone.element,
      nearestZoneId: zone.id,
      missDistance: 0,
      missDistanceU: 0,
      nearestBoundaryPoint: closestBoundaryPoint(pos, zone),
      matchedPoint,
      distanceToQiyana: distQ,
      distanceU: distQ,
      cursorStrictlyInside: true,
      snapRadius,
    };
  }

  // 2) Nearest boundary across all terrain zones.
  let nearest: { zone: TerrainZone; d: number } | null = null;
  for (const zone of TERRAIN_ZONES) {
    const d = distanceToZone(pos, zone);
    const candidate = { zone, d };
    if (nearest === null || betterCandidate(candidate, nearest)) nearest = candidate;
  }

  if (nearest === null) {
    return {
      ok: false,
      reason: 'NO_TERRAIN_UNDER_CURSOR',
      nearestTerrain: null,
      nearestZoneId: null,
      missDistance: Infinity,
      missDistanceU: Infinity,
      nearestBoundaryPoint: null,
      matchedPoint: null,
      distanceToQiyana: Infinity,
      distanceU: Infinity,
      cursorStrictlyInside: false,
      snapRadius,
    };
  }

  const nearestBoundary = closestBoundaryPoint(pos, nearest.zone);
  const missDistance = nearest.d;

  if (missDistance <= snapRadius + 1e-9) {
    const matchedPoint = closestPointOnZone(pos, nearest.zone);
    const distQ = distance(qiyanaPos, matchedPoint);
    if (distQ > W_GRAB_RANGE) {
      return {
        ok: false,
        reason: 'TERRAIN_OUT_OF_RANGE',
        zone: nearest.zone,
        element: nearest.zone.element,
        zoneId: nearest.zone.id,
        nearestTerrain: nearest.zone.element,
        nearestZoneId: nearest.zone.id,
        missDistance,
        missDistanceU: missDistance,
        nearestBoundaryPoint: nearestBoundary,
        matchedPoint,
        distanceToQiyana: distQ,
        distanceU: distQ,
        cursorStrictlyInside: false,
        snapRadius,
      };
    }
    return {
      ok: true,
      zone: nearest.zone,
      element: nearest.zone.element,
      zoneId: nearest.zone.id,
      nearestTerrain: nearest.zone.element,
      nearestZoneId: nearest.zone.id,
      missDistance,
      missDistanceU: missDistance,
      nearestBoundaryPoint: nearestBoundary,
      matchedPoint,
      distanceToQiyana: distQ,
      distanceU: distQ,
      cursorStrictlyInside: false,
      snapRadius,
    };
  }

  return {
    ok: false,
    reason: 'NO_TERRAIN_UNDER_CURSOR',
    nearestTerrain: nearest.zone.element,
    nearestZoneId: nearest.zone.id,
    missDistance,
    missDistanceU: missDistance,
    nearestBoundaryPoint: nearestBoundary,
    matchedPoint: null,
    distanceToQiyana: distance(qiyanaPos, nearestBoundary),
    distanceU: distance(qiyanaPos, nearestBoundary),
    cursorStrictlyInside: false,
    snapRadius,
  };
}

// ---------------------------------------------------------------------------
// Collision, sliding & wall-hop
// ---------------------------------------------------------------------------

/** True if a circle of `radius` centered at `pos` does not overlap impassable terrain. */
export function isWalkable(pos: Vec2, radius: number = QIYANA_RADIUS): boolean {
  const clamped = clampToArena(pos, radius);
  if (Math.abs(clamped.x - pos.x) > 1e-6 || Math.abs(clamped.y - pos.y) > 1e-6) return false;
  for (const zone of IMPASSABLE_ZONES) {
    if (zone.shape === 'circle') {
      if (distance(pos, zone.center) < radius + (zone.radius ?? 0) - 1e-6) return false;
    } else if (distanceToPolygon(pos, zone.polygon) < radius - 1e-6) {
      return false;
    }
  }
  return true;
}

/** Resolves circle-vs-polygon / circle-vs-circle overlaps using Minimum Translation Vectors. */
export function resolveCircleCollisions(pos: Vec2, radius: number = QIYANA_RADIUS): Vec2 {
  let p: Vec2 = { x: pos.x, y: pos.y };
  for (let iter = 0; iter < 4; iter += 1) {
    p = clampToArena(p, radius);
    for (const zone of IMPASSABLE_ZONES) {
      if (zone.shape === 'circle') {
        const minD = radius + (zone.radius ?? 0);
        const delta = sub(p, zone.center);
        const d = length(delta);
        if (d < minD - 1e-7) {
          if (d < 1e-6) {
            p = add(zone.center, { x: minD, y: 0 });
          } else {
            p = add(zone.center, scale(delta, minD / d));
          }
        }
      } else {
        const dToPoly = distanceToPolygon(p, zone.polygon);
        if (dToPoly < radius - 1e-7) {
          const q = closestPointOnPolygonBoundary(p, zone.polygon);
          if (pointInPolygon(p, zone.polygon)) {
            let n = sub(q, p);
            if (length(n) < 1e-6) n = { x: 1, y: 0 };
            p = add(q, scale(normalize(n), radius));
          } else {
            let n = sub(p, q);
            if (length(n) < 1e-6) n = { x: 1, y: 0 };
            p = add(q, scale(normalize(n), radius));
          }
        }
      }
    }
  }
  return clampToArena(p, radius);
}

/** Walks a circle by `delta` with wall sliding (no wall-hop; movement only). */
export function moveCircleWithSliding(
  from: Vec2,
  delta: Vec2,
  radius: number = QIYANA_RADIUS,
): Vec2 {
  const start = resolveCircleCollisions(from, radius);
  return resolveCircleCollisions(add(start, delta), radius);
}

/**
 * Dash / blink destination resolution (used by W, E, Flash):
 *  - If destination is walkable, returns it directly.
 *  - If destination lies inside/touching an impassable wall, finds ray entry `p_in` and exit `p_out`.
 *    If `dist(p_in, dest) / dist(p_in, p_out) >= 0.50`, snaps just past `p_out` (65 u clearance);
 *    otherwise clamps to the near edge.
 */
export function resolveDashDestination(
  from: Vec2,
  intended: Vec2,
  radius: number = QIYANA_RADIUS,
): Vec2 {
  const start = resolveCircleCollisions(from, radius);
  const wanted = clampToArena(intended, radius);
  if (isWalkable(wanted, radius)) return resolveCircleCollisions(wanted, radius);

  const delta = sub(wanted, start);
  const L = length(delta);
  if (L < 1e-6) return start;
  const dir = scale(delta, 1 / L);

  const STEP = 2;
  const searchLimit = L + 1200;
  let sIn = -1;
  let sOut = -1;
  for (let s = 0; s <= searchLimit; s += STEP) {
    const p = add(start, scale(dir, s));
    if (!isWalkable(p, radius)) {
      if (sIn < 0) sIn = s;
    } else if (sIn >= 0) {
      sOut = s;
      break;
    }
  }

  if (sIn < 0) {
    // Should not happen when `wanted` is not walkable, but remain safe.
    return resolveCircleCollisions(wanted, radius);
  }
  if (sOut < 0) {
    const clampPos = add(start, scale(dir, Math.max(0, sIn - 1)));
    return resolveCircleCollisions(clampPos, radius);
  }

  const ratio = (L - sIn) / Math.max(1e-6, sOut - sIn);
  if (ratio >= 0.5) {
    const past = add(start, scale(dir, Math.min(searchLimit, sOut + 1)));
    return resolveCircleCollisions(past, radius);
  }
  const near = add(start, scale(dir, Math.max(0, sIn - 1)));
  return resolveCircleCollisions(near, radius);
}
