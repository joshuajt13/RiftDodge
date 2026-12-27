import { describe, expect, it } from 'vitest';
import {
  ARENA_OVERSCROLL_U,
  CAMERA_PITCH_Y_SCALE,
  Camera,
  DEFAULT_VIEW_HEIGHT_U,
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STEP,
  type WorldBounds,
} from '../src/qiyana/render/camera';
import {
  MINIMAP_HEIGHT,
  MINIMAP_WIDTH,
  MinimapRenderer,
  minimapToWorld,
  worldToMinimap,
  type MinimapRect,
} from '../src/qiyana/render/minimapRenderer';
import type { SimState } from '../src/qiyana/sim/types';
import {
  ARENA_MAX_X,
  ARENA_MAX_Y,
  ARENA_MIN_X,
  ARENA_MIN_Y,
} from '../src/qiyana/sim/arena';

function makeCamera(width: number, height: number): { camera: Camera; canvas: HTMLCanvasElement } {
  const canvas = document.createElement('canvas');
  const rect = {
    left: 0,
    top: 0,
    width,
    height,
    right: width,
    bottom: height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect;
  Object.defineProperty(canvas, 'getBoundingClientRect', {
    value: () => rect,
    configurable: true,
  });
  const camera = new Camera(canvas);
  return { camera, canvas };
}

function expectRectSize(rect: WorldBounds, width: number, height: number, precision = 6): void {
  expect(rect.maxX - rect.minX).toBeCloseTo(width, precision);
  expect(rect.maxY - rect.minY).toBeCloseTo(height, precision);
}

describe('Camera — 1080p / 720p Summoner\'s Rift viewport', () => {
  it('shows 2400 × (1350 / 0.83) u of ground at zoom = 1.0 on 1920×1080 and 1280×720 (56° pitch)', () => {
    expect(DEFAULT_VIEW_HEIGHT_U).toBe(1350);
    expect(CAMERA_PITCH_Y_SCALE).toBe(0.83);
    const expectedHeight = DEFAULT_VIEW_HEIGHT_U / CAMERA_PITCH_Y_SCALE;
    expect(expectedHeight).toBeCloseTo(1626.506, 2);
    for (const [w, h] of [
      [1920, 1080],
      [1280, 720],
    ] as const) {
      const { camera } = makeCamera(w, h);
      expect(camera.width).toBe(w);
      expect(camera.height).toBe(h);
      expect(camera.zoom).toBe(1);
      expect(camera.scale).toBeCloseTo(h / DEFAULT_VIEW_HEIGHT_U, 9);
      const rect = camera.getVisibleWorldRect();
      expectRectSize(rect, 2400, expectedHeight);
      expect((rect.maxY - rect.minY) / 2).toBeCloseTo(675 / CAMERA_PITCH_Y_SCALE, 2);
      expect(camera.center.x).toBeCloseTo(0, 6);
      expect(camera.center.y).toBeCloseTo(0, 6);
    }
  });

  it('clamps zoom to [0.65, 1.40] and adjustZoom zooms out on positive deltaY / in on negative', () => {
    expect(MIN_ZOOM).toBe(0.65);
    expect(MAX_ZOOM).toBe(1.4);
    expect(ZOOM_STEP).toBe(0.08);

    const { camera } = makeCamera(1920, 1080);
    camera.setZoom(0.1);
    expect(camera.zoom).toBe(0.65);
    camera.setZoom(9);
    expect(camera.zoom).toBe(1.4);
    camera.setZoom(Number.NaN);
    expect(camera.zoom).toBe(1.4);

    camera.setZoom(1.0);
    camera.adjustZoom(100);
    expect(camera.zoom).toBeCloseTo(0.92, 6);
    expectRectSize(
      camera.getVisibleWorldRect(),
      2400 / 0.92,
      DEFAULT_VIEW_HEIGHT_U / CAMERA_PITCH_Y_SCALE / 0.92,
      4,
    );

    camera.adjustZoom(-100);
    expect(camera.zoom).toBeCloseTo(1.0, 6);

    for (let i = 0; i < 20; i += 1) camera.adjustZoom(-100);
    expect(camera.zoom).toBe(1.4);
    for (let i = 0; i < 30; i += 1) camera.adjustZoom(100);
    expect(camera.zoom).toBe(0.65);
    expectRectSize(
      camera.getVisibleWorldRect(),
      2400 / 0.65,
      DEFAULT_VIEW_HEIGHT_U / CAMERA_PITCH_Y_SCALE / 0.65,
      4,
    );
  });
});

describe('Camera — modes, Space-center & edge-panning', () => {
  it('Locked follows Qiyana; Free ignores follow unless spaceHeld = true', () => {
    const { camera } = makeCamera(1280, 720);
    expect(camera.mode).toBe('locked');

    camera.update(0.1, { x: 300, y: -200 }, null, 1800);
    expect(camera.center.x).toBeCloseTo(300, 6);
    expect(camera.center.y).toBeCloseTo(-200, 6);

    camera.setMode('free');
    camera.centerOn({ x: 0, y: 0 });
    camera.update(0.5, { x: -600, y: 400 }, null, 1800);
    expect(camera.center.x).toBeCloseTo(0, 6);
    expect(camera.center.y).toBeCloseTo(0, 6);

    camera.setSpaceHeld(true);
    camera.update(0.1, { x: -600, y: 400 }, null, 1800);
    expect(camera.center.x).toBeCloseTo(-600, 6);
    expect(camera.center.y).toBeCloseTo(400, 6);
    camera.setSpaceHeld(false);

    expect(camera.toggleLock()).toBe('locked');
    expect(camera.toggleLock()).toBe('free');
    camera.setMode('locked');
  });

  it('edge-panning moves camera at edgePanSpeed × dt and pointerBlocked suppresses it', () => {
    const { camera } = makeCamera(1280, 720);
    camera.setMode('free');
    const qiyana = { x: 0, y: 0 };
    const rightEdge = { x: 1280 - 10, y: 360 };

    camera.centerOn({ x: 0, y: 0 });
    camera.update(0.5, qiyana, rightEdge, 1800);
    expect(camera.center.x).toBeCloseTo(900, 6);
    expect(camera.center.y).toBeCloseTo(0, 6);

    camera.centerOn({ x: 0, y: 0 });
    camera.update(0.25, qiyana, { x: 5, y: 360 }, 3200);
    expect(camera.center.x).toBeCloseTo(-800, 6);
    expect(camera.center.y).toBeCloseTo(0, 6);

    // pointerBlocked (modal / minimap hover) suppresses edge-pan entirely.
    camera.centerOn({ x: 0, y: 0 });
    camera.update(0.5, qiyana, rightEdge, 1800, true);
    expect(camera.center.x).toBeCloseTo(0, 6);
    expect(camera.center.y).toBeCloseTo(0, 6);

    // Pointer away from edges produces no pan.
    camera.centerOn({ x: 0, y: 0 });
    camera.update(0.5, qiyana, { x: 640, y: 360 }, 1800);
    expect(camera.center.x).toBeCloseTo(0, 6);
    expect(camera.center.y).toBeCloseTo(0, 6);
  });
});

describe('Camera — arena overscroll clamping & drill framing', () => {
  it('allows at most 160 u overscroll beyond the arena on any side', () => {
    expect(ARENA_OVERSCROLL_U).toBe(160);
    expect(ARENA_MIN_X).toBe(-2800);
    expect(ARENA_MAX_X).toBe(2800);
    expect(ARENA_MIN_Y).toBe(-2400);
    expect(ARENA_MAX_Y).toBe(2400);

    const { camera } = makeCamera(1920, 1080);
    camera.setMode('free');
    // Visible half-extents at 1920×1080 zoom 1.0 = 1200 × 675/0.83 u (813.253 u).
    const halfH = 675 / CAMERA_PITCH_Y_SCALE;
    expect(halfH).toBeCloseTo(813.253, 2);
    camera.centerOn({ x: 99999, y: 99999 });
    expect(camera.center.x).toBeCloseTo(ARENA_MAX_X + 160 - 1200, 6);
    expect(camera.center.y).toBeCloseTo(ARENA_MAX_Y + 160 - halfH, 6);
    const maxRect = camera.getVisibleWorldRect();
    expect(maxRect.maxX).toBeCloseTo(ARENA_MAX_X + 160, 6);
    expect(maxRect.maxY).toBeCloseTo(ARENA_MAX_Y + 160, 6);

    camera.centerOn({ x: -99999, y: -99999 });
    expect(camera.center.x).toBeCloseTo(ARENA_MIN_X - 160 + 1200, 6);
    expect(camera.center.y).toBeCloseTo(ARENA_MIN_Y - 160 + halfH, 6);
    const minRect = camera.getVisibleWorldRect();
    expect(minRect.minX).toBeCloseTo(ARENA_MIN_X - 160, 6);
    expect(minRect.minY).toBeCloseTo(ARENA_MIN_Y - 160, 6);

    // If the viewport exceeds arena + overscroll on an axis, center on 0 along that axis.
    const huge = makeCamera(9000, 1080).camera;
    huge.setMode('free');
    huge.setZoom(MIN_ZOOM);
    huge.centerOn({ x: 99999, y: 0 });
    expect(huge.center.x).toBe(0);
  });

  it('frameDrill(1, ...) sets zoom = 0.88 centered on (0, 0); Drills 2+ use zoom 1.0', () => {
    const { camera } = makeCamera(1920, 1080);
    camera.setMode('free');
    camera.centerOn({ x: 1200, y: -700 });

    camera.frameDrill(1, { x: 500, y: 500 }, { x: -300, y: 200 });
    expect(camera.zoom).toBeCloseTo(0.88, 9);
    expect(camera.center.x).toBeCloseTo(0, 6);
    expect(camera.center.y).toBeCloseTo(0, 6);
    expectRectSize(
      camera.getVisibleWorldRect(),
      2400 / 0.88,
      DEFAULT_VIEW_HEIGHT_U / CAMERA_PITCH_Y_SCALE / 0.88,
      4,
    );

    camera.frameDrill(2, { x: 400, y: -200 }, { x: -400, y: 200 });
    expect(camera.zoom).toBeCloseTo(1.0, 9);
    expect(camera.center.x).toBeCloseTo(400 * 0.7 + (-400) * 0.3, 6);
    expect(camera.center.y).toBeCloseTo(-200 * 0.7 + 200 * 0.3, 6);
  });
});

describe('minimapRenderer — world <-> minimap transforms', () => {
  const rect: MinimapRect = {
    x: 1058,
    y: 528,
    w: MINIMAP_WIDTH,
    h: MINIMAP_HEIGHT,
  };

  it('has 210×180 px 7:6 geometry and exact worldToMinimap / minimapToWorld round-trip', () => {
    expect(MINIMAP_WIDTH).toBe(210);
    expect(MINIMAP_HEIGHT).toBe(180);
    expect(MINIMAP_WIDTH / MINIMAP_HEIGHT).toBeCloseTo(5600 / 4800, 9);

    const tl = worldToMinimap({ x: ARENA_MIN_X, y: ARENA_MIN_Y }, rect);
    expect(tl.x).toBeCloseTo(rect.x, 9);
    expect(tl.y).toBeCloseTo(rect.y, 9);
    const br = worldToMinimap({ x: ARENA_MAX_X, y: ARENA_MAX_Y }, rect);
    expect(br.x).toBeCloseTo(rect.x + rect.w, 9);
    expect(br.y).toBeCloseTo(rect.y + rect.h, 9);
    const mid = worldToMinimap({ x: 0, y: 0 }, rect);
    expect(mid.x).toBeCloseTo(rect.x + rect.w / 2, 9);
    expect(mid.y).toBeCloseTo(rect.y + rect.h / 2, 9);

    const worldSamples = [
      { x: 0, y: 0 },
      { x: -2800, y: 2400 },
      { x: 1554.5, y: -1057 },
      { x: -1554.5, y: 1057 },
      { x: 1234.25, y: -987.5 },
    ];
    for (const p of worldSamples) {
      const px = worldToMinimap(p, rect);
      const back = minimapToWorld(px.x, px.y, rect);
      expect(back.x).toBeCloseTo(p.x, 6);
      expect(back.y).toBeCloseTo(p.y, 6);
    }

    const pixelSamples: Array<[number, number]> = [
      [rect.x, rect.y],
      [rect.x + rect.w, rect.y + rect.h],
      [rect.x + 123.4, rect.y + 56.7],
    ];
    for (const [px, py] of pixelSamples) {
      const world = minimapToWorld(px, py, rect);
      const back = worldToMinimap(world, rect);
      expect(back.x).toBeCloseTo(px, 6);
      expect(back.y).toBeCloseTo(py, 6);
    }
  });
});

describe('Camera — 56° pitch foreshortening (D-015)', () => {
  it('applies scaleY = scale * CAMERA_PITCH_Y_SCALE and keeps scale unchanged', () => {
    const { camera } = makeCamera(1280, 720);
    expect(CAMERA_PITCH_Y_SCALE).toBe(0.83);
    expect(camera.scale).toBeCloseTo(720 / DEFAULT_VIEW_HEIGHT_U, 9);
    expect(camera.scaleY).toBeCloseTo(camera.scale * CAMERA_PITCH_Y_SCALE, 12);
    expect(camera.scaleY).toBeCloseTo(camera.scale * 0.83, 12);

    camera.setZoom(0.88);
    expect(camera.scale).toBeCloseTo(720 / (DEFAULT_VIEW_HEIGHT_U / 0.88), 9);
    expect(camera.scaleY).toBeCloseTo(camera.scale * CAMERA_PITCH_Y_SCALE, 12);

    camera.setZoom(1.4);
    expect(camera.scaleY).toBeCloseTo(camera.scale * CAMERA_PITCH_Y_SCALE, 12);
  });

  it('round-trips worldToScreen <-> canvasToWorld exactly across quadrant points and zooms', () => {
    const { camera } = makeCamera(1280, 720);
    camera.centerOn({ x: 140, y: -90 });

    const points = [
      { x: 0, y: 0 },
      { x: 320, y: -240 },
      { x: -415.5, y: 610.25 },
      { x: 1175, y: 880 },
      { x: -1420.75, y: -1330.5 },
    ];

    for (const zoom of [1.0, 0.88, 1.4]) {
      camera.setZoom(zoom);
      for (const world of points) {
        const sp = camera.worldToScreen(world);
        // Y axis is foreshortened by scaleY, X by scale.
        expect(sp.x).toBeCloseTo(
          camera.width / 2 + (world.x - camera.center.x) * camera.scale,
          9,
        );
        expect(sp.y).toBeCloseTo(
          camera.height / 2 + (world.y - camera.center.y) * camera.scaleY,
          9,
        );
        const back = camera.canvasToWorld(sp.x, sp.y);
        expect(back.x).toBeCloseTo(world.x, 6);
        expect(back.y).toBeCloseTo(world.y, 6);
      }
    }
  });

  it('projects the 45° mid-lane diagonal (100, -100) to atan(0.83) ≈ 39.69° on screen', () => {
    const { camera } = makeCamera(1280, 720);
    camera.centerOn({ x: 0, y: 0 });
    const origin = camera.worldToScreen({ x: 0, y: 0 });
    const p = camera.worldToScreen({ x: 100, y: -100 });
    const dx = p.x - origin.x;
    const dy = -(p.y - origin.y); // screen +y is down, so negate to get elevation angle
    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const expectedDeg = (Math.atan(CAMERA_PITCH_Y_SCALE) * 180) / Math.PI;
    expect(expectedDeg).toBeCloseTo(39.69, 2);
    expect(angleDeg).toBeCloseTo(expectedDeg, 6);
  });
});

interface RecordedDraw {
  kind: 'fill' | 'fillRect' | 'strokeRect';
  style: string;
}

function createRecordingCtx(): { ctx: CanvasRenderingContext2D; events: RecordedDraw[] } {
  const events: RecordedDraw[] = [];
  const props: Record<string, unknown> = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowBlur: 0,
    shadowColor: 'transparent',
    lineDashOffset: 0,
    font: '10px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  };
  const noop = (): void => {};
  const makeGradient = () => ({ addColorStop: noop });
  const target: Record<string, unknown> = {
    save: noop,
    restore: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    clip: noop,
    setTransform: noop,
    resetTransform: noop,
    setLineDash: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    drawImage: noop,
    fillText: noop,
    strokeText: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    createLinearGradient: makeGradient,
    createRadialGradient: makeGradient,
    fill(): void {
      events.push({ kind: 'fill', style: String(props.fillStyle ?? '').toLowerCase() });
    },
    fillRect(): void {
      events.push({ kind: 'fillRect', style: String(props.fillStyle ?? '').toLowerCase() });
    },
    strokeRect(): void {
      events.push({ kind: 'strokeRect', style: String(props.strokeStyle ?? '').toLowerCase() });
    },
    stroke: noop,
  };
  const ctx = new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop as string];
      if (prop in props) return props[prop as string];
      return noop;
    },
    set(_obj, prop, value) {
      props[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, events };
}

