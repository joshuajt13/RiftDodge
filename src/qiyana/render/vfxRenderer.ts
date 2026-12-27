/**
 * Canvas 2D renderer for Qiyana, the target dummy, projectiles, ability VFX,
 * coalesced mouse trail, Ghost Cursor / Directional Flick Arrows and miss feedback.
 *
 * All drawing is done in canvas CSS pixels after the camera's DPR base transform.
 */

import {
  W_DASH_DIST,
  W_GRAB_RANGE,
  W_SNAP_CHALLENGE,
  W_SNAP_GUIDED,
  queryTerrainAtPoint,
} from '../sim/arena';
import {
  AA_EDGE_RANGE,
  E_DASH_DISTANCE,
  E_RANGE,
  FLASH_RANGE,
  HYDRA_RADIUS,
  Q_BASE_HALF_WIDTH,
  Q_BASE_RANGE,
  Q_ELEM_HALF_WIDTH_1,
  Q_ELEM_HALF_WIDTH_2,
  Q_ELEM_PHASE1_RANGE,
  Q_ELEM_PHASE2_RANGE,
  R_HALF_WIDTH,
  R_RANGE,
} from '../sim/qiyana';
import { add, clamp, closestPointOnZone, distance, distanceToZone, findZoneById, normalize, perp, pointInZone, scale, sub } from '../sim/arena';
import type {
  DummyState,
  Element,
  FlickArrow,
  GhostWaypoint,
  Projectile,
  SimEvent,
  SimState,
  TerrainType,
  TerrainZone,
  Vec2,
  VisualEffect,
} from '../sim/types';
import { elementColor, elementRgb, rgba } from './arenaRenderer';
import type { Rgb } from './arenaRenderer';
import type { Camera } from './camera';
import type { RenderFrameInfo, RenderOptions } from './renderer';

const FONT_STACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const WHITE_RGB: Rgb = [230, 237, 247];
const RED_RGB: Rgb = [239, 68, 68];
const GOLD_RGB: Rgb = [251, 191, 36];
const CYAN_RGB: Rgb = [56, 189, 248];
const PITCH_Y_SCALE = 0.83;
const WALL_LIFT_Y_U = 56;

/** Camera vertical scale (56 deg pitch foreshortening) with a safe fallback pre-S1. */
function cameraScaleY(camera: Camera): number {
  return (camera as { scaleY?: number }).scaleY ?? camera.scale * PITCH_Y_SCALE;
}

/** Ground-plane Y/X screen aspect (0.83 under the calibrated pitch). */
function groundAspect(camera: Camera): number {
  return cameraScaleY(camera) / Math.max(1e-6, camera.scale);
}

/** Traces an isometric ground-plane circle at a world position (returns screen geometry). */
function traceGroundEllipse(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  worldPos: Vec2,
  radiusU: number,
): { x: number; y: number; rx: number; ry: number } {
  const p = camera.worldToScreen(worldPos);
  const rx = radiusU * camera.scale;
  const ry = radiusU * cameraScaleY(camera);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  return { x: p.x, y: p.y, rx, ry };
}

/** Traces an isometric ground-plane circle already in screen pixel space. */
function traceGroundRingPx(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusPx: number,
  camera: Camera,
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, radiusPx, radiusPx * groundAspect(camera), 0, 0, Math.PI * 2);
}

/** Ground-plane radial glow (isometric elliptical wash). */
function fillGroundGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusPx: number,
  camera: Camera,
  stops: Array<[number, string]>,
): void {
  const aspect = groundAspect(camera);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, aspect);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radiusPx);
  for (const [offset, color] of stops) grad.addColorStop(offset, color);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radiusPx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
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

function roundRectPath(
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

function traceStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  spikes: number,
  outer: number,
  inner: number,
  rot = -Math.PI / 2,
): void {
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const a = rot + (i * Math.PI) / spikes;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawSnowflake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rotation: number,
  color: string,
  lineWidth = 1.2,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ux * size, uy * size);
    const bx = ux * size * 0.62;
    const by = uy * size * 0.62;
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a + 0.7) * size * 0.32, by + Math.sin(a + 0.7) * size * 0.32);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a - 0.7) * size * 0.32, by + Math.sin(a - 0.7) * size * 0.32);
    ctx.stroke();
  }
  ctx.restore();
}

function drawChampionGhost(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  angle: number,
  rgb: Rgb,
  alpha: number,
): void {
  const a = clamp(alpha, 0, 1);
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(x, y);
  ctx.rotate(angle);
  // Trailing cape silhouette.
  ctx.beginPath();
  ctx.moveTo(-r * 0.08, -r * 0.4);
  ctx.quadraticCurveTo(-r * 0.9, -r * 0.62, -r * 1.7, -r * 0.18);
  ctx.quadraticCurveTo(-r * 1.3, 0, -r * 1.72, r * 0.24);
  ctx.quadraticCurveTo(-r * 0.9, r * 0.62, -r * 0.08, r * 0.4);
  ctx.closePath();
  ctx.fillStyle = rgba(rgb, 0.55);
  ctx.fill();
  // Torso silhouette.
  ctx.beginPath();
  ctx.ellipse(r * 0.02, 0, r * 0.56, r * 0.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = rgba(rgb, 0.82);
  ctx.fill();
  // Head.
  ctx.beginPath();
  ctx.arc(r * 0.34, 0, r * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = rgba([255, 255, 255], 0.75);
  ctx.fill();
  // Ohmlatl ring ghost at right/front.
  ctx.beginPath();
  ctx.arc(r * 0.58, r * 0.64, r * 0.56, 0, Math.PI * 2);
  ctx.strokeStyle = rgba(rgb, 0.95);
  ctx.lineWidth = Math.max(2, r * 0.16);
  ctx.stroke();
  // Leg stride hints.
  ctx.strokeStyle = rgba(rgb, 0.7);
  ctx.lineWidth = Math.max(2, r * 0.18);
  ctx.lineCap = 'round';
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.1, side * r * 0.2);
    ctx.lineTo(r * 0.16 + side * r * 0.18, side * r * 0.26);
    ctx.stroke();
  }
  ctx.restore();
}

function corridorZoneHitDistance(
  origin: Vec2,
  dir: Vec2,
  length: number,
  halfWidth: number,
  zone: TerrainZone,
): number | null {
  const d = normalize(dir);
  const step = 25;
  for (let dist = 0; dist <= length; dist += step) {
    const pt = add(origin, scale(d, dist));
    if (distanceToZone(pt, zone) <= halfWidth) return dist;
  }
  const end = add(origin, scale(d, length));
  if (distanceToZone(end, zone) <= halfWidth) return length;
  return null;
}

function traceZone(ctx: CanvasRenderingContext2D, camera: Camera, zone: TerrainZone): void {
  if (zone.shape === 'circle') {
    traceGroundEllipse(ctx, camera, zone.center, zone.radius ?? 0);
    return;
  }
  tracePolygon(
    ctx,
    zone.polygon.map((p) => camera.worldToScreen(p)),
  );
}

/** Traces the lifted `56 u` 2.5D cliff-top contour of a terrain zone. */
function traceZoneTop(ctx: CanvasRenderingContext2D, camera: Camera, zone: TerrainZone): void {
  const liftPx = WALL_LIFT_Y_U * camera.scale;
  if (zone.shape === 'circle') {
    const c = camera.worldToScreen(zone.center);
    ctx.beginPath();
    ctx.ellipse(
      c.x,
      c.y - liftPx,
      (zone.radius ?? 0) * camera.scale,
      (zone.radius ?? 0) * cameraScaleY(camera),
      0,
      0,
      Math.PI * 2,
    );
    return;
  }
  tracePolygon(
    ctx,
    zone.polygon.map((p) => {
      const s = camera.worldToScreen(p);
      return { x: s.x, y: s.y - liftPx };
    }),
  );
}

function speedRgb(speed: number): Rgb {
  const t = clamp(speed / 1800, 0, 1);
  if (t < 0.5) return mixRgb([226, 232, 240], [56, 189, 248], t / 0.5);
  return mixRgb([56, 189, 248], [251, 191, 36], (t - 0.5) / 0.5);
}

function damageRgb(source: string, element: Element | undefined, execute: boolean): Rgb {
  // League damage typing: <50% Rock execute gold, Ignite true white, Ice elemental sky-blue,
  // everything else (physical AD: Q base/rock/grass, AA, E, R, Hydra) vivid orange-red.
  if (execute) return [251, 191, 36];
  if (source === 'ignite') return [255, 255, 255];
  if (element === 'ice') return [125, 211, 252];
  return [255, 107, 43];
}

interface TagOptions {
  fontSize?: number;
  textColor?: string;
  fillColor?: string;
  anchor?: 'center' | 'left' | 'right';
  alpha?: number;
  padX?: number;
}

function drawTag(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  text: string,
  x: number,
  y: number,
  borderColor: string,
  opts: TagOptions = {},
): { cx: number; cy: number; w: number; h: number } {
  const fontSize = opts.fontSize ?? 11;
  const padX = opts.padX ?? 8;
  const alpha = opts.alpha ?? 1;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  const metrics = ctx.measureText(text);
  const w = Math.ceil(metrics.width + padX * 2);
  const h = Math.ceil(fontSize + 10);
  let cx = x;
  if (opts.anchor === 'left') cx = x + w / 2;
  else if (opts.anchor === 'right') cx = x - w / 2;
  cx = clamp(cx, w / 2 + 5, Math.max(w / 2 + 5, camera.width - w / 2 - 5));
  const cy = clamp(y, h / 2 + 5, Math.max(h / 2 + 5, camera.height - h / 2 - 5));
  const bx = cx - w / 2;
  const by = cy - h / 2;

  roundRectPath(ctx, bx, by, w, h, 6);
  ctx.fillStyle = opts.fillColor ?? 'rgba(7, 11, 17, 0.86)';
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = opts.textColor ?? '#e6edf7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
  return { cx, cy, w, h };
}

interface ArrowOptions {
  alpha: number;
  width: number;
  dashed: boolean;
  animated: boolean;
  label: string | null;
  timeMs: number;
  phase?: number;
  fontSize?: number;
}

export class VfxRenderer {
  /** Purely visual delayed-damage ghost HP per dummy (never mutates sim state). */
  private readonly dummyDrainHp = new Map<string, { hp: number; lastMs: number }>();

  public render(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    options: RenderOptions,
    frame: RenderFrameInfo,
  ): void {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    this.drawMouseTrail(ctx, state, camera, options);
    this.drawMoveClickChevrons(ctx, state, camera);
    this.drawGhostGuidance(ctx, state, camera, options, frame);
    this.drawStealthCanopies(ctx, state, camera, frame);
    this.drawDummy(ctx, state, camera, frame);
    this.drawGhostWaypointLabels(ctx, state, camera, options, frame);
    this.drawWSiphon(ctx, state, camera, frame);
    this.drawQiyana(ctx, state, camera, frame);
    this.drawProjectiles(ctx, state, camera, frame);
    this.drawLiveRCast(ctx, state, camera, frame);
    this.drawVisualEffects(ctx, state, camera, frame);
    this.drawAbilityIndicator(ctx, state, camera, frame);
    this.drawAimIndicator(ctx, state, camera, options, frame);
    this.drawFloatingTexts(ctx, state, camera, frame);
    this.drawTerrainMissFeedback(ctx, state, camera, options);
    this.drawCursorLayer(ctx, state, camera, options, frame);

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Mouse trail + input pins
  // -------------------------------------------------------------------------

  private drawMouseTrail(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    options: RenderOptions,
  ): void {
    if (!options.showMouseTrail) return;
    const now = state.timeMs;
    const windowMs = 450;
    const cutoff = now - windowMs;
    const samples: Array<{ p: Vec2; timeMs: number; speed: number }> = [];
    for (const s of state.cursorTrail) {
      if (s.timeMs < cutoff) continue;
      if (s.timeMs > now + 1) continue;
      samples.push({ p: camera.worldToScreen(s.pos), timeMs: s.timeMs, speed: s.speedUPerSec });
    }

    // Tapered velocity-coloured ribbon.
    for (let i = 1; i < samples.length; i += 1) {
      const a = samples[i - 1]!;
      const b = samples[i]!;
      const age = clamp(1 - (now - b.timeMs) / windowMs, 0, 1);
      if (age <= 0) continue;
      const speedNorm = clamp(b.speed / 1800, 0, 1);
      const rgb = speedRgb(b.speed);
      const width = (1.5 + 5.2 * speedNorm) * (0.35 + 0.65 * age);

      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y);
      ctx.lineTo(b.p.x, b.p.y);
      if (speedNorm > 0.3) {
        ctx.strokeStyle = rgba(rgb, 0.14 * age);
        ctx.lineWidth = width + 5;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y);
      ctx.lineTo(b.p.x, b.p.y);
      ctx.strokeStyle = rgba(rgb, (0.45 + 0.5 * speedNorm) * age);
      ctx.lineWidth = width;
      ctx.stroke();
    }

    // Input key pins along the trail.
    const labels: Record<string, string> = {
      q: 'Q',
      w: 'W',
      e: 'E',
      r: 'R',
      flash: 'F',
      ignite: 'D',
      hydra: '1',
      attack: 'AA',
      attackMove: 'AM',
      stop: 'S',
    };
    for (let i = state.inputLog.length - 1; i >= 0; i -= 1) {
      const cmd = state.inputLog[i]!;
      const label = labels[cmd.action];
      if (!label) continue;
      if (typeof cmd.timeMs !== 'number') continue;
      const ageMs = now - cmd.timeMs;
      if (ageMs < 0 || ageMs > 520) continue;
      const alpha = clamp(1 - ageMs / 520, 0, 1);
      const p = camera.worldToScreen(cmd.cursor);
      const rgb: Rgb = cmd.action === 'w' ? [245, 158, 11] : cmd.action === 'q' ? CYAN_RGB : WHITE_RGB;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(7, 11, 17, 0.72)';
      ctx.fill();
      ctx.strokeStyle = rgba(rgb, 0.9);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.font = `800 8.5px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = rgba(rgb, 0.98);
      ctx.fillText(label, p.x, p.y + 0.4);
      ctx.restore();
    }

    // Red X pins at W rejections.
    for (let i = state.events.length - 1; i >= 0; i -= 1) {
      const ev = state.events[i]!;
      if (ev.type !== 'W_REJECTED') continue;
      const ageMs = now - ev.timeMs;
      if (ageMs < 0) continue;
      if (ageMs > 700) break;
      const dataCursor = ev.data?.['cursor'];
      let pos: Vec2 | null = ev.pos ?? null;
      if (dataCursor && typeof dataCursor === 'object' && 'x' in dataCursor && 'y' in dataCursor) {
        const c = dataCursor as { x?: unknown; y?: unknown };
        if (typeof c.x === 'number' && typeof c.y === 'number') pos = { x: c.x, y: c.y };
      }
      if (!pos) continue;
      const p = camera.worldToScreen(pos);
      const alpha = clamp(1 - ageMs / 700, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      const s = 6;
      ctx.beginPath();
      ctx.moveTo(p.x - s, p.y - s);
      ctx.lineTo(p.x + s, p.y + s);
      ctx.moveTo(p.x + s, p.y - s);
      ctx.lineTo(p.x - s, p.y + s);
      ctx.strokeStyle = rgba(RED_RGB, 0.95);
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  // -------------------------------------------------------------------------
  // League-style right-click move / attack-move ground chevrons
  // -------------------------------------------------------------------------

  private drawMoveClickChevrons(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
  ): void {
    const now = state.timeMs;
    const aspect = groundAspect(camera);
    let shown = 0;
    for (let i = state.inputLog.length - 1; i >= 0 && shown < 3; i -= 1) {
      const cmd = state.inputLog[i]!;
      if (cmd.action !== 'move' && cmd.action !== 'attackMove') continue;
      const cmdTime = typeof cmd.timeMs === 'number' ? cmd.timeMs : now;
      const ageMs = now - cmdTime;
      if (ageMs < 0 || ageMs > 380) continue;
      shown += 1;
      const t = clamp(ageMs / 380, 0, 1);
      const alpha = (1 - t) * 0.92;
      const p = camera.worldToScreen(cmd.cursor);
      const isAttack = cmd.action === 'attackMove';
      const fill = isAttack ? '#f87171' : '#4ade80';
      const edge = isAttack ? '#fee2e2' : '#dcfce7';
      const outline = 'rgba(6, 18, 10, 0.8)';
      const dist = (18 - 11 * t) * Math.max(0.75, camera.scale * 1.4);
      const scaleMul = Math.max(0.78, camera.scale * 1.25);

      ctx.save();
      ctx.globalAlpha = alpha;
      for (let k = 0; k < 4; k += 1) {
        const a = (k * Math.PI) / 2;
        const dx = Math.cos(a) * dist;
        const dy = Math.sin(a) * dist * aspect;
        const cx = p.x + dx;
        const cy = p.y + dy;
        const len = Math.hypot(dx, dy) || 1;
        const ix = -dx / len;
        const iy = -dy / len;
        const nx = -iy;
        const ny = ix;
        const hl = 7 * scaleMul;
        const hw = hl * 0.72;
        const tipX = cx + ix * hl * 0.55;
        const tipY = cy + iy * hl * 0.55;
        const baseX = cx - ix * hl * 0.55;
        const baseY = cy - iy * hl * 0.55;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(baseX + nx * hw, baseY + ny * hw);
        ctx.lineTo(baseX + ix * hw * 0.28, baseY + iy * hw * 0.28);
        ctx.lineTo(baseX - nx * hw, baseY - ny * hw);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = outline;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(baseX + nx * hw, baseY + ny * hw);
        ctx.strokeStyle = edge;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // -------------------------------------------------------------------------
  // Guided mode: Ghost Cursor + Directional Flick Arrows
  // -------------------------------------------------------------------------

  private drawGhostGuidance(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    options: RenderOptions,
    frame: RenderFrameInfo,
  ): void {
    if (!options.showGhostHints) return;
    if (state.mode !== 'guided') return;
    const drill = state.drill;
    if (!drill) return;
    if (state.status === 'passed' || state.status === 'failed') return;

    const guided = frame.guided;
    const timeMs = frame.timeMs;

    // Drill 1 center reticle ring.
    if (drill.reticle) {
      const c = camera.worldToScreen(drill.reticle.center);
      const rr = drill.reticle.radius * camera.scale;
      const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.004);
      ctx.save();
      traceGroundEllipse(ctx, camera, drill.reticle.center, drill.reticle.radius);
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -(timeMs * 0.012);
      ctx.strokeStyle = `rgba(230, 237, 247, ${0.32 + 0.2 * pulse})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(c.x, c.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(230, 237, 247, 0.55)';
      ctx.fill();
      ctx.restore();
      drawTag(ctx, camera, 'RETICLE', c.x, c.y - rr - 15, 'rgba(148, 163, 184, 0.55)', {
        fontSize: 9,
        alpha: 0.85,
      });
    }

    const activeStepId = guided.activeStepId;
    // Full drill trajectory preview, faint.
    for (const arrow of guided.allArrows) {
      if (activeStepId && arrow.stepId === activeStepId) continue;
      this.drawFlickArrow(ctx, camera, arrow.from, arrow.to, arrow.element, {
        alpha: 0.17,
        width: 1.3,
        dashed: true,
        animated: false,
        label: null,
        timeMs,
      });
    }

    if (drill.id === 1) {
      const zone = guided.targetZone;
      if (zone && guided.promptIndex !== null) {
        const el = guided.targetElement ?? zone.element;
        const reticleCenter = drill.reticle?.center ?? state.qiyana.pos;
        const endWorld = closestPointOnZone(reticleCenter, zone);
        this.drawFlickArrow(ctx, camera, reticleCenter, endWorld, el, {
          alpha: 0.9,
          width: 2.7,
          dashed: false,
          animated: true,
          label: `Flick ${String(el).toUpperCase()} → W`,
          timeMs,
          fontSize: 11,
        });
        // Destination pulsing ring.
        const dp = camera.worldToScreen(endWorld);
        const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.006);
        ctx.save();
        traceGroundRingPx(ctx, dp.x, dp.y, 10 + 4 * pulse, camera);
        ctx.strokeStyle = rgba(elementRgb(el), 0.8);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      return;
    }

    // Active arrows.
    if (guided.activeArrows.length > 0) {
      for (const arrow of guided.activeArrows) {
        const label = arrow.label ?? guided.activeStep?.label ?? '';
        this.drawFlickArrow(ctx, camera, arrow.from, arrow.to, arrow.element, {
          alpha: 0.92,
          width: 2.8,
          dashed: false,
          animated: true,
          label: label || null,
          timeMs,
        });
      }
    }

    // Active ghost waypoint markers (labels are drawn in a later pass above the dummy).
    for (const wp of guided.activeWaypoints) {
      this.drawGhostWaypoint(ctx, camera, wp, timeMs);
    }

    // If the active step has no dedicated waypoints/arrows, show a compact step hint.
    if (
      guided.activeArrows.length === 0 &&
      guided.activeWaypoints.length === 0 &&
      guided.activeStep
    ) {
      const anchorWorld =
        state.dummy && state.dummy.alive ? state.dummy.pos : state.qiyana.pos;
      const anchor = camera.worldToScreen(anchorWorld);
      drawTag(
        ctx,
        camera,
        `STEP ${guided.activeStepIndex + 1}/${guided.totalSteps}: ${guided.activeStep.label}`,
        anchor.x,
        anchor.y - 64,
        'rgba(56, 189, 248, 0.65)',
        { fontSize: 10, alpha: 0.95 },
      );
    }
  }

  private drawGhostWaypoint(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    wp: GhostWaypoint,
    timeMs: number,
  ): void {
    const p = camera.worldToScreen(wp.pos);
    const rgb = wp.element ? elementRgb(wp.element) : WHITE_RGB;
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.006 + wp.index * 1.3);
    const aspect = groundAspect(camera);

    ctx.save();
    traceGroundRingPx(ctx, p.x, p.y, 13 + 4 * pulse, camera);
    ctx.fillStyle = rgba(rgb, 0.09);
    ctx.fill();

    traceGroundRingPx(ctx, p.x, p.y, 14 + 4 * pulse, camera);
    ctx.setLineDash([4, 5]);
    ctx.lineDashOffset = -(timeMs * 0.015);
    ctx.strokeStyle = rgba(rgb, 0.45);
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.setLineDash([]);

    traceGroundRingPx(ctx, p.x, p.y, 8.5, camera);
    ctx.strokeStyle = rgba(rgb, 0.92);
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Reticle ticks (isometrically foreshortened).
    for (let k = 0; k < 4; k += 1) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      const x1 = p.x + Math.cos(a) * 10.5;
      const y1 = p.y + Math.sin(a) * 10.5 * aspect;
      const x2 = p.x + Math.cos(a) * 15;
      const y2 = p.y + Math.sin(a) * 15 * aspect;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = rgba(rgb, 0.75);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = rgba([255, 255, 255], 0.92);
    ctx.fill();
    ctx.restore();
  }

  /** Draws guided waypoint labels above the dummy; offsets below it when overlapping. */
  private drawGhostWaypointLabels(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    options: RenderOptions,
    frame: RenderFrameInfo,
  ): void {
    if (!options.showGhostHints) return;
    if (state.mode !== 'guided') return;
    const drill = state.drill;
    if (!drill) return;
    if (state.status === 'passed' || state.status === 'failed') return;
    const guided = frame.guided;
    const dummy = state.dummy;
    const dummyR = dummy ? Math.max(6, dummy.radius * camera.scale) : 0;
    for (const wp of guided.activeWaypoints) {
      if (!wp.label) continue;
      const p = camera.worldToScreen(wp.pos);
      const rgb = wp.element ? elementRgb(wp.element) : WHITE_RGB;
      const nearDummy = Boolean(dummy && distance(wp.pos, dummy.pos) <= 90);
      const labelY = nearDummy ? p.y + dummyR * 0.83 + 22 : p.y - 27;
      drawTag(ctx, camera, wp.label, p.x, labelY, rgba(rgb, 0.75), {
        fontSize: 10,
        alpha: 0.95,
      });
    }
  }

