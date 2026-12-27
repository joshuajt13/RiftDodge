/**
 * Interactive Summoner's Rift Mid Lane minimap widget (bottom-right HUD).
 *
 *  - Compact `210 × 180 px` widget (exact `5600 : 4800 = 7 : 6` arena aspect),
 *    anchored at `(camera.width - 222, camera.height - 192)` and clamped inside
 *    the canvas.
 *  - Pre-baked static terrain layer (off-screened once, gracefully skipped when
 *    `document` / 2D context is unavailable e.g. jsdom).
 *  - Live overlays: Qiyana dot with element ring, Target Dummy red diamond,
 *    active R shockwave flash and the crisp white Camera Viewport Box.
 *  - Pure `worldToMinimap` / `minimapToWorld` helpers for deterministic tests.
 *
 * All art is 100% original procedural Canvas 2D geometry (no external assets).
 */

import {
  ARENA_MAX_X,
  ARENA_MAX_Y,
  ARENA_MIN_X,
  ARENA_MIN_Y,
  TERRAIN_ZONES,
  findZoneById,
  mulberry32,
  stToWorld,
} from '../sim/arena';
import type { Element, SimState, Vec2 } from '../sim/types';
import type { Camera } from './camera';

export const MINIMAP_WIDTH = 210;
export const MINIMAP_HEIGHT = 180;
/** Gap in CSS px between the minimap and the canvas right/bottom edges. */
export const MINIMAP_MARGIN_PX = 12;
/** Offscreen static-layer bake scale for crisp HiDPI rendering. */
const BAKE_SCALE = 2;

export interface MinimapRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Minimal camera viewport shape needed for minimap geometry. */
export interface MinimapViewport {
  width: number;
  height: number;
}

/** DOMRect-like canvas client rect (extra fields optional for lightweight mocks). */
export interface CanvasClientRect {
  left: number;
  top: number;
  width?: number;
  height?: number;
  right?: number;
  bottom?: number;
}

const ELEMENT_RING_COLORS: Record<Element, string> = {
  rock: '#f59e0b',
  ice: '#38bdf8',
  grass: '#22c55e',
  none: '#94a3b8',
};

// ---------------------------------------------------------------------------
// Pure coordinate helpers
// ---------------------------------------------------------------------------

/** World units (League units) -> minimap canvas CSS pixel coordinates. */
export function worldToMinimap(world: Vec2, rect: MinimapRect): Vec2 {
  const u = (world.x - ARENA_MIN_X) / (ARENA_MAX_X - ARENA_MIN_X);
  const v = (world.y - ARENA_MIN_Y) / (ARENA_MAX_Y - ARENA_MIN_Y);
  return {
    x: rect.x + u * rect.w,
    y: rect.y + v * rect.h,
  };
}

/** Minimap canvas CSS pixel coordinates -> world units (League units). */
export function minimapToWorld(px: number, py: number, rect: MinimapRect): Vec2 {
  const u = rect.w !== 0 ? (px - rect.x) / rect.w : 0;
  const v = rect.h !== 0 ? (py - rect.y) / rect.h : 0;
  return {
    x: ARENA_MIN_X + u * (ARENA_MAX_X - ARENA_MIN_X),
    y: ARENA_MIN_Y + v * (ARENA_MAX_Y - ARENA_MIN_Y),
  };
}

// ---------------------------------------------------------------------------
// Small drawing helpers
// ---------------------------------------------------------------------------

function clampNum(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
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

function traceBeveledRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  c: number,
): void {
  const cc = Math.min(c, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + cc, y);
  ctx.lineTo(x + w - cc, y);
  ctx.lineTo(x + w, y + cc);
  ctx.lineTo(x + w, y + h - cc);
  ctx.lineTo(x + w - cc, y + h);
  ctx.lineTo(x + cc, y + h);
  ctx.lineTo(x, y + h - cc);
  ctx.lineTo(x, y + cc);
  ctx.closePath();
}

