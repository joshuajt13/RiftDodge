/**
 * Canvas 2D renderer for Qiyana, the target dummy, projectiles, ability VFX,
 * coalesced mouse trail, Ghost Cursor / Directional Flick Arrows and miss feedback.
 *
 * All drawing is done in canvas CSS pixels after the camera's DPR base transform.
 */

import {
  W_DASH_DIST,
  W_SNAP_CHALLENGE,
  W_SNAP_GUIDED,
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

function traceZone(ctx: CanvasRenderingContext2D, camera: Camera, zone: TerrainZone): void {
  if (zone.shape === 'circle') {
    const c = camera.worldToScreen(zone.center);
    ctx.beginPath();
    ctx.arc(c.x, c.y, (zone.radius ?? 0) * camera.scale, 0, Math.PI * 2);
    return;
  }
  tracePolygon(
    ctx,
    zone.polygon.map((p) => camera.worldToScreen(p)),
  );
}

function speedRgb(speed: number): Rgb {
  const t = clamp(speed / 1800, 0, 1);
  if (t < 0.5) return mixRgb([226, 232, 240], [56, 189, 248], t / 0.5);
  return mixRgb([56, 189, 248], [251, 191, 36], (t - 0.5) / 0.5);
}

function damageRgb(source: string, element: Element | undefined, execute: boolean): Rgb {
  if (execute) return [251, 191, 36];
  if (source === 'ignite') return [251, 146, 60];
  if (source === 'hydra') return [248, 113, 113];
  if (element === 'rock') return [251, 191, 36];
  if (element === 'ice') return [125, 211, 252];
  if (element === 'grass') return [74, 222, 128];
  if (source === 'e') return [253, 224, 71];
  if (element === 'none') return [241, 245, 249];
  return [241, 245, 249];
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
    this.drawGhostGuidance(ctx, state, camera, options, frame);
    this.drawStealthCanopies(ctx, state, camera, frame);
    this.drawDummy(ctx, state, camera, frame);
    this.drawQiyana(ctx, state, camera, frame);
    this.drawProjectiles(ctx, state, camera, frame);
    this.drawLiveRCast(ctx, state, camera, frame);
    this.drawVisualEffects(ctx, state, camera, frame);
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
      ctx.beginPath();
      ctx.arc(c.x, c.y, rr, 0, Math.PI * 2);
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
        ctx.beginPath();
        ctx.arc(dp.x, dp.y, 10 + 4 * pulse, 0, Math.PI * 2);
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

    // Active ghost waypoints.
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

    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 13 + 4 * pulse, 0, Math.PI * 2);
    ctx.fillStyle = rgba(rgb, 0.09);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(p.x, p.y, 14 + 4 * pulse, 0, Math.PI * 2);
    ctx.setLineDash([4, 5]);
    ctx.lineDashOffset = -(timeMs * 0.015);
    ctx.strokeStyle = rgba(rgb, 0.45);
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(p.x, p.y, 8.5, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(rgb, 0.92);
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Reticle ticks.
    for (let k = 0; k < 4; k += 1) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      const x1 = p.x + Math.cos(a) * 10.5;
      const y1 = p.y + Math.sin(a) * 10.5;
      const x2 = p.x + Math.cos(a) * 15;
      const y2 = p.y + Math.sin(a) * 15;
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

    if (wp.label) {
      drawTag(ctx, camera, wp.label, p.x, p.y - 27, rgba(rgb, 0.75), {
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
      ctx.beginPath();
      ctx.arc(to.x, to.y, 12 + 4 * pulse, 0, Math.PI * 2);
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
    ctx.beginPath();
    ctx.arc(to.x, to.y, 7 + 2.5 * pulse, 0, Math.PI * 2);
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
      const rgb: Rgb = [34, 197, 94];

      ctx.save();
      ctx.globalAlpha = alpha;

      tracePolygon(ctx, pts);
      const grad = ctx.createLinearGradient(minX, minY, maxX, maxY);
      grad.addColorStop(0, 'rgba(22, 101, 52, 0.42)');
      grad.addColorStop(0.5, 'rgba(34, 197, 94, 0.27)');
      grad.addColorStop(1, 'rgba(21, 128, 61, 0.38)');
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.save();
      tracePolygon(ctx, pts);
      ctx.clip();
      // Shimmering leaves / wind streaks.
      for (let k = 0; k < 5; k += 1) {
        const y = minY + ((k * 17 + timeSec * 22) % Math.max(8, maxY - minY + 12));
        ctx.beginPath();
        for (let x = minX - 6; x <= maxX + 6; x += 12) {
          const yy = y + Math.sin(x * 0.08 + timeSec * 2.2 + k) * 3;
          if (x === minX - 6) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.strokeStyle = rgba(rgb, 0.22);
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      // Drifting leaf specks.
      for (let k = 0; k < 10; k += 1) {
        const fx = (k * 0.173 + timeSec * 0.03) % 1;
        const fy = (Math.sin(k * 7.7) * 0.5 + 0.5 + timeSec * 0.02 * (k % 2 === 0 ? 1 : -1) + 1) % 1;
        const lx = minX + fx * (maxX - minX);
        const ly = minY + fy * (maxY - minY);
        const ang = timeSec * 1.5 + k * 1.9;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.6, 1.7, 0, 0, Math.PI * 2);
        ctx.fillStyle = rgba([134, 239, 172], 0.5);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      ctx.save();
      ctx.shadowColor = rgba(rgb, 0.8);
      ctx.shadowBlur = 8;
      tracePolygon(ctx, pts);
      ctx.strokeStyle = rgba([134, 239, 172], 0.85);
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -(timeSec * 20);
      ctx.stroke();
      ctx.restore();

      const center = camera.worldToScreen(canopy.center);
      drawTag(
        ctx,
        camera,
        `STEALTH · ${(remaining / 1000).toFixed(1)}s`,
        center.x,
        center.y,
        'rgba(74, 222, 128, 0.8)',
        { fontSize: 9, alpha: 0.95, textColor: '#dcfce7' },
      );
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
    const alive = dummy.alive;
    const timeSec = frame.timeMs / 1000;
    const hovered = alive && distance(state.cursor, dummy.pos) <= 80;

    ctx.save();
    ctx.globalAlpha = alive ? 1 : 0.58;

    // Knockback streak.
    if (dummy.knockback) {
      const dir = normalize(dummy.knockback.dir);
      const len = 22 + 18 * Math.min(1, dummy.knockback.remainingU / 450);
      const tail = { x: p.x - dir.x * len, y: p.y - dir.y * len };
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

    // Ground shadow.
    ctx.beginPath();
    ctx.ellipse(p.x + r * 0.14, p.y + r * 0.22, r * 1.05, r * 0.84, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fill();

    // Rooted ground ring / crystals.
    if (alive && dummy.rootTimer > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.08, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.lineDashOffset = -(timeSec * 24);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let k = 0; k < 6; k += 1) {
        const a = (k / 6) * Math.PI * 2 + timeSec * 0.35;
        const cx = p.x + Math.cos(a) * r * 1.02;
        const cy = p.y + Math.sin(a) * r * 1.02;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a + Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(3.2, 0);
        ctx.lineTo(0, 6);
        ctx.lineTo(-3.2, 0);
        ctx.closePath();
        ctx.fillStyle = 'rgba(125, 211, 252, 0.78)';
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Base / body.
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#3b141c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(127, 29, 29, 0.95)';
    ctx.lineWidth = Math.max(1.4, r * 0.07);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.86, 0, Math.PI * 2);
    const bodyGrad = ctx.createRadialGradient(
      p.x - r * 0.3,
      p.y - r * 0.35,
      r * 0.08,
      p.x,
      p.y,
      r * 0.95,
    );
    bodyGrad.addColorStop(0, '#7f2b38');
    bodyGrad.addColorStop(0.58, '#5a1f2b');
    bodyGrad.addColorStop(1, '#341118');
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.72)';
    ctx.lineWidth = Math.max(1.2, r * 0.055);
    ctx.stroke();

    // Armoured shoulder plates (steel).
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(p.x + sign * r * 0.92, p.y - r * 0.34);
      ctx.lineTo(p.x + sign * r * 0.62, p.y - r * 0.58);
      ctx.lineTo(p.x + sign * r * 0.48, p.y + r * 0.04);
      ctx.lineTo(p.x + sign * r * 0.82, p.y + r * 0.28);
      ctx.closePath();
      ctx.fillStyle = '#475569';
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Armour rivets.
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const rx = p.x + Math.cos(a) * r * 0.73;
      const ry = p.y + Math.sin(a) * r * 0.73;
      ctx.beginPath();
      ctx.arc(rx, ry, Math.max(1.1, r * 0.075), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.6)';
      ctx.fill();
    }

    // Bullseye / visor.
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 8, 12, 0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(254, 202, 202, 0.7)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.17, 0, Math.PI * 2);
    ctx.fillStyle = alive ? '#fca5a5' : '#64748b';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.32, p.y);
    ctx.lineTo(p.x + r * 0.32, p.y);
    ctx.moveTo(p.x, p.y - r * 0.32);
    ctx.lineTo(p.x, p.y + r * 0.32);
    ctx.strokeStyle = 'rgba(254, 202, 202, 0.42)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    if (!alive) {
      // Cracked / downed marker.
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x - r * 0.5, p.y - r * 0.45);
      ctx.lineTo(p.x + r * 0.1, p.y + r * 0.05);
      ctx.lineTo(p.x + r * 0.5, p.y + r * 0.5);
      ctx.moveTo(p.x + r * 0.45, p.y - r * 0.2);
      ctx.lineTo(p.x - r * 0.2, p.y + r * 0.55);
      ctx.stroke();
    }
    ctx.restore();

    // Stun stars orbiting overhead.
    if (alive && dummy.stunTimer > 0) {
      for (let k = 0; k < 3; k += 1) {
        const a = timeSec * 4.2 + (k * Math.PI * 2) / 3;
        const sx = p.x + Math.cos(a) * r * 0.95;
        const sy = p.y - r - 6 + Math.sin(a) * r * 0.24;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(timeSec * 2 + k);
        ctx.beginPath();
        ctx.moveTo(0, -4.8);
        ctx.lineTo(1.5, -1.5);
        ctx.lineTo(4.8, 0);
        ctx.lineTo(1.5, 1.5);
        ctx.lineTo(0, 4.8);
        ctx.lineTo(-1.5, 1.5);
        ctx.lineTo(-4.8, 0);
        ctx.lineTo(-1.5, -1.5);
        ctx.closePath();
        ctx.fillStyle = '#fbbf24';
        ctx.shadowColor = 'rgba(251, 191, 36, 0.85)';
        ctx.shadowBlur = 6;
        ctx.fill();
        ctx.restore();
      }
    }

    // Crisp crimson hover outline.
    if (hovered) {
      ctx.save();
      ctx.shadowColor = 'rgba(239, 68, 68, 0.9)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 5.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
      // Corner brackets.
      const b = r + 10;
      const tick = 7;
      ctx.save();
      ctx.strokeStyle = 'rgba(254, 202, 202, 0.9)';
      ctx.lineWidth = 1.8;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(p.x + sx * b, p.y + sy * (b - tick));
          ctx.lineTo(p.x + sx * b, p.y + sy * b);
          ctx.lineTo(p.x + sx * (b - tick), p.y + sy * b);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    const ignited = state.ignite !== null && state.ignite.targetId === dummy.id;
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
    const pct = clamp(dummy.hp / Math.max(1, dummy.maxHp), 0, 1);
    const barW = clamp(104 + 68 * camera.scale, 118, 156);
    const barH = 11;
    const bx = clamp(p.x - barW / 2, 8, Math.max(8, camera.width - barW - 8));
    const by = clamp(p.y - r - 42, 14, Math.max(14, camera.height - 84));

    // Bar backing.
    roundRectPath(ctx, bx - 2, by - 2, barW + 4, barH + 4, 5);
    ctx.fillStyle = 'rgba(6, 9, 14, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();

    roundRectPath(ctx, bx, by, barW, barH, 3);
    ctx.fillStyle = 'rgba(15, 23, 35, 0.96)';
    ctx.fill();

    if (pct > 0) {
      const fillW = Math.max(2, barW * pct);
      ctx.save();
      roundRectPath(ctx, bx, by, fillW, barH, 3);
      ctx.clip();
      const grad = ctx.createLinearGradient(bx, by, bx + barW, by);
      if (pct > 0.5) {
        grad.addColorStop(0, '#34d399');
        grad.addColorStop(1, '#16a34a');
      } else {
        grad.addColorStop(0, '#fbbf24');
        grad.addColorStop(1, '#ef4444');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, barW, barH);
      // Subtle top gloss.
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(bx, by, barW, barH * 0.4);
      ctx.restore();
    }

    // 25% / 75% segment ticks.
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.lineWidth = 1;
    for (const frac of [0.25, 0.75]) {
      const tx = bx + barW * frac;
      ctx.beginPath();
      ctx.moveTo(tx, by + 1);
      ctx.lineTo(tx, by + barH - 1);
      ctx.stroke();
    }
    ctx.restore();

    // Bold 50% Rock-execute notch.
    const nx = bx + barW * 0.5;
    const below = alive && pct < 0.5;
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.008);
    ctx.save();
    ctx.strokeStyle = 'rgba(4, 6, 10, 0.95)';
    ctx.lineWidth = 5.2;
    ctx.beginPath();
    ctx.moveTo(nx, by - 3.5);
    ctx.lineTo(nx, by + barH + 3.5);
    ctx.stroke();

    ctx.strokeStyle = below ? `rgba(251, 191, 36, ${0.8 + 0.2 * pulse})` : '#f59e0b';
    ctx.lineWidth = 2.4;
    if (below) {
      ctx.shadowColor = 'rgba(245, 158, 11, 0.9)';
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    ctx.moveTo(nx, by - 3.5);
    ctx.lineTo(nx, by + barH + 3.5);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Amber execute diamond above the notch.
    ctx.beginPath();
    ctx.moveTo(nx, by - 2);
    ctx.lineTo(nx - 4.6, by - 8.5);
    ctx.lineTo(nx + 4.6, by - 8.5);
    ctx.closePath();
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 12, 4, 0.8)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // HP text.
    const hpText = alive
      ? `${Math.max(0, Math.ceil(dummy.hp))} / ${Math.round(dummy.maxHp)}`
      : 'TARGET DOWN';
    ctx.save();
    ctx.font = `800 10px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(4, 7, 12, 0.9)';
    ctx.strokeText(hpText, bx + barW / 2, by - 6);
    ctx.fillStyle = alive ? '#e6edf7' : '#fca5a5';
    ctx.fillText(hpText, bx + barW / 2, by - 6);
    ctx.restore();

    if (!alive) return;

    // Status badges row under the HP bar.
    const badges: Array<{ text: string; rgb: Rgb }> = [];
    if (dummy.stunTimer > 0) badges.push({ text: `STUN ${dummy.stunTimer.toFixed(1)}s`, rgb: GOLD_RGB });
    if (dummy.rootTimer > 0) badges.push({ text: `ROOT ${dummy.rootTimer.toFixed(1)}s`, rgb: CYAN_RGB });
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
    const y = by + barH + 8;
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
    const timeSec = frame.timeMs / 1000;
    const rgb = elementRgb(champ.element);
    const col = elementColor(champ.element);
    const hasElement = champ.element !== 'none';

    // Subtle auto-attack range ring (150 u edge-to-edge => 215 u center radius).
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, (champ.radius + AA_EDGE_RANGE) * camera.scale, 0, Math.PI * 2);
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Dash streaks under the champion model.
    if (champ.wDash) {
      this.drawDashStreak(ctx, camera, champ.wDash.from, champ.pos, rgb, 7);
    }
    if (champ.eDash) {
      this.drawDashStreak(ctx, camera, champ.eDash.from, champ.pos, [251, 191, 36], 8);
      // Predicted E path/target marker.
      const to = camera.worldToScreen(champ.eDash.to);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(to.x, to.y);
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // Terrain proximity MS boost motes orbiting the Ohmlatl.
    if (champ.terrainMsBoost && hasElement) {
      for (let k = 0; k < 5; k += 1) {
        const a = timeSec * 2.4 + (k * Math.PI * 2) / 5;
        const rr = r + 9 + Math.sin(timeSec * 3 + k) * 3;
        const mx = p.x + Math.cos(a) * rr;
        const my = p.y + Math.sin(a) * rr;
        ctx.beginPath();
        ctx.arc(mx, my, 1.9, 0, Math.PI * 2);
        ctx.fillStyle = rgba(rgb, 0.8);
        ctx.fill();
      }
    }

    // Stealth aura while inside a Grass canopy.
    if (champ.stealthed) {
      ctx.save();
      const auraR = r * 2.5;
      const halo = ctx.createRadialGradient(p.x, p.y, r * 0.4, p.x, p.y, auraR);
      halo.addColorStop(0, 'rgba(34, 197, 94, 0.34)');
      halo.addColorStop(0.55, 'rgba(34, 197, 94, 0.14)');
      halo.addColorStop(1, 'rgba(34, 197, 94, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, auraR, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 11, 0, Math.PI * 2);
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -(timeSec * 18);
      ctx.strokeStyle = 'rgba(134, 239, 172, 0.7)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.setLineDash([]);

      for (let k = 0; k < 5; k += 1) {
        const a = timeSec * 1.1 + k * 1.7;
        const lr = r + 6 + Math.sin(timeSec * 2 + k) * 5;
        ctx.save();
        ctx.translate(p.x + Math.cos(a) * lr, p.y + Math.sin(a) * lr - timeSec * 3);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.6, 1.7, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(134, 239, 172, 0.55)';
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Element halo.
    if (hasElement) {
      ctx.save();
      const halo = ctx.createRadialGradient(p.x, p.y, r * 0.5, p.x, p.y, r * 1.9);
      halo.addColorStop(0, rgba(rgb, 0.20));
      halo.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Ground shadow.
    ctx.beginPath();
    ctx.ellipse(p.x + r * 0.12, p.y + r * 0.22, r * 1.02, r * 0.84, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fill();

    ctx.save();
    if (champ.stealthed) ctx.globalAlpha = 0.82;

    // AA windup / backswing arc toward dummy.
    const dummy = state.dummy;
    if (dummy && champ.aa.phase !== 'idle') {
      const dx = dummy.pos.x - champ.pos.x;
      const dy = dummy.pos.y - champ.pos.y;
      const ang = Math.atan2(dy, dx);
      let swing = 0;
      if (champ.aa.phase === 'windup') {
        swing = clamp(champ.aa.elapsedMs / Math.max(1, champ.aa.windupMs), 0, 1);
      } else if (champ.aa.phase === 'backswing') {
        swing = 1;
      } else {
        swing = -1;
      }
      if (swing >= 0) {
        const rr = r + 13;
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, ang - 1.05 + swing * 1.7, ang - 0.35 + swing * 1.7);
        ctx.strokeStyle = rgba(champ.element === 'none' ? [241, 245, 249] : rgb, champ.aa.phase === 'windup' ? 0.72 : 0.32);
        ctx.lineWidth = 3.2;
        ctx.shadowColor = rgba(rgb, 0.8);
        ctx.shadowBlur = 8;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Body circle.
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    const bodyGrad = ctx.createRadialGradient(p.x - r * 0.32, p.y - r * 0.36, r * 0.08, p.x, p.y, r);
    bodyGrad.addColorStop(0, '#3d4f68');
    bodyGrad.addColorStop(0.58, '#243044');
    bodyGrad.addColorStop(1, '#111824');
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = '#d99b38';
    ctx.lineWidth = Math.max(1.6, r * 0.09);
    ctx.stroke();

    // Inner crest.
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.rect(-r * 0.24, -r * 0.24, r * 0.48, r * 0.48);
    ctx.fillStyle = hasElement ? rgba(rgb, 0.35) : 'rgba(148, 163, 184, 0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(254, 243, 199, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // Element glyph at center.
    this.drawElementGlyph(ctx, p.x, p.y, r * 0.22, champ.element, rgba(rgb, 0.98));

    // Directional facing arrow.
    let face = champ.facing;
    if (!Number.isFinite(face.x) || !Number.isFinite(face.y) || Math.hypot(face.x, face.y) < 1e-4) {
      face = dummy ? sub(dummy.pos, champ.pos) : { x: 1, y: 0 };
    }
    const fdir = normalize(face);
    const fx = fdir.x;
    const fy = fdir.y;
    const fpx = -fy;
    const fpy = fx;
    const start = { x: p.x + fx * (r * 0.72), y: p.y + fy * (r * 0.72) };
    const tip = { x: p.x + fx * (r + 13), y: p.y + fy * (r + 13) };
    const baseLen = Math.max(5, r * 0.34);
    const arrowPts: Vec2[] = [
      tip,
      { x: tip.x - fx * (r * 0.62) + fpx * baseLen * 0.62, y: tip.y - fy * (r * 0.62) + fpy * baseLen * 0.62 },
      { x: tip.x - fx * (r * 0.36), y: tip.y - fy * (r * 0.36) },
      { x: tip.x - fx * (r * 0.62) - fpx * baseLen * 0.62, y: tip.y - fy * (r * 0.62) - fpy * baseLen * 0.62 },
    ];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.strokeStyle = 'rgba(254, 243, 199, 0.7)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    tracePolygon(ctx, arrowPts);
    ctx.fillStyle = '#fef3c7';
    ctx.shadowColor = 'rgba(217, 155, 56, 0.8)';
    ctx.shadowBlur = 6;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 22, 12, 0.75)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Ohmlatl ring, coloured by held element.
    const ringR = r + 5.5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = col;
    ctx.globalAlpha = hasElement ? 1 : 0.72;
    ctx.lineWidth = Math.max(2.2, r * 0.14);
    ctx.shadowColor = rgba(rgb, hasElement ? 0.95 : 0.25);
    ctx.shadowBlur = hasElement ? 12 : 4;
    ctx.stroke();
    ctx.restore();

    // Rotating Ohmlatl blades on the ring.
    const bladeCount = hasElement ? 4 : 2;
    const spin = timeSec * (hasElement ? 1.7 : 0.6);
    for (let k = 0; k < bladeCount; k += 1) {
      const a = spin + (k * Math.PI * 2) / bladeCount;
      const bx = p.x + Math.cos(a) * ringR;
      const by = p.y + Math.sin(a) * ringR;
      const tx = -Math.sin(a);
      const ty = Math.cos(a);
      const size = hasElement ? 4.6 : 3;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(bx + tx * size, by + ty * size);
      ctx.lineTo(bx + Math.cos(a) * size * 0.72 - tx * size * 0.2, by + Math.sin(a) * size * 0.72 - ty * size * 0.2);
      ctx.lineTo(bx - tx * size, by - ty * size);
      ctx.lineTo(bx - Math.cos(a) * size * 0.72 + tx * size * 0.2, by - Math.sin(a) * size * 0.72 + ty * size * 0.2);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.shadowColor = rgba(rgb, 0.8);
      ctx.shadowBlur = hasElement ? 6 : 0;
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();

    // Champion label.
    drawTag(ctx, camera, 'QIYANA', p.x, p.y + r + 20, rgba(rgb, 0.65), {
      fontSize: 9,
      alpha: 0.85,
    });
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
    const rgb = elementRgb(proj.element);
    const angle = Math.atan2(dir.y, dir.x);
    const timeSec = timeMs / 1000;
    const scalePx = camera.scale;

    // Tail beam.
    const tailLen = clamp((proj.phase === 2 ? 130 : 95) * scalePx + 18, 22, 96);
    const tail = { x: p.x - dir.x * tailLen, y: p.y - dir.y * tailLen };
    const grad = ctx.createLinearGradient(tail.x, tail.y, p.x, p.y);
    grad.addColorStop(0, rgba(rgb, 0));
    grad.addColorStop(0.65, rgba(rgb, 0.34));
    grad.addColorStop(1, rgba(rgb, 0.85));
    ctx.save();
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(4, (proj.halfWidth * scalePx) * 0.36);
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();

    // Elemental trail particles behind the blade.
    for (let k = 0; k < 5; k += 1) {
      const frac = (((timeSec * 1.7 + k * 0.21) % 1) + 1) % 1;
      const px = p.x - dir.x * tailLen * frac;
      const py = p.y - dir.y * tailLen * frac;
      const fade = 1 - frac * 0.7;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle + k * 0.8);
      if (proj.element === 'ice') {
        ctx.beginPath();
        ctx.moveTo(0, -4.2);
        ctx.lineTo(2.8, 0);
        ctx.lineTo(0, 4.2);
        ctx.lineTo(-2.8, 0);
        ctx.closePath();
        ctx.fillStyle = `rgba(186, 230, 253, ${0.72 * fade})`;
        ctx.fill();
      } else if (proj.element === 'grass') {
        ctx.beginPath();
        ctx.ellipse(0, 0, 4.4, 2, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(134, 239, 172, ${0.68 * fade})`;
        ctx.fill();
      } else if (proj.element === 'rock') {
        ctx.beginPath();
        ctx.moveTo(0, -4);
        ctx.lineTo(3.4, 2.6);
        ctx.lineTo(-3.2, 3);
        ctx.closePath();
        ctx.fillStyle = `rgba(253, 230, 138, ${0.68 * fade})`;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 2.1, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(226, 232, 240, ${0.55 * fade})`;
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();

    // Blade body.
    const bladeLen = clamp(38 * scalePx + 18, 24, 62) + (proj.phase === 2 ? 6 : 0);
    const bladeW = clamp(proj.halfWidth * scalePx * 0.52 + 5, 9, 28);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);
    ctx.shadowColor = rgba(rgb, 0.95);
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(bladeLen * 0.52, 0);
    ctx.lineTo(0, bladeW * 0.5);
    ctx.lineTo(-bladeLen * 0.48, 0);
    ctx.lineTo(0, -bladeW * 0.5);
    ctx.closePath();
    const bladeGrad = ctx.createLinearGradient(-bladeLen * 0.5, 0, bladeLen * 0.5, 0);
    bladeGrad.addColorStop(0, rgba(rgb, 0.35));
    bladeGrad.addColorStop(0.55, rgba(rgb, 0.98));
    bladeGrad.addColorStop(1, '#ffffff');
    ctx.fillStyle = bladeGrad;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-bladeLen * 0.3, 0);
    ctx.lineTo(bladeLen * 0.36, 0);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    if (proj.phase === 2) {
      ctx.beginPath();
      ctx.arc(0, 0, bladeW * 0.22, 0, Math.PI * 2);
      ctx.strokeStyle = rgba([255, 255, 255], 0.8);
      ctx.lineWidth = 1.4;
      ctx.stroke();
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
        rgba(rgb, 0.50 + 0.25 * progress),
        [10, 7],
        -(timeMs * 0.02),
      );
      // Windup ring at origin.
      const rr = 16 + 16 * progress;
      ctx.save();
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, rr, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(rgb, 0.85);
      ctx.lineWidth = 2.4;
      ctx.shadowColor = rgba(rgb, 0.85);
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, rr * 0.55, 0, Math.PI * 2);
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
      // Swept corridor tint.
      if (dist > 4) {
        const sweptCenter = add(r.origin, scale(dir, dist / 2));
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
        void sweptCenter;
      }
      // Full faint corridor outline.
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
      const p1 = camera.worldToScreen(add(frontCenter, scale(perpDir, R_HALF_WIDTH)));
      const p2 = camera.worldToScreen(add(frontCenter, scale(perpDir, -R_HALF_WIDTH)));
      // Trailing wave echoes.
      for (let k = 1; k <= 3; k += 1) {
        const back = Math.max(0, dist - k * 34);
        const c = add(r.origin, scale(dir, back));
        const a = camera.worldToScreen(add(c, scale(perpDir, R_HALF_WIDTH)));
        const b = camera.worldToScreen(add(c, scale(perpDir, -R_HALF_WIDTH)));
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = rgba(rgb, 0.32 - k * 0.08);
        ctx.lineWidth = 4 - k * 0.8;
        ctx.stroke();
        ctx.restore();
      }
      // Bright shockwave front.
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = 'rgba(255, 245, 210, 0.95)';
      ctx.lineWidth = 6;
      ctx.shadowColor = rgba(rgb, 0.95);
      ctx.shadowBlur = 18;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = rgba(rgb, 0.95);
      ctx.lineWidth = 10;
      ctx.globalAlpha = 0.35;
      ctx.stroke();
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
        traceZone(ctx, camera, zone);
        ctx.fillStyle = rgba(zrgb, 0.10 + 0.10 * pulse);
        ctx.fill();
        ctx.shadowColor = rgba(zrgb, 0.9);
        ctx.shadowBlur = 14;
        traceZone(ctx, camera, zone);
        ctx.strokeStyle = rgba(zrgb, 0.85);
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
      }
      const impact = camera.worldToScreen(hit.impact);
      ctx.save();
      ctx.beginPath();
      ctx.arc(impact.x, impact.y, 12 + 10 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(rgb, 0.85);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      if (hit.element === 'rock' && r.detonationReach > 0) {
        const reachPx = Math.min(R_RANGE * camera.scale, r.detonationReach * camera.scale);
        ctx.save();
        ctx.beginPath();
        ctx.arc(impact.x, impact.y, Math.max(2, reachPx), 0, Math.PI * 2);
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
          this.drawQPhase2(ctx, camera, fx, t);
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
    const targetWorld = state.qiyana.pos;
    const a = camera.worldToScreen(terrainWorld);
    const b = camera.worldToScreen(targetWorld);
    const rgb = elementRgb(fx.element);
    const alpha = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5) * (1 - t * 0.65);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;

    ctx.save();
    ctx.globalAlpha = alpha;
    // Wide soft tether.
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = rgba(rgb, 0.20);
    ctx.lineWidth = 12;
    ctx.stroke();

    // Main beam.
    ctx.save();
    ctx.shadowColor = rgba(rgb, 0.95);
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = rgba(rgb, 0.92);
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.restore();

    // Inner white core.
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Energy nodes traveling terrain -> Qiyana.
    for (let k = 0; k < 4; k += 1) {
      const frac = ((t * 1.6 + k * 0.25) % 1 + 1) % 1;
      const nx = a.x + dx * frac;
      const ny = a.y + dy * frac;
      const sz = 3 + Math.sin(Math.PI * frac) * 2.5;
      ctx.save();
      ctx.translate(nx, ny);
      ctx.rotate(Math.atan2(dy, dx));
      ctx.beginPath();
      ctx.moveTo(sz * 1.4, 0);
      ctx.lineTo(-sz, sz);
      ctx.lineTo(-sz * 0.4, 0);
      ctx.lineTo(-sz, -sz);
      ctx.closePath();
      ctx.fillStyle = rgba([255, 255, 255], 0.85);
      ctx.fill();
      ctx.restore();
    }

    // Terrain anchor burst.
    ctx.beginPath();
    ctx.arc(a.x, a.y, 6 + 18 * t, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(rgb, 0.75 * (1 - t));
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Small chevron at Qiyana end.
    ctx.beginPath();
    ctx.moveTo(b.x - ux * 12 + px * 7, b.y - uy * 12 + py * 7);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b.x - ux * 12 - px * 7, b.y - uy * 12 - py * 7);
    ctx.strokeStyle = rgba([255, 255, 255], 0.8);
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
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
    ctx.beginPath();
    ctx.arc(p.x, p.y, 8 + 26 * t, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(RED_RGB, 0.85);
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4 + 12 * t, 0, Math.PI * 2);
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
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4 + 10 * t, 0, Math.PI * 2);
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
    // Expanding ring.
    ctx.beginPath();
    ctx.arc(p.x, p.y, 8 + 34 * t, 0, Math.PI * 2);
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
      ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
      ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2);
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
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;

    ctx.save();
    ctx.globalAlpha = alpha;
    // Lingering corridor ribbon.
    const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    grad.addColorStop(0, rgba(rgb, 0.35));
    grad.addColorStop(0.6, rgba(rgb, 0.18));
    grad.addColorStop(1, rgba(rgb, 0));
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(6, 16 * (1 - t * 0.5));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    if (fx.element === 'ice') {
      // Frost crystals along the trail.
      for (let k = 0; k < 6; k += 1) {
        const frac = 0.08 + (k / 6) * 0.85;
        const cx = a.x + dx * frac;
        const cy = a.y + dy * frac;
        const s = 3.5 + (k % 2) * 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.atan2(dy, dx) + k * 0.6);
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.7, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.7, 0);
        ctx.closePath();
        ctx.fillStyle = 'rgba(186, 230, 253, 0.7)';
        ctx.fill();
        ctx.restore();
      }
    } else if (fx.element === 'rock') {
      // Amber shock dust pulses.
      for (let k = 0; k < 5; k += 1) {
        const frac = 0.1 + (k / 5) * 0.8;
        const cx = a.x + dx * frac;
        const cy = a.y + dy * frac;
        const rr = 5 + 12 * t + k * 2;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.strokeStyle = rgba([253, 230, 138], 0.35);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    } else if (fx.element === 'grass') {
      // Leaf echo along the corridor.
      for (let k = 0; k < 7; k += 1) {
        const frac = 0.08 + (k / 7) * 0.88;
        const cx = a.x + dx * frac + px * Math.sin(k * 2.1) * 8;
        const cy = a.y + dy * frac + py * Math.sin(k * 2.1) * 8;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.atan2(dy, dx) + k * 0.9 + t * 2);
        ctx.beginPath();
        ctx.ellipse(0, 0, 4.6, 2, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(134, 239, 172, 0.55)';
        ctx.fill();
        ctx.restore();
      }
    }

    // Leading crest.
    ctx.beginPath();
    ctx.moveTo(a.x + dx * Math.min(1, 0.35 + t), a.y + dy * Math.min(1, 0.35 + t));
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = rgba([255, 255, 255], 0.45);
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(b.x, b.y, 6 + 16 * t, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(rgb, 0.6 * alpha);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    void ux;
    void uy;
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
    ctx.save();
    ctx.globalAlpha = alpha;
    // Expanding gold ring.
    ctx.beginPath();
    ctx.arc(p.x, p.y, 10 + 44 * t, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(rgb, 0.9);
    ctx.lineWidth = 4 * (1 - t * 0.55);
    ctx.shadowColor = rgba(rgb, 0.95);
    ctx.shadowBlur = 16;
    ctx.stroke();
    // Shatter shards.
    for (let k = 0; k < 10; k += 1) {
      const a = (k / 10) * Math.PI * 2 + 0.4;
      const r1 = 12 + 26 * t;
      const r2 = r1 + 14 * (1 - t * 0.4);
      const w = 0.10;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
      ctx.lineTo(p.x + Math.cos(a + w) * r2, p.y + Math.sin(a + w) * r2);
      ctx.lineTo(p.x + Math.cos(a - w) * r2, p.y + Math.sin(a - w) * r2);
      ctx.closePath();
      ctx.fillStyle = rgba([255, 237, 190], 0.86);
      ctx.fill();
      ctx.strokeStyle = rgba(rgb, 0.8);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // Core flash.
    ctx.beginPath();
    ctx.arc(p.x, p.y, 22 * (1 - t) + 4, 0, Math.PI * 2);
    const flash = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 28 * (1 - t) + 6);
    flash.addColorStop(0, 'rgba(255, 250, 220, 0.85)');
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
    const rgb: Rgb = [56, 189, 248];
    const alpha = t < 0.85 ? 1 : clamp((1 - t) / 0.15, 0, 1);
    const scalePx = camera.scale;
    const baseR = Math.max(12, 80 * scalePx);
    const timeSec = timeMs / 1000;
    ctx.save();
    ctx.globalAlpha = alpha;
    const grow = 0.6 + 0.4 * Math.min(1, t * 3);
    // Frost ring.
    ctx.beginPath();
    ctx.arc(p.x, p.y, baseR * grow, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(rgb, 0.78);
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = -(timeSec * 16);
    ctx.stroke();
    ctx.setLineDash([]);
    // Ice crystal spikes around the target.
    for (let k = 0; k < 7; k += 1) {
      const a = (k / 7) * Math.PI * 2 + timeSec * 0.25;
      const cx = p.x + Math.cos(a) * baseR * 0.92;
      const cy = p.y + Math.sin(a) * baseR * 0.92;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a + Math.PI / 2);
      const h = (9 + (k % 3) * 4) * grow;
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.lineTo(h * 0.48, 0);
      ctx.lineTo(0, h * 0.36);
      ctx.lineTo(-h * 0.48, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    }
    // Frost mist core.
    const mist = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, baseR * 1.1);
    mist.addColorStop(0, 'rgba(186, 230, 253, 0.28)');
    mist.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = mist;
    ctx.beginPath();
    ctx.arc(p.x, p.y, baseR * 1.1, 0, Math.PI * 2);
    ctx.fill();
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
    ctx.beginPath();
    ctx.arc(p.x, p.y, 7 + 28 * t, 0, Math.PI * 2);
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
    ctx.beginPath();
    ctx.arc(p.x, p.y, 14 + 22 * t, 0, Math.PI * 2);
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
    ctx.beginPath();
    ctx.arc(p.x, p.y, (fx.radius ?? 120) * camera.scale * (0.75 + 0.15 * pulse), 0, Math.PI * 2);
    ctx.strokeStyle = rgba(rgb, 0.85);
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -(timeMs * 0.02);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6 + 6 * pulse, 0, Math.PI * 2);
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
      traceZone(ctx, camera, zone);
      ctx.fillStyle = rgba(rgb, 0.14 + 0.16 * (1 - t));
      ctx.fill();
      ctx.shadowColor = rgba(rgb, 0.95);
      ctx.shadowBlur = 16 + 10 * (1 - t);
      traceZone(ctx, camera, zone);
      ctx.strokeStyle = rgba(rgb, 0.85 * alpha + 0.15);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }

    ctx.globalAlpha = alpha;
    // Expanding blast rings.
    const baseR = Math.max(20, (fx.radius ?? 200) * camera.scale);
    for (let k = 0; k < 2; k += 1) {
      const rr = baseR * (0.35 + 0.85 * t) * (1 - k * 0.25);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(k === 0 ? [255, 244, 214] : rgb, (k === 0 ? 0.85 : 0.55) * alpha);
      ctx.lineWidth = k === 0 ? 4.5 : 2.4;
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = k === 0 ? 16 : 8;
      ctx.stroke();
    }
    // Radial spikes.
    ctx.shadowBlur = 6;
    for (let k = 0; k < 12; k += 1) {
      const a = (k / 12) * Math.PI * 2 + (fx.element === 'rock' ? 0.22 : 0.4);
      const r1 = baseR * (0.2 + 0.55 * t);
      const r2 = r1 + baseR * 0.35 * (1 - t * 0.4);
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
      ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2);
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
      traceZone(ctx, camera, zone);
      ctx.fillStyle = rgba(rgb, 0.10 + 0.12 * (1 - t));
      ctx.fill();
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = 14;
      traceZone(ctx, camera, zone);
      ctx.strokeStyle = rgba([255, 220, 150], 0.85);
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 7]);
      ctx.lineDashOffset = -(timeMs * 0.04);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(4, reachPx), 0, Math.PI * 2);
    ctx.strokeStyle = rgba(rgb, 0.78);
    ctx.lineWidth = 5;
    ctx.shadowColor = rgba(rgb, 0.95);
    ctx.shadowBlur = 16;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(2, reachPx * 0.82), 0, Math.PI * 2);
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
      ctx.restore();
    }

    ctx.globalAlpha = alpha;
    // Expanding shock rings.
    for (let k = 0; k < 3; k += 1) {
      const rr = baseR * (0.28 + 0.82 * t) * (1 - k * 0.17);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(2, rr), 0, Math.PI * 2);
      ctx.strokeStyle = rgba(k === 0 ? [255, 255, 255] : rgb, (k === 0 ? 0.7 : 0.48) * alpha);
      ctx.lineWidth = k === 0 ? 3.6 : 2;
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = 12;
      ctx.stroke();
    }
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, baseR * (0.3 + 0.7 * t));
    glow.addColorStop(0, rgba(rgb, 0.24 * alpha));
    glow.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, baseR * (0.3 + 0.7 * t), 0, Math.PI * 2);
    ctx.fill();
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
      // Start poof.
      ctx.beginPath();
      ctx.arc(a.x, a.y, 6 + 16 * t, 0, Math.PI * 2);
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
    ctx.save();
    ctx.globalAlpha = alpha;
    const rr = 8 + 34 * t;
    ctx.beginPath();
    ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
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
      ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
      ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2);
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
    // Ground ember ring.
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 1.05, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(rgb, 0.45);
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 5]);
    ctx.lineDashOffset = -(timeSec * 20);
    ctx.stroke();
    ctx.setLineDash([]);

    // Flame tongues rising around the dummy.
    for (let k = 0; k < 7; k += 1) {
      const a = timeSec * 1.1 + (k / 7) * Math.PI * 2;
      const sway = Math.sin(timeSec * 7 + k * 2.1) * 4;
      const baseX = p.x + Math.cos(a) * r * 0.75 + sway;
      const baseY = p.y + Math.sin(a) * r * 0.45 - 4;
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
    ctx.save();
    ctx.globalAlpha = alpha;
    // Crimson cleave disk.
    const grad = ctx.createRadialGradient(p.x, p.y, rr * 0.2, p.x, p.y, rr);
    grad.addColorStop(0, 'rgba(248, 113, 113, 0.05)');
    grad.addColorStop(0.8, 'rgba(239, 68, 68, 0.20)');
    grad.addColorStop(1, 'rgba(252, 165, 165, 0.42)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
    ctx.strokeStyle = rgba([252, 165, 165], 0.85);
    ctx.lineWidth = 3.4;
    ctx.shadowColor = rgba(rgb, 0.9);
    ctx.shadowBlur = 14;
    ctx.stroke();

    // Radial cleave slashes.
    ctx.shadowBlur = 4;
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2 + t * 0.5;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * rr * 0.35, p.y + Math.sin(a) * rr * 0.35);
      ctx.lineTo(p.x + Math.cos(a) * rr * 0.96, p.y + Math.sin(a) * rr * 0.96);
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
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5 + 18 * t, 0, Math.PI * 2);
    ctx.strokeStyle = rgba([255, 255, 255], 0.8);
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let k = 0; k < 6; k += 1) {
      const a = (k / 6) * Math.PI * 2 + 0.5;
      const r1 = 4 + 10 * t;
      const r2 = r1 + 7;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
      ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2);
      ctx.strokeStyle = rgba(rgb, 0.7);
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Aim indicators (Quick Cast with Indicator)
  // -------------------------------------------------------------------------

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
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, Math.max(5, snapU * camera.scale), 0, Math.PI * 2);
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
      // E cast range ring.
      ctx.beginPath();
      ctx.arc(originP.x, originP.y, E_RANGE * camera.scale, 0, Math.PI * 2);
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
      const progress = age / windowMs;
      const rise = 70 * progress + 24;
      const drift = Math.sin(dmgCount * 1.9 + i * 0.7) * 16 * Math.min(1, progress + 0.15);
      const x = base.x + drift;
      const y = base.y - 22 - rise - (dmgCount % 3) * 7;
      const alpha = age < 700 ? 1 : clamp(1 - (age - 700) / 250, 0, 1);
      const pop = age < 110 ? 1.25 - 0.25 * (age / 110) : 1;
      const fontSize = (execute ? 17 : amount >= 120 ? 15 : 13) * pop;
      const rgb = damageRgb(source, element, execute);
      const label = execute ? `${Math.round(amount)} EXECUTE!` : `${Math.round(amount)}`;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize.toFixed(1)}px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(4, 7, 12, 0.92)';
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
    ctx.beginPath();
    ctx.arc(c.x, c.y, 14 + 3 * pulse, 0, Math.PI * 2);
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
