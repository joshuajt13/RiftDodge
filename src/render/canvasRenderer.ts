/**
 * RiftDodge — full frame renderer (D-012 pirate-harbor mid-lane arena):
 * confined classic-MOBA mid-lane corridor (1600×820) framed by coastal rock
 * cliffs and weathered timber seawalls, top/bottom kelp brush pockets, a
 * central abyssal river ford crossed by a timber-and-cobblestone bridge with a
 * sunken compass tide-rose, west/east harbor turret bastions, brass-trimmed
 * flagstone road, rain puddles, flickering harbor lanterns, drifting mist,
 * original spectral harpooner, D-011 ambushers, VFX and cursor.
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
const RIVER_DEEP = '#031315';
const RIVER_MID = '#083234';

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

/* ----------------------------- Arena geometry ----------------------------- */

interface ArenaGeom {
  /** Top/bottom cliff+seawall strip thickness (~84px at 1600×820). */
  wall: number;
  laneTop: number;
  laneBottom: number;
  cx: number;
  cy: number;
  /** Central river ford half-width (~110px). */
  riverHalf: number;
  riverLeft: number;
  riverRight: number;
  /** Mid-lane bridge/causeway half-height (~168px). */
  bridgeHalf: number;
  bridgeTop: number;
  bridgeBottom: number;
  /** Sunken compass tide-rose radius (~116px). */
  medR: number;
  turretR: number;
  turretLX: number;
  turretRX: number;
  kelpHalf: number;
  kelpTopX: number;
  kelpBottomX: number;
}

function arenaGeom(W: number, H: number): ArenaGeom {
  const wall = Math.max(48, Math.min(108, Math.round((H * 84) / 820)));
  const cx = W / 2;
  const cy = H / 2;
  const riverHalf = Math.max(64, Math.min(170, Math.round((W * 110) / 1600)));
  const bridgeHalf = Math.max(90, Math.min(210, Math.round((H * 168) / 820)));
  const medR = Math.max(64, Math.min(140, Math.round((H * 116) / 820)));
  const turretR = Math.max(30, Math.min(70, Math.round((H * 57) / 820)));
  const turretLX = Math.max(turretR + 12, Math.round((W * 72) / 1600));
  const kelpHalf = Math.max(38, Math.min(84, Math.round((W * 64) / 1600)));
  const kelpOffset = Math.round(W * 0.12);
  return {
    wall,
    laneTop: wall,
    laneBottom: H - wall,
    cx,
    cy,
    riverHalf,
    riverLeft: cx - riverHalf,
    riverRight: cx + riverHalf,
    bridgeHalf,
    bridgeTop: cy - bridgeHalf,
    bridgeBottom: cy + bridgeHalf,
    medR,
    turretR,
    turretLX,
    turretRX: W - turretLX,
    kelpHalf,
    kelpTopX: cx - kelpOffset,
    kelpBottomX: cx + kelpOffset,
  };
}

interface WallLantern {
  x: number;
  y: number;
  kind: 'sea' | 'brass';
  side: 'top' | 'bottom';
}

function wallLanternPositions(W: number, H: number, g: ArenaGeom): WallLantern[] {
  const fracs = [0.105, 0.22, 0.315, 0.685, 0.78, 0.895];
  const topKinds: Array<'brass' | 'sea'> = ['brass', 'sea', 'brass', 'sea', 'brass', 'sea'];
  const botKinds: Array<'sea' | 'brass'> = ['sea', 'brass', 'sea', 'brass', 'sea', 'brass'];
  const out: WallLantern[] = [];
  for (let i = 0; i < fracs.length; i++) {
    out.push({
      x: Math.round(W * fracs[i]),
      y: g.laneTop - 14,
      kind: topKinds[i],
      side: 'top',
    });
  }
  for (let i = 0; i < fracs.length; i++) {
    out.push({
      x: Math.round(W * fracs[i]),
      y: g.laneBottom + 14,
      kind: botKinds[i],
      side: 'bottom',
    });
  }
  return out;
}

function cannonPositions(W: number, H: number, g: ArenaGeom): number[] {
  const fracs = [0.19, 0.27, 0.73, 0.835];
  return fracs
    .map((f) => Math.round(W * f))
    .filter((x) => x > 140 && x < W - 140 && (x < g.riverLeft - 34 || x > g.riverRight + 34));
}

interface TurretBastion {
  x: number;
  y: number;
  r: number;
  tone: 'sea' | 'brass';
  /** Points inward along the mid-lane (+1 for left bastion, -1 for right). */
  dir: number;
}

function turretBastions(W: number, H: number, g: ArenaGeom): TurretBastion[] {
  return [
    { x: g.turretLX, y: g.cy, r: g.turretR, tone: 'sea', dir: 1 },
    { x: g.turretRX, y: g.cy, r: g.turretR, tone: 'brass', dir: -1 },
  ];
}

interface KelpPocket {
  x: number;
  y: number;
  dir: number;
  w: number;
  h: number;
  seed: number;
}

function kelpPockets(g: ArenaGeom): KelpPocket[] {
  return [
    { x: g.kelpTopX, y: g.laneTop + 3, dir: 1, w: g.kelpHalf, h: 66, seed: 1.7 },
    { x: g.kelpBottomX, y: g.laneBottom - 3, dir: -1, w: g.kelpHalf, h: 66, seed: 5.3 },
  ];
}

interface Puddle {
  x: number;
  y: number;
  rx: number;
  ry: number;
  tone: 'sea' | 'brass';
}

function puddlesFor(W: number, H: number, g: ArenaGeom): Puddle[] {
  const lanterns = wallLanternPositions(W, H, g);
  const out: Puddle[] = [];
  for (let i = 0; i < 80 && out.length < 18; i++) {
    const x = 96 + hash(i * 67.3 + 11) * (W - 192);
    const y = g.laneTop + 44 + hash(i * 29.9 + 7) * (g.laneBottom - g.laneTop - 88);
    // keep puddles off the river, turret bastions and kelp pockets
    if (x > g.riverLeft - 26 && x < g.riverRight + 26) continue;
    if (Math.hypot(x - g.turretLX, y - g.cy) < g.turretR + 40) continue;
    if (Math.hypot(x - g.turretRX, y - g.cy) < g.turretR + 40) continue;
    if (Math.hypot(x - g.kelpTopX, y - (g.laneTop + 24)) < g.kelpHalf + 32) continue;
    if (Math.hypot(x - g.kelpBottomX, y - (g.laneBottom - 24)) < g.kelpHalf + 32) continue;
    let best = Infinity;
    let tone: 'sea' | 'brass' = 'sea';
    for (const l of lanterns) {
      const d = Math.hypot(l.x - x, l.y - y);
      if (d < best) {
        best = d;
        tone = l.kind;
      }
    }
    out.push({
      x,
      y,
      rx: 22 + hash(i * 11.1 + 3) * 36,
      ry: 8 + hash(i * 5.7 + 9) * 12,
      tone,
    });
  }
  return out;
}

/* ----------------------------- Static harbor cache ------------------------ */

let floorCache: { canvas: HTMLCanvasElement; w: number; h: number } | null = null;

