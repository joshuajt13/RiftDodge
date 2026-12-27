/**
 * Painterly procedural Summoner's Rift Mid Lane arena renderer (Canvas 2D).
 *
 * 100% original procedural art — zero external sprites/textures.
 *
 * Rendering pipeline (D-015 VOD-calibrated painterly SR):
 *  1. Pre-baked static ground tile cache (`2 x 2` offscreen canvases at `0.75 px/u`,
 *     seeded with `mulberry32(20260114)`):
 *       sunlit/shaded olive grass meadow + NW→SE light wash -> warm earth lane bed
 *       & shoulders -> sparse weathered flagstones + low-contrast sunken medallion ->
 *       irregular chamfered mossy river curbs/mud/pebbles -> wildflower clusters ->
 *       cool blue-slate AO wall/turret shadows.
 *  2. Live frustum-culled animated layers:
 *       reflective deep-teal river -> tall unclipped swaying S14 bushes -> lifted
 *       56 u craggy cliff walls with jungle pine canopies -> 2.5D carved stone
 *       brazier shrines -> towering 285 u Blue/Red T1 guardian spires + exact
 *       838.4 u elliptical attack range rings + HP bars -> guided pulse + hover
 *       highlight -> subtle screen-space vignette.
 *
 * The offscreen cache degrades gracefully when `document` / 2D canvas contexts are
 * unavailable (headless/jsdom), falling back to a lightweight painted ground.
 */

import {
  ARENA_MAX_X,
  ARENA_MAX_Y,
  ARENA_MIN_X,
  ARENA_MIN_Y,
  BRAZIER_ANCHORS,
  LANE_NX,
  LANE_NY,
  LANE_UX,
  LANE_UY,
  TERRAIN_ZONES,
  TURRET_AGGRO_CENTER_DIST,
  TURRET_RING_RADIUS,
  distance,
  mulberry32,
  pointInPolygon,
  pointInZone,
  stToWorld,
  worldToST,
} from '../sim/arena';
import type {
  Element,
  SimState,
  TerrainType,
  TerrainZone,
  Vec2,
} from '../sim/types';
import type { Camera } from './camera';
import type { RenderFrameInfo } from './renderer';

export type Rgb = readonly [number, number, number];

export const ELEMENT_COLORS: Record<'rock' | 'ice' | 'grass' | 'none', string> = {
  rock: '#f59e0b',
  ice: '#38bdf8',
  grass: '#22c55e',
  none: '#94a3b8',
};

export const ELEMENT_RGB: Record<'rock' | 'ice' | 'grass' | 'none', Rgb> = {
  rock: [245, 158, 11],
  ice: [56, 189, 248],
  grass: [34, 197, 94],
  none: [148, 163, 184],
};

export function elementRgb(el: Element | TerrainType | null | undefined): Rgb {
  if (el === 'rock' || el === 'ice' || el === 'grass') return ELEMENT_RGB[el];
  return ELEMENT_RGB.none;
}

export function elementColor(el: Element | TerrainType | null | undefined): string {
  if (el === 'rock' || el === 'ice' || el === 'grass') return ELEMENT_COLORS[el];
  return ELEMENT_COLORS.none;
}