function clampToInnerRect(p: Vec2, rect: MinimapRect, pad: number): Vec2 {
  return {
    x: clampNum(p.x, rect.x + pad, rect.x + rect.w - pad),
    y: clampNum(p.y, rect.y + pad, rect.y + rect.h - pad),
  };
}

// ---------------------------------------------------------------------------
// Static terrain bake (also usable as a direct fallback)
// ---------------------------------------------------------------------------

function fillSTQuad(
  ctx: CanvasRenderingContext2D,
  s0: number,
  s1: number,
  t0: number,
  t1: number,
  rect: MinimapRect,
  fill: string,
): void {
  const pts = [
    stToWorld(s0, t0),
    stToWorld(s1, t0),
    stToWorld(s1, t1),
    stToWorld(s0, t1),
  ].map((p) => worldToMinimap(p, rect));
  tracePolygon(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
}

function paintStaticMap(ctx: CanvasRenderingContext2D, rect: MinimapRect): void {
  // 1. Deep forest-black jungle backdrop + deterministic mottled dabs.
  ctx.fillStyle = '#1b2a1e';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  const rng = mulberry32(0x5eed14);
  ctx.save();
  ctx.globalAlpha = 0.42;
  for (let i = 0; i < 96; i += 1) {
    const x = rect.x + rng() * rect.w;
    const y = rect.y + rng() * rect.h;
    const r = 2.5 + rng() * 8;
    ctx.fillStyle = i % 2 === 0 ? '#263a28' : '#142016';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 2. Cerulean NW / SE river bands.
  for (const zone of TERRAIN_ZONES) {
    if (zone.kind !== 'river') continue;
    tracePolygon(
      ctx,
      zone.polygon.map((p) => worldToMinimap(p, rect)),
    );
    ctx.fillStyle = '#1e6a86';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(120, 210, 226, 0.45)';
    ctx.stroke();
  }

  // 3. Diagonal mid lane dirt shoulders + cobblestone road (45° s/t space).
  fillSTQuad(ctx, -2520, 2520, -490, 490, rect, '#5c523f');
  fillSTQuad(ctx, -2480, 2480, -380, 380, rect, '#81765f');

  ctx.strokeStyle = 'rgba(190, 180, 158, 0.5)';
  ctx.lineWidth = 0.8;
  for (const t of [-380, 380]) {
    const a = worldToMinimap(stToWorld(-2480, t), rect);
    const b = worldToMinimap(stToWorld(2480, t), rect);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Subtle flagstone cross seams.
  ctx.strokeStyle = 'rgba(40, 35, 28, 0.32)';
  ctx.lineWidth = 0.6;
  for (let s = -2400; s <= 2400; s += 300) {
    const a = worldToMinimap(stToWorld(s, -370), rect);
    const b = worldToMinimap(stToWorld(s, 370), rect);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Mid-lane center medallion at (0, 0).
  const medallion = worldToMinimap({ x: 0, y: 0 }, rect);
  ctx.beginPath();
  ctx.arc(medallion.x, medallion.y, 7, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(226, 216, 190, 0.5)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(medallion.x, medallion.y, 4, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(226, 216, 190, 0.32)';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // 4. Dark stone wall footprints.
  for (const zone of TERRAIN_ZONES) {
    if (zone.kind !== 'wall') continue;
    tracePolygon(
      ctx,
      zone.polygon.map((p) => worldToMinimap(p, rect)),
    );
    ctx.fillStyle = '#121614';
    ctx.fill();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = '#384039';
    ctx.stroke();
  }

  // 5. Emerald bush markers.
  for (const zone of TERRAIN_ZONES) {
    if (zone.kind !== 'bush') continue;
    tracePolygon(
      ctx,
      zone.polygon.map((p) => worldToMinimap(p, rect)),
    );
    ctx.fillStyle = '#2d7a36';
    ctx.fill();
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = '#1a4a22';
    ctx.stroke();
  }

  // 6. Blue T1 cyan tower icon & Red T1 red tower icon.
  const blueTurret = findZoneById('turret_blue');
  if (blueTurret) {
    drawTowerMarker(ctx, worldToMinimap(blueTurret.center, rect), '#38bdf8');
  }
  const redTurret = findZoneById('turret_red');
  if (redTurret) {
    drawTowerMarker(ctx, worldToMinimap(redTurret.center, rect), '#ef4444');
  }

  // Subtle dark inner vignette at the widget edges.
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(12, 18, 14, 0.45)';
  ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
}

function drawTowerMarker(ctx: CanvasRenderingContext2D, center: Vec2, color: string): void {
  ctx.beginPath();
  ctx.arc(center.x, center.y, 5.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 20, 18, 0.92)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(center.x, center.y, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(center.x, center.y, 1.4, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
}

function createStaticCache(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = MINIMAP_WIDTH * BAKE_SCALE;
    canvas.height = MINIMAP_HEIGHT * BAKE_SCALE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(BAKE_SCALE, 0, 0, BAKE_SCALE, 0, 0);
    paintStaticMap(ctx, { x: 0, y: 0, w: MINIMAP_WIDTH, h: MINIMAP_HEIGHT });
    return canvas;
  } catch {
    return null;
  }
}

function clientToLocalCanvas(
  camera: MinimapViewport,
  clientX: number,
  clientY: number,
  canvasRect: CanvasClientRect,
): Vec2 {
  const left = Number(canvasRect?.left) || 0;
  const top = Number(canvasRect?.top) || 0;
  let width = Number(canvasRect?.width) || 0;
  let height = Number(canvasRect?.height) || 0;
  if (!(width > 0)) {
    const right = Number(canvasRect?.right);
    width = Number.isFinite(right) && right > left ? right - left : camera.width;
  }
  if (!(height > 0)) {
    const bottom = Number(canvasRect?.bottom);
    height = Number.isFinite(bottom) && bottom > top ? bottom - top : camera.height;
  }
  const sx = camera.width / Math.max(1e-6, width);
  const sy = camera.height / Math.max(1e-6, height);
  return {
    x: (clientX - left) * sx,
    y: (clientY - top) * sy,
  };
}

// ---------------------------------------------------------------------------
// Minimap renderer
// ---------------------------------------------------------------------------

export class MinimapRenderer {
  private readonly staticCache: HTMLCanvasElement | null;

  constructor() {
    this.staticCache = createStaticCache();
  }

  /** Minimap widget rect in canvas CSS pixels (clamped inside the canvas). */
  public getRect(camera: MinimapViewport): MinimapRect {
    const maxX = Math.max(0, camera.width - MINIMAP_WIDTH);
    const maxY = Math.max(0, camera.height - MINIMAP_HEIGHT);
    const x = clampNum(camera.width - MINIMAP_WIDTH - MINIMAP_MARGIN_PX, 0, maxX);
    const y = clampNum(camera.height - MINIMAP_HEIGHT - MINIMAP_MARGIN_PX, 0, maxY);
    return { x, y, w: MINIMAP_WIDTH, h: MINIMAP_HEIGHT };
  }

  /** True when browser client coordinates fall inside the minimap widget. */
  public hitTest(
    camera: MinimapViewport,
    clientX: number,
    clientY: number,
    canvasRect: CanvasClientRect,
  ): boolean {
    const local = clientToLocalCanvas(camera, clientX, clientY, canvasRect);
    const rect = this.getRect(camera);
    return (
      local.x >= rect.x &&
      local.x <= rect.x + rect.w &&
      local.y >= rect.y &&
      local.y <= rect.y + rect.h
    );
  }

  /**
   * Browser client coordinates -> world coordinate when over the minimap,
   * otherwise `null`. Result is clamped to the arena bounds.
   */
  public clientToWorld(
    camera: MinimapViewport,
    clientX: number,
    clientY: number,
    canvasRect: CanvasClientRect,
  ): Vec2 | null {
    const local = clientToLocalCanvas(camera, clientX, clientY, canvasRect);
    const rect = this.getRect(camera);
    if (
      local.x < rect.x ||
      local.x > rect.x + rect.w ||
      local.y < rect.y ||
      local.y > rect.y + rect.h
    ) {
      return null;
    }
    const world = minimapToWorld(local.x, local.y, rect);
    return {
      x: clampNum(world.x, ARENA_MIN_X, ARENA_MAX_X),
      y: clampNum(world.y, ARENA_MIN_Y, ARENA_MAX_Y),
    };
  }

  /** Draws the minimap at the end of the frame (CSS pixel space). */
  public render(ctx: CanvasRenderingContext2D, camera: Camera, state: SimState): void {
    const rect = this.getRect(camera);

    ctx.save();
    camera.applyBaseTransform(ctx);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';

    // Soft translucent drop shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    traceBeveledRect(ctx, rect.x - 1.5, rect.y + 1.5, rect.w + 3, rect.h + 3, 5);
    ctx.fill();

    // Deep dark outer backing plate (`#1c2420`) BEHIND the map content.
    traceBeveledRect(ctx, rect.x - 2.5, rect.y - 2.5, rect.w + 5, rect.h + 5, 5);
    ctx.fillStyle = '#1c2420';
    ctx.fill();

    // Map content clipped to the widget rect.
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();

    if (this.staticCache && typeof ctx.drawImage === 'function') {
      ctx.drawImage(this.staticCache, rect.x, rect.y, rect.w, rect.h);
    } else {
      paintStaticMap(ctx, rect);
    }

    this.drawRFlash(ctx, state, rect);
    this.drawDummy(ctx, state, rect);
    this.drawQiyana(ctx, state, rect);
    this.drawViewportBox(ctx, camera, rect);

    ctx.restore();

    this.drawFrame(ctx, rect);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Live overlays
  // -------------------------------------------------------------------------

  private drawRFlash(ctx: CanvasRenderingContext2D, state: SimState, rect: MinimapRect): void {
    const timeMs = state.timeMs;

    for (const fx of state.visualEffects) {
      if (
        fx.kind !== 'r_detonation' &&
        fx.kind !== 'r_area_blast' &&
        fx.kind !== 'r_terrain_hit' &&
        fx.kind !== 'r_shock_band'
      ) {
        continue;
      }
      const progress = (timeMs - fx.createdAtMs) / Math.max(1, fx.durationMs);
      if (progress < 0 || progress > 1) continue;
      const intensity = 1 - progress;
      const p = worldToMinimap(fx.pos, rect);
      const radiusPx = fx.kind === 'r_terrain_hit' ? 10 : 13;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radiusPx, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(251, 146, 60, ${(0.28 * intensity).toFixed(3)})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x, p.y, radiusPx * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(254, 240, 138, ${(0.55 * intensity).toFixed(3)})`;
      ctx.fill();
    }

    const rCast = state.qiyana.rCast;
    if (rCast) {
      const worldPos = rCast.terrainHit ? rCast.terrainHit.impact : rCast.origin;
      const p = worldToMinimap(worldPos, rect);
      const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.02);
      const alpha = 0.3 + 0.35 * pulse;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(251, 146, 60, ${alpha.toFixed(3)})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(254, 240, 138, ${Math.min(1, alpha + 0.25).toFixed(3)})`;
      ctx.fill();
    }
  }

  private drawDummy(ctx: CanvasRenderingContext2D, state: SimState, rect: MinimapRect): void {
    const dummy = state.dummy;
    if (!dummy) return;
    const p = clampToInnerRect(worldToMinimap(dummy.pos, rect), rect, 6);
    const alive = dummy.alive;

    ctx.save();
    ctx.globalAlpha = alive ? 1 : 0.4;

    // Red diamond (r = 4 px).
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 4);
    ctx.lineTo(p.x + 4, p.y);
    ctx.lineTo(p.x, p.y + 4);
    ctx.lineTo(p.x - 4, p.y);
    ctx.closePath();
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#450a0a';
    ctx.stroke();

    // Inner highlight diamond.
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 2);
    ctx.lineTo(p.x + 2, p.y);
    ctx.lineTo(p.x, p.y + 2);
    ctx.lineTo(p.x - 2, p.y);
    ctx.closePath();
    ctx.fillStyle = '#fca5a5';
    ctx.fill();

    ctx.restore();
  }

  private drawQiyana(ctx: CanvasRenderingContext2D, state: SimState, rect: MinimapRect): void {
    const champ = state.qiyana;
    const p = clampToInnerRect(worldToMinimap(champ.pos, rect), rect, 6);
    const ringColor = ELEMENT_RING_COLORS[champ.element] ?? ELEMENT_RING_COLORS.none;

    // Dark contrast halo.
    ctx.beginPath();
    ctx.arc(p.x, p.y, 7.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8, 12, 10, 0.9)';
    ctx.fill();

    // Emerald core (r = 5.2 px).
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = '#10b981';
    ctx.fill();

    // White inner rim.
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.9, 0, Math.PI * 2);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Vivid current-element outer ring (2.0 px).
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5.6, 0, Math.PI * 2);
    ctx.lineWidth = 2.0;
    ctx.strokeStyle = ringColor;
    ctx.stroke();
  }

  private drawViewportBox(ctx: CanvasRenderingContext2D, camera: Camera, rect: MinimapRect): void {
    const vis = camera.getVisibleWorldRect();
    const tl = worldToMinimap({ x: vis.minX, y: vis.minY }, rect);
    const br = worldToMinimap({ x: vis.maxX, y: vis.maxY }, rect);

    const x1 = clampNum(tl.x, rect.x + 4, rect.x + rect.w - 4);
    const y1 = clampNum(tl.y, rect.y + 4, rect.y + rect.h - 4);
    const x2 = clampNum(br.x, rect.x + 4, rect.x + rect.w - 4);
    const y2 = clampNum(br.y, rect.y + 4, rect.y + rect.h - 4);
    const w = Math.max(1, x2 - x1);
    const h = Math.max(1, y2 - y1);

    ctx.fillStyle = 'rgba(248, 250, 252, 0.07)';
    ctx.fillRect(x1, y1, w, h);

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(x1, y1, w, h);
  }

  // -------------------------------------------------------------------------
  // Ornate dark-gold beveled frame
  // -------------------------------------------------------------------------

  private drawFrame(ctx: CanvasRenderingContext2D, rect: MinimapRect): void {
    // NOTE: the `#1c2420` backing plate is filled in `render()` BEFORE the
    // clipped map content. This method must ONLY stroke the frame overlay so
    // it can never paint over the minimap again.

    // Beveled bronze-gold border (`#8c7344`, 2.2 px).
    traceBeveledRect(ctx, rect.x - 0.4, rect.y - 0.4, rect.w + 0.8, rect.h + 0.8, 4);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#8c7344';
    ctx.stroke();

    // Crisp inner dark line.
    traceBeveledRect(ctx, rect.x + 1.6, rect.y + 1.6, rect.w - 3.2, rect.h - 3.2, 3);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(14, 18, 16, 0.9)';
    ctx.stroke();

    // Soft gold inner glint.
    traceBeveledRect(ctx, rect.x + 3, rect.y + 3, rect.w - 6, rect.h - 6, 2);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(214, 186, 122, 0.55)';
    ctx.stroke();

    // 4 gold corner diamonds (`#c8aa6e`).
    const corners: ReadonlyArray<readonly [number, number]> = [
      [rect.x + 2.5, rect.y + 2.5],
      [rect.x + rect.w - 2.5, rect.y + 2.5],
      [rect.x + 2.5, rect.y + rect.h - 2.5],
      [rect.x + rect.w - 2.5, rect.y + rect.h - 2.5],
    ];
    ctx.fillStyle = '#c8aa6e';
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 3);
      ctx.lineTo(cx + 3, cy);
      ctx.lineTo(cx, cy + 3);
      ctx.lineTo(cx - 3, cy);
      ctx.closePath();
      ctx.fill();
    }
  }
}