function drawRockChunk(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rw: number,
  rh: number,
  seed: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  const n = 8;
  ctx.beginPath();
  for (let j = 0; j < n; j++) {
    const a = (j / n) * TAU;
    const r = 0.8 + hash(seed * 3.7 + j * 7.1) * 0.32;
    const px = Math.cos(a) * rw * r;
    const py = Math.sin(a) * rh * r;
    if (j === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const rg = ctx.createLinearGradient(-rw * 0.5, -rh, rw * 0.55, rh);
  rg.addColorStop(0, '#1d3230');
  rg.addColorStop(0.5, '#112322');
  rg.addColorStop(1, '#071011');
  ctx.fillStyle = rg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(2,7,8,0.78)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // faceted wet highlight
  ctx.fillStyle = 'rgba(80,125,110,0.16)';
  ctx.beginPath();
  ctx.moveTo(-rw * 0.5, -rh * 0.28);
  ctx.lineTo(-rw * 0.12, -rh * 0.82);
  ctx.lineTo(rw * 0.25, -rh * 0.3);
  ctx.lineTo(-rw * 0.14, rh * 0.06);
  ctx.closePath();
  ctx.fill();
  // dark fissure
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-rw * 0.1, -rh * 0.5);
  ctx.lineTo(rw * 0.1, -rh * 0.05);
  ctx.lineTo(rw * 0.02, rh * 0.5);
  ctx.stroke();
  // sea-moss fleck
  if (hash(seed * 13.1) > 0.48) {
    ctx.fillStyle = 'rgba(30,110,80,0.25)';
    ellipse(ctx, -rw * 0.2, rh * 0.28, rw * 0.34, rh * 0.2);
    ctx.fill();
  }
  ctx.restore();
}

function drawTimberBeams(ctx: CanvasRenderingContext2D, W: number, wall: number, seed: number): void {
  const tones = ['#2b2118', '#34281d', '#251c14', '#3a2c20', '#2f241a'];
  for (let row = 0; row < 2; row++) {
    const y0 = row === 0 ? -Math.max(36, wall * 0.44) : -Math.max(19, wall * 0.24);
    const bh = Math.max(12, wall * 0.16);
    let x = -10;
    let idx = 0;
    while (x < W + 10) {
      const bw = 72 + hash(idx * 31.3 + row * 17.3 + seed) * 58;
      const h1 = hash(idx * 7.1 + row * 23.7 + seed);
      ctx.fillStyle = tones[Math.floor(h1 * tones.length)];
      roundRectPath(ctx, x, y0, bw - 3, bh, 3);
      ctx.fill();
      // weathered top edge highlight / bottom shadow
      ctx.fillStyle = 'rgba(190,150,100,0.10)';
      ctx.fillRect(x + 2, y0 + 1.2, bw - 7, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.36)';
      ctx.fillRect(x + 2, y0 + bh - 3, bw - 7, 2);
      // wood grain
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const gy = y0 + 3 + ((k + 0.5) / 3) * (bh - 6) + (hash(idx * 13 + k * 7 + seed) - 0.5) * 2;
        ctx.moveTo(x + 3, gy);
        ctx.lineTo(x + bw - 6, gy + (hash(idx * 5 + k + seed) - 0.5) * 2);
      }
      ctx.stroke();
      // iron bolts + occasional brass washer
      for (const bx of [x + 8, x + bw - 11]) {
        ctx.fillStyle = 'rgba(8,14,15,0.85)';
        ctx.beginPath();
        ctx.arc(bx, y0 + bh / 2, 2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = h1 > 0.62 ? 'rgba(232,185,84,0.55)' : 'rgba(140,170,155,0.25)';
        ctx.beginPath();
        ctx.arc(bx - 0.5, y0 + bh / 2 - 0.5, 0.9, 0, TAU);
        ctx.fill();
      }
      x += bw;
      idx++;
    }
  }
}

function drawTimberPiling(
  ctx: CanvasRenderingContext2D,
  x: number,
  yTop: number,
  w: number,
  len: number,
  seed: number,
): void {
  ctx.save();
  ctx.translate(x, yTop);
  // cast shadow on wet stone
  ctx.fillStyle = 'rgba(0,0,0,0.36)';
  ellipse(ctx, 2.5, len + 5.5, w * 0.95, 5.2);
  ctx.fill();
  const pg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  pg.addColorStop(0, '#241a12');
  pg.addColorStop(0.35, '#5a422b');
  pg.addColorStop(0.65, '#3d2c1c');
  pg.addColorStop(1, '#1a120c');
  ctx.fillStyle = pg;
  roundRectPath(ctx, -w / 2, 0, w, len, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(3,8,9,0.82)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // vertical wood grain
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const gx = -w * 0.28 + (k / 2) * w * 0.55;
    ctx.moveTo(gx, 4);
    ctx.lineTo(gx + (hash(seed * 3.1 + k) - 0.5) * 2.2, len - 5);
  }
  ctx.stroke();
  // weathered top cap
  ctx.fillStyle = '#6a4f33';
  ellipse(ctx, 0, 2, w * 0.5, 3.2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(3,8,9,0.7)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  // iron band + brass studs near the foot
  ctx.fillStyle = '#0e1a1b';
  ctx.fillRect(-w / 2 - 1, len - 14, w + 2, 5);
  ctx.fillStyle = 'rgba(232,185,84,0.55)';
  ctx.fillRect(-w / 2 + 1, len - 12.5, w - 2, 1.4);
  ctx.fillStyle = 'rgba(232,185,84,0.7)';
  for (const sx of [-w * 0.2, w * 0.2]) {
    ctx.beginPath();
    ctx.arc(sx, len - 11.5, 1.4, 0, TAU);
    ctx.fill();
  }
  // rope lashing
  ctx.strokeStyle = 'rgba(170,140,94,0.75)';
  ctx.lineWidth = 2;
  for (let t = 0; t < 2; t++) {
    const ly = len - 27 - t * 4;
    ctx.beginPath();
    ctx.moveTo(-w / 2, ly);
    ctx.lineTo(w / 2, ly + 1.5);
    ctx.stroke();
  }
  // wet sea-green sheen
  ctx.fillStyle = 'rgba(46,242,178,0.08)';
  ctx.fillRect(-w / 2 + 2, 5, 2, len - 12);
  ctx.restore();
}

function drawMooringRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number): void {
  ctx.save();
  ctx.translate(x, y);
  // iron mount plate
  ctx.fillStyle = '#0b1617';
  ctx.beginPath();
  ctx.arc(0, -r * 0.6, r * 0.55, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(130,165,150,0.32)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // heavy iron ring
  ctx.strokeStyle = '#0a1314';
  ctx.lineWidth = r * 0.45;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(130,180,162,0.36)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, r + r * 0.12, Math.PI * 0.1, Math.PI * 0.62);
  ctx.stroke();
  // rust bloom
  if (hash(seed * 5.3) > 0.42) {
    ctx.strokeStyle = 'rgba(150,95,55,0.38)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI * 0.72, Math.PI * 1.32);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRopeCoil(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((hash(seed * 7.1) - 0.5) * 0.7);
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ellipse(ctx, 2, 2.5, r * 1.12, r * 0.66);
  ctx.fill();
  const cols = ['rgba(186,158,112,0.78)', 'rgba(150,122,82,0.74)', 'rgba(112,88,56,0.7)'];
  for (let k = 0; k < 3; k++) {
    ctx.strokeStyle = cols[k];
    ctx.lineWidth = 2.4 - k * 0.3;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * (1 - k * 0.16), r * (0.6 - k * 0.09), 0.25 + k * 0.08, 0, TAU);
    ctx.stroke();
    // twisted-strand ticks
    ctx.strokeStyle = 'rgba(60,44,26,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * (1 - k * 0.16), r * (0.6 - k * 0.09), 0.25 + k * 0.08, 0.3, 1.5);
    ctx.stroke();
  }
  // loose rope tail
  ctx.strokeStyle = 'rgba(170,140,94,0.68)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(r * 0.75, r * 0.18);
  ctx.quadraticCurveTo(r * 1.35, r * 0.4, r * 1.2, r * 0.75);
  ctx.stroke();
  ctx.restore();
}

function drawCannonEmbrasure(ctx: CanvasRenderingContext2D, x: number, y: number, seed: number): void {
  ctx.save();
  ctx.translate(x, y);
  // dark recessed embrasure in the stone/timber
  ctx.fillStyle = '#020707';
  roundRectPath(ctx, -23, -22, 46, 34, 9);
  ctx.fill();
  ctx.strokeStyle = '#1d3130';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // stone arch blocks around embrasure
  ctx.fillStyle = 'rgba(28,52,48,0.75)';
  for (let i = -2; i <= 2; i++) {
    ctx.fillRect(i * 10 - 4, -28, 8, 6);
  }
  ctx.fillStyle = 'rgba(167,243,208,0.12)';
  ctx.fillRect(-21, -23.5, 42, 1.5);
  // weathered cannon barrel protruding into the lane
  const bg = ctx.createLinearGradient(-9, 0, 9, 0);
  bg.addColorStop(0, '#081011');
  bg.addColorStop(0.42, '#35514d');
  bg.addColorStop(0.72, '#172b2b');
  bg.addColorStop(1, '#060d0e');
  ctx.fillStyle = bg;
  roundRectPath(ctx, -8, -6, 16, 24, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.82)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // brass muzzle band
  ctx.fillStyle = 'rgba(232,185,84,0.62)';
  roundRectPath(ctx, -9, 10, 18, 4, 2);
  ctx.fill();
  // muzzle opening
  ctx.fillStyle = '#020606';
  ellipse(ctx, 0, 17, 6.4, 3.1);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,210,195,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // barrel highlight + brass rivets
  ctx.strokeStyle = 'rgba(180,230,210,0.2)';
  ctx.beginPath();
  ctx.moveTo(-4, -2);
  ctx.lineTo(-4, 8);
  ctx.stroke();
  ctx.fillStyle = 'rgba(232,185,84,0.55)';
  for (const rx of [-17, 17]) {
    ctx.beginPath();
    ctx.arc(rx, -8 + (hash(seed * 3.3) - 0.5) * 2, 1.6, 0, TAU);
    ctx.fill();
  }
  // small chain hook
  ctx.strokeStyle = 'rgba(140,175,160,0.28)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(-15, 2, 4.5, 0.2, 1.7);
  ctx.stroke();
  ctx.restore();
}

function drawWallStrip(
  ctx: CanvasRenderingContext2D,
  W: number,
  g: ArenaGeom,
  side: 'top' | 'bottom',
  lanternXs: number[],
  cannonXs: number[],
): void {
  const wall = g.wall;
  const laneEdge = side === 'top' ? g.laneTop : g.laneBottom;
  const dir = side === 'top' ? 1 : -1;
  const wy0 = side === 'top' ? 0 : g.laneBottom - 12;
  const clipH = wall + 12;
  ctx.save();
  // skip the central river channel so the ford runs top-to-bottom
  ctx.beginPath();
  ctx.rect(0, wy0, g.riverLeft, clipH);
  ctx.rect(g.riverRight, wy0, W - g.riverRight, clipH);
  ctx.clip();
  // local coords: y=-wall at outer map edge, y=0 at lane edge, +y into lane
  ctx.translate(0, laneEdge);
  ctx.scale(1, dir);

  // base coastal rock mass
  const baseG = ctx.createLinearGradient(0, -wall, 0, 2);
  baseG.addColorStop(0, '#050c0e');
  baseG.addColorStop(0.45, '#0c1a1c');
  baseG.addColorStop(0.82, '#142728');
  baseG.addColorStop(1, '#0a1517');
  ctx.fillStyle = baseG;
  ctx.fillRect(0, -wall - 2, W, wall + 18);

  // layered craggy strata
  const layerCols = [
    'rgba(20,40,38,0.55)',
    'rgba(12,26,28,0.65)',
    'rgba(24,46,43,0.45)',
    'rgba(7,17,19,0.7)',
  ];
  for (let layer = 0; layer < 4; layer++) {
    const baseY = -wall + 12 + layer * ((wall - 16) / 4);
    const amp = 4 + layer * 1.5;
    ctx.beginPath();
    let first = true;
    for (let x = -10; x <= W + 10; x += 34) {
      const y =
        baseY +
        Math.sin(x * 0.019 + layer * 2.3 + (side === 'top' ? 0 : 1.7)) * amp +
        (hash(x * 0.131 + layer * 37.3 + (side === 'top' ? 0 : 11)) * 2 - 1) * 4;
      if (first) {
        ctx.moveTo(x, y);
        first = false;
      } else ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 10, 14);
    ctx.lineTo(-10, 14);
    ctx.closePath();
    ctx.fillStyle = layerCols[layer];
    ctx.fill();
    ctx.strokeStyle = layer % 2 === 0 ? 'rgba(84,136,120,0.13)' : 'rgba(0,0,0,0.36)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // deep fissures in the cliff face
  for (let i = 0; i < 28; i++) {
    const fx = hash(i * 43.7 + (side === 'top' ? 4 : 9)) * W;
    const fy = -wall + 6 + hash(i * 19.1 + 2) * (wall - 20);
    const fl = 10 + hash(i * 7.3 + 5) * 22;
    ctx.strokeStyle = 'rgba(2,7,8,0.55)';
    ctx.lineWidth = 1 + hash(i * 3.1) * 0.8;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + (hash(i * 11.7) - 0.5) * 10, fy + fl * 0.5);
    ctx.lineTo(fx + (hash(i * 5.3) - 0.5) * 16, fy + fl);
    ctx.stroke();
  }

  // barnacle / sea-moss patches on the rock
  for (let i = 0; i < 20; i++) {
    const mx = hash(i * 61.3 + (side === 'top' ? 1 : 5)) * W;
    const my = -wall * 0.35 - hash(i * 27.7 + 8) * wall * 0.5;
    const rr = 10 + hash(i * 9.1 + 3) * 16;
    ctx.fillStyle = `rgba(26,96,72,${0.16 + hash(i * 4.7) * 0.16})`;
    ellipse(ctx, mx, my, rr, rr * 0.5);
    ctx.fill();
  }

  // craggy rock outcrops along the inner lip
  const rockCount = Math.ceil(W / 92) + 1;
  for (let i = 0; i < rockCount; i++) {
    const rx = (i / Math.max(1, rockCount - 1)) * W + (hash(i * 31.1 + (side === 'top' ? 3 : 13)) - 0.5) * 40;
    const rw = 28 + hash(i * 7.7 + 2) * 30;
    const rh = 15 + hash(i * 3.9 + 6) * 12;
    const ry = -wall * 0.18 + hash(i * 5.1 + 1) * 10 - 4;
    drawRockChunk(ctx, rx, ry, rw, rh, i + (side === 'top' ? 0 : 100));
  }

  // weathered timber seawall bulwark (two horizontal beam courses)
  drawTimberBeams(ctx, W, wall, side === 'top' ? 0 : 37);

  // vertical timber pilings with iron bands + rope lashings
  const pilXs: number[] = [];
  const step = 104;
  for (let i = 0, x = 54; x < W - 20; x += step, i++) {
    const px = x + (hash(i * 17.3 + (side === 'top' ? 2 : 8)) - 0.5) * 34;
    if (px > g.riverLeft - 26 && px < g.riverRight + 26) continue;
    if (lanternXs.some((lx) => Math.abs(lx - px) < 30)) continue;
    if (cannonXs.some((cx) => Math.abs(cx - px) < 46)) continue;
    pilXs.push(px);
    const pw = 13 + hash(i * 9.1) * 4;
    const plen = 40 + hash(i * 4.3) * 5;
    drawTimberPiling(ctx, px, -34, pw, plen, i + (side === 'top' ? 0 : 50));
  }

  // iron mooring rings bolted to pilings / wall front
  for (let i = 0; i < pilXs.length; i += 2) {
    drawMooringRing(ctx, pilXs[i], -13, 7.5 + hash(i * 3.7) * 2.2, i + (side === 'top' ? 0 : 17));
  }
  // coiled ship ropes tucked on the inner lip
  for (let i = 1; i < pilXs.length; i += 3) {
    drawRopeCoil(ctx, pilXs[i] + 18, 0, 11 + hash(i * 2.1) * 3, i + (side === 'top' ? 0 : 29));
  }

  // cannon embrasures aimed along the lane
  for (const cx of cannonXs) {
    drawCannonEmbrasure(ctx, cx, -14, cx * 0.1 + (side === 'top' ? 0 : 3));
  }

  // a few foreground boulders breaking up the seawall line
  for (let i = 0; i < 4; i++) {
    const bx = 140 + hash(i * 51.7 + (side === 'top' ? 5 : 15)) * (W - 280);
    if (bx > g.riverLeft - 46 && bx < g.riverRight + 46) continue;
    if (lanternXs.some((lx) => Math.abs(lx - bx) < 34)) continue;
    if (cannonXs.some((cx) => Math.abs(cx - bx) < 44)) continue;
    drawRockChunk(ctx, bx, -8, 22 + hash(i * 8.3) * 14, 12 + hash(i * 4.1) * 6, 300 + i + (side === 'top' ? 0 : 40));
  }

  // brass trim hairline along the seawall lip
  ctx.strokeStyle = 'rgba(232,185,84,0.18)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.lineTo(W, -2);
  ctx.stroke();
  ctx.restore();
}

function drawWallLanternFixture(ctx: CanvasRenderingContext2D, l: WallLantern): void {
  const dir = l.side === 'top' ? 1 : -1; // into the lane
  ctx.save();
  ctx.translate(l.x, l.y);
  // soft wall shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ellipse(ctx, 2, dir * 4, 15, 9);
  ctx.fill();
  // weathered timber mount block
  ctx.fillStyle = '#20160f';
  roundRectPath(ctx, -10, -9, 20, 18, 4);
  ctx.fill();
  ctx.strokeStyle = '#050b0c';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // iron bracket plate + brass collar
  ctx.fillStyle = '#0d1718';
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, TAU);
  ctx.stroke();
  // dark glass housing (flame/glow animated per-frame)
  ctx.fillStyle = '#0b1c1c';
  ctx.beginPath();
  ctx.arc(0, 0, 6.5, 0, TAU);
  ctx.fill();
  // brass cage bars
  ctx.strokeStyle = 'rgba(232,185,84,0.72)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.lineTo(6, 0);
  ctx.moveTo(0, -6);
  ctx.lineTo(0, 6);
  ctx.stroke();
  // pointed hood cap facing away from the lane
  ctx.fillStyle = '#1a2c2d';
  ctx.beginPath();
  ctx.moveTo(-9, -dir * 5);
  ctx.lineTo(0, -dir * 13);
  ctx.lineTo(9, -dir * 5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.6)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  // small hanging chain link
  ctx.strokeStyle = 'rgba(160,195,180,0.32)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, dir * 10, 2.2, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawLaneFlags(ctx: CanvasRenderingContext2D, W: number, H: number, g: ArenaGeom): void {
  // base wet dark coastal stone
  const base = ctx.createLinearGradient(0, g.laneTop, 0, g.laneBottom);
  base.addColorStop(0, '#0a1618');
  base.addColorStop(0.5, '#102123');
  base.addColorStop(1, '#091415');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  // central lane lift
  const lift = ctx.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, Math.max(W, H) * 0.55);
  lift.addColorStop(0, 'rgba(36,86,74,0.2)');
  lift.addColorStop(1, 'rgba(6,14,16,0)');
  ctx.fillStyle = lift;
  ctx.fillRect(0, 0, W, H);

  // large cracked dark flagstones across the mid-lane corridor
  const slabW = 70;
  const slabH = 44;
  const gap = 5;
  const rowH = slabH + gap;
  const tones = ['#15292a', '#102122', '#182e2d', '#0d1c1e', '#1a302f', '#122526'];
  for (let row = 0; row * rowH < H + rowH; row++) {
    const cy = g.laneTop - 4 + row * rowH;
    if (cy > g.laneBottom + slabH) break;
    const offset = row % 2 === 0 ? 0 : (slabW + gap) / 2;
    for (let col = -1; col * (slabW + gap) < W + slabW; col++) {
      const cx = col * (slabW + gap) + offset - 24;
      const h1 = hash(col * 53.1 + row * 197.3);
      const h2 = hash(col * 17.7 + row * 91.1 + 3.3);
      ctx.fillStyle = tones[Math.floor(h1 * tones.length)];
      roundRectPath(ctx, cx, cy, slabW, slabH, 7);
      ctx.fill();
      ctx.strokeStyle = h2 > 0.5 ? 'rgba(167,243,208,0.055)' : 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // jagged crack on weathered slabs
      if (h2 > 0.62) {
        const sx = cx + slabW * (0.22 + hash(col * 7.3 + row * 13.1) * 0.5);
        const sy = cy + 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.38)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (h1 - 0.5) * 14, sy + slabH * 0.36);
        ctx.lineTo(sx + (h2 - 0.5) * 20, sy + slabH * 0.58);
        ctx.lineTo(sx + (h1 - 0.5) * 10, sy + slabH * 0.82);
        ctx.stroke();
      }
      // sea-moss growing in damp joints
      if (h2 > 0.8) {
        ctx.fillStyle = `rgba(28,104,78,${0.15 + h1 * 0.15})`;
        ellipse(ctx, cx + slabW * 0.5 + (h1 - 0.5) * 14, cy + slabH * 0.6 + (h2 - 0.5) * 6, 12 + h1 * 11, 5 + h2 * 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(52,150,104,0.32)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        const bx = cx + slabW * 0.5;
        const by = cy + slabH * 0.62;
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + 6, by + 9, bx + 2 + h1 * 6, by + 17 + h2 * 6);
        ctx.stroke();
      }
    }
  }

  // subtle sea-moss wash along the lane edges near the cliff bases
  for (let i = 0; i < 26; i++) {
    const mx = hash(i * 47.3 + 1) * W;
    const edgeTop = i % 2 === 0;
    const my = edgeTop ? g.laneTop + 10 + hash(i * 13.1) * 22 : g.laneBottom - 10 - hash(i * 13.1) * 22;
    const rr = 28 + hash(i * 13 + 2) * 46;
    ctx.fillStyle = `rgba(22,88,66,${0.08 + hash(i * 7 + 4) * 0.1})`;
    ellipse(ctx, mx, my, rr, rr * 0.34);
    ctx.fill();
  }
}