export function rgba(rgb: Rgb, alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, alpha))})`;
}

// ---------------------------------------------------------------------------
// Deterministic math / geometry helpers
// ---------------------------------------------------------------------------

const TAU = Math.PI * 2;

function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

interface WorldRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function tracePolygon(ctx: CanvasRenderingContext2D, pts: Vec2[]): void {
  const first = pts[0];
  if (!first) return;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i += 1) {
    const p = pts[i];
    if (p) ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
}

function tracePolyline(ctx: CanvasRenderingContext2D, pts: Vec2[]): void {
  const first = pts[0];
  if (!first) return;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i += 1) {
    const p = pts[i];
    if (p) ctx.lineTo(p.x, p.y);
  }
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function screenPolygon(camera: Camera, polygon: Vec2[]): Vec2[] {
  return polygon.map((p) => camera.worldToScreen(p));
}

function traceZone(ctx: CanvasRenderingContext2D, camera: Camera, zone: TerrainZone): void {
  if (zone.shape === 'circle') {
    const c = camera.worldToScreen(zone.center);
    const scaleY = (camera as { scaleY?: number }).scaleY ?? camera.scale * 0.83;
    const rx = (zone.radius ?? 0) * camera.scale;
    const ry = (zone.radius ?? 0) * scaleY;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, rx, ry, 0, 0, TAU);
    return;
  }
  tracePolygon(ctx, screenPolygon(camera, zone.polygon));
}

function polygonCentroid(pts: Vec2[]): Vec2 {
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  const n = Math.max(1, pts.length);
  return { x: cx / n, y: cy / n };
}

function circleTouchesRect(x: number, y: number, r: number, rect: WorldRect): boolean {
  return x + r >= rect.minX && x - r <= rect.maxX && y + r >= rect.minY && y - r <= rect.maxY;
}

function boundsTouchRect(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  rect: WorldRect,
  margin: number,
): boolean {
  return !(
    bounds.maxX + margin < rect.minX ||
    bounds.minX - margin > rect.maxX ||
    bounds.maxY + margin < rect.minY ||
    bounds.minY - margin > rect.maxY
  );
}

function slabTouchesTile(
  s0: number,
  s1: number,
  t0: number,
  t1: number,
  tile: WorldRect,
): boolean {
  const sc = (s0 + s1) * 0.5;
  const tc = (t0 + t1) * 0.5;
  const wc = stToWorld(sc, tc);
  const r = ((s1 - s0) + (t1 - t0)) * 0.55 + 24;
  return circleTouchesRect(wc.x, wc.y, r, tile);
}

/** Resolves the visible world rect, tolerating both new (`getVisibleWorldRect`) and legacy cameras. */
function getVisibleRect(camera: Camera): WorldRect {
  const cam = camera as unknown as { getVisibleWorldRect?: () => WorldRect };
  if (typeof cam.getVisibleWorldRect === 'function') {
    const r = cam.getVisibleWorldRect();
    if (
      r &&
      Number.isFinite(r.minX) &&
      Number.isFinite(r.minY) &&
      Number.isFinite(r.maxX) &&
      Number.isFinite(r.maxY)
    ) {
      return r;
    }
  }
  const scale = Math.max(1e-4, camera.scale);
  const halfW = camera.width / scale / 2;
  const halfH = camera.height / scale / 2;
  return {
    minX: camera.center.x - halfW,
    maxX: camera.center.x + halfW,
    minY: camera.center.y - halfH,
    maxY: camera.center.y + halfH,
  };
}

// ---------------------------------------------------------------------------
// Static ground tile cache — geometry, palette & baked feature data
// ---------------------------------------------------------------------------

const CACHE_SEED = 20260114;
const CACHE_SCALE = 0.75; // px per world unit
const TILE_PX_W = 2100;
const TILE_PX_H = 1800;
const TILE_WORLD_W = TILE_PX_W / CACHE_SCALE; // 2800 u
const TILE_WORLD_H = TILE_PX_H / CACHE_SCALE; // 2400 u
const CACHE_COLS = 2;
const CACHE_ROWS = 2;

const DIRT_LIGHT: Rgb = [132, 121, 98]; // #847962
const DIRT_MID: Rgb = [108, 98, 79]; // #6c624f
const DIRT_DARK: Rgb = [82, 74, 59]; // #524a3b

const GRASS_DAB_RGB: Rgb[] = [
  [98, 124, 66], // #627c42 sunlit
  [50, 70, 40], // #324628 mid shadow
  [30, 48, 36], // #1e3024 cool deep pine shadow
];

const CurbBlockPalette = ['#6b695e', '#5c5b52', '#787467'] as const;
const PebblePalette = ['#6f6b60', '#5d6058', '#7c7566', '#535b58'] as const;
const FlowerFloretColors = ['#9b72cf', '#b794f4', '#7c4fb8'] as const;

interface CachedTile {
  canvas: HTMLCanvasElement;
  originX: number;
  originY: number;
}

interface GrassDabFeature {
  x: number;
  y: number;
  r: number;
  rgb: Rgb;
  a: number;
}

interface GrassBladeFeature {
  x: number;
  y: number;
  len: number;
  angle: number;
  curve: number;
  rgb: Rgb;
  a: number;
  w: number;
}

interface DirtPatchFeature {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
  rgb: Rgb;
  a: number;
}

type DirtPathKind = 'shoulder' | 'shoulderInner' | 'jungle';

interface DirtPathFeature {
  pts: Vec2[];
  kind: DirtPathKind;
}

interface FlagstoneFeature {
  s0: number;
  s1: number;
  t0: number;
  t1: number;
  pts: Array<[number, number]>;
  color: string;
  mossy: boolean;
  breaks: boolean;
  alpha: number;
  cracks: Array<Array<[number, number]>>;
}

interface RoadMossFeature {
  s: number;
  t: number;
  r: number;
  a: number;
}

interface RoadTuftFeature {
  s: number;
  t: number;
}

interface CurbBlockFeature {
  x: number;
  y: number;
  angle: number;
  len: number;
  thick: number;
  tone: number;
  moss: number;
}

interface PebbleFeature {
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
  tone: number;
}

interface WildflowerLeaf {
  angle: number;
  len: number;
  w: number;
  shade: number;
}

interface WildflowerFloret {
  dx: number;
  dy: number;
  r: number;
  color: string;
}

interface WildflowerFeature {
  x: number;
  y: number;
  leaves: WildflowerLeaf[];
  florets: WildflowerFloret[];
}

interface GroundFeatures {
  dabs: GrassDabFeature[];
  blades: GrassBladeFeature[];
  dirtPatches: DirtPatchFeature[];
  dirtPaths: DirtPathFeature[];
  slabs: FlagstoneFeature[];
  roadMoss: RoadMossFeature[];
  roadTufts: RoadTuftFeature[];
  curbs: CurbBlockFeature[];
  pebbles: PebbleFeature[];
  flowers: WildflowerFeature[];
}

function generateGroundFeatures(): GroundFeatures {
  const rng = mulberry32(CACHE_SEED);
  const range = (min: number, max: number): number => min + rng() * (max - min);
  const pick = <T>(arr: readonly T[]): T =>
    arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))] as T;

  // ---- Layer 1: Grass meadow dabs + blades ------------------------------
  const dabs: GrassDabFeature[] = [];
  for (let i = 0; i < 180; i += 1) {
    const x = range(ARENA_MIN_X, ARENA_MAX_X);
    const y = range(ARENA_MIN_Y, ARENA_MAX_Y);
    const r = range(85, 310);
    const k = rng();
    const rgb = k < 0.38 ? GRASS_DAB_RGB[0]! : k < 0.72 ? GRASS_DAB_RGB[1]! : GRASS_DAB_RGB[2]!;
    dabs.push({ x, y, r, rgb, a: range(0.09, 0.20) });
  }

  const blades: GrassBladeFeature[] = [];
  for (let i = 0; i < 2400; i += 1) {
    const x = range(ARENA_MIN_X, ARENA_MAX_X);
    const y = range(ARENA_MIN_Y, ARENA_MAX_Y);
    const len = range(7, 19);
    const angle = -Math.PI / 2 + range(-0.55, 0.55);
    const curve = range(-5, 5);
    const k = rng();
    const rgb: Rgb =
      k < 0.3 ? [98, 124, 66] : k < 0.6 ? [50, 70, 40] : k < 0.85 ? [112, 138, 76] : [30, 48, 36];
    const a = range(0.18, 0.38);
    const w = range(1.0, 2.1);
    const t = (x + y) * Math.SQRT1_2;
    if (Math.abs(t) < 372) continue; // keep the flagstone road clean
    blades.push({ x, y, len, angle, curve, rgb, a, w });
  }

  // ---- Layer 2: Worn dirt shoulders, jungle mouths & plaza patches -------
  const dirtPaths: DirtPathFeature[] = [];
  for (const side of [-1, 1]) {
    const outer: Vec2[] = [];
    for (let s = -2440; s <= 2440; s += 110) {
      const t =
        side *
        (438 +
          Math.sin(s * 0.0042 + side * 1.7) * 22 +
          Math.sin(s * 0.011 + side * 0.6) * 9);
      outer.push(stToWorld(s, t));
    }
    dirtPaths.push({ pts: outer, kind: 'shoulder' });

    const inner: Vec2[] = [];
    for (let s = -2440; s <= 2440; s += 140) {
      const t = side * (408 + Math.sin(s * 0.006 + side * 2.3) * 14);
      inner.push(stToWorld(s, t));
    }
    dirtPaths.push({ pts: inner, kind: 'shoulderInner' });
  }

  // Four jungle mouths between the flanking lane walls and outer walls.
  const junglePathsST: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    // Blue Top (NW)
    [
      [-1710, -470], [-1715, -560], [-1710, -680], [-1690, -810],
      [-1640, -940], [-1560, -1070], [-1480, -1180],
    ],
    // Blue Raptors (SE)
    [
      [-1640, 470], [-1650, 570], [-1680, 700], [-1720, 830],
      [-1780, 960], [-1860, 1080], [-1950, 1180],
    ],
    // Red Raptors (NW)
    [
      [1650, -470], [1660, -570], [1690, -700], [1730, -830],
      [1790, -960], [1870, -1080], [1960, -1180],
    ],
    // Red Bot (SE)
    [
      [1710, 470], [1715, 560], [1710, 680], [1690, 810],
      [1640, 940], [1560, 1070], [1480, 1180],
    ],
  ];
  for (const pathST of junglePathsST) {
    dirtPaths.push({
      pts: pathST.map(([s, t]) => stToWorld(s, t)),
      kind: 'jungle',
    });
  }

  const dirtPatches: DirtPatchFeature[] = [];
  for (const zone of TERRAIN_ZONES) {
    if (zone.kind !== 'turret') continue;
    for (let i = 0; i < 30; i += 1) {
      const a = rng() * TAU;
      const d = rng() * 320;
      const x = zone.center.x + Math.cos(a) * d;
      const y = zone.center.y + Math.sin(a) * d;
      const k = rng();
      dirtPatches.push({
        x,
        y,
        rx: range(30, 96),
        ry: range(20, 60),
        rot: rng() * Math.PI,
        rgb: k < 0.34 ? DIRT_LIGHT : k < 0.68 ? DIRT_MID : DIRT_DARK,
        a: range(0.2, 0.44),
      });
    }
  }

  // ---- Layer 3: Cracked weathered flagstone road -------------------------
  const rowEdges: number[] = [-380];
  while ((rowEdges[rowEdges.length - 1] ?? 380) < 379.9) {
    const last = rowEdges[rowEdges.length - 1] ?? -380;
    const remain = 380 - last;
    let h = range(78, 104);
    if (remain - h < 64) h = remain;
    rowEdges.push(Math.min(380, last + h));
  }
  const rowCount = rowEdges.length - 1;

  const slabs: FlagstoneFeature[] = [];
  const roadTufts: RoadTuftFeature[] = [];

  for (let r = 0; r < rowCount; r += 1) {
    const t0 = rowEdges[r] ?? -380;
    const t1 = rowEdges[r + 1] ?? 380;
    const outerRow = r === 0 || r === rowCount - 1;
    let s = -2450 + (r % 2 === 0 ? 0 : range(38, 68));
    while (s < 2449.9) {
      const remainS = 2450 - s;
      let w = range(105, 155);
      if (remainS - w < 72) w = remainS;
      const s1 = Math.min(2450, s + w);

      const gapS = range(2.0, 3.4);
      const gapT = range(2.0, 3.2);
      const aS0 = s + gapS;
      const aS1 = s1 - gapS;
      const aT0 = t0 + gapT;
      const aT1 = t1 - gapT;

      // Broken/missing border stones with grass tufts poking through.
      if (outerRow && rng() < 0.13) {
        roadTufts.push({
          s: (aS0 + aS1) / 2,
          t: r === 0 ? t0 + 4 : t1 - 4,
        });
        s = s1;
        continue;
      }

      // Distance-weighted sparse broken flagstones: warm painted earth breathes
      // organically between weathered stone clusters.
      const sc = (aS0 + aS1) * 0.5;
      const tc = (aT0 + aT1) * 0.5;
      const absS = Math.abs(sc);
      const absT = Math.abs(tc);
      let keepProb: number;
      if (absT > 260) keepProb = 0.28; // outer mid shoulders
      else if (absS < 520) keepProb = 0.72; // near center
      else if (absS > 1100) keepProb = 0.55; // turret approaches
      else keepProb = 0.46;
      if (rng() > keepProb) {
        if (rng() < 0.2) roadTufts.push({ s: sc, t: tc });
        s = s1;
        continue;
      }
      const mossy = rng() < (outerRow ? 0.3 : 0.16);
      const ck = rng();
      let color: string;
      if (mossy) {
        color = '#686c5c';
      } else if (ck < 0.34) {
        color = '#8e8776';
      } else if (ck < 0.67) {
        color = '#817b6c';
      } else {
        color = '#747063';
      }
      const alpha = range(0.78, 0.92);

      // Irregular chamfered slab corners with slight inward/outward jitter.
      const c0 = range(5, 11);
      const c1 = range(5, 11);
      const c2 = range(5, 11);
      const c3 = range(5, 11);
      const j = (): number => range(-2.4, 2.4);
      const pts: Array<[number, number]> = [
        [aS0 + c0, aT0 + j()],
        [aS1 - c1, aT0 + j()],
        [aS1 + j() * 0.4, aT0 + c1 * 0.7],
        [aS1 + j() * 0.4, aT1 - c2 * 0.7],
        [aS1 - c2, aT1 + j()],
        [aS0 + c3, aT1 + j()],
        [aS0 + j() * 0.4, aT1 - c3 * 0.7],
        [aS0 + j() * 0.4, aT0 + c0 * 0.7],
      ];

      // Organic surface fracture cracks.
      const cracks: Array<Array<[number, number]>> = [];
      if (rng() < (outerRow ? 0.42 : 0.3)) {
        let cs = range(aS0 + 6, aS1 - 6);
        let ct = range(aT0 + 5, aT1 - 5);
        let ang = range(0, TAU);
        const steps = 3 + Math.floor(rng() * 3);
        const crack: Array<[number, number]> = [[cs, ct]];
        for (let st = 0; st < steps; st += 1) {
          ang += range(-0.7, 0.7);
          const stepLen = range(8, 20);
          cs = Math.max(aS0 + 2, Math.min(aS1 - 2, cs + Math.cos(ang) * stepLen));
          ct = Math.max(aT0 + 2, Math.min(aT1 - 2, ct + Math.sin(ang) * stepLen));
          crack.push([cs, ct]);
        }
        cracks.push(crack);
        if (rng() < 0.4 && crack.length >= 3) {
          const anchor = crack[Math.floor(crack.length / 2)] ?? [cs, ct];
          const bAng = ang + range(-1.1, 1.1);
          const bLen = range(10, 22);
          const bEndS = Math.max(aS0 + 2, Math.min(aS1 - 2, anchor[0] + Math.cos(bAng) * bLen));
          const bEndT = Math.max(aT0 + 2, Math.min(aT1 - 2, anchor[1] + Math.sin(bAng) * bLen));
          cracks.push([
            [anchor[0], anchor[1]],
            [(anchor[0] + bEndS) * 0.5, (anchor[1] + bEndT) * 0.5 + range(-3, 3)],
            [bEndS, bEndT],
          ]);
        }
      }

      slabs.push({
        s0: aS0,
        s1: aS1,
        t0: aT0,
        t1: aT1,
        pts,
        color,
        mossy,
        breaks: false,
        alpha,
        cracks,
      });
      s = s1;
    }
  }

  const roadMoss: RoadMossFeature[] = [];
  for (let i = 0; i < 26; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    roadMoss.push({
      s: range(-2380, 2380),
      t: side * range(368, 386),
      r: range(14, 34),
      a: range(0.18, 0.34),
    });
  }

  // ---- Layer 4: River bank curbs & pebbles -------------------------------
  const curbs: CurbBlockFeature[] = [];
  const pebbles: PebbleFeature[] = [];
  for (const zone of TERRAIN_ZONES) {
    if (zone.kind !== 'river' || zone.polygon.length < 3) continue;
    const poly = zone.polygon;
    const c = polygonCentroid(poly);
    const edgeCount = poly.length;
    for (let ei = 0; ei < edgeCount; ei += 1) {
      // Edge 0 is the lane-facing river mouth: keep it open as flowing water.
      if (ei === 0) continue;
      const a = poly[ei]!;
      const b = poly[(ei + 1) % edgeCount]!;
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len = Math.hypot(ex, ey);
      if (len < 1) continue;
      const tx = ex / len;
      const ty = ey / len;
      let nx = -ty;
      let ny = tx;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      if ((mx - c.x) * nx + (my - c.y) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }

      // Two stepped rows of curved retaining curb blocks.
      for (let row = 0; row < 2; row += 1) {
        const rowSpacing = row === 0 ? 58 : 70;
        const rowOffset = row === 0 ? 7 : 27;
        const rowCount = Math.max(1, Math.round(len / rowSpacing));
        const phase = row === 0 ? 0.5 : 0;
        for (let i = 0; i < rowCount; i += 1) {
          const uRaw = (i + phase + range(-0.06, 0.06)) / rowCount;
          const u = Math.min(0.97, Math.max(0.03, uRaw));
          const off = rowOffset + range(-4, 5);
          const px = a.x + ex * u + nx * off + tx * range(-4, 4);
          const py = a.y + ey * u + ny * off + ty * range(-4, 4);
          curbs.push({
            x: px,
            y: py,
            angle: Math.atan2(ey, ex) + range(-0.07, 0.07),
            len: range(row === 0 ? 36 : 42, row === 0 ? 56 : 68),
            thick: range(row === 0 ? 18 : 14, row === 0 ? 26 : 21),
            tone: Math.floor(rng() * 3),
            moss: rng(),
          });
        }
      }

      // Smooth wet riverbank pebbles.
      const pebCount = Math.max(3, Math.round(len / 34));
      for (let i = 0; i < pebCount; i += 1) {
        const u = rng();
        const off = range(10, 88);
        const px = a.x + ex * u + nx * off + tx * range(-10, 10);
        const py = a.y + ey * u + ny * off + ty * range(-10, 10);
        pebbles.push({
          x: px,
          y: py,
          rx: range(5, 14),
          ry: range(4, 9),
          angle: rng() * Math.PI,
          tone: Math.floor(rng() * 4),
        });
      }
    }
  }

  // ---- Layer 5: Purple wildflower clusters (~65) -------------------------
  const flowers: WildflowerFeature[] = [];
  const occupied: Vec2[] = [];
  const tooClose = (p: Vec2, minDist: number): boolean =>
    occupied.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < minDist);

  const canPlaceFlower = (p: Vec2): boolean => {
    if (
      p.x < ARENA_MIN_X + 60 ||
      p.x > ARENA_MAX_X - 60 ||
      p.y < ARENA_MIN_Y + 60 ||
      p.y > ARENA_MAX_Y - 60
    ) {
      return false;
    }
    const st = worldToST(p);
    if (Math.abs(st.t) < 392) return false; // not on the road
    for (const zone of TERRAIN_ZONES) {
      if (zone.kind === 'wall' && pointInPolygon(p, zone.polygon)) return false;
      if (zone.kind === 'river' && pointInPolygon(p, zone.polygon)) return false;
      if (zone.kind === 'bush' && pointInPolygon(p, zone.polygon)) return false;
      if (zone.kind === 'turret' && distance(p, zone.center) < (zone.radius ?? 0) + 110) {
        return false;
      }
    }
    return true;
  };

  const makeFlower = (x: number, y: number): WildflowerFeature => {
    const leaves: WildflowerLeaf[] = [];
    const leafCount = 3 + Math.floor(rng() * 3); // 3..5 basal leaves
    for (let i = 0; i < leafCount; i += 1) {
      leaves.push({
        angle: rng() * TAU,
        len: range(10, 21),
        w: range(4, 7.5),
        shade: Math.floor(rng() * 3),
      });
    }
    const florets: WildflowerFloret[] = [];
    const flCount = 3 + Math.floor(rng() * 5); // 3..7 florets
    for (let i = 0; i < flCount; i += 1) {
      const a = rng() * TAU;
      const d = range(0, 9);
      florets.push({
        dx: Math.cos(a) * d,
        dy: Math.sin(a) * d - 2,
        r: range(2.6, 4.6),
        color: pick(FlowerFloretColors),
      });
    }
    return { x, y, leaves, florets };
  };

  let shoulderCount = 0;
  let guard = 0;
  while (shoulderCount < 34 && guard < 500) {
    guard += 1;
    const s = range(-2320, 2320);
    const side = rng() < 0.5 ? -1 : 1;
    const t = side * range(398, 475);
    const p = stToWorld(s, t);
    if (!canPlaceFlower(p) || tooClose(p, 40)) continue;
    flowers.push(makeFlower(p.x, p.y));
    occupied.push(p);
    shoulderCount += 1;
  }

  let jungleCount = 0;
  guard = 0;
  while (jungleCount < 31 && guard < 900) {
    guard += 1;
    const x = range(ARENA_MIN_X + 80, ARENA_MAX_X - 80);
    const y = range(ARENA_MIN_Y + 80, ARENA_MAX_Y - 80);
    const p = { x, y };
    const st = worldToST(p);
    if (Math.abs(st.t) < 420) continue;
    if (!canPlaceFlower(p) || tooClose(p, 55)) continue;
    flowers.push(makeFlower(p.x, p.y));
    occupied.push(p);
    jungleCount += 1;
  }

  return {
    dabs,
    blades,
    dirtPatches,
    dirtPaths,
    slabs,
    roadMoss,
    roadTufts,
    curbs,
    pebbles,
    flowers,
  };
}

// ---------------------------------------------------------------------------
// Baked layer painters (called once per tile, in world coordinates)
// ---------------------------------------------------------------------------

function bakeGrassMeadow(
  ctx: CanvasRenderingContext2D,
  tile: WorldRect,
  features: GroundFeatures,
): void {
  // Classic muted SR olive-green meadow: sunlit center -> shaded outer jungle.
  const grad = ctx.createRadialGradient(0, 0, 120, 0, 0, 3400);
  grad.addColorStop(0, '#4d6536');
  grad.addColorStop(0.52, '#3a512a');
  grad.addColorStop(1, '#233322');
  ctx.fillStyle = grad;
  ctx.fillRect(tile.minX, tile.minY, tile.maxX - tile.minX, tile.maxY - tile.minY);

  // Soft mottled sunlit / shadow dabs.
  for (const dab of features.dabs) {
    if (!circleTouchesRect(dab.x, dab.y, dab.r, tile)) continue;
    const g = ctx.createRadialGradient(dab.x, dab.y, 0, dab.x, dab.y, dab.r);
    g.addColorStop(0, rgba(dab.rgb, dab.a));
    g.addColorStop(0.62, rgba(dab.rgb, dab.a * 0.45));
    g.addColorStop(1, rgba(dab.rgb, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(dab.x, dab.y, dab.r, 0, TAU);
    ctx.fill();
  }

  // Fine angled grass-blade strokes.
  ctx.lineCap = 'round';
  for (const blade of features.blades) {
    if (!circleTouchesRect(blade.x, blade.y, blade.len + 6, tile)) continue;
    const dx = Math.cos(blade.angle) * blade.len;
    const dy = Math.sin(blade.angle) * blade.len;
    const mx = blade.x + dx * 0.5 - Math.sin(blade.angle) * blade.curve;
    const my = blade.y + dy * 0.5 + Math.cos(blade.angle) * blade.curve;
    ctx.beginPath();
    ctx.moveTo(blade.x, blade.y);
    ctx.quadraticCurveTo(mx, my, blade.x + dx, blade.y + dy);
    ctx.strokeStyle = rgba(blade.rgb, blade.a);
    ctx.lineWidth = blade.w;
    ctx.stroke();
  }

  // Diagonal NW -> SE directional light wash (warm NW sun, cool SE shade).
  const wash = ctx.createLinearGradient(tile.minX, tile.minY, tile.maxX, tile.maxY);
  wash.addColorStop(0, 'rgba(235, 224, 184, 0.05)');
  wash.addColorStop(1, 'rgba(12, 22, 32, 0.08)');
  ctx.fillStyle = wash;
  ctx.fillRect(tile.minX, tile.minY, tile.maxX - tile.minX, tile.maxY - tile.minY);
}

function bakeDirt(
  ctx: CanvasRenderingContext2D,
  tile: WorldRect,
  features: GroundFeatures,
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Continuous soft feathered earth-stone lane bed (|t| <= 450 u) in 45° ST space.
  ctx.save();
  ctx.transform(LANE_UX, LANE_UY, LANE_NX, LANE_NY, 0, 0);
  const laneBed = ctx.createLinearGradient(0, -450, 0, 450);
  laneBed.addColorStop(0, 'rgba(123, 114, 94, 0)');
  laneBed.addColorStop(0.07, 'rgba(123, 114, 94, 0.24)');
  laneBed.addColorStop(0.16, 'rgba(123, 114, 94, 0.74)');
  laneBed.addColorStop(0.25, 'rgba(123, 114, 94, 0.9)');
  laneBed.addColorStop(0.75, 'rgba(123, 114, 94, 0.9)');
  laneBed.addColorStop(0.84, 'rgba(123, 114, 94, 0.74)');
  laneBed.addColorStop(0.93, 'rgba(123, 114, 94, 0.24)');
  laneBed.addColorStop(1, 'rgba(123, 114, 94, 0)');
  ctx.fillStyle = laneBed;
  ctx.fillRect(-2480, -450, 4960, 900);

  // Feathered earth shoulder strokes blending into the grass meadow.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let s = -2480; s <= 2480; s += 140) {
      const t = side * (382 + Math.sin(s * 0.0042 + side * 1.7) * 16);
      if (s === -2480) ctx.moveTo(s, t);
      else ctx.lineTo(s, t);
    }
    ctx.strokeStyle = 'rgba(108, 98, 79, 0.36)';
    ctx.lineWidth = 78;
    ctx.stroke();
    ctx.beginPath();
    for (let s = -2480; s <= 2480; s += 140) {
      const t = side * (376 + Math.sin(s * 0.0042 + side * 1.7) * 12);
      if (s === -2480) ctx.moveTo(s, t);
      else ctx.lineTo(s, t);
    }
    ctx.strokeStyle = 'rgba(123, 114, 94, 0.34)';
    ctx.lineWidth = 42;
    ctx.stroke();
  }
  ctx.restore();

  // Sloping feathered earth bands along NW/SE river banks (partially hidden by live water).
  for (const zone of TERRAIN_ZONES) {
    if (zone.kind !== 'river' || zone.polygon.length < 3) continue;
    if (!boundsTouchRect(zone.bounds, tile, 140)) continue;
    tracePolygon(ctx, zone.polygon);
    const riverPasses: Array<{ w: number; rgb: Rgb; a: number }> = [
      { w: 200, rgb: DIRT_DARK, a: 0.22 },
      { w: 130, rgb: DIRT_MID, a: 0.34 },
      { w: 70, rgb: DIRT_LIGHT, a: 0.38 },
    ];
    for (const pass of riverPasses) {
      ctx.lineWidth = pass.w;
      ctx.strokeStyle = rgba(pass.rgb, pass.a);
      ctx.stroke();
    }
  }

  // Turret plazas (r ~ 340 u, feathered).
  for (const zone of TERRAIN_ZONES) {
    if (zone.kind !== 'turret') continue;
    if (!circleTouchesRect(zone.center.x, zone.center.y, 390, tile)) continue;
    const g = ctx.createRadialGradient(
      zone.center.x,
      zone.center.y,
      40,
      zone.center.x,
      zone.center.y,
      368,
    );
    g.addColorStop(0, rgba(DIRT_LIGHT, 0.78));
    g.addColorStop(0.52, rgba(DIRT_MID, 0.62));
    g.addColorStop(0.82, rgba(DIRT_DARK, 0.42));
    g.addColorStop(1, rgba(DIRT_DARK, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(zone.center.x, zone.center.y, 368, 0, TAU);
    ctx.fill();
  }

  // Scattered wear patches around plazas.
  for (const patch of features.dirtPatches) {
    if (!circleTouchesRect(patch.x, patch.y, Math.max(patch.rx, patch.ry) + 4, tile)) continue;
    ctx.save();
    ctx.translate(patch.x, patch.y);
    ctx.rotate(patch.rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, patch.rx, patch.ry, 0, 0, TAU);
    ctx.fillStyle = rgba(patch.rgb, patch.a);
    ctx.fill();
    ctx.restore();
  }

  // Feathered dirt shoulders + jungle paths.
  for (const path of features.dirtPaths) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of path.pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    if (!boundsTouchRect({ minX, minY, maxX, maxY }, tile, 140)) continue;

    const passes =
      path.kind === 'shoulder'
        ? [
            { w: 220, rgb: DIRT_DARK, a: 0.26 },
            { w: 162, rgb: DIRT_MID, a: 0.42 },
            { w: 112, rgb: DIRT_LIGHT, a: 0.5 },
          ]
        : path.kind === 'shoulderInner'
          ? [
              { w: 82, rgb: DIRT_LIGHT, a: 0.36 },
              { w: 46, rgb: DIRT_LIGHT, a: 0.32 },
            ]
          : [
              { w: 172, rgb: DIRT_DARK, a: 0.26 },
              { w: 116, rgb: DIRT_MID, a: 0.42 },
              { w: 68, rgb: DIRT_LIGHT, a: 0.5 },
            ];
    for (const pass of passes) {
      tracePolyline(ctx, path.pts);
      ctx.lineWidth = pass.w;
      ctx.strokeStyle = rgba(pass.rgb, pass.a);
      ctx.stroke();
    }
  }
}

function drawFlagstoneST(ctx: CanvasRenderingContext2D, slab: FlagstoneFeature): void {
  const pts = slab.pts;
  const p = (i: number): [number, number] => pts[i] ?? [slab.s0, slab.t0];

  ctx.save();
  ctx.globalAlpha *= slab.alpha;

  // Stone slab body.
  ctx.beginPath();
  const [x0, y0] = p(0);
  ctx.moveTo(x0, y0);
  for (let i = 1; i < pts.length; i += 1) {
    const [x, y] = p(i);
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = slab.color;
  ctx.fill();

  // Subtle NW-lit / SE-shaded weathered tone gradient clipped to the slab.
  ctx.save();
  ctx.clip();
  const g = ctx.createLinearGradient(0, slab.t0, 0, slab.t1);
  g.addColorStop(0, 'rgba(255, 248, 228, 0.07)');
  g.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
  g.addColorStop(1, 'rgba(20, 16, 12, 0.10)');
  ctx.fillStyle = g;
  ctx.fillRect(slab.s0, slab.t0, slab.s1 - slab.s0, slab.t1 - slab.t0);
  // Soft moss staining on selected slabs.
  if (slab.mossy) {
    ctx.fillStyle = 'rgba(86, 108, 66, 0.24)';
    ctx.beginPath();
    ctx.ellipse(
      (slab.s0 + slab.s1) * 0.5,
      slab.t1 - (slab.t1 - slab.t0) * 0.28,
      (slab.s1 - slab.s0) * 0.34,
      (slab.t1 - slab.t0) * 0.22,
      0,
      0,
      TAU,
    );
    ctx.fill();
  }
  ctx.restore();

  // Organic surface fracture cracks (fine, low contrast).
  for (const crack of slab.cracks) {
    ctx.beginPath();
    const first = crack[0];
    if (!first) continue;
    ctx.moveTo(first[0], first[1]);
    for (let i = 1; i < crack.length; i += 1) {
      const pt = crack[i];
      if (pt) ctx.lineTo(pt[0], pt[1]);
    }
    ctx.strokeStyle = 'rgba(42, 38, 30, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Ultra-soft sunlit NW edge bevel.
  ctx.beginPath();
  const [h0x, h0y] = p(7);
  const [h1x, h1y] = p(0);
  const [h2x, h2y] = p(1);
  const [h3x, h3y] = p(2);
  ctx.moveTo(h0x, h0y);
  ctx.lineTo(h1x, h1y);
  ctx.lineTo(h2x, h2y);
  ctx.lineTo(h3x, h3y);
  ctx.strokeStyle = 'rgba(226, 220, 202, 0.14)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Ultra-soft shaded SE edge bevel.
  ctx.beginPath();
  const [d0x, d0y] = p(3);
  const [d1x, d1y] = p(4);
  const [d2x, d2y] = p(5);
  const [d3x, d3y] = p(6);
  ctx.moveTo(d0x, d0y);
  ctx.lineTo(d1x, d1y);
  ctx.lineTo(d2x, d2y);
  ctx.lineTo(d3x, d3y);
  ctx.strokeStyle = 'rgba(38, 34, 28, 0.22)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.restore();
}

function drawMedallionST(ctx: CanvasRenderingContext2D): void {
  // Low-contrast seamless sunken carved limestone ring (no dark outer border).
  const outer = ctx.createRadialGradient(-40, -40, 12, 0, 0, 185);
  outer.addColorStop(0, 'rgba(138, 132, 116, 0.65)');
  outer.addColorStop(0.55, 'rgba(128, 122, 106, 0.58)');
  outer.addColorStop(0.86, 'rgba(120, 114, 100, 0.4)');
  outer.addColorStop(1, 'rgba(120, 114, 100, 0)');
  ctx.beginPath();
  ctx.arc(0, 0, 185, 0, TAU);
  ctx.fillStyle = outer;
  ctx.fill();

  // Soft carved groove ring at r = 152.
  ctx.beginPath();
  ctx.arc(0, 0, 152, 0, TAU);
  ctx.strokeStyle = 'rgba(46, 42, 34, 0.30)';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 147, 0, TAU);
  ctx.strokeStyle = 'rgba(224, 218, 200, 0.16)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Inner sunken disc.
  const inner = ctx.createRadialGradient(-24, -30, 8, 0, 0, 112);
  inner.addColorStop(0, 'rgba(138, 132, 116, 0.52)');
  inner.addColorStop(0.72, 'rgba(120, 114, 100, 0.42)');
  inner.addColorStop(1, 'rgba(120, 114, 100, 0)');
  ctx.beginPath();
  ctx.arc(0, 0, 112, 0, TAU);
  ctx.fillStyle = inner;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 108, 0, TAU);
  ctx.strokeStyle = 'rgba(46, 42, 34, 0.26)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 104, 0, TAU);
  ctx.strokeStyle = 'rgba(224, 218, 200, 0.14)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Subtle 8-point carved compass marks.
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU;
    const len = i % 2 === 0 ? 86 : 68;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 30, Math.sin(a) * 30);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(224, 218, 200, 0.14)' : 'rgba(46, 42, 34, 0.24)';
    ctx.lineWidth = i % 2 === 0 ? 2.2 : 1.6;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 36, 0, TAU);
  ctx.strokeStyle = 'rgba(46, 42, 34, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 32, 0, TAU);
  ctx.strokeStyle = 'rgba(224, 218, 200, 0.14)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, TAU);
  ctx.fillStyle = 'rgba(46, 42, 34, 0.16)';
  ctx.fill();

  // A couple of weathered fracture lines across the medallion.
  const cracks: Array<Array<[number, number]>> = [
    [
      [-150, 54],
      [-96, 38],
      [-44, 62],
      [12, 44],
    ],
    [
      [88, -104],
      [66, -58],
      [96, -22],
      [72, 18],
    ],
  ];
  for (const crack of cracks) {
    ctx.beginPath();
    const first = crack[0];
    if (!first) continue;
    ctx.moveTo(first[0], first[1]);
    for (let i = 1; i < crack.length; i += 1) {
      const pt = crack[i];
      if (pt) ctx.lineTo(pt[0], pt[1]);
    }
    ctx.strokeStyle = 'rgba(46, 42, 34, 0.26)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}

function drawGrassTuftST(ctx: CanvasRenderingContext2D, s: number, t: number): void {
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i += 1) {
    const h1 = hash01(s * 0.13 + t * 0.29 + i * 1.71);
    const h2 = hash01(s * 0.31 + t * 0.17 + i * 2.37);
    const len = 11 + h1 * 16;
    // World-up in ST space is (+√½, -√½) => angle -π/4.
    const baseAngle = -Math.PI / 4 + (h2 - 0.5) * 1.35;
    const bx = s + (h1 - 0.5) * 8;
    const dx = Math.cos(baseAngle) * len;
    const dy = Math.sin(baseAngle) * len;
    ctx.beginPath();
    ctx.moveTo(bx, t);
    ctx.quadraticCurveTo(bx + dx * 0.45, t + dy * 0.52, bx + dx, t + dy);
    ctx.strokeStyle =
      i % 3 === 0
        ? 'rgba(68, 101, 46, 0.95)'
        : i % 3 === 1
          ? 'rgba(85, 122, 56, 0.9)'
          : 'rgba(53, 85, 42, 0.9)';
    ctx.lineWidth = 2.2 + h2 * 1.4;
    ctx.stroke();
  }
}

function bakeRoad(
  ctx: CanvasRenderingContext2D,
  tile: WorldRect,
  features: GroundFeatures,
): void {
  ctx.save();
  // Rotate into exact 45° lane-aligned (s, t) space so courses run along the lane.
  ctx.transform(LANE_UX, LANE_UY, LANE_NX, LANE_NY, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Sparse weathered flagstone clusters over the warm painted earth lane bed.

  for (const slab of features.slabs) {
    if (!slabTouchesTile(slab.s0, slab.s1, slab.t0, slab.t1, tile)) continue;
    drawFlagstoneST(ctx, slab);
  }

  // Mossy stains along weathered road borders.
  for (const patch of features.roadMoss) {
    const wp = stToWorld(patch.s, patch.t);
    if (!circleTouchesRect(wp.x, wp.y, patch.r + 8, tile)) continue;
    const g = ctx.createRadialGradient(patch.s, patch.t, 0, patch.s, patch.t, patch.r);
    g.addColorStop(0, `rgba(68, 101, 46, ${patch.a})`);
    g.addColorStop(1, 'rgba(68, 101, 46, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(patch.s, patch.t, patch.r, 0, TAU);
    ctx.fill();
  }

  // Mid-lane center medallion at (0, 0).
  drawMedallionST(ctx);

  // Grass tufts poking through broken border seams.
  for (const tuft of features.roadTufts) {
    const wp = stToWorld(tuft.s, tuft.t);
    if (!circleTouchesRect(wp.x, wp.y, 30, tile)) continue;
    drawGrassTuftST(ctx, tuft.s, tuft.t);
  }

  ctx.restore();
}

function bakeRiverBanks(
  ctx: CanvasRenderingContext2D,
  tile: WorldRect,
  features: GroundFeatures,
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Damp dark mud band around both river basins.
  for (const zone of TERRAIN_ZONES) {
    if (zone.kind !== 'river' || zone.polygon.length < 3) continue;
    if (!boundsTouchRect(zone.bounds, tile, 110)) continue;
    tracePolygon(ctx, zone.polygon);
    const mudPasses: Array<{ w: number; c: string }> = [
      { w: 128, c: 'rgba(20, 42, 48, 0.18)' },
      { w: 80, c: 'rgba(20, 42, 48, 0.32)' },
      { w: 42, c: 'rgba(20, 42, 48, 0.52)' },
    ];
    for (const pass of mudPasses) {
      ctx.lineWidth = pass.w;
      ctx.strokeStyle = pass.c;
      ctx.stroke();
    }
  }

  // Smooth wet riverbank pebbles (under the curbs).
  for (const peb of features.pebbles) {
    if (!circleTouchesRect(peb.x, peb.y, Math.max(peb.rx, peb.ry) + 5, tile)) continue;
    ctx.save();
    ctx.translate(peb.x, peb.y);
    ctx.rotate(peb.angle);
    ctx.beginPath();
    ctx.ellipse(0, 0, peb.rx, peb.ry, 0, 0, TAU);
    ctx.fillStyle = PebblePalette[peb.tone] ?? PebblePalette[0];
    ctx.fill();
    ctx.strokeStyle = 'rgba(18, 22, 20, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-peb.rx * 0.25, -peb.ry * 0.3, peb.rx * 0.45, peb.ry * 0.3, 0, 0, TAU);
    ctx.fillStyle = 'rgba(190, 225, 230, 0.18)';
    ctx.fill();
    ctx.restore();
  }

  // Irregular chamfered mossy limestone retaining blocks.
  for (const block of features.curbs) {
    if (!circleTouchesRect(block.x, block.y, Math.max(block.len, block.thick) + 6, tile)) continue;
    ctx.save();
    ctx.translate(block.x, block.y);
    ctx.rotate(block.angle);
    const l = block.len;
    const th = block.thick;
    const seed = block.x * 0.13 + block.y * 0.17;
    const c00 = th * (0.25 + hash01(seed + 1) * 0.35);
    const c01 = th * (0.25 + hash01(seed + 2) * 0.35);
    const c10 = th * (0.25 + hash01(seed + 3) * 0.35);
    const c11 = th * (0.25 + hash01(seed + 4) * 0.35);
    const jit = (k: number): number => (hash01(seed + k * 3.7) - 0.5) * 3.6;
    const blockPath = (): void => {
      ctx.beginPath();
      ctx.moveTo(-l / 2 + c00, -th / 2 + jit(1));
      ctx.lineTo(l / 2 - c01, -th / 2 + jit(2));
      ctx.lineTo(l / 2 + jit(3), -th / 2 + c01);
      ctx.lineTo(l / 2 + jit(4), th / 2 - c11);
      ctx.lineTo(l / 2 - c11, th / 2 + jit(5));
      ctx.lineTo(-l / 2 + c10, th / 2 + jit(6));
      ctx.lineTo(-l / 2 + jit(7), th / 2 - c10);
      ctx.lineTo(-l / 2 + jit(8), -th / 2 + c00);
      ctx.closePath();
    };

    // Soft contact shadow.
    ctx.save();
    ctx.translate(3, 4);
    blockPath();
    ctx.fillStyle = 'rgba(8, 14, 12, 0.32)';
    ctx.fill();
    ctx.restore();

    // Limestone block body.
    blockPath();
    ctx.fillStyle = CurbBlockPalette[block.tone] ?? CurbBlockPalette[0];
    ctx.fill();
    ctx.strokeStyle = 'rgba(18, 20, 16, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Lit top edge.
    ctx.beginPath();
    ctx.moveTo(-l * 0.38, -th * 0.28);
    ctx.lineTo(l * 0.38, -th * 0.28);
    ctx.strokeStyle = 'rgba(226, 220, 198, 0.2)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Moss trim.
    if (block.moss > 0.32) {
      const mossCount = 1 + Math.floor(block.moss * 3);
      for (let m = 0; m < mossCount; m += 1) {
        const h1 = hash01(block.x * 0.13 + block.y * 0.19 + m * 3.7);
        const h2 = hash01(block.x * 0.27 + block.y * 0.11 + m * 5.3);
        const ox = (h1 - 0.5) * l * 0.78;
        const oy = -th * 0.32 + (h2 - 0.5) * th * 0.35;
        ctx.beginPath();
        ctx.ellipse(ox, oy, 7 + h1 * 9, 4 + h2 * 4, 0, 0, TAU);
        ctx.fillStyle = 'rgba(63, 89, 50, 0.85)';
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function bakeWildflowers(
  ctx: CanvasRenderingContext2D,
  tile: WorldRect,
  features: GroundFeatures,
): void {
  for (const f of features.flowers) {
    if (!circleTouchesRect(f.x, f.y, 36, tile)) continue;

    // Soft ground shadow.
    ctx.beginPath();
    ctx.ellipse(f.x + 3, f.y + 5, 16, 10, 0, 0, TAU);
    ctx.fillStyle = 'rgba(10, 20, 12, 0.25)';
    ctx.fill();

    // Basal leaves.
    for (const leaf of f.leaves) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(leaf.angle);
      ctx.beginPath();
      ctx.ellipse(leaf.len * 0.5, 0, leaf.len * 0.5, leaf.w * 0.5, 0.15, 0, TAU);
      ctx.fillStyle = leaf.shade === 0 ? '#2f5025' : leaf.shade === 1 ? '#3a5f2c' : '#26421f';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(leaf.len * 0.85, 0);
      ctx.strokeStyle = 'rgba(140, 180, 110, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // Vivid lavender/purple florets with tiny gold pistils.
    for (const fl of f.florets) {
      const fx = f.x + fl.dx;
      const fy = f.y + fl.dy - 3;
      ctx.fillStyle = fl.color;
      const petals = 5;
      for (let p = 0; p < petals; p += 1) {
        const a = (p / petals) * TAU + (fl.dx + fl.dy) * 0.2;
        ctx.beginPath();
        ctx.arc(fx + Math.cos(a) * fl.r * 0.75, fy + Math.sin(a) * fl.r * 0.75, fl.r * 0.55, 0, TAU);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(fx, fy, Math.max(1.1, fl.r * 0.34), 0, TAU);
      ctx.fillStyle = '#f6e05e';
      ctx.fill();
    }
  }
}

function bakeShadows(ctx: CanvasRenderingContext2D, tile: WorldRect): void {
  ctx.save();
  ctx.fillStyle = 'rgba(12, 20, 28, 0.40)';
  ctx.shadowColor = 'rgba(12, 20, 28, 0.40)';
  ctx.shadowBlur = 14;

  for (const zone of TERRAIN_ZONES) {
    if (zone.kind === 'wall' && zone.polygon.length >= 3) {
      if (!boundsTouchRect(zone.bounds, tile, 90)) continue;
      const pts = zone.polygon;
      const first = pts[0];
      if (!first) continue;
      ctx.beginPath();
      ctx.moveTo(first.x + 26, first.y + 22);
      for (let i = 1; i < pts.length; i += 1) {
        const p = pts[i];
        if (p) ctx.lineTo(p.x + 26, p.y + 22);
      }
      ctx.closePath();
      ctx.fill();
    } else if (zone.kind === 'turret') {
      const cx = zone.center.x + 38;
      const cy = zone.center.y + 24;
      const r = zone.radius ?? 88.4;
      if (!circleTouchesRect(cx, cy, r * 1.5 + 24, tile)) continue;
      // Elongated SE shadow cast by the tall guardian spire.
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(0.35);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.65, r * 0.82, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

function bakeTile(
  ctx: CanvasRenderingContext2D,
  tile: WorldRect,
  features: GroundFeatures,
): void {
  bakeGrassMeadow(ctx, tile, features);
  bakeDirt(ctx, tile, features);
  bakeRoad(ctx, tile, features);
  bakeRiverBanks(ctx, tile, features);
  bakeWildflowers(ctx, tile, features);
  bakeShadows(ctx, tile);
}

// ---------------------------------------------------------------------------
// Live renderer
// ---------------------------------------------------------------------------

export class ArenaRenderer {
  private tiles: CachedTile[] | null = null;

  constructor() {
    this.buildTileCache();
  }

  private buildTileCache(): void {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      this.tiles = null;
      return;
    }
    try {
      const features = generateGroundFeatures();
      const tiles: CachedTile[] = [];
      for (let row = 0; row < CACHE_ROWS; row += 1) {
        for (let col = 0; col < CACHE_COLS; col += 1) {
          const canvas = document.createElement('canvas');
          canvas.width = TILE_PX_W;
          canvas.height = TILE_PX_H;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            this.tiles = null;
            return;
          }
          const originX = ARENA_MIN_X + col * TILE_WORLD_W;
          const originY = ARENA_MIN_Y + row * TILE_WORLD_H;
          const tile: WorldRect = {
            minX: originX,
            minY: originY,
            maxX: originX + TILE_WORLD_W,
            maxY: originY + TILE_WORLD_H,
          };
          // Map tile pixel space -> world coordinates at 0.75 px/u.
          ctx.setTransform(
            CACHE_SCALE,
            0,
            0,
            CACHE_SCALE,
            -originX * CACHE_SCALE,
            -originY * CACHE_SCALE,
          );
          bakeTile(ctx, tile, features);
          tiles.push({ canvas, originX, originY });
        }
      }
      this.tiles = tiles;
    } catch {
      // Headless / jsdom without 2D context support: fall back gracefully.
      this.tiles = null;
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    const vis = getVisibleRect(camera);

    // 0) Outer jungle vignette beyond the arena edge.
    ctx.save();
    ctx.fillStyle = '#0c150e';
    ctx.fillRect(0, 0, camera.width, camera.height);
    ctx.restore();

    // 1) Pre-baked static ground tiles.
    if (this.tiles && this.tiles.length > 0) {
      for (const tile of this.tiles) {
        const tileMaxX = tile.originX + TILE_WORLD_W;
        const tileMaxY = tile.originY + TILE_WORLD_H;
        if (
          tileMaxX < vis.minX ||
          tile.originX > vis.maxX ||
          tileMaxY < vis.minY ||
          tile.originY > vis.maxY
        ) {
          continue;
        }
        const tl = camera.worldToScreen({ x: tile.originX, y: tile.originY });
        const br = camera.worldToScreen({ x: tileMaxX, y: tileMaxY });
        ctx.drawImage(tile.canvas, tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      }
    } else {
      this.drawFallbackGround(ctx, camera);
    }

    const zones = state.terrain;

    // 2) Live animated river water.
    for (const zone of zones) {
      if (zone.kind !== 'river') continue;
      if (!boundsTouchRect(zone.bounds, vis, 60)) continue;
      this.drawRiver(ctx, camera, zone, frame.timeMs);
    }

    // 3) Swaying S14 bushes.
    for (const zone of zones) {
      if (zone.kind !== 'bush') continue;
      if (!boundsTouchRect(zone.bounds, vis, 90)) continue;
      this.drawBush(ctx, camera, zone, frame.timeMs, state);
    }

    // 4) Tall 2.5D craggy cliff walls + jungle pine canopies.
    for (const zone of zones) {
      if (zone.kind !== 'wall') continue;
      if (!boundsTouchRect(zone.bounds, vis, 260)) continue;
      this.drawWall(ctx, camera, zone);
    }

    // 5) Glowing flame braziers on the mid-facing wall corners.
    this.drawBraziers(ctx, camera, frame, vis);

    // 6) Blue/Red T1 turrets with exact 838.4 u attack range rings.
    for (const zone of zones) {
      if (zone.kind !== 'turret') continue;
      if (!boundsTouchRect(zone.bounds, vis, TURRET_RING_RADIUS + 60)) continue;
      this.drawTurret(ctx, camera, zone, state, frame);
    }

    // 7) Coaching overlays: guided pulse pill + cursor hover highlight.
    this.drawGuidedPulse(ctx, state, camera, frame);
    this.drawHoverHighlight(ctx, camera, frame);

    // 8) Subtle screen-space cinematic vignette.
    ctx.save();
    const vg = ctx.createRadialGradient(
      camera.width * 0.5,
      camera.height * 0.5,
      Math.min(camera.width, camera.height) * 0.24,
      camera.width * 0.5,
      camera.height * 0.5,
      Math.max(camera.width, camera.height) * 0.72,
    );
    vg.addColorStop(0, 'rgba(6, 12, 18, 0)');
    vg.addColorStop(0.62, 'rgba(6, 12, 18, 0)');
    vg.addColorStop(1, 'rgba(6, 12, 18, 0.22)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, camera.width, camera.height);
    ctx.restore();
  }

  private drawFallbackGround(ctx: CanvasRenderingContext2D, camera: Camera): void {
    const tl = camera.worldToScreen({ x: ARENA_MIN_X, y: ARENA_MIN_Y });
    const br = camera.worldToScreen({ x: ARENA_MAX_X, y: ARENA_MAX_Y });
    const g = ctx.createRadialGradient(
      camera.width * 0.5,
      camera.height * 0.5,
      20,
      camera.width * 0.5,
      camera.height * 0.5,
      Math.max(camera.width, camera.height) * 0.7,
    );
    g.addColorStop(0, '#4d6536');
    g.addColorStop(0.52, '#3a512a');
    g.addColorStop(1, '#233322');
    ctx.fillStyle = g;
    ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);

    // Lane shoulder + road band in fallback mode.
    const road = [
      stToWorld(-2450, -420),
      stToWorld(2450, -420),
      stToWorld(2450, 420),
      stToWorld(-2450, 420),
    ].map((p) => camera.worldToScreen(p));
    tracePolygon(ctx, road);
    ctx.fillStyle = '#7b725e';
    ctx.fill();

    const shoulders = [
      stToWorld(-2450, -500),
      stToWorld(2450, -500),
      stToWorld(2450, 500),
      stToWorld(-2450, 500),
    ].map((p) => camera.worldToScreen(p));
    tracePolygon(ctx, shoulders);
    ctx.strokeStyle = 'rgba(108, 98, 79, 0.75)';
    ctx.lineWidth = Math.max(4, 80 * camera.scale);
    ctx.stroke();
  }

  // -------------------------------------------------------------------------
  // River water (live, shimmering)
  // -------------------------------------------------------------------------

  private drawRiver(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    zone: TerrainZone,
    timeMs: number,
  ): void {
    if (zone.shape !== 'polygon' || zone.polygon.length < 3) return;
    const pts = screenPolygon(camera, zone.polygon);
    if (pts.length < 3) return;
    const scale = camera.scale;
    const scaleY = (camera as { scaleY?: number }).scaleY ?? camera.scale * 0.83;
    const timeSec = timeMs / 1000;
    const edgeA = zone.polygon[0];
    const edgeB = zone.polygon[1];

    const b = zone.bounds;
    const nw = camera.worldToScreen({ x: b.minX, y: b.minY });
    const se = camera.worldToScreen({ x: b.maxX, y: b.maxY });

    // ST bounds of this river basin.
    let sMin = Infinity;
    let sMax = -Infinity;
    let tMin = Infinity;
    let tMax = -Infinity;
    for (const p of zone.polygon) {
      const st = worldToST(p);
      if (st.s < sMin) sMin = st.s;
      if (st.s > sMax) sMax = st.s;
      if (st.t < tMin) tMin = st.t;
      if (st.t > tMax) tMax = st.t;
    }

    // Feathered translucent water wash spilling across the lane-facing river mouth (edge 0).
    ctx.save();
    ctx.lineCap = 'butt';
    if (edgeA && edgeB) {
      const e0 = camera.worldToScreen(edgeA);
      const e1 = camera.worldToScreen(edgeB);
      ctx.beginPath();
      ctx.moveTo(e0.x, e0.y);
      ctx.lineTo(e1.x, e1.y);
      ctx.strokeStyle = 'rgba(34, 82, 94, 0.16)';
      ctx.lineWidth = Math.max(10, 86 * scale);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(e0.x, e0.y);
      ctx.lineTo(e1.x, e1.y);
      ctx.strokeStyle = 'rgba(18, 48, 58, 0.24)';
      ctx.lineWidth = Math.max(4, 34 * scale);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    tracePolygon(ctx, pts);
    const grad = ctx.createLinearGradient(nw.x, nw.y, se.x, se.y);
    grad.addColorStop(0, '#163c4a');
    grad.addColorStop(0.5, '#215566');
    grad.addColorStop(1, '#143644');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.save();
    tracePolygon(ctx, pts);
    ctx.clip();

    // Soft translucent shallow edge wash.
    tracePolygon(ctx, pts);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(56, 128, 140, 0.26)';
    ctx.lineWidth = Math.max(6, 42 * scale);
    ctx.stroke();
    tracePolygon(ctx, pts);
    ctx.strokeStyle = 'rgba(92, 170, 182, 0.12)';
    ctx.lineWidth = Math.max(3, 14 * scale);
    ctx.stroke();

    // Feathered alpha wash fading from the lane-facing mouth into deep water.
    if (edgeA && edgeB) {
      const e0 = camera.worldToScreen(edgeA);
      const e1 = camera.worldToScreen(edgeB);
      const mx = (e0.x + e1.x) / 2;
      const my = (e0.y + e1.y) / 2;
      const centerScreen = camera.worldToScreen(zone.center);
      let dx = centerScreen.x - mx;
      let dy = centerScreen.y - my;
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl;
      dy /= dl;
      const feather = ctx.createLinearGradient(
        mx,
        my,
        mx + dx * 150 * scale,
        my + dy * 150 * scale,
      );
      feather.addColorStop(0, 'rgba(42, 106, 120, 0.42)');
      feather.addColorStop(0.5, 'rgba(32, 86, 100, 0.2)');
      feather.addColorStop(1, 'rgba(24, 70, 84, 0)');
      ctx.fillStyle = feather;
      tracePolygon(ctx, pts);
      ctx.fill();
    }

    // Flow phase along t (NW -> SE moves toward +t).
    const flowT = timeSec * 112;
    ctx.lineCap = 'round';

    // Translucent current ribbons drifting NW -> SE.
    const ribbonCount = 5;
    for (let r = 0; r < ribbonCount; r += 1) {
      const offset = Math.sin(timeSec * 0.5 + r * 1.9) * 42;
      const sBase = sMin + ((r + 0.5) / ribbonCount) * (sMax - sMin) + offset;
      ctx.beginPath();
      let started = false;
      for (let t = tMin - 50; t <= tMax + 50; t += 64) {
        const s = sBase + Math.sin((t - flowT * 0.4) * 0.012 + r * 1.3) * 36;
        const sp = camera.worldToScreen(stToWorld(s, t));
        if (!started) {
          ctx.moveTo(sp.x, sp.y);
          started = true;
        } else {
          ctx.lineTo(sp.x, sp.y);
        }
      }
      ctx.strokeStyle = `rgba(176, 224, 232, ${0.05 + 0.02 * Math.sin(timeSec * 0.9 + r)})`;
      ctx.lineWidth = Math.max(5, (34 + r * 7) * scale);
      ctx.stroke();
    }

    // Flowing caustic wave lines.
    const causticCount = 15;
    for (let j = 0; j < causticCount; j += 1) {
      const sBase = sMin + ((j + 0.5) / causticCount) * (sMax - sMin);
      ctx.beginPath();
      let started = false;
      for (let t = tMin - 30; t <= tMax + 30; t += 42) {
        const drift =
          Math.sin((t - flowT) * 0.018 + j * 1.31) * 14 +
          Math.sin((t + timeSec * 40) * 0.041 + j * 0.7) * 5;
        const s = sBase + drift;
        const sp = camera.worldToScreen(stToWorld(s, t));
        if (!started) {
          ctx.moveTo(sp.x, sp.y);
          started = true;
        } else {
          ctx.lineTo(sp.x, sp.y);
        }
      }
      const bright = j % 3 === 0;
      const alpha = bright
        ? 0.165 + 0.035 * Math.sin(timeSec * 2.0 + j * 1.2)
        : 0.11 + 0.03 * Math.sin(timeSec * 1.4 + j);
      ctx.strokeStyle = bright
        ? `rgba(176, 224, 232, ${Math.max(0.13, Math.min(0.2, alpha))})`
        : `rgba(14, 58, 72, ${Math.max(0.08, alpha)})`;
      ctx.lineWidth = Math.max(1, (bright ? 2.3 : 1.7) * Math.min(1.4, scale + 0.35));
      ctx.stroke();
    }

    // Shimmering specular sun glints drifting down-river.
    const glintCount = 14;
    for (let k = 0; k < glintCount; k += 1) {
      const seed = k * 7.31 + (zone.id === 'river_nw' ? 1.7 : 9.2);
      const s0 = sMin + (0.12 + 0.76 * hash01(seed + 1)) * (sMax - sMin);
      const phase =
        (((timeSec * (0.03 + 0.015 * hash01(seed + 2)) + hash01(seed + 3)) % 1) + 1) % 1;
      const tPos = tMin + phase * (tMax - tMin);
      const w = stToWorld(s0 + Math.sin(timeSec * 0.7 + k) * 18, tPos);
      if (!pointInZone(w, zone)) continue;
      const sp = camera.worldToScreen(w);
      const a = 0.12 + 0.16 * Math.max(0, Math.sin(timeSec * 2.6 + k * 1.7));
      if (a <= 0.02) continue;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.ellipse(
        0,
        0,
        (9 + (k % 3) * 4) * Math.max(0.6, scale),
        Math.max(1.2, 2.2 * scaleY),
        0,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = `rgba(188, 230, 238, ${a})`;
      ctx.fill();
      ctx.restore();
    }
    ctx.restore(); // end clip

    // Subtle dark wet bank lip (no dashed cartoon foam).
    tracePolygon(ctx, pts);
    ctx.strokeStyle = 'rgba(12, 28, 36, 0.65)';
    ctx.lineWidth = Math.max(2, 2.5 * scale);
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Swaying S14 bushes
  // -------------------------------------------------------------------------

  private drawBushBlade(
    ctx: CanvasRenderingContext2D,
    baseX: number,
    baseY: number,
    length: number,
    lean: number,
    sway: number,
    width: number,
    color: string,
  ): void {
    const tipX = baseX + Math.sin(lean) * length * 0.82 + sway;
    const tipY = baseY - Math.cos(lean) * length;
    const ctrlX = baseX + Math.sin(lean) * length * 0.38 + sway * 0.35;
    const ctrlY = baseY - length * 0.58;
    ctx.beginPath();
    ctx.moveTo(baseX - width * 0.45, baseY);
    ctx.quadraticCurveTo(ctrlX - width * 0.35, ctrlY, tipX, tipY);
    ctx.quadraticCurveTo(ctrlX + width * 0.5, ctrlY, baseX + width * 0.45, baseY);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  private drawFernFrond(
    ctx: CanvasRenderingContext2D,
    baseX: number,
    baseY: number,
    length: number,
    lean: number,
    sway: number,
    scale: number,
  ): void {
    const tipX = baseX + Math.sin(lean) * length + sway;
    const tipY = baseY - Math.cos(lean) * length;
    const ctrlX = baseX + Math.sin(lean) * length * 0.35 + sway * 0.4;
    const ctrlY = baseY - length * 0.62;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
    ctx.strokeStyle = '#3e7335';
    ctx.lineWidth = Math.max(1, 1.8 * scale);
    ctx.lineCap = 'round';
    ctx.stroke();

    const pairs = 5;
    for (let i = 1; i <= pairs; i += 1) {
      const t = i / (pairs + 1);
      const mt = 1 - t;
      const px = mt * mt * baseX + 2 * mt * t * ctrlX + t * t * tipX;
      const py = mt * mt * baseY + 2 * mt * t * ctrlY + t * t * tipY;
      const leafLen = Math.max(2, (11 - i * 1.1) * scale);
      for (const side of [-1, 1]) {
        const ang = lean + (side > 0 ? -0.15 : Math.PI + 0.15);
        const lx = px + Math.cos(ang) * leafLen;
        const ly = py + Math.sin(ang) * leafLen;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(
          (px + lx) / 2 + side * 2 * scale,
          (py + ly) / 2 - 2 * scale,
          lx,
          ly,
        );
        ctx.strokeStyle = i >= pairs ? '#8fc25a' : '#2e5d2e';
        ctx.lineWidth = Math.max(1, 2.1 * scale);
        ctx.stroke();
      }
    }
  }

  private drawBush(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    zone: TerrainZone,
    timeMs: number,
    state: SimState,
  ): void {
    if (zone.shape !== 'polygon' || zone.polygon.length < 3) return;
    const pts = screenPolygon(camera, zone.polygon);
    if (pts.length < 3) return;
    const scale = camera.scale;
    const scaleY = (camera as { scaleY?: number }).scaleY ?? camera.scale * 0.83;
    const timeSec = timeMs / 1000;
    const inside = pointInPolygon(state.qiyana.pos, zone.polygon);
    const canopyAlpha = inside ? 0.58 : 1;

    // Soft ground shadow.
    ctx.save();
    ctx.translate(9 * scale, 12 * scaleY);
    tracePolygon(ctx, pts);
    ctx.fillStyle = 'rgba(10, 18, 12, 0.40)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = canopyAlpha;

    // Shaded root bed strictly inside zone.polygon (no hard border stroke).
    const b = zone.bounds;
    const tl = camera.worldToScreen({ x: b.minX, y: b.minY });
    const br = camera.worldToScreen({ x: b.maxX, y: b.maxY });
    tracePolygon(ctx, pts);
    const baseGrad = ctx.createLinearGradient(tl.x, tl.y, br.x, br.y);
    baseGrad.addColorStop(0, '#1b3520');
    baseGrad.addColorStop(0.55, '#203d22');
    baseGrad.addColorStop(1, '#264928');
    ctx.fillStyle = baseGrad;
    ctx.fill();

    // Collect anchored stalks whose roots lie strictly inside zone.polygon, then
    // paint back-to-front by wy so tall unclipped tops overhang freely above the bed.
    interface BushStalk {
      wx: number;
      wy: number;
      sx: number;
      sy: number;
      h: number;
      h2: number;
      h3: number;
    }
    const stalks: BushStalk[] = [];
    const step = 18;
    let idx = 0;
    for (let wy = Math.floor(b.minY / step) * step; wy <= b.maxY + step; wy += step) {
      for (let wx = Math.floor(b.minX / step) * step; wx <= b.maxX + step; wx += step) {
        idx += 1;
        const jx = (hash01(idx * 2.13 + 3) - 0.5) * step * 0.9;
        const jy = (hash01(idx * 4.71 + 9) - 0.5) * step * 0.9;
        const wp = { x: wx + jx, y: wy + jy };
        if (!pointInPolygon(wp, zone.polygon)) continue;
        const sp = camera.worldToScreen(wp);
        stalks.push({
          wx: wp.x,
          wy: wp.y,
          sx: sp.x,
          sy: sp.y,
          h: hash01(idx * 7.37 + 1),
          h2: hash01(idx * 3.91 + 5),
          h3: hash01(idx * 5.53 + 11),
        });
      }
    }
    stalks.sort((a, bStalk) => a.wy - bStalk.wy);

    let stalkIdx = 0;
    for (const stalk of stalks) {
      stalkIdx += 1;
      const { wx, wy, sx, sy, h, h2, h3 } = stalk;
      const swayPhase = timeSec * 1.8 + wx * 0.009;
      const sway =
        Math.sin(swayPhase) * (8 * (0.55 + 0.45 * h2)) +
        Math.sin(swayPhase * 1.7 + wy * 0.02) * 2.4;
      const bladeLen = (36 + h * 24) * scale;
      const width = Math.max(1.4, (4.0 + h2 * 2.6) * scale);
      const baseX = sx;
      const baseY = sy + 2 * scale;

      // Root/back dark blade.
      this.drawBushBlade(
        ctx,
        baseX,
        baseY,
        bladeLen * 0.92,
        -0.26 + (h - 0.5) * 0.32,
        sway * 0.55,
        width * 1.12,
        '#1c3821',
      );
      // Mid blade.
      if (h2 > 0.12) {
        this.drawBushBlade(
          ctx,
          baseX + (h - 0.5) * 4 * scale,
          baseY,
          bladeLen,
          (h2 - 0.5) * 0.5,
          sway,
          width,
          h > 0.52 ? '#3e7335' : '#2e5d2e',
        );
      }
      // Sunlit front blade.
      if (h > 0.45) {
        this.drawBushBlade(
          ctx,
          baseX + (h2 - 0.5) * 5 * scale,
          baseY,
          bladeLen * 0.84,
          (h - 0.5) * 0.6,
          sway * 1.12,
          width * 0.7,
          h > 0.78 ? '#8fc25a' : '#73a44a',
        );
      }
      // Occasional fern frond.
      if (stalkIdx % 8 === 0 && h3 > 0.35) {
        this.drawFernFrond(
          ctx,
          baseX,
          baseY,
          bladeLen * 0.95,
          (h2 - 0.5) * 0.7,
          sway,
          scale,
        );
      }
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Tall 2.5D craggy cliff walls + jungle pine canopies
  // -------------------------------------------------------------------------

  private drawWall(ctx: CanvasRenderingContext2D, camera: Camera, zone: TerrainZone): void {
    if (zone.shape !== 'polygon' || zone.polygon.length < 3) return;
    const pts = screenPolygon(camera, zone.polygon);
    if (pts.length < 3) return;
    const scale = camera.scale;
    const scaleY = (camera as { scaleY?: number }).scaleY ?? camera.scale * 0.83;
    const centroid = polygonCentroid(pts);
    const WALL_LIFT_Y_U = 56;
    const liftPx = WALL_LIFT_Y_U * scale;
    const topPts = pts.map((p) => ({ x: p.x, y: p.y - liftPx }));
    const topCentroid = polygonCentroid(topPts);
    const edgeCount = pts.length;
    const laneWall =
      zone.id === 'wall_ne' ||
      zone.id === 'wall_nw' ||
      zone.id === 'wall_se' ||
      zone.id === 'wall_sw';

    // Outward normals for each base edge (screen space, Y-down).
    const edgeNormals: Vec2[] = [];
    for (let i = 0; i < edgeCount; i += 1) {
      const a = pts[i]!;
      const b = pts[(i + 1) % edgeCount]!;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      let nx = b.y - a.y;
      let ny = -(b.x - a.x);
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl;
      ny /= nl;
      if ((mx - centroid.x) * nx + (my - centroid.y) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      edgeNormals.push({ x: nx, y: ny });
    }

    // 1) Dark base silhouette under the cliff.
    tracePolygon(ctx, topPts);
    ctx.fillStyle = '#252a2b';
    ctx.fill();

    // 2) Vertical/sloped craggy cliff quads for south-facing edges.
    for (let i = 0; i < edgeCount; i += 1) {
      const normal = edgeNormals[i]!;
      if (normal.y <= -0.15) continue;
      const a = pts[i]!;
      const b = pts[(i + 1) % edgeCount]!;
      const ta = topPts[i]!;
      const tb = topPts[(i + 1) % edgeCount]!;
      const quadPath = (): void => {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(tb.x, tb.y);
        ctx.lineTo(ta.x, ta.y);
        ctx.closePath();
      };
      quadPath();
      const grad = ctx.createLinearGradient(0, Math.min(a.y, b.y), 0, Math.max(a.y, b.y));
      grad.addColorStop(0, '#5d5e57');
      grad.addColorStop(0.42, '#434642');
      grad.addColorStop(1, '#252a2b');
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.save();
      quadPath();
      ctx.clip();

      const edgeLen = Math.hypot(b.x - a.x, b.y - a.y);
      // Vertical rock-strata facet ribs (sunlit ribs / deep crevices).
      const ribCount = Math.max(2, Math.round(edgeLen / Math.max(6, 18 * scale)));
      for (let r = 1; r < ribCount; r += 1) {
        const f0 = r / ribCount;
        const f = Math.min(0.97, Math.max(0.03, f0 + (hash01(i * 19.1 + r * 7.3) - 0.5) * 0.1));
        const bx = a.x + (b.x - a.x) * f;
        const by = a.y + (b.y - a.y) * f;
        const tx = ta.x + (tb.x - ta.x) * f;
        const ty = ta.y + (tb.y - ta.y) * f;
        const jitter = (hash01(i * 3.7 + r * 11.9) - 0.5) * 9 * scale;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo((bx + tx) / 2 + jitter, (by + ty) / 2, tx, ty);
        ctx.strokeStyle =
          r % 3 === 0 ? 'rgba(110, 111, 102, 0.72)' : 'rgba(27, 32, 33, 0.74)';
        ctx.lineWidth = Math.max(1, (r % 3 === 0 ? 2.2 : 1.5) * Math.min(1.5, scale + 0.4));
        ctx.stroke();
      }

      // Horizontal ruined ashlar stone ledges on lane-facing walls.
      if (laneWall) {
        for (let course = 1; course <= 3; course += 1) {
          const frac = course / 4 + (hash01(i * 7.7 + course * 3.1) - 0.5) * 0.05;
          const f = Math.min(0.9, Math.max(0.12, frac));
          const sx = a.x + (ta.x - a.x) * f;
          const sy = a.y + (ta.y - a.y) * f;
          const ex = b.x + (tb.x - b.x) * f;
          const ey = b.y + (tb.y - b.y) * f;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.strokeStyle = 'rgba(20, 24, 25, 0.68)';
          ctx.lineWidth = Math.max(1.2, 2.2 * Math.min(1.5, scale + 0.4));
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(sx, sy - Math.max(1, 1.6 * scale));
          ctx.lineTo(ex, ey - Math.max(1, 1.6 * scale));
          ctx.strokeStyle = 'rgba(140, 136, 120, 0.36)';
          ctx.lineWidth = Math.max(1, 1.3 * Math.min(1.4, scale + 0.4));
          ctx.stroke();
          const blockCount = Math.max(2, Math.round(edgeLen / Math.max(12, 34 * scale)));
          for (let blk = 1; blk < blockCount; blk += 1) {
            const bf = blk / blockCount + (hash01(i * 13.3 + course * 5.9 + blk) - 0.5) * 0.08;
            const jx = sx + (ex - sx) * bf;
            const jy = sy + (ey - sy) * bf;
            const jointLen = Math.max(4, 10 * scale);
            ctx.beginPath();
            ctx.moveTo(jx, jy);
            ctx.lineTo(jx, jy + jointLen);
            ctx.strokeStyle = 'rgba(20, 24, 25, 0.5)';
            ctx.lineWidth = Math.max(1, 1.1 * scale);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    // 3) Beveled limestone rim on the elevated top cap.
    tracePolygon(ctx, topPts);
    const capGrad = ctx.createLinearGradient(
      topCentroid.x - 70 * scale,
      topCentroid.y - 70 * scale,
      topCentroid.x + 70 * scale,
      topCentroid.y + 70 * scale,
    );
    capGrad.addColorStop(0, '#6c6a5f');
    capGrad.addColorStop(0.55, '#5f5d53');
    capGrad.addColorStop(1, '#4e4c44');
    ctx.fillStyle = capGrad;
    ctx.fill();

    for (let i = 0; i < edgeCount; i += 1) {
      const a = topPts[i]!;
      const b = topPts[(i + 1) % edgeCount]!;
      const normal = edgeNormals[i]!;
      const nwLight = normal.x * -Math.SQRT1_2 + normal.y * -Math.SQRT1_2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      if (nwLight > 0.1) {
        ctx.strokeStyle = '#9e9b8d';
        ctx.lineWidth = Math.max(1.5, (1.7 + nwLight * 1.5) * Math.min(1.6, scale + 0.4));
      } else {
        ctx.strokeStyle = '#222522';
        ctx.lineWidth = Math.max(1.4, 2.1 * Math.min(1.5, scale + 0.4));
      }
      ctx.stroke();
    }

    // 4) Organic irregular mossy plateau (jagged 0.76-0.88 vertex inset).
    const mossPts: Vec2[] = [];
    const zoneSeed = zone.center.x * 0.013 + zone.center.y * 0.017;
    for (let i = 0; i < edgeCount; i += 1) {
      const p0 = topPts[i]!;
      const p1 = topPts[(i + 1) % edgeCount]!;
      const f0 = 0.82 + (hash01(zoneSeed + i * 3.1) - 0.5) * 0.12;
      mossPts.push({
        x: topCentroid.x + (p0.x - topCentroid.x) * f0,
        y: topCentroid.y + (p0.y - topCentroid.y) * f0,
      });
      const fm = 0.78 + (hash01(zoneSeed + i * 5.7 + 2.9) - 0.5) * 0.14;
      const mx = (p0.x + p1.x) / 2;
      const my = (p0.y + p1.y) / 2;
      mossPts.push({
        x: topCentroid.x + (mx - topCentroid.x) * fm,
        y: topCentroid.y + (my - topCentroid.y) * fm,
      });
    }
    tracePolygon(ctx, mossPts);
    const mossGrad = ctx.createLinearGradient(
      topCentroid.x - 60 * scale,
      topCentroid.y - 60 * scale,
      topCentroid.x + 60 * scale,
      topCentroid.y + 60 * scale,
    );
    mossGrad.addColorStop(0, '#3f5a31');
    mossGrad.addColorStop(0.55, '#35502b');
    mossGrad.addColorStop(1, '#2c4224');
    ctx.fillStyle = mossGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 44, 22, 0.2)';
    ctx.lineWidth = Math.max(1, 1.2 * scale);
    ctx.stroke();

    // 5) Top-of-wall evergreen pine & shrub clusters (strictly inside inset cap).
    const treeBounds = {
      minX: Math.min(...topPts.map((p) => p.x)),
      minY: Math.min(...topPts.map((p) => p.y)),
      maxX: Math.max(...topPts.map((p) => p.x)),
      maxY: Math.max(...topPts.map((p) => p.y)),
    };
    const treeCap = topPts.map((p) => ({
      x: topCentroid.x + (p.x - topCentroid.x) * 0.86,
      y: topCentroid.y + (p.y - topCentroid.y) * 0.86,
    }));
    const treeCountTarget = 3 + Math.floor(hash01(zoneSeed * 2.3 + 5.1) * 5);
    const placed: Array<{ x: number; y: number; r: number; seed: number }> = [];
    let attempts = 0;
    while (placed.length < treeCountTarget && attempts < 90) {
      attempts += 1;
      const hx = hash01(zoneSeed * 11.7 + attempts * 2.71);
      const hy = hash01(zoneSeed * 7.3 + attempts * 4.37);
      const x = treeBounds.minX + (treeBounds.maxX - treeBounds.minX) * hx;
      const y = treeBounds.minY + (treeBounds.maxY - treeBounds.minY) * hy;
      const r = (28 + hash01(zoneSeed + attempts * 1.93) * 24) * scale;
      const samples = [
        { x, y },
        { x: x + r * 0.55, y },
        { x: x - r * 0.55, y },
        { x, y: y - r * 0.45 },
        { x, y: y + r * 0.45 },
      ];
      if (!samples.every((sp) => pointInPolygon(sp, treeCap))) continue;
      if (placed.some((q) => Math.hypot(q.x - x, q.y - y) < (q.r + r) * 0.45)) continue;
      placed.push({ x, y, r, seed: hash01(zoneSeed + attempts * 9.1) });
    }
    if (placed.length < 3) {
      for (let k = placed.length; k < 3; k += 1) {
        const a = (k / 3) * TAU + zoneSeed;
        const rr = k === 0 ? 0 : 1;
        placed.push({
          x: topCentroid.x + Math.cos(a) * scale * 22 * rr,
          y: topCentroid.y + Math.sin(a) * scaleY * 14 * rr,
          r: (30 + k * 4) * scale,
          seed: hash01(zoneSeed + k * 3.3),
        });
      }
    }
    placed.sort((a, bTree) => a.y - bTree.y);
    for (const tree of placed) {
      const tr = tree.r;
      // Shadow layer.
      ctx.fillStyle = '#1a3122';
      for (let l = 0; l < 4; l += 1) {
        const a = (l / 4) * TAU + tree.seed * 4.1;
        ctx.beginPath();
        ctx.arc(
          tree.x + Math.cos(a) * tr * 0.3 + tr * 0.12,
          tree.y + Math.sin(a) * tr * 0.24 + tr * 0.12 + 3 * scale,
          tr * (0.54 - l * 0.03),
          0,
          TAU,
        );
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(tree.x + 2 * scale, tree.y + 4 * scale, tr * 0.72, 0, TAU);
      ctx.fill();

      // Mid evergreen bough mass.
      ctx.fillStyle = '#27462d';
      ctx.beginPath();
      ctx.arc(tree.x - tr * 0.08, tree.y - tr * 0.14, tr * 0.66, 0, TAU);
      ctx.fill();
      for (let l = 0; l < 3; l += 1) {
        const a = (l / 3) * TAU + tree.seed * 2.7 + 0.5;
        ctx.beginPath();
        ctx.arc(
          tree.x + Math.cos(a) * tr * 0.34 - tr * 0.06,
          tree.y + Math.sin(a) * tr * 0.28 - tr * 0.16,
          tr * 0.42,
          0,
          TAU,
        );
        ctx.fill();
      }

      // NW sunlit boughs.
      ctx.fillStyle = '#3e6339';
      for (let l = 0; l < 3; l += 1) {
        const a = Math.PI * 1.1 + l * 0.7 + tree.seed;
        ctx.beginPath();
        ctx.arc(
          tree.x - tr * 0.16 + Math.cos(a) * tr * 0.3,
          tree.y - tr * 0.2 + Math.sin(a) * tr * 0.24,
          tr * (0.28 - l * 0.04),
          0,
          TAU,
        );
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(tree.x - tr * 0.3, tree.y - tr * 0.34, tr * 0.17, 0, TAU);
      ctx.fillStyle = 'rgba(118, 154, 92, 0.55)';
      ctx.fill();
    }
  }

  // -------------------------------------------------------------------------
  // Chunky 2.5D carved stone brazier shrines
  // -------------------------------------------------------------------------

  private drawBraziers(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    frame: RenderFrameInfo,
    vis: WorldRect,
  ): void {
    const scale = camera.scale;
    const scaleY = (camera as { scaleY?: number }).scaleY ?? camera.scale * 0.83;
    const timeSec = frame.timeMs / 1000;
    const DAIS_TOP_LIFT_U = 30;

    for (const anchor of BRAZIER_ANCHORS) {
      if (!circleTouchesRect(anchor.pos.x, anchor.pos.y, 185, vis)) continue;
      const p = camera.worldToScreen(anchor.pos);
      const phase = hash01(anchor.pos.x * 0.013 + anchor.pos.y * 0.017) * TAU;

      // Warm isometric elliptical radial light wash on the ground.
      const washR = 145 * scale;
      const fa =
        0.16 +
        0.03 * Math.sin(timeSec * 7.3 + phase) +
        0.015 * Math.sin(timeSec * 13.1 + phase * 1.7);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1, scaleY / scale);
      const pool = ctx.createRadialGradient(0, 0, 2, 0, 0, washR);
      pool.addColorStop(0, `rgba(255, 145, 42, ${fa})`);
      pool.addColorStop(0.45, `rgba(255, 120, 30, ${fa * 0.48})`);
      pool.addColorStop(1, 'rgba(255, 110, 20, 0)');
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.arc(0, 0, washR, 0, TAU);
      ctx.fill();
      ctx.restore();

      // Project lane-diagonal (45°) ground-local coordinates to screen.
      const proj = (lx: number, ly: number, liftU: number): Vec2 => {
        const wx = lx * LANE_UX + ly * LANE_NX;
        const wy = lx * LANE_UY + ly * LANE_NY;
        return {
          x: p.x + wx * scale,
          y: p.y + wy * scaleY - liftU * scale,
        };
      };
      const chamferRect = (
        halfW: number,
        halfD: number,
        chamfer: number,
      ): Array<[number, number]> => [
        [-halfW + chamfer, -halfD],
        [halfW - chamfer, -halfD],
        [halfW, -halfD + chamfer],
        [halfW, halfD - chamfer],
        [halfW - chamfer, halfD],
        [-halfW + chamfer, halfD],
        [-halfW, halfD - chamfer],
        [-halfW, -halfD + chamfer],
      ];

      const drawTier = (
        halfW: number,
        halfD: number,
        chamfer: number,
        baseLift: number,
        topLift: number,
      ): void => {
        const shape = chamferRect(halfW, halfD, chamfer);
        const base = shape.map(([lx, ly]) => proj(lx, ly, baseLift));
        const top = shape.map(([lx, ly]) => proj(lx, ly, topLift));
        const baseCentroid = polygonCentroid(base);
        // Extruded camera-facing riser faces.
        for (let i = 0; i < base.length; i += 1) {
          const j = (i + 1) % base.length;
          const a = base[i]!;
          const b = base[j]!;
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          let nx = b.y - a.y;
          let ny = -(b.x - a.x);
          const nl = Math.hypot(nx, ny) || 1;
          nx /= nl;
          ny /= nl;
          if ((mx - baseCentroid.x) * nx + (my - baseCentroid.y) * ny < 0) {
            nx = -nx;
            ny = -ny;
          }
          if (ny <= -0.08) continue;
          const ta = top[i]!;
          const tb = top[j]!;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.lineTo(tb.x, tb.y);
          ctx.lineTo(ta.x, ta.y);
          ctx.closePath();
          const sideGrad = ctx.createLinearGradient(a.x, a.y, ta.x, ta.y);
          sideGrad.addColorStop(0, '#3a3a35');
          sideGrad.addColorStop(0.6, '#45453f');
          sideGrad.addColorStop(1, '#4f4f47');
          ctx.fillStyle = sideGrad;
          ctx.fill();
          ctx.strokeStyle = '#23221d';
          ctx.lineWidth = Math.max(1, 1.1 * scale);
          ctx.stroke();
        }
        // NW-lit carved stone top face.
        tracePolygon(ctx, top);
        const topGrad = ctx.createLinearGradient(
          top[0]!.x,
          top[0]!.y,
          top[4]!.x,
          top[4]!.y,
        );
        topGrad.addColorStop(0, '#a5a091');
        topGrad.addColorStop(0.45, '#8c887b');
        topGrad.addColorStop(1, '#66635a');
        ctx.fillStyle = topGrad;
        ctx.fill();
        ctx.strokeStyle = '#23221d';
        ctx.lineWidth = Math.max(1.2, 1.5 * scale);
        ctx.stroke();
      };

      // Soft contact shadow under the dais base.
      ctx.save();
      ctx.translate(p.x + 3 * scale, p.y + 4 * scaleY);
      ctx.rotate(-Math.PI / 4);
      ctx.beginPath();
      ctx.ellipse(0, 0, 44 * scale, 32 * scaleY, 0, 0, TAU);
      ctx.fillStyle = 'rgba(8, 12, 12, 0.34)';
      ctx.fill();
      ctx.restore();

      // 2-tier chamfered carved stone dais (78 x 58 u base, 30 u rise).
      drawTier(39, 29, 9, 0, 13);
      drawTier(31, 22, 8, 13, DAIS_TOP_LIFT_U);

      // Carved corner stone bosses on the upper tier.
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        const bp = proj(sx * 23, sy * 15, DAIS_TOP_LIFT_U);
        ctx.beginPath();
        ctx.ellipse(bp.x, bp.y + 1.5 * scale, 7 * scale, 4.2 * scaleY, 0, 0, TAU);
        ctx.fillStyle = '#3c3c36';
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(bp.x, bp.y - 1.5 * scale, 6 * scale, 3.6 * scaleY, 0, 0, TAU);
        ctx.fillStyle = '#9a9585';
        ctx.fill();
        ctx.strokeStyle = '#23221d';
        ctx.lineWidth = Math.max(0.8, 1 * scale);
        ctx.stroke();
      }

      // Dark recessed bronze fire bowl.
      const bowl = proj(0, 0, DAIS_TOP_LIFT_U);
      ctx.beginPath();
      ctx.ellipse(bowl.x, bowl.y, 18 * scale, 12 * scaleY, 0, 0, TAU);
      ctx.fillStyle = '#7a5a34';
      ctx.fill();
      ctx.strokeStyle = '#23221d';
      ctx.lineWidth = Math.max(1, 1.4 * scale);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(bowl.x, bowl.y - 1.5 * scale, 14.5 * scale, 9 * scaleY, 0, 0, TAU);
      const bowlGrad = ctx.createRadialGradient(
        bowl.x,
        bowl.y - 2 * scale,
        1,
        bowl.x,
        bowl.y,
        15 * scale,
      );
      bowlGrad.addColorStop(0, '#d97706');
      bowlGrad.addColorStop(0.3, '#5a3318');
      bowlGrad.addColorStop(0.68, '#36281c');
      bowlGrad.addColorStop(1, '#1b1410');
      ctx.fillStyle = bowlGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(190, 150, 90, 0.5)';
      ctx.lineWidth = Math.max(0.8, 1.2 * scale);
      ctx.stroke();

      // Compact dancing flame: #ea580c -> #f59e0b -> #fef08a (height 38 u).
      const baseY = bowl.y - 2 * scale;
      const layers: Array<{
        color: string;
        h: number;
        w: number;
        swayAmp: number;
        phaseOff: number;
        tongues: number[];
      }> = [
        { color: '#ea580c', h: 38, w: 10.5, swayAmp: 5.5, phaseOff: 0, tongues: [-0.8, 0, 0.8] },
        { color: '#f59e0b', h: 27, w: 7.2, swayAmp: 4, phaseOff: 0.6, tongues: [-0.55, 0.55] },
        { color: '#fef08a', h: 16, w: 4, swayAmp: 2.6, phaseOff: 1.1, tongues: [0] },
      ];
      ctx.save();
      for (const layer of layers) {
        const h =
          layer.h * scale * (0.9 + 0.1 * Math.sin(timeSec * 8.5 + phase + layer.phaseOff));
        const w = layer.w * scale;
        const sway =
          Math.sin(timeSec * 6.4 + phase * 1.3 + layer.phaseOff) * layer.swayAmp * scale +
          Math.sin(timeSec * 11.7 + layer.phaseOff * 2) * 1.8 * scale;
        for (const tk of layer.tongues) {
          const tx = bowl.x + tk * w * 0.85;
          const th = h * (tk === 0 ? 1 : 0.62);
          const tw = w * (tk === 0 ? 1 : 0.72);
          const tsway =
            sway + tk * 4 * scale * Math.sin(timeSec * 7.8 + tk * 2.2 + phase);
          ctx.beginPath();
          ctx.moveTo(tx - tw, baseY);
          ctx.bezierCurveTo(
            tx - tw * 1.05,
            baseY - th * 0.42,
            tx + tsway * 0.4 - tw * 0.35,
            baseY - th * 0.74,
            tx + tsway,
            baseY - th,
          );
          ctx.bezierCurveTo(
            tx + tsway * 0.4 + tw * 0.35,
            baseY - th * 0.74,
            tx + tw * 1.05,
            baseY - th * 0.42,
            tx + tw,
            baseY,
          );
          ctx.quadraticCurveTo(tx, baseY + tw * 0.55, tx - tw, baseY);
          ctx.closePath();
          if (layer.phaseOff === 0) {
            ctx.save();
            ctx.shadowColor = 'rgba(255, 120, 30, 0.7)';
            ctx.shadowBlur = 10 * scale;
            ctx.fillStyle = layer.color;
            ctx.fill();
            ctx.restore();
          } else {
            ctx.fillStyle = layer.color;
            ctx.fill();
          }
        }
      }

      // Small hot core glow.
      const core = ctx.createRadialGradient(
        bowl.x,
        baseY - 4 * scale,
        1,
        bowl.x,
        baseY - 6 * scale,
        16 * scale,
      );
      core.addColorStop(0, 'rgba(255, 248, 200, 0.8)');
      core.addColorStop(0.4, 'rgba(253, 200, 90, 0.3)');
      core.addColorStop(1, 'rgba(253, 160, 60, 0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(bowl.x, baseY - 6 * scale, 16 * scale, 0, TAU);
      ctx.fill();

      // 3 looping rising ember sparks driven purely by frame.timeMs.
      for (let e = 0; e < 3; e += 1) {
        const cycle =
          (((frame.timeMs / 1000) * (0.55 + e * 0.07) + e / 3 + phase / TAU) % 1 + 1) % 1;
        const rise = (14 + cycle * 60) * scale;
        const drift = Math.sin(cycle * 9 + e * 2.1 + phase) * (6 + e * 1.6) * scale;
        const ex = bowl.x + drift + (e - 1) * 3.5 * scale;
        const ey = baseY - 8 * scale - rise;
        const alpha = cycle < 0.12 ? cycle / 0.12 : Math.max(0, 1 - (cycle - 0.12) / 0.88);
        const er = (2.2 - cycle * 1.1) * scale;
        ctx.save();
        ctx.globalAlpha = alpha * 0.95;
        ctx.beginPath();
        ctx.arc(ex, ey, Math.max(0.7, er), 0, TAU);
        ctx.fillStyle = '#ffc857';
        ctx.shadowColor = 'rgba(255, 150, 50, 0.9)';
        ctx.shadowBlur = 7 * scale;
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  // -------------------------------------------------------------------------
  // Blue & Red T1 turrets + exact 838.4 u attack range rings
  // -------------------------------------------------------------------------

  private drawTurret(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    zone: TerrainZone,
    state: SimState,
    frame: RenderFrameInfo,
  ): void {
    const scale = camera.scale;
    const scaleY = (camera as { scaleY?: number }).scaleY ?? camera.scale * 0.83;
    const c = camera.worldToScreen(zone.center);
    const radiusU = zone.radius ?? 88.4;
    const r = radiusU * scale;
    const ry = radiusU * scaleY;
    const isBlue = zone.id.includes('blue');
    const timeMs = frame.timeMs;
    const showRanges =
      (frame as RenderFrameInfo & { showTurretRanges?: boolean }).showTurretRanges ?? true;
    const qDist = distance(state.qiyana.pos, zone.center);
    const cursorDist = distance(state.cursor, zone.center);
    const showRing = showRanges || qDist <= 1050 || cursorDist <= 1050;

    const ringRx = TURRET_RING_RADIUS * scale;
    const ringRy = TURRET_RING_RADIUS * scaleY;
    const margin = 48;
    const ringVisible =
      c.x + ringRx > -margin &&
      c.x - ringRx < camera.width + margin &&
      c.y + ringRy > -margin &&
      c.y - ringRy < camera.height + margin;
    if (!ringVisible) return;

    let aggro = false;
    if (!isBlue) {
      const redZone = state.terrain.find((z) => z.id === 'turret_red');
      if (redZone) {
        aggro = distance(state.qiyana.pos, redZone.center) <= TURRET_AGGRO_CENTER_DIST;
      }
    }

    // Exact 838.4 u elliptical attack range ring.
    if (showRing) {
      const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.006);
      ctx.save();
      if (isBlue) {
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, ringRx, ringRy, 0, 0, TAU);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.035)';
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, ringRx, ringRy, 0, 0, TAU);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.30)';
        ctx.lineWidth = Math.max(1.4, 2 * Math.min(1.4, scale + 0.2));
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, ringRx - 6 * scale, ringRy - 6 * scaleY, 0, 0, TAU);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      } else if (aggro) {
        const washA = 0.08 + 0.03 * pulse;
        // Radial crimson aggro wash on the ground plane.
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(1, ringRy / ringRx);
        const wash = ctx.createRadialGradient(0, 0, 4, 0, 0, ringRx);
        wash.addColorStop(0, `rgba(239, 68, 68, ${washA * 0.6})`);
        wash.addColorStop(0.72, `rgba(239, 68, 68, ${washA})`);
        wash.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = wash;
        ctx.beginPath();
        ctx.arc(0, 0, ringRx, 0, TAU);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, ringRx, ringRy, 0, 0, TAU);
        ctx.shadowColor = 'rgba(239, 68, 68, 0.85)';
        ctx.shadowBlur = 14;
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.55 + 0.17 * pulse})`;
        ctx.lineWidth = Math.max(2.2, 3.2 * Math.min(1.4, scale + 0.3));
        ctx.stroke();
        ctx.restore();
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, ringRx - 8 * scale, ringRy - 8 * scaleY, 0, 0, TAU);
        ctx.strokeStyle = `rgba(248, 113, 113, ${0.22 + 0.18 * pulse})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, ringRx, ringRy, 0, 0, TAU);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.04)';
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, ringRx, ringRy, 0, 0, TAU);
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.34)';
        ctx.lineWidth = Math.max(1.4, 2 * Math.min(1.4, scale + 0.2));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Tall-spire culling: allow bases near the bottom edge while the spire rises -Y.
    if (
      c.x < -180 * scale ||
      c.x > camera.width + 180 * scale ||
      c.y - 340 * scale >= camera.height ||
      c.y + 120 * scale <= 0
    ) {
      return;
    }

    const hovered = frame.hover.zone?.id === zone.id;
    const guided = frame.guided.targetZone?.id === zone.id;
    const accentRgb: Rgb = isBlue ? [56, 189, 248] : [239, 68, 68];
    const gold = isBlue ? '#c8a85a' : '#8a6a3a';
    const pulse = 0.82 + 0.18 * Math.sin(timeMs * 0.0045 + (isBlue ? 0 : 1.7));

    ctx.save();
    ctx.translate(c.x, c.y);

    // 1) Cast diagonal shadow ellipse.
    ctx.beginPath();
    ctx.ellipse(28 * scale, 18 * scaleY, 140 * scale, 78 * scaleY, 0.35, 0, TAU);
    ctx.fillStyle = 'rgba(10, 16, 22, 0.42)';
    ctx.fill();

    // 2) Elliptical 2-tier carved stone pedestal (r = 88.4 u).
    // Lower tier skirt.
    ctx.beginPath();
    ctx.ellipse(0, 8 * scale, r, ry, 0, 0, TAU);
    ctx.fillStyle = '#2f2d27';
    ctx.fill();
    // Lower tier top.
    const baseGrad = ctx.createRadialGradient(-r * 0.38, -ry * 0.42, r * 0.1, 0, 0, r);
    baseGrad.addColorStop(0, '#969182');
    baseGrad.addColorStop(0.52, '#5a564c');
    baseGrad.addColorStop(1, '#2f2d27');
    ctx.beginPath();
    ctx.ellipse(0, 0, r, ry, 0, 0, TAU);
    ctx.fillStyle = baseGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 18, 14, 0.8)';
    ctx.lineWidth = Math.max(1.4, 2.4 * scale);
    ctx.stroke();

    // Upper tier.
    ctx.beginPath();
    ctx.ellipse(0, -6 * scale, r * 0.84, ry * 0.84, 0, 0, TAU);
    ctx.fillStyle = '#3a3832';
    ctx.fill();
    const upperGrad = ctx.createRadialGradient(
      -r * 0.3,
      -6 * scale - ry * 0.32,
      r * 0.08,
      0,
      -10 * scale,
      r * 0.86,
    );
    upperGrad.addColorStop(0, '#a19c8e');
    upperGrad.addColorStop(0.5, '#716d60');
    upperGrad.addColorStop(1, '#35332d');
    ctx.beginPath();
    ctx.ellipse(0, -10 * scale, r * 0.82, ry * 0.82, 0, 0, TAU);
    ctx.fillStyle = upperGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(22, 20, 16, 0.78)';
    ctx.lineWidth = Math.max(1.2, 2 * scale);
    ctx.stroke();

    // Glowing inlaid team energy seams.
    const seamPulse = 0.55 + 0.45 * Math.sin(timeMs * 0.004 + (isBlue ? 0 : 1.4));
    for (const seamScale of [0.74, 0.58]) {
      ctx.beginPath();
      ctx.ellipse(0, -8 * scale, r * seamScale, ry * seamScale, 0, 0, TAU);
      ctx.strokeStyle = isBlue
        ? `rgba(56, 189, 248, ${0.35 + 0.3 * seamPulse})`
        : `rgba(239, 68, 68, ${0.35 + 0.3 * seamPulse})`;
      ctx.lineWidth = Math.max(1, 1.6 * scale);
      ctx.stroke();
    }

    // 3) Towering tapered fluted stone column (205 u rise).
    const baseHalfW = 50 * scale;
    const topHalfW = 34 * scale;
    const colHeight = 205 * scale;
    const colBaseY = -10 * scale;
    const colTopY = colBaseY - colHeight;
    const colPath = (): void => {
      ctx.beginPath();
      ctx.moveTo(-baseHalfW, colBaseY);
      ctx.lineTo(baseHalfW, colBaseY);
      ctx.lineTo(topHalfW, colTopY);
      ctx.lineTo(-topHalfW, colTopY);
      ctx.closePath();
    };
    colPath();
    const colGrad = ctx.createLinearGradient(-baseHalfW, 0, baseHalfW, 0);
    colGrad.addColorStop(0, '#a19c8e');
    colGrad.addColorStop(0.34, '#8a8679');
    colGrad.addColorStop(0.55, '#6f6c62');
    colGrad.addColorStop(0.8, '#514f47');
    colGrad.addColorStop(1, '#3c3b36');
    ctx.fillStyle = colGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(18, 16, 13, 0.85)';
    ctx.lineWidth = Math.max(1.2, 2 * scale);
    ctx.stroke();

    // Fluted stone facets.
    const fluteCount = 5;
    for (let i = 1; i < fluteCount; i += 1) {
      const f = i / fluteCount;
      const xb = -baseHalfW + baseHalfW * 2 * f;
      const xt = -topHalfW + topHalfW * 2 * f;
      ctx.beginPath();
      ctx.moveTo(xb, colBaseY);
      ctx.lineTo(xt, colTopY);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(30, 29, 25, 0.5)' : 'rgba(200, 194, 174, 0.2)';
      ctx.lineWidth = Math.max(1, (i % 2 === 0 ? 1.6 : 1.2) * scale);
      ctx.stroke();
    }

    // Ornate bronze/gold armor collar bands.
    for (const bandFrac of [0.2, 0.62]) {
      const by = colBaseY + (colTopY - colBaseY) * bandFrac;
      const halfWAt = baseHalfW + (topHalfW - baseHalfW) * bandFrac;
      ctx.beginPath();
      ctx.ellipse(0, by, halfWAt * 1.08, 9 * scale, 0, Math.PI, TAU);
      ctx.fillStyle = '#b89758';
      ctx.fill();
      ctx.strokeStyle = '#3a2d17';
      ctx.lineWidth = Math.max(1, 1.4 * scale);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, by, halfWAt * 1.08, 9 * scale, 0, 0, Math.PI);
      ctx.fillStyle = '#8a6f3e';
      ctx.fill();
      ctx.stroke();
    }

    // Vertical hanging team banner cloth.
    const bannerTop = colBaseY - 58 * scale;
    const bannerW = 26 * scale;
    const bannerH = 92 * scale;
    ctx.beginPath();
    ctx.moveTo(-bannerW / 2, bannerTop);
    ctx.lineTo(bannerW / 2, bannerTop);
    ctx.lineTo(bannerW / 2, bannerTop + bannerH);
    ctx.lineTo(0, bannerTop + bannerH - 10 * scale);
    ctx.lineTo(-bannerW / 2, bannerTop + bannerH);
    ctx.closePath();
    const bannerGrad = ctx.createLinearGradient(0, bannerTop, 0, bannerTop + bannerH);
    if (isBlue) {
      bannerGrad.addColorStop(0, '#1d4ed8');
      bannerGrad.addColorStop(0.55, '#2563eb');
      bannerGrad.addColorStop(1, '#38bdf8');
    } else {
      bannerGrad.addColorStop(0, '#991b1b');
      bannerGrad.addColorStop(0.55, '#b91c1c');
      bannerGrad.addColorStop(1, '#dc2626');
    }
    ctx.fillStyle = bannerGrad;
    ctx.fill();
    ctx.strokeStyle = gold;
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.stroke();
    // Banner gold emblem glyph.
    ctx.beginPath();
    ctx.moveTo(0, bannerTop + bannerH * 0.22);
    ctx.lineTo(0, bannerTop + bannerH * 0.72);
    ctx.moveTo(-bannerW * 0.26, bannerTop + bannerH * 0.42);
    ctx.lineTo(bannerW * 0.26, bannerTop + bannerH * 0.42);
    ctx.strokeStyle = '#e6d6a0';
    ctx.lineWidth = Math.max(1.2, 2.2 * scale);
    ctx.stroke();

    // Center bronze/gold crest shield.
    const crestY = colBaseY - 66 * scale;
    ctx.beginPath();
    ctx.moveTo(0, crestY - 18 * scale);
    ctx.lineTo(14 * scale, crestY - 10 * scale);
    ctx.lineTo(12 * scale, crestY + 8 * scale);
    ctx.lineTo(0, crestY + 20 * scale);
    ctx.lineTo(-12 * scale, crestY + 8 * scale);
    ctx.lineTo(-14 * scale, crestY - 10 * scale);
    ctx.closePath();
    const crestGrad = ctx.createLinearGradient(
      -14 * scale,
      crestY - 18 * scale,
      14 * scale,
      crestY + 20 * scale,
    );
    crestGrad.addColorStop(0, '#d8ba74');
    crestGrad.addColorStop(0.5, '#b89758');
    crestGrad.addColorStop(1, '#7a6031');
    ctx.fillStyle = crestGrad;
    ctx.fill();
    ctx.strokeStyle = '#3a2d17';
    ctx.lineWidth = Math.max(1, 1.6 * scale);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, crestY, 4 * scale, 0, TAU);
    ctx.fillStyle = isBlue ? '#38bdf8' : '#ef4444';
    ctx.fill();

    // 4) Upper stone bastion shoulders cradling the levitating crystal.
    const shoulderTopY = -238 * scale;
    const shoulderBotY = -188 * scale;
    const shoulderHalfW = 48 * scale;
    ctx.beginPath();
    ctx.moveTo(-shoulderHalfW * 0.7, shoulderBotY);
    ctx.lineTo(shoulderHalfW * 0.7, shoulderBotY);
    ctx.lineTo(shoulderHalfW, shoulderBotY - 14 * scale);
    ctx.lineTo(shoulderHalfW * 0.82, shoulderTopY + 18 * scale);
    ctx.lineTo(-shoulderHalfW * 0.82, shoulderTopY + 18 * scale);
    ctx.lineTo(-shoulderHalfW, shoulderBotY - 14 * scale);
    ctx.closePath();
    const shoulderGrad = ctx.createLinearGradient(-shoulderHalfW, 0, shoulderHalfW, 0);
    shoulderGrad.addColorStop(0, '#a19c8e');
    shoulderGrad.addColorStop(0.5, '#6f6c62');
    shoulderGrad.addColorStop(1, '#3c3b36');
    ctx.fillStyle = shoulderGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(18, 16, 13, 0.85)';
    ctx.lineWidth = Math.max(1.2, 2 * scale);
    ctx.stroke();

    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * shoulderHalfW * 0.5, shoulderBotY - 4 * scale);
      ctx.lineTo(side * shoulderHalfW, shoulderBotY - 8 * scale);
      ctx.lineTo(side * shoulderHalfW * 0.95, shoulderTopY + 22 * scale);
      ctx.lineTo(side * shoulderHalfW * 0.58, shoulderTopY + 12 * scale);
      ctx.lineTo(side * shoulderHalfW * 0.36, shoulderBotY - 24 * scale);
      ctx.closePath();
      const sg = ctx.createLinearGradient(0, shoulderBotY, 0, shoulderTopY);
      sg.addColorStop(0, '#7b776b');
      sg.addColorStop(0.5, '#5f5c53');
      sg.addColorStop(1, '#393834');
      ctx.fillStyle = sg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(18, 16, 13, 0.8)';
      ctx.lineWidth = Math.max(1, 1.6 * scale);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(side * shoulderHalfW * 0.55, shoulderBotY - 8 * scale);
      ctx.lineTo(side * shoulderHalfW * 0.95, shoulderBotY - 10 * scale);
      ctx.strokeStyle = gold;
      ctx.lineWidth = Math.max(1, 1.6 * scale);
      ctx.stroke();
    }

    // 5) Levitating pulsing faceted arcane crystal (y = -242..-292 u).
    const crystalTopY = -292 * scale;
    const crystalBotY = -242 * scale;
    const crystalCy = (crystalTopY + crystalBotY) / 2;
    const crystalHalfW = 24 * scale;
    const glowR = 78 * scale * (0.9 + 0.14 * pulse);
    const halo = ctx.createRadialGradient(0, crystalCy, 2, 0, crystalCy, glowR);
    halo.addColorStop(
      0,
      isBlue
        ? `rgba(125, 211, 252, ${0.44 * pulse})`
        : `rgba(248, 113, 113, ${0.44 * pulse})`,
    );
    halo.addColorStop(
      0.45,
      isBlue
        ? `rgba(56, 189, 248, ${0.2 * pulse})`
        : `rgba(239, 68, 68, ${0.22 * pulse})`,
    );
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, crystalCy, glowR, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.shadowColor = isBlue
      ? 'rgba(56, 189, 248, 0.9)'
      : `rgba(239, 68, 68, ${aggro ? 0.95 : 0.85})`;
    ctx.shadowBlur = (18 + 6 * pulse) * scale;
    ctx.beginPath();
    ctx.moveTo(0, crystalTopY);
    ctx.lineTo(crystalHalfW, crystalCy - 6 * scale);
    ctx.lineTo(crystalHalfW * 0.62, crystalBotY);
    ctx.lineTo(-crystalHalfW * 0.62, crystalBotY);
    ctx.lineTo(-crystalHalfW, crystalCy - 6 * scale);
    ctx.closePath();
    const crystalGrad = ctx.createLinearGradient(
      -crystalHalfW,
      crystalTopY,
      crystalHalfW,
      crystalBotY,
    );
    if (isBlue) {
      crystalGrad.addColorStop(0, '#e0f2fe');
      crystalGrad.addColorStop(0.35, '#7dd3fc');
      crystalGrad.addColorStop(0.72, '#38bdf8');
      crystalGrad.addColorStop(1, '#0284c7');
    } else {
      crystalGrad.addColorStop(0, '#fee2e2');
      crystalGrad.addColorStop(0.35, '#fca5a5');
      crystalGrad.addColorStop(0.72, '#ef4444');
      crystalGrad.addColorStop(1, '#991b1b');
    }
    ctx.fillStyle = crystalGrad;
    ctx.fill();
    ctx.restore();

    // Facet creases + white-hot glint.
    ctx.beginPath();
    ctx.moveTo(0, crystalTopY);
    ctx.lineTo(0, crystalBotY);
    ctx.moveTo(0, crystalCy - 6 * scale);
    ctx.lineTo(crystalHalfW, crystalCy - 6 * scale);
    ctx.moveTo(0, crystalCy - 6 * scale);
    ctx.lineTo(-crystalHalfW, crystalCy - 6 * scale);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = Math.max(1, 1.2 * scale);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, crystalTopY + 8 * scale);
    ctx.lineTo(crystalHalfW * 0.42, crystalCy - 8 * scale);
    ctx.lineTo(0, crystalCy + 6 * scale);
    ctx.lineTo(-crystalHalfW * 0.42, crystalCy - 8 * scale);
    ctx.closePath();
    ctx.fillStyle = `rgba(255, 255, 255, ${0.45 + 0.3 * pulse})`;
    ctx.fill();

    ctx.restore(); // end translate

    // 6) Decorative League Turret HP bar floating above the spire.
    const barW = 96;
    const barH = 9;
    const barX = Math.round(c.x - barW / 2);
    const barY = Math.round(c.y - 318 * scale);
    ctx.save();
    ctx.fillStyle = '#0b0f14';
    ctx.fillRect(barX - 1.5, barY - 1.5, barW + 3, barH + 3);
    ctx.fillStyle = isBlue ? '#38bdf8' : '#dc2626';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(barX, barY, barW, 2);
    ctx.fillStyle = 'rgba(8, 11, 16, 0.9)';
    for (let i = 1; i < 5; i += 1) {
      const tx = Math.round(barX + (barW * i) / 5);
      ctx.fillRect(tx - 0.75, barY, 1.5, barH);
    }
    ctx.strokeStyle = '#8a7346';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(barX - 0.75, barY - 0.75, barW + 1.5, barH + 1.5);
    ctx.restore();

    // Hover / guided emphasis ring.
    if (hovered || guided) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(
        c.x,
        c.y,
        r + Math.max(4, 6 * scale),
        ry + Math.max(3, 5 * scaleY),
        0,
        0,
        TAU,
      );
      ctx.strokeStyle = hovered ? '#f59e0b' : `rgb(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]})`;
      ctx.lineWidth = hovered ? 2.6 : 2;
      if (hovered) {
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 10;
      }
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.font = '700 9px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isBlue ? 'rgba(125, 211, 252, 0.85)' : 'rgba(252, 165, 165, 0.85)';
      ctx.fillText(isBlue ? 'BLUE T1' : 'RED T1', c.x, c.y + ry + 14);
      ctx.restore();
    }
  }

  // -------------------------------------------------------------------------
  // Guided terrain pulse + cursor hover outline
  // -------------------------------------------------------------------------

  private drawGuidedPulse(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    if (state.mode !== 'guided') return;
    if (state.status !== 'running' && state.status !== 'idle') return;
    const zone = frame.guided.targetZone;
    if (!zone) return;

    const rgb = elementRgb(zone.element);
    const pulse = 0.5 + 0.5 * Math.sin(frame.timeMs * 0.0056);
    const timeSec = frame.timeMs / 1000;

    ctx.save();
    traceZone(ctx, camera, zone);
    ctx.fillStyle = rgba(rgb, 0.07 + 0.1 * pulse);
    ctx.fill();

    ctx.save();
    ctx.shadowColor = rgba(rgb, 0.9);
    ctx.shadowBlur = 10 + 8 * pulse;
    traceZone(ctx, camera, zone);
    ctx.strokeStyle = rgba(rgb, 0.72 + 0.28 * pulse);
    ctx.lineWidth = 2.4 + 1.4 * pulse;
    ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = -timeSec * 34;
    ctx.stroke();
    ctx.restore();

    // Soft expanding echo outline.
    if (zone.shape === 'circle') {
      const c = camera.worldToScreen(zone.center);
      const scaleY = (camera as { scaleY?: number }).scaleY ?? camera.scale * 0.83;
      const k = 1.06 + 0.1 * pulse;
      const rx = (zone.radius ?? 0) * camera.scale * k;
      const ry = (zone.radius ?? 0) * scaleY * k;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, rx, ry, 0, 0, TAU);
      ctx.strokeStyle = rgba(rgb, 0.34 * (1 - pulse) + 0.1);
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else {
      const center = camera.worldToScreen(zone.center);
      const pts = screenPolygon(camera, zone.polygon);
      const k = 1.05 + 0.08 * pulse;
      const echo = pts.map((p) => ({
        x: center.x + (p.x - center.x) * k,
        y: center.y + (p.y - center.y) * k,
      }));
      tracePolygon(ctx, echo);
      ctx.strokeStyle = rgba(rgb, 0.3 * (1 - pulse) + 0.08);
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    // "NEXT" coaching pill at the zone center.
    const center = camera.worldToScreen(zone.center);
    let label = `NEXT: ${zone.element.toUpperCase()}`;
    if (state.drill?.id === 1 && frame.guided.promptIndex !== null && frame.guided.targetElement) {
      label = `PROMPT ${frame.guided.promptIndex}/${frame.guided.promptTotal ?? 9}: FLICK ${frame.guided.targetElement.toUpperCase()} + W`;
    } else if (frame.guided.activeStep) {
      const action =
        frame.guided.activeStep.action === 'FLICK' ? 'FLICK' : frame.guided.activeStep.action;
      label = `NEXT: ${action} → ${zone.element.toUpperCase()}`;
    }
    const tx = Math.max(70, Math.min(camera.width - 70, center.x));
    const ty = Math.max(56, Math.min(camera.height - 64, center.y));
    this.drawPill(
      ctx,
      label,
      tx,
      ty,
      rgba(rgb, 0.95),
      `rgba(8, 12, 18, 0.86)`,
      `rgba(255, 255, 255, 0.06)`,
      10,
    );
    ctx.restore();
  }

  private drawHoverHighlight(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    const hover = frame.hover;
    if (!hover.showPreview || !hover.valid || !hover.zone) return;
    const zone = hover.zone;
    const rgb = elementRgb(zone.element);
    const strong = hover.wReady;

    ctx.save();
    traceZone(ctx, camera, zone);
    ctx.fillStyle = rgba(rgb, strong ? 0.14 : 0.07);
    ctx.fill();

    ctx.save();
    ctx.shadowColor = rgba(rgb, strong ? 0.9 : 0.45);
    ctx.shadowBlur = strong ? 12 : 5;
    traceZone(ctx, camera, zone);
    ctx.strokeStyle = rgba(rgb, strong ? 0.98 : 0.55);
    ctx.lineWidth = strong ? 2.8 : 1.7;
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  public roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    traceRoundedRect(ctx, x, y, w, h, r);
  }

  public drawPill(
    ctx: CanvasRenderingContext2D,
    text: string,
    cx: number,
    cy: number,
    borderColor: string,
    fillColor: string,
    textColor: string,
    fontSize: number,
  ): { w: number; h: number } {
    ctx.save();
    ctx.font = `700 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    const metrics = ctx.measureText(text);
    const padX = 8;
    const w = Math.ceil(metrics.width + padX * 2);
    const h = Math.ceil(fontSize + 9);
    const x = cx - w / 2;
    const y = cy - h / 2;
    this.roundRectPath(ctx, x, y, w, h, 6);
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 0.5);
    ctx.restore();
    return { w, h };
  }
}
