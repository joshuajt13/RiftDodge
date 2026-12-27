/**
 * Uniform world <-> screen camera for the top-down Qiyana arena.
 *
 * World units are canonical League units (`1 u = 1 LoL unit`), origin at
 * Mid Lane center, +x right, +y down. The camera fits the full arena floor,
 * river, corner walls, bushes and turrets into the viewport with a single
 * uniform scale (no X/Y distortion) and HiDPI backing-store scaling.
 */

import {
  ARENA_MAX_X,
  ARENA_MAX_Y,
  ARENA_MIN_X,
  ARENA_MIN_Y,
  TERRAIN_ZONES,
} from '../sim/arena';
import type { Vec2 } from '../sim/types';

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
  /** CSS pixels per League unit. */
  public scale = 1;
  public center: Vec2 = { x: 0, y: 0 };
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

  /**
   * Re-reads CSS size + devicePixelRatio, resets the backing store, and
   * recomputes uniform world scale + centered framing.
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

    const worldW = Math.max(1, this.bounds.maxX - this.bounds.minX);
    const worldH = Math.max(1, this.bounds.maxY - this.bounds.minY);
    const pad = Math.min(26, Math.max(8, Math.min(width, height) * 0.028));
    const availW = Math.max(1, width - pad * 2);
    const availH = Math.max(1, height - pad * 2);

    this.scale = Math.max(1e-4, Math.min(availW / worldW, availH / worldH));
    this.center = {
      x: (this.bounds.minX + this.bounds.maxX) / 2,
      y: (this.bounds.minY + this.bounds.maxY) / 2,
    };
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

  /** Configures the 2D context transform so drawing uses CSS pixels. */
  public applyBaseTransform(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /** World space (League units) -> canvas CSS pixel coordinates. */
  public worldToScreen(world: Vec2): Vec2 {
    return {
      x: this.width / 2 + (world.x - this.center.x) * this.scale,
      y: this.height / 2 + (world.y - this.center.y) * this.scale,
    };
  }

  /** Canvas CSS pixel coordinates -> world space (League units). */
  public canvasToWorld(localX: number, localY: number): Vec2 {
    return {
      x: (localX - this.width / 2) / this.scale + this.center.x,
      y: (localY - this.height / 2) / this.scale + this.center.y,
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
}
