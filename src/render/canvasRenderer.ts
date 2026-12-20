/**
 * RiftDodge — full frame renderer (D-007 drowned bay-harbor & ocean overhaul):
 * deep abyssal bay water, wet coastal cobblestones, diagonal weathered timber
 * dock pier, sunken tide-rose medallion, spectral sea-green / harbor-brass
 * lanterns, drifting mist, kit entities (original spectral harpooner), VFX, cursor.
 * 100% original procedural Canvas art — zero third-party IP.
 * Camera convention: `state.camera.x/y` is the world point shown at the viewport center.
 */
import type { Ambusher, EnemyDummy, ExecuteZone, GameState, MouseSettings, MoveMarker, UndertowEcho, Vec2 } from '../types/game';
import { drawChampion } from './characters';
import type { VfxSystem } from './vfx';

const TAU = Math.PI * 2;
const TEAL = '#2ef2b2';
const EMERALD = '#10b981';
const DEEP_EMERALD = '#059669';
const FOAM = '#a7f3d0';
const GOLD = '#e8b954';
const CRIMSON = '#f43f5e';

// Harbor quay geometry (water frames the arena outside this platform)
const QUAY_X = 26;
const QUAY_Y = 70;
const QUAY_CHAMFER = 96;
const PIER_HALF = 134;

/** Deterministic hash → 0..1 so arena decor never flickers. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  const pa = ctx.globalAlpha;
  ctx.globalAlpha = pa * alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = pa;
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

interface PierGeom {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  dl: number;
  ux: number;
  uy: number;
  nx: number;
  ny: number;
  half: number;
}

function pierGeom(W: number, H: number): PierGeom {
  const ax = 0;
  const ay = H * 0.88;
  const bx = W;
  const by = H * 0.12;
  const dl = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / dl;
  const uy = (by - ay) / dl;
  return { ax, ay, bx, by, dl, ux, uy, nx: -uy, ny: ux, half: PIER_HALF };
}

function quayPath(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const x0 = QUAY_X;
  const y0 = QUAY_Y;
  const x1 = W - QUAY_X;
  const y1 = H - QUAY_Y;
  const c = QUAY_CHAMFER;
  ctx.beginPath();
  ctx.moveTo(x0 + c, y0);
  ctx.lineTo(x1 - c, y0);
  ctx.lineTo(x1, y0 + c);
  ctx.lineTo(x1, y1 - c);
  ctx.lineTo(x1 - c, y1);
  ctx.lineTo(x0 + c, y1);
  ctx.lineTo(x0, y1 - c);
  ctx.lineTo(x0, y0 + c);
  ctx.closePath();
}

interface Puddle {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

function puddlesFor(W: number, H: number): Puddle[] {
  const g = pierGeom(W, H);
  const out: Puddle[] = [];
  for (let i = 0; i < 40 && out.length < 16; i++) {
    const x = 100 + hash(i * 67.3 + 11) * (W - 200);
    const y = QUAY_Y + 80 + hash(i * 29.9 + 7) * (H - 2 * QUAY_Y - 160);
    // keep puddles off the raised timber pier
    const pd = (x - g.ax) * g.nx + (y - g.ay) * g.ny;
    if (Math.abs(pd) < g.half + 28) continue;
    out.push({
      x,
      y,
      rx: 26 + hash(i * 11.1 + 3) * 42,
      ry: 10 + hash(i * 5.7 + 9) * 16,
    });
  }
  return out;
}

interface Lantern {
  x: number;
  y: number;
  kind: 'sea' | 'brass';
}

function lanternPositions(W: number, H: number): Lantern[] {
  const g = pierGeom(W, H);
  const x0 = QUAY_X;
  const y0 = QUAY_Y;
  const x1 = W - QUAY_X;
  const y1 = H - QUAY_Y;
  const c = QUAY_CHAMFER;
  const d1 = g.dl * 0.24;
  const d2 = g.dl * 0.76;
  return [
    { x: x0 + c + 26, y: y0 + 32, kind: 'sea' },
    { x: x1 - c - 26, y: y0 + 32, kind: 'brass' },
    { x: x0 + c + 26, y: y1 - 32, kind: 'brass' },
    { x: x1 - c - 26, y: y1 - 32, kind: 'sea' },
    { x: g.ax + g.ux * d1 + g.nx * (g.half - 15), y: g.ay + g.uy * d1 + g.ny * (g.half - 15), kind: 'sea' },
    { x: g.ax + g.ux * d2 - g.nx * (g.half - 15), y: g.ay + g.uy * d2 - g.ny * (g.half - 15), kind: 'brass' },
  ];
}

/* ----------------------------- Static harbor cache ------------------------ */

let floorCache: { canvas: HTMLCanvasElement; w: number; h: number } | null = null;