function isOpaqueBlankMinimapPlate(style: string): boolean {
  const normalized = style.replace(/\s+/g, '').toLowerCase();
  return (
    normalized === '#1c2420' ||
    normalized === 'rgb(28,36,32)' ||
    normalized === 'rgba(28,36,32,1)' ||
    normalized === 'rgba(28,36,32,1.0)'
  );
}

describe('minimapRenderer — blank-minimap non-overwrite regression (D-015)', () => {
  it('draws no opaque #1c2420 fill after the white viewport box strokeRect', () => {
    const { camera } = makeCamera(1280, 720);
    camera.centerOn({ x: 0, y: 0 });
    const state = {
      timeMs: 1000,
      visualEffects: [],
      qiyana: { pos: { x: 120, y: -40 }, element: 'rock', rCast: null },
      dummy: { pos: { x: -160, y: 80 }, alive: true },
    } as unknown as SimState;

    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    // Force the direct paintStaticMap path on the recording context (jsdom has no 2D canvas).
    HTMLCanvasElement.prototype.getContext = (() => null) as typeof originalGetContext;
    try {
      const { ctx, events } = createRecordingCtx();
      const renderer = new MinimapRenderer();
      renderer.render(ctx, camera, state);

      // Map content must have been painted before the viewport box.
      const viewportIdx = events.findIndex(
        (e) =>
          e.kind === 'strokeRect' &&
          (e.style === '#ffffff' || e.style === '#f8fafc' || e.style === '#fff'),
      );
      expect(viewportIdx).toBeGreaterThan(0);
      expect(events.slice(0, viewportIdx).filter((e) => e.kind === 'fill').length).toBeGreaterThan(
        20,
      );

      // Regression guard: nothing may paint an opaque #1c2420 blank plate over the map after
      // the viewport box (the old drawFrame trailing fill blanked the whole minimap).
      const overwrites = events
        .slice(viewportIdx + 1)
        .filter(
          (e) =>
            (e.kind === 'fill' || e.kind === 'fillRect') &&
            isOpaqueBlankMinimapPlate(e.style),
        );
      expect(overwrites).toEqual([]);
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }
  });
});
