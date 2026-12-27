/**
 * Static + lightly animated Canvas 2D Summoner's Rift Mid Lane arena renderer.
 *
 * Palette (dark esports readability):
 *  - Neutral lane floor: muted stone slate (#232833) with geometric seams — never grabbable.
 *  - Rock walls / turrets: faceted dark-ochre stone (#594a3a) with amber rim (#d99b38).
 *  - River (ice): deep cerulean basin (#123c59) with animated cyan ripples (#38bdf8).
 *  - Brush (grass): layered emerald foliage (#14532d / #22c55e).
 */

import { pointInZone, stToWorld } from '../sim/arena';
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

function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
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

function screenPolygon(camera: Camera, polygon: Vec2[]): Vec2[] {
  return polygon.map((p) => camera.worldToScreen(p));
}

function traceZone(ctx: CanvasRenderingContext2D, camera: Camera, zone: TerrainZone): void {
  if (zone.shape === 'circle') {
    const c = camera.worldToScreen(zone.center);
    const r = (zone.radius ?? 0) * camera.scale;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    return;
  }
  tracePolygon(ctx, screenPolygon(camera, zone.polygon));
}

const TURRET_RANGE_U = 775;
const LANE_CORRIDOR_ST: ReadonlyArray<readonly [number, number]> = [
  [-1120, -210],
  [1120, -210],
  [1120, 210],
  [-1120, 210],
];
const LANE_CORRIDOR: Vec2[] = LANE_CORRIDOR_ST.map(([s, t]) => stToWorld(s, t));

export class ArenaRenderer {
  public render(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    void frame;
    this.drawBackdrop(ctx, camera);
    this.drawFloor(ctx, camera);
    this.drawArenaPlate(ctx, camera);

    const zones = state.terrain;
    for (const zone of zones) {
      if (zone.kind === 'river') this.drawRiver(ctx, camera, zone, frame.timeMs);
    }
    for (const zone of zones) {
      if (zone.kind === 'bush') this.drawBush(ctx, camera, zone, frame.timeMs);
    }
    for (const zone of zones) {
      if (zone.kind === 'wall') this.drawWall(ctx, camera, zone);
    }
    for (const zone of zones) {
      if (zone.kind === 'turret') this.drawTurret(ctx, camera, zone, state, frame);
    }

    this.drawGuidedPulse(ctx, state, camera, frame);
    this.drawHoverHighlight(ctx, camera, frame);
  }

  // -------------------------------------------------------------------------
  // Backdrop + floor
  // -------------------------------------------------------------------------