function drawLaneEdgesAndBorders(ctx: CanvasRenderingContext2D, W: number, g: ArenaGeom): void {
  const laneH = g.laneBottom - g.laneTop;

  // cliff/seawall cast shadows onto the lane surface
  const topSh = ctx.createLinearGradient(0, g.laneTop, 0, g.laneTop + 26);
  topSh.addColorStop(0, 'rgba(0,0,0,0.5)');
  topSh.addColorStop(0.55, 'rgba(0,0,0,0.16)');
  topSh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topSh;
  ctx.fillRect(0, g.laneTop, W, 26);
  const botSh = ctx.createLinearGradient(0, g.laneBottom - 26, 0, g.laneBottom);
  botSh.addColorStop(0, 'rgba(0,0,0,0)');
  botSh.addColorStop(0.45, 'rgba(0,0,0,0.16)');
  botSh.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = botSh;
  ctx.fillRect(0, g.laneBottom - 26, W, 26);

  // brass-trimmed lane borders running the length of the corridor
  for (const top of [true, false]) {
    const by = top ? g.laneTop + 13 : g.laneBottom - 13;
    ctx.fillStyle = 'rgba(5,12,13,0.78)';
    ctx.fillRect(0, by - 6, W, 12);
    const bg = ctx.createLinearGradient(0, by - 2, 0, by + 2);
    bg.addColorStop(0, 'rgba(232,185,84,0.16)');
    bg.addColorStop(0.5, 'rgba(232,185,84,0.58)');
    bg.addColorStop(1, 'rgba(120,88,32,0.45)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, by - 2, W, 4);
    // brass rivets
    ctx.fillStyle = 'rgba(255,225,160,0.55)';
    for (let x = 14; x < W; x += 46) {
      ctx.beginPath();
      ctx.arc(x, by, 1.7, 0, TAU);
      ctx.fill();
    }
    // sea-green patina hairline
    ctx.strokeStyle = 'rgba(46,242,178,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, by + 3.6);
    ctx.lineTo(W, by + 3.6);
    ctx.stroke();
  }
  // faint wet sheen strip down the lane centerline (minus bridge center)
  const sheen = ctx.createLinearGradient(0, g.cy - laneH * 0.32, 0, g.cy + laneH * 0.32);
  sheen.addColorStop(0, 'rgba(167,243,208,0)');
  sheen.addColorStop(0.5, 'rgba(46,242,178,0.035)');
  sheen.addColorStop(1, 'rgba(167,243,208,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, g.laneTop + 30, W, laneH - 60);
}

function drawPuddlesStatic(ctx: CanvasRenderingContext2D, W: number, H: number, g: ArenaGeom): void {
  for (const pd of puddlesFor(W, H, g)) {
    ctx.save();
    ctx.translate(pd.x, pd.y);
    const col = pd.tone === 'sea' ? '46,242,178' : '232,185,84';
    const pg = ctx.createRadialGradient(0, 0, 2, 0, 0, pd.rx);
    pg.addColorStop(0, 'rgba(11,46,46,0.88)');
    pg.addColorStop(0.58, 'rgba(5,24,27,0.76)');
    pg.addColorStop(1, 'rgba(3,14,16,0.12)');
    ctx.fillStyle = pg;
    ellipse(ctx, 0, 0, pd.rx, pd.ry);
    ctx.fill();
    ctx.strokeStyle = `rgba(${col},0.16)`;
    ctx.lineWidth = 1.2;
    ellipse(ctx, 0, 0, pd.rx, pd.ry);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(167,243,208,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(-pd.rx * 0.12, -0.5, pd.rx * 0.55, pd.ry * 0.42, 0, 0.2, Math.PI * 1.4);
    ctx.stroke();
    ctx.restore();
  }
}

function drawMedallionStatic(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  // sunken stone compass disc
  const dg = ctx.createRadialGradient(0, 0, R * 0.14, 0, 0, R);
  dg.addColorStop(0, '#143230');
  dg.addColorStop(0.7, '#0b2020');
  dg.addColorStop(1, '#071415');
  ctx.fillStyle = dg;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = R * 0.054;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.stroke();
  // harbor-brass ring
  ctx.strokeStyle = 'rgba(232,185,84,0.55)';
  ctx.lineWidth = Math.max(2, R * 0.024);
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.945, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(46,242,178,0.25)';
  ctx.lineWidth = Math.max(1, R * 0.01);
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.8, 0, TAU);
  ctx.stroke();
  // compass tick marks
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * TAU;
    const inner = i % 4 === 0 ? R * 0.81 : R * 0.865;
    ctx.strokeStyle = i % 4 === 0 ? 'rgba(232,185,84,0.45)' : 'rgba(167,243,208,0.22)';
    ctx.lineWidth = i % 4 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * R * 0.935, Math.sin(a) * R * 0.935);
    ctx.stroke();
  }
  // eight-point tide-rose
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - Math.PI / 2;
    const len = i % 2 === 0 ? R * 0.85 : R * 0.515;
    const wdt = i % 2 === 0 ? R * 0.15 : R * 0.1;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(wdt * 0.5, -R * 0.12);
    ctx.lineTo(0, 0);
    ctx.lineTo(-wdt * 0.5, -R * 0.12);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(46,242,178,0.17)' : 'rgba(232,185,84,0.12)';
    ctx.fill();
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(94,234,212,0.32)' : 'rgba(232,185,84,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }
  // weathered carved arc marks
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.4;
    ctx.beginPath();
    ctx.arc(0, 0, R * (0.34 + i * 0.11), a, a + 0.55);
    ctx.stroke();
  }
  // central gem socket
  ctx.fillStyle = '#0a2221';
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.2, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.65)';
  ctx.lineWidth = Math.max(1.6, R * 0.017);
  ctx.stroke();
  const gg = ctx.createRadialGradient(0, 0, 1, 0, 0, R * 0.12);
  gg.addColorStop(0, 'rgba(230,255,247,0.85)');
  gg.addColorStop(0.35, 'rgba(46,242,178,0.55)');
  gg.addColorStop(1, 'rgba(5,150,105,0)');
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.12, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawRiverBanks(ctx: CanvasRenderingContext2D, W: number, H: number, g: ArenaGeom): void {
  const bankW = 14;
  for (const side of [-1, 1]) {
    const bx0 = side === -1 ? g.riverLeft - bankW : g.riverRight;
    const bg = ctx.createLinearGradient(bx0, 0, bx0 + bankW, 0);
    if (side === -1) {
      bg.addColorStop(0, '#0d1b1c');
      bg.addColorStop(0.55, '#1a2e2d');
      bg.addColorStop(1, '#0a1517');
    } else {
      bg.addColorStop(0, '#0a1517');
      bg.addColorStop(0.45, '#1a2e2d');
      bg.addColorStop(1, '#0d1b1c');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(bx0, 0, bankW, H);
    // stone block courses
    for (let row = 0, y = 0; row * 42 < H; row++, y = row * 42) {
      const h1 = hash(row * 29.3 + (side === -1 ? 3 : 11));
      const shade = `rgba(0,0,0,${0.18 + h1 * 0.2})`;
      ctx.fillStyle = shade;
      ctx.fillRect(bx0, y + 39, bankW, 3);
      ctx.strokeStyle = 'rgba(3,8,9,0.6)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      const jx = bx0 + (row % 2 === 0 ? 5 : 9.5);
      ctx.moveTo(jx, y);
      ctx.lineTo(jx, y + 40);
      ctx.stroke();
      if (h1 > 0.64) {
        ctx.fillStyle = `rgba(30,104,76,${0.2 + h1 * 0.2})`;
        ellipse(ctx, bx0 + 3 + h1 * 8, y + 16, 4.5, 6);
        ctx.fill();
      }
      if (h1 > 0.55) {
        ctx.fillStyle = 'rgba(167,243,208,0.1)';
        ctx.fillRect(bx0 + 2, y + 3, bankW - 4, 1.4);
      }
    }
    // inner stone/brass lip that overlaps the water edge
    const lipX = side === -1 ? g.riverLeft : g.riverRight - 3;
    ctx.fillStyle = 'rgba(4,10,11,0.95)';
    ctx.fillRect(lipX, 0, 3, H);
    ctx.fillStyle = 'rgba(232,185,84,0.28)';
    ctx.fillRect(side === -1 ? g.riverLeft + 1 : g.riverRight - 2, 0, 1, H);
    // moss/wet wash on outer bank edge
    ctx.fillStyle = 'rgba(20,72,54,0.25)';
    ctx.fillRect(side === -1 ? bx0 : bx0 + bankW - 3, 0, 3, H);
  }
  // timber fender posts + mooring rings spaced along the banks
  for (let i = 0; i < 6; i++) {
    const y = 66 + i * ((H - 132) / 5);
    if (y > g.bridgeTop - 16 && y < g.bridgeBottom + 16) continue;
    for (const side of [-1, 1]) {
      const x = side === -1 ? g.riverLeft - 9 : g.riverRight + 9;
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ellipse(ctx, x + 1.5, y + 4, 7, 4);
      ctx.fill();
      ctx.fillStyle = '#2b2118';
      roundRectPath(ctx, x - 4, y - 10, 8, 20, 2.5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(3,8,9,0.8)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.fillStyle = 'rgba(232,185,84,0.5)';
      ctx.fillRect(x - 4, y - 2, 8, 1.6);
      if (i % 2 === 0) drawMooringRing(ctx, x, y + 2, 4.5, i + (side === -1 ? 0 : 9));
    }
  }
}

function drawBridgeStatic(ctx: CanvasRenderingContext2D, W: number, H: number, g: ArenaGeom): void {
  const abX0 = g.riverLeft - 32;
  const abX1 = g.riverRight + 32;
  const deckW = abX1 - abX0;
  const bridgeH = g.bridgeHalf * 2;

  // bridge shadow cast onto the flowing river above/below
  const shTop = ctx.createLinearGradient(0, g.bridgeTop - 30, 0, g.bridgeTop);
  shTop.addColorStop(0, 'rgba(0,0,0,0)');
  shTop.addColorStop(1, 'rgba(0,0,0,0.44)');
  ctx.fillStyle = shTop;
  ctx.fillRect(g.riverLeft, g.bridgeTop - 30, g.riverHalf * 2, 30);
  const shBot = ctx.createLinearGradient(0, g.bridgeBottom, 0, g.bridgeBottom + 30);
  shBot.addColorStop(0, 'rgba(0,0,0,0.44)');
  shBot.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shBot;
  ctx.fillRect(g.riverLeft, g.bridgeBottom, g.riverHalf * 2, 30);

  // dark weathered under-structure rim
  ctx.fillStyle = '#040b0c';
  roundRectPath(ctx, abX0 - 5, g.bridgeTop - 5, deckW + 10, bridgeH + 10, 14);
  ctx.fill();
  // soft drop shadow on stone approaches
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRectPath(ctx, abX0 - 3, g.bridgeTop + 3, deckW + 6, bridgeH + 4, 12);
  ctx.fill();

  // timber plank deck spanning the river
  ctx.fillStyle = '#211811';
  roundRectPath(ctx, abX0, g.bridgeTop, deckW, bridgeH, 10);
  ctx.fill();
  ctx.save();
  roundRectPath(ctx, abX0, g.bridgeTop, deckW, bridgeH, 10);
  ctx.clip();
  const boardW = 24;
  const woodTones = ['#2b2118', '#33271c', '#241b13', '#382b1f', '#2f241a', '#211810'];
  for (let x = abX0, idx = 0; x < abX1; x += boardW, idx++) {
    const h1 = hash(idx * 29.3 + 5.1);
    ctx.fillStyle = woodTones[Math.floor(h1 * woodTones.length)];
    ctx.fillRect(x, g.bridgeTop, boardW - 1.5, bridgeH);
    // longitudinal wood grain
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const gx = x + 4 + k * 6 + (hash(idx * 13 + k * 7) - 0.5) * 2;
      ctx.moveTo(gx, g.bridgeTop + 4);
      ctx.lineTo(gx + (hash(idx * 7 + k) - 0.5) * 3, g.bridgeBottom - 4);
    }
    ctx.stroke();
    // dark plank seam
    ctx.fillStyle = 'rgba(3,8,9,0.72)';
    ctx.fillRect(x + boardW - 1.5, g.bridgeTop, 1.5, bridgeH);
    // brass/iron nails near the rail edges
    ctx.fillStyle = 'rgba(232,185,84,0.48)';
    for (const ny of [g.bridgeTop + 15, g.bridgeBottom - 15]) {
      ctx.beginPath();
      ctx.arc(x + boardW * 0.45, ny, 1.6, 0, TAU);
      ctx.fill();
    }
  }
  // wet sheen across the bridge deck
  const sheen = ctx.createLinearGradient(0, g.bridgeTop, 0, g.bridgeBottom);
  sheen.addColorStop(0, 'rgba(167,243,208,0.05)');
  sheen.addColorStop(0.5, 'rgba(46,242,178,0.08)');
  sheen.addColorStop(1, 'rgba(4,12,14,0.25)');
  ctx.fillStyle = sheen;
  ctx.fillRect(abX0, g.bridgeTop, deckW, bridgeH);
  ctx.restore();

  // central cobblestone causeway plaza holding the tide-rose
  const plazaR = g.medR + 24;
  ctx.save();
  ctx.beginPath();
  ctx.arc(g.cx, g.cy, plazaR, 0, TAU);
  ctx.clip();
  ctx.fillStyle = '#0c1a1c';
  ctx.fillRect(g.cx - plazaR, g.cy - plazaR, plazaR * 2, plazaR * 2);
  const cobTones = ['#162b2c', '#122324', '#1b3131', '#0f1e20', '#1e3534', '#142728'];
  const cw = 18;
  const ch = 13;
  for (let row = 0; row * ch < plazaR * 2 + ch; row++) {
    const y = g.cy - plazaR + row * ch;
    const off = row % 2 ? cw / 2 : 0;
    for (let col = -2; col * cw < plazaR * 2 + cw; col++) {
      const x = g.cx - plazaR + col * cw + off;
      const h1 = hash(col * 31.7 + row * 91.3 + 5);
      const h2 = hash(col * 11.3 + row * 47.1 + 2);
      ctx.fillStyle = cobTones[Math.floor(h1 * cobTones.length)];
      roundRectPath(ctx, x + 1, y + 1, cw - 2, ch - 2, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.34)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (h2 > 0.78) {
        ctx.fillStyle = 'rgba(26,100,72,0.35)';
        ellipse(ctx, x + cw * 0.5, y + ch * 0.6, 6, 3);
        ctx.fill();
      }
      if (h2 > 0.55) {
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath();
        ctx.moveTo(x + 5, y + 3);
        ctx.lineTo(x + 9, y + ch * 0.5);
        ctx.lineTo(x + 6, y + ch - 4);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  // plaza rim rings
  ctx.strokeStyle = 'rgba(3,8,9,0.82)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(g.cx, g.cy, plazaR - 1.5, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(232,185,84,0.42)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(g.cx, g.cy, plazaR - 5, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(46,242,178,0.15)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(g.cx, g.cy, plazaR - 8.5, 0, TAU);
  ctx.stroke();

  // weathered timber railings with brass caps along both bridge edges
  for (const edge of [g.bridgeTop + 8, g.bridgeBottom - 8]) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(abX0 + 4, edge + 3, deckW - 8, 9);
    const rg = ctx.createLinearGradient(0, edge - 5, 0, edge + 5);
    rg.addColorStop(0, '#4a3826');
    rg.addColorStop(0.45, '#2f2317');
    rg.addColorStop(1, '#1a120c');
    ctx.fillStyle = rg;
    roundRectPath(ctx, abX0 + 4, edge - 4.5, deckW - 8, 9, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(3,8,9,0.8)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(220,180,120,0.15)';
    ctx.fillRect(abX0 + 8, edge - 3.2, deckW - 16, 1.8);
    // brass-capped posts
    for (let x = abX0 + 18; x < abX1 - 10; x += 46) {
      ctx.fillStyle = '#0f1b1c';
      ctx.fillRect(x - 3, edge - 6.5, 6, 13);
      ctx.fillStyle = 'rgba(232,185,84,0.72)';
      ellipse(ctx, x, edge - 6.5, 4, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(167,243,208,0.14)';
      ctx.fillRect(x - 2, edge + 1, 4, 4);
    }
  }

  // cutwater pier stubs with foam rings poking into the river
  for (const px of [g.riverLeft + 26, g.cx, g.riverRight - 26]) {
    for (const py of [g.bridgeTop - 10, g.bridgeBottom + 10]) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ellipse(ctx, px + 2, py + 5, 12, 6);
      ctx.fill();
      const pg = ctx.createLinearGradient(px - 6, 0, px + 6, 0);
      pg.addColorStop(0, '#1a130d');
      pg.addColorStop(0.45, '#4a3623');
      pg.addColorStop(1, '#120d09');
      ctx.fillStyle = pg;
      roundRectPath(ctx, px - 6, py - 10, 12, 20, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(3,8,9,0.8)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(232,185,84,0.36)';
      ctx.fillRect(px - 6, py - 2, 12, 2);
      ctx.strokeStyle = 'rgba(167,243,208,0.3)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(px, py + (py < g.cy ? 3 : -3), 12, 5, 0, 0, TAU);
      ctx.stroke();
    }
  }

  // sunken compass tide-rose in the dead center of the crossing
  drawMedallionStatic(ctx, g.cx, g.cy, g.medR);
}

function drawTurretStatic(ctx: CanvasRenderingContext2D, tr: TurretBastion): void {
  const { x, y, r, tone, dir } = tr;
  ctx.save();
  ctx.translate(x, y);
  // floor shadow + damp moss halo
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ellipse(ctx, 5, 7, r * 1.12, r * 0.95);
  ctx.fill();
  ctx.fillStyle = 'rgba(10,40,32,0.32)';
  ellipse(ctx, 0, 0, r * 1.1, r * 1.05);
  ctx.fill();

  // ring of weathered stone wedge blocks
  const outerR = r;
  const innerR = r * 0.72;
  const wedgeTones = ['#1a2e2d', '#152627', '#1f3532', '#122022', '#233b37'];
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * TAU + 0.035;
    const a1 = ((i + 1) / 12) * TAU - 0.035;
    const h1 = hash(i * 23.7 + (tone === 'sea' ? 3 : 11));
    ctx.beginPath();
    ctx.arc(0, 0, outerR, a0, a1);
    ctx.arc(0, 0, innerR, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = wedgeTones[Math.floor(h1 * wedgeTones.length)];
    ctx.fill();
    ctx.strokeStyle = 'rgba(3,8,9,0.75)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    if (h1 > 0.55) {
      ctx.strokeStyle = 'rgba(167,243,208,0.13)';
      ctx.lineWidth = 1;
      const am = (a0 + a1) / 2;
      ctx.beginPath();
      ctx.arc(0, 0, outerR - 3.2, am - 0.08, am + 0.08);
      ctx.stroke();
    }
    if (h1 > 0.72) {
      const ma = (a0 + a1) / 2;
      const mr = r * (0.79 + hash(i * 7.1) * 0.12);
      ctx.fillStyle = 'rgba(30,110,78,0.32)';
      ellipse(ctx, Math.cos(ma) * mr, Math.sin(ma) * mr, r * 0.12, r * 0.08);
      ctx.fill();
    }
  }
  // outer rim bevels
  ctx.strokeStyle = '#050c0d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(167,243,208,0.2)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, 0, outerR - 3.5, 0, TAU);
  ctx.stroke();
  // inner base plate
  ctx.fillStyle = '#0b1718';
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, TAU);
  ctx.fill();
  // harbor-brass band with rivets
  ctx.strokeStyle = '#3a2a11';
  ctx.lineWidth = r * 0.15;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.635, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(232,185,84,0.72)';
  ctx.lineWidth = r * 0.075;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.635, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,235,180,0.28)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.665, -Math.PI * 0.85, -Math.PI * 0.2);
  ctx.stroke();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    ctx.fillStyle = 'rgba(255,220,140,0.5)';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.635, Math.sin(a) * r * 0.635, r * 0.035 + 1, 0, TAU);
    ctx.fill();
  }
  // radial spoke plates
  ctx.strokeStyle = 'rgba(5,12,13,0.7)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34);
    ctx.lineTo(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56);
    ctx.stroke();
  }
  // twin cannon barrels aiming inward along the lane
  for (const dy of [-r * 0.22, r * 0.22]) {
    ctx.save();
    ctx.translate(0, dy);
    ctx.fillStyle = '#030909';
    ctx.beginPath();
    ctx.arc(dir * r * 0.74, 0, r * 0.14, 0, TAU);
    ctx.fill();
    const bx = Math.min(dir * r * 0.15, dir * r * 1.03);
    const blen = r * 0.88;
    const vg = ctx.createLinearGradient(0, -r * 0.1, 0, r * 0.1);
    vg.addColorStop(0, '#091213');
    vg.addColorStop(0.45, '#2c4442');
    vg.addColorStop(1, '#0b1617');
    ctx.fillStyle = vg;
    roundRectPath(ctx, bx, -r * 0.085, blen, r * 0.17, r * 0.05);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.82)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = 'rgba(232,185,84,0.55)';
    ctx.fillRect(Math.min(dir * r * 0.8, dir * r * 0.9), -r * 0.085, r * 0.1, r * 0.17);
    ctx.fillStyle = '#020606';
    ctx.beginPath();
    ctx.ellipse(dir * r * 1.02, 0, r * 0.055, r * 0.085, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,220,205,0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
  // central lighthouse/brazier pedestal
  const cg = ctx.createRadialGradient(-r * 0.08, -r * 0.08, r * 0.03, 0, 0, r * 0.33);
  cg.addColorStop(0, '#243b38');
  cg.addColorStop(0.6, '#102121');
  cg.addColorStop(1, '#071011');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.33, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#040a0b';
  ctx.lineWidth = 3;
  ctx.stroke();
  // brass brazier bowl
  ctx.fillStyle = '#1a130a';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.27, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.78)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.255, 0, TAU);
  ctx.stroke();
  // harbored embers/glass at brazier center
  const eg = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 0.2);
  eg.addColorStop(0, tone === 'sea' ? 'rgba(210,255,240,0.75)' : 'rgba(255,240,200,0.75)');
  eg.addColorStop(0.45, tone === 'sea' ? 'rgba(46,242,178,0.45)' : 'rgba(232,185,84,0.45)');
  eg.addColorStop(1, 'rgba(4,14,15,0.9)');
  ctx.fillStyle = eg;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.2, 0, TAU);
  ctx.fill();
  // brass cage ribs
  ctx.strokeStyle = 'rgba(232,185,84,0.62)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.14, Math.sin(a) * r * 0.14);
    ctx.lineTo(Math.cos(a) * r * 0.26, Math.sin(a) * r * 0.26);
    ctx.stroke();
  }
  ctx.restore();
}