function drawBollard(ctx: CanvasRenderingContext2D, x: number, y: number, i: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(i * 1.3);
  // ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ellipse(ctx, 2, 3, 16, 11);
  ctx.fill();
  // coiled mooring rope around the base
  ctx.strokeStyle = 'rgba(186,158,112,0.7)';
  ctx.lineWidth = 2.4;
  for (let k = 0; k < 2; k++) {
    ctx.beginPath();
    ctx.ellipse(1, 1, 17 - k * 3, 11 - k * 2, 0.3, 0, TAU);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(120,98,66,0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(1, 1, 17, 11, 0.3, 0.2, 1.5);
  ctx.stroke();
  // post head
  const pg = ctx.createRadialGradient(-3, -4, 1, 0, 0, 12);
  pg.addColorStop(0, '#7a5a38');
  pg.addColorStop(0.6, '#4a3521');
  pg.addColorStop(1, '#241a10');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(6,10,10,0.75)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // weathered top rings
  ctx.strokeStyle = 'rgba(210,180,130,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 7.5, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, TAU);
  ctx.stroke();
  // harbor-brass band
  ctx.strokeStyle = 'rgba(232,185,84,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0.4, 2.1);
  ctx.stroke();
  ctx.restore();
}

function drawLanternPost(ctx: CanvasRenderingContext2D, lx: number, ly: number): void {
  ctx.save();
  ctx.translate(lx, ly);
  // ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ellipse(ctx, 1, 2, 13, 8);
  ctx.fill();
  // coiled rope at base
  ctx.strokeStyle = 'rgba(186,158,112,0.7)';
  ctx.lineWidth = 2.2;
  for (let k = 0; k < 2; k++) {
    ctx.beginPath();
    ctx.ellipse(0, 0, 13 + k * 3, 8 + k * 2, 0, 0, TAU);
    ctx.stroke();
  }
  // iron/wood dock post rising from the quay
  ctx.fillStyle = '#132325';
  ctx.fillRect(-3.5, -34, 7, 34);
  ctx.fillStyle = 'rgba(167,243,208,0.16)';
  ctx.fillRect(-3.5, -34, 2, 34);
  // harbor-brass collar
  ctx.fillStyle = 'rgba(232,185,84,0.82)';
  ctx.fillRect(-4.5, -22, 9, 3);
  ctx.fillRect(-4.5, -6, 9, 2.5);
  // lantern head frame (flame/glow is animated per-frame at y ≈ -33)
  ctx.save();
  ctx.translate(0, -38);
  // hood cap
  ctx.fillStyle = '#1a2c2d';
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(0, -9);
  ctx.lineTo(9, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // glass housing
  ctx.fillStyle = '#0b1c1c';
  ctx.fillRect(-6, -0.5, 12, 14);
  ctx.strokeStyle = 'rgba(232,185,84,0.75)';
  ctx.lineWidth = 1.3;
  ctx.strokeRect(-6, -0.5, 12, 14);
  // cage bars
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.lineTo(-2, 13);
  ctx.moveTo(2, 0);
  ctx.lineTo(2, 13);
  ctx.stroke();
  // base plate
  ctx.fillStyle = '#162728';
  ctx.fillRect(-7.5, 13.5, 15, 3);
  ctx.restore();
  ctx.restore();
}

function drawStaticHarbor(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const x0 = QUAY_X;
  const y0 = QUAY_Y;
  const x1 = W - QUAY_X;
  const y1 = H - QUAY_Y;

  // outer stone backing for the quay lip
  quayPath(ctx, W, H);
  ctx.fillStyle = '#1b2d2d';
  ctx.fill();

  ctx.save();
  quayPath(ctx, W, H);
  ctx.clip();

  // wet dark coastal stone base
  const base = ctx.createLinearGradient(0, y0, 0, y1);
  base.addColorStop(0, '#142628');
  base.addColorStop(0.5, '#0d1c1e');
  base.addColorStop(1, '#0a1618');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  const lift = ctx.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, Math.max(W, H) * 0.55);
  lift.addColorStop(0, 'rgba(32,78,68,0.22)');
  lift.addColorStop(1, 'rgba(6,14,16,0)');
  ctx.fillStyle = lift;
  ctx.fillRect(0, 0, W, H);

  // cobblestones
  const cw = 54;
  const ch = 40;
  const gap = 6;
  const rowH = 46;
  const tones = ['#17292a', '#132425', '#1a2e2e', '#102021', '#1c3130', '#152829'];
  for (let row = 0; row * rowH < H + rowH; row++) {
    const cy = y0 + row * rowH - 34;
    const offset = row % 2 === 0 ? 0 : (cw + gap) / 2;
    for (let col = -1; col * (cw + gap) < W + cw; col++) {
      const cx = col * (cw + gap) + offset - 22;
      if (cx + cw < x0 || cx > x1 || cy + ch < y0 || cy > y1) continue;
      const h1 = hash(col * 53.1 + row * 197.3);
      const h2 = hash(col * 17.7 + row * 91.1 + 3.3);
      ctx.fillStyle = tones[Math.floor(h1 * tones.length)];
      roundRectPath(ctx, cx, cy, cw, ch, 9);
      ctx.fill();
      // wet highlight / dark joint edge
      ctx.strokeStyle = h2 > 0.5 ? 'rgba(167,243,208,0.07)' : 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // moss / kelp patches in the joints
      if (h2 > 0.76) {
        ctx.fillStyle = `rgba(28,104,78,${0.14 + h1 * 0.14})`;
        ellipse(ctx, cx + cw * 0.5 + (h1 - 0.5) * 14, cy + ch * 0.55 + (h2 - 0.5) * 8, 12 + h1 * 12, 6 + h2 * 5);
        ctx.fill();
        if (h2 > 0.9) {
          ctx.strokeStyle = 'rgba(52,150,104,0.35)';
          ctx.lineWidth = 1.2;
          const bx = cx + cw * 0.5;
          const by = cy + ch * 0.6;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(bx + 6, by + 10, bx + 2 + h1 * 7, by + 20 + h2 * 8);
          ctx.stroke();
        }
      }
    }
  }

  // larger mottled sea-moss / kelp beds
  for (let i = 0; i < 30; i++) {
    const mx = x0 + hash(i * 47 + 1) * (x1 - x0);
    const my = y0 + hash(i * 91 + 5) * (y1 - y0);
    const rr = 26 + hash(i * 13 + 2) * 54;
    const a = 0.08 + hash(i * 7 + 4) * 0.1;
    ctx.fillStyle = `rgba(22,88,66,${a})`;
    ellipse(ctx, mx, my, rr, rr * 0.54);
    ctx.fill();
    if (i % 4 === 0) {
      ctx.strokeStyle = `rgba(46,140,100,${0.18 + a})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(mx - rr * 0.3, my);
      ctx.quadraticCurveTo(mx, my + rr * 0.35, mx + rr * 0.4, my + rr * 0.18);
      ctx.stroke();
    }
  }

  // rain puddles reflecting the bay light
  for (const pd of puddlesFor(W, H)) {
    ctx.save();
    ctx.translate(pd.x, pd.y);
    const pg = ctx.createRadialGradient(0, 0, 2, 0, 0, pd.rx);
    pg.addColorStop(0, 'rgba(14,66,62,0.86)');
    pg.addColorStop(0.55, 'rgba(6,34,36,0.8)');
    pg.addColorStop(1, 'rgba(4,20,22,0.15)');
    ctx.fillStyle = pg;
    ellipse(ctx, 0, 0, pd.rx, pd.ry);
    ctx.fill();
    ctx.strokeStyle = 'rgba(167,243,208,0.13)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(46,242,178,0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-pd.rx * 0.15, 0, pd.rx * 0.55, pd.ry * 0.4, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // diagonal weathered timber dock pier (bottom-left → top-right)
  const g = pierGeom(W, H);
  const half = g.half;
  const len = g.dl;
  ctx.save();
  ctx.translate(g.ax, g.ay);
  ctx.rotate(Math.atan2(g.uy, g.ux));
  // soft shadow under the raised pier
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.fillRect(-140, -half - 5, len + 280, half * 2 + 14);
  const woodTones = ['#2b2118', '#33271c', '#241b13', '#382b1f', '#2f241a', '#211810'];
  ctx.fillStyle = '#2a2018';
  ctx.fillRect(-140, -half, len + 280, half * 2);
  for (let x = -140, idx = 0; x < len + 140; x += 34, idx++) {
    const h = hash(idx * 39.7 + 5.1);
    ctx.fillStyle = woodTones[Math.floor(h * woodTones.length)];
    ctx.fillRect(x, -half, 32, half * 2);
    // wood grain
    ctx.strokeStyle = `rgba(0,0,0,${0.1 + h * 0.12})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const gy = -half + ((k + 0.5) / 3) * half * 2 + (hash(idx * 13 + k * 7) - 0.5) * 10;
      ctx.moveTo(x + 3, gy);
      ctx.lineTo(x + 29, gy + (hash(idx * 7 + k) - 0.5) * 4);
    }
    ctx.stroke();
    // dark seam between planks
    ctx.fillStyle = 'rgba(5,9,10,0.75)';
    ctx.fillRect(x + 32, -half, 2, half * 2);
    // nail studs
    ctx.fillStyle = 'rgba(232,185,84,0.6)';
    for (const ny of [-half + 16, -half * 0.34, half * 0.34, half - 16]) {
      ctx.beginPath();
      ctx.arc(x + 16, ny + (h - 0.5) * 3, 1.8, 0, TAU);
      ctx.fill();
    }
  }
  // wet sheen band across the dock
  const sheen = ctx.createLinearGradient(0, -half, 0, half);
  sheen.addColorStop(0, 'rgba(167,243,208,0.05)');
  sheen.addColorStop(0.45, 'rgba(46,242,178,0.09)');
  sheen.addColorStop(0.55, 'rgba(46,242,178,0.07)');
  sheen.addColorStop(1, 'rgba(4,12,14,0.25)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-140, -half, len + 280, half * 2);
  // harbor-brass edge trim with rivets
  for (const sg of [-1, 1]) {
    ctx.strokeStyle = 'rgba(12,20,18,0.9)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-140, sg * (half - 2));
    ctx.lineTo(len + 140, sg * (half - 2));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232,185,84,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-140, sg * (half - 5));
    ctx.lineTo(len + 140, sg * (half - 5));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(46,242,178,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-140, sg * (half - 8));
    ctx.lineTo(len + 140, sg * (half - 8));
    ctx.stroke();
    ctx.fillStyle = 'rgba(232,185,84,0.65)';
    for (let x = -120; x < len + 140; x += 46) {
      ctx.beginPath();
      ctx.arc(x, sg * (half - 5), 2.2, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();

  // mooring pilings / bollards with coiled rope along the pier edges
  for (let d = 120, i = 0; d < len - 90; d += 210, i++) {
    const sg = i % 2 === 0 ? 1 : -1;
    const px = g.ax + g.ux * d + g.nx * (half - 16) * sg;
    const py = g.ay + g.uy * d + g.ny * (half - 16) * sg;
    drawBollard(ctx, px, py, i);
  }

  // central sunken stone compass / abyssal tide-rose medallion
  drawMedallionStatic(ctx, W, H);

  ctx.restore(); // end platform clip

  // beveled dark wet stone quay wall perimeter
  quayPath(ctx, W, H);
  ctx.strokeStyle = '#050d0e';
  ctx.lineWidth = 18;
  ctx.stroke();
  quayPath(ctx, W, H);
  ctx.strokeStyle = '#1f3333';
  ctx.lineWidth = 11;
  ctx.stroke();
  quayPath(ctx, W, H);
  ctx.strokeStyle = 'rgba(167,243,208,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();
  quayPath(ctx, W, H);
  ctx.strokeStyle = 'rgba(4,10,11,0.85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // stone block joints along the seawall edges
  ctx.strokeStyle = 'rgba(4,10,11,0.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let x = x0 + QUAY_CHAMFER; x < x1 - QUAY_CHAMFER; x += 64) {
    ctx.moveTo(x, y0 - 8);
    ctx.lineTo(x, y0 + 8);
    ctx.moveTo(x, y1 - 8);
    ctx.lineTo(x, y1 + 8);
  }
  for (let y = y0 + QUAY_CHAMFER; y < y1 - QUAY_CHAMFER; y += 64) {
    ctx.moveTo(x0 - 8, y);
    ctx.lineTo(x0 + 8, y);
    ctx.moveTo(x1 - 8, y);
    ctx.lineTo(x1 + 8, y);
  }
  ctx.stroke();

  // lantern posts (static ironwork; animated flame/glow drawn per-frame)
  for (const l of lanternPositions(W, H)) drawLanternPost(ctx, l.x, l.y);
}

function drawMedallionStatic(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const cx = W / 2;
  const cy = H / 2;
  ctx.save();
  ctx.translate(cx, cy);
  // sunken stone disc
  const dg = ctx.createRadialGradient(0, 0, 20, 0, 0, 150);
  dg.addColorStop(0, '#143230');
  dg.addColorStop(0.7, '#0b2020');
  dg.addColorStop(1, '#071415');
  ctx.fillStyle = dg;
  ctx.beginPath();
  ctx.arc(0, 0, 148, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(0, 0, 148, 0, TAU);
  ctx.stroke();
  // harbor-brass ring
  ctx.strokeStyle = 'rgba(232,185,84,0.55)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, 140, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(46,242,178,0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, TAU);
  ctx.stroke();
  // compass tick marks
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * TAU;
    const inner = i % 4 === 0 ? 120 : 128;
    ctx.strokeStyle = i % 4 === 0 ? 'rgba(232,185,84,0.45)' : 'rgba(167,243,208,0.22)';
    ctx.lineWidth = i % 4 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * 138, Math.sin(a) * 138);
    ctx.stroke();
  }
  // eight-point tide-rose
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - Math.PI / 2;
    const len = i % 2 === 0 ? 126 : 76;
    const wdt = i % 2 === 0 ? 22 : 15;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(wdt * 0.5, -18);
    ctx.lineTo(0, 0);
    ctx.lineTo(-wdt * 0.5, -18);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(46,242,178,0.17)' : 'rgba(232,185,84,0.12)';
    ctx.fill();
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(94,234,212,0.32)' : 'rgba(232,185,84,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }
  // central gem socket
  ctx.fillStyle = '#0a2221';
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.65)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  const gg = ctx.createRadialGradient(0, 0, 1, 0, 0, 18);
  gg.addColorStop(0, 'rgba(230,255,247,0.85)');
  gg.addColorStop(0.35, 'rgba(46,242,178,0.55)');
  gg.addColorStop(1, 'rgba(5,150,105,0)');
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function getFloorCache(W: number, H: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (floorCache && floorCache.w === W && floorCache.h === H) return floorCache.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  if (!c) return null;
  drawStaticHarbor(c, W, H);
  floorCache = { canvas, w: W, h: H };
  return canvas;
}

/* ----------------------------- Ocean ------------------------------------- */

function drawOcean(
  ctx: CanvasRenderingContext2D,
  vx0: number,
  vy0: number,
  vx1: number,
  vy1: number,
  t: number,
): void {
  const x0 = Math.floor(vx0) - 16;
  const x1 = Math.ceil(vx1) + 16;
  const y0 = Math.floor(vy0) - 16;
  const y1 = Math.ceil(vy1) + 16;
  const w = x1 - x0;
  const h = y1 - y0;

  // deep abyssal gradient
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, '#031012');
  g.addColorStop(0.35, '#062426');
  g.addColorStop(0.65, '#093634');
  g.addColorStop(1, '#062426');
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, w, h);

  // bioluminescent ambient pools
  for (let i = 0; i < 4; i++) {
    const gx = x0 + (((hash(i * 23.7 + 4) * w + t * (4 + i * 2)) % w) + w) % w;
    const gy = y0 + (0.15 + hash(i * 11.3 + 8) * 0.7) * h + Math.sin(t * 0.4 + i) * 20;
    const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, 220 + i * 40);
    rg.addColorStop(0, 'rgba(46,242,178,0.10)');
    rg.addColorStop(1, 'rgba(46,242,178,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(gx, gy, 260, 0, TAU);
    ctx.fill();
  }

  // layered rolling ocean wave bands
  const rowStep = 62;
  const firstRow = Math.floor(y0 / rowStep);
  const lastRow = Math.ceil(y1 / rowStep);
  ctx.lineCap = 'round';
  for (let r = firstRow; r <= lastRow; r++) {
    const baseY = r * rowStep;
    const h1 = hash(r * 19.7 + 2.1);
    const amp = 5 + h1 * 6;
    const freq = 0.015;
    const speed = 0.8 + h1 * 0.9;
    const phase = r * 1.37 + t * speed;
    // body wave line
    ctx.strokeStyle = r % 2 === 0 ? 'rgba(12,66,62,0.72)' : 'rgba(8,48,46,0.65)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let x = x0; x <= x1 + 18; x += 18) {
      const y = baseY + Math.sin(x * freq + phase) * amp;
      if (x === x0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // frothy sea-foam crests on the wave peaks
    ctx.strokeStyle = 'rgba(167,243,208,0.22)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    let pen = false;
    for (let x = x0; x <= x1 + 18; x += 12) {
      const s = Math.sin(x * freq + phase);
      const y = baseY + s * amp;
      if (s > 0.82) {
        if (!pen) {
          ctx.moveTo(x, y);
          pen = true;
        } else ctx.lineTo(x, y);
      } else if (pen) {
        pen = false;
      }
    }
    ctx.stroke();
    // secondary ripple line on alternating rows
    if (r % 2 === 0) {
      ctx.strokeStyle = 'rgba(9,54,52,0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = x0; x <= x1 + 24; x += 24) {
        const y = baseY + 26 + Math.sin(x * freq * 1.4 + phase * 1.3 + 1.4) * (amp * 0.6);
        if (x === x0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // bioluminescent sea-green underwater currents
  for (let c = 0; c < 4; c++) {
    const cy = y0 + (0.18 + c * 0.21) * h + Math.sin(t * 0.35 + c * 1.8) * 22;
    const phase = t * (0.4 + c * 0.08) + c * 1.9;
    ctx.strokeStyle = 'rgba(46,242,178,0.14)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let x = x0; x <= x1 + 20; x += 20) {
      const y = cy + Math.sin(x * 0.008 + phase) * 26 + Math.sin(x * 0.021 - phase * 0.6) * 8;
      if (x === x0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(16,185,129,0.07)';
    ctx.lineWidth = 9;
    ctx.stroke();
  }

  // scattered sea-foam flecks
  for (let i = 0; i < 46; i++) {
    const fx = x0 + (((hash(i * 37.3 + 1) * w + t * (8 + (i % 5) * 2)) % w) + w) % w;
    const fy = y0 + hash(i * 71.1 + 9) * h + Math.sin(t * 0.7 + i) * 8;
    const a = 0.06 + 0.1 * (0.5 + 0.5 * Math.sin(t * 1.4 + i));
    ctx.fillStyle = `rgba(167,243,208,${a})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 1.2 + (i % 3) * 0.7, 0, TAU);
    ctx.fill();
  }
}

/* ----------------------------- Arena ------------------------------------- */

function drawArena(ctx: CanvasRenderingContext2D, s: GameState, vx0: number, vy0: number, vx1: number, vy1: number, t: number): void {
  const W = s.arenaWidth;
  const H = s.arenaHeight;

  // abyssal bay water fills the visible world and frames the quay
  drawOcean(ctx, vx0, vy0, vx1, vy1, t);

  // static harbor platform (cobbles, timber pier, medallion, wall, lantern ironwork)
  const floor = getFloorCache(W, H);
  if (floor) ctx.drawImage(floor, 0, 0);
  else drawStaticHarbor(ctx, W, H);

  // lapping sea-foam along the quay wall
  ctx.save();
  quayPath(ctx, W, H);
  ctx.strokeStyle = 'rgba(167,243,208,0.18)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 22]);
  ctx.lineDashOffset = -t * 12;
  ctx.stroke();
  ctx.restore();

  // rain puddles catching reflected sea-green light + subtle ripples
  for (const pd of puddlesFor(W, H)) {
    if (pd.x + pd.rx < vx0 || pd.x - pd.rx > vx1 || pd.y + pd.ry < vy0 || pd.y - pd.ry > vy1) continue;
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.6 + pd.x * 0.013 + pd.y * 0.017);
    ctx.save();
    ctx.translate(pd.x, pd.y);
    ctx.globalAlpha = 0.08 + 0.1 * pulse;
    const pg = ctx.createRadialGradient(0, 0, 0, 0, 0, pd.rx);
    pg.addColorStop(0, 'rgba(46,242,178,0.55)');
    pg.addColorStop(1, 'rgba(46,242,178,0)');
    ctx.fillStyle = pg;
    ellipse(ctx, 0, 0, pd.rx * 0.75, pd.ry * 0.75);
    ctx.fill();
    const rf = (t * 0.35 + pd.x * 0.01) % 1;
    ctx.globalAlpha = (1 - rf) * 0.16;
    ctx.strokeStyle = 'rgba(167,243,208,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, pd.rx * (0.2 + 0.6 * rf), pd.ry * (0.2 + 0.6 * rf), 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // sunken tide-rose medallion pulse + slow rotating rune rings
  const mcx = W / 2;
  const mcy = H / 2;
  if (mcx + 190 > vx0 && mcx - 190 < vx1 && mcy + 190 > vy0 && mcy - 190 < vy1) {
    const pul = 0.5 + 0.5 * Math.sin(t * 1.5);
    glow(ctx, mcx, mcy, 165, TEAL, 0.1 + 0.06 * pul);
    ctx.save();
    ctx.translate(mcx, mcy);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(46,242,178,${0.1 + 0.06 * pul})`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([18, 26]);
    ctx.lineDashOffset = -t * 14;
    ctx.beginPath();
    ctx.arc(0, 0, 112, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = `rgba(232,185,84,${0.1 + 0.05 * pul})`;
    ctx.setLineDash([10, 30]);
    ctx.lineDashOffset = t * 12;
    ctx.beginPath();
    ctx.arc(0, 0, 94, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // flickering spectral sea-green & harbor-brass lantern glows
  const lanterns = lanternPositions(W, H);
  for (let i = 0; i < lanterns.length; i++) {
    const l = lanterns[i];
    const lx = l.x;
    const ly = l.y - 33;
    if (lx < vx0 - 170 || lx > vx1 + 170 || ly < vy0 - 170 || ly > vy1 + 170) continue;
    const flick = 0.78 + 0.22 * Math.sin(t * 7 + i * 1.7) * Math.sin(t * 3.1 + i);
    const col = l.kind === 'sea' ? TEAL : GOLD;
    glow(ctx, lx, ly, 150, col, 0.22 * flick);
    glow(ctx, lx, ly, 54, col, 0.5 * flick);
    const pa = ctx.globalAlpha;
    ctx.globalAlpha = 0.9 * flick;
    ctx.fillStyle = l.kind === 'sea' ? '#e6fff7' : '#ffe9b8';
    ctx.beginPath();
    ctx.arc(lx, ly, 3, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = pa;
    // wet floor / waterlight reflection pool beneath the post
    ctx.save();
    ctx.globalAlpha = 0.14 * flick;
    const rg = ctx.createRadialGradient(l.x, l.y + 14, 0, l.x, l.y + 14, 72);
    rg.addColorStop(0, col);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ellipse(ctx, l.x, l.y + 14, 72, 27);
    ctx.fill();
    ctx.restore();
  }

  // slow drifting translucent bay mist wisps (alpha bounded ≤ 0.08)
  ctx.save();
  for (let i = 0; i < 10; i++) {
    const span = W + 500;
    const baseX = hash(i * 31.7 + 2) * span;
    const x = ((baseX + t * (8 + (i % 3) * 4)) % span) - 250;
    const y = 90 + hash(i * 97.1 + 6) * (H - 180) + Math.sin(t * 0.3 + i * 1.4) * 30;
    const rx = 150 + hash(i * 13.9) * 140;
    const ry = 44 + hash(i * 7.3) * 34;
    if (x + rx < vx0 || x - rx > vx1 || y + ry < vy0 || y - ry > vy1) continue;
    const a = 0.045 + hash(i * 19.3 + 4) * 0.035; // ≤ 0.08
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const mg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    mg.addColorStop(0, `rgba(200,240,228,${a})`);
    mg.addColorStop(0.55, `rgba(167,243,208,${a * 0.6})`);
    mg.addColorStop(1, 'rgba(167,243,208,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/* ----------------------------- Footsteps / markers ------------------------ */

function drawFootsteps(ctx: CanvasRenderingContext2D, s: GameState): void {
  ctx.save();
  for (const f of s.footsteps) {
    const a = Math.max(0, 1 - f.age / f.maxAge);
    if (a <= 0) continue;
    const prog = Math.min(1, f.age / Math.max(0.01, f.maxAge));
    ctx.save();
    ctx.translate(f.pos.x, f.pos.y);
    // fading sea-water ripple ring spreading from the damp print
    ctx.globalAlpha = a * 0.3;
    ctx.strokeStyle = 'rgba(46,242,178,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, 7 + prog * 11, 4 + prog * 6.5, 0, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = a * 0.18;
    ctx.strokeStyle = 'rgba(167,243,208,0.8)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 4 + prog * 6, 2.4 + prog * 3.5, 0, 0, TAU);
    ctx.stroke();
    ctx.rotate(f.angle);
    ctx.globalAlpha = a * 0.34;
    ctx.fillStyle = '#031012';
    const side = f.side === 'left' ? -1 : 1;
    ctx.translate(0, side * 0.5);
    ctx.beginPath();
    ctx.ellipse(-1, 0, 5.2, 2.8, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(4.5, 0, 2.4, 2, 0, 0, TAU);
    ctx.fill();
    // wet sheen on the damp print
    ctx.globalAlpha = a * 0.14;
    ctx.fillStyle = FOAM;
    ctx.beginPath();
    ctx.ellipse(-1, -0.6, 3.4, 1.3, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawMarker(ctx: CanvasRenderingContext2D, m: MoveMarker): void {
  const f = Math.min(1, m.age / m.maxAge);
  const a = 1 - f;
  ctx.save();
  ctx.translate(m.pos.x, m.pos.y);
  ctx.lineCap = 'round';
  if (m.kind === 'move') {
    const r = 11 - 7.5 * f;
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.4;
    ctx.globalAlpha = a * 0.55;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 1.1;
    ctx.globalAlpha = a * 0.45;
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(0, -(r + 2));
      ctx.lineTo(0, -(r + 4.5));
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = a * 0.65;
    ctx.fillStyle = FOAM;
    ctx.beginPath();
    ctx.arc(0, 0, 1.8, 0, TAU);
    ctx.fill();
  } else if (m.kind === 'stop') {
    ctx.globalAlpha = a * 0.6;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.4;
    const r = 6 + 4 * f;
    ctx.strokeRect(-r, -r, r * 2, r * 2);
  } else {
    const col = m.kind === 'blink' ? '#e9d5ff' : TEAL;
    ctx.globalAlpha = a * 0.7;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 8 + 14 * f, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

/* ----------------------------- Enemy projectiles -------------------------- */

function drawProjectile(ctx: CanvasRenderingContext2D, p: GameState['projectiles'][number], t: number): void {
  const live = p.active;
  ctx.save();
  if (p.kind === 'aoe_ring') {
    const f = Math.min(1, p.age / Math.max(0.01, p.telegraphDuration));
    const cx = p.pos.x;
    const cy = p.pos.y;
    const R = p.radius;
    if (!live) {
      // Dark scorched molten base fill
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(140, 28, 0, 0.28)';
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TAU);
      ctx.fill();
      // Expanding inner flame-charge circle
      const chargeRadius = R * f;
      if (chargeRadius > 0.5) {
        const chargeG = ctx.createRadialGradient(cx, cy, 0, cx, cy, chargeRadius);
        chargeG.addColorStop(0, 'rgba(255, 224, 115, 0.45)');
        chargeG.addColorStop(0.55, 'rgba(255, 102, 20, 0.35)');
        chargeG.addColorStop(1, 'rgba(220, 38, 0, 0.12)');
        ctx.fillStyle = chargeG;
        ctx.beginPath();
        ctx.arc(cx, cy, chargeRadius, 0, TAU);
        ctx.fill();
      }
      // Crisp, bold outer flame ring
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = '#ff6b1a';
      ctx.lineWidth = 3.4;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TAU);
      ctx.stroke();
      // Inner pulsing gold-ember ring, dashed and rotating
      ctx.globalAlpha = 0.72 + 0.28 * Math.sin(t * 12 + p.angle * 3);
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([10, 6]);
      ctx.lineDashOffset = -t * 42;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1, R - 6), 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // 12 flickering triangular flame tongues dancing around the perimeter
      ctx.globalAlpha = 1;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + p.angle * 0.35 + Math.sin(t * 2.2 + i * 1.7) * 0.06;
        const flick = 0.6 + 0.4 * Math.sin(t * 14 + i * 2.1 + p.age * 9);
        const baseR = R * 0.94;
        const tipR = R * (1.02 + 0.16 * flick);
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        const halfBase = R * 0.17;
        const bx = cx + cosA * baseR;
        const by = cy + sinA * baseR;
        const px = -sinA;
        const py = cosA;
        const sway = Math.sin(t * 11 + i * 2.7) * 0.05;
        ctx.fillStyle = i % 2 === 0 ? '#ff8c1a' : '#ffd166';
        ctx.globalAlpha = 0.62 + 0.34 * (0.5 + 0.5 * flick);
        ctx.beginPath();
        ctx.moveTo(bx + px * halfBase, by + py * halfBase);
        ctx.lineTo(
          cx + Math.cos(a + sway) * tipR,
          cy + Math.sin(a + sway) * tipR,
        );
        ctx.lineTo(bx - px * halfBase, by - py * halfBase);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      // Additive blazing fire pillar burst
      ctx.globalCompositeOperation = 'lighter';
      // Outer radial fire aura
      const auraR = R * 1.25;
      const auraG = ctx.createRadialGradient(cx, cy, R * 0.15, cx, cy, auraR);
      auraG.addColorStop(0, 'rgba(255, 118, 24, 0.8)');
      auraG.addColorStop(0.55, 'rgba(255, 69, 0, 0.48)');
      auraG.addColorStop(1, 'rgba(255, 69, 0, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = auraG;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, TAU);
      ctx.fill();
      // Jagged erupting flame petals reaching out past the danger ring
      const petals = 16;
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * TAU + p.angle + Math.sin(t * 9 + i * 1.3) * 0.05;
        const innerR = R * 0.5;
        const reach = R * Math.min(1.06, 0.94 + 0.12 * (0.5 + 0.5 * Math.sin(t * 16 + i * 2.3)));
        const halfSpan = (TAU / petals) * 0.55;
        ctx.fillStyle = i % 2 === 0 ? '#ff4500' : '#ff9e22';
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a - halfSpan) * innerR, cy + Math.sin(a - halfSpan) * innerR);
        const sway = Math.sin(t * 12 + i * 1.9) * 0.05;
        ctx.lineTo(cx + Math.cos(a + sway) * reach, cy + Math.sin(a + sway) * reach);
        ctx.lineTo(cx + Math.cos(a + halfSpan) * innerR, cy + Math.sin(a + halfSpan) * innerR);
        ctx.closePath();
        ctx.fill();
      }
      // Bright incandescent yellow-white molten core
      const coreG = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.78);
      coreG.addColorStop(0, '#fff6cc');
      coreG.addColorStop(0.36, '#ffae2b');
      coreG.addColorStop(1, '#ff3d00');
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = coreG;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.78, 0, TAU);
      ctx.fill();
      // Crisp glowing scorched outer rim
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255, 214, 140, 0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TAU);
      ctx.stroke();
    }
  } else if (p.kind === 'beam') {
    const len = p.length ?? 800;
    const w = p.width ?? 28;
    ctx.translate(p.origin.x, p.origin.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = live ? 0.55 : 0.14 + 0.1 * Math.sin(t * 18);
    ctx.fillRect(0, -w / 2, len, w);
    ctx.globalAlpha = live ? 0.95 : 0.5;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, -w / 2, len, w);
  } else if (p.kind === 'grab_arm') {
    // iron chain connecting origin → projectile head
    ctx.globalAlpha = 1;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#16211f';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(p.origin.x, p.origin.y);
    ctx.lineTo(p.pos.x, p.pos.y);
    ctx.stroke();
    ctx.strokeStyle = '#5a6a64';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(p.origin.x, p.origin.y);
    ctx.lineTo(p.pos.x, p.pos.y);
    ctx.stroke();
    // dashed brass/steel chain link highlights
    ctx.strokeStyle = 'rgba(232,185,84,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 9]);
    ctx.lineDashOffset = -t * 70;
    ctx.beginPath();
    ctx.moveTo(p.origin.x, p.origin.y);
    ctx.lineTo(p.pos.x, p.pos.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // 3-prong mechanical brass grappling claw at the head
    ctx.save();
    ctx.translate(p.pos.x, p.pos.y);
    ctx.rotate(p.angle);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, 6, 0, 30, '#ffb43c', 0.5);
    ctx.restore();
    // brass knuckle block
    ctx.fillStyle = '#7c5a1a';
    ctx.strokeStyle = '#e8b954';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, -9, -8, 12, 16, 3);
    ctx.fill();
    ctx.stroke();
    for (const sg of [-1, 0, 1]) {
      ctx.save();
      ctx.rotate(sg * 0.42);
      ctx.fillStyle = '#e8b954';
      ctx.strokeStyle = '#7c5a1a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(2, -3.4);
      ctx.lineTo(17, -2.2);
      ctx.lineTo(24, 0);
      ctx.lineTo(17, 2.2);
      ctx.lineTo(2, 3.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,190,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(4, -1);
      ctx.lineTo(18, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  } else if (p.kind === 'spear') {
    ctx.translate(p.pos.x, p.pos.y);
    ctx.rotate(p.angle);
    // razor wind-wake trail behind (-64..0)
    const wakeG = ctx.createLinearGradient(-64, 0, 0, 0);
    wakeG.addColorStop(0, 'rgba(94,234,212,0)');
    wakeG.addColorStop(0.5, 'rgba(94,234,212,0.35)');
    wakeG.addColorStop(1, 'rgba(94,234,212,0.85)');
    ctx.fillStyle = wakeG;
    ctx.beginPath();
    ctx.moveTo(0, -3.4);
    ctx.lineTo(-64, 0);
    ctx.lineTo(0, 3.4);
    ctx.closePath();
    ctx.fill();
    // long sleek dark-driftwood shaft (-34..+8)
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#33261c';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-34, 0);
    ctx.lineTo(8, 0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(190,150,105,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-30, -0.8);
    ctx.lineTo(6, -0.8);
    ctx.stroke();
    // sharp barbed glowing ivory-and-jade spearhead (+8..+24)
    ctx.fillStyle = '#d1fae5';
    ctx.strokeStyle = '#2ef2b2';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(13, -5.5);
    ctx.lineTo(8, -2.5);
    ctx.lineTo(8, 2.5);
    ctx.lineTo(13, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // barbs
    ctx.strokeStyle = '#2ef2b2';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(15, -4.6);
    ctx.lineTo(11, -8);
    ctx.moveTo(15, 4.6);
    ctx.lineTo(11, 8);
    ctx.stroke();
    // glowing jade core
    ctx.fillStyle = '#2ef2b2';
    ctx.beginPath();
    ctx.moveTo(21, 0);
    ctx.lineTo(12, -2);
    ctx.lineTo(9, 0);
    ctx.lineTo(12, 2);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, 18, 0, 16, '#5eead4', 0.7);
    ctx.restore();
  } else {
    const R = p.radius;
    ctx.translate(p.pos.x, p.pos.y);
    ctx.rotate(p.angle);
    // Radial fire aura glow
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.55;
    const auraG = ctx.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 1.9);
    auraG.addColorStop(0, '#ff5a1f');
    auraG.addColorStop(0.55, 'rgba(255, 90, 31, 0.5)');
    auraG.addColorStop(1, 'rgba(255, 90, 31, 0)');
    ctx.fillStyle = auraG;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.9, 0, TAU);
    ctx.fill();
    // Multi-layered flickering comet/flame tail (-3.8R .. 0)
    const tailLen = R * 3.8;
    const flickPhase = t * 24 + p.age * 16;
    ctx.globalAlpha = 0.88;
    const outerTailG = ctx.createLinearGradient(-tailLen, 0, 0, 0);
    outerTailG.addColorStop(0, 'rgba(255, 46, 0, 0)');
    outerTailG.addColorStop(0.45, '#ff2e00');
    outerTailG.addColorStop(1, '#ff6b1a');
    ctx.fillStyle = outerTailG;
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.86);
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      const x = -tailLen * u;
      const wav = Math.sin(u * 7 + flickPhase) * R * 0.45 * u;
      const y = -R * 0.86 * (1 - u * 0.84) + wav;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(-tailLen, Math.sin(flickPhase) * R * 0.24);
    for (let i = 10; i >= 0; i--) {
      const u = i / 10;
      const x = -tailLen * u;
      const wav = Math.sin(u * 7 - flickPhase + 0.9) * R * 0.45 * u;
      const y = R * 0.86 * (1 - u * 0.84) + wav;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    // Inner golden flame tongue
    const innerLen = R * 2.6;
    const innerTailG = ctx.createLinearGradient(-innerLen, 0, 0, 0);
    innerTailG.addColorStop(0, 'rgba(255, 209, 102, 0)');
    innerTailG.addColorStop(0.35, '#ffd166');
    innerTailG.addColorStop(1, '#fff8d6');
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = innerTailG;
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.46);
    for (let i = 0; i <= 7; i++) {
      const u = i / 7;
      const x = -innerLen * u;
      const wav = Math.sin(u * 9 + flickPhase * 1.2) * R * 0.24 * u;
      const y = -R * 0.46 * (1 - u * 0.9) + wav;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(-innerLen, Math.sin(flickPhase * 1.2) * R * 0.12);
    for (let i = 7; i >= 0; i--) {
      const u = i / 7;
      const x = -innerLen * u;
      const wav = Math.sin(u * 9 - flickPhase * 1.2 + 0.7) * R * 0.24 * u;
      const y = R * 0.46 * (1 - u * 0.9) + wav;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    // Molten fireball core sphere
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const coreG = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    coreG.addColorStop(0, '#fff8d6');
    coreG.addColorStop(0.48, '#ffb703');
    coreG.addColorStop(1, '#ff4d00');
    ctx.fillStyle = coreG;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.fill();
    // 3 tiny trailing ember sparks flickering behind the ball
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const ph = flickPhase + i * 2.4;
      const sx = -R * (1.35 + i * 0.72) - Math.abs(Math.sin(ph)) * R * 0.55;
      const sy = Math.sin(ph * 1.3 + i) * R * 0.78;
      const sr = Math.max(1, R * (0.16 - i * 0.03));
      ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(ph * 1.7));
      ctx.fillStyle = i === 0 ? '#fff8d6' : i === 1 ? '#ffd166' : '#ff8c1a';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/* ----------------------------- Kit entities ------------------------------- */

function drawHarpoons(ctx: CanvasRenderingContext2D, s: GameState): void {
  for (const h of s.harpoons) {
    ctx.save();
    ctx.translate(h.pos.x, h.pos.y);
    ctx.rotate(h.angle);
    const wakeLen = Math.min(150, Math.max(0, h.traveled));
    ctx.globalCompositeOperation = 'lighter';
    // spectral sea-green aura glow
    glow(ctx, 2, 0, 34, TEAL, 0.55);
    // free-flying brine / sea-foam wake trail (no tether)
    if (wakeLen > 2) {
      const brine = ctx.createLinearGradient(0, 0, -wakeLen, 0);
      brine.addColorStop(0, 'rgba(167,243,208,0.5)');
      brine.addColorStop(0.4, 'rgba(46,242,178,0.28)');
      brine.addColorStop(1, 'rgba(16,185,129,0)');
      ctx.fillStyle = brine;
      ctx.beginPath();
      ctx.moveTo(2, -8);
      ctx.lineTo(-wakeLen, 0);
      ctx.lineTo(2, 8);
      ctx.closePath();
      ctx.fill();
      // sea-foam core streak
      const foamG = ctx.createLinearGradient(0, 0, -wakeLen * 0.8, 0);
      foamG.addColorStop(0, 'rgba(230,255,247,0.85)');
      foamG.addColorStop(0.35, 'rgba(167,243,208,0.5)');
      foamG.addColorStop(1, 'rgba(167,243,208,0)');
      ctx.strokeStyle = foamG;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-wakeLen * 0.8, 0);
      ctx.stroke();
      // rippling ocean-wake edges
      ctx.strokeStyle = 'rgba(46,242,178,0.45)';
      ctx.lineWidth = 1.3;
      for (const sg of [-1, 1]) {
        ctx.beginPath();
        for (let d = 4; d <= wakeLen * 0.85; d += 8) {
          const off = sg * (3 + d * 0.055) + Math.sin(d * 0.22 - h.age * 26) * 2.2;
          if (d === 4) ctx.moveTo(-d, off);
          else ctx.lineTo(-d, off);
        }
        ctx.stroke();
      }
      // harbor-brass velocity streak
      const goldWake = ctx.createLinearGradient(0, 0, -wakeLen * 0.55, 0);
      goldWake.addColorStop(0, 'rgba(232,185,84,0.65)');
      goldWake.addColorStop(1, 'rgba(232,185,84,0)');
      ctx.strokeStyle = goldWake;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-wakeLen * 0.55, 0);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    // spectral energy harpoon-bolt body
    ctx.fillStyle = DEEP_EMERALD;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(27, 0);
    ctx.lineTo(12, -6.5);
    ctx.lineTo(9, -10);
    ctx.lineTo(4, -6.5);
    ctx.lineTo(-8, -4);
    ctx.lineTo(-14, 0);
    ctx.lineTo(-8, 4);
    ctx.lineTo(4, 6.5);
    ctx.lineTo(9, 10);
    ctx.lineTo(12, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // spectral sea-green edge highlight
    ctx.strokeStyle = 'rgba(46,242,178,0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(23, 0);
    ctx.lineTo(4, -6);
    ctx.stroke();
    // brass chevron accent
    ctx.strokeStyle = 'rgba(232,185,84,0.78)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-3, -5.5);
    ctx.lineTo(2, 0);
    ctx.lineTo(-3, 5.5);
    ctx.stroke();
    // hot sea-foam core
    ctx.fillStyle = '#e6fff7';
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(4, -3);
    ctx.lineTo(-6, 0);
    ctx.lineTo(4, 3);
    ctx.closePath();
    ctx.fill();
    // leading glint
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, 22, 0, 14, '#e6fff7', 0.8);
    ctx.restore();
  }
}

function drawEcho(ctx: CanvasRenderingContext2D, e: UndertowEcho, s: GameState, t: number): void {
  const ret = e.returning;
  const col = ret ? TEAL : DEEP_EMERALD;
  const mistCol = ret ? 'rgba(167,243,208,0.22)' : 'rgba(16,185,129,0.18)';
  const p = s.player.pos;
  ctx.save();
  // trailing ocean-mist wisps around the phantom
  for (let i = 0; i < 5; i++) {
    const ph = t * 1.2 + i * 1.3 + e.pos.x * 0.01;
    const wx = e.pos.x + Math.cos(ph + i) * (10 + i * 4);
    const wy = e.pos.y + Math.sin(ph * 0.8 + i * 2) * (8 + i * 3);
    const rw = 8 + i * 3 + Math.sin(t * 3 + i) * 2;
    ctx.fillStyle = mistCol;
    ctx.globalAlpha = 0.25 + 0.1 * Math.sin(t * 4 + i);
    ctx.beginPath();
    ctx.arc(wx, wy, rw, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // glowing emerald tether
  const tetherCol = ret ? 'rgba(46,242,178,0.85)' : 'rgba(5,150,105,0.45)';
  ctx.strokeStyle = tetherCol;
  ctx.lineWidth = ret ? 5 : 3;
  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.moveTo(e.pos.x, e.pos.y);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = ret ? 2.2 : 1.4;
  ctx.setLineDash(ret ? [] : [6, 6]);
  ctx.lineDashOffset = -t * 30;
  ctx.beginPath();
  ctx.moveTo(e.pos.x, e.pos.y);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // ocean-mist trail when returning
  if (ret && e.trailPoints.length > 1) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(46,242,178,0.38)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    e.trailPoints.forEach((tp, i) => (i === 0 ? ctx.moveTo(tp.x, tp.y) : ctx.lineTo(tp.x, tp.y)));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(167,243,208,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    e.trailPoints.forEach((tp, i) => (i === 0 ? ctx.moveTo(tp.x, tp.y) : ctx.lineTo(tp.x, tp.y)));
    ctx.stroke();
  }
  // stun radius hint
  ctx.strokeStyle = ret ? 'rgba(46,242,178,0.35)' : 'rgba(5,150,105,0.22)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.arc(e.pos.x, e.pos.y, e.stunRadius, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  // spectral drowned phantom silhouette
  ctx.translate(e.pos.x, e.pos.y);
  ctx.rotate(s.player.facingAngle);
  ctx.globalAlpha = ret ? 0.85 : 0.45 + 0.12 * Math.sin(t * 6);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 0, 0, 34, col, 0.55);
  ctx.globalCompositeOperation = 'source-over';
  // drowned cloak body
  ctx.fillStyle = '#053b33';
  ctx.beginPath();
  ctx.ellipse(0, 0, 9, 13, 0, 0, TAU);
  ctx.fill();
  // spectral hood
  const hg = ctx.createRadialGradient(-2, -2, 1, 0, 0, 8);
  hg.addColorStop(0, ret ? '#e6fff7' : FOAM);
  hg.addColorStop(0.55, col);
  hg.addColorStop(1, '#053b33');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.ellipse(2, 0, 6.5, 6.5, 0, 0, TAU);
  ctx.fill();
  // glowing eyes
  ctx.fillStyle = '#e6fff7';
  ctx.globalAlpha *= 0.9;
  ctx.beginPath();
  ctx.arc(4.5, -2.4, 1.1, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(4.5, 2.4, 1.1, 0, TAU);
  ctx.fill();
  // trailing cloak wisps
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(-6, -9);
  ctx.lineTo(-24, -5 + Math.sin(t * 7) * 3);
  ctx.lineTo(-19, 0);
  ctx.lineTo(-26, 5 - Math.sin(t * 7) * 3);
  ctx.lineTo(-6, 9);
  ctx.closePath();
  ctx.globalAlpha *= 0.55;
  ctx.fill();
  // spectral sea-foam streaks when returning
  if (ret) {
    ctx.strokeStyle = 'rgba(167,243,208,0.75)';
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.4;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(-14, i * 5);
      ctx.lineTo(-40 - Math.abs(i) * 6, i * 6 + Math.sin(t * 8 + i) * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawExecuteZone(ctx: CanvasRenderingContext2D, z: ExecuteZone, t: number): void {
  ctx.save();
  ctx.translate(z.pos.x, z.pos.y);
  const arm = z.armLength;
  const w = z.armWidth;
  if (!z.detonated) {
    const f = Math.min(1, z.age / Math.max(0.01, z.delay));
    const pulse = 0.6 + 0.4 * Math.sin(t * 24);
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      ctx.save();
      ctx.rotate(a);
      // base fill
      ctx.fillStyle = 'rgba(244,63,94,0.14)';
      ctx.fillRect(-arm, -w / 2, arm * 2, w);
      // converging inner bar
      const iw = w * (1 - f);
      const il = arm * 2 * f;
      ctx.fillStyle = `rgba(244,63,94,${0.35 + 0.3 * f})`;
      ctx.fillRect(-il / 2, -iw / 2, il, Math.max(2, w * f));
      // border
      ctx.strokeStyle = `rgba(244,63,94,${0.7 + 0.3 * pulse})`;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(-arm, -w / 2, arm * 2, w);
      ctx.strokeStyle = `rgba(232,185,84,${0.55 + 0.3 * pulse})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(-arm + 3, -w / 2 + 3, arm * 2 - 6, w - 6);
      ctx.restore();
    }
    glow(ctx, 0, 0, 40 + 20 * f, CRIMSON, 0.55 * f);
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, TAU);
    ctx.fill();
    // faint outer ring
    ctx.strokeStyle = 'rgba(232,185,84,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, arm * 0.75, 0, TAU);
    ctx.stroke();
  } else {
    const f = Math.min(1, z.fadeTimer / Math.max(0.01, z.maxFade));
    const a = 1 - f;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a;
    glow(ctx, 0, 0, arm * 1.1, CRIMSON, 0.7);
    glow(ctx, 0, 0, arm * 0.9, TEAL, 0.4 * a);
    for (const [col, k] of [[CRIMSON, 1], [TEAL, 0.5], [GOLD, 0.35]] as const) {
      ctx.fillStyle = col;
      ctx.globalAlpha = a * (k === 1 ? 0.7 : 0.9);
      const sh = 1 + f * 0.15;
      ctx.save();
      ctx.scale(sh, sh);
      for (const an of [Math.PI / 4, -Math.PI / 4]) {
        ctx.save();
        ctx.rotate(an);
        ctx.fillRect(-arm, (-w / 2) * k * (1 - f * 0.5), arm * 2, w * k * (1 - f * 0.5));
        ctx.restore();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawDummy(ctx: CanvasRenderingContext2D, d: EnemyDummy, t: number, showHitboxes: boolean): void {
  if (!d.alive) return;
  const x = d.pos.x;
  const y = d.pos.y;
  const r = d.radius;
  const flash = d.hitFlash > 0 ? Math.min(1, d.hitFlash * 3) : 0;

  ctx.save();
  ctx.translate(x, y);
  // ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ellipse(ctx, -1, r * 0.52, r * 1.12, r * 0.66);
  ctx.fill();

  // weathered sea-iron training dummy body
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, 2, 0, 0, r * 1.25);
  g.addColorStop(0, '#4d7a70');
  g.addColorStop(0.55, '#25443f');
  g.addColorStop(1, '#132622');
  ctx.fillStyle = g;
  ctx.strokeStyle = 'rgba(232,185,84,0.55)';
  ctx.lineWidth = 1.6;
  ellipse(ctx, 0, 0, r, r * 0.92);
  ctx.fill();
  ctx.stroke();

  // barnacle clusters (weathered sea growth)
  for (let i = 0; i < 7; i++) {
    const a = hash(d.pos.x * 0.11 + i * 17.3) * TAU;
    const rad = r * (0.55 + hash(d.pos.y * 0.13 + i * 7.1) * 0.42);
    const bx = Math.cos(a) * rad;
    const by = Math.sin(a) * rad * 0.9;
    const br = 1.6 + hash(i * 3.3 + d.pos.x * 0.07) * 2.1;
    ctx.fillStyle = 'rgba(180,200,180,0.6)';
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(40,60,52,0.9)';
    ctx.beginPath();
    ctx.arc(bx, by, br * 0.42, 0, TAU);
    ctx.fill();
  }

  // verdigris / brine run-off streaks
  ctx.strokeStyle = 'rgba(46,242,178,0.18)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 4; i++) {
    const idx = i - 1.5;
    ctx.beginPath();
    ctx.moveTo(idx * r * 0.34, -r * 0.5);
    ctx.lineTo(idx * r * 0.3, r * 0.45);
    ctx.stroke();
  }

  // pauldrons
  ctx.fillStyle = '#243d3a';
  ctx.strokeStyle = 'rgba(167,243,208,0.18)';
  ctx.lineWidth = 1;
  ellipse(ctx, 0, -r * 0.86, r * 0.46, r * 0.28);
  ctx.fill();
  ctx.stroke();
  ellipse(ctx, 0, r * 0.86, r * 0.46, r * 0.28);
  ctx.fill();
  ctx.stroke();

  // brass-riveted diving-helm
  const helmG = ctx.createRadialGradient(-r * 0.2, -r * 0.22, 1, 0, 0, r * 0.6);
  helmG.addColorStop(0, '#6b9288');
  helmG.addColorStop(0.6, '#3a5d55');
  helmG.addColorStop(1, '#1b322e');
  ctx.fillStyle = helmG;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.56, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.56, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(232,185,84,0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.48, 0, TAU);
  ctx.stroke();
  // brass rivets around the helm rim
  ctx.fillStyle = '#f0d38a';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.51, Math.sin(a) * r * 0.51, 1.5, 0, TAU);
    ctx.fill();
  }
  // riveted porthole visor
  const vg = ctx.createRadialGradient(-r * 0.1, -r * 0.08, 1, 0, 0, r * 0.34);
  vg.addColorStop(0, 'rgba(46,242,178,0.55)');
  vg.addColorStop(0.5, '#0e2b28');
  vg.addColorStop(1, '#071513');
  ctx.fillStyle = vg;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.34, r * 0.24, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.9)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // visor slit glint + rivets
  ctx.strokeStyle = 'rgba(230,255,247,0.75)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-r * 0.24, 0.5);
  ctx.lineTo(r * 0.24, 0.5);
  ctx.stroke();
  ctx.fillStyle = 'rgba(232,185,84,0.7)';
  for (const rx of [-0.28, 0.28]) {
    ctx.beginPath();
    ctx.arc(rx * r, 0, 1.3, 0, TAU);
    ctx.fill();
  }
  if (flash > 0) {
    ctx.globalAlpha = flash * 0.7;
    ctx.fillStyle = '#e6fff7';
    ellipse(ctx, 0, 0, r, r * 0.92);
    ctx.fill();
  }
  ctx.restore();

  if (showHitboxes) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,80,110,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // stun ring (brass + spectral sparks)
  if (d.stunnedTimer > 0) {
    ctx.save();
    ctx.translate(x, y - r - 26);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const a = t * 6 + (i * TAU) / 3;
      ctx.fillStyle = i % 2 === 0 ? GOLD : TEAL;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 14, Math.sin(a) * 5, 2.6, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 5, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

}

/* ----------------------------- Fog-of-war ambushers ---------------------- */

function drawFogBank(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  intensity: number,
  seed: number,
): void {
  for (let i = 0; i < 5; i++) {
    const ang = t * 0.5 + i * (TAU / 5) + seed;
    const ox = Math.cos(ang) * (24 + i * 5);
    const oy = Math.sin(ang) * (16 + i * 3);
    const r = 44 + (i % 3) * 14;
    const a = Math.max(0, (0.26 + 0.12 * Math.sin(t * 1.4 + i + seed)) * intensity);
    if (a <= 0.005) continue;
    const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
    g.addColorStop(0, `rgba(15,61,56,${a})`);
    g.addColorStop(0.6, `rgba(9,38,36,${a * 0.62})`);
    g.addColorStop(1, 'rgba(9,38,36,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x + ox, y + oy, r, 0, TAU);
    ctx.fill();
  }
}

function drawDredger(ctx: CanvasRenderingContext2D, a: Ambusher, t: number): void {
  const windup = a.phase === 'windup';
  const windupPulse = 0.65 + 0.35 * Math.sin(t * 18);
  // ground shadow (unrotated)
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ellipse(ctx, 0, 4, 26, 16);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.rotate(a.facingAngle);

  // stomping iron boots / legs
  for (const sg of [-1, 1]) {
    ctx.fillStyle = '#1b2624';
    ctx.strokeStyle = 'rgba(232,185,84,0.5)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, -18, sg * 12 - 6, 16, 12, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#33403c';
    roundRectPath(ctx, -22, sg * 12 - 5, 7, 10, 3);
    ctx.fill();
  }

  // heavy riveted brass & dark sea-iron torso
  const torsoG = ctx.createLinearGradient(-16, -14, 14, 14);
  torsoG.addColorStop(0, '#6b5a2b');
  torsoG.addColorStop(0.45, '#3a3a2c');
  torsoG.addColorStop(1, '#1e2826');
  ctx.fillStyle = torsoG;
  ctx.strokeStyle = '#c99a3a';
  ctx.lineWidth = 2;
  roundRectPath(ctx, -17, -15, 32, 30, 9);
  ctx.fill();
  ctx.stroke();
  // rivet rows on torso
  ctx.fillStyle = '#f0d38a';
  for (const rx of [-11, -2, 7]) {
    for (const ry of [-10, 10]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 1.4, 0, TAU);
      ctx.fill();
    }
  }
  // chest plate seam
  ctx.strokeStyle = 'rgba(10,18,16,0.65)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.lineTo(10, 0);
  ctx.stroke();

  // broad armored shoulder pauldrons
  for (const sg of [-1, 1]) {
    const pg = ctx.createRadialGradient(-2, sg * 17 - 2, 1, 0, sg * 17, 10);
    pg.addColorStop(0, '#d9b25c');
    pg.addColorStop(0.6, '#8a6a28');
    pg.addColorStop(1, '#3d2f12');
    ctx.fillStyle = pg;
    ctx.strokeStyle = '#f0d38a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, sg * 17, 10, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(20,28,24,0.75)';
    ctx.beginPath();
    ctx.arc(0, sg * 17, 4, 0, TAU);
    ctx.fill();
  }

  // head: iron diving-helmet with glowing amber-gold porthole visor slit
  ctx.fillStyle = '#26332f';
  ctx.strokeStyle = '#c99a3a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(6, 0, 10, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 12, 0, 16, '#ffb43c', windup ? 0.8 : 0.5);
  ctx.restore();
  ctx.fillStyle = windup ? '#ffe9a8' : '#ffc24d';
  roundRectPath(ctx, 9, -5, 8, 3, 1.5);
  ctx.fill();
  roundRectPath(ctx, 9, 2, 8, 3, 1.5);
  ctx.fill();

  // oversized right mechanical brass grappling-claw arm
  const armAngle = windup ? -0.75 : 0.28;
  const armLen = windup ? 20 : 26;
  ctx.save();
  ctx.translate(2, 14);
  ctx.rotate(armAngle);
  // upper arm segment
  ctx.strokeStyle = '#3b3a2b';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(armLen, 0);
  ctx.stroke();
  ctx.strokeStyle = '#c99a3a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(armLen, 0);
  ctx.stroke();
  // claw knuckle block
  ctx.translate(armLen, 0);
  ctx.fillStyle = '#7c5a1a';
  ctx.strokeStyle = '#e8b954';
  ctx.lineWidth = 1.6;
  roundRectPath(ctx, -5, -8, 11, 16, 3);
  ctx.fill();
  ctx.stroke();
  // 3 brass prongs
  for (const sg of [-1, 0, 1]) {
    ctx.save();
    ctx.rotate(sg * 0.4);
    ctx.fillStyle = '#e8b954';
    ctx.strokeStyle = '#7c5a1a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(4, -3.4);
    ctx.lineTo(16, -2.2);
    ctx.lineTo(21, 0);
    ctx.lineTo(15, 2.2);
    ctx.lineTo(4, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  if (windup) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, 12, 0, 26, '#ffb43c', 0.8 * windupPulse);
    ctx.restore();
  }
  ctx.restore();

  // windup aim telegraph line
  if (windup) {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#ffc95a';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([16, 12]);
    ctx.lineDashOffset = -t * 80;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(760, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  ctx.restore();
}

function drawStalker(ctx: CanvasRenderingContext2D, a: Ambusher, t: number): void {
  const windup = a.phase === 'windup';
  const glint = 0.6 + 0.4 * Math.sin(t * 21);
  // ground shadow (unrotated)
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ellipse(ctx, 0, 3, 18, 12);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.rotate(a.facingAngle);

  // fluttering cloak hem trails behind
  ctx.fillStyle = '#0f2f33';
  ctx.beginPath();
  ctx.moveTo(-6, -13);
  ctx.lineTo(-24 - Math.sin(t * 6) * 4, -10 + Math.sin(t * 5) * 3);
  ctx.lineTo(-18, -3);
  ctx.lineTo(-28 - Math.sin(t * 7 + 1) * 5, 2 + Math.cos(t * 6) * 3);
  ctx.lineTo(-19, 6);
  ctx.lineTo(-25 - Math.sin(t * 6 + 2) * 3, 12 + Math.sin(t * 5.5) * 2);
  ctx.lineTo(-4, 13);
  ctx.closePath();
  ctx.fill();

  // agile dark teal-slate hooded cloak body
  const cloakG = ctx.createRadialGradient(-3, -4, 2, 0, 0, 22);
  cloakG.addColorStop(0, '#225f63');
  cloakG.addColorStop(0.6, '#163f44');
  cloakG.addColorStop(1, '#0b2226');
  ctx.fillStyle = cloakG;
  ctx.strokeStyle = 'rgba(94,234,212,0.35)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 16, 13, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // pointed hood
  ctx.fillStyle = '#0d292e';
  ctx.strokeStyle = 'rgba(94,234,212,0.4)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(17, 0);
  ctx.lineTo(-2, -11);
  ctx.lineTo(-15, 0);
  ctx.lineTo(-2, 11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // pale glowing sea-jade eyes under the hood
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 11, 0, 12, '#5eead4', 0.7);
  ctx.restore();
  ctx.fillStyle = '#d1fae5';
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(12, sg * 3.4, 2.1, 1.4, sg * 0.35, 0, TAU);
    ctx.fill();
  }

  // long tapered ivory-and-jade hunting spear, drawn back at the right side
  const pull = windup ? -9 : 0;
  const shaftX0 = -20 + pull;
  const shaftX1 = 30 + pull;
  ctx.strokeStyle = '#cdbf9c';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(shaftX0, 11);
  ctx.lineTo(shaftX1, 11);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(46,242,178,0.65)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(shaftX0 + 2, 10.2);
  ctx.lineTo(shaftX1 - 6, 10.2);
  ctx.stroke();
  // spearhead
  ctx.fillStyle = '#d1fae5';
  ctx.strokeStyle = '#2ef2b2';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(shaftX1 + 15, 11);
  ctx.lineTo(shaftX1 + 3, 7.2);
  ctx.lineTo(shaftX1 - 1, 11);
  ctx.lineTo(shaftX1 + 3, 14.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // windup aim telegraph + 4-point star glint at spear tip
  if (windup) {
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([14, 11]);
    ctx.lineDashOffset = -t * 90;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(1050, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // bright 4-point star glint at the spear tip
    const tipX = shaftX1 + 14;
    const tipY = 11;
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, 0, 0, 20, '#a7fff0', 0.85 * glint);
    ctx.rotate(t * 0.8);
    ctx.fillStyle = '#e6fff7';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * TAU;
      const rad = i % 2 === 0 ? 10 * glint : 2.2;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawAmbusher(ctx: CanvasRenderingContext2D, a: Ambusher, t: number, showHitboxes: boolean): void {
  // swirling dark ocean fog-of-war mist banks (stronger while hidden in fog)
  const hidden = 1 - Math.max(0, Math.min(1, a.fogAlpha));
  const seed = a.id.length * 1.7 + a.spawnPos.x * 0.01;
  drawFogBank(ctx, a.spawnPos.x, a.spawnPos.y, t, 0.35 + hidden * 0.65, seed);
  drawFogBank(ctx, a.pos.x, a.pos.y, t, 0.25 + hidden * 0.85, seed + 2.1);

  ctx.save();
  ctx.translate(a.pos.x, a.pos.y);
  ctx.globalAlpha = Math.max(0.08, a.fogAlpha);
  if (a.kind === 'dredger') drawDredger(ctx, a, t);
  else drawStalker(ctx, a, t);
  ctx.restore();

  if (showHitboxes) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,80,110,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(a.pos.x, a.pos.y, a.radius, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
}

/* ----------------------------- Cursor ------------------------------------ */

function drawCursor(ctx: CanvasRenderingContext2D, pos: Vec2, scale: number, tint: string): void {
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.scale(scale, scale);
  ctx.lineJoin = 'miter';
  // angled pointer
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 17);
  ctx.lineTo(4.4, 13);
  ctx.lineTo(7.4, 19.5);
  ctx.lineTo(10, 18.3);
  ctx.lineTo(7.2, 11.9);
  ctx.lineTo(12.5, 11.9);
  ctx.closePath();
  ctx.fillStyle = 'rgba(3,14,15,0.9)';
  ctx.fill();
  ctx.strokeStyle = tint;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = tint;
  ctx.globalAlpha = 0.2;
  ctx.fill();
  ctx.globalAlpha = 1;
  // reticle ticks around the hotspot
  ctx.strokeStyle = tint;
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = 0.8;
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2 + Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(0, -10.5);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/* ----------------------------- Frame ------------------------------------- */

export function renderGameFrame(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  vfx: VfxSystem,
  settings: MouseSettings,
  cursorScreen: Vec2,
  viewportW: number,
  viewportH: number,
  timeSec: number,
): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#030d0f';
  ctx.fillRect(0, 0, viewportW, viewportH);
  ctx.restore();

  const cam = state.camera;
  const sh = cam.shake;
  const ox = sh > 0 ? (Math.random() - 0.5) * sh : 0;
  const oy = sh > 0 ? (Math.random() - 0.5) * sh : 0;
  const tx = viewportW / 2 - cam.x + ox;
  const ty = viewportH / 2 - cam.y + oy;

  ctx.save();
  ctx.translate(tx, ty);
  ctx.lineJoin = 'round';

  drawArena(ctx, state, cam.x - viewportW / 2, cam.y - viewportH / 2, cam.x + viewportW / 2, cam.y + viewportH / 2, timeSec);
  drawFootsteps(ctx, state);
  for (const m of state.moveMarkers) drawMarker(ctx, m);

  const p = state.player;
  const cursorWorld: Vec2 = { x: cursorScreen.x - tx, y: cursorScreen.y - ty };

  if (settings.showRangeIndicators && state.phase !== 'menu') {
    ctx.save();
    ctx.strokeStyle = TEAL;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([2, 8]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.pos.x, p.pos.y);
    ctx.lineTo(cursorWorld.x, cursorWorld.y);
    ctx.stroke();
    ctx.restore();
  }

  // ground telegraphs first
  for (const z of state.executeZones) drawExecuteZone(ctx, z, timeSec);
  for (const pr of state.projectiles) if (pr.kind === 'aoe_ring' || pr.kind === 'beam') drawProjectile(ctx, pr, timeSec);
  for (const e of state.echoes) drawEcho(ctx, e, state, timeSec);
  for (const d of state.dummies) drawDummy(ctx, d, timeSec, settings.showHitboxes);
  for (const a of state.ambushers) drawAmbusher(ctx, a, timeSec, settings.showHitboxes);
  drawChampion(ctx, state, timeSec, settings.showHitboxes);
  drawHarpoons(ctx, state);
  for (const pr of state.projectiles) if (pr.kind !== 'aoe_ring' && pr.kind !== 'beam') drawProjectile(ctx, pr, timeSec);

  if (settings.showHitboxes) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,80,110,0.8)';
    ctx.lineWidth = 1;
    for (const pr of state.projectiles) {
      if (!pr.active || pr.kind === 'beam' || pr.kind === 'aoe_ring') continue;
      ctx.beginPath();
      ctx.arc(pr.pos.x, pr.pos.y, pr.radius, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  vfx.render(ctx);
  ctx.restore();

  // vignette + hit flash
  ctx.save();
  const vg = ctx.createRadialGradient(
    viewportW / 2,
    viewportH / 2,
    Math.min(viewportW, viewportH) * 0.45,
    viewportW / 2,
    viewportH / 2,
    Math.hypot(viewportW, viewportH) * 0.6,
  );
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, viewportW, viewportH);
  if (p.hitFlashTimer > 0) {
    ctx.fillStyle = `rgba(255,40,80,${Math.min(0.3, p.hitFlashTimer)})`;
    ctx.fillRect(0, 0, viewportW, viewportH);
  }
  ctx.restore();

  // cursor — spectral sea-green default; crimson over an alive dummy while R is ready to execute
  const rReady = p.rCooldown <= 0 || p.rResetTimer > 0;
  let hovering = false;
  for (const d of state.dummies) {
    if (!d.alive) continue;
    if (Math.hypot(d.pos.x - cursorWorld.x, d.pos.y - cursorWorld.y) <= d.radius + 6) {
      hovering = true;
      break;
    }
  }
  drawCursor(ctx, cursorScreen, settings.cursorScale, hovering && rReady ? CRIMSON : TEAL);
}