  private drawBackdrop(ctx: CanvasRenderingContext2D, camera: Camera): void {
    const w = camera.width;
    const h = camera.height;
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.46, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    grad.addColorStop(0, '#14202f');
    grad.addColorStop(0.55, '#0c131d');
    grad.addColorStop(1, '#06090f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Soft arena glow halo beneath the plate.
    const halo = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.15, w * 0.5, h * 0.5, Math.max(w, h) * 0.62);
    halo.addColorStop(0, 'rgba(56, 189, 248, 0.06)');
    halo.addColorStop(0.55, 'rgba(217, 155, 56, 0.035)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
  }

  private drawArenaPlate(ctx: CanvasRenderingContext2D, camera: Camera): void {
    // Arena bounds -1200..1200 x -800..800 (terrain river tails extend past y = ±800).
    const tl = camera.worldToScreen({ x: -1200, y: -800 });
    const br = camera.worldToScreen({ x: 1200, y: 800 });
    const x = tl.x;
    const y = tl.y;
    const w = br.x - tl.x;
    const h = br.y - tl.y;
    const r = Math.min(26, Math.max(8, Math.min(w, h) * 0.05));
    const radius = r;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    this.roundRectPath(ctx, x, y, w, h, radius);
    const grad = ctx.createLinearGradient(x, y, x + w * 0.25, y + h);
    grad.addColorStop(0, '#171d27');
    grad.addColorStop(0.5, '#121821');
    grad.addColorStop(1, '#0e131b');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();

    // Outer rim + subtle inner keyline.
    this.roundRectPath(ctx, x, y, w, h, radius);
    ctx.strokeStyle = '#263146';
    ctx.lineWidth = 2;
    ctx.stroke();

    this.roundRectPath(ctx, x + 5, y + 5, w - 10, h - 10, Math.max(4, radius - 4));
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.10)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Subtle stone slab seams across the outer plate (quiet background texture).
    ctx.save();
    this.roundRectPath(ctx, x, y, w, h, radius);
    ctx.clip();
    ctx.strokeStyle = 'rgba(47, 54, 70, 0.30)';
    ctx.lineWidth = 1;
    const stepX = Math.max(48, 190 * camera.scale);
    const stepY = Math.max(42, 190 * camera.scale);
    for (let gx = x - h; gx < x + w + h; gx += stepX * 1.42) {
      ctx.beginPath();
      ctx.moveTo(gx, y + h);
      ctx.lineTo(gx + h * 0.85, y);
      ctx.stroke();
    }
    for (let gy = y; gy < y + h; gy += stepY) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFloor(ctx: CanvasRenderingContext2D, camera: Camera): void {
    const lane = screenPolygon(camera, LANE_CORRIDOR);
    if (lane.length < 3) return;

    tracePolygon(ctx, lane);
    const tl = camera.worldToScreen(stToWorld(-1120, -210));
    const br = camera.worldToScreen(stToWorld(1120, 210));
    const grad = ctx.createLinearGradient(tl.x, tl.y, br.x, br.y);
    grad.addColorStop(0, '#262c39');
    grad.addColorStop(0.5, '#232833');
    grad.addColorStop(1, '#202531');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.save();
    tracePolygon(ctx, lane);
    ctx.clip();

    // Slightly brighter dry lane center strip (still clearly non-grabbable neutral floor).
    const inner = screenPolygon(camera, [
      stToWorld(-1120, -150),
      stToWorld(1120, -150),
      stToWorld(1120, 150),
      stToWorld(-1120, 150),
    ]);
    tracePolygon(ctx, inner);
    ctx.fillStyle = 'rgba(64, 74, 94, 0.16)';
    ctx.fill();

    // Longitudinal stone seams in lane-aligned (s, t) coordinates.
    ctx.lineWidth = 1;
    for (const t of [-140, -70, 0, 70, 140]) {
      const a = camera.worldToScreen(stToWorld(-1120, t));
      const b = camera.worldToScreen(stToWorld(1120, t));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      if (t === 0) {
        ctx.setLineDash([Math.max(8, 24 * camera.scale), Math.max(6, 18 * camera.scale)]);
        ctx.strokeStyle = 'rgba(86, 101, 128, 0.50)';
        ctx.lineWidth = 1.6;
      } else {
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(47, 54, 70, 0.62)';
        ctx.lineWidth = 1;
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Perpendicular stone seams every 160 u along the lane.
    for (let s = -1040; s <= 1040; s += 160) {
      const a = camera.worldToScreen(stToWorld(s, -210));
      const b = camera.worldToScreen(stToWorld(s, 210));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = 'rgba(47, 54, 70, 0.52)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Subtle worn scuff marks near lane center (deterministic).
    for (let i = 0; i < 18; i += 1) {
      const s = (hash01(i * 3.1 + 5) - 0.5) * 2100;
      const t = (hash01(i * 5.7 + 11) - 0.5) * 360;
      const p = camera.worldToScreen(stToWorld(s, t));
      const len = Math.max(4, (10 + hash01(i + 2) * 26) * camera.scale);
      ctx.beginPath();
      ctx.moveTo(p.x - len, p.y - len * 0.58);
      ctx.lineTo(p.x + len, p.y + len * 0.58);
      ctx.strokeStyle = 'rgba(30, 36, 48, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.restore();

    // Crisp lane edge seams.
    tracePolygon(ctx, lane);
    ctx.strokeStyle = 'rgba(74, 88, 112, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // -------------------------------------------------------------------------
  // River (ice)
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

    const minX = Math.min(...pts.map((p) => p.x)) - 12;
    const maxX = Math.max(...pts.map((p) => p.x)) + 12;
    const minY = Math.min(...pts.map((p) => p.y)) - 12;
    const maxY = Math.max(...pts.map((p) => p.y)) + 12;
    const timeSec = timeMs / 1000;

    ctx.save();
    tracePolygon(ctx, pts);
    const grad = ctx.createLinearGradient(minX, minY, maxX, maxY);
    grad.addColorStop(0, '#0d3049');
    grad.addColorStop(0.45, '#123c59');
    grad.addColorStop(1, '#0f4c6e');
    ctx.fillStyle = grad;
    ctx.fill();

    // Clip and paint animated flowing diagonal ripples + sparkles.
    ctx.save();
    tracePolygon(ctx, pts);
    ctx.clip();

    const spacing = Math.max(13, 24 * camera.scale + 4);
    const flow = (timeSec * 34) % spacing;
    let lineIdx = 0;
    for (let baseY = minY - spacing + flow; baseY <= maxY + spacing; baseY += spacing) {
      ctx.beginPath();
      let started = false;
      const shear = 0.14;
      for (let x = minX; x <= maxX + 12; x += 12) {
        const y =
          baseY +
          (x - minX) * shear +
          Math.sin(x * 0.042 + timeSec * 2.1 + lineIdx * 0.85) * (2.4 + 1.4 * Math.sin(timeSec * 0.8 + lineIdx));
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      const bright = lineIdx % 3 === 0;
      ctx.strokeStyle = bright
        ? `rgba(125, 211, 252, ${0.30 + 0.10 * Math.sin(timeSec * 1.6 + lineIdx)})`
        : 'rgba(56, 189, 248, 0.17)';
      ctx.lineWidth = bright ? 1.8 : 1.2;
      ctx.stroke();
      lineIdx += 1;
    }

    // Glinting highlights drifting down-river.
    for (let k = 0; k < 7; k += 1) {
      const t = ((timeSec * 0.055 + k * 0.173) % 1 + 1) % 1;
      const wx = zone.bounds.minX + (0.15 + 0.7 * hash01(k * 7.3 + 2)) * (zone.bounds.maxX - zone.bounds.minX);
      const wy = zone.bounds.minY + t * (zone.bounds.maxY - zone.bounds.minY);
      if (!pointInZone({ x: wx, y: wy }, zone)) continue;
      const p = camera.worldToScreen({ x: wx, y: wy });
      const a = 0.18 + 0.24 * Math.sin(timeSec * 2.4 + k * 1.7);
      if (a <= 0) continue;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 7 + (k % 3) * 2.5, 1.6, -0.42, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(186, 230, 253, ${a})`;
      ctx.fill();
    }
    ctx.restore();

    // Foam shoreline: dark outer keyline + bright cyan inner foam.
    tracePolygon(ctx, pts);
    ctx.strokeStyle = 'rgba(7, 24, 38, 0.85)';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
    ctx.shadowBlur = 8;
    tracePolygon(ctx, pts);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    // Zone name watermark for clarity in sandbox/guided.
    const center = camera.worldToScreen(zone.center);
    ctx.font = '600 10px ui-sans-serif, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
    ctx.fillText('RIVER · ICE', center.x, center.y);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Bush (grass)
  // -------------------------------------------------------------------------

  private drawBush(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    zone: TerrainZone,
    timeMs: number,
  ): void {
    if (zone.shape !== 'polygon' || zone.polygon.length < 3) return;
    const pts = screenPolygon(camera, zone.polygon);
    if (pts.length < 3) return;
    const timeSec = timeMs / 1000;

    // Ground shadow.
    ctx.save();
    ctx.translate(3, 4);
    tracePolygon(ctx, pts);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    tracePolygon(ctx, pts);
    const b = zone.bounds;
    const tl = camera.worldToScreen({ x: b.minX, y: b.minY });
    const br = camera.worldToScreen({ x: b.maxX, y: b.maxY });
    const grad = ctx.createLinearGradient(tl.x, tl.y, br.x, br.y);
    grad.addColorStop(0, '#0f3a22');
    grad.addColorStop(0.55, '#14532d');
    grad.addColorStop(1, '#0e4425');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.clip();

    // Layered emerald foliage clusters with gentle sinusoidal sway.
    const step = 34;
    let idx = 0;
    for (let wy = Math.floor(b.minY / step) * step; wy <= b.maxY + step; wy += step) {
      for (let wx = Math.floor(b.minX / step) * step; wx <= b.maxX + step; wx += step) {
        const jx = (hash01(idx * 2 + 1) - 0.5) * step * 0.8;
        const jy = (hash01(idx * 2 + 7) - 0.5) * step * 0.8;
        const wp = { x: wx + jx, y: wy + jy };
        idx += 1;
        if (!pointInZone(wp, zone)) continue;
        const sp = camera.worldToScreen(wp);
        const sway = Math.sin(timeSec * 1.7 + wx * 0.012 + wy * 0.017) * (2.4 + 1.2 * hash01(idx));
        const r = Math.max(2.4, (11 + hash01(idx * 3.3) * 12) * camera.scale);
        const shade = hash01(idx * 5.1 + 3);
        ctx.beginPath();
        ctx.arc(sp.x + sway, sp.y - sway * 0.4, r, 0, Math.PI * 2);
        ctx.fillStyle =
          shade > 0.66
            ? 'rgba(34, 197, 94, 0.30)'
            : shade > 0.33
              ? 'rgba(22, 101, 52, 0.72)'
              : 'rgba(21, 128, 61, 0.60)';
        ctx.fill();

        if (shade > 0.52) {
          ctx.beginPath();
          ctx.arc(sp.x + sway - r * 0.28, sp.y - sway * 0.4 - r * 0.28, r * 0.46, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(134, 239, 172, 0.26)';
          ctx.fill();
        }
      }
    }

    // Wavy leaf veins / wind streaks across the canopy.
    const streak = (timeSec * 18) % 42;
    for (let k = 0; k < 4; k += 1) {
      const y = tl.y + ((k * 17 + streak) % Math.max(8, br.y - tl.y));
      ctx.beginPath();
      for (let x = tl.x - 6; x <= br.x + 6; x += 10) {
        const yy = y + Math.sin(x * 0.07 + timeSec * 1.8 + k) * 3;
        if (x === tl.x - 6) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.14)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();

    // Crisp emerald border + inner highlight.
    ctx.save();
    ctx.shadowColor = 'rgba(34, 197, 94, 0.55)';
    ctx.shadowBlur = 7;
    tracePolygon(ctx, pts);
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.90)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    const center = camera.worldToScreen(zone.center);
    ctx.font = '600 9px ui-sans-serif, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(187, 247, 208, 0.42)';
    ctx.fillText('BRUSH · GRASS', center.x, center.y);
  }

  // -------------------------------------------------------------------------
  // Rock walls
  // -------------------------------------------------------------------------

  private drawWall(ctx: CanvasRenderingContext2D, camera: Camera, zone: TerrainZone): void {
    if (zone.shape !== 'polygon' || zone.polygon.length < 3) return;
    const pts = screenPolygon(camera, zone.polygon);
    if (pts.length < 3) return;

    let cx = 0;
    let cy = 0;
    for (const p of pts) {
      cx += p.x;
      cy += p.y;
    }
    cx /= pts.length;
    cy /= pts.length;
    const centroid: Vec2 = { x: cx, y: cy };

    // Drop shadow.
    ctx.save();
    ctx.translate(6, 8);
    tracePolygon(ctx, pts);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 14;
    ctx.fill();
    ctx.restore();

    // Extruded side face (gives the wall raised, chiseled height).
    const offX = Math.max(2, 8 * camera.scale + 1.2);
    const offY = Math.max(2.5, 10 * camera.scale + 1.4);
    const sidePts = pts.map((p) => ({ x: p.x + offX * 0.55, y: p.y + offY }));
    tracePolygon(ctx, sidePts);
    ctx.fillStyle = '#2c2219';
    ctx.fill();

    // Top face gradient.
    tracePolygon(ctx, pts);
    const grad = ctx.createLinearGradient(
      centroid.x - 80 * camera.scale,
      centroid.y - 80 * camera.scale,
      centroid.x + 90 * camera.scale,
      centroid.y + 90 * camera.scale,
    );
    grad.addColorStop(0, '#6a5641');
    grad.addColorStop(0.48, '#594a3a');
    grad.addColorStop(1, '#463a2d');
    ctx.fillStyle = grad;
    ctx.fill();

    // Chiseled facets radiating from centroid.
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      let nx = mx - centroid.x;
      let ny = my - centroid.y;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl;
      ny /= nl;
      const light = nx * -0.58 + ny * -0.82;
      ctx.beginPath();
      ctx.moveTo(centroid.x, centroid.y);
      ctx.lineTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.closePath();
      if (light > 0.15) {
        ctx.fillStyle = `rgba(255, 214, 150, ${0.05 + 0.07 * Math.min(1, light)})`;
        ctx.fill();
      } else if (light < -0.15) {
        ctx.fillStyle = `rgba(0, 0, 0, ${0.07 + 0.10 * Math.min(1, -light)})`;
        ctx.fill();
      }
    }

    // Inner chisel plateau keyline.
    const inner = pts.map((p) => ({
      x: centroid.x + (p.x - centroid.x) * 0.72,
      y: centroid.y + (p.y - centroid.y) * 0.72,
    }));
    tracePolygon(ctx, inner);
    ctx.strokeStyle = 'rgba(217, 155, 56, 0.22)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Chisel cracks.
    ctx.strokeStyle = 'rgba(22, 16, 11, 0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < pts.length; i += 2) {
      const p = pts[i]!;
      const t = 0.42 + 0.16 * hash01(i * 3.7 + pts.length);
      const q = { x: centroid.x + (p.x - centroid.x) * t, y: centroid.y + (p.y - centroid.y) * t };
      ctx.beginPath();
      ctx.moveTo(centroid.x, centroid.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    }

    // Edge rim lighting: amber/gold on lit (top-left) edges, dark on shadow edges.
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      let nx = mx - centroid.x;
      let ny = my - centroid.y;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl;
      ny /= nl;
      const light = nx * -0.58 + ny * -0.82;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      if (light > 0.12) {
        ctx.save();
        ctx.shadowColor = 'rgba(217, 155, 56, 0.75)';
        ctx.shadowBlur = 6;
        ctx.strokeStyle = `rgba(224, 168, 72, ${0.62 + 0.30 * Math.min(1, light)})`;
        ctx.lineWidth = 2.1;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.strokeStyle = 'rgba(24, 18, 12, 0.92)';
        ctx.lineWidth = 1.7;
        ctx.stroke();
      }
    }

    // Outer contour for clean silhouette.
    tracePolygon(ctx, pts);
    ctx.strokeStyle = 'rgba(22, 16, 11, 0.75)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Wall label (subtle).
    ctx.font = '600 9px ui-sans-serif, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(253, 230, 138, 0.42)';
    ctx.fillText('WALL · ROCK', centroid.x, centroid.y + 1);
  }

  // -------------------------------------------------------------------------
  // Turrets
  // -------------------------------------------------------------------------

  private drawTurret(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    zone: TerrainZone,
    state: SimState,
    frame: RenderFrameInfo,
  ): void {
    const c = camera.worldToScreen(zone.center);
    const radiusU = zone.radius ?? 88;
    const r = radiusU * camera.scale;
    if (r <= 0.5) return;

    const hovered = frame.hover.zone?.id === zone.id;
    const guided = frame.guided.targetZone?.id === zone.id;
    const nearCursor = Math.hypot(state.cursor.x - zone.center.x, state.cursor.y - zone.center.y) <= radiusU + 240;
    const relevant = hovered || guided || nearCursor;

    // Subtle turret range ring when relevant.
    if (relevant) {
      const rangePx = TURRET_RANGE_U * camera.scale;
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, rangePx, 0, Math.PI * 2);
      ctx.setLineDash([7, 9]);
      ctx.lineDashOffset = -(state.timeMs / 1000) * 10;
      ctx.strokeStyle = guided || hovered ? 'rgba(217, 155, 56, 0.42)' : 'rgba(217, 155, 56, 0.20)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    const isBlue = zone.id.includes('blue');

    // Shadow.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(c.x + r * 0.16, c.y + r * 0.22, r * 1.05, r * 0.88, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.filter = 'blur(4px)';
    ctx.fill();
    ctx.restore();

    // Stone base plinth.
    ctx.save();
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    const baseGrad = ctx.createRadialGradient(c.x - r * 0.3, c.y - r * 0.35, r * 0.1, c.x, c.y, r);
    baseGrad.addColorStop(0, '#6b5a46');
    baseGrad.addColorStop(0.62, '#4b3e31');
    baseGrad.addColorStop(1, '#2e251c');
    ctx.fillStyle = baseGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(217, 155, 56, 0.78)';
    ctx.lineWidth = Math.max(1.4, 2.4 * camera.scale + 0.6);
    ctx.stroke();
    ctx.restore();

    // Octagonal inner platform.
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const x = Math.cos(a) * r * 0.74;
      const y = Math.sin(a) * r * 0.74;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#3a3025';
    ctx.fill();
    ctx.strokeStyle = 'rgba(24, 18, 12, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Turret tower silhouette (hexagonal pillar cap) + elemental crystal.
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r * 0.47;
      const y = Math.sin(a) * r * 0.47;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const towerGrad = ctx.createLinearGradient(-r * 0.4, -r * 0.4, r * 0.4, r * 0.4);
    towerGrad.addColorStop(0, '#7c6850');
    towerGrad.addColorStop(1, '#46392b');
    ctx.fillStyle = towerGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(217, 155, 56, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const crystalColor = isBlue ? '#38bdf8' : '#ef4444';
    const crystalGlow = isBlue ? 'rgba(56, 189, 248, 0.85)' : 'rgba(239, 68, 68, 0.85)';
    const pulse = 0.85 + 0.15 * Math.sin(state.timeMs * 0.004 + (isBlue ? 0 : 1.7));
    ctx.save();
    ctx.shadowColor = crystalGlow;
    ctx.shadowBlur = 14 * pulse;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.34);
    ctx.lineTo(r * 0.19, 0);
    ctx.lineTo(0, r * 0.34);
    ctx.lineTo(-r * 0.19, 0);
    ctx.closePath();
    ctx.fillStyle = crystalColor;
    ctx.fill();
    ctx.restore();

    // Central bright glint.
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.2);
    ctx.lineTo(r * 0.07, -r * 0.04);
    ctx.lineTo(0, r * 0.08);
    ctx.lineTo(-r * 0.07, -r * 0.04);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.fill();

    // Side stone fins.
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sign * r * 0.56, -r * 0.16);
      ctx.lineTo(sign * r * 0.92, -r * 0.04);
      ctx.lineTo(sign * r * 0.86, r * 0.22);
      ctx.lineTo(sign * r * 0.54, r * 0.2);
      ctx.closePath();
      ctx.fillStyle = '#4a3d2f';
      ctx.fill();
      ctx.strokeStyle = 'rgba(24, 18, 12, 0.8)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    ctx.restore();

    // Hover highlight ring.
    if (hovered) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.4;
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.restore();
    }

    // Small base label.
    ctx.font = '700 9px ui-sans-serif, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isBlue ? 'rgba(125, 211, 252, 0.65)' : 'rgba(252, 165, 165, 0.65)';
    ctx.fillText(isBlue ? 'BLUE TURRET' : 'RED TURRET', c.x, c.y + r + 10);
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
    const color = elementColor(zone.element);
    const pulse = 0.5 + 0.5 * Math.sin(frame.timeMs * 0.0056);
    const timeSec = frame.timeMs / 1000;

    ctx.save();
    traceZone(ctx, camera, zone);
    ctx.fillStyle = rgba(rgb, 0.07 + 0.10 * pulse);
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
      const r = ((zone.radius ?? 0) * camera.scale) * (1.06 + 0.10 * pulse);
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(rgb, 0.34 * (1 - pulse) + 0.10);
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
      ctx.strokeStyle = rgba(rgb, 0.30 * (1 - pulse) + 0.08);
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    // "NEXT" coaching pill at the zone center.
    const center = camera.worldToScreen(zone.center);
    let label = `NEXT: ${zone.element.toUpperCase()}`;
    if (state.drill?.id === 1 && frame.guided.promptIndex !== null && frame.guided.targetElement) {
      label = `PROMPT ${frame.guided.promptIndex}/${frame.guided.promptTotal ?? 9}: FLICK ${frame.guided.targetElement.toUpperCase()} + W`;
    } else if (frame.guided.activeStep) {
      const action = frame.guided.activeStep.action === 'FLICK' ? 'FLICK' : frame.guided.activeStep.action;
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
      'rgba(255, 255, 255, 0.06)',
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