function drawKelpBedsStatic(ctx: CanvasRenderingContext2D, g: ArenaGeom): void {
  for (const p of kelpPockets(g)) {
    const cy = p.y + p.dir * 10;
    ctx.save();
    ctx.translate(p.x, cy);
    // dark damp root bed
    ctx.fillStyle = 'rgba(6,22,18,0.62)';
    ellipse(ctx, 0, 0, p.w * 1.06, 19);
    ctx.fill();
    for (let i = 0; i < 12; i++) {
      const ox = (hash(i * 13.1 + p.seed) * 2 - 1) * p.w * 0.9;
      const oy = (hash(i * 7.3 + p.seed * 2) * 2 - 1) * 9;
      const rr = 10 + hash(i * 3.7 + p.seed) * 14;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(24,92,66,0.36)' : 'rgba(14,58,44,0.42)';
      ellipse(ctx, ox, oy, rr, rr * 0.52);
      ctx.fill();
    }
    // little wet pebbles around the pocket
    for (let i = 0; i < 5; i++) {
      const ox = (hash(i * 21.3 + p.seed) * 2 - 1) * p.w * 0.8;
      const oy = p.dir * (8 + hash(i * 9.1 + p.seed) * 14);
      drawRockChunk(ctx, ox, oy, 5 + hash(i * 4.3 + p.seed) * 4, 3.5 + hash(i * 2.1) * 2.5, i + p.seed * 10);
    }
    ctx.restore();
  }
}