  private drawFlickArrow(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fromWorld: Vec2,
    toWorld: Vec2,
    element: Element | undefined,
    opts: ArrowOptions,
  ): void {
    const from = camera.worldToScreen(fromWorld);
    const to = camera.worldToScreen(toWorld);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    const rgb = element && element !== 'none' ? elementRgb(element) : WHITE_RGB;
    const alpha = opts.alpha;

    if (len < 6) {
      // Same-location arrow (e.g. Q on the dummy): draw a pulsing locator ring.
      const pulse = 0.5 + 0.5 * Math.sin(opts.timeMs * 0.006);
      ctx.save();
      ctx.globalAlpha = alpha;
      traceGroundRingPx(ctx, to.x, to.y, 12 + 4 * pulse, camera);
      ctx.strokeStyle = rgba(rgb, 0.85);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      if (opts.label) {
        drawTag(ctx, camera, opts.label, to.x, to.y - 28, rgba(rgb, 0.8), {
          fontSize: 10,
          alpha: 0.95,
        });
      }
      return;
    }

    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;

    ctx.save();
    // Soft halo.
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.strokeStyle = rgba(rgb, 0.13 * alpha);
    ctx.lineWidth = opts.width + 7;
    ctx.stroke();

    // Shaft.
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    if (opts.animated) {
      ctx.setLineDash([9, 8]);
      ctx.lineDashOffset = -(opts.timeMs * 0.03);
    } else if (opts.dashed) {
      ctx.setLineDash([4, 7]);
    }
    ctx.strokeStyle = rgba(rgb, 0.86 * alpha);
    ctx.lineWidth = opts.width;
    ctx.stroke();
    ctx.setLineDash([]);

    if (opts.animated) {
      const count = Math.max(2, Math.min(6, Math.floor(len / 42)));
      for (let k = 0; k < count; k += 1) {
        const t = (((opts.timeMs * 0.00075 + k / count + (opts.phase ?? 0)) % 1) + 1) % 1;
        const cx = from.x + dx * t;
        const cy = from.y + dy * t;
        const size = Math.min(8, Math.max(4, len * 0.028));
        const fade = Math.max(0.18, Math.sin(Math.PI * t));
        ctx.beginPath();
        ctx.moveTo(cx - ux * size + px * size * 0.95, cy - uy * size + py * size * 0.95);
        ctx.lineTo(cx + ux * size * 0.7, cy + uy * size * 0.7);
        ctx.lineTo(cx - ux * size - px * size * 0.95, cy - uy * size - py * size * 0.95);
        ctx.strokeStyle = rgba(rgb, 0.9 * alpha * fade);
        ctx.lineWidth = Math.max(1.5, opts.width * 0.82);
        ctx.stroke();
      }
    }

    // Arrowhead.
    const head = opts.animated ? 12 : 7;
    ctx.beginPath();
    ctx.moveTo(to.x + ux * 1.5, to.y + uy * 1.5);
    ctx.lineTo(to.x - ux * head + px * head * 0.58, to.y - uy * head + py * head * 0.58);
    ctx.lineTo(to.x - ux * head * 0.62, to.y - uy * head * 0.62);
    ctx.lineTo(to.x - ux * head - px * head * 0.58, to.y - uy * head - py * head * 0.58);
    ctx.closePath();
    ctx.fillStyle = rgba(rgb, 0.96 * alpha);
    ctx.fill();

    // Start node + destination ring.
    ctx.beginPath();
    ctx.arc(from.x, from.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = rgba(rgb, 0.85 * alpha);
    ctx.fill();
    const pulse = 0.5 + 0.5 * Math.sin(opts.timeMs * 0.006);
    traceGroundRingPx(ctx, to.x, to.y, 7 + 2.5 * pulse, camera);
    ctx.strokeStyle = rgba(rgb, 0.65 * alpha);
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Animated phantom ghost cursor moving along the flick path.
    if (opts.animated) {
      const t = (((opts.timeMs * 0.00105 + (opts.phase ?? 0) * 0.37) % 1) + 1) % 1;
      const hx = from.x + dx * t;
      const hy = from.y + dy * t;
      const fade = Math.sin(Math.PI * t) * 0.85 + 0.12;
      for (let k = 1; k <= 3; k += 1) {
        const tt = clamp(t - k * 0.035, 0, 1);
        const tx = from.x + dx * tt;
        const ty = from.y + dy * tt;
        ctx.beginPath();
        ctx.arc(tx, ty, 2.6 - k * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = rgba(rgb, 0.30 * alpha * fade);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(hx, hy, 7.5, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(rgb, 0.9 * alpha * fade);
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(hx, hy, 2, 0, Math.PI * 2);
      ctx.fillStyle = rgba([255, 255, 255], 0.92 * alpha * fade);
      ctx.fill();
    }

    if (opts.label) {
      const mx = (from.x + to.x) / 2 + px * 16;
      const my = (from.y + to.y) / 2 + py * 16;
      drawTag(ctx, camera, opts.label, mx, my, rgba(rgb, 0.8), {
        fontSize: opts.fontSize ?? 10,
        alpha: 0.95 * Math.min(1, alpha + 0.2),
      });
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Stealth canopies (Grass Q)
  // -------------------------------------------------------------------------

  private drawStealthCanopies(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    const now = frame.timeMs;
    for (const canopy of state.stealthCanopies) {
      const remaining = canopy.expiresAtMs - now;
      if (remaining <= 0) continue;
      const fadeIn = clamp((now - canopy.createdAtMs) / 120, 0, 1);
      const fadeOut = clamp(remaining / 550, 0, 1);
      const alpha = fadeIn * fadeOut;
      const pts = canopy.polygon.map((p) => camera.worldToScreen(p));
      if (pts.length < 3) continue;

      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const timeSec = now / 1000;
      let centroidX = 0;
      let centroidY = 0;
      for (const pt of pts) {
        centroidX += pt.x;
        centroidY += pt.y;
      }
      centroidX /= pts.length;
      centroidY /= pts.length;
      const leafRgb: Rgb = [134, 239, 172];

      ctx.save();
      ctx.globalAlpha = alpha;

      // Translucent shimmering mist interior (alpha ~0.17 -> 0.12).
      tracePolygon(ctx, pts);
      const grad = ctx.createLinearGradient(minX, minY, maxX, maxY);
      grad.addColorStop(0, 'rgba(22, 163, 74, 0.17)');
      grad.addColorStop(0.5, 'rgba(74, 222, 128, 0.12)');
      grad.addColorStop(1, 'rgba(22, 163, 74, 0.17)');
      ctx.fillStyle = grad;
      ctx.fill();

      // Interior drifting mist + gentle leaf specks (clipped to canopy).
      ctx.save();
      tracePolygon(ctx, pts);
      ctx.clip();
      for (let k = 0; k < 5; k += 1) {
        const y = minY + ((k * 17 + timeSec * 22) % Math.max(8, maxY - minY + 12));
        ctx.beginPath();
        for (let x = minX - 6; x <= maxX + 6; x += 12) {
          const yy = y + Math.sin(x * 0.08 + timeSec * 2.2 + k) * 3;
          if (x === minX - 6) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.strokeStyle = rgba(leafRgb, 0.16);
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      for (let k = 0; k < 10; k += 1) {
        const fx = (k * 0.173 + timeSec * 0.03) % 1;
        const fy =
          (Math.sin(k * 7.7) * 0.5 + 0.5 + timeSec * 0.02 * (k % 2 === 0 ? 1 : -1) + 1) % 1;
        const lx = minX + fx * (maxX - minX);
        const ly = minY + fy * (maxY - minY);
        const ang = timeSec * 1.5 + k * 1.9;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.6, 1.7, 0, 0, Math.PI * 2);
        ctx.fillStyle = rgba(leafRgb, 0.42);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // Crisp luminous perimeter (#86efac 2.2px).
      ctx.save();
      ctx.shadowColor = 'rgba(134, 239, 172, 0.7)';
      ctx.shadowBlur = 6;
      tracePolygon(ctx, pts);
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      // Serrated leaf-chevron spikes (#bef264) along the two long edges.
      const edgeList: Array<{ i: number; a: Vec2; b: Vec2; len: number }> = [];
      for (let i = 0; i < pts.length; i += 1) {
        const a = pts[i]!;
        const b = pts[(i + 1) % pts.length]!;
        edgeList.push({ i, a, b, len: Math.hypot(b.x - a.x, b.y - a.y) });
      }
      edgeList.sort((u, v) => v.len - u.len);
      const longEdgeIds = new Set(edgeList.slice(0, Math.min(2, edgeList.length)).map((e) => e.i));
      for (const e of edgeList) {
        if (!longEdgeIds.has(e.i) || e.len < 12) continue;
        const dx = (e.b.x - e.a.x) / e.len;
        const dy = (e.b.y - e.a.y) / e.len;
        let nx = -dy;
        let ny = dx;
        const midX = (e.a.x + e.b.x) / 2;
        const midY = (e.a.y + e.b.y) / 2;
        if ((midX - centroidX) * nx + (midY - centroidY) * ny < 0) {
          nx = -nx;
          ny = -ny;
        }
        const spacing = 22;
        const count = Math.max(1, Math.floor(e.len / spacing));
        for (let k = 0; k < count; k += 1) {
          const t = (k + 0.5) / count;
          const bx = e.a.x + (e.b.x - e.a.x) * t;
          const by = e.a.y + (e.b.y - e.a.y) * t;
          const sway = Math.sin(timeSec * 3 + k * 1.3 + e.i) * 1.4;
          const spikeW = 5;
          const spikeH = 7;
          ctx.beginPath();
          ctx.moveTo(bx - dx * spikeW, by - dy * spikeW);
          ctx.lineTo(bx + nx * spikeH + dx * sway, by + ny * spikeH + dy * sway);
          ctx.lineTo(bx + dx * spikeW, by + dy * spikeW);
          ctx.closePath();
          ctx.fillStyle = '#bef264';
          ctx.fill();
          ctx.strokeStyle = 'rgba(5, 46, 22, 0.85)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // Tiny unobtrusive edge timer at one polygon corner (NO center STEALTH box).
      const timerText = `${(remaining / 1000).toFixed(1)}s`;
      ctx.save();
      ctx.font = `700 9px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(4, 12, 6, 0.85)';
      ctx.strokeText(timerText, minX + 6, minY + 4);
      ctx.fillStyle = 'rgba(220, 252, 231, 0.86)';
      ctx.fillText(timerText, minX + 6, minY + 4);
      ctx.restore();

      ctx.restore();
    }
  }

  // -------------------------------------------------------------------------
  // Target dummy
  // -------------------------------------------------------------------------

  private drawDummy(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    const dummy = state.dummy;
    if (!dummy) return;
    const p = camera.worldToScreen(dummy.pos);
    const r = Math.max(6, dummy.radius * camera.scale);
    const aspect = groundAspect(camera);
    const alive = dummy.alive;
    const timeSec = frame.timeMs / 1000;
    const hovered = alive && distance(state.cursor, dummy.pos) <= 80;
    const ignited = state.ignite !== null && state.ignite.targetId === dummy.id;
    const rooted = alive && (dummy.rootTimer > 0 || dummy.isRooted);
    const stunned = alive && (dummy.stunTimer > 0 || dummy.isStunned);

    // Directional hit-flash recoil lean (recent damage pushes the dummy back).
    const hitAge = dummy.lastHitAtMs !== null ? frame.timeMs - dummy.lastHitAtMs : Infinity;
    const hitFlash = hitAge >= 0 && hitAge < 170 ? clamp(1 - hitAge / 170, 0, 1) : 0;
    let recoilDirWorld = dummy.knockback
      ? normalize(dummy.knockback.dir)
      : normalize(sub(dummy.pos, state.qiyana.pos));
    if (!Number.isFinite(recoilDirWorld.x) || !Number.isFinite(recoilDirWorld.y)) {
      recoilDirWorld = { x: 1, y: 0 };
    }
    let faceDir = normalize(sub(state.qiyana.pos, dummy.pos));
    if (!Number.isFinite(faceDir.x) || !Number.isFinite(faceDir.y)) faceDir = { x: -1, y: 0 };
    const faceAngle = Math.atan2(faceDir.y, faceDir.x);
    const faceSign = Math.cos(faceAngle) >= 0 ? 1 : -1;
    const recoilAmt = hitFlash * r * 0.18;
    const bodyX = p.x + recoilDirWorld.x * recoilAmt;
    const bodyY = p.y + recoilDirWorld.y * recoilAmt * aspect;
    const lean =
      recoilDirWorld.x * hitFlash * 0.16 + (stunned ? Math.sin(timeSec * 14) * 0.045 : 0);

    ctx.save();
    ctx.globalAlpha = alive ? 1 : 0.55;

    // Knockback streak.
    if (dummy.knockback) {
      const dir = normalize(dummy.knockback.dir);
      const len = 22 + 18 * Math.min(1, dummy.knockback.remainingU / 450);
      const tail = { x: p.x - dir.x * len, y: p.y - dir.y * len * aspect };
      const grad = ctx.createLinearGradient(tail.x, tail.y, p.x, p.y);
      grad.addColorStop(0, 'rgba(251, 191, 36, 0)');
      grad.addColorStop(1, 'rgba(251, 191, 36, 0.55)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(4, r * 0.35);
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }

    // Ignite ground glow beneath the dummy.
    if (ignited && alive) {
      fillGroundGlow(ctx, p.x, p.y, r * 1.85, camera, [
        [0, 'rgba(249, 115, 22, 0.44)'],
        [0.55, 'rgba(239, 68, 68, 0.18)'],
        [1, 'rgba(249, 115, 22, 0)'],
      ]);
    }

    // Isometric ground shadow.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(p.x + r * 0.1, p.y + r * 0.06, r * 0.84, r * 0.84 * aspect, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.46)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(p.x + r * 0.05, p.y + r * 0.04, r * 0.48, r * 0.48 * aspect, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fill();
    ctx.restore();

    // Octagonal wooden/stone base collar.
    ctx.save();
    ctx.translate(bodyX, bodyY);
    ctx.beginPath();
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const sx = Math.cos(a) * r * 0.72;
      const sy = Math.sin(a) * r * 0.72 * aspect;
      if (k === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    const baseGrad = ctx.createLinearGradient(-r * 0.7, -r * 0.55, r * 0.7, r * 0.55);
    baseGrad.addColorStop(0, '#78716c');
    baseGrad.addColorStop(0.45, '#57534e');
    baseGrad.addColorStop(1, '#292524');
    ctx.fillStyle = baseGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(8, 10, 14, 0.92)';
    ctx.lineWidth = Math.max(1.3, r * 0.06);
    ctx.stroke();
    // Upper wooden collar.
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.07, r * 0.5, r * 0.5 * aspect, 0, 0, Math.PI * 2);
    const collarGrad = ctx.createLinearGradient(-r * 0.4, -r * 0.45, r * 0.4, r * 0.1);
    collarGrad.addColorStop(0, '#8b5a2b');
    collarGrad.addColorStop(0.55, '#5c3a1a');
    collarGrad.addColorStop(1, '#2f1c0c');
    ctx.fillStyle = collarGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 10, 5, 0.9)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Iron base bolts.
    for (const a of [0.35, Math.PI - 0.35, Math.PI + 0.35, -0.35]) {
      const bx = Math.cos(a) * r * 0.64;
      const by = Math.sin(a) * r * 0.64 * aspect;
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(1.2, r * 0.055), 0, Math.PI * 2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    ctx.restore();

    // Upright 3/4 dummy body frame (lean/recoil around the base).
    ctx.save();
    ctx.translate(bodyX, bodyY - r * 0.08);
    ctx.rotate(lean);
    if (!alive) ctx.rotate(0.42);

    // Upright burlap torso column (height ~0.88r + helm -> ~1.38r total).
    const torsoW = r * 0.58;
    const torsoH = r * 0.88;
    const torsoTop = -torsoH;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.46, r * 0.02);
    ctx.quadraticCurveTo(-torsoW * 0.62, torsoTop * 0.5, -torsoW * 0.48, torsoTop + r * 0.08);
    ctx.quadraticCurveTo(0, torsoTop - r * 0.06, torsoW * 0.48, torsoTop + r * 0.08);
    ctx.quadraticCurveTo(torsoW * 0.62, torsoTop * 0.5, torsoW * 0.46, r * 0.02);
    ctx.closePath();
    const clothGrad = ctx.createLinearGradient(-torsoW * 0.5, 0, torsoW * 0.5, 0);
    clothGrad.addColorStop(0, '#d6c29a');
    clothGrad.addColorStop(0.28, '#b89f74');
    clothGrad.addColorStop(0.62, '#8f7853');
    clothGrad.addColorStop(1, '#5f4e34');
    ctx.fillStyle = clothGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(24, 18, 12, 0.92)';
    ctx.lineWidth = Math.max(1.4, r * 0.065);
    ctx.stroke();
    // Burlap weave crosshatch clipped to torso.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.46, r * 0.02);
    ctx.quadraticCurveTo(-torsoW * 0.62, torsoTop * 0.5, -torsoW * 0.48, torsoTop + r * 0.08);
    ctx.quadraticCurveTo(0, torsoTop - r * 0.06, torsoW * 0.48, torsoTop + r * 0.08);
    ctx.quadraticCurveTo(torsoW * 0.62, torsoTop * 0.5, torsoW * 0.46, r * 0.02);
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = 'rgba(60, 46, 28, 0.28)';
    ctx.lineWidth = 0.9;
    for (let gy = torsoTop + r * 0.1; gy < r * 0.04; gy += Math.max(3, r * 0.12)) {
      ctx.beginPath();
      ctx.moveTo(-torsoW * 0.56, gy);
      ctx.lineTo(torsoW * 0.56, gy);
      ctx.stroke();
    }
    for (let gx = -torsoW * 0.42; gx <= torsoW * 0.42; gx += Math.max(3, r * 0.13)) {
      ctx.beginPath();
      ctx.moveTo(gx, torsoTop);
      ctx.lineTo(gx * 0.86, r * 0.04);
      ctx.stroke();
    }
    // NW sunlit highlight & SE shadow.
    ctx.fillStyle = 'rgba(255, 246, 214, 0.16)';
    ctx.fillRect(-torsoW * 0.5, torsoTop, torsoW * 0.26, torsoH + r * 0.08);
    ctx.fillStyle = 'rgba(30, 20, 10, 0.16)';
    ctx.fillRect(torsoW * 0.24, torsoTop, torsoW * 0.26, torsoH + r * 0.08);
    ctx.restore();

    // Iron torso bands.
    for (const bandY of [torsoTop + torsoH * 0.18, torsoTop + torsoH * 0.84]) {
      roundRectPath(ctx, -torsoW * 0.52, bandY, torsoW * 1.04, r * 0.09, r * 0.03);
      const bandGrad = ctx.createLinearGradient(-torsoW * 0.5, 0, torsoW * 0.5, 0);
      bandGrad.addColorStop(0, '#94a3b8');
      bandGrad.addColorStop(0.5, '#475569');
      bandGrad.addColorStop(1, '#1e293b');
      ctx.fillStyle = bandGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(6, 10, 18, 0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();
      for (const rx of [-torsoW * 0.3, 0, torsoW * 0.3]) {
        ctx.beginPath();
        ctx.arc(rx, bandY + r * 0.045, Math.max(0.9, r * 0.025), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
        ctx.fill();
      }
    }

    // Painted crimson-white bullseye chest crest.
    const crestY = torsoTop + torsoH * 0.5;
    const crestR = r * 0.25;
    ctx.save();
    ctx.translate(0, crestY);
    ctx.beginPath();
    ctx.arc(0, 0, crestR, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 12, 8, 0.85)';
    ctx.lineWidth = Math.max(1.2, r * 0.05);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, crestR * 0.78, 0, Math.PI * 2);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, crestR * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, crestR * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = '#b91c1c';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-crestR, 0);
    ctx.lineTo(crestR, 0);
    ctx.moveTo(0, -crestR);
    ctx.lineTo(0, crestR);
    ctx.strokeStyle = 'rgba(120, 20, 20, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    ctx.restore(); // torso

    // Horizontal wooden T-arms (span ~1.55r, slightly tilted for 3/4 facing).
    const armY = torsoTop + torsoH * 0.2;
    const armHalf = r * 0.775;
    ctx.save();
    ctx.translate(0, armY);
    ctx.rotate(faceSign * 0.06);
    roundRectPath(ctx, -armHalf, -r * 0.085, armHalf * 2, r * 0.17, r * 0.06);
    const woodGrad = ctx.createLinearGradient(0, -r * 0.09, 0, r * 0.09);
    woodGrad.addColorStop(0, '#d9a05b');
    woodGrad.addColorStop(0.35, '#a16207');
    woodGrad.addColorStop(0.72, '#78350f');
    woodGrad.addColorStop(1, '#451a03');
    ctx.fillStyle = woodGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(24, 14, 5, 0.92)';
    ctx.lineWidth = Math.max(1.2, r * 0.055);
    ctx.stroke();
    for (const gy of [-r * 0.025, r * 0.02]) {
      ctx.beginPath();
      ctx.moveTo(-armHalf + r * 0.08, gy);
      ctx.lineTo(armHalf - r * 0.08, gy);
      ctx.strokeStyle = 'rgba(66, 32, 6, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // Iron shoulder bands.
    for (const sx of [-r * 0.34, r * 0.34]) {
      roundRectPath(ctx, sx - r * 0.05, -r * 0.105, r * 0.1, r * 0.21, r * 0.025);
      const ig = ctx.createLinearGradient(sx - r * 0.05, 0, sx + r * 0.05, 0);
      ig.addColorStop(0, '#94a3b8');
      ig.addColorStop(0.5, '#475569');
      ig.addColorStop(1, '#1e293b');
      ctx.fillStyle = ig;
      ctx.fill();
      ctx.strokeStyle = 'rgba(6, 10, 18, 0.85)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // Iron end caps.
    for (const end of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(end * armHalf, 0, r * 0.09, r * 0.12, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#475569';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(end * armHalf, 0, Math.max(1.2, r * 0.045), 0, Math.PI * 2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fill();
    }
    ctx.restore();

    // Iron-banded straw/knight helm at y = -1.10r (top ~ -1.38r).
    ctx.save();
    ctx.translate(0, -r * 1.1);
    const helmR = r * 0.29;
    // Straw neck fringe.
    ctx.beginPath();
    ctx.moveTo(-helmR * 0.85, -helmR * 0.05);
    ctx.lineTo(-helmR * 1.08, helmR * 0.52);
    ctx.lineTo(-helmR * 0.35, helmR * 0.42);
    ctx.lineTo(0, helmR * 0.7);
    ctx.lineTo(helmR * 0.35, helmR * 0.42);
    ctx.lineTo(helmR * 1.08, helmR * 0.52);
    ctx.lineTo(helmR * 0.85, -helmR * 0.05);
    ctx.closePath();
    ctx.fillStyle = '#c2a061';
    ctx.fill();
    ctx.strokeStyle = 'rgba(44, 30, 10, 0.85)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    // Straw/burlap dome.
    ctx.beginPath();
    ctx.arc(0, 0, helmR, 0, Math.PI * 2);
    const helmBase = ctx.createRadialGradient(helmR * 0.35, -helmR * 0.4, helmR * 0.1, 0, 0, helmR);
    helmBase.addColorStop(0, '#ecd5a2');
    helmBase.addColorStop(0.52, '#c2a061');
    helmBase.addColorStop(1, '#7a5f34');
    ctx.fillStyle = helmBase;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 14, 6, 0.92)';
    ctx.lineWidth = Math.max(1.4, r * 0.06);
    ctx.stroke();
    // Iron band around helm.
    roundRectPath(ctx, -helmR, -helmR * 0.24, helmR * 2, helmR * 0.48, helmR * 0.12);
    const helmBand = ctx.createLinearGradient(-helmR, 0, helmR, 0);
    helmBand.addColorStop(0, '#cbd5e1');
    helmBand.addColorStop(0.35, '#64748b');
    helmBand.addColorStop(0.75, '#334155');
    helmBand.addColorStop(1, '#0f172a');
    ctx.fillStyle = helmBand;
    ctx.fill();
    ctx.strokeStyle = 'rgba(2, 6, 12, 0.92)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Vertical iron strap + rivets.
    roundRectPath(ctx, -helmR * 0.12, -helmR * 0.98, helmR * 0.24, helmR * 1.96, helmR * 0.08);
    ctx.fillStyle = 'rgba(71, 85, 105, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(2, 6, 12, 0.8)';
    ctx.lineWidth = 1;
    ctx.stroke();
    for (const rx of [-helmR * 0.62, helmR * 0.62]) {
      ctx.beginPath();
      ctx.arc(rx, 0, Math.max(1, helmR * 0.1), 0, Math.PI * 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    // Visor slit facing Qiyana side.
    ctx.beginPath();
    ctx.moveTo(faceSign * helmR * 0.18, helmR * 0.36);
    ctx.quadraticCurveTo(faceSign * helmR * 0.88, helmR * 0.2, faceSign * helmR * 0.72, -helmR * 0.05);
    ctx.strokeStyle = 'rgba(8, 12, 18, 0.92)';
    ctx.lineWidth = Math.max(1.8, r * 0.075);
    ctx.stroke();
    // Top iron boss.
    ctx.beginPath();
    ctx.arc(0, -helmR * 0.92, helmR * 0.2, 0, Math.PI * 2);
    ctx.fillStyle = '#94a3b8';
    ctx.fill();
    ctx.strokeStyle = 'rgba(2, 6, 12, 0.9)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // dummy body frame

    // Crisp white hit-flash + directional sparks.
    if (hitFlash > 0 && alive) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha *= hitFlash * 0.9;
      const fx = bodyX + recoilDirWorld.x * r * 0.16;
      const fy = bodyY - r * 0.68;
      const flash = ctx.createRadialGradient(fx, fy, 0, fx, fy, r * 1.15);
      flash.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      flash.addColorStop(0.45, 'rgba(255, 248, 235, 0.35)');
      flash.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = flash;
      ctx.beginPath();
      ctx.arc(fx, fy, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha *= 0.55;
      ctx.fillStyle = '#ffffff';
      roundRectPath(ctx, bodyX - r * 0.27, bodyY - r * 1.36, r * 0.54, r * 1.14, r * 0.12);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha *= hitFlash;
      const ang = Math.atan2(recoilDirWorld.y, recoilDirWorld.x);
      const cyMid = bodyY - r * 0.68;
      for (let k = -1; k <= 1; k += 1) {
        const a = ang + k * 0.35;
        const s1 = r * 0.35;
        const s2 = r * (1.15 + 0.15 * Math.abs(k));
        ctx.beginPath();
        ctx.moveTo(bodyX + Math.cos(a) * s1, cyMid + Math.sin(a) * s1);
        ctx.lineTo(bodyX + Math.cos(a) * s2, cyMid + Math.sin(a) * s2);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      ctx.restore();
    }

    // Crystalline ice-root ground cage when rooted by Ice Q.
    if (rooted) {
      ctx.save();
      const cageR = r * 1.16;
      traceGroundRingPx(ctx, p.x, p.y + r * 0.04, cageR, camera);
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -(timeSec * 22);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.82)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.setLineDash([]);
      for (let k = 0; k < 8; k += 1) {
        const a = (k / 8) * Math.PI * 2 + timeSec * 0.22;
        const cx = p.x + Math.cos(a) * cageR;
        const cy = p.y + r * 0.04 + Math.sin(a) * cageR * aspect;
        const ch = r * (0.5 + (k % 3) * 0.16);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a + Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, -ch);
        ctx.lineTo(r * 0.16, -ch * 0.15);
        ctx.lineTo(r * 0.1, ch * 0.5);
        ctx.lineTo(-r * 0.1, ch * 0.5);
        ctx.lineTo(-r * 0.16, -ch * 0.15);
        ctx.closePath();
        const iceGrad = ctx.createLinearGradient(-r * 0.16, 0, r * 0.16, 0);
        iceGrad.addColorStop(0, 'rgba(186, 230, 253, 0.92)');
        iceGrad.addColorStop(0.5, 'rgba(224, 242, 254, 0.96)');
        iceGrad.addColorStop(1, 'rgba(56, 189, 248, 0.88)');
        ctx.fillStyle = iceGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(14, 165, 233, 0.9)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, -ch * 0.9);
        ctx.lineTo(r * 0.04, 0);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
      traceGroundRingPx(ctx, p.x, p.y + r * 0.04, cageR * 0.86, camera);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.38)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // Stunned: golden isometric ground rings + orbiting stars overhead.
    if (stunned) {
      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 10);
      for (let k = 0; k < 2; k += 1) {
        const rr = r * (1.12 + k * 0.18) + pulse * 3;
        traceGroundRingPx(ctx, bodyX, bodyY, rr, camera);
        ctx.strokeStyle = `rgba(251, 191, 36, ${(0.72 - k * 0.3) * (0.65 + 0.35 * pulse)})`;
        ctx.lineWidth = 3 - k;
        ctx.shadowColor = 'rgba(251, 191, 36, 0.9)';
        ctx.shadowBlur = 12;
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      for (let k = 0; k < 4; k += 1) {
        const a = timeSec * 4.2 + (k * Math.PI * 2) / 4;
        const sx = bodyX + Math.cos(a) * r * 0.92;
        const sy = bodyY - r * 1.34 + Math.sin(a) * r * 0.22;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(timeSec * 2 + k);
        traceStar(ctx, 0, 0, 4, 5.4, 2.2);
        ctx.fillStyle = '#fde68a';
        ctx.shadowColor = 'rgba(251, 191, 36, 0.95)';
        ctx.shadowBlur = 7;
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Ignite flames around the dummy's isometric base.
    if (ignited && alive) {
      ctx.save();
      for (let k = 0; k < 7; k += 1) {
        const a = (k / 7) * Math.PI * 2 + Math.sin(timeSec * 2 + k) * 0.12;
        const fx = p.x + Math.cos(a) * r * 0.98;
        const fy = p.y + Math.sin(a) * r * 0.72 * aspect + r * 0.04;
        const flick = 0.65 + 0.35 * Math.sin(timeSec * 11 + k * 1.7);
        const fh = r * 0.62 * flick;
        const fw = r * 0.2 * flick;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(Math.atan2(Math.sin(a) * aspect, Math.cos(a)) - Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, -fh);
        ctx.quadraticCurveTo(fw * 1.25, -fh * 0.35, 0, fh * 0.22);
        ctx.quadraticCurveTo(-fw * 1.25, -fh * 0.35, 0, -fh);
        ctx.closePath();
        const flameGrad = ctx.createLinearGradient(0, -fh, 0, fh * 0.2);
        flameGrad.addColorStop(0, 'rgba(254, 240, 138, 0.9)');
        flameGrad.addColorStop(0.45, 'rgba(249, 115, 22, 0.85)');
        flameGrad.addColorStop(1, 'rgba(220, 38, 38, 0.25)');
        ctx.fillStyle = flameGrad;
        ctx.shadowColor = 'rgba(249, 115, 22, 0.9)';
        ctx.shadowBlur = 9;
        ctx.fill();
        ctx.restore();
      }
      for (let k = 0; k < 5; k += 1) {
        const life = ((timeSec * 0.85 + k * 0.23) % 1 + 1) % 1;
        const ex = p.x + Math.sin(k * 6.1 + timeSec * 1.3) * r * 0.85;
        const ey = p.y - life * r * 1.6 + r * 0.2;
        ctx.beginPath();
        ctx.arc(ex, ey, Math.max(1.1, r * 0.05 * (1 - life * 0.6)), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(253, 186, 116, ${0.85 * (1 - life)})`;
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();

    // Crisp red isometric hover ring.
    if (hovered) {
      ctx.save();
      ctx.shadowColor = 'rgba(239, 68, 68, 0.9)';
      ctx.shadowBlur = 10;
      traceGroundRingPx(ctx, p.x, p.y, r * 1.06, camera);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }

    this.drawDummyHud(ctx, camera, dummy, p, r, alive, ignited, frame.timeMs);
  }

  private drawDummyHud(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    dummy: DummyState,
    p: Vec2,
    r: number,
    alive: boolean,
    ignited: boolean,
    timeMs: number,
  ): void {
    // Delayed visual damage-drain ghost (purely visual, ~220 ms smooth decay).
    let drain = this.dummyDrainHp.get(dummy.id);
    if (!drain || timeMs < drain.lastMs || dummy.hp > drain.hp + 0.5) {
      drain = { hp: dummy.hp, lastMs: timeMs };
      this.dummyDrainHp.set(dummy.id, drain);
    } else if (drain.hp > dummy.hp) {
      const drainMs = 220;
      const dt = clamp(timeMs - drain.lastMs, 0, 100);
      const k = clamp((dt / drainMs) * 4, 0, 1);
      drain.hp = Math.max(dummy.hp, drain.hp - (drain.hp - dummy.hp) * k);
      drain.lastMs = timeMs;
    } else {
      drain.hp = dummy.hp;
      drain.lastMs = timeMs;
    }

    const maxHp = Math.max(1, dummy.maxHp);
    const pct = clamp(dummy.hp / maxHp, 0, 1);
    const drainPct = clamp(Math.max(pct, drain.hp / maxHp), 0, 1);

    const totalW = 110;
    const barW = 88;
    const barH = 9;
    const frameH = 15;
    const bx = clamp(p.x - totalW / 2, 6, Math.max(6, camera.width - totalW - 6));
    const by = clamp(p.y - r * 1.65 - 24, 36, Math.max(36, camera.height - 60));
    const barX = bx + 20;
    const barY = by + 3;

    // Outer dark frame + steel rim.
    roundRectPath(ctx, bx, by, totalW, frameH, 3);
    ctx.fillStyle = '#0b0f14';
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Left dark target badge (18 x 13) with red diamond glyph.
    roundRectPath(ctx, bx + 1, by + 1, 18, 13, 2);
    ctx.fillStyle = '#11171f';
    ctx.fill();
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.save();
    ctx.translate(bx + 10, by + 7.5);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-3, -3, 6, 6);
    ctx.strokeStyle = 'rgba(8, 10, 14, 0.9)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-3, -3, 6, 6);
    ctx.restore();

    // Bar track.
    roundRectPath(ctx, barX, barY, barW, barH, 1.5);
    ctx.fillStyle = '#111827';
    ctx.fill();

    // Delayed white-gold damage ghost bar.
    if (drainPct > 0.001) {
      const ghostW = barW * drainPct;
      ctx.save();
      roundRectPath(ctx, barX, barY, barW, barH, 1.5);
      ctx.clip();
      const gg = ctx.createLinearGradient(0, barY, 0, barY + barH);
      gg.addColorStop(0, '#fef3c7');
      gg.addColorStop(0.55, '#fbbf24');
      gg.addColorStop(1, '#d97706');
      ctx.fillStyle = gg;
      ctx.fillRect(barX, barY, ghostW, barH);
      ctx.restore();
    }

    // Enemy crimson HP fill (ALWAYS red, never green).
    if (pct > 0) {
      const fillW = Math.max(1, barW * pct);
      ctx.save();
      roundRectPath(ctx, barX, barY, barW, barH, 1.5);
      ctx.clip();
      const hg = ctx.createLinearGradient(0, barY, 0, barY + barH);
      hg.addColorStop(0, '#f87171');
      hg.addColorStop(0.45, '#dc2626');
      hg.addColorStop(1, '#991b1b');
      ctx.fillStyle = hg;
      ctx.fillRect(barX, barY, fillW, barH);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(barX, barY, fillW, Math.max(1, barH * 0.34));
      ctx.restore();
    }

    // Exact League 100-HP ticks & 1000-HP dividers.
    ctx.save();
    ctx.strokeStyle = 'rgba(8, 10, 14, 0.82)';
    for (let hpTick = 100; hpTick < dummy.maxHp; hpTick += 100) {
      const tx = barX + barW * (hpTick / maxHp);
      ctx.lineWidth = hpTick % 1000 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(tx, barY);
      ctx.lineTo(tx, barY + barH);
      ctx.stroke();
    }
    ctx.restore();

    // 50% Rock-execute notch + top amber diamond.
    const nx = barX + barW * 0.5;
    const below = alive && pct < 0.5;
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.008);
    ctx.save();
    ctx.strokeStyle = 'rgba(4, 6, 10, 0.95)';
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(nx, barY - 2.5);
    ctx.lineTo(nx, barY + barH + 2.5);
    ctx.stroke();
    ctx.strokeStyle = below ? `rgba(251, 191, 36, ${0.82 + 0.18 * pulse})` : '#fbbf24';
    ctx.lineWidth = 1.8;
    if (below) {
      ctx.shadowColor = 'rgba(245, 158, 11, 0.95)';
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    ctx.moveTo(nx, barY - 2.5);
    ctx.lineTo(nx, barY + barH + 2.5);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(nx, barY - 3.5);
    ctx.lineTo(nx - 3.8, barY - 7.5);
    ctx.lineTo(nx, barY - 10);
    ctx.lineTo(nx + 3.8, barY - 7.5);
    ctx.closePath();
    ctx.fillStyle = below ? '#fde68a' : '#fbbf24';
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 12, 4, 0.85)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Subtle steel rim highlight around the HP bar.
    roundRectPath(ctx, barX, barY, barW, barH, 1.5);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (!alive) return;

    // Overhead League white CC duration bar (STUNNED / ROOTED).
    if (dummy.stunTimer > 0 || dummy.rootTimer > 0 || dummy.isStunned || dummy.isRooted) {
      const isStun = dummy.stunTimer > 0 || dummy.isStunned;
      const label = isStun ? 'STUNNED' : 'ROOTED';
      const ccTimer = Math.max(dummy.stunTimer, dummy.rootTimer);
      const ccFrac = clamp(ccTimer / 1.0, 0, 1);
      const ccW = 64;
      const ccH = 4;
      const ccX = clamp(p.x - ccW / 2, 6, Math.max(6, camera.width - ccW - 6));
      const ccY = by - 20;
      ctx.save();
      ctx.font = `800 9px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(4, 7, 12, 0.92)';
      ctx.strokeText(label, ccX + ccW / 2, ccY - 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, ccX + ccW / 2, ccY - 4);
      roundRectPath(ctx, ccX, ccY, ccW, ccH, 2);
      ctx.fillStyle = 'rgba(8, 10, 14, 0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.7)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (ccFrac > 0) {
        roundRectPath(ctx, ccX + 0.5, ccY + 0.5, Math.max(1, (ccW - 1) * ccFrac), ccH - 1, 1.5);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
      ctx.restore();
    }

    // Compact non-CC status badges under the HP bar (ignite / slow only).
    const badges: Array<{ text: string; rgb: Rgb }> = [];
    if (ignited) badges.push({ text: 'IGNITE', rgb: [249, 115, 22] });
    if (dummy.slowTimer > 0 && dummy.rootTimer <= 0 && dummy.stunTimer <= 0) {
      badges.push({ text: `SLOW ${dummy.slowTimer.toFixed(1)}s`, rgb: [148, 163, 184] });
    }
    if (badges.length === 0) return;

    ctx.save();
    ctx.font = `700 8.5px ${FONT_STACK}`;
    const padX = 5;
    const gap = 4;
    const widths = badges.map((b) => Math.ceil(ctx.measureText(b.text).width + padX * 2));
    const total = widths.reduce((a, b) => a + b, 0) + gap * (badges.length - 1);
    let x = clamp(p.x - total / 2, 6, Math.max(6, camera.width - total - 6));
    const y = by + frameH + 8;
    for (let i = 0; i < badges.length; i += 1) {
      const badge = badges[i]!;
      const w = widths[i]!;
      roundRectPath(ctx, x, y - 6.5, w, 13, 6.5);
      ctx.fillStyle = 'rgba(7, 11, 17, 0.86)';
      ctx.fill();
      ctx.strokeStyle = rgba(badge.rgb, 0.85);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = rgba(badge.rgb, 0.98);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge.text, x + padX, y + 0.4);
      x += w + gap;
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Qiyana
  // -------------------------------------------------------------------------

  private drawQiyana(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    const champ = state.qiyana;
    const p = camera.worldToScreen(champ.pos);
    const r = Math.max(7, champ.radius * camera.scale);
    const aspect = groundAspect(camera);
    const timeMs = frame.timeMs;
    const timeSec = timeMs / 1000;
    const rgb = elementRgb(champ.element);
    const hasElement = champ.element !== 'none';

    // Facing angle in radians (fallback to sim facing vector).
    let faceAngle = champ.facingAngle;
    if (!Number.isFinite(faceAngle)) {
      const f = champ.facing;
      faceAngle =
        Number.isFinite(f.x) && Number.isFinite(f.y) && Math.hypot(f.x, f.y) > 1e-4
          ? Math.atan2(f.y, f.x)
          : 0;
    }
    const faceX = Math.cos(faceAngle);
    const faceY = Math.sin(faceAngle);
    const faceDirSign = faceX >= 0 ? 1 : -1;

    const dashing = Boolean(champ.wDash || champ.eDash);
    const rWindup = Boolean(champ.rCast && champ.rCast.phase === 'windup');
    let aaT = 0;
    if (champ.aa.phase === 'windup') {
      aaT = clamp(champ.aa.elapsedMs / Math.max(1, champ.aa.windupMs), 0, 1);
    } else if (champ.aa.phase === 'backswing') {
      aaT = clamp(
        1 - (champ.aa.elapsedMs - champ.aa.windupMs) / Math.max(1, champ.aa.backswingMs),
        0,
        1,
      );
    }
    let qCastT = 0;
    for (let i = state.events.length - 1; i >= 0; i -= 1) {
      const ev = state.events[i]!;
      if (timeMs - ev.timeMs > 700) break;
      if (ev.type === 'Q_CAST') {
        const age = timeMs - ev.timeMs;
        if (age >= 0 && age < 230) qCastT = 1 - age / 230;
        break;
      }
    }
    const slashT = Math.max(aaT, qCastT);
    const slashLunge = slashT > 0 ? Math.sin(slashT * Math.PI) : 0;
    const rWindT =
      rWindup && champ.rCast
        ? clamp(champ.rCast.elapsedWindupMs / Math.max(1, champ.rCast.windupMs), 0, 1)
        : 0;
    const stealthAlpha = champ.stealthed ? 0.72 : 1;

    // --- Isometric ground-plane auras and rings ---
    // Subtle auto-attack range ring (150 u edge-to-edge => 215 u center radius).
    ctx.save();
    traceGroundEllipse(ctx, camera, champ.pos, champ.radius + AA_EDGE_RANGE);
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Dash streaks under the champion model (no dashed future-path line during E dash).
    if (champ.wDash) {
      this.drawDashStreak(ctx, camera, champ.wDash.from, champ.pos, rgb, 7);
    }
    if (champ.eDash) {
      this.drawDashStreak(ctx, camera, champ.eDash.from, champ.pos, [251, 191, 36], 8);
      const eFromP = camera.worldToScreen(champ.eDash.from);
      const eDx = p.x - eFromP.x;
      const eDy = p.y - eFromP.y;
      const eLen = Math.hypot(eDx, eDy);
      if (eLen > 2) {
        const eUx = eDx / eLen;
        const eUy = eDy / eLen;
        const eAng = Math.atan2(champ.eDash.dir.y, champ.eDash.dir.x);
        for (let k = 1; k <= 3; k += 1) {
          const back = Math.min(eLen, k * r * 0.6);
          drawChampionGhost(ctx, p.x - eUx * back, p.y - eUy * back, r, eAng, rgb, 0.26 - k * 0.055);
        }
      }
    }

    // Soft elemental ground halo (isometric elliptical wash).
    if (hasElement) {
      fillGroundGlow(ctx, p.x, p.y, r * 2.1, camera, [
        [0, rgba(rgb, 0.2)],
        [0.6, rgba(rgb, 0.08)],
        [1, rgba(rgb, 0)],
      ]);
    }

    // Terrain proximity MS boost motes orbiting the champion (isometric ring).
    if (champ.terrainMsBoost && hasElement) {
      for (let k = 0; k < 5; k += 1) {
        const a = timeSec * 2.4 + (k * Math.PI * 2) / 5;
        const rr = r + 9 + Math.sin(timeSec * 3 + k) * 3;
        const mx = p.x + Math.cos(a) * rr;
        const my = p.y + Math.sin(a) * rr * aspect;
        ctx.beginPath();
        ctx.arc(mx, my, 1.9, 0, Math.PI * 2);
        ctx.fillStyle = rgba(rgb, 0.8);
        ctx.fill();
      }
    }

    // Grounded foot shadow ellipse (rx = 0.72r, ry = 0.72r * 0.83).
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(p.x + r * 0.02, p.y, r * 0.72, r * 0.72 * aspect, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.46)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 0.46, r * 0.46 * aspect, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fill();
    ctx.restore();

    // Clean League ground selection ring at her feet (no heavy ticks).
    ctx.save();
    traceGroundRingPx(ctx, p.x, p.y, r, camera);
    ctx.strokeStyle = rgba(hasElement ? rgb : [148, 210, 240], 0.34);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // Walking gait values.
    const walking = champ.isMoving && !dashing;
    const speed = Math.hypot(champ.velocity.x, champ.velocity.y);
    const gaitSpeed = 0.011 + clamp(speed / 2600, 0, 0.45) * 0.006;
    const gaitPhase = timeMs * gaitSpeed;
    const stride = walking ? Math.sin(gaitPhase) : 0;
    const torsoBob =
      (walking ? Math.abs(Math.sin(gaitPhase)) * r * 0.055 : Math.sin(timeSec * 2.2) * r * 0.02) +
      (dashing ? r * 0.04 : 0) +
      (slashT > 0 ? Math.sin(slashT * Math.PI) * r * 0.03 : 0);
    const lunge = slashT > 0 ? slashLunge * r * 0.26 : dashing ? r * 0.14 : 0;
    const torsoX =
      p.x +
      faceX * lunge +
      (rWindT > 0 ? -faceDirSign * r * 0.05 * Math.sin(rWindT * Math.PI) : 0);
    const torsoY = p.y - r * 0.66 - torsoBob;

    // Giant centered Ohmlatl ring geometry: ringR = 0.94r, tilted scale(1, 0.88).
    const ringR = r * 0.94;
    const ringX =
      p.x +
      faceX * r * 0.14 +
      faceX * r * 0.48 * slashLunge +
      (dashing ? faceX * r * 0.14 : 0);
    const ringY =
      p.y - r * 0.56 - torsoBob + faceY * r * 0.48 * aspect * slashLunge;

    ctx.save();
    ctx.globalAlpha = stealthAlpha;

    // ===== Compact royal sash trailing behind (max length 0.82 * r) =====
    {
      const moving = walking || dashing;
      const sashLen = r * (moving ? 0.82 : 0.68);
      const wave = Math.sin(timeSec * 4.1 + (walking ? gaitPhase * 1.6 : 0));
      const wave2 = Math.sin(timeSec * 5.2 + 1.3 + (walking ? gaitPhase * 1.6 : 0));
      ctx.save();
      ctx.translate(torsoX, torsoY + r * 0.26);
      ctx.scale(faceDirSign, 1);
      ctx.beginPath();
      ctx.moveTo(-r * 0.05, -r * 0.12);
      ctx.quadraticCurveTo(
        -sashLen * 0.52,
        -r * 0.24 + wave * r * 0.08,
        -sashLen,
        -r * 0.12 + wave * r * 0.13,
      );
      ctx.quadraticCurveTo(
        -sashLen * 0.9,
        r * 0.04 + wave2 * r * 0.1,
        -sashLen * 0.62,
        r * 0.18 + wave2 * r * 0.08,
      );
      ctx.quadraticCurveTo(-sashLen * 0.34, r * 0.25, -r * 0.05, r * 0.12);
      ctx.closePath();
      const sashGrad = ctx.createLinearGradient(-sashLen, 0, 0, 0);
      sashGrad.addColorStop(0, '#064e3b');
      sashGrad.addColorStop(0.45, '#047857');
      sashGrad.addColorStop(0.8, '#0f766e');
      sashGrad.addColorStop(1, '#022c22');
      ctx.fillStyle = sashGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
      ctx.lineWidth = Math.max(1, r * 0.05);
      ctx.stroke();
      // Ivory inner stripe.
      ctx.beginPath();
      ctx.moveTo(-r * 0.06, -r * 0.04);
      ctx.quadraticCurveTo(-sashLen * 0.5, -r * 0.1 + wave * r * 0.06, -sashLen * 0.72, wave * r * 0.08);
      ctx.quadraticCurveTo(-sashLen * 0.55, r * 0.06, -r * 0.06, r * 0.05);
      ctx.closePath();
      ctx.fillStyle = 'rgba(240, 253, 244, 0.25)';
      ctx.fill();
      ctx.restore();
    }

    // ===== Grounded striding boots / legs below the waist =====
    {
      const hipY = p.y - r * 0.4 - torsoBob * 0.35;
      for (const side of [-1, 1] as const) {
        const phaseSign = side === 1 ? 1 : -1;
        const swing = stride * r * 0.2 * phaseSign + faceX * r * 0.06;
        const footLift =
          Math.max(0, Math.sin(gaitPhase * phaseSign)) * (walking ? 1 : 0) * r * 0.06;
        const hipX = torsoX + side * r * 0.1;
        const footX = p.x + side * r * 0.12 + swing + faceX * r * 0.04;
        const footY = p.y - footLift;
        // Leg (dark slate legging).
        ctx.beginPath();
        ctx.moveTo(hipX, hipY);
        ctx.quadraticCurveTo(hipX + swing * 0.35, (hipY + footY) / 2, footX, footY - r * 0.06);
        ctx.strokeStyle = side === 1 ? '#1e293b' : '#172033';
        ctx.lineWidth = Math.max(2.2, r * 0.16);
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.32)';
        ctx.lineWidth = Math.max(0.9, r * 0.045);
        ctx.stroke();
        // Grounded armored boot with gold toe cap.
        ctx.save();
        ctx.translate(footX + faceX * r * 0.05, footY - r * 0.02);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.2, r * 0.105, 0, 0, Math.PI * 2);
        const bootGrad = ctx.createLinearGradient(-r * 0.18, 0, r * 0.2, 0);
        bootGrad.addColorStop(0, '#0f172a');
        bootGrad.addColorStop(0.65, '#1f2937');
        bootGrad.addColorStop(1, '#d99b38');
        ctx.fillStyle = bootGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.62)';
        ctx.lineWidth = Math.max(0.9, r * 0.035);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(faceDirSign * r * 0.14, 0, r * 0.055, r * 0.07, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fill();
        ctx.restore();
      }
    }

    // ===== Signature giant Ohmlatl ring-blade framing her torso =====
    {
      const thick = Math.max(3.2, r * 0.15);
      const spin = timeSec * (hasElement ? 1.5 : 0.85) + slashT * 3.2;
      ctx.save();
      ctx.translate(ringX, ringY);
      ctx.scale(1, 0.88);

      // Dark outer contrast silhouette on all 4 states.
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = '#0b0f14';
      ctx.lineWidth = thick + 3.2;
      ctx.stroke();

      ctx.save();
      ctx.rotate(spin);

      if (champ.element === 'none') {
        // Base: burnished gold & polished steel + 4 crescent blade finials.
        const steel = ctx.createLinearGradient(-ringR, -ringR, ringR, ringR);
        steel.addColorStop(0, '#f8fafc');
        steel.addColorStop(0.35, '#e2e8f0');
        steel.addColorStop(0.62, '#94a3b8');
        steel.addColorStop(1, '#d9a944');
        ctx.save();
        ctx.shadowColor = 'rgba(251, 191, 36, 0.45)';
        ctx.shadowBlur = 5;
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = steel;
        ctx.lineWidth = thick;
        ctx.stroke();
        ctx.restore();
        // Antique gold inner rim.
        ctx.beginPath();
        ctx.arc(0, 0, ringR * 0.78, 0, Math.PI * 2);
        ctx.strokeStyle = '#d9962f';
        ctx.lineWidth = Math.max(1.4, thick * 0.3);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, ringR * 0.78, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(254, 243, 199, 0.7)';
        ctx.lineWidth = 1;
        ctx.stroke();
        for (let k = 0; k < 4; k += 1) {
          ctx.save();
          ctx.rotate((k * Math.PI) / 2);
          ctx.beginPath();
          ctx.moveTo(ringR * 0.82, -thick * 0.42);
          ctx.quadraticCurveTo(ringR * 1.24, -thick * 0.72, ringR * 1.38, 0);
          ctx.quadraticCurveTo(ringR * 1.18, thick * 0.68, ringR * 0.82, thick * 0.42);
          ctx.closePath();
          const bladeGrad = ctx.createLinearGradient(ringR * 0.82, 0, ringR * 1.38, 0);
          bladeGrad.addColorStop(0, '#cbd5e1');
          bladeGrad.addColorStop(0.55, '#f8fafc');
          bladeGrad.addColorStop(1, '#d9a944');
          ctx.fillStyle = bladeGrad;
          ctx.fill();
          ctx.strokeStyle = '#0b0f14';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        }
      } else if (champ.element === 'ice') {
        // Ice: electric frost-cyan rim + additive frost halo + crystalline facets.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.32)';
        ctx.lineWidth = thick + 7;
        ctx.stroke();
        ctx.restore();
        // Re-assert crisp dark contrast silhouette over the additive halo.
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = '#0b0f14';
        ctx.lineWidth = thick + 3.2;
        ctx.stroke();
        const iceGrad = ctx.createLinearGradient(-ringR, -ringR, ringR, ringR);
        iceGrad.addColorStop(0, '#ffffff');
        iceGrad.addColorStop(0.25, '#bae6fd');
        iceGrad.addColorStop(0.55, '#38bdf8');
        iceGrad.addColorStop(0.8, '#0284c7');
        iceGrad.addColorStop(1, '#e0f2fe');
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = iceGrad;
        ctx.lineWidth = thick;
        ctx.stroke();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.shadowColor = 'rgba(56, 189, 248, 0.95)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.75)';
        ctx.lineWidth = Math.max(1.2, thick * 0.24);
        ctx.stroke();
        ctx.restore();
        // Crystalline rim facets.
        for (let k = 0; k < 8; k += 1) {
          ctx.save();
          ctx.rotate((k * Math.PI) / 4);
          ctx.translate(ringR, 0);
          ctx.rotate(Math.PI / 4);
          const fs = thick * 0.72;
          ctx.beginPath();
          ctx.rect(-fs, -fs, fs * 2, fs * 2);
          ctx.fillStyle = k % 2 === 0 ? 'rgba(240, 249, 255, 0.95)' : 'rgba(186, 230, 253, 0.88)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }
        // Orbiting frost sparks.
        for (let k = 0; k < 4; k += 1) {
          const a = (k * Math.PI) / 2 + timeSec * 1.9;
          const orbR = ringR * 1.32 + Math.sin(timeSec * 2.6 + k) * r * 0.05;
          drawSnowflake(
            ctx,
            Math.cos(a) * orbR,
            Math.sin(a) * orbR,
            Math.max(2.4, r * 0.08),
            timeSec * 1.5 + k,
            'rgba(224, 242, 254, 0.9)',
            1.1,
          );
        }
      } else if (champ.element === 'rock') {
        // Rock: molten earth-amber rim + obsidian shards.
        const rockGrad = ctx.createLinearGradient(-ringR, -ringR, ringR, ringR);
        rockGrad.addColorStop(0, '#fef08a');
        rockGrad.addColorStop(0.28, '#f59e0b');
        rockGrad.addColorStop(0.58, '#c2410c');
        rockGrad.addColorStop(0.82, '#292524');
        rockGrad.addColorStop(1, '#f59e0b');
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = rockGrad;
        ctx.lineWidth = thick;
        ctx.stroke();
        // Molten glowing cracks.
        for (let k = 0; k < 8; k += 1) {
          const a = (k * Math.PI) / 4 + 0.15;
          ctx.beginPath();
          ctx.arc(0, 0, ringR, a, a + 0.3);
          ctx.strokeStyle = k % 2 === 0 ? '#fbbf24' : '#fef08a';
          ctx.lineWidth = Math.max(1.4, thick * 0.22);
          ctx.shadowColor = 'rgba(245, 158, 11, 0.95)';
          ctx.shadowBlur = 7;
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
        // Jagged obsidian-amber outer shards.
        for (let k = 0; k < 6; k += 1) {
          const jag = k % 2 === 0 ? 1 : 0.72;
          ctx.save();
          ctx.rotate((k * Math.PI) / 3);
          ctx.beginPath();
          ctx.moveTo(ringR * 0.86, -thick * 0.45);
          ctx.lineTo(ringR + ringR * 0.36 * jag, -thick * 0.08);
          ctx.lineTo(ringR * 0.86, thick * 0.5);
          ctx.closePath();
          const shardGrad = ctx.createLinearGradient(ringR, 0, ringR * 1.4, 0);
          shardGrad.addColorStop(0, '#292524');
          shardGrad.addColorStop(0.55, '#c2410c');
          shardGrad.addColorStop(1, '#fde68a');
          ctx.fillStyle = shardGrad;
          ctx.fill();
          ctx.strokeStyle = '#0b0f14';
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.restore();
        }
        // Orbiting obsidian-amber rock shards.
        for (let k = 0; k < 4; k += 1) {
          const a = (k * Math.PI) / 2 + timeSec * 1.4;
          const orbR = ringR * 1.36 + Math.sin(timeSec * 3 + k) * r * 0.05;
          ctx.save();
          ctx.translate(Math.cos(a) * orbR, Math.sin(a) * orbR);
          ctx.rotate(a * 1.7 + timeSec * 2.2);
          ctx.beginPath();
          ctx.moveTo(-r * 0.09, -r * 0.075);
          ctx.lineTo(r * 0.09, -r * 0.1);
          ctx.lineTo(r * 0.12, r * 0.03);
          ctx.lineTo(-r * 0.02, r * 0.11);
          ctx.lineTo(-r * 0.11, r * 0.025);
          ctx.closePath();
          ctx.fillStyle = '#292524';
          ctx.fill();
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.2;
          ctx.shadowColor = 'rgba(245, 158, 11, 0.9)';
          ctx.shadowBlur = 5;
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.restore();
        }
      } else {
        // Grass: luminous chartreuse-emerald ring that pops over green SR grass.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(190, 242, 100, 0.32)';
        ctx.lineWidth = thick + 7;
        ctx.stroke();
        ctx.restore();
        // Re-assert crisp dark contrast silhouette so the ring pops over SR grass.
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = '#0b0f14';
        ctx.lineWidth = thick + 3.2;
        ctx.stroke();
        const jadeGrad = ctx.createLinearGradient(-ringR, -ringR, ringR, ringR);
        jadeGrad.addColorStop(0, '#ecfccb');
        jadeGrad.addColorStop(0.32, '#86efac');
        jadeGrad.addColorStop(0.68, '#22c55e');
        jadeGrad.addColorStop(1, '#15803d');
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = jadeGrad;
        ctx.lineWidth = thick;
        ctx.stroke();
        ctx.save();
        ctx.shadowColor = 'rgba(190, 242, 100, 0.95)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(236, 252, 203, 0.78)';
        ctx.lineWidth = Math.max(1.2, thick * 0.22);
        ctx.stroke();
        ctx.restore();
        // Leaf blades around the ring.
        for (let k = 0; k < 6; k += 1) {
          ctx.save();
          ctx.rotate((k * Math.PI) / 3);
          ctx.beginPath();
          ctx.ellipse(ringR * 1.2, 0, ringR * 0.34, thick * 0.56, 0.45, 0, Math.PI * 2);
          ctx.fillStyle = k % 2 === 0 ? '#bef264' : '#86efac';
          ctx.shadowColor = 'rgba(190, 242, 100, 0.85)';
          ctx.shadowBlur = 6;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(5, 46, 22, 0.85)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.restore();
        }
        // Bright swirling wind-leaf light arcs.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 2; k += 1) {
          const a0 = timeSec * (2.6 + k * 1.4) * (k === 0 ? 1 : -1);
          ctx.beginPath();
          ctx.arc(0, 0, ringR * (0.88 + k * 0.18), a0, a0 + 1.15);
          ctx.strokeStyle = rgba([190, 242, 100], 0.85 - k * 0.25);
          ctx.lineWidth = Math.max(1.8, thick * 0.36);
          ctx.shadowColor = 'rgba(190, 242, 100, 0.9)';
          ctx.shadowBlur = 8;
          ctx.stroke();
        }
        ctx.restore();
        // Swirling leaf-wind motes.
        for (let k = 0; k < 4; k += 1) {
          const a = k * ((Math.PI * 2) / 4) + timeSec * 2.4;
          const orbR = ringR * 1.36 + Math.sin(timeSec * 2.8 + k) * r * 0.06;
          ctx.save();
          ctx.translate(Math.cos(a) * orbR, Math.sin(a) * orbR);
          ctx.rotate(a + timeSec * 2.2);
          ctx.beginPath();
          ctx.ellipse(0, 0, Math.max(2.4, r * 0.095), Math.max(1.2, r * 0.042), 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(236, 252, 203, 0.92)';
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore(); // spin
      ctx.restore(); // ring translate/scale
    }

    // ===== Compact 3/4 upright champion body =====
    // Back/left balancing arm.
    {
      const shY = torsoY - r * 0.22;
      const lsX = torsoX - faceDirSign * r * 0.2;
      const lhX = torsoX - faceDirSign * r * 0.4;
      const lhY = shY + r * 0.3;
      ctx.beginPath();
      ctx.moveTo(lsX, shY);
      ctx.quadraticCurveTo(lsX - faceDirSign * r * 0.12, shY + r * 0.14, lhX, lhY);
      ctx.strokeStyle = '#065f46';
      ctx.lineWidth = Math.max(2, r * 0.14);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(lhX, lhY, Math.max(1.6, r * 0.07), 0, Math.PI * 2);
      ctx.fillStyle = '#f1c9a5';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.65)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Sculpted slender emerald/ivory/gold torso (halfW = 0.28r, height ~0.62r).
    {
      const tw = r * 0.28;
      ctx.save();
      ctx.translate(torsoX, torsoY);
      if (dashing) ctx.rotate(faceDirSign * 0.1);
      if (rWindT > 0) ctx.rotate(Math.sin(timeSec * 18) * 0.02 * rWindT);

      ctx.beginPath();
      ctx.moveTo(-tw * 0.92, -r * 0.26);
      ctx.quadraticCurveTo(-tw * 1.12, r * 0.02, -tw * 0.82, r * 0.34);
      ctx.lineTo(tw * 0.82, r * 0.34);
      ctx.quadraticCurveTo(tw * 1.12, r * 0.02, tw * 0.92, -r * 0.26);
      ctx.quadraticCurveTo(tw * 0.62, -r * 0.38, 0, -r * 0.36);
      ctx.quadraticCurveTo(-tw * 0.62, -r * 0.38, -tw * 0.92, -r * 0.26);
      ctx.closePath();
      const tunicGrad = ctx.createLinearGradient(-tw, -r * 0.34, tw, r * 0.34);
      tunicGrad.addColorStop(0, '#065f46');
      tunicGrad.addColorStop(0.4, '#047857');
      tunicGrad.addColorStop(0.75, '#0f766e');
      tunicGrad.addColorStop(1, '#052e2b');
      ctx.fillStyle = tunicGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = Math.max(1.3, r * 0.06);
      ctx.stroke();

      // Ivory front tunic panel + gold trim (facing side).
      ctx.beginPath();
      ctx.moveTo(faceDirSign * tw * 0.62, -r * 0.2);
      ctx.quadraticCurveTo(faceDirSign * tw * 0.42, 0, faceDirSign * tw * 0.58, r * 0.24);
      ctx.quadraticCurveTo(0, r * 0.34, -faceDirSign * tw * 0.32, r * 0.2);
      ctx.quadraticCurveTo(-faceDirSign * tw * 0.16, 0, -faceDirSign * tw * 0.3, -r * 0.18);
      ctx.closePath();
      const panelGrad = ctx.createLinearGradient(0, -r * 0.24, 0, r * 0.32);
      panelGrad.addColorStop(0, 'rgba(255, 251, 235, 0.92)');
      panelGrad.addColorStop(0.65, 'rgba(240, 253, 244, 0.76)');
      panelGrad.addColorStop(1, 'rgba(209, 250, 229, 0.55)');
      ctx.fillStyle = panelGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(217, 155, 56, 0.8)';
      ctx.lineWidth = Math.max(0.9, r * 0.035);
      ctx.stroke();

      // Central emerald gem set in gold.
      ctx.beginPath();
      ctx.arc(faceDirSign * tw * 0.12, -r * 0.04, r * 0.075, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(faceDirSign * tw * 0.12, -r * 0.04, r * 0.045, 0, Math.PI * 2);
      ctx.fillStyle = hasElement ? rgba(rgb, 0.95) : '#10b981';
      ctx.fill();

      // Gold belt across the waist.
      ctx.beginPath();
      ctx.moveTo(-tw * 0.94, r * 0.24);
      ctx.quadraticCurveTo(0, r * 0.36, tw * 0.94, r * 0.24);
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.9)';
      ctx.lineWidth = Math.max(1.6, r * 0.085);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = Math.max(0.8, r * 0.03);
      ctx.stroke();

      // Gold-trimmed emerald shoulder pauldrons.
      for (const side of [-1, 1] as const) {
        ctx.save();
        ctx.translate(side * tw * 0.95, -r * 0.24);
        ctx.rotate(side * -0.15);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.17, r * 0.13, 0, 0, Math.PI * 2);
        const plateGrad = ctx.createRadialGradient(-r * 0.05, -r * 0.04, r * 0.015, 0, 0, r * 0.18);
        plateGrad.addColorStop(0, '#34d399');
        plateGrad.addColorStop(0.55, '#047857');
        plateGrad.addColorStop(1, '#022c22');
        ctx.fillStyle = plateGrad;
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = Math.max(1.1, r * 0.05);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // Right/front arm reaching to the ring grip.
    {
      const shY = torsoY - r * 0.2;
      const rsX = torsoX + faceDirSign * r * 0.22;
      const toBodyAng = Math.atan2((torsoY - ringY) / 0.88, torsoX - ringX);
      const gripX = ringX + Math.cos(toBodyAng) * ringR * 0.8;
      const gripY = ringY + Math.sin(toBodyAng) * ringR * 0.88 * 0.8;
      ctx.beginPath();
      ctx.moveTo(rsX, shY);
      ctx.quadraticCurveTo(
        (rsX + gripX) / 2 + faceDirSign * r * 0.04,
        (shY + gripY) / 2 + r * 0.08,
        gripX,
        gripY,
      );
      ctx.strokeStyle = '#047857';
      ctx.lineWidth = Math.max(2.2, r * 0.145);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo((rsX + gripX) / 2, (shY + gripY) / 2);
      ctx.lineTo(gripX, gripY);
      ctx.strokeStyle = '#f1c9a5';
      ctx.lineWidth = Math.max(1.6, r * 0.095);
      ctx.stroke();
      // Hand gripping the ring rim.
      ctx.beginPath();
      ctx.arc(gripX, gripY, Math.max(2, r * 0.085), 0, Math.PI * 2);
      ctx.fillStyle = '#f1c9a5';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.75)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Head at y = -1.04r: dark swept hair + face + 3-point gold tiara.
    {
      const headX = torsoX + faceX * r * 0.05;
      const headY = torsoY - r * 0.4;
      const headR = r * 0.24;
      // Swept dark hair silhouette trailing behind.
      const hairWave = Math.sin(timeSec * 3.4 + (walking ? gaitPhase * 1.4 : 0));
      ctx.beginPath();
      ctx.moveTo(headX + faceDirSign * headR * 0.55, headY - headR * 0.75);
      ctx.quadraticCurveTo(
        headX - faceDirSign * headR * 1.1,
        headY - headR * 1.05,
        headX - faceDirSign * headR * 1.65,
        headY - headR * 0.15 + hairWave * r * 0.05,
      );
      ctx.quadraticCurveTo(
        headX - faceDirSign * headR * 1.2,
        headY + headR * 0.42,
        headX - faceDirSign * headR * 0.35,
        headY + headR * 0.82,
      );
      ctx.quadraticCurveTo(
        headX + faceDirSign * headR * 0.35,
        headY + headR * 0.78,
        headX + faceDirSign * headR * 0.5,
        headY + headR * 0.15,
      );
      ctx.closePath();
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Face.
      ctx.beginPath();
      ctx.arc(headX, headY, headR * 0.86, 0, Math.PI * 2);
      const faceGrad = ctx.createRadialGradient(
        headX + faceDirSign * headR * 0.2,
        headY - headR * 0.2,
        headR * 0.08,
        headX,
        headY,
        headR,
      );
      faceGrad.addColorStop(0, '#f8e3cf');
      faceGrad.addColorStop(0.7, '#eac4a4');
      faceGrad.addColorStop(1, '#c99a78');
      ctx.fillStyle = faceGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Swept fringe over the back/top half of the head.
      ctx.beginPath();
      ctx.arc(headX, headY, headR * 0.9, Math.PI * 1.02, Math.PI * 1.92);
      ctx.quadraticCurveTo(
        headX - faceDirSign * headR * 0.05,
        headY - headR * 0.2,
        headX + faceDirSign * headR * 0.5,
        headY - headR * 0.35,
      );
      ctx.closePath();
      ctx.fillStyle = '#111827';
      ctx.fill();

      // Gleaming 3-point gold tiara.
      ctx.save();
      ctx.translate(headX, headY);
      ctx.beginPath();
      ctx.arc(0, 0, headR * 0.86, -Math.PI * 0.95, -Math.PI * 0.05);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = Math.max(1.4, r * 0.055);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.85)';
      ctx.lineWidth = Math.max(0.7, r * 0.02);
      ctx.stroke();
      for (const a of [-Math.PI / 2 - 0.62, -Math.PI / 2, -Math.PI / 2 + 0.62] as const) {
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        const bx = ux * headR * 0.84;
        const by = uy * headR * 0.84;
        const tipLen = a === -Math.PI / 2 ? headR * 0.62 : headR * 0.42;
        const tx = ux * (headR * 0.84 + tipLen);
        const ty = uy * (headR * 0.84 + tipLen);
        const px = -uy;
        const py = ux;
        ctx.beginPath();
        ctx.moveTo(bx + px * headR * 0.16, by + py * headR * 0.16);
        ctx.lineTo(tx, ty);
        ctx.lineTo(bx - px * headR * 0.16, by - py * headR * 0.16);
        ctx.closePath();
        ctx.fillStyle = a === -Math.PI / 2 ? '#fef08a' : '#fbbf24';
        ctx.shadowColor = 'rgba(251, 191, 36, 0.75)';
        ctx.shadowBlur = 5;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(120, 53, 15, 0.8)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // Center crest gem.
      ctx.beginPath();
      ctx.arc(faceDirSign * headR * 0.22, -headR * 0.8, headR * 0.15, 0, Math.PI * 2);
      ctx.fillStyle = hasElement ? rgba(rgb, 0.98) : '#34d399';
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = hasElement ? 7 : 3;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    // Additive sweeping crescent slash on AA / Q.
    if (slashT > 0) {
      const slashRgb: Rgb = hasElement ? rgb : [253, 224, 71];
      const ang = Math.atan2(faceY * aspect, faceX);
      ctx.save();
      ctx.translate(ringX, ringY);
      ctx.scale(1, 0.88);
      ctx.rotate(ang);
      ctx.globalCompositeOperation = 'lighter';
      const sweep = Math.sin(slashT * Math.PI);
      const arcR = ringR * (1.06 + (1 - slashT) * 0.45);
      const span = 0.85;
      ctx.beginPath();
      ctx.arc(0, 0, arcR, -span, span);
      ctx.strokeStyle = rgba(slashRgb, 0.62 * sweep + 0.12);
      ctx.lineWidth = Math.max(5, r * 0.24);
      ctx.shadowColor = rgba(slashRgb, 0.95);
      ctx.shadowBlur = 16;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, arcR * 0.94, -span * 0.9, span * 0.9);
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.72 * sweep + 0.1})`;
      ctx.lineWidth = Math.max(1.8, r * 0.075);
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.restore();
    }

    // Dramatic R windup sweeping dual-hand aura around the ring.
    if (rWindT > 0) {
      ctx.save();
      ctx.translate(ringX, ringY);
      ctx.scale(1, 0.88);
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k += 1) {
        const rr = ringR * (1.04 + k * 0.24 + rWindT * 0.22);
        const a0 = timeSec * (3 + k * 1.5) * (k % 2 === 0 ? 1 : -1);
        ctx.beginPath();
        ctx.arc(0, 0, rr, a0, a0 + Math.PI * (0.55 + 0.25 * rWindT));
        ctx.strokeStyle = rgba([251, 191, 36], (0.55 - k * 0.12) * (0.4 + 0.6 * rWindT));
        ctx.lineWidth = Math.max(2, r * (0.16 - k * 0.03));
        ctx.shadowColor = 'rgba(251, 191, 36, 0.9)';
        ctx.shadowBlur = 12;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Elemental imbue flash around her centered Ohmlatl ring during W siphon.
    if (state.wSiphon) {
      const elapsed = timeMs - state.wSiphon.startedAtMs;
      if (elapsed >= 0 && elapsed <= state.wSiphon.durationMs) {
        const sT = clamp(elapsed / Math.max(1, state.wSiphon.durationMs), 0, 1);
        const sRgb = elementRgb(state.wSiphon.element);
        const fade = 1 - sT;
        ctx.save();
        ctx.translate(ringX, ringY);
        ctx.scale(1, 0.88);
        ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 2; k += 1) {
          const rr = ringR * (0.94 + sT * 0.5 + k * 0.16);
          ctx.beginPath();
          ctx.arc(0, 0, rr, 0, Math.PI * 2);
          ctx.strokeStyle = rgba(k === 0 ? [255, 255, 255] : sRgb, (k === 0 ? 0.7 : 0.9) * fade);
          ctx.lineWidth = Math.max(1.6, r * (k === 0 ? 0.05 : 0.1));
          ctx.shadowColor = rgba(sRgb, 0.95);
          ctx.shadowBlur = 12;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    ctx.restore(); // model alpha frame

    // Stealth shimmer while inside a Grass canopy (isometric ground aura).
    if (champ.stealthed) {
      ctx.save();
      fillGroundGlow(ctx, p.x, p.y, r * 2.4, camera, [
        [0, 'rgba(34, 197, 94, 0.3)'],
        [0.55, 'rgba(34, 197, 94, 0.13)'],
        [1, 'rgba(34, 197, 94, 0)'],
      ]);
      traceGroundRingPx(ctx, p.x, p.y, r + 10, camera);
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -(timeSec * 18);
      ctx.strokeStyle = 'rgba(134, 239, 172, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
      for (let k = 0; k < 5; k += 1) {
        const a = timeSec * 1.1 + k * 1.7;
        const lr = r + 6 + Math.sin(timeSec * 2 + k) * 5;
        ctx.save();
        ctx.translate(
          p.x + Math.cos(a) * lr,
          p.y + Math.sin(a) * lr * aspect - timeSec * 3,
        );
        ctx.rotate(a);
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.6, 1.7, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(134, 239, 172, 0.55)';
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Authentic League self overhead HP/Mana/Level bar (replaces "QIYANA" pill).
    this.drawQiyanaSelfHud(ctx, camera, champ, p, r);
  }

  private drawQiyanaSelfHud(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    champ: SimState['qiyana'],
    p: Vec2,
    r: number,
  ): void {
    const totalW = 108;
    const frameH = 17;
    const bx = clamp(p.x - totalW / 2, 6, Math.max(6, camera.width - totalW - 6));
    const by = clamp(p.y - r * 1.55 - 24, 24, Math.max(24, camera.height - 44));

    // Outer frame: dark fill + 1px muted bronze border.
    roundRectPath(ctx, bx, by, totalW, frameH, 2.5);
    ctx.fillStyle = '#0b0f14';
    ctx.fill();
    ctx.strokeStyle = '#7b673e';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Left level badge (18 x 17).
    ctx.fillStyle = '#11171f';
    ctx.fillRect(bx + 1, by + 1, 17, frameH - 2);
    roundRectPath(ctx, bx + 1.5, by + 1.5, 15, frameH - 3, 2);
    ctx.strokeStyle = '#8e7646';
    ctx.lineWidth = 1;
    ctx.stroke();
    const lvlText = String(champ.level ?? 1);
    ctx.save();
    ctx.font = `800 10px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(4, 7, 12, 0.95)';
    ctx.strokeText(lvlText, bx + 9, by + frameH / 2 + 0.5);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(lvlText, bx + 9, by + frameH / 2 + 0.5);
    ctx.restore();

    const colX = bx + 19;
    const colW = 88;
    const hpY = by + 2.25;
    const hpH = 8;
    const manaY = hpY + hpH + 1;
    const manaH = 3.5;
    const hpPct = clamp(champ.hp / Math.max(1, champ.maxHp), 0, 1);
    const manaMax = (champ as { maxMana?: number }).maxMana ?? 400;
    const manaVal = (champ as { mana?: number }).mana ?? manaMax;
    const manaPct = clamp(manaVal / Math.max(1, manaMax), 0, 1);

    // Self HP bar (88 x 8) green gradient.
    ctx.fillStyle = '#111827';
    ctx.fillRect(colX, hpY, colW, hpH);
    if (hpPct > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(colX, hpY, colW * hpPct, hpH);
      ctx.clip();
      const hg = ctx.createLinearGradient(0, hpY, 0, hpY + hpH);
      hg.addColorStop(0, '#4ade80');
      hg.addColorStop(0.5, '#22c55e');
      hg.addColorStop(1, '#15803d');
      ctx.fillStyle = hg;
      ctx.fillRect(colX, hpY, colW, hpH);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(colX, hpY, colW, Math.max(1, hpH * 0.34));
      ctx.restore();
    }

    // 1px black 100-HP ticks & 2px 1000-HP dividers.
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    for (let h = 100; h < champ.maxHp; h += 100) {
      const tx = colX + colW * (h / Math.max(1, champ.maxHp));
      ctx.lineWidth = h % 1000 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(tx, hpY);
      ctx.lineTo(tx, hpY + hpH);
      ctx.stroke();
    }
    ctx.restore();

    // 1px dark separator between HP and mana.
    ctx.fillStyle = '#0b0f14';
    ctx.fillRect(colX, hpY + hpH, colW, 1);

    // Mana bar (88 x 3.5) blue gradient.
    ctx.fillStyle = '#101827';
    ctx.fillRect(colX, manaY, colW, manaH);
    if (manaPct > 0) {
      const mg = ctx.createLinearGradient(0, manaY, 0, manaY + manaH);
      mg.addColorStop(0, '#38bdf8');
      mg.addColorStop(1, '#2563eb');
      ctx.fillStyle = mg;
      ctx.fillRect(colX, manaY, colW * manaPct, manaH);
    }

    // Black inner outlines.
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.lineWidth = 1;
    ctx.strokeRect(colX + 0.5, hpY + 0.5, colW - 1, hpH - 1);
    ctx.strokeRect(colX + 0.5, manaY + 0.5, colW - 1, Math.max(1, manaH - 1));

    // Clean "Qiyana" name text above bar with dark shadow, NO box.
    ctx.save();
    ctx.font = `700 10px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(4, 7, 12, 0.94)';
    ctx.strokeText('Qiyana', bx + totalW / 2, by - 4);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillText('Qiyana', bx + totalW / 2, by - 4);
    ctx.restore();
  }

  private drawElementGlyph(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    element: Element,
    color: string,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    if (element === 'rock') {
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.9, size * 0.7);
      ctx.lineTo(-size * 0.9, size * 0.7);
      ctx.closePath();
      ctx.fill();
    } else if (element === 'ice') {
      ctx.lineWidth = Math.max(1.2, size * 0.3);
      for (let k = 0; k < 3; k += 1) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(a) * size, -Math.sin(a) * size);
        ctx.lineTo(Math.cos(a) * size, Math.sin(a) * size);
        ctx.stroke();
      }
    } else if (element === 'grass') {
      ctx.save();
      ctx.rotate(-Math.PI / 4);
      ctx.beginPath();
      ctx.ellipse(0, 0, size, size * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawDashStreak(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fromWorld: Vec2,
    toWorld: Vec2,
    rgb: Rgb,
    width: number,
  ): void {
    const from = camera.worldToScreen(fromWorld);
    const to = camera.worldToScreen(toWorld);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;
    const ux = dx / len;
    const uy = dy / len;

    const grad = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
    grad.addColorStop(0, rgba(rgb, 0));
    grad.addColorStop(0.55, rgba(rgb, 0.22));
    grad.addColorStop(1, rgba(rgb, 0.6));
    ctx.save();
    ctx.strokeStyle = grad;
    ctx.lineWidth = width + 3;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();

    ctx.strokeStyle = rgba([255, 255, 255], 0.35);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();

    // Afterimage pips.
    for (const frac of [0.35, 0.6, 0.82]) {
      const gx = from.x + dx * frac;
      const gy = from.y + dy * frac;
      ctx.beginPath();
      ctx.arc(gx, gy, 3.5 + frac * 2, 0, Math.PI * 2);
      ctx.fillStyle = rgba(rgb, 0.16 * frac);
      ctx.fill();
    }
    void ux;
    void uy;
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Elemental Q projectiles
  // -------------------------------------------------------------------------

  private drawProjectiles(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    for (const proj of state.projectiles) {
      this.drawProjectile(ctx, camera, proj, frame.timeMs);
    }
  }

  private drawProjectile(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    proj: Projectile,
    timeMs: number,
  ): void {
    const p = camera.worldToScreen(proj.pos);
    const dir = normalize(proj.dir);
    const screenDx = dir.x * camera.scale;
    const screenDy = dir.y * cameraScaleY(camera);
    const screenLen = Math.hypot(screenDx, screenDy) || 1;
    const sdx = screenDx / screenLen;
    const sdy = screenDy / screenLen;
    const angle = Math.atan2(sdy, sdx);
    const px = -sdy;
    const py = sdx;
    const timeSec = timeMs / 1000;
    const scalePx = camera.scale;
    const phase2 = proj.phase === 2;
    const rgb = proj.element === 'none' ? GOLD_RGB : elementRgb(proj.element);
    const tailLen = clamp((phase2 ? 135 : 100) * scalePx + 24, 26, 108);
    const tail = { x: p.x - sdx * tailLen, y: p.y - sdy * tailLen };

    ctx.save();
    // Shared soft elemental trail underlay.
    const underlay = ctx.createLinearGradient(tail.x, tail.y, p.x, p.y);
    underlay.addColorStop(0, rgba(rgb, 0));
    underlay.addColorStop(0.55, rgba(rgb, 0.24));
    underlay.addColorStop(1, rgba(rgb, 0.72));
    ctx.strokeStyle = underlay;
    ctx.lineWidth = Math.max(6, proj.halfWidth * scalePx * (proj.element === 'rock' ? 0.55 : 0.4));
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();

    // Wide crisp ground-beam trail ribbon matching proj.halfWidth.
    const ribbonW = Math.max(8, proj.halfWidth * scalePx * 2);
    const ribbonTailW = ribbonW * 0.28;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tail.x + px * ribbonTailW * 0.5, tail.y + py * ribbonTailW * 0.5);
    ctx.lineTo(p.x + px * ribbonW * 0.5, p.y + py * ribbonW * 0.5);
    ctx.lineTo(p.x - px * ribbonW * 0.5, p.y - py * ribbonW * 0.5);
    ctx.lineTo(tail.x - px * ribbonTailW * 0.5, tail.y - py * ribbonTailW * 0.5);
    ctx.closePath();
    const ribbonGrad = ctx.createLinearGradient(tail.x, tail.y, p.x, p.y);
    ribbonGrad.addColorStop(0, rgba(rgb, 0));
    ribbonGrad.addColorStop(0.5, rgba(rgb, 0.12));
    ribbonGrad.addColorStop(1, rgba(rgb, 0.3));
    ctx.fillStyle = ribbonGrad;
    ctx.fill();
    ctx.strokeStyle = rgba(rgb, 0.55);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(tail.x + px * ribbonTailW * 0.5, tail.y + py * ribbonTailW * 0.5);
    ctx.lineTo(p.x + px * ribbonW * 0.5, p.y + py * ribbonW * 0.5);
    ctx.moveTo(tail.x - px * ribbonTailW * 0.5, tail.y - py * ribbonTailW * 0.5);
    ctx.lineTo(p.x - px * ribbonW * 0.5, p.y - py * ribbonW * 0.5);
    ctx.stroke();
    ctx.restore();

    // Additive white-hot core bloom + vivid elemental outer glow.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const bloom = ctx.createLinearGradient(tail.x, tail.y, p.x, p.y);
    bloom.addColorStop(0, rgba(rgb, 0));
    bloom.addColorStop(0.55, rgba(rgb, 0.32));
    bloom.addColorStop(1, rgba([255, 255, 255], 0.65));
    ctx.strokeStyle = bloom;
    ctx.lineWidth = Math.max(10, proj.halfWidth * scalePx * 0.72);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    const coreR = Math.max(12, proj.halfWidth * scalePx * 0.5 + 10) + (phase2 ? 4 : 0);
    const coreBloom = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, coreR);
    coreBloom.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    coreBloom.addColorStop(0.32, rgba(rgb, 0.75));
    coreBloom.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = coreBloom;
    ctx.beginPath();
    ctx.arc(p.x, p.y, coreR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (proj.element === 'none') {
      // ===== Base Q: spinning golden-steel Ohmlatl crescent blade arc + metallic slash trail =====
      const trailGrad = ctx.createLinearGradient(tail.x, tail.y, p.x, p.y);
      trailGrad.addColorStop(0, 'rgba(148, 163, 184, 0)');
      trailGrad.addColorStop(0.45, 'rgba(203, 213, 225, 0.5)');
      trailGrad.addColorStop(0.85, 'rgba(251, 191, 36, 0.85)');
      trailGrad.addColorStop(1, 'rgba(255, 255, 255, 0.95)');
      ctx.save();
      ctx.strokeStyle = trailGrad;
      ctx.lineWidth = Math.max(3, 8 * scalePx + 2);
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      // Parallel metallic slash lanes.
      for (const offset of [-0.32, 0.28]) {
        const off = Math.max(3, proj.halfWidth * scalePx * offset * 0.55);
        ctx.beginPath();
        ctx.moveTo(tail.x + px * off * 0.5, tail.y + py * off * 0.5);
        ctx.lineTo(p.x + px * off, p.y + py * off);
        ctx.strokeStyle = offset < 0 ? 'rgba(248, 250, 252, 0.55)' : 'rgba(251, 191, 36, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();

      // Spinning golden-steel ring-blade at the head.
      const bladeR = clamp(30 * scalePx + 12, 18, 38) + (phase2 ? 4 : 0);
      const spin = timeSec * 15;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.shadowColor = 'rgba(251, 191, 36, 0.9)';
      ctx.shadowBlur = 12;
      // 3 crescent blades orbiting the hub.
      for (let k = 0; k < 3; k += 1) {
        const a0 = spin + (k * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, bladeR, a0, a0 + 1.1);
        ctx.arc(0, 0, bladeR * 0.62, a0 + 1.1, a0, true);
        ctx.closePath();
        const cg = ctx.createLinearGradient(-bladeR, 0, bladeR, 0);
        cg.addColorStop(0, '#94a3b8');
        cg.addColorStop(0.5, '#f8fafc');
        cg.addColorStop(1, '#fbbf24');
        ctx.fillStyle = cg;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(120, 53, 15, 0.75)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.shadowBlur = 10;
      }
      ctx.shadowBlur = 0;
      // Leading golden slash arc.
      ctx.beginPath();
      ctx.arc(0, 0, bladeR * 1.28, -0.95, 0.95);
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.78)';
      ctx.lineWidth = Math.max(2.4, bladeR * 0.14);
      ctx.shadowColor = 'rgba(251, 191, 36, 0.9)';
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Gold hub + white core spark.
      ctx.beginPath();
      ctx.arc(0, 0, bladeR * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = '#d99b38';
      ctx.fill();
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.9)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, bladeR * 0.12, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.fill();
      ctx.restore();
    } else if (proj.element === 'rock') {
      // ===== Rock Q: jagged molten-amber earth-spike wave + tumbling rock shards =====
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      const rockLen = clamp(52 * scalePx + 26, 30, 72) + (phase2 ? 18 : 0);
      const rockHalf = clamp(proj.halfWidth * scalePx * 0.62 + 8, 12, 40) + (phase2 ? 7 : 0);
      // Jagged earth-spike wave silhouette.
      ctx.beginPath();
      ctx.moveTo(-tailLen * 0.78, 0);
      ctx.lineTo(-tailLen * 0.45, -rockHalf * 0.55);
      ctx.lineTo(-tailLen * 0.16, -rockHalf * 0.92);
      ctx.lineTo(0, -rockHalf);
      ctx.lineTo(rockLen * 0.35, -rockHalf * 0.74);
      ctx.lineTo(rockLen, 0);
      ctx.lineTo(rockLen * 0.35, rockHalf * 0.74);
      ctx.lineTo(0, rockHalf);
      ctx.lineTo(-tailLen * 0.16, rockHalf * 0.92);
      ctx.lineTo(-tailLen * 0.45, rockHalf * 0.55);
      ctx.closePath();
      const waveGrad = ctx.createLinearGradient(0, -rockHalf, 0, rockHalf);
      waveGrad.addColorStop(0, 'rgba(41, 24, 12, 0.92)');
      waveGrad.addColorStop(0.28, '#b45309');
      waveGrad.addColorStop(0.5, '#fde68a');
      waveGrad.addColorStop(0.72, '#d97706');
      waveGrad.addColorStop(1, 'rgba(41, 24, 12, 0.92)');
      ctx.fillStyle = waveGrad;
      ctx.shadowColor = 'rgba(245, 158, 11, 0.9)';
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(28, 25, 23, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Molten inner core.
      ctx.beginPath();
      ctx.moveTo(-tailLen * 0.35, 0);
      ctx.lineTo(0, -rockHalf * 0.42);
      ctx.lineTo(rockLen * 0.68, 0);
      ctx.lineTo(0, rockHalf * 0.42);
      ctx.closePath();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.82)';
      ctx.fill();
      // Fissure lines.
      for (let k = -1; k <= 1; k += 1) {
        ctx.beginPath();
        ctx.moveTo(-tailLen * 0.25, k * rockHalf * 0.25);
        ctx.lineTo(rockLen * 0.3, k * rockHalf * 0.42);
        ctx.lineTo(rockLen * 0.62, k * rockHalf * 0.12);
        ctx.strokeStyle = 'rgba(120, 53, 15, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      // Tumbling rock shards.
      for (let k = 0; k < 5; k += 1) {
        const a = timeSec * (4 + k * 0.7) + k * 1.9;
        const orbR = rockHalf * (0.65 + (k % 3) * 0.22);
        const sx = rockLen * 0.25 + Math.cos(a) * orbR * 0.55;
        const sy = Math.sin(a) * orbR;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a * 1.6);
        const sz = Math.max(3, scalePx * 8 + (k % 2) * 2);
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.9, -sz * 0.2);
        ctx.lineTo(sz * 0.45, sz);
        ctx.lineTo(-sz * 0.8, sz * 0.6);
        ctx.lineTo(-sz, -sz * 0.4);
        ctx.closePath();
        ctx.fillStyle = k % 2 === 0 ? '#44403c' : '#292524';
        ctx.fill();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.3;
        ctx.shadowColor = 'rgba(245, 158, 11, 0.9)';
        ctx.shadowBlur = 5;
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.restore();
      }
      // Phase 2 wider jagged burst + shatter flash.
      if (phase2) {
        for (const side of [-1, 1] as const) {
          ctx.save();
          ctx.translate(rockLen * 0.2, side * rockHalf * 0.85);
          ctx.rotate(side * 0.4);
          ctx.beginPath();
          ctx.moveTo(-rockLen * 0.35, 0);
          ctx.lineTo(rockLen * 0.45, side * 0.2 * rockHalf);
          ctx.lineTo(rockLen * 0.15, side * 0.72 * rockHalf);
          ctx.closePath();
          ctx.fillStyle = 'rgba(217, 119, 6, 0.85)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(41, 24, 12, 0.85)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        }
        const flash = ctx.createRadialGradient(rockLen * 0.35, 0, 0, rockLen * 0.35, 0, rockHalf * 2.2);
        flash.addColorStop(0, 'rgba(255, 245, 210, 0.85)');
        flash.addColorStop(0.4, 'rgba(251, 146, 60, 0.45)');
        flash.addColorStop(1, 'rgba(251, 146, 60, 0)');
        ctx.fillStyle = flash;
        ctx.beginPath();
        ctx.arc(rockLen * 0.35, 0, rockHalf * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Trailing molten embers.
      for (let k = 0; k < 5; k += 1) {
        const frac = (((timeSec * 1.9 + k * 0.21) % 1) + 1) % 1;
        const ex = p.x - sdx * tailLen * frac + px * Math.sin(k * 4.1 + timeSec * 5) * 6;
        const ey = p.y - sdy * tailLen * frac + py * Math.sin(k * 4.1 + timeSec * 5) * 6;
        const fade = 1 - frac * 0.75;
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(angle + k * 0.8);
        ctx.beginPath();
        ctx.moveTo(0, -3.6);
        ctx.lineTo(3, 2.4);
        ctx.lineTo(-2.8, 2.8);
        ctx.closePath();
        ctx.fillStyle = `rgba(253, 230, 138, ${0.72 * fade})`;
        ctx.fill();
        ctx.restore();
      }
    } else if (proj.element === 'ice') {
      // ===== Ice Q: sleek crystalline frost lance with trailing snowflakes =====
      ctx.save();
      // Frost mist ribbon.
      const mist = ctx.createLinearGradient(tail.x, tail.y, p.x, p.y);
      mist.addColorStop(0, 'rgba(186, 230, 253, 0)');
      mist.addColorStop(0.55, 'rgba(125, 211, 252, 0.36)');
      mist.addColorStop(1, 'rgba(224, 242, 254, 0.85)');
      ctx.strokeStyle = mist;
      ctx.lineWidth = Math.max(4, proj.halfWidth * scalePx * 0.42);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.restore();

      // Trailing snowflakes.
      for (let k = 0; k < 6; k += 1) {
        const frac = (((timeSec * 1.55 + k * 0.17) % 1) + 1) % 1;
        const sx = p.x - sdx * tailLen * frac + px * Math.sin(k * 2.3 + timeSec * 2.1) * 10;
        const sy = p.y - sdy * tailLen * frac + py * Math.sin(k * 2.3 + timeSec * 2.1) * 10;
        const fade = 1 - frac * 0.78;
        drawSnowflake(
          ctx,
          sx,
          sy,
          Math.max(2.6, (4.8 - frac * 1.8) * scalePx + 2),
          timeSec * 1.8 + k,
          `rgba(224, 242, 254, ${0.85 * fade})`,
          1.1,
        );
      }

      // Crystalline frost lance.
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      const lanceLen = clamp(58 * scalePx + 26, 34, 80) + (phase2 ? 12 : 0);
      const lanceW = clamp(proj.halfWidth * scalePx * 0.42 + 6, 10, 26) + (phase2 ? 3 : 0);
      ctx.shadowColor = 'rgba(56, 189, 248, 0.95)';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(lanceLen * 0.62, 0);
      ctx.lineTo(lanceLen * 0.12, -lanceW);
      ctx.lineTo(-lanceLen * 0.5, 0);
      ctx.lineTo(lanceLen * 0.12, lanceW);
      ctx.closePath();
      const lanceGrad = ctx.createLinearGradient(-lanceLen * 0.5, 0, lanceLen * 0.62, 0);
      lanceGrad.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
      lanceGrad.addColorStop(0.45, '#7dd3fc');
      lanceGrad.addColorStop(0.8, '#e0f2fe');
      lanceGrad.addColorStop(1, '#ffffff');
      ctx.fillStyle = lanceGrad;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.95)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Crystal facets.
      ctx.beginPath();
      ctx.moveTo(lanceLen * 0.12, -lanceW);
      ctx.lineTo(lanceLen * 0.05, 0);
      ctx.lineTo(lanceLen * 0.12, lanceW);
      ctx.moveTo(lanceLen * 0.12, 0);
      ctx.lineTo(lanceLen * 0.62, 0);
      ctx.lineTo(-lanceLen * 0.5, 0);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(lanceLen * 0.05, 0);
      ctx.lineTo(-lanceLen * 0.36, -lanceW * 0.42);
      ctx.moveTo(lanceLen * 0.05, 0);
      ctx.lineTo(-lanceLen * 0.36, lanceW * 0.42);
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Flanking frost shards.
      for (const side of [-1, 1] as const) {
        ctx.save();
        ctx.translate(lanceLen * 0.05, side * lanceW * 0.95);
        ctx.rotate(side * -0.45);
        ctx.beginPath();
        ctx.moveTo(0, -3.2);
        ctx.lineTo(lanceLen * 0.32, 0);
        ctx.lineTo(0, 3.2);
        ctx.closePath();
        ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
        ctx.fill();
        ctx.restore();
      }
      if (phase2) {
        // Freezing nova core swirl.
        ctx.beginPath();
        ctx.arc(lanceLen * 0.06, 0, lanceW * 0.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(240, 249, 255, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
    } else {
      // ===== Grass Q: sweeping emerald wind-blade crescent + leaf-mist trail =====
      ctx.save();
      // Swirling wind stream behind the blade.
      for (let k = 0; k < 3; k += 1) {
        const off = (k - 1) * 0.9;
        const a = { x: tail.x + px * off * 9, y: tail.y + py * off * 9 };
        const b = { x: p.x + px * off * 4, y: p.y + py * off * 4 };
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(
          (a.x + b.x) / 2 + px * Math.sin(timeSec * 6 + k) * 8,
          (a.y + b.y) / 2 + py * Math.sin(timeSec * 6 + k) * 8,
          b.x,
          b.y,
        );
        ctx.strokeStyle = k === 1 ? 'rgba(187, 247, 208, 0.62)' : 'rgba(34, 197, 94, 0.42)';
        ctx.lineWidth = k === 1 ? 2.4 : 1.6;
        ctx.stroke();
      }
      // Leaf-mist particles feeding the stealth canopy trail.
      for (let k = 0; k < 7; k += 1) {
        const frac = (((timeSec * 1.8 + k * 0.16) % 1) + 1) % 1;
        const lx = p.x - sdx * tailLen * frac + px * Math.sin(k * 3.1 + timeSec * 3) * 12;
        const ly = p.y - sdy * tailLen * frac + py * Math.sin(k * 3.1 + timeSec * 3) * 12;
        const fade = 1 - frac * 0.72;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(angle + k * 0.9 + timeSec * 2.2);
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(3, 5.2 * scalePx + 1), Math.max(1.6, 2.4 * scalePx + 0.6), 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(134, 239, 172, ${0.7 * fade})`;
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // Sweeping emerald wind-blade crescent.
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      const cresLen = clamp(50 * scalePx + 24, 32, 72) + (phase2 ? 14 : 0);
      const cresW = clamp(proj.halfWidth * scalePx * 0.66 + 8, 12, 36) + (phase2 ? 6 : 0);
      ctx.shadowColor = 'rgba(34, 197, 94, 0.95)';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(cresLen * 0.55, 0);
      ctx.quadraticCurveTo(cresLen * 0.15, -cresW * 1.15, -cresLen * 0.5, -cresW * 0.55);
      ctx.quadraticCurveTo(-cresLen * 0.12, -cresW * 0.34, cresLen * 0.14, 0);
      ctx.quadraticCurveTo(-cresLen * 0.12, cresW * 0.34, -cresLen * 0.5, cresW * 0.55);
      ctx.quadraticCurveTo(cresLen * 0.15, cresW * 1.15, cresLen * 0.55, 0);
      ctx.closePath();
      const cresGrad = ctx.createLinearGradient(-cresLen * 0.5, 0, cresLen * 0.55, 0);
      cresGrad.addColorStop(0, 'rgba(21, 128, 61, 0.35)');
      cresGrad.addColorStop(0.45, '#22c55e');
      cresGrad.addColorStop(0.8, '#bbf7d0');
      cresGrad.addColorStop(1, '#ffffff');
      ctx.fillStyle = cresGrad;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(220, 252, 231, 0.8)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      // Inner wind swirl.
      ctx.beginPath();
      ctx.arc(-cresLen * 0.08, 0, cresW * 0.42, -0.8, 0.8);
      ctx.strokeStyle = 'rgba(240, 253, 244, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      for (let k = 0; k < 2; k += 1) {
        ctx.save();
        ctx.translate(cresLen * (0.05 - k * 0.2), (k === 0 ? -1 : 1) * cresW * 0.42);
        ctx.rotate((k === 0 ? -1 : 1) * 0.5 + timeSec * 2);
        ctx.beginPath();
        ctx.ellipse(0, 0, 5, 2.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(187, 247, 208, 0.85)';
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Live R cast (windup corridor, shockwave front, terrain detonation)
  // -------------------------------------------------------------------------

  private drawLiveRCast(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    const champ = state.qiyana;
    const r = champ.rCast;
    if (!r) return;
    const origin = camera.worldToScreen(r.origin);
    const dir = normalize(r.aimDir);
    const rgb: Rgb = [251, 191, 36];
    const timeMs = frame.timeMs;

    if (r.phase === 'windup') {
      const progress = clamp(r.elapsedWindupMs / Math.max(1, r.windupMs), 0, 1);
      this.drawCorridor(
        ctx,
        camera,
        r.origin,
        r.aimDir,
        R_RANGE,
        R_HALF_WIDTH,
        rgba(rgb, 0.05 + 0.06 * progress),
        rgba(rgb, 0.5 + 0.25 * progress),
        [10, 7],
        -(timeMs * 0.02),
      );
      const rr = 16 + 16 * progress;
      ctx.save();
      traceGroundRingPx(ctx, origin.x, origin.y, rr, camera);
      ctx.strokeStyle = rgba(rgb, 0.85);
      ctx.lineWidth = 2.4;
      ctx.shadowColor = rgba(rgb, 0.85);
      ctx.shadowBlur = 10;
      ctx.stroke();
      traceGroundRingPx(ctx, origin.x, origin.y, rr * 0.55, camera);
      ctx.strokeStyle = rgba([255, 255, 255], 0.45);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
      drawTag(
        ctx,
        camera,
        r.rFlashUsed ? 'R WINDUP · FLASHED' : 'R WINDUP · [F] R-FLASH',
        origin.x,
        origin.y - 30,
        rgba(rgb, 0.85),
        { fontSize: 10 },
      );
      return;
    }

    if (r.phase === 'shockwave') {
      const dist = clamp(r.shockwaveDistance, 0, r.maxRange);
      if (dist > 4) {
        this.drawCorridor(
          ctx,
          camera,
          r.origin,
          dir,
          dist,
          R_HALF_WIDTH,
          rgba(rgb, 0.08),
          rgba(rgb, 0.32),
          [],
          0,
        );
      }
      this.drawCorridor(
        ctx,
        camera,
        r.origin,
        dir,
        r.maxRange,
        R_HALF_WIDTH,
        'rgba(0,0,0,0)',
        rgba(rgb, 0.22),
        [8, 9],
        0,
      );

      const frontCenter = add(r.origin, scale(dir, dist));
      const perpDir = perp(dir);
      const originP = camera.worldToScreen(r.origin);
      const aheadP = camera.worldToScreen(add(r.origin, scale(dir, 100)));
      let sdx = aheadP.x - originP.x;
      let sdy = aheadP.y - originP.y;
      const sLen = Math.hypot(sdx, sdy) || 1;
      sdx /= sLen;
      sdy /= sLen;
      const bowPx = 28 * camera.scale;

      const traceBow = (centerWorld: Vec2, controlPx: number): void => {
        const c = camera.worldToScreen(centerWorld);
        const left = camera.worldToScreen(add(centerWorld, scale(perpDir, R_HALF_WIDTH)));
        const right = camera.worldToScreen(add(centerWorld, scale(perpDir, -R_HALF_WIDTH)));
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.quadraticCurveTo(c.x + sdx * controlPx, c.y + sdy * controlPx, right.x, right.y);
      };

      // Trailing curved wind echoes behind the shockwave bow.
      for (let k = 1; k <= 3; k += 1) {
        const back = Math.max(0, dist - k * 34);
        const c = add(r.origin, scale(dir, back));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        traceBow(c, bowPx * 2 * (1 - k * 0.14));
        ctx.strokeStyle = rgba(rgb, 0.3 - k * 0.07);
        ctx.lineWidth = 4 - k * 0.8;
        ctx.stroke();
        ctx.restore();
      }

      // Trailing wind streaks.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 7; k += 1) {
        const off = ((k / 6) - 0.5) * 2 * R_HALF_WIDTH * 0.92;
        const baseWorld = add(frontCenter, scale(perpDir, off));
        const tail = camera.worldToScreen(add(baseWorld, scale(dir, -22 - (k % 3) * 10)));
        const head = camera.worldToScreen(add(baseWorld, scale(dir, 5)));
        const mid = camera.worldToScreen(add(baseWorld, scale(dir, -8)));
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        ctx.quadraticCurveTo(
          mid.x + sdx * bowPx * 0.45,
          mid.y + sdy * bowPx * 0.45,
          head.x,
          head.y,
        );
        ctx.strokeStyle = rgba([255, 245, 210], 0.26 + (k % 2) * 0.12);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();

      // Curved glowing golden-white crescent bow wave front (additive bloom).
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      traceBow(frontCenter, bowPx * 2);
      ctx.strokeStyle = rgba(rgb, 0.78);
      ctx.lineWidth = 14;
      ctx.shadowColor = rgba(rgb, 0.95);
      ctx.shadowBlur = 20;
      ctx.stroke();
      traceBow(frontCenter, bowPx * 2);
      ctx.strokeStyle = 'rgba(255, 226, 150, 0.95)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.stroke();
      traceBow(frontCenter, bowPx * 2);
      ctx.strokeStyle = 'rgba(255, 253, 240, 0.98)';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Leading bow-tip sparkles.
      for (const side of [-1, 1] as const) {
        const tip = camera.worldToScreen(add(frontCenter, scale(perpDir, R_HALF_WIDTH * side)));
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 3.4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 252, 235, 0.95)';
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (r.phase === 'detonating' && r.terrainHit) {
      const zone = findZoneById(r.terrainHit.zoneId);
      const hit = r.terrainHit;
      const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.02);
      if (zone) {
        const zrgb = elementRgb(zone.element);
        ctx.save();
        // Ground footprint.
        traceZone(ctx, camera, zone);
        ctx.fillStyle = rgba(zrgb, 0.1 + 0.08 * pulse);
        ctx.fill();
        ctx.shadowColor = rgba(zrgb, 0.9);
        ctx.shadowBlur = 14;
        traceZone(ctx, camera, zone);
        ctx.strokeStyle = rgba(zrgb, 0.85);
        ctx.lineWidth = 2.4;
        ctx.stroke();
        // Lifted 56u 2.5D cliff-top contour.
        traceZoneTop(ctx, camera, zone);
        ctx.fillStyle = rgba(zrgb, 0.14 + 0.1 * pulse);
        ctx.fill();
        traceZoneTop(ctx, camera, zone);
        ctx.strokeStyle = rgba([255, 255, 255], 0.55 + 0.25 * pulse);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      const impact = camera.worldToScreen(hit.impact);
      ctx.save();
      traceGroundRingPx(ctx, impact.x, impact.y, 12 + 10 * pulse, camera);
      ctx.strokeStyle = rgba(rgb, 0.85);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      if (hit.element === 'rock' && r.detonationReach > 0) {
        const reachPx = Math.min(R_RANGE * camera.scale, r.detonationReach * camera.scale);
        ctx.save();
        traceGroundRingPx(ctx, impact.x, impact.y, Math.max(2, reachPx), camera);
        ctx.strokeStyle = rgba([245, 158, 11], 0.55);
        ctx.lineWidth = 4;
        ctx.shadowColor = 'rgba(245, 158, 11, 0.9)';
        ctx.shadowBlur = 14;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawCorridor(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    origin: Vec2,
    dir: Vec2,
    length: number,
    halfWidth: number,
    fill: string,
    stroke: string,
    dash: number[],
    dashOffset: number,
  ): void {
    const d = normalize(dir);
    const p = perp(d);
    const far = add(origin, scale(d, length));
    const corners = [
      add(origin, scale(p, halfWidth)),
      add(far, scale(p, halfWidth)),
      add(far, scale(p, -halfWidth)),
      add(origin, scale(p, -halfWidth)),
    ].map((pt) => camera.worldToScreen(pt));
    ctx.save();
    tracePolygon(ctx, corners);
    if (fill !== 'rgba(0,0,0,0)') {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke !== 'rgba(0,0,0,0)') {
      if (dash.length > 0) ctx.setLineDash(dash);
      ctx.lineDashOffset = dashOffset;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.7;
      ctx.stroke();
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Visual effects
  // -------------------------------------------------------------------------

  private drawVisualEffects(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    const now = frame.timeMs;
    for (const fx of state.visualEffects) {
      const age = now - fx.createdAtMs;
      if (age < 0 || age > fx.durationMs) continue;
      const t = clamp(age / Math.max(1, fx.durationMs), 0, 1);
      switch (fx.kind) {
        case 'w_grab':
          this.drawWGrab(ctx, state, camera, fx, t);
          break;
        case 'w_rejected':
          this.drawWRejected(ctx, camera, fx, t);
          break;
        case 'q_cast':
          this.drawQuickSlash(ctx, camera, fx, t, elementRgb(fx.element));
          break;
        case 'q_hit':
          this.drawQHit(ctx, camera, fx, t);
          break;
        case 'q_miss':
          this.drawQFizzle(ctx, camera, fx, t);
          break;
        case 'q_phase2':
          this.drawQPhase2(ctx, state, camera, fx, t);
          break;
        case 'rock_execute':
          this.drawRockExecute(ctx, camera, fx, t);
          break;
        case 'ice_root':
          this.drawIceRoot(ctx, camera, fx, t, now);
          break;
        case 'e_hit':
          this.drawEHit(ctx, camera, fx, t);
          break;
        case 'r_cast':
          this.drawRCastEffect(ctx, camera, fx, t);
          break;
        case 'r_terrain_hit':
          this.drawRTerrainHit(ctx, camera, fx, t, now);
          break;
        case 'r_detonation':
          this.drawRDetonation(ctx, state, camera, fx, t, now);
          break;
        case 'r_shock_band':
          this.drawRShockBand(ctx, state, camera, fx, t, now);
          break;
        case 'r_area_blast':
          this.drawRAreaBlast(ctx, state, camera, fx, t, now);
          break;
        case 'flash':
          this.drawFlash(ctx, camera, fx, t);
          break;
        case 'ignite':
          this.drawIgnite(ctx, state, camera, fx, t, now);
          break;
        case 'hydra':
          this.drawHydra(ctx, camera, fx, t);
          break;
        case 'aa_hit':
          this.drawAaHit(ctx, camera, fx, t);
          break;
        default:
          break;
      }
    }
  }

  private drawWGrab(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    fx: VisualEffect,
    t: number,
  ): void {
    const terrainWorld = fx.endPos ?? fx.pos;
    const a = camera.worldToScreen(terrainWorld);
    const rgb = elementRgb(fx.element);
    const alpha = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5) * (1 - t * 0.65);
    const ringR = (10 + 26 * t) * Math.max(0.8, camera.scale * 1.2);

    ctx.save();
    ctx.globalAlpha = alpha;
    // Terrain anchor expanding shock ring ONLY (curved siphon tether lives in drawWSiphon).
    fillGroundGlow(ctx, a.x, a.y, ringR * 1.4, camera, [
      [0, rgba(rgb, 0.24 * (1 - t))],
      [0.6, rgba(rgb, 0.1 * (1 - t))],
      [1, rgba(rgb, 0)],
    ]);
    traceGroundRingPx(ctx, a.x, a.y, ringR, camera);
    ctx.strokeStyle = rgba(rgb, 0.78 * (1 - t * 0.75));
    ctx.lineWidth = 2.4;
    ctx.shadowColor = rgba(rgb, 0.9);
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.shadowBlur = 0;
    traceGroundRingPx(ctx, a.x, a.y, ringR * 0.52, camera);
    ctx.strokeStyle = rgba([255, 255, 255], 0.45 * (1 - t));
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    void state;
  }

  private drawWRejected(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const alpha = 1 - t;
    ctx.save();
    ctx.globalAlpha = alpha;
    traceGroundRingPx(ctx, p.x, p.y, 8 + 26 * t, camera);
    ctx.strokeStyle = rgba(RED_RGB, 0.85);
    ctx.lineWidth = 2.4;
    ctx.stroke();
    traceGroundRingPx(ctx, p.x, p.y, 4 + 12 * t, camera);
    ctx.strokeStyle = rgba(RED_RGB, 0.45);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  private drawQuickSlash(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
    rgb: Rgb,
  ): void {
    const a = camera.worldToScreen(fx.pos);
    const endWorld = fx.endPos ?? add(fx.pos, { x: 120, y: 0 });
    const b = camera.worldToScreen(endWorld);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;
    const alpha = 1 - t;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(a.x + ux * 8, a.y + uy * 8);
    ctx.quadraticCurveTo(
      (a.x + b.x) / 2 + px * 14,
      (a.y + b.y) / 2 + py * 14,
      b.x,
      b.y,
    );
    ctx.strokeStyle = rgba(rgb, 0.9);
    ctx.lineWidth = 5 * (1 - t * 0.5);
    ctx.shadowColor = rgba(rgb, 0.9);
    ctx.shadowBlur = 10;
    ctx.stroke();
    traceGroundRingPx(ctx, b.x, b.y, 4 + 10 * t, camera);
    ctx.strokeStyle = rgba([255, 255, 255], 0.6 * alpha);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  private drawQHit(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const rgb = elementRgb(fx.element);
    const alpha = 1 - t;
    ctx.save();
    ctx.globalAlpha = alpha;
    const hitAspect = groundAspect(camera);
    // Expanding ring.
    traceGroundRingPx(ctx, p.x, p.y, 8 + 34 * t, camera);
    ctx.strokeStyle = rgba(rgb, 0.85);
    ctx.lineWidth = 3 * (1 - t * 0.6);
    ctx.shadowColor = rgba(rgb, 0.9);
    ctx.shadowBlur = 12;
    ctx.stroke();
    // Star spikes.
    ctx.shadowBlur = 6;
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2 + 0.3;
      const r1 = 10 + 12 * t;
      const r2 = r1 + 10 * (1 - t);
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1 * hitAspect);
      ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2 * hitAspect);
      ctx.strokeStyle = rgba(k % 2 === 0 ? [255, 255, 255] : rgb, 0.7);
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    // Core flash.
    ctx.beginPath();
    ctx.arc(p.x, p.y, 10 * (1 - t) + 2, 0, Math.PI * 2);
    ctx.fillStyle = rgba([255, 255, 255], 0.55 * alpha);
    ctx.fill();
    ctx.restore();
  }

  private drawQFizzle(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const rgb = elementRgb(fx.element);
    const alpha = 1 - t;
    ctx.save();
    ctx.globalAlpha = alpha * 0.8;
    for (let k = 0; k < 5; k += 1) {
      const a = (k / 5) * Math.PI * 2 + t * 2;
      const rr = 4 + 18 * t;
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr, 2.2 * (1 - t) + 0.6, 0, Math.PI * 2);
      ctx.fillStyle = rgba(rgb, 0.7);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawQPhase2(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    fx: VisualEffect,
    t: number,
  ): void {
    const startWorld = fx.pos;
    const endWorld = fx.endPos ?? add(fx.pos, { x: 100, y: 0 });
    const a = camera.worldToScreen(startWorld);
    const b = camera.worldToScreen(endWorld);
    const rgb = elementRgb(fx.element);
    const alpha = 1 - t;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const segLen = Math.hypot(dx, dy) || 1;
    const ux = dx / segLen;
    const uy = dy / segLen;
    const px = -uy;
    const py = ux;
    const ang = Math.atan2(dy, dx);
    const scalePx = camera.scale;

    ctx.save();
    ctx.globalAlpha = alpha;

    if (fx.element === 'rock') {
      // ===== Rock Phase 2: wide jagged seismic rock burst =====
      const len = Math.max(segLen, Q_ELEM_PHASE2_RANGE * scalePx * (0.55 + 0.45 * t));
      const halfW = Q_ELEM_HALF_WIDTH_2 * scalePx * (0.55 + 0.65 * t);
      const tipX = a.x + ux * len;
      const tipY = a.y + uy * len;
      // Jagged burst fan polygon.
      ctx.beginPath();
      ctx.moveTo(a.x - ux * 6, a.y - uy * 6);
      ctx.lineTo(a.x + ux * len * 0.28 + px * halfW * 0.62, a.y + uy * len * 0.28 + py * halfW * 0.62);
      ctx.lineTo(a.x + ux * len * 0.55 + px * halfW * 1.08, a.y + uy * len * 0.55 + py * halfW * 1.08);
      ctx.lineTo(a.x + ux * len * 0.72 + px * halfW * 0.72, a.y + uy * len * 0.72 + py * halfW * 0.72);
      ctx.lineTo(tipX + px * halfW * 0.26, tipY + py * halfW * 0.26);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(tipX - px * halfW * 0.26, tipY - py * halfW * 0.26);
      ctx.lineTo(a.x + ux * len * 0.72 - px * halfW * 0.72, a.y + uy * len * 0.72 - py * halfW * 0.72);
      ctx.lineTo(a.x + ux * len * 0.55 - px * halfW * 1.08, a.y + uy * len * 0.55 - py * halfW * 1.08);
      ctx.lineTo(a.x + ux * len * 0.28 - px * halfW * 0.62, a.y + uy * len * 0.28 - py * halfW * 0.62);
      ctx.closePath();
      const burstGrad = ctx.createLinearGradient(a.x, a.y, tipX, tipY);
      burstGrad.addColorStop(0, 'rgba(120, 53, 15, 0.85)');
      burstGrad.addColorStop(0.45, 'rgba(217, 119, 6, 0.78)');
      burstGrad.addColorStop(0.85, 'rgba(253, 230, 138, 0.82)');
      burstGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = burstGrad;
      ctx.shadowColor = 'rgba(245, 158, 11, 0.9)';
      ctx.shadowBlur = 14;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(41, 24, 12, 0.7)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Erupting jagged rock spikes across the burst.
      for (let k = 0; k < 7; k += 1) {
        const frac = 0.16 + (k / 7) * 0.74;
        const lat = (k % 2 === 0 ? 1 : -1) * (0.35 + ((k * 37) % 10) / 16) * halfW;
        const sx = a.x + ux * len * frac + px * lat;
        const sy = a.y + uy * len * frac + py * lat;
        const spikeH = Math.max(8, (16 + (k % 3) * 6) * scalePx * (1 - t * 0.45) + 8);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(ang + (k % 2 === 0 ? 0.35 : -0.35));
        ctx.beginPath();
        ctx.moveTo(-spikeH * 0.45, 0);
        ctx.lineTo(0, -spikeH);
        ctx.lineTo(spikeH * 0.5, -spikeH * 0.1);
        ctx.lineTo(spikeH * 0.22, spikeH * 0.28);
        ctx.lineTo(-spikeH * 0.35, spikeH * 0.16);
        ctx.closePath();
        const spikeGrad = ctx.createLinearGradient(0, -spikeH, 0, spikeH * 0.3);
        spikeGrad.addColorStop(0, '#fde68a');
        spikeGrad.addColorStop(0.5, '#b45309');
        spikeGrad.addColorStop(1, '#292524');
        ctx.fillStyle = spikeGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(28, 25, 23, 0.85)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();
      }

      // Expanding seismic shock rings (isometric).
      for (let k = 0; k < 2; k += 1) {
        traceGroundRingPx(
          ctx,
          a.x + ux * len * 0.35,
          a.y + uy * len * 0.35,
          len * (0.22 + 0.34 * t + k * 0.18),
          camera,
        );
        ctx.strokeStyle = rgba([253, 230, 138], (0.65 - k * 0.25) * alpha);
        ctx.lineWidth = 2.4 - k * 0.7;
        ctx.stroke();
      }

      // Extra bright crimson-gold shatter flash on <50% HP execute.
      const dummy = state.dummy;
      const executeWindow = dummy !== null && (dummy.alive ? dummy.hp / Math.max(1, dummy.maxHp) < 0.5 : true);
      if (executeWindow) {
        const flashX = a.x + ux * len * 0.42;
        const flashY = a.y + uy * len * 0.42;
        const flashR = Math.max(30, len * 0.55);
        const flash = ctx.createRadialGradient(flashX, flashY, 0, flashX, flashY, flashR);
        flash.addColorStop(0, `rgba(255, 245, 210, ${0.9 * alpha})`);
        flash.addColorStop(0.32, `rgba(239, 68, 68, ${0.55 * alpha})`);
        flash.addColorStop(0.72, `rgba(251, 191, 36, ${0.32 * alpha})`);
        flash.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = flash;
        ctx.beginPath();
        ctx.arc(flashX, flashY, flashR, 0, Math.PI * 2);
        ctx.fill();
        for (let k = 0; k < 10; k += 1) {
          const fa = (k / 10) * Math.PI * 2 + t * 1.4;
          const r1 = flashR * 0.2;
          const r2 = flashR * (0.55 + 0.4 * t);
          ctx.beginPath();
          ctx.moveTo(flashX + Math.cos(fa) * r1, flashY + Math.sin(fa) * r1);
          ctx.lineTo(flashX + Math.cos(fa) * r2, flashY + Math.sin(fa) * r2);
          ctx.strokeStyle = k % 2 === 0 ? `rgba(255, 245, 210, ${0.85 * alpha})` : `rgba(239, 68, 68, ${0.75 * alpha})`;
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }
      }
    } else if (fx.element === 'ice') {
      // ===== Ice Phase 2: wide freezing cyan frost-nova cone with ice shards =====
      const len = Math.max(segLen, Q_ELEM_PHASE2_RANGE * scalePx * (0.6 + 0.4 * t));
      const halfW = Q_ELEM_HALF_WIDTH_2 * scalePx * (0.6 + 0.65 * t);
      const tipX = a.x + ux * len;
      const tipY = a.y + uy * len;
      // Frost-nova cone.
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x + ux * len * 0.45 + px * halfW * 0.92, a.y + uy * len * 0.45 + py * halfW * 0.92);
      ctx.lineTo(a.x + ux * len * 0.8 + px * halfW * 0.7, a.y + uy * len * 0.8 + py * halfW * 0.7);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(a.x + ux * len * 0.8 - px * halfW * 0.7, a.y + uy * len * 0.8 - py * halfW * 0.7);
      ctx.lineTo(a.x + ux * len * 0.45 - px * halfW * 0.92, a.y + uy * len * 0.45 - py * halfW * 0.92);
      ctx.closePath();
      const coneGrad = ctx.createLinearGradient(a.x, a.y, tipX, tipY);
      coneGrad.addColorStop(0, 'rgba(224, 242, 254, 0.72)');
      coneGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.42)');
      coneGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');
      ctx.fillStyle = coneGrad;
      ctx.shadowColor = 'rgba(56, 189, 248, 0.9)';
      ctx.shadowBlur = 14;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba([186, 230, 253], 0.6);
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Freezing frost rings spreading outward (isometric).
      const frostAspect = groundAspect(camera);
      for (let k = 0; k < 3; k += 1) {
        const rr = len * (0.18 + k * 0.2 + t * 0.28);
        ctx.beginPath();
        ctx.ellipse(a.x, a.y, rr, rr * frostAspect, 0, ang - 0.62, ang + 0.62);
        ctx.strokeStyle = rgba([186, 230, 253], (0.68 - k * 0.16) * alpha);
        ctx.lineWidth = 2.6 - k * 0.5;
        ctx.stroke();
      }

      // Scattered ice shards + snowflakes.
      for (let k = 0; k < 8; k += 1) {
        const frac = 0.24 + ((k * 29) % 10) / 16;
        const lat = (k % 2 === 0 ? 1 : -1) * (0.25 + ((k * 13) % 10) / 14) * halfW;
        const sx = a.x + ux * len * frac + px * lat;
        const sy = a.y + uy * len * frac + py * lat;
        const sz = Math.max(5, (10 + (k % 3) * 4) * scalePx * (1 - t * 0.35) + 3);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(t * 8 + k * 1.7);
        ctx.beginPath();
        ctx.moveTo(0, -sz * 1.25);
        ctx.lineTo(sz * 0.62, 0);
        ctx.lineTo(0, sz * 1.25);
        ctx.lineTo(-sz * 0.62, 0);
        ctx.closePath();
        ctx.fillStyle = k % 2 === 0 ? 'rgba(224, 242, 254, 0.9)' : 'rgba(125, 211, 252, 0.85)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(14, 165, 233, 0.9)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
      // Bright freezing core flash.
      const core = ctx.createRadialGradient(a.x + ux * len * 0.3, a.y + uy * len * 0.3, 0, a.x + ux * len * 0.3, a.y + uy * len * 0.3, halfW * 1.6 + 12);
      core.addColorStop(0, `rgba(240, 249, 255, ${0.75 * alpha})`);
      core.addColorStop(0.5, `rgba(56, 189, 248, ${0.35 * alpha})`);
      core.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(a.x + ux * len * 0.3, a.y + uy * len * 0.3, halfW * 1.6 + 12, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.element === 'grass') {
      // ===== Grass Phase 2: sweeping emerald wind-blade crescent feeding the canopy trail =====
      const len = Math.max(segLen, Q_ELEM_PHASE2_RANGE * scalePx * (0.6 + 0.4 * t));
      const halfW = Q_ELEM_HALF_WIDTH_2 * scalePx * (0.55 + 0.6 * t);
      const tipX = a.x + ux * len;
      const tipY = a.y + uy * len;

      // Lush emerald mist swath.
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(
        a.x + ux * len * 0.5 + px * halfW * 1.15,
        a.y + uy * len * 0.5 + py * halfW * 1.15,
        tipX,
        tipY,
      );
      ctx.quadraticCurveTo(
        a.x + ux * len * 0.5 - px * halfW * 1.15,
        a.y + uy * len * 0.5 - py * halfW * 1.15,
        a.x,
        a.y,
      );
      ctx.closePath();
      const swathGrad = ctx.createLinearGradient(a.x, a.y, tipX, tipY);
      swathGrad.addColorStop(0, 'rgba(21, 128, 61, 0.5)');
      swathGrad.addColorStop(0.5, 'rgba(34, 197, 94, 0.34)');
      swathGrad.addColorStop(1, 'rgba(134, 239, 172, 0)');
      ctx.fillStyle = swathGrad;
      ctx.shadowColor = 'rgba(34, 197, 94, 0.85)';
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Multiple sweeping crescent wind-blades.
      for (let k = 0; k < 3; k += 1) {
        const spread = (k - 1) * halfW * 0.55;
        const startX = a.x + px * spread;
        const startY = a.y + py * spread;
        const endX = tipX + px * spread * (1 - t * 0.4);
        const endY = tipY + py * spread * (1 - t * 0.4);
        const bend = halfW * (0.75 - k * 0.15);
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.quadraticCurveTo(
          (startX + endX) / 2 + px * bend,
          (startY + endY) / 2 + py * bend,
          endX,
          endY,
        );
        ctx.strokeStyle = k === 1 ? 'rgba(220, 252, 231, 0.82)' : 'rgba(74, 222, 128, 0.68)';
        ctx.lineWidth = (k === 1 ? 4.6 : 3.2) * (1 - t * 0.45);
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Leaf-mist particles swirling through the swath.
      for (let k = 0; k < 12; k += 1) {
        const frac = ((k * 0.113 + t * 0.75) % 1 + 1) % 1;
        const lat = Math.sin(k * 2.7 + t * 8) * halfW * 0.72;
        const lx = a.x + ux * len * frac + px * lat;
        const ly = a.y + uy * len * frac + py * lat;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang + k * 0.9 + t * 4);
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(3.2, 6 * scalePx + 1), Math.max(1.6, 2.6 * scalePx + 0.7), 0, 0, Math.PI * 2);
        ctx.fillStyle = k % 3 === 0 ? 'rgba(220, 252, 231, 0.78)' : 'rgba(74, 222, 128, 0.72)';
        ctx.fill();
        ctx.restore();
      }
    } else {
      // Base golden slash arc.
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(
        (a.x + b.x) / 2 + px * 20,
        (a.y + b.y) / 2 + py * 20,
        b.x,
        b.y,
      );
      ctx.strokeStyle = rgba(rgb, 0.8);
      ctx.lineWidth = 5 * (1 - t * 0.5);
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = 10;
      ctx.stroke();
    }

    // Expanding shock ring at the phase transition origin (isometric).
    traceGroundRingPx(ctx, a.x, a.y, 8 + 26 * t, camera);
    ctx.strokeStyle = rgba(rgb, 0.6 * alpha);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  private drawRockExecute(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const alpha = 1 - t;
    const rgb: Rgb = [251, 191, 36];
    const crimson: Rgb = [239, 68, 68];
    ctx.save();
    ctx.globalAlpha = alpha;
    // Bright crimson-gold execute shatter flash.
    const blast = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 26 + 54 * t);
    blast.addColorStop(0, 'rgba(255, 250, 220, 0.92)');
    blast.addColorStop(0.3, 'rgba(251, 191, 36, 0.62)');
    blast.addColorStop(0.62, 'rgba(239, 68, 68, 0.38)');
    blast.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = blast;
    traceGroundRingPx(ctx, p.x, p.y, 26 + 54 * t, camera);
    ctx.fill();

    // Expanding gold + crimson isometric rings.
    for (let k = 0; k < 2; k += 1) {
      traceGroundRingPx(ctx, p.x, p.y, 10 + (44 + k * 14) * t, camera);
      ctx.strokeStyle = k === 0 ? rgba(rgb, 0.9) : rgba(crimson, 0.7);
      ctx.lineWidth = (4 - k) * (1 - t * 0.55);
      ctx.shadowColor = rgba(k === 0 ? rgb : crimson, 0.95);
      ctx.shadowBlur = 16;
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // Shatter shards (crimson-edged obsidian fragments).
    for (let k = 0; k < 12; k += 1) {
      const a = (k / 12) * Math.PI * 2 + 0.4;
      const r1 = 12 + 28 * t;
      const r2 = r1 + 16 * (1 - t * 0.4);
      const w = 0.1;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
      ctx.lineTo(p.x + Math.cos(a + w) * r2, p.y + Math.sin(a + w) * r2);
      ctx.lineTo(p.x + Math.cos(a) * (r2 + 3), p.y + Math.sin(a) * (r2 + 3));
      ctx.lineTo(p.x + Math.cos(a - w) * r2, p.y + Math.sin(a - w) * r2);
      ctx.closePath();
      ctx.fillStyle = k % 3 === 0 ? rgba([255, 237, 190], 0.9) : rgba([254, 202, 202], 0.85);
      ctx.fill();
      ctx.strokeStyle = k % 2 === 0 ? rgba(rgb, 0.9) : rgba(crimson, 0.85);
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    // Core flash.
    ctx.beginPath();
    ctx.arc(p.x, p.y, 22 * (1 - t) + 4, 0, Math.PI * 2);
    const flash = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 28 * (1 - t) + 6);
    flash.addColorStop(0, 'rgba(255, 250, 220, 0.9)');
    flash.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = flash;
    ctx.fill();
    ctx.restore();
  }

  private drawIceRoot(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
    timeMs: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const aspect = groundAspect(camera);
    const rgb: Rgb = [56, 189, 248];
    const alpha = t < 0.85 ? 1 : clamp((1 - t) / 0.15, 0, 1);
    const scalePx = camera.scale;
    const baseR = Math.max(12, 80 * scalePx);
    const timeSec = timeMs / 1000;
    const grow = 0.6 + 0.4 * Math.min(1, t * 3);
    const burst = clamp(t * 3.2, 0, 1);

    ctx.save();
    ctx.globalAlpha = alpha;

    // Frost mist core (isometric ground glow).
    fillGroundGlow(ctx, p.x, p.y, baseR * 1.15, camera, [
      [0, 'rgba(186, 230, 253, 0.32)'],
      [0.55, 'rgba(125, 211, 252, 0.16)'],
      [1, 'rgba(56, 189, 248, 0)'],
    ]);

    // Frost ground rings (isometric).
    traceGroundRingPx(ctx, p.x, p.y, baseR * grow, camera);
    ctx.strokeStyle = rgba(rgb, 0.8);
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = -(timeSec * 16);
    ctx.stroke();
    ctx.setLineDash([]);
    traceGroundRingPx(ctx, p.x, p.y, baseR * grow * 0.72, camera);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.42)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Faceted translucent cyan crystals bursting around the dummy's isometric base.
    const crystalCount = 11;
    for (let k = 0; k < crystalCount; k += 1) {
      const a = (k / crystalCount) * Math.PI * 2 + 0.18 + timeSec * 0.16;
      const ringFrac = k % 3 === 0 ? 0.55 : 0.94;
      const cx = p.x + Math.cos(a) * baseR * ringFrac * grow;
      const cy = p.y + Math.sin(a) * baseR * ringFrac * aspect * grow;
      const isLarge = k % 3 === 0;
      const h = (isLarge ? 16 + (k % 4) * 3 : 7 + (k % 3) * 2.5) * grow * (0.55 + 0.45 * burst);
      const w = h * 0.46;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(Math.sin(a) * aspect, Math.cos(a)) * 0.35);
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.lineTo(w, -h * 0.34);
      ctx.lineTo(w * 0.66, h * 0.28);
      ctx.lineTo(-w * 0.66, h * 0.28);
      ctx.lineTo(-w, -h * 0.34);
      ctx.closePath();
      const cg = ctx.createLinearGradient(-w, -h, w, h * 0.3);
      cg.addColorStop(0, 'rgba(240, 249, 255, 0.96)');
      cg.addColorStop(0.4, 'rgba(186, 230, 253, 0.9)');
      cg.addColorStop(0.75, 'rgba(56, 189, 248, 0.85)');
      cg.addColorStop(1, 'rgba(2, 132, 199, 0.78)');
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.95)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      // Facet ridge highlights.
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.94);
      ctx.lineTo(0, h * 0.2);
      ctx.moveTo(0, -h * 0.94);
      ctx.lineTo(w * 0.62, -h * 0.32);
      ctx.moveTo(0, -h * 0.94);
      ctx.lineTo(-w * 0.62, -h * 0.32);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.7);
      ctx.lineTo(w * 0.24, -h * 0.05);
      ctx.lineTo(0, h * 0.12);
      ctx.closePath();
      ctx.fillStyle = 'rgba(224, 242, 254, 0.42)';
      ctx.fill();
      ctx.restore();
    }

    // Additive frost core bloom.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const bloom = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, baseR * 0.9);
    bloom.addColorStop(0, 'rgba(224, 242, 254, 0.45)');
    bloom.addColorStop(0.5, 'rgba(56, 189, 248, 0.2)');
    bloom.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(p.x, p.y, baseR * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Floating ice motes.
    for (let k = 0; k < 6; k += 1) {
      const frac = ((timeSec * 0.9 + k * 0.17) % 1 + 1) % 1;
      const mx = p.x + Math.sin(k * 5.3 + timeSec) * baseR * 0.7;
      const my = p.y - frac * baseR * 0.75 + baseR * 0.12 * aspect;
      drawSnowflake(
        ctx,
        mx,
        my,
        Math.max(2.2, (4.5 - frac * 1.5) * scalePx + 1.6),
        timeSec * 1.4 + k,
        `rgba(224, 242, 254, ${0.75 * (1 - frac * 0.7)})`,
        1,
      );
    }
    ctx.restore();
  }

  private drawEHit(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const alpha = 1 - t;
    const rgb: Rgb = [253, 224, 71];
    ctx.save();
    ctx.globalAlpha = alpha;
    // Slash streaks.
    for (const rot of [-0.65, 0.65]) {
      const a = rot;
      const len = 20 + 16 * t;
      ctx.beginPath();
      ctx.moveTo(p.x - Math.cos(a) * len, p.y - Math.sin(a) * len);
      ctx.lineTo(p.x + Math.cos(a) * len, p.y + Math.sin(a) * len);
      ctx.strokeStyle = rgba(rot < 0 ? rgb : [255, 255, 255], 0.82);
      ctx.lineWidth = 3.2 * (1 - t * 0.6);
      ctx.shadowColor = rgba(rgb, 0.8);
      ctx.shadowBlur = 8;
      ctx.stroke();
    }
    traceGroundRingPx(ctx, p.x, p.y, 7 + 28 * t, camera);
    ctx.strokeStyle = rgba(rgb, 0.7);
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
  }

  private drawRCastEffect(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const rgb = elementRgb(fx.element);
    const alpha = 1 - t;
    ctx.save();
    ctx.globalAlpha = alpha;
    traceGroundRingPx(ctx, p.x, p.y, 14 + 22 * t, camera);
    ctx.strokeStyle = rgba(rgb, 0.6);
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.stroke();
    ctx.restore();
  }

  private drawRTerrainHit(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
    timeMs: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const rgb = elementRgb(fx.element);
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.025);
    const alpha = 1 - t * 0.7;
    ctx.save();
    ctx.globalAlpha = alpha;
    traceGroundRingPx(
      ctx,
      p.x,
      p.y,
      (fx.radius ?? 120) * camera.scale * (0.75 + 0.15 * pulse),
      camera,
    );
    ctx.strokeStyle = rgba(rgb, 0.85);
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -(timeMs * 0.02);
    ctx.stroke();
    ctx.setLineDash([]);
    traceGroundRingPx(ctx, p.x, p.y, 6 + 6 * pulse, camera);
    ctx.fillStyle = rgba([255, 255, 255], 0.75);
    ctx.fill();
    ctx.restore();
  }

  private effectZone(
    state: SimState,
    pos: Vec2,
    element: Element | undefined,
  ): TerrainZone | null {
    let best: TerrainZone | null = null;
    let bestD = Infinity;
    for (const zone of state.terrain) {
      if (element && element !== 'none' && zone.element !== element) continue;
      const d = pointInZone(pos, zone) ? 0 : distanceToZone(pos, zone);
      if (d < bestD) {
        bestD = d;
        best = zone;
      }
    }
    return best && bestD <= 240 ? best : null;
  }

  private drawRDetonation(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    fx: VisualEffect,
    t: number,
    timeMs: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const rgb = elementRgb(fx.element);
    const alpha = 1 - t;
    const zone = this.effectZone(state, fx.pos, fx.element);

    ctx.save();
    if (zone) {
      ctx.save();
      // Ground footprint.
      traceZone(ctx, camera, zone);
      ctx.fillStyle = rgba(rgb, 0.14 + 0.16 * (1 - t));
      ctx.fill();
      ctx.shadowColor = rgba(rgb, 0.95);
      ctx.shadowBlur = 16 + 10 * (1 - t);
      traceZone(ctx, camera, zone);
      ctx.strokeStyle = rgba(rgb, 0.85 * alpha + 0.15);
      ctx.lineWidth = 3;
      ctx.stroke();
      // Lifted 56u cliff-top contour wrapping the 2.5D cliff face.
      traceZoneTop(ctx, camera, zone);
      ctx.fillStyle = rgba(rgb, 0.18 + 0.14 * alpha);
      ctx.fill();
      traceZoneTop(ctx, camera, zone);
      ctx.strokeStyle = rgba([255, 245, 214], 0.75 * alpha + 0.2);
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }

    ctx.globalAlpha = alpha;
    // Expanding isometric blast rings.
    const baseR = Math.max(20, (fx.radius ?? 200) * camera.scale);
    for (let k = 0; k < 2; k += 1) {
      const rr = baseR * (0.35 + 0.85 * t) * (1 - k * 0.25);
      traceGroundRingPx(ctx, p.x, p.y, rr, camera);
      ctx.strokeStyle = rgba(k === 0 ? [255, 244, 214] : rgb, (k === 0 ? 0.85 : 0.55) * alpha);
      ctx.lineWidth = k === 0 ? 4.5 : 2.4;
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = k === 0 ? 16 : 8;
      ctx.stroke();
    }
    // Radial spikes (isometric).
    ctx.shadowBlur = 6;
    const aspect = groundAspect(camera);
    for (let k = 0; k < 12; k += 1) {
      const a = (k / 12) * Math.PI * 2 + (fx.element === 'rock' ? 0.22 : 0.4);
      const r1 = baseR * (0.2 + 0.55 * t);
      const r2 = r1 + baseR * 0.35 * (1 - t * 0.4);
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1 * aspect);
      ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2 * aspect);
      ctx.strokeStyle = rgba(k % 2 === 0 ? [255, 245, 210] : rgb, 0.75 * alpha);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // Core flash.
    const coreR = baseR * 0.6 * (1 - t) + 6;
    const flash = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, coreR);
    flash.addColorStop(0, 'rgba(255, 252, 235, 0.85)');
    flash.addColorStop(0.5, rgba(rgb, 0.45));
    flash.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = flash;
    ctx.beginPath();
    ctx.arc(p.x, p.y, coreR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    void timeMs;
  }

  private drawRShockBand(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    fx: VisualEffect,
    t: number,
    timeMs: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const alpha = 1 - t;
    const rgb: Rgb = [245, 158, 11];
    const zone = this.effectZone(state, fx.pos, 'rock');
    const reachPx = clamp((fx.radius ?? 200) * camera.scale, 12, 420);

    ctx.save();
    if (zone) {
      ctx.save();
      // Wall footprint.
      traceZone(ctx, camera, zone);
      ctx.fillStyle = rgba(rgb, 0.1 + 0.12 * (1 - t));
      ctx.fill();
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = 14;
      traceZone(ctx, camera, zone);
      ctx.strokeStyle = rgba([255, 220, 150], 0.85);
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 7]);
      ctx.lineDashOffset = -(timeMs * 0.04);
      ctx.stroke();
      ctx.setLineDash([]);
      // Lifted 56u cliff-top contour.
      traceZoneTop(ctx, camera, zone);
      ctx.fillStyle = rgba(rgb, 0.14 + 0.12 * (1 - t));
      ctx.fill();
      traceZoneTop(ctx, camera, zone);
      ctx.strokeStyle = rgba([255, 236, 190], 0.8);
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = alpha;
    traceGroundRingPx(ctx, p.x, p.y, Math.max(4, reachPx), camera);
    ctx.strokeStyle = rgba(rgb, 0.78);
    ctx.lineWidth = 5;
    ctx.shadowColor = rgba(rgb, 0.95);
    ctx.shadowBlur = 16;
    ctx.stroke();
    traceGroundRingPx(ctx, p.x, p.y, Math.max(2, reachPx * 0.82), camera);
    ctx.strokeStyle = rgba([255, 240, 200], 0.42);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  private drawRAreaBlast(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    fx: VisualEffect,
    t: number,
    timeMs: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const rgb = elementRgb(fx.element);
    const alpha = 1 - t;
    const zone = this.effectZone(state, fx.pos, fx.element);
    const baseR = Math.max(18, (fx.radius ?? 320) * camera.scale);

    ctx.save();
    if (zone) {
      ctx.save();
      traceZone(ctx, camera, zone);
      ctx.fillStyle = rgba(rgb, 0.12 + 0.14 * (1 - t));
      ctx.fill();
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = 14;
      traceZone(ctx, camera, zone);
      ctx.strokeStyle = rgba([255, 255, 255], 0.6 * alpha + 0.2);
      ctx.lineWidth = 2.6;
      ctx.stroke();
      traceZoneTop(ctx, camera, zone);
      ctx.strokeStyle = rgba(rgb, 0.7 * alpha + 0.2);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    ctx.globalAlpha = alpha;
    // Expanding isometric shock rings.
    for (let k = 0; k < 3; k += 1) {
      const rr = baseR * (0.28 + 0.82 * t) * (1 - k * 0.17);
      traceGroundRingPx(ctx, p.x, p.y, Math.max(2, rr), camera);
      ctx.strokeStyle = rgba(k === 0 ? [255, 255, 255] : rgb, (k === 0 ? 0.7 : 0.48) * alpha);
      ctx.lineWidth = k === 0 ? 3.6 : 2;
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = 12;
      ctx.stroke();
    }
    fillGroundGlow(ctx, p.x, p.y, baseR * (0.3 + 0.7 * t), camera, [
      [0, rgba(rgb, 0.24 * alpha)],
      [1, rgba(rgb, 0)],
    ]);
    ctx.restore();
    void timeMs;
  }

  private drawFlash(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
  ): void {
    const rgb: Rgb = [253, 224, 71];
    const alpha = 1 - t;
    if (fx.endPos) {
      const a = camera.worldToScreen(fx.pos);
      const b = camera.worldToScreen(fx.endPos);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const px = -uy;
      const py = ux;
      ctx.save();
      ctx.globalAlpha = alpha;
      // Blink streak.
      const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      grad.addColorStop(0, rgba(rgb, 0.08));
      grad.addColorStop(0.5, rgba([255, 255, 255], 0.85));
      grad.addColorStop(1, rgba(rgb, 0.9));
      ctx.strokeStyle = grad;
      ctx.lineWidth = 5;
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      // Twin side lines.
      ctx.shadowBlur = 0;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(a.x + px * 9 * side, a.y + py * 9 * side);
        ctx.lineTo(b.x + px * 3 * side, b.y + py * 3 * side);
        ctx.strokeStyle = rgba(rgb, 0.55 * alpha);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      // Start poof (isometric ground ring).
      traceGroundRingPx(ctx, a.x, a.y, 6 + 16 * t, camera);
      ctx.strokeStyle = rgba([255, 255, 255], 0.6 * alpha);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      void ux;
      void uy;
      return;
    }

    // Destination burst.
    const p = camera.worldToScreen(fx.pos);
    const flashAspect = groundAspect(camera);
    ctx.save();
    ctx.globalAlpha = alpha;
    const rr = 8 + 34 * t;
    traceGroundRingPx(ctx, p.x, p.y, rr, camera);
    ctx.strokeStyle = rgba(rgb, 0.85);
    ctx.lineWidth = 3;
    ctx.shadowColor = rgba(rgb, 0.9);
    ctx.shadowBlur = 14;
    ctx.stroke();
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      const r1 = rr * 0.55;
      const r2 = rr * 1.2;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1 * flashAspect);
      ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2 * flashAspect);
      ctx.strokeStyle = rgba(k % 2 === 0 ? [255, 255, 255] : rgb, 0.75 * alpha);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawIgnite(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    fx: VisualEffect,
    t: number,
    timeMs: number,
  ): void {
    const dummy = state.dummy;
    const pos = dummy ? dummy.pos : fx.pos;
    const p = camera.worldToScreen(pos);
    const r = Math.max(10, (dummy?.radius ?? 65) * camera.scale);
    const timeSec = timeMs / 1000;
    const fade = t > 0.88 ? clamp((1 - t) / 0.12, 0, 1) : 1;
    const rgb: Rgb = [249, 115, 22];
    ctx.save();
    ctx.globalAlpha = fade;
    const aspect = groundAspect(camera);
    // Ground ember ring (isometric).
    traceGroundRingPx(ctx, p.x, p.y, r * 1.05, camera);
    ctx.strokeStyle = rgba(rgb, 0.45);
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 5]);
    ctx.lineDashOffset = -(timeSec * 20);
    ctx.stroke();
    ctx.setLineDash([]);

    // Flame tongues rising around the dummy's isometric base.
    for (let k = 0; k < 7; k += 1) {
      const a = timeSec * 1.1 + (k / 7) * Math.PI * 2;
      const sway = Math.sin(timeSec * 7 + k * 2.1) * 4;
      const baseX = p.x + Math.cos(a) * r * 0.75 + sway;
      const baseY = p.y + Math.sin(a) * r * 0.45 * aspect - 4;
      const h = 14 + 8 * Math.sin(timeSec * 9 + k * 1.7);
      ctx.beginPath();
      ctx.moveTo(baseX - 4.2, baseY);
      ctx.quadraticCurveTo(baseX - 1, baseY - h * 0.55, baseX + sway * 0.5, baseY - h);
      ctx.quadraticCurveTo(baseX + 3.6, baseY - h * 0.45, baseX + 4.2, baseY);
      ctx.closePath();
      const fg = ctx.createLinearGradient(baseX, baseY, baseX, baseY - h);
      fg.addColorStop(0, 'rgba(239, 68, 68, 0.85)');
      fg.addColorStop(0.6, 'rgba(249, 115, 22, 0.85)');
      fg.addColorStop(1, 'rgba(253, 224, 71, 0.3)');
      ctx.fillStyle = fg;
      ctx.shadowColor = 'rgba(249, 115, 22, 0.8)';
      ctx.shadowBlur = 8;
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    // Rising embers.
    for (let k = 0; k < 6; k += 1) {
      const frac = ((timeSec * 0.3 + k * 0.17) % 1 + 1) % 1;
      const ex = p.x + Math.sin(k * 3.3 + timeSec) * r * 0.65;
      const ey = p.y - frac * r * 1.6;
      ctx.beginPath();
      ctx.arc(ex, ey, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = rgba([253, 224, 71], 0.65 * (1 - frac));
      ctx.fill();
    }
    ctx.restore();
  }

  private drawHydra(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const rgb: Rgb = [239, 68, 68];
    const alpha = 1 - t;
    const maxR = Math.max(24, (fx.radius ?? HYDRA_RADIUS) * camera.scale);
    const rr = maxR * (0.25 + 0.75 * (1 - Math.pow(1 - t, 2)));
    const aspect = groundAspect(camera);
    ctx.save();
    ctx.globalAlpha = alpha;
    // Crimson cleave disk (isometric).
    const grad = ctx.createRadialGradient(p.x, p.y, rr * 0.2, p.x, p.y, rr);
    grad.addColorStop(0, 'rgba(248, 113, 113, 0.05)');
    grad.addColorStop(0.8, 'rgba(239, 68, 68, 0.20)');
    grad.addColorStop(1, 'rgba(252, 165, 165, 0.42)');
    ctx.fillStyle = grad;
    traceGroundRingPx(ctx, p.x, p.y, rr, camera);
    ctx.fill();

    traceGroundRingPx(ctx, p.x, p.y, rr, camera);
    ctx.strokeStyle = rgba([252, 165, 165], 0.85);
    ctx.lineWidth = 3.4;
    ctx.shadowColor = rgba(rgb, 0.9);
    ctx.shadowBlur = 14;
    ctx.stroke();

    // Radial cleave slashes (isometric).
    ctx.shadowBlur = 4;
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2 + t * 0.5;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * rr * 0.35, p.y + Math.sin(a) * rr * 0.35 * aspect);
      ctx.lineTo(p.x + Math.cos(a) * rr * 0.96, p.y + Math.sin(a) * rr * 0.96 * aspect);
      ctx.strokeStyle = rgba([254, 202, 202], 0.55 * alpha + 0.2);
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawAaHit(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    fx: VisualEffect,
    t: number,
  ): void {
    const p = camera.worldToScreen(fx.pos);
    const rgb: Rgb = fx.element && fx.element !== 'none' ? elementRgb(fx.element) : [241, 245, 249];
    const alpha = 1 - t;
    ctx.save();
    ctx.globalAlpha = alpha;
    const aaAspect = groundAspect(camera);
    traceGroundRingPx(ctx, p.x, p.y, 5 + 18 * t, camera);
    ctx.strokeStyle = rgba([255, 255, 255], 0.8);
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let k = 0; k < 6; k += 1) {
      const a = (k / 6) * Math.PI * 2 + 0.5;
      const r1 = 4 + 10 * t;
      const r2 = r1 + 7;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1 * aaAspect);
      ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2 * aaAspect);
      ctx.strokeStyle = rgba(rgb, 0.7);
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Aim indicators (Quick Cast with Indicator)
  // -------------------------------------------------------------------------

  // -------------------------------------------------------------------------
  // W (Terrashape) terrain-siphon & elemental grab VFX
  // -------------------------------------------------------------------------

  private drawWSiphon(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    const champ = state.qiyana;
    const siphon = state.wSiphon;
    const wDash = champ.wDash;
    if (!siphon && !wDash) return;
    const now = frame.timeMs;
    const timeSec = now / 1000;
    const aspect = groundAspect(camera);
    const element: Element = (siphon?.element ?? wDash?.element ?? 'rock') as Element;
    const rgb = elementRgb(element);
    const scalePx = camera.scale;
    const r = Math.max(7, champ.radius * scalePx);
    const champP = camera.worldToScreen(champ.pos);
    let faceAngle = champ.facingAngle;
    if (!Number.isFinite(faceAngle)) faceAngle = 0;

    // 2-3 translucent elemental dash afterimage silhouettes along Qiyana's W dash path.
    if (wDash) {
      const fromP = camera.worldToScreen(wDash.from);
      const toP = champP;
      const pathDx = toP.x - fromP.x;
      const pathDy = toP.y - fromP.y;
      const pathLen = Math.hypot(pathDx, pathDy);
      const dashAng = Math.atan2(wDash.dir.y, wDash.dir.x);
      const trailUx = pathLen > 2 ? pathDx / pathLen : Math.cos(dashAng);
      const trailUy = pathLen > 2 ? pathDy / pathLen : Math.sin(dashAng);
      for (let k = 1; k <= 3; k += 1) {
        const back = Math.min(pathLen, k * r * 0.6);
        if (back < 2) continue;
        drawChampionGhost(
          ctx,
          toP.x - trailUx * back,
          toP.y - trailUy * back,
          r,
          dashAng,
          rgb,
          0.28 - k * 0.06,
        );
      }
      const swath = ctx.createLinearGradient(fromP.x, fromP.y, toP.x, toP.y);
      swath.addColorStop(0, rgba(rgb, 0));
      swath.addColorStop(0.65, rgba(rgb, 0.2));
      swath.addColorStop(1, rgba(rgb, 0.5));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = swath;
      ctx.lineWidth = Math.max(6, r * 0.55);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fromP.x, fromP.y);
      ctx.lineTo(toP.x, toP.y);
      ctx.stroke();
      ctx.restore();
    }

    if (!siphon) return;
    const g = camera.worldToScreen(siphon.grabPoint);
    const progress = clamp((now - siphon.startedAtMs) / Math.max(1, siphon.durationMs), 0, 1);
    const fade = 1 - progress;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 16);

    // 1) Elemental ground ripple & erupting terrain ring at grabPoint (isometric).
    ctx.save();
    const rippleR = Math.max(10, 68 * scalePx) * (0.45 + progress * 0.85);
    fillGroundGlow(ctx, g.x, g.y, rippleR * 1.6, camera, [
      [0, rgba(rgb, 0.48 * fade + 0.08)],
      [0.55, rgba(rgb, 0.22 * fade)],
      [1, rgba(rgb, 0)],
    ]);
    for (let k = 0; k < 2; k += 1) {
      traceGroundRingPx(ctx, g.x, g.y, rippleR * (0.8 + k * 0.4), camera);
      ctx.strokeStyle = rgba(rgb, (0.72 - k * 0.24) * (0.45 + 0.55 * fade));
      ctx.lineWidth = 2.6 - k * 0.7;
      ctx.stroke();
    }
    if (element === 'rock') {
      for (let k = 0; k < 6; k += 1) {
        const a = (k / 6) * Math.PI * 2 + 0.25;
        const cInner = 0.2;
        const cMid = 0.62;
        const cOuter = 0.95 + (k % 2) * 0.16;
        ctx.beginPath();
        ctx.moveTo(
          g.x + Math.cos(a) * rippleR * cInner,
          g.y + Math.sin(a) * rippleR * aspect * cInner,
        );
        ctx.lineTo(
          g.x + Math.cos(a + 0.18) * rippleR * cMid,
          g.y + Math.sin(a + 0.18) * rippleR * aspect * cMid,
        );
        ctx.lineTo(
          g.x + Math.cos(a - 0.1) * rippleR * cOuter,
          g.y + Math.sin(a - 0.1) * rippleR * aspect * cOuter,
        );
        ctx.strokeStyle = rgba([254, 243, 199], 0.85 * fade + 0.1);
        ctx.lineWidth = 2.2;
        ctx.shadowColor = rgba(rgb, 0.9);
        ctx.shadowBlur = 8;
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      for (let k = 0; k < 5; k += 1) {
        const a = (k / 5) * Math.PI * 2 + timeSec * 0.8;
        const bx = g.x + Math.cos(a) * rippleR * 0.62;
        const by = g.y + Math.sin(a) * rippleR * 0.62 * aspect;
        const sh = Math.max(5, (8 + (k % 2) * 5) * scalePx * (0.6 + 0.6 * fade) + 4);
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(a + Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, -sh);
        ctx.lineTo(sh * 0.5, sh * 0.25);
        ctx.lineTo(0, sh * 0.6);
        ctx.lineTo(-sh * 0.5, sh * 0.2);
        ctx.closePath();
        ctx.fillStyle = '#57534e';
        ctx.fill();
        ctx.strokeStyle = rgba([251, 191, 36], 0.9 * fade + 0.1);
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
      }
    } else if (element === 'ice') {
      traceGroundRingPx(ctx, g.x, g.y, rippleR * 0.95, camera);
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -(timeSec * 26);
      ctx.strokeStyle = rgba([186, 230, 253], 0.8 * fade + 0.1);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
      for (let k = 0; k < 7; k += 1) {
        const a = (k / 7) * Math.PI * 2 + timeSec * 0.4;
        const bx = g.x + Math.cos(a) * rippleR * 0.82;
        const by = g.y + Math.sin(a) * rippleR * 0.82 * aspect;
        const ch = Math.max(5, (9 + (k % 3) * 4) * scalePx * (0.6 + 0.7 * fade) + 4);
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(a + Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, -ch);
        ctx.lineTo(ch * 0.45, 0);
        ctx.lineTo(0, ch * 0.5);
        ctx.lineTo(-ch * 0.45, 0);
        ctx.closePath();
        ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
        ctx.shadowColor = rgba(rgb, 0.9);
        ctx.shadowBlur = 7;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(14, 165, 233, 0.9)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();
      }
      for (let k = 0; k < 3; k += 1) {
        const a = (k / 3) * Math.PI * 2 + timeSec * 1.4;
        drawSnowflake(
          ctx,
          g.x + Math.cos(a) * rippleR * 0.5,
          g.y + Math.sin(a) * rippleR * 0.5 * aspect,
          Math.max(3, 5 * scalePx + 2),
          timeSec * 1.5 + k,
          `rgba(224, 242, 254, ${0.85 * fade + 0.1})`,
          1.1,
        );
      }
    } else if (element === 'grass') {
      for (let k = 0; k < 2; k += 1) {
        const a0 = timeSec * (2.2 + k * 1.3) * (k === 0 ? 1 : -1);
        const rr = rippleR * (0.68 + k * 0.26);
        ctx.beginPath();
        ctx.ellipse(g.x, g.y, rr, rr * aspect, 0, a0, a0 + 1.9);
        ctx.strokeStyle = rgba([134, 239, 172], (0.6 - k * 0.18) * fade + 0.1);
        ctx.lineWidth = 2.2 - k * 0.5;
        ctx.stroke();
      }
      for (let k = 0; k < 8; k += 1) {
        const a = (k / 8) * Math.PI * 2 + timeSec * 2.1;
        const lr = rippleR * (0.55 + (k % 3) * 0.16);
        ctx.save();
        ctx.translate(
          g.x + Math.cos(a) * lr,
          g.y + Math.sin(a) * lr * aspect,
        );
        ctx.rotate(a + timeSec * 2.4 + k);
        ctx.beginPath();
        ctx.ellipse(
          0,
          0,
          Math.max(3, 6 * scalePx + 2),
          Math.max(1.6, 2.6 * scalePx + 0.8),
          0,
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = `rgba(134, 239, 172, ${0.8 * fade + 0.12})`;
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();

    // 2) Curved additive elemental tether feeding Qiyana's centered Ohmlatl ring.
    const ringScreen = {
      x: champP.x + Math.cos(faceAngle) * r * 0.14,
      y: champP.y - r * 0.56,
    };
    const tdx = ringScreen.x - g.x;
    const tdy = ringScreen.y - g.y;
    const tLen = Math.hypot(tdx, tdy) || 1;
    const tnx = -tdy / tLen;
    const tny = tdx / tLen;
    const wobble = Math.sin(timeSec * 8 + progress * 6) * tLen * 0.1;
    const ctrlX = (g.x + ringScreen.x) / 2 + tnx * wobble;
    const ctrlY = (g.y + ringScreen.y) / 2 + tny * wobble;
    const quadPoint = (frac: number): Vec2 => {
      const mt = 1 - frac;
      return {
        x: mt * mt * g.x + 2 * mt * frac * ctrlX + frac * frac * ringScreen.x,
        y: mt * mt * g.y + 2 * mt * frac * ctrlY + frac * frac * ringScreen.y,
      };
    };
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // Wide additive glow arc.
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    ctx.quadraticCurveTo(ctrlX, ctrlY, ringScreen.x, ringScreen.y);
    ctx.strokeStyle = rgba(rgb, 0.22 * (0.5 + 0.5 * fade));
    ctx.lineWidth = Math.max(8, 18 * scalePx);
    ctx.stroke();
    // Main glowing siphon arc.
    ctx.save();
    ctx.shadowColor = rgba(rgb, 0.95);
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    ctx.quadraticCurveTo(ctrlX, ctrlY, ringScreen.x, ringScreen.y);
    ctx.strokeStyle = rgba(rgb, 0.9 * (0.5 + 0.5 * fade));
    ctx.lineWidth = Math.max(2.6, 3.2 + r * 0.05);
    ctx.stroke();
    ctx.restore();
    // White-hot core arc.
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    ctx.quadraticCurveTo(ctrlX, ctrlY, ringScreen.x, ringScreen.y);
    ctx.strokeStyle = rgba([255, 255, 255], 0.72 * (0.35 + 0.65 * fade));
    ctx.lineWidth = Math.max(1.2, r * 0.035);
    ctx.stroke();
    ctx.restore();

    // Glowing energy beads / shards pulled from terrain into the ring.
    for (let k = 0; k < 6; k += 1) {
      const frac = ((timeSec * 2.4 + k / 6) % 1 + 1) % 1;
      const bp = quadPoint(frac);
      const size = (2.6 + Math.sin(Math.PI * frac) * 2.8) * (scalePx * 0.9 + 0.5);
      ctx.save();
      ctx.translate(bp.x, bp.y);
      ctx.rotate(timeSec * 5 + k);
      if (element === 'rock') {
        ctx.beginPath();
        ctx.moveTo(0, -size * 1.2);
        ctx.lineTo(size, size * 0.8);
        ctx.lineTo(-size, size * 0.8);
        ctx.closePath();
        ctx.fillStyle = '#fde68a';
        ctx.fill();
        ctx.strokeStyle = rgba(rgb, 0.95);
        ctx.lineWidth = 1.1;
        ctx.stroke();
      } else if (element === 'ice') {
        ctx.beginPath();
        ctx.moveTo(0, -size * 1.4);
        ctx.lineTo(size * 0.75, 0);
        ctx.lineTo(0, size * 1.4);
        ctx.lineTo(-size * 0.75, 0);
        ctx.closePath();
        ctx.fillStyle = 'rgba(240, 249, 255, 0.95)';
        ctx.shadowColor = rgba(rgb, 0.9);
        ctx.shadowBlur = 6;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(14, 165, 233, 0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (element === 'grass') {
        ctx.beginPath();
        ctx.ellipse(0, 0, size * 1.3, size * 0.62, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(187, 247, 208, 0.95)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(5, 46, 22, 0.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.8, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.fill();
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, size * 0.9, 0, Math.PI * 2);
      ctx.fillStyle = rgba(rgb, 0.22 * (0.5 + 0.5 * fade));
      ctx.fill();
    }

    // Grab anchor isometric ring burst + ring imbue flash.
    traceGroundRingPx(ctx, g.x, g.y, 8 + 22 * progress, camera);
    ctx.strokeStyle = rgba(rgb, 0.75 * fade);
    ctx.lineWidth = 2.2;
    ctx.stroke();
    const imbueR = r * 0.94 * (0.82 + progress * 0.42);
    ctx.save();
    ctx.translate(ringScreen.x, ringScreen.y);
    ctx.scale(1, 0.88);
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowColor = rgba(rgb, 0.95);
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(0, 0, imbueR, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(rgb, 0.85 * fade + 0.1);
    ctx.lineWidth = Math.max(2, r * (0.14 - progress * 0.06));
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, imbueR * 0.72, 0, Math.PI * 2);
    ctx.strokeStyle = rgba([255, 255, 255], (0.6 * fade + 0.12) * (0.7 + 0.3 * pulse));
    ctx.lineWidth = Math.max(1.2, r * 0.05);
    ctx.stroke();
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // League-style Shift + Q / W / E / R quick-cast range & skillshot indicators
  // -------------------------------------------------------------------------

  private drawAbilityIndicator(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    const indicator =
      (frame as { indicatorAbility?: 'Q' | 'W' | 'E' | 'R' | null }).indicatorAbility ?? null;
    if (!indicator) return;
    const pointer = (frame as { pointerWorld?: Vec2 }).pointerWorld ?? state.cursor;
    const champ = state.qiyana;
    const origin = champ.pos;
    const originP = camera.worldToScreen(origin);
    const pointerP = camera.worldToScreen(pointer);
    const raw = sub(pointer, origin);
    const pointerDist = Math.hypot(raw.x, raw.y);
    const dir = pointerDist > 1e-4 ? normalize(raw) : normalize(champ.facing);
    const timeMs = frame.timeMs;
    const timeSec = timeMs / 1000;
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.008);
    const dashOffset = -(timeMs * 0.025);
    const scalePx = camera.scale;
    const cyan: Rgb = [56, 189, 248];
    const teal: Rgb = [45, 212, 191];
    const gold: Rgb = [253, 224, 71];
    const mutedRed: Rgb = [185, 28, 28];

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (indicator === 'Q') {
      const element = champ.element;
      const hasElement = element !== 'none';
      const rgb = hasElement ? elementRgb(element) : cyan;
      const baseRange = Q_BASE_RANGE;
      const baseHalf = Q_BASE_HALF_WIDTH;
      const maxRange = hasElement ? Q_ELEM_PHASE1_RANGE + Q_ELEM_PHASE2_RANGE : baseRange;

      // Range circle(s): 525 base, plus 865 dashed max-reach ring when holding an element.
      ctx.save();
      traceGroundRingPx(ctx, originP.x, originP.y, baseRange * scalePx, camera);
      ctx.strokeStyle = rgba(rgb, 0.42);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (hasElement) {
        traceGroundRingPx(ctx, originP.x, originP.y, maxRange * scalePx, camera);
        ctx.setLineDash([8, 7]);
        ctx.lineDashOffset = dashOffset;
        ctx.strokeStyle = rgba(rgb, 0.46);
        ctx.lineWidth = 1.7;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      // Directional skillshot corridor: 525 x 140 base.
      this.drawCorridor(
        ctx,
        camera,
        origin,
        dir,
        baseRange,
        baseHalf,
        rgba(rgb, 0.11),
        rgba(rgb, 0.72),
        [8, 6],
        dashOffset,
      );
      if (hasElement) {
        // Elemental Phase 2 extension: 340 x 170 tinted by held element.
        this.drawCorridor(
          ctx,
          camera,
          add(origin, scale(dir, Q_ELEM_PHASE1_RANGE)),
          dir,
          Q_ELEM_PHASE2_RANGE,
          Q_ELEM_HALF_WIDTH_2,
          rgba(rgb, 0.08),
          rgba(rgb, 0.55),
          [5, 7],
          dashOffset,
        );
      }
      // Crisp arrow tip at max reach.
      const tipWorld = add(origin, scale(dir, maxRange));
      const tipP = camera.worldToScreen(tipWorld);
      const arrowAng = Math.atan2(dir.y, dir.x);
      const tipSize = Math.max(8, 11 * scalePx + 8);
      ctx.save();
      ctx.translate(tipP.x, tipP.y);
      ctx.rotate(arrowAng);
      ctx.beginPath();
      ctx.moveTo(tipSize, 0);
      ctx.lineTo(-tipSize * 0.8, tipSize * 0.68);
      ctx.lineTo(-tipSize * 0.32, 0);
      ctx.lineTo(-tipSize * 0.8, -tipSize * 0.68);
      ctx.closePath();
      ctx.fillStyle = rgba(rgb, 0.85);
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      drawTag(
        ctx,
        camera,
        `Q · ${hasElement ? String(element).toUpperCase() : 'BASE'}${hasElement ? ' · 865' : ' · 525'}`,
        tipP.x,
        tipP.y - 20,
        rgba(rgb, 0.85),
        { fontSize: 10 },
      );
    } else if (indicator === 'W') {
      const query = queryTerrainAtPoint(pointer, origin, state.mode);
      const inRange = pointerDist <= W_GRAB_RANGE + 1e-6;
      const validGrab = Boolean(query.ok && query.zone && query.element && inRange);
      let rgb: Rgb = mutedRed;
      let targetWorld: Vec2 = pointer;
      let label = 'W · NO TERRAIN';
      if (validGrab && query.element) {
        rgb = elementRgb(query.element);
        targetWorld = query.matchedPoint ?? pointer;
        label = `W · ${String(query.element).toUpperCase()}`;
      } else if (query.reason === 'TERRAIN_OUT_OF_RANGE' || (query.zone && !inRange)) {
        targetWorld = pointer;
        label = 'W · OUT OF RANGE';
      } else if (query.zone && query.nearestTerrain && Number.isFinite(query.missDistanceU ?? Infinity)) {
        label = `W · NO TERRAIN (${String(query.nearestTerrain).toUpperCase()} ${Math.round(query.missDistanceU ?? 0)}u)`;
      }

      // 1100 u element-grab range circle (isometric).
      ctx.save();
      traceGroundRingPx(ctx, originP.x, originP.y, W_GRAB_RANGE * scalePx, camera);
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = dashOffset;
      ctx.strokeStyle = rgba(teal, 0.4);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 300 u dash arrow from Qiyana toward cursor.
      const dashEndWorld = add(origin, scale(dir, W_DASH_DIST));
      const dashEndP = camera.worldToScreen(dashEndWorld);
      const dashGrad = ctx.createLinearGradient(originP.x, originP.y, dashEndP.x, dashEndP.y);
      dashGrad.addColorStop(0, rgba(teal, 0.7));
      dashGrad.addColorStop(1, rgba(teal, 0.18));
      ctx.strokeStyle = dashGrad;
      ctx.lineWidth = Math.max(3.4, 5 * scalePx + 1);
      ctx.beginPath();
      ctx.moveTo(originP.x, originP.y);
      ctx.lineTo(dashEndP.x, dashEndP.y);
      ctx.stroke();
      ctx.save();
      ctx.strokeStyle = rgba(teal, 0.9);
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = dashOffset;
      ctx.beginPath();
      ctx.moveTo(originP.x, originP.y);
      ctx.lineTo(dashEndP.x, dashEndP.y);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.translate(dashEndP.x, dashEndP.y);
      ctx.rotate(Math.atan2(dashEndP.y - originP.y, dashEndP.x - originP.x));
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-7, 6);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, -6);
      ctx.closePath();
      ctx.fillStyle = rgba(teal, 0.92);
      ctx.fill();
      ctx.restore();

      // Pulsing reticle at the terrain point under the cursor.
      const cp = camera.worldToScreen(targetWorld);
      const reticleR = Math.max(10, 15 * scalePx + 5) + pulse * 3;
      ctx.save();
      traceGroundRingPx(ctx, cp.x, cp.y, reticleR, camera);
      ctx.strokeStyle = rgba(rgb, 0.55 + 0.3 * pulse);
      ctx.lineWidth = 2.2;
      ctx.shadowColor = rgba(rgb, 0.85);
      ctx.shadowBlur = validGrab ? 10 : 5;
      ctx.stroke();
      ctx.shadowBlur = 0;
      traceGroundRingPx(ctx, cp.x, cp.y, reticleR * 0.58, camera);
      ctx.strokeStyle = rgba(rgb, 0.75);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Rotating diamond.
      ctx.save();
      ctx.translate(cp.x, cp.y);
      ctx.rotate(timeSec * 1.6);
      const ds = reticleR * 0.36;
      ctx.beginPath();
      ctx.moveTo(0, -ds);
      ctx.lineTo(ds, 0);
      ctx.lineTo(0, ds);
      ctx.lineTo(-ds, 0);
      ctx.closePath();
      if (validGrab) {
        ctx.fillStyle = rgba(rgb, 0.35 + 0.3 * pulse);
        ctx.fill();
      }
      ctx.strokeStyle = rgba(rgb, 0.9);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
      // Crosshair ticks.
      for (let k = 0; k < 4; k += 1) {
        const a = (k * Math.PI) / 2;
        const r1 = reticleR + 2;
        const r2 = reticleR + 8;
        ctx.beginPath();
        ctx.moveTo(cp.x + Math.cos(a) * r1, cp.y + Math.sin(a) * r1);
        ctx.lineTo(cp.x + Math.cos(a) * r2, cp.y + Math.sin(a) * r2);
        ctx.strokeStyle = rgba(rgb, 0.8);
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (!validGrab) {
        // Muted-red invalid X marker.
        const xs = reticleR * 0.4;
        ctx.beginPath();
        ctx.moveTo(cp.x - xs, cp.y - xs);
        ctx.lineTo(cp.x + xs, cp.y + xs);
        ctx.moveTo(cp.x + xs, cp.y - xs);
        ctx.lineTo(cp.x - xs, cp.y + xs);
        ctx.strokeStyle = rgba([254, 202, 202], 0.75);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
      drawTag(ctx, camera, label, cp.x + 16, cp.y - 24, rgba(rgb, 0.85), {
        fontSize: 10,
        anchor: 'left',
      });
    } else if (indicator === 'E') {
      const dummy = state.dummy;
      const dummyAlive = Boolean(dummy && dummy.alive);
      let aimDir = dir;
      let dummyTargeted = false;
      let dummyHighlight = false;
      let dummyPos: Vec2 | null = null;
      if (dummy && dummyAlive) {
        dummyPos = camera.worldToScreen(dummy.pos);
        const toDummy = sub(dummy.pos, origin);
        const dummyDist = Math.hypot(toDummy.x, toDummy.y);
        const centeredInRange = dummyDist <= E_RANGE + dummy.radius;
        const hoveredDummy = distance(pointer, dummy.pos) <= dummy.radius + 90;
        if (hoveredDummy && dummyDist > 1e-4) {
          aimDir = normalize(toDummy);
          dummyTargeted = true;
        }
        dummyHighlight = hoveredDummy || centeredInRange;
      }

      // 650 u cast range circle around Qiyana (isometric).
      ctx.save();
      traceGroundRingPx(ctx, originP.x, originP.y, E_RANGE * scalePx, camera);
      ctx.setLineDash([6, 7]);
      ctx.lineDashOffset = dashOffset;
      ctx.strokeStyle = rgba(cyan, 0.4);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Target highlight ring on dummy if hovered/in-range.
      if (dummy && dummyAlive && dummyPos && dummyHighlight) {
        const dummyR = Math.max(8, dummy.radius * scalePx);
        const ringR = dummyR + 7 + pulse * 2.5;
        ctx.save();
        traceGroundRingPx(ctx, dummyPos.x, dummyPos.y, ringR, camera);
        ctx.strokeStyle = rgba(gold, 0.72 + 0.22 * pulse);
        ctx.lineWidth = 2.4;
        ctx.shadowColor = rgba(gold, 0.9);
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.shadowBlur = 0;
        // Corner brackets.
        const b = ringR + 5;
        const tick = 6;
        ctx.strokeStyle = 'rgba(254, 243, 199, 0.9)';
        ctx.lineWidth = 1.8;
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(dummyPos.x + sx * b, dummyPos.y + sy * (b - tick));
            ctx.lineTo(dummyPos.x + sx * b, dummyPos.y + sy * b);
            ctx.lineTo(dummyPos.x + sx * (b - tick), dummyPos.y + sy * b);
            ctx.stroke();
          }
        }
        ctx.restore();
        drawTag(ctx, camera, 'E · TARGET', dummyPos.x, dummyPos.y - ringR - 14, rgba(gold, 0.85), {
          fontSize: 9.5,
        });
      }

      // 650 u fixed-distance dash arrow showing the exact landing spot.
      const landWorld = add(origin, scale(aimDir, E_DASH_DISTANCE));
      const landP = camera.worldToScreen(landWorld);
      const dashGrad = ctx.createLinearGradient(originP.x, originP.y, landP.x, landP.y);
      dashGrad.addColorStop(0, rgba(cyan, 0.72));
      dashGrad.addColorStop(1, rgba(cyan, 0.22));
      ctx.strokeStyle = dashGrad;
      ctx.lineWidth = Math.max(4, 6 * scalePx + 1);
      ctx.beginPath();
      ctx.moveTo(originP.x, originP.y);
      ctx.lineTo(landP.x, landP.y);
      ctx.stroke();
      ctx.save();
      ctx.strokeStyle = 'rgba(240, 253, 250, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = dashOffset;
      ctx.beginPath();
      ctx.moveTo(originP.x, originP.y);
      ctx.lineTo(landP.x, landP.y);
      ctx.stroke();
      ctx.restore();
      // Arrowhead at landing.
      ctx.save();
      ctx.translate(landP.x, landP.y);
      ctx.rotate(Math.atan2(landP.y - originP.y, landP.x - originP.x));
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-8, 7);
      ctx.lineTo(-3.5, 0);
      ctx.lineTo(-8, -7);
      ctx.closePath();
      ctx.fillStyle = rgba(cyan, 0.92);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      // Exact landing marker.
      const landRing = Math.max(6, 9 * scalePx + 4) + pulse * 2;
      ctx.save();
      traceGroundRingPx(ctx, landP.x, landP.y, landRing, camera);
      ctx.strokeStyle = rgba(gold, 0.9);
      ctx.lineWidth = 2.2;
      ctx.shadowColor = rgba(gold, 0.9);
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(landP.x - landRing - 4, landP.y);
      ctx.lineTo(landP.x + landRing + 4, landP.y);
      ctx.moveTo(landP.x, landP.y - landRing - 4);
      ctx.lineTo(landP.x, landP.y + landRing + 4);
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.75)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();
      drawTag(
        ctx,
        camera,
        dummyTargeted ? 'E · THROUGH TARGET' : 'E · LANDING',
        landP.x,
        landP.y - landRing - 15,
        rgba(gold, 0.85),
        { fontSize: 9.5 },
      );
    } else if (indicator === 'R') {
      const goldRgb: Rgb = [251, 191, 36];
      const aimAng = Math.atan2(dir.y, dir.x);

      // 875 u range arc (plus faint full range ring) — isometric.
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(
        originP.x,
        originP.y,
        R_RANGE * scalePx,
        R_RANGE * cameraScaleY(camera),
        0,
        aimAng - 0.62,
        aimAng + 0.62,
      );
      ctx.strokeStyle = rgba(cyan, 0.72);
      ctx.lineWidth = 2.6;
      ctx.shadowColor = rgba(cyan, 0.85);
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.setLineDash([8, 8]);
      ctx.lineDashOffset = dashOffset;
      traceGroundRingPx(ctx, originP.x, originP.y, R_RANGE * scalePx, camera);
      ctx.strokeStyle = rgba(cyan, 0.18);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 875 x 280 wide shockwave corridor arrow toward cursor.
      this.drawCorridor(
        ctx,
        camera,
        origin,
        dir,
        R_RANGE,
        R_HALF_WIDTH,
        rgba(goldRgb, 0.09),
        rgba(goldRgb, 0.68),
        [10, 7],
        dashOffset,
      );
      const tipWorld = add(origin, scale(dir, R_RANGE));
      const tipP = camera.worldToScreen(tipWorld);
      const tipSize = Math.max(9, 12 * scalePx + 8);
      ctx.save();
      ctx.translate(tipP.x, tipP.y);
      ctx.rotate(aimAng);
      ctx.beginPath();
      ctx.moveTo(tipSize, 0);
      ctx.lineTo(-tipSize * 0.8, tipSize * 0.72);
      ctx.lineTo(-tipSize * 0.32, 0);
      ctx.lineTo(-tipSize * 0.8, -tipSize * 0.72);
      ctx.closePath();
      ctx.fillStyle = rgba(goldRgb, 0.88);
      ctx.shadowColor = rgba(goldRgb, 0.9);
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // Find the first terrain zone (wall/river/bush) intersected by the corridor.
      let firstZone: TerrainZone | null = null;
      let firstDist = Infinity;
      for (const zone of state.terrain) {
        if (zone.kind !== 'wall' && zone.kind !== 'river' && zone.kind !== 'bush') continue;
        if (!zone.rDetonates) continue;
        const hitDist = corridorZoneHitDistance(origin, dir, R_RANGE, R_HALF_WIDTH, zone);
        if (hitDist !== null && hitDist < firstDist) {
          firstDist = hitDist;
          firstZone = zone;
        }
      }
      if (firstZone) {
        const zrgb = elementRgb(firstZone.element);
        // Highlighted preview pulse on the first terrain zone that will detonate.
        ctx.save();
        traceZone(ctx, camera, firstZone);
        ctx.fillStyle = rgba(zrgb, 0.12 + 0.14 * pulse);
        ctx.fill();
        ctx.shadowColor = rgba(zrgb, 0.95);
        ctx.shadowBlur = 14 + 8 * pulse;
        traceZone(ctx, camera, firstZone);
        ctx.strokeStyle = rgba(zrgb, 0.82 + 0.18 * pulse);
        ctx.lineWidth = 2.6 + pulse * 1.2;
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.setLineDash([9, 6]);
        ctx.lineDashOffset = -(timeMs * 0.02);
        traceZone(ctx, camera, firstZone);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Entry pulse marker along the corridor.
        const entryWorld = add(origin, scale(dir, Math.min(firstDist, R_RANGE)));
        const entryP = camera.worldToScreen(entryWorld);
        const markerR = 12 + 5 * pulse;
        ctx.save();
        traceGroundRingPx(ctx, entryP.x, entryP.y, markerR, camera);
        ctx.strokeStyle = rgba(zrgb, 0.85);
        ctx.lineWidth = 2.2;
        ctx.shadowColor = rgba(zrgb, 0.9);
        ctx.shadowBlur = 8;
        ctx.stroke();
        ctx.restore();
        ctx.beginPath();
        ctx.arc(entryP.x, entryP.y, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.fill();
        drawTag(
          ctx,
          camera,
          `R · ${firstZone.name.toUpperCase()} DETONATES`,
          entryP.x,
          entryP.y - 26,
          rgba(zrgb, 0.9),
          { fontSize: 10 },
        );
      } else {
        drawTag(ctx, camera, 'R · NO TERRAIN IN PATH', tipP.x, tipP.y - 20, rgba(mutedRed, 0.85), {
          fontSize: 10,
        });
      }
    }

    // Small pointer echo so the aimed world point is always visible.
    if (indicator !== 'W') {
      traceGroundRingPx(ctx, pointerP.x, pointerP.y, 4, camera);
      ctx.strokeStyle = rgba(teal, 0.7);
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawAimIndicator(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    options: RenderOptions,
    frame: RenderFrameInfo,
  ): void {
    const aim = options.aimIndicator;
    if (!aim) return;
    const champ = state.qiyana;
    const origin = champ.pos;
    const dirRaw = sub(aim.cursorWorld, origin);
    const dist = Math.hypot(dirRaw.x, dirRaw.y);
    const dir = normalize(dirRaw);
    const timeMs = frame.timeMs;

    ctx.save();
    if (aim.action === 'Q') {
      const element = champ.element;
      const rgb = element === 'none' ? WHITE_RGB : elementRgb(element);
      const baseHalf = element === 'none' ? Q_BASE_HALF_WIDTH : Q_ELEM_HALF_WIDTH_1;
      const baseRange = element === 'none' ? Q_BASE_RANGE : Q_ELEM_PHASE1_RANGE;
      this.drawCorridor(
        ctx,
        camera,
        origin,
        dir,
        baseRange,
        baseHalf,
        rgba(rgb, 0.10),
        rgba(rgb, 0.75),
        [8, 6],
        -(timeMs * 0.025),
      );
      if (element !== 'none') {
        this.drawCorridor(
          ctx,
          camera,
          add(origin, scale(dir, baseRange)),
          dir,
          Q_ELEM_PHASE2_RANGE,
          Q_ELEM_HALF_WIDTH_2,
          rgba(rgb, 0.05),
          rgba(rgb, 0.45),
          [5, 7],
          -(timeMs * 0.025),
        );
      }
      const endWorld = add(origin, scale(dir, Math.min(dist, baseRange)));
      const endP = camera.worldToScreen(endWorld);
      drawTag(
        ctx,
        camera,
        `Q · ${element === 'none' ? 'BASE' : element.toUpperCase()}`,
        endP.x,
        endP.y - 18,
        rgba(rgb, 0.8),
        { fontSize: 10 },
      );
    } else if (aim.action === 'W') {
      const rgb: Rgb = frame.hover.valid && frame.hover.element ? elementRgb(frame.hover.element) : [148, 163, 184];
      const dashTo = add(origin, scale(dir, W_DASH_DIST));
      const a = camera.worldToScreen(origin);
      const b = camera.worldToScreen(dashTo);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.setLineDash([9, 7]);
      ctx.lineDashOffset = -(timeMs * 0.03);
      ctx.strokeStyle = rgba(rgb, 0.85);
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.setLineDash([]);
      // Arrowhead.
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-7, 6);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, -6);
      ctx.closePath();
      ctx.fillStyle = rgba(rgb, 0.9);
      ctx.fill();
      ctx.restore();
      // Snap radius ring at cursor.
      const cp = camera.worldToScreen(aim.cursorWorld);
      const snapU = state.mode === 'challenge' ? W_SNAP_CHALLENGE : W_SNAP_GUIDED;
      traceGroundRingPx(ctx, cp.x, cp.y, Math.max(5, snapU * camera.scale), camera);
      ctx.strokeStyle = rgba(rgb, 0.75);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      drawTag(ctx, camera, frame.hover.valid ? `W · ${String(frame.hover.element).toUpperCase()}` : 'W · TERRAIN', cp.x + 14, cp.y - 22, rgba(rgb, 0.8), {
        fontSize: 10,
        anchor: 'left',
      });
    } else if (aim.action === 'E') {
      const rgb: Rgb = [253, 224, 71];
      const originP = camera.worldToScreen(origin);
      // E cast range ring (isometric).
      traceGroundRingPx(ctx, originP.x, originP.y, E_RANGE * camera.scale, camera);
      ctx.setLineDash([5, 7]);
      ctx.strokeStyle = rgba(rgb, 0.35);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
      // Dash path.
      const dashLen = Math.min(E_DASH_DISTANCE, 550);
      const dashEnd = add(origin, scale(dir, dashLen));
      const b = camera.worldToScreen(dashEnd);
      const grad = ctx.createLinearGradient(originP.x, originP.y, b.x, b.y);
      grad.addColorStop(0, rgba(rgb, 0.55));
      grad.addColorStop(1, rgba(rgb, 0.1));
      ctx.strokeStyle = grad;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(originP.x, originP.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      const ang = Math.atan2(b.y - originP.y, b.x - originP.x);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-7, 6.5);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, -6.5);
      ctx.closePath();
      ctx.fillStyle = rgba(rgb, 0.9);
      ctx.fill();
      ctx.restore();
      const cp = camera.worldToScreen(aim.cursorWorld);
      drawTag(ctx, camera, 'E · AUDACITY', cp.x + 14, cp.y - 22, rgba(rgb, 0.8), {
        fontSize: 10,
        anchor: 'left',
      });
    } else if (aim.action === 'R') {
      const rgb: Rgb = [251, 191, 36];
      this.drawCorridor(
        ctx,
        camera,
        origin,
        dir,
        R_RANGE,
        R_HALF_WIDTH,
        rgba(rgb, 0.09),
        rgba(rgb, 0.75),
        [10, 7],
        -(timeMs * 0.03),
      );
      // Knockback chevrons at the end of the corridor.
      const far = add(origin, scale(dir, R_RANGE));
      const perpDir = perp(dir);
      for (let i = 0; i < 4; i += 1) {
        const along = R_RANGE * (0.35 + i * 0.16);
        const c = camera.worldToScreen(add(origin, scale(dir, along)));
        const p = camera.worldToScreen(perpDir);
        void p;
        const ang = Math.atan2(dir.y, dir.x);
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(ang);
        const fade = ((timeMs * 0.0018 + i * 0.25) % 1 + 1) % 1;
        const ox = (fade - 0.5) * 14;
        ctx.beginPath();
        ctx.moveTo(ox + 5, -8);
        ctx.lineTo(ox + 11, 0);
        ctx.lineTo(ox + 5, 8);
        ctx.strokeStyle = rgba(rgb, 0.45);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      const cp = camera.worldToScreen(aim.cursorWorld);
      void far;
      drawTag(ctx, camera, 'R · SUPREME DISPLAY', cp.x + 14, cp.y - 22, rgba(rgb, 0.8), {
        fontSize: 10,
        anchor: 'left',
      });
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Floating damage numbers / combat text
  // -------------------------------------------------------------------------

  private drawFloatingTexts(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    frame: RenderFrameInfo,
  ): void {
    const now = frame.timeMs;
    const windowMs = 950;
    const cutoff = now - windowMs;
    const events = state.events;
    let startIdx = events.length;
    while (startIdx > 0) {
      const ev = events[startIdx - 1]!;
      if (ev.timeMs < cutoff) break;
      startIdx -= 1;
    }
    let dmgCount = 0;
    for (let i = startIdx; i < events.length; i += 1) {
      const ev = events[i]!;
      if (ev.type !== 'DUMMY_DAMAGED') continue;
      const age = now - ev.timeMs;
      if (age < 0 || age > windowMs) continue;
      const data = ev.data;
      const amount =
        typeof ev.damage === 'number'
          ? ev.damage
          : typeof data?.['amount'] === 'number'
            ? data['amount']
            : 0;
      if (amount <= 0) continue;
      const source = typeof data?.['source'] === 'string' ? data['source'] : '';
      const execute = data?.['execute'] === true;
      const element = ev.element;
      const pos = ev.pos ?? state.dummy?.pos ?? state.qiyana.pos;
      const base = camera.worldToScreen(pos);
      const progress = clamp(age / windowMs, 0, 1);
      const pop = age < 90 ? 1.35 - 0.35 * (age / 90) : 1;
      // Slight outward parabolic arc.
      const lift = 18 + 62 * (1 - Math.pow(1 - progress, 2));
      const side = dmgCount % 2 === 0 ? -1 : 1;
      const drift =
        side * (10 + 10 * Math.min(1, progress * 1.6)) +
        Math.sin(dmgCount * 1.9 + i * 0.7) * 5 * progress;
      const x = base.x + drift;
      const y = base.y - 26 - lift - (dmgCount % 3) * 7;
      const alpha = age < 700 ? 1 : clamp(1 - (age - 700) / 250, 0, 1);
      const fontSize = (execute ? 18 : amount >= 120 ? 15 : 13) * pop;
      const rgb = damageRgb(source, element, execute);
      const label = `${Math.round(amount)}`;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize.toFixed(1)}px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // 4-point orange-gold burst star immediately left of execute numbers.
      if (execute) {
        const textW = ctx.measureText(label).width;
        const starX = x - textW / 2 - fontSize * 0.62;
        const starY = y;
        ctx.save();
        ctx.shadowColor = 'rgba(251, 146, 60, 0.95)';
        ctx.shadowBlur = 8;
        traceStar(ctx, starX, starY, 4, fontSize * 0.46, fontSize * 0.16, -Math.PI / 2 + 0.2);
        const sg = ctx.createLinearGradient(
          starX - fontSize * 0.4,
          starY - fontSize * 0.4,
          starX + fontSize * 0.4,
          starY + fontSize * 0.4,
        );
        sg.addColorStop(0, '#fef08a');
        sg.addColorStop(0.5, '#fbbf24');
        sg.addColorStop(1, '#f97316');
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(80, 30, 4, 0.9)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }

      // Crisp 3.5px dark outline + typed damage fill.
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#080a0e';
      ctx.lineJoin = 'round';
      ctx.strokeText(label, x, y);
      if (execute) {
        ctx.shadowColor = 'rgba(251, 191, 36, 0.9)';
        ctx.shadowBlur = 10;
      }
      ctx.fillStyle = rgba(rgb, 0.98);
      ctx.fillText(label, x, y);
      ctx.restore();
      dmgCount += 1;
    }
  }

  // -------------------------------------------------------------------------
  // Terrain miss feedback (red X + dashed line + badge)
  // -------------------------------------------------------------------------

  private drawTerrainMissFeedback(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    options: RenderOptions,
  ): void {
    const fb = options.terrainMissFeedback;
    if (!fb) return;
    const remaining = fb.expiresAtMs - state.timeMs;
    if (remaining <= 0) return;
    const alpha = clamp(remaining / 280, 0, 1);
    const c = camera.worldToScreen(fb.cursorWorld);
    const n = camera.worldToScreen(fb.nearestPoint);
    const timeSec = state.timeMs / 1000;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Dashed connector from the missed click to the nearest terrain boundary.
    const dx = n.x - c.x;
    const dy = n.y - c.y;
    if (Math.hypot(dx, dy) > 3) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(n.x, n.y);
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -(timeSec * 22);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.88)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // Endpoint marker at nearest terrain point.
      ctx.beginPath();
      ctx.arc(n.x, n.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(254, 202, 202, 0.9)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Crisp red X at the miss click.
    const pulse = 0.5 + 0.5 * Math.sin(state.timeMs * 0.02);
    ctx.save();
    traceGroundRingPx(ctx, c.x, c.y, 14 + 3 * pulse, camera);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    const s = 10;
    ctx.shadowColor = 'rgba(239, 68, 68, 0.9)';
    ctx.shadowBlur = 10;
    ctx.strokeStyle = 'rgba(4, 6, 10, 0.95)';
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    ctx.moveTo(c.x - s, c.y - s);
    ctx.lineTo(c.x + s, c.y + s);
    ctx.moveTo(c.x + s, c.y - s);
    ctx.lineTo(c.x - s, c.y + s);
    ctx.stroke();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(c.x - s, c.y - s);
    ctx.lineTo(c.x + s, c.y + s);
    ctx.moveTo(c.x + s, c.y - s);
    ctx.lineTo(c.x - s, c.y + s);
    ctx.stroke();
    ctx.restore();

    const rawLabel = typeof fb.label === 'string' ? fb.label.trim() : '';
    const text =
      rawLabel.length > 0
        ? rawLabel
        : `NO TERRAIN: ${Math.max(1, Math.round(fb.missDistance))}u from Wall`;
    drawTag(ctx, camera, text, c.x, c.y - 34, 'rgba(239, 68, 68, 0.92)', {
      fontSize: 11,
      textColor: '#fecaca',
      fillColor: 'rgba(30, 8, 10, 0.90)',
    });
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Cursor reticle + hover tag
  // -------------------------------------------------------------------------

  private drawCursorLayer(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    camera: Camera,
    options: RenderOptions,
    frame: RenderFrameInfo,
  ): void {
    const c = camera.worldToScreen(state.cursor);
    const hover = frame.hover;
    const dummy = state.dummy;
    const targetHover = !!dummy && dummy.alive && distance(state.cursor, dummy.pos) <= 80;
    const terrainHover = hover.showPreview && hover.valid && hover.zone;
    const mutedDry =
      hover.showPreview &&
      !hover.valid &&
      !targetHover &&
      hover.dryFloor &&
      hover.expectsTerrain;

    let rgb: Rgb = WHITE_RGB;
    if (targetHover) rgb = RED_RGB;
    else if (terrainHover && hover.zone) rgb = elementRgb(hover.zone.element);

    const muted = mutedDry && !targetHover && !terrainHover;
    const strong = targetHover || (terrainHover && hover.wReady);

    ctx.save();
    if (muted) {
      // Subtle muted cursor on dry lane floor during a W prompt.
      ctx.globalAlpha = 0.48;
      ctx.strokeStyle = rgba(rgb, 0.75);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 6.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.x, c.y, 1.3, 0, Math.PI * 2);
      ctx.fillStyle = rgba(rgb, 0.85);
      ctx.fill();
    } else {
      const rad = targetHover ? 11.5 : 9;
      ctx.strokeStyle = rgba(rgb, strong ? 0.96 : 0.82 * (hover.showPreview && hover.valid && !hover.wReady ? 0.75 : 1));
      ctx.lineWidth = targetHover ? 2.2 : 1.7;
      if (!muted) {
        ctx.shadowColor = rgba(rgb, strong ? 0.9 : 0.45);
        ctx.shadowBlur = strong ? 9 : 4;
      }
      ctx.beginPath();
      ctx.arc(c.x, c.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Four reticle ticks.
      for (let k = 0; k < 4; k += 1) {
        const a = (k * Math.PI) / 2;
        const inner = rad + 3;
        const outer = rad + (targetHover ? 8 : 6.5);
        ctx.beginPath();
        ctx.moveTo(c.x + Math.cos(a) * inner, c.y + Math.sin(a) * inner);
        ctx.lineTo(c.x + Math.cos(a) * outer, c.y + Math.sin(a) * outer);
        ctx.strokeStyle = rgba(rgb, 0.85);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(c.x, c.y, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = rgba(rgb, 0.95);
      ctx.fill();
    }
    ctx.restore();

    // Aim indicator cast reticle.
    if (options.aimIndicator) {
      const ap = camera.worldToScreen(options.aimIndicator.cursorWorld);
      const pulse = 0.5 + 0.5 * Math.sin(frame.timeMs * 0.008);
      ctx.save();
      ctx.beginPath();
      ctx.arc(ap.x, ap.y, 15 + 2 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // W READY tag on valid hovered terrain (disabled in Challenge).
    if (hover.showPreview && hover.valid && hover.zone && !targetHover) {
      const el = hover.zone.element;
      const tagRgb = elementRgb(el);
      if (hover.wReady) {
        drawTag(
          ctx,
          camera,
          `W READY: ${String(el).toUpperCase()}`,
          c.x + 16,
          c.y - 22,
          rgba(tagRgb, 0.92),
          {
            fontSize: 11,
            anchor: 'left',
            textColor: '#f8fafc',
            fillColor: 'rgba(7, 11, 17, 0.90)',
          },
        );
      } else {
        drawTag(
          ctx,
          camera,
          `${String(el).toUpperCase()} TERRAIN`,
          c.x + 16,
          c.y - 22,
          rgba(tagRgb, 0.55),
          {
            fontSize: 10,
            anchor: 'left',
            alpha: 0.85,
            textColor: '#cbd5e1',
          },
        );
      }
    }
  }
}
