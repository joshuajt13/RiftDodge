/**
 * League-accurate Summoner's Rift 2D camera for the Qiyana Combo Trainer.
 *
 * World units are canonical League units (`1 u = 1 LoL unit`), origin at
 * Mid Lane center, +x right, +y down. The camera locks the vertical world span
 * to `DEFAULT_VIEW_HEIGHT_U / zoom` League units (`1,350 u` at `zoom = 1.0`),
 * which yields an exact `2,400 × 1,350 u` viewport on 16:9 displays and
 * naturally extends horizontal visibility on ultrawide monitors. A 56°
 * Summoner's Rift pitch foreshortens the Y axis by `CAMERA_PITCH_Y_SCALE`
 * (`0.83`, `sin(56°) ≈ 0.829`), exposing `2,400 × 1,626.5 u` of ground at
 * `zoom = 1.0`.
 *
 * Supports Locked / Free camera modes, hold-Space center-on-champion, edge
 * panning, mouse-wheel zoom (`[0.65x, 1.40x]`), and arena-bounded clamping.
 */

import {
  ARENA_MAX_X,
  ARENA_MAX_Y,
  ARENA_MIN_X,
  ARENA_MIN_Y,
  TERRAIN_ZONES,
} from '../sim/arena';
import type { Vec2 } from '../sim/types';

export type CameraMode = 'locked' | 'free';

/** Locked vertical world span (League units) at `zoom = 1.0`. */
export const DEFAULT_VIEW_HEIGHT_U = 1350;
/** Summoner's Rift 56° camera pitch Y-foreshortening factor (`sin(56°) ≈ 0.829`). */
export const CAMERA_PITCH_Y_SCALE = 0.83;
/** Widest overview zoom (`0.65x` → ~3,692 × 2,077 u on 16:9). */
export const MIN_ZOOM = 0.65;
/** Closest zoom (`1.40x`). */
export const MAX_ZOOM = 1.40;
/** Zoom step per mouse-wheel notch. */
export const ZOOM_STEP = 0.08;
/** Edge-pan trigger margin in CSS pixels from each canvas edge. */
export const EDGE_PAN_MARGIN_PX = 28;
/** Maximum world units the visible rect may reveal outside the arena bounds. */
export const ARENA_OVERSCROLL_U = 160;

export interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function computeFitBounds(): WorldBounds {
  let minX = ARENA_MIN_X;
  let minY = ARENA_MIN_Y;
  let maxX = ARENA_MAX_X;
  let maxY = ARENA_MAX_Y;

  for (const zone of TERRAIN_ZONES) {
    const b = zone.bounds;
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return { minX, minY, maxX, maxY };
}

/** Union of the playable arena rectangle and every terrain zone footprint. */
export const CAMERA_FIT_BOUNDS: WorldBounds = computeFitBounds();

export class Camera {
  public width = 1280;
  public height = 720;
  public dpr = 1;

  /** Current camera mode. Locked follows Qiyana; Free allows edge-pan / minimap panning. */
  public mode: CameraMode = 'locked';
  /** True while Space is held (temporarily centers on Qiyana even in Free Cam). */
  public spaceHeld = false;
  /** Zoom multiplier relative to the default `1,350 u` vertical span. */
  public zoom = 1.0;

  /** Camera center in world units (League units). */
  public center: Vec2 = { x: 0, y: 0 };

  /** CSS pixels per League unit along X. */
  public scale = 1;
  /** CSS pixels per League unit along Y (56° pitch foreshortening). */
  public scaleY = CAMERA_PITCH_Y_SCALE;

  public readonly bounds: WorldBounds = CAMERA_FIT_BOUNDS;

  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.resize();
  }

  private readDevicePixelRatio(): number {
    if (typeof window === 'undefined') return 1;
    const raw = Number(window.devicePixelRatio);
    if (!Number.isFinite(raw) || raw <= 0) return 1;
    return Math.min(4, Math.max(1, raw));
  }

  private readCssSize(): { width: number; height: number } {
    const canvas = this.canvas;
    let width = 0;
    let height = 0;
    if (typeof canvas.getBoundingClientRect === 'function') {
      const rect = canvas.getBoundingClientRect();
      width = Number(rect.width) || 0;
      height = Number(rect.height) || 0;
    }
    if (!(width > 0)) width = Number(canvas.clientWidth) || 0;
    if (!(height > 0)) height = Number(canvas.clientHeight) || 0;
    if (!(width > 0)) width = 1280;
    if (!(height > 0)) height = 720;
    return { width, height };
  }

  /** Canvas client rect, falling back to the camera CSS viewport if unavailable. */
  private readCanvasClientRect(): { left: number; top: number; width: number; height: number } {
    let left = 0;
    let top = 0;
    let width = this.width;
    let height = this.height;
    if (typeof this.canvas.getBoundingClientRect === 'function') {
      const rect = this.canvas.getBoundingClientRect();
      const rw = Number(rect.width) || 0;
      const rh = Number(rect.height) || 0;
      if (rw > 0 && rh > 0) {
        left = Number(rect.left) || 0;
        top = Number(rect.top) || 0;
        width = rw;
        height = rh;
      }
    }
    return { left, top, width, height };
  }

  /** Locked-vertical-FOV X scale (`height / (1350 / zoom)`) with 56° pitch Y foreshortening. */
  private recomputeScale(): void {
    this.scale = Math.max(1e-4, this.height / (DEFAULT_VIEW_HEIGHT_U / this.zoom));
    this.scaleY = this.scale * CAMERA_PITCH_Y_SCALE;
  }

  /**
   * Re-reads CSS size + devicePixelRatio, resets the backing store, recomputes
   * the locked-vertical-FOV scale, and clamps the center to the arena.
   */
  public resize(): void {
    const canvas = this.canvas;
    const { width, height } = this.readCssSize();
    const dpr = this.readDevicePixelRatio();

    this.width = width;
    this.height = height;
    this.dpr = dpr;

    const targetW = Math.max(1, Math.round(width * dpr));
    const targetH = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;

    this.recomputeScale();
    this.clampCenter();
  }

  /** Cheap per-frame check so layout/DPI changes never leave a stale backing store. */
  public syncSize(): boolean {
    const { width, height } = this.readCssSize();
    const dpr = this.readDevicePixelRatio();
    if (width !== this.width || height !== this.height || dpr !== this.dpr) {
      this.resize();
      return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Camera mode & camera controls
  // -------------------------------------------------------------------------

  public setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  public toggleLock(): CameraMode {
    this.mode = this.mode === 'locked' ? 'free' : 'locked';
    return this.mode;
  }

  public setSpaceHeld(held: boolean): void {
    this.spaceHeld = !!held;
  }

  public setZoom(z: number): void {
    if (!Number.isFinite(z)) return;
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
    this.recomputeScale();
    this.clampCenter();
  }

  /** Mouse-wheel zoom: wheel down (`deltaY > 0`) zooms out, wheel up zooms in. */
  public adjustZoom(deltaY: number): void {
    if (!Number.isFinite(deltaY) || deltaY === 0) return;
    const direction = deltaY > 0 ? -1 : 1;
    this.setZoom(this.zoom + direction * ZOOM_STEP);
  }

  public panByWorld(dx: number, dy: number): void {
    this.center.x += Number.isFinite(dx) ? dx : 0;
    this.center.y += Number.isFinite(dy) ? dy : 0;
    this.clampCenter();
  }

  public centerOn(worldPos: Vec2): void {
    this.center.x = worldPos.x;
    this.center.y = worldPos.y;
    this.clampCenter();
  }

  /**
   * Snap the camera to the drill's framing:
   *  - Drill 1: `zoom = 0.88` centered on Mid Center `(0, 0)` so all 4 walls,
   *    both S14 river bushes, and both rivers are visible unobstructed.
   *  - Drills 2–10 & Sandbox: `zoom = 1.0`, centered on Qiyana (biased 70%
   *    toward Qiyana when a target dummy exists).
   */
  public frameDrill(drillId: number | null, qiyanaPos: Vec2, dummyPos: Vec2 | null): void {
    if (drillId === 1) {
      this.setZoom(0.88);
      this.centerOn({ x: 0, y: 0 });
      return;
    }
    this.setZoom(1.0);
    if (dummyPos) {
      this.centerOn({
        x: qiyanaPos.x * 0.7 + dummyPos.x * 0.3,
        y: qiyanaPos.y * 0.7 + dummyPos.y * 0.3,
      });
    } else {
      this.centerOn(qiyanaPos);
    }
  }

  /**
   * Per-frame camera update:
   *  - Locked mode or Space held: follow Qiyana (clamped to arena).
   *  - Free mode: edge-pan when the pointer is within `EDGE_PAN_MARGIN_PX`
   *    of the canvas edges and not blocked (modal / minimap).
   */
  public update(
    dt: number,
    qiyanaPos: Vec2,
    pointerClient: { x: number; y: number } | null,
    edgePanSpeed: number,
    pointerBlocked = false,
  ): void {
    if (this.mode === 'locked' || this.spaceHeld) {
      this.center.x = qiyanaPos.x;
      this.center.y = qiyanaPos.y;
      this.clampCenter();
      return;
    }

    const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (stepDt > 0 && pointerClient && !pointerBlocked) {
      const rect = this.readCanvasClientRect();
      const px = pointerClient.x;
      const py = pointerClient.y;
      const left = rect.left;
      const top = rect.top;
      const right = rect.left + rect.width;
      const bottom = rect.top + rect.height;
      const inside = px >= left && px <= right && py >= top && py <= bottom;

      if (inside) {
        let dirX = 0;
        let dirY = 0;
        if (px - left <= EDGE_PAN_MARGIN_PX) dirX = -1;
        else if (right - px <= EDGE_PAN_MARGIN_PX) dirX = 1;
        if (py - top <= EDGE_PAN_MARGIN_PX) dirY = -1;
        else if (bottom - py <= EDGE_PAN_MARGIN_PX) dirY = 1;

        if (dirX !== 0 || dirY !== 0) {
          const speed = Number.isFinite(edgePanSpeed) ? Math.max(0, edgePanSpeed) : 0;
          this.center.x += dirX * speed * stepDt;
          this.center.y += dirY * speed * stepDt;
        }
      }
    }

    this.clampCenter();
  }

  /**
   * Clamps `center` so the visible world rect never reveals more than
   * `ARENA_OVERSCROLL_U` (160 u) outside the arena on any side. If the
   * viewport is wider/taller than the arena + overscroll on an axis, the
   * camera centers on `0` along that axis.
   */
  public clampCenter(): void {
    const halfW = this.width / 2 / this.scale;
    const halfH = this.height / 2 / this.scaleY;

    const minCx = ARENA_MIN_X - ARENA_OVERSCROLL_U + halfW;
    const maxCx = ARENA_MAX_X + ARENA_OVERSCROLL_U - halfW;
    if (minCx > maxCx) {
      this.center.x = 0;
    } else {
      this.center.x = Math.min(maxCx, Math.max(minCx, this.center.x));
    }

    const minCy = ARENA_MIN_Y - ARENA_OVERSCROLL_U + halfH;
    const maxCy = ARENA_MAX_Y + ARENA_OVERSCROLL_U - halfH;
    if (minCy > maxCy) {
      this.center.y = 0;
    } else {
      this.center.y = Math.min(maxCy, Math.max(minCy, this.center.y));
    }
  }

  /** Visible world rectangle in world units (League units). */
  public getVisibleWorldRect(): WorldBounds {
    const halfW = this.width / 2 / this.scale;
    const halfH = this.height / 2 / this.scaleY;
    return {
      minX: this.center.x - halfW,
      maxX: this.center.x + halfW,
      minY: this.center.y - halfH,
      maxY: this.center.y + halfH,
    };
  }

  // -------------------------------------------------------------------------
  // Coordinate transforms
  // -------------------------------------------------------------------------

  /** Configures the 2D context transform so drawing uses CSS pixels. */
  public applyBaseTransform(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /** World space (League units) -> canvas CSS pixel coordinates. */
  public worldToScreen(world: Vec2): Vec2 {
    return {
      x: this.width / 2 + (world.x - this.center.x) * this.scale,
      y: this.height / 2 + (world.y - this.center.y) * this.scaleY,
    };
  }

  /** Canvas CSS pixel coordinates -> world space (League units). */
  public canvasToWorld(localX: number, localY: number): Vec2 {
    return {
      x: (localX - this.width / 2) / this.scale + this.center.x,
      y: (localY - this.height / 2) / this.scaleY + this.center.y,
    };
  }

  /**
   * Browser client coordinates (PointerEvent.clientX/Y) -> world space.
   * Subtracts the canvas bounding rect and normalizes for CSS scaling.
   */
  public screenToWorld(clientX: number, clientY: number): Vec2 {
    const canvas = this.canvas;
    let left = 0;
    let top = 0;
    let rectW = this.width;
    let rectH = this.height;
    if (typeof canvas.getBoundingClientRect === 'function') {
      const rect = canvas.getBoundingClientRect();
      left = Number(rect.left) || 0;
      top = Number(rect.top) || 0;
      rectW = Number(rect.width) || this.width;
      rectH = Number(rect.height) || this.height;
    }
    const sx = rectW > 0 ? this.width / rectW : 1;
    const sy = rectH > 0 ? this.height / rectH : 1;
    const localX = (clientX - left) * sx;
    const localY = (clientY - top) * sy;
    return this.canvasToWorld(localX, localY);
  }

  /** Scales a world-space length (e.g. radius) into CSS pixels. */
  public scaleWorld(lengthU: number): number {
    return lengthU * this.scale;
  }

  /** Scales a world-space X-axis length into CSS pixels. */
  public scaleWorldX(lengthU: number): number {
    return lengthU * this.scale;
  }

  /** Scales a world-space Y-axis length into CSS pixels (56° pitch foreshortened). */
  public scaleWorldY(lengthU: number): number {
    return lengthU * this.scaleY;
  }

  /** Traces a world-space ground circle as a 56°-pitch foreshortened screen ellipse. */
  public traceGroundCircle(
    ctx: CanvasRenderingContext2D,
    worldCenter: Vec2,
    radiusU: number,
  ): void {
    const p = this.worldToScreen(worldCenter);
    ctx.ellipse(
      p.x,
      p.y,
      radiusU * this.scale,
      radiusU * this.scaleY,
      0,
      0,
      Math.PI * 2,
    );
  }
}