function drawStaticHarbor(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const g = arenaGeom(W, H);
  const lanterns = wallLanternPositions(W, H, g);
  const lanternXs = lanterns.map((l) => l.x);
  const cannons = cannonPositions(W, H, g);

  // 1) Mid-lane flagstone floor, borders, puddles & wall shadows — clipped off the river channel
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, g.riverLeft, H);
  ctx.rect(g.riverRight, 0, W - g.riverRight, H);
  ctx.clip();
  drawLaneFlags(ctx, W, H, g);
  drawLaneEdgesAndBorders(ctx, W, g);
  drawPuddlesStatic(ctx, W, H, g);
  ctx.restore();

  // 2) Flanking coastal rock cliffs + timber seawalls (top & bottom strips, skipping the river gap)
  drawWallStrip(ctx, W, g, 'top', lanternXs, cannons);
  drawWallStrip(ctx, W, g, 'bottom', lanternXs, cannons);

  // 3) River channel embankments and sluice lip stones
  drawRiverBanks(ctx, W, H, g);

  // 4) Timber-and-cobblestone bridge + sunken compass tide-rose
  drawBridgeStatic(ctx, W, H, g);

  // 5) West & east harbor turret bastions
  for (const tr of turretBastions(W, H, g)) drawTurretStatic(ctx, tr);

  // 6) Kelp/sea-grass brush bed bases
  drawKelpBedsStatic(ctx, g);

  // 7) Harbor wall lantern fixtures (flames/glow animated per-frame)
  for (const l of lanterns) drawWallLanternFixture(ctx, l);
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

/* ----------------------------- Abyssal ocean ----------------------------- */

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
  g.addColorStop(0, RIVER_DEEP);
  g.addColorStop(0.35, '#062426');
  g.addColorStop(0.65, RIVER_MID);
  g.addColorStop(1, '#052022');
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

  // layered rolling ocean swell bands
  const rowStep = 64;
  const firstRow = Math.floor(y0 / rowStep);
  const lastRow = Math.ceil(y1 / rowStep);
  ctx.lineCap = 'round';
  for (let r = firstRow; r <= lastRow; r++) {
    const baseY = r * rowStep;
    const h1 = hash(r * 19.7 + 2.1);
    const amp = 4 + h1 * 6;
    const freq = 0.014;
    const speed = 0.8 + h1 * 0.75;
    const phase = r * 1.37 + t * speed;
    ctx.strokeStyle = r % 2 === 0 ? 'rgba(8,50,52,0.65)' : 'rgba(5,36,38,0.55)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let x = x0; x <= x1 + 18; x += 18) {
      const y = baseY + Math.sin(x * freq + phase) * amp;
      if (x === x0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // frothy sea-foam crests on the wave peaks
    ctx.strokeStyle = 'rgba(167,243,208,0.18)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    let pen = false;
    for (let x = x0; x <= x1 + 18; x += 12) {
      const s = Math.sin(x * freq + phase);
      const y = baseY + s * amp;
      if (s > 0.84) {
        if (!pen) {
          ctx.moveTo(x, y);
          pen = true;
        } else ctx.lineTo(x, y);
      } else if (pen) {
        pen = false;
      }
    }
    ctx.stroke();
    if (r % 2 === 0) {
      ctx.strokeStyle = 'rgba(6,44,46,0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = x0; x <= x1 + 24; x += 24) {
        const y = baseY + 28 + Math.sin(x * freq * 1.4 + phase * 1.3 + 1.4) * (amp * 0.6);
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
  for (let i = 0; i < 42; i++) {
    const fx = x0 + (((hash(i * 37.3 + 1) * w + t * (8 + (i % 5) * 2)) % w) + w) % w;
    const fy = y0 + hash(i * 71.1 + 9) * h + Math.sin(t * 0.7 + i) * 8;
    const a = 0.06 + 0.1 * (0.5 + 0.5 * Math.sin(t * 1.4 + i));
    ctx.fillStyle = `rgba(167,243,208,${a})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 1.2 + (i % 3) * 0.7, 0, TAU);
    ctx.fill();
  }
}

/* ----------------------------- Central river ford ------------------------- */

function drawRiverWater(ctx: CanvasRenderingContext2D, W: number, H: number, g: ArenaGeom, t: number): void {
  const x0 = g.riverLeft;
  const width = g.riverHalf * 2;
  ctx.save();
  // visible water windows above/below the mid-lane bridge in the static cache
  ctx.beginPath();
  ctx.rect(x0, 0, width, g.bridgeTop);
  ctx.rect(x0, g.bridgeBottom, width, H - g.bridgeBottom);
  ctx.clip();

  // deep abyssal water base (#031315 → #083234)
  const base = ctx.createLinearGradient(x0, 0, x0 + width, 0);
  base.addColorStop(0, RIVER_DEEP);
  base.addColorStop(0.28, '#04201f');
  base.addColorStop(0.5, RIVER_MID);
  base.addColorStop(0.72, '#052526');
  base.addColorStop(1, RIVER_DEEP);
  ctx.fillStyle = base;
  ctx.fillRect(x0, 0, width, H);
  // vertical depth tint
  const vg = ctx.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, 'rgba(2,10,12,0.38)');
  vg.addColorStop(0.25, 'rgba(2,10,12,0)');
  vg.addColorStop(0.75, 'rgba(2,10,12,0)');
  vg.addColorStop(1, 'rgba(2,10,12,0.38)');
  ctx.fillStyle = vg;
  ctx.fillRect(x0, 0, width, H);

  // flowing abyssal currents racing down the river
  ctx.lineCap = 'round';
  for (let c = 0; c < 9; c++) {
    const bx = x0 + 14 + hash(c * 23.7 + 4) * (width - 28);
    const waveAmp = 5 + hash(c * 11.3 + 2) * 8;
    const speed = 0.9 + hash(c * 7.7 + 1) * 0.8;
    const dashed = c % 2 === 0;
    ctx.strokeStyle = c % 3 === 0 ? 'rgba(46,242,178,0.13)' : 'rgba(12,86,78,0.28)';
    ctx.lineWidth = 4 + (c % 4) * 2.2;
    if (dashed) {
      ctx.setLineDash([28 + c * 4, 34 + (c % 3) * 12]);
      ctx.lineDashOffset = -t * (46 + c * 9);
    }
    ctx.beginPath();
    for (let y = -10; y <= H + 10; y += 20) {
      const x =
        bx +
        Math.sin(y * 0.017 + t * speed * 1.4 + c * 1.9) * waveAmp +
        Math.sin(y * 0.039 - t * speed + c) * 2.5;
      if (y === -10) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    if (dashed) ctx.setLineDash([]);
  }

  // glowing bioluminescent teal/emerald water streaks
  for (let s = 0; s < 8; s++) {
    const bx = x0 + 18 + hash(s * 37.1 + 9) * (width - 36);
    const yBase = ((t * (34 + (s % 4) * 12) + hash(s * 17.3 + 2) * H) % H + H) % H;
    const len = 26 + hash(s * 7.7) * 38;
    const x = bx + Math.sin(t * 1.6 + s * 1.7) * 9;
    ctx.strokeStyle = s % 2 === 0 ? 'rgba(46,242,178,0.42)' : 'rgba(52,211,153,0.38)';
    ctx.lineWidth = 2.2 + hash(s * 3.3) * 1.6;
    ctx.beginPath();
    ctx.moveTo(x - Math.sin(t * 2 + s) * 4, yBase);
    ctx.quadraticCurveTo(x + 4, yBase + len * 0.5, x - 2 + Math.sin(t * 2 + s) * 5, yBase + len);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(46,242,178,0.12)';
    ctx.lineWidth = 8;
    ctx.stroke();
  }

  // foamy sea-spray ripples moving smoothly down/across the river
  for (let i = 0; i < 26; i++) {
    const speed = 26 + (i % 5) * 9;
    const y = (hash(i * 41.3 + 2) * H + t * speed) % H;
    const x = x0 + 12 + hash(i * 17.9 + 5) * (width - 24) + Math.sin(t * 1.3 + i * 1.1 + y * 0.02) * 8;
    const span = 7 + hash(i * 7.3 + 1) * 16;
    const a = 0.16 + 0.12 * Math.sin(t * 2.1 + i * 1.7);
    if (a <= 0.02) continue;
    ctx.strokeStyle = `rgba(167,243,208,${Math.min(0.3, a)})`;
    ctx.lineWidth = 1.1 + hash(i * 3.1) * 0.9;
    ctx.beginPath();
    ctx.moveTo(x - span, y);
    ctx.quadraticCurveTo(x, y - 3.2, x + span, y);
    ctx.stroke();
    if (i % 5 === 0) {
      ctx.fillStyle = `rgba(230,255,247,${Math.min(0.35, a * 1.1)})`;
      ctx.beginPath();
      ctx.arc(x - span * 0.4, y - 2, 1.2, 0, TAU);
      ctx.fill();
    }
  }

  // drifting plankton / foam flecks
  for (let i = 0; i < 18; i++) {
    const y = (hash(i * 31.1 + 4) * H + t * (18 + (i % 4) * 7)) % H;
    const x = x0 + 8 + hash(i * 13.7 + 1) * (width - 16) + Math.sin(t * 0.9 + i) * 4;
    const a = 0.1 + 0.1 * (0.5 + 0.5 * Math.sin(t * 1.8 + i * 1.3));
    ctx.fillStyle = i % 3 === 0 ? `rgba(94,234,212,${a})` : `rgba(167,243,208,${a * 0.8})`;
    ctx.beginPath();
    ctx.arc(x, y, 1 + (i % 3) * 0.6, 0, TAU);
    ctx.fill();
  }

  // cool bank shading inside the river edges
  const shL = ctx.createLinearGradient(x0, 0, x0 + 26, 0);
  shL.addColorStop(0, 'rgba(0,0,0,0.45)');
  shL.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shL;
  ctx.fillRect(x0, 0, 26, H);
  const shR = ctx.createLinearGradient(x0 + width - 26, 0, x0 + width, 0);
  shR.addColorStop(0, 'rgba(0,0,0,0)');
  shR.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = shR;
  ctx.fillRect(x0 + width - 26, 0, 26, H);
  ctx.restore();
}

/* ----------------------------- Animated harbor overlays ------------------- */

function drawPuddleShimmer(ctx: CanvasRenderingContext2D, pd: Puddle, t: number): void {
  const col = pd.tone === 'sea' ? TEAL : GOLD;
  const pulse = 0.5 + 0.5 * Math.sin(t * 1.6 + pd.x * 0.013 + pd.y * 0.017);
  ctx.save();
  ctx.translate(pd.x, pd.y);
  // lantern-colored reflection pooled in the wet stone
  ctx.save();
  ctx.scale(1, pd.ry / pd.rx);
  const pg = ctx.createRadialGradient(0, 0, 2, 0, 0, pd.rx);
  pg.addColorStop(0, col);
  pg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.1 + 0.08 * pulse;
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(0, 0, pd.rx, 0, TAU);
  ctx.fill();
  ctx.restore();
  // expanding ripple rings
  const rf = (t * 0.32 + pd.x * 0.01) % 1;
  ctx.globalAlpha = (1 - rf) * 0.18;
  ctx.strokeStyle = col;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, 0, pd.rx * (0.22 + 0.72 * rf), pd.ry * (0.22 + 0.72 * rf), 0, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = (1 - rf) * 0.1;
  ctx.strokeStyle = FOAM;
  ctx.beginPath();
  ctx.ellipse(0, 0, pd.rx * (0.12 + 0.5 * rf), pd.ry * (0.12 + 0.5 * rf), 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawTurretGlow(
  ctx: CanvasRenderingContext2D,
  tr: TurretBastion,
  t: number,
  vx0: number,
  vy0: number,
  vx1: number,
  vy1: number,
): void {
  if (tr.x + tr.r * 3.4 < vx0 || tr.x - tr.r * 3.4 > vx1 || tr.y + tr.r * 3.4 < vy0 || tr.y - tr.r * 3.4 > vy1) {
    return;
  }
  const col = tr.tone === 'sea' ? TEAL : GOLD;
  const pul = 0.5 + 0.5 * Math.sin(t * 2.4 + (tr.tone === 'sea' ? 0 : 2.1));
  const flick = 0.75 + 0.25 * Math.sin(t * 11 + (tr.tone === 'sea' ? 1 : 4)) * Math.sin(t * 5.3 + 2);
  glow(ctx, tr.x, tr.y, tr.r * 3.2, col, 0.16 + 0.07 * pul);
  glow(ctx, tr.x, tr.y, tr.r * 1.15, col, 0.4 * flick);
  // pool of brazier light on the lane flagstones
  ctx.save();
  ctx.globalAlpha = 0.16 + 0.06 * pul;
  ctx.translate(tr.x, tr.y);
  ctx.scale(1, 0.55);
  const pg = ctx.createRadialGradient(0, 0, tr.r * 0.1, 0, 0, tr.r * 2.1);
  pg.addColorStop(0, col);
  pg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(0, 0, tr.r * 2.1, 0, TAU);
  ctx.fill();
  ctx.restore();
  // flickering brazier flame tongues
  ctx.save();
  ctx.translate(tr.x, tr.y);
  ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU + t * 0.7;
    const fl = 0.6 + 0.4 * Math.sin(t * 9 + k * 1.9);
    const rr = tr.r * (0.09 + 0.04 * fl);
    const ox = Math.cos(a) * tr.r * 0.12;
    const oy = Math.sin(a) * tr.r * 0.12;
    ctx.fillStyle = tr.tone === 'sea' ? `rgba(94,234,212,${0.35 + 0.3 * fl})` : `rgba(255,215,130,${0.35 + 0.3 * fl})`;
    ctx.beginPath();
    ctx.ellipse(ox, oy, rr * 1.2, rr * 0.8, a, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = tr.tone === 'sea' ? 'rgba(230,255,247,0.85)' : 'rgba(255,245,210,0.85)';
  ctx.beginPath();
  ctx.ellipse(0, 0, tr.r * 0.12, tr.r * 0.15, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawLanternGlow(
  ctx: CanvasRenderingContext2D,
  l: WallLantern,
  idx: number,
  t: number,
  vx0: number,
  vy0: number,
  vx1: number,
  vy1: number,
): void {
  if (l.x + 160 < vx0 || l.x - 160 > vx1 || l.y + 160 < vy0 || l.y - 160 > vy1) return;
  const col = l.kind === 'sea' ? TEAL : GOLD;
  const flick = 0.78 + 0.22 * Math.sin(t * 7 + idx * 1.7) * Math.sin(t * 3.1 + idx * 0.9);
  const dir = l.side === 'top' ? 1 : -1;
  glow(ctx, l.x, l.y, 145, col, 0.2 * flick);
  glow(ctx, l.x, l.y, 52, col, 0.46 * flick);
  // warm amber / spectral sea-green pool cast onto the mid-lane
  ctx.save();
  ctx.globalAlpha = 0.17 * flick;
  ctx.translate(l.x, l.y + dir * 52);
  ctx.scale(1, 0.38);
  const pg = ctx.createRadialGradient(0, 0, 4, 0, 0, 92);
  pg.addColorStop(0, col);
  pg.addColorStop(0.55, col);
  pg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(0, 0, 92, 0, TAU);
  ctx.fill();
  ctx.restore();
  // bright flickering flame core
  const pa = ctx.globalAlpha;
  ctx.globalAlpha = 0.9 * flick;
  ctx.fillStyle = l.kind === 'sea' ? '#e6fff7' : '#ffe9b8';
  ctx.beginPath();
  ctx.ellipse(l.x, l.y, 3.2, 4.2 + 0.8 * Math.sin(t * 12 + idx), 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = pa;
}

function drawKelpBrush(
  ctx: CanvasRenderingContext2D,
  g: ArenaGeom,
  t: number,
  vx0: number,
  vy0: number,
  vx1: number,
  vy1: number,
): void {
  const bladeTones = ['rgba(12,62,46,0.92)', 'rgba(17,86,61,0.9)', 'rgba(22,110,76,0.86)', 'rgba(28,132,88,0.8)'];
  for (const p of kelpPockets(g)) {
    const topY = Math.min(p.y, p.y + p.dir * p.h);
    const botY = Math.max(p.y, p.y + p.dir * p.h);
    if (p.x + p.w + 30 < vx0 || p.x - p.w - 30 > vx1 || botY + 20 < vy0 || topY - 20 > vy1) continue;
    ctx.save();
    // faint bioluminescent haze rooted in the brush bed
    glow(ctx, p.x, p.y + p.dir * 8, p.w * 1.5, TEAL, 0.05);
    const count = 38;
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const seed = p.seed + i * 1.37;
      const spread = hash(seed * 2.11) * 2 - 1;
      const bx = p.x + spread * p.w;
      const by = p.y + p.dir * (hash(seed * 3.7) * 10);
      const len = 26 + hash(seed * 5.3) * 44;
      // gentle swaying kelp / tall sea-grass
      const sway = Math.sin(t * 2.2 + i * 0.52 + p.seed) * (4.5 + len * 0.11);
      const tipX = bx + sway + spread * 5;
      const tipY = by + p.dir * len;
      const ctrlX = bx + sway * 0.35 + spread * 2;
      const ctrlY = by + p.dir * len * 0.55;
      ctx.strokeStyle = bladeTones[Math.floor(hash(seed * 7.7) * bladeTones.length)];
      ctx.lineWidth = 2.6 + hash(seed * 9.1) * 2.4;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
      ctx.stroke();
      // emerald edge highlight on some blades
      if (i % 3 === 0) {
        ctx.strokeStyle = 'rgba(122,238,190,0.32)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(bx + 1.5, by);
        ctx.quadraticCurveTo(ctrlX + 2, ctrlY, tipX + 2.2, tipY);
        ctx.stroke();
      }
      // kelp ribbon leaf
      if (i % 4 === 0) {
        const mx = bx * 0.25 + ctrlX * 0.5 + tipX * 0.25;
        const my = by * 0.25 + ctrlY * 0.5 + tipY * 0.25;
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(Math.atan2(tipY - ctrlY, tipX - ctrlX) + (i % 8 === 0 ? 0.7 : -0.7));
        ctx.fillStyle = 'rgba(24,118,82,0.55)';
        ellipse(ctx, 0, 0, 7 + hash(seed * 4.1) * 4, 2.6);
        ctx.fill();
        ctx.restore();
      }
      // glowing sea-spore tip
      if (i % 6 === 0) {
        const pulse = 0.45 + 0.35 * Math.sin(t * 2.8 + i * 1.3 + p.seed);
        ctx.fillStyle = `rgba(94,234,212,${0.25 + 0.25 * pulse})`;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 1.6, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function drawMist(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  g: ArenaGeom,
  t: number,
  vx0: number,
  vy0: number,
  vx1: number,
  vy1: number,
): void {
  ctx.save();
  for (let i = 0; i < 10; i++) {
    const span = W + 520;
    const baseX = hash(i * 31.7 + 2) * span;
    const x = ((baseX + t * (8 + (i % 3) * 4)) % span) - 260;
    const y =
      g.laneTop + 46 + hash(i * 97.1 + 6) * (g.laneBottom - g.laneTop - 92) + Math.sin(t * 0.3 + i * 1.4) * 26;
    const rx = 140 + hash(i * 13.9) * 110;
    const ry = 38 + hash(i * 7.3) * 26;
    if (x + rx < vx0 || x - rx > vx1 || y + ry < vy0 || y - ry > vy1) continue;
    // bounded alpha: globalAlpha never exceeds 0.07
    const a = Math.min(0.065, 0.038 + hash(i * 19.3 + 4) * 0.026);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const mg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    mg.addColorStop(0, 'rgba(200,240,228,0.95)');
    mg.addColorStop(0.55, 'rgba(167,243,208,0.5)');
    mg.addColorStop(1, 'rgba(167,243,208,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/* ----------------------------- Arena ------------------------------------- */

function drawArena(ctx: CanvasRenderingContext2D, s: GameState, vx0: number, vy0: number, vx1: number, vy1: number, t: number): void {
  const W = s.arenaWidth;
  const H = s.arenaHeight;
  const g = arenaGeom(W, H);
  const lanterns = wallLanternPositions(W, H, g);
  const turrets = turretBastions(W, H, g);

  // 1) abyssal bay water backdrop outside the arena
  drawOcean(ctx, vx0, vy0, vx1, vy1, t);

  // 2) animated central river ford (visible through the transparent cache windows)
  drawRiverWater(ctx, W, H, g, t);

  // 3) static pirate-harbor mid-lane cache (flagstones, cliffs/seawalls, bridge, turrets, brush beds)
  const floor = getFloorCache(W, H);
  if (floor) ctx.drawImage(floor, 0, 0);
  else drawStaticHarbor(ctx, W, H);

  // 4) rain puddles catching reflected lantern glow + ripples
  const puddles = puddlesFor(W, H, g);
  for (const pd of puddles) {
    if (pd.x + pd.rx < vx0 || pd.x - pd.rx > vx1 || pd.y + pd.ry < vy0 || pd.y - pd.ry > vy1) continue;
    drawPuddleShimmer(ctx, pd, t);
  }

  // 5) sunken compass tide-rose pulse + slow rotating rune rings at dead center
  if (g.cx + g.medR * 1.8 > vx0 && g.cx - g.medR * 1.8 < vx1 && g.cy + g.medR * 1.8 > vy0 && g.cy - g.medR * 1.8 < vy1) {
    const pul = 0.5 + 0.5 * Math.sin(t * 1.5);
    glow(ctx, g.cx, g.cy, g.medR * 1.5, TEAL, 0.1 + 0.055 * pul);
    ctx.save();
    ctx.translate(g.cx, g.cy);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(46,242,178,${0.1 + 0.06 * pul})`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([16, 24]);
    ctx.lineDashOffset = -t * 14;
    ctx.beginPath();
    ctx.arc(0, 0, g.medR * 0.74, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = `rgba(232,185,84,${0.1 + 0.05 * pul})`;
    ctx.setLineDash([9, 26]);
    ctx.lineDashOffset = t * 12;
    ctx.beginPath();
    ctx.arc(0, 0, g.medR * 0.58, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 6) glowering harbor turret braziers (left emerald, right amber)
  for (const tr of turrets) drawTurretGlow(ctx, tr, t, vx0, vy0, vx1, vy1);

  // 7) flickering wall lanterns casting warm amber / spectral sea-green pools onto the lane
  for (let i = 0; i < lanterns.length; i++) {
    drawLanternGlow(ctx, lanterns[i], i, t, vx0, vy0, vx1, vy1);
  }

  // 8) swaying coastal kelp / tall sea-grass brush pockets (top-center & bottom-center)
  drawKelpBrush(ctx, g, t, vx0, vy0, vx1, vy1);

  // 9) slow drifting translucent bay mist (globalAlpha ≤ 0.07)
  drawMist(ctx, W, H, g, t, vx0, vy0, vx1, vy1);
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

  // rear iron steam-boiler backpack with twin vents (-x)
  const boilerG = ctx.createLinearGradient(-34, -14, -14, 14);
  boilerG.addColorStop(0, '#131c1b');
  boilerG.addColorStop(0.55, '#25322f');
  boilerG.addColorStop(1, '#0f1716');
  ctx.fillStyle = boilerG;
  ctx.strokeStyle = 'rgba(232,185,84,0.55)';
  ctx.lineWidth = 1.8;
  roundRectPath(ctx, -34, -14, 20, 28, 8);
  ctx.fill();
  ctx.stroke();
  // boiler rivet bands
  ctx.strokeStyle = 'rgba(201,154,58,0.5)';
  ctx.lineWidth = 1.4;
  for (const ry of [-6, 6]) {
    ctx.beginPath();
    ctx.moveTo(-32, ry);
    ctx.lineTo(-16, ry);
    ctx.stroke();
  }
  ctx.fillStyle = '#c99a3a';
  for (const bx of [-28, -19]) {
    for (const by of [-10, 10]) {
      ctx.beginPath();
      ctx.arc(bx, by, 1.2, 0, TAU);
      ctx.fill();
    }
  }
  // twin rear vent stacks venting steam
  for (const sg of [-1, 1]) {
    ctx.fillStyle = '#1c2725';
    ctx.strokeStyle = '#8a6a28';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, -38, sg * 8 - 3, 9, 6, 2);
    ctx.fill();
    ctx.stroke();
    const puff = (t * 1.4 + (sg > 0 ? 0.5 : 0)) % 1;
    ctx.save();
    ctx.globalAlpha *= Math.max(0, 0.45 * (1 - puff));
    ctx.fillStyle = '#9fb8b0';
    ctx.beginPath();
    ctx.arc(-41 - puff * 9, sg * 8, 2 + puff * 4.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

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
  roundRectPath(ctx, -17, -15, 33, 30, 9);
  ctx.fill();
  ctx.stroke();
  // rivet rows on torso
  ctx.fillStyle = '#f0d38a';
  for (const rx of [-11, -2, 8]) {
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
  ctx.lineTo(13, 0);
  ctx.stroke();

  // broad riveted bronze shoulder pauldrons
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
    ctx.fillStyle = '#f0d38a';
    for (const ra of [0.5, 2.1, 3.7, 5.3]) {
      ctx.beginPath();
      ctx.arc(Math.cos(ra) * 7.2, sg * 17 + Math.sin(ra) * 7.2, 1.1, 0, TAU);
      ctx.fill();
    }
  }

  // head: dark iron diving helmet pushed forward with large glowing amber-gold porthole visor (+x)
  ctx.fillStyle = '#26332f';
  ctx.strokeStyle = '#c99a3a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(10, 0, 10.2, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // porthole rim
  ctx.fillStyle = '#5c4518';
  ctx.strokeStyle = '#f0d38a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(18, 0, 7.2, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // glowing visor glass
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 19, 0, windup ? 24 : 18, '#ffb43c', windup ? 0.95 : 0.65);
  ctx.restore();
  ctx.fillStyle = windup ? '#fff0b8' : '#ffd166';
  ctx.beginPath();
  ctx.arc(18.4, 0, 5.2, 0, TAU);
  ctx.fill();
  // twin glowing amber headlight eyes
  ctx.fillStyle = '#fffbe6';
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(21.6, sg * 2.5, 1.5, 0, TAU);
    ctx.fill();
  }

  // short warm forward headlight glow cone (~42px)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const coneG = ctx.createLinearGradient(22, 0, 64, 0);
  coneG.addColorStop(0, `rgba(255,196,77,${windup ? 0.46 : 0.28})`);
  coneG.addColorStop(0.55, `rgba(255,196,77,${windup ? 0.16 : 0.09})`);
  coneG.addColorStop(1, 'rgba(255,196,77,0)');
  ctx.fillStyle = coneG;
  ctx.beginPath();
  ctx.moveTo(22, -3.6);
  ctx.lineTo(64, -11);
  ctx.lineTo(64, 11);
  ctx.lineTo(22, 3.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // oversized right mechanical brass 3-prong grappling claw, extended straight forward along +x
  ctx.strokeStyle = '#1d2826';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 15);
  ctx.lineTo(25, 13);
  ctx.stroke();
  ctx.strokeStyle = '#c99a3a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 15);
  ctx.lineTo(25, 13);
  ctx.stroke();
  ctx.fillStyle = '#e8b954';
  for (const px of [8, 16]) {
    ctx.beginPath();
    ctx.arc(px, 14.3, 1.5, 0, TAU);
    ctx.fill();
  }
  // claw knuckle block
  ctx.save();
  ctx.translate(28, 13);
  ctx.fillStyle = windup ? '#ffd166' : '#7c5a1a';
  ctx.strokeStyle = '#f0d38a';
  ctx.lineWidth = 1.8;
  roundRectPath(ctx, -6, -8.5, 12, 17, 3.5);
  ctx.fill();
  ctx.stroke();
  // three brass prongs, flaring open on windup
  const jawOpen = windup ? 0.42 + 0.16 * windupPulse : 0.24;
  for (const sg of [-1, 0, 1]) {
    ctx.save();
    ctx.translate(5, sg * 4.6);
    ctx.rotate(sg * jawOpen);
    ctx.fillStyle = windup ? '#ffd166' : '#e8b954';
    ctx.strokeStyle = windup ? '#fff3c4' : '#7c5a1a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-2, -3.4);
    ctx.lineTo(8, -3);
    ctx.lineTo(16, 0);
    ctx.lineTo(8, 3);
    ctx.lineTo(-2, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  if (windup) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, 12, 0, 30, '#ffd166', 0.9 * windupPulse);
    ctx.restore();
  }
  ctx.restore();

  // grounded forward stance chevron (> at the front of the feet)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = windup ? '#ffe9a8' : '#ffd166';
  ctx.globalAlpha *= windup ? 0.7 + 0.3 * windupPulse : 0.72;
  ctx.lineWidth = 3;
  ctx.shadowColor = '#ffd166';
  ctx.shadowBlur = windup ? 12 : 5;
  ctx.beginPath();
  ctx.moveTo(22, -14);
  ctx.lineTo(36, 0);
  ctx.lineTo(22, 14);
  ctx.stroke();
  ctx.restore();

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

  // long tattered dark cloak & mist tail streaming behind (-x out to -32px)
  ctx.fillStyle = '#0f2f33';
  ctx.beginPath();
  ctx.moveTo(-6, -13);
  ctx.lineTo(-29 - Math.sin(t * 6) * 3, -11 + Math.sin(t * 5) * 2.5);
  ctx.lineTo(-21, -5);
  ctx.lineTo(-32 - Math.sin(t * 7 + 1) * 3, Math.cos(t * 6) * 2.5);
  ctx.lineTo(-22, 4);
  ctx.lineTo(-29 - Math.sin(t * 6 + 2) * 2.5, 11 + Math.sin(t * 5.5) * 2);
  ctx.lineTo(-4, 13);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(46,242,178,0.28)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  // trailing mist wisps behind the cloak
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const wag = Math.sin(t * 4.5 + i * 1.7) * 4;
    const mx = -18 - i * 5 + Math.cos(t * 2 + i) * 2;
    const my = -7 + i * 7 + wag * 0.5;
    ctx.fillStyle = `rgba(94,234,212,${0.1 - i * 0.02})`;
    ctx.beginPath();
    ellipse(ctx, mx, my, 9 - i * 1.5, 4.5);
    ctx.fill();
  }
  ctx.restore();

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

  // sharp pointed hood facing straight forward (+x)
  ctx.fillStyle = '#0d292e';
  ctx.strokeStyle = 'rgba(94,234,212,0.5)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(1, -11.5);
  ctx.lineTo(-14, 0);
  ctx.lineTo(1, 11.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // bright pale glowing sea-jade eyes on the forward hood edge (+x)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 15, 0, windup ? 18 : 14, '#5eead4', windup ? 0.95 : 0.75);
  ctx.restore();
  ctx.fillStyle = '#eafff8';
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(14.5, sg * 3.8, 2.5, 1.6, sg * 0.4, 0, TAU);
    ctx.fill();
  }

  // long bright ivory-and-jade hunting spear held horizontally, aimed straight forward along +x
  const sy = 6;
  ctx.strokeStyle = 'rgba(5,20,20,0.85)';
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-14, sy);
  ctx.lineTo(34, sy);
  ctx.stroke();
  ctx.strokeStyle = '#eee6cc';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-14, sy);
  ctx.lineTo(34, sy);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(46,242,178,0.8)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-12, sy - 1);
  ctx.lineTo(29, sy - 1);
  ctx.stroke();
  // large luminous barbed spearhead extending to +46 along +x
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 37, sy, 16, '#5eead4', windup ? 0.7 : 0.45);
  ctx.restore();
  ctx.fillStyle = '#f4fff9';
  ctx.strokeStyle = '#2ef2b2';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(46, sy);
  ctx.lineTo(37, sy - 7.6);
  ctx.lineTo(38.4, sy - 2.8);
  ctx.lineTo(30.5, sy - 4.8);
  ctx.lineTo(32, sy);
  ctx.lineTo(30.5, sy + 4.8);
  ctx.lineTo(38.4, sy + 2.8);
  ctx.lineTo(37, sy + 7.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // vivid pulsing jade-white 4-point star glint right at the forward spearhead tip
  if (windup) {
    ctx.save();
    ctx.translate(46, sy);
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, 0, 0, 22, '#a7fff0', 0.9 * glint);
    ctx.rotate(t * 0.8);
    ctx.fillStyle = '#f0fff9';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * TAU;
      const rad = i % 2 === 0 ? 12 * glint : 2.6;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // grounded forward stance chevron (> at the front of the feet)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = windup ? '#a7fff0' : '#5eead4';
  ctx.globalAlpha *= windup ? 0.7 + 0.3 * glint : 0.72;
  ctx.lineWidth = 2.8;
  ctx.shadowColor = '#5eead4';
  ctx.shadowBlur = windup ? 12 : 5;
  ctx.beginPath();
  ctx.moveTo(22, -14);
  ctx.lineTo(36, 0);
  ctx.lineTo(22, 14);
  ctx.stroke();
  ctx.restore();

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
