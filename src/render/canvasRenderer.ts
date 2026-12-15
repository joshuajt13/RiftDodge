/**
 * RiftDodge — full frame renderer: grounded stone-and-moss rift arena, kit entities, champion, VFX, cursor.
 * Camera convention: `state.camera.x/y` is the world point shown at the viewport center.
 */
import type { EnemyDummy, ExecuteZone, GameState, MouseSettings, MoveMarker, UndertowEcho, Vec2 } from '../types/game';
import { VAELOR_CHAMPION } from '../types/game';
import { drawChampion } from './characters';
import type { VfxSystem } from './vfx';

const TAU = Math.PI * 2;
const TEAL = VAELOR_CHAMPION.primaryColor;
const GOLD = VAELOR_CHAMPION.accentColor;
const CRIMSON = VAELOR_CHAMPION.executeColor;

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

/* ----------------------------- Arena ------------------------------------- */

function drawArena(ctx: CanvasRenderingContext2D, s: GameState, vx0: number, vy0: number, vx1: number, vy1: number, t: number): void {
  const W = s.arenaWidth;
  const H = s.arenaHeight;

  // earthen slate-emerald ground
  ctx.fillStyle = '#0e171c';
  ctx.fillRect(0, 0, W, H);
  const fl = ctx.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, Math.max(W, H) * 0.65);
  fl.addColorStop(0, 'rgba(34,70,64,0.30)');
  fl.addColorStop(1, 'rgba(8,14,18,0)');
  ctx.fillStyle = fl;
  ctx.fillRect(0, 0, W, H);

  // ground mottling (culled to view)
  const cell = 70;
  const gx0 = Math.max(0, Math.floor(vx0 / cell));
  const gx1 = Math.min(Math.floor(W / cell), Math.ceil(vx1 / cell));
  const gy0 = Math.max(0, Math.floor(vy0 / cell));
  const gy1 = Math.min(Math.floor(H / cell), Math.ceil(vy1 / cell));
  for (let gy = gy0; gy <= gy1; gy++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const h = hash(gx * 73 + gy * 311);
      if (h < 0.45) continue;
      ctx.fillStyle = h > 0.8 ? 'rgba(52,96,66,0.10)' : 'rgba(28,48,54,0.22)';
      ellipse(ctx, gx * cell + h * cell, gy * cell + hash(h * 99) * cell, 14 + h * 22, 8 + h * 12);
      ctx.fill();
    }
  }

  // river-edge accents (top & bottom)
  for (const top of [true, false]) {
    const y0 = top ? 0 : H - 90;
    const g = ctx.createLinearGradient(0, top ? 0 : H, 0, top ? 90 : H - 90);
    g.addColorStop(0, 'rgba(13,148,136,0.32)');
    g.addColorStop(1, 'rgba(13,148,136,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, W, 90);
    ctx.strokeStyle = 'rgba(94,234,212,0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const x0 = Math.max(0, vx0 - 20);
    const x1 = Math.min(W, vx1 + 20);
    for (let x = x0; x <= x1; x += 12) {
      const y = (top ? 34 : H - 34) + Math.sin(x * 0.02 + t * 0.9) * 4;
      if (x === x0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // diagonal stone lane (bottom-left → top-right)
  const ax = 0, ay = H * 0.88, bx = W, by = H * 0.12;
  const dl = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / dl;
  const uy = (by - ay) / dl;
  const nx = -uy;
  const ny = ux;
  const half = 130;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  ctx.fillStyle = '#26343a';
  ctx.beginPath();
  ctx.moveTo(ax + nx * half - ux * 100, ay + ny * half - uy * 100);
  ctx.lineTo(bx + nx * half + ux * 100, by + ny * half + uy * 100);
  ctx.lineTo(bx - nx * half + ux * 100, by - ny * half + uy * 100);
  ctx.lineTo(ax - nx * half - ux * 100, ay - ny * half - uy * 100);
  ctx.closePath();
  ctx.fill();
  // slab seams
  ctx.strokeStyle = 'rgba(6,12,15,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let d = -100; d < dl + 100; d += 96) {
    const jx = ax + ux * d;
    const jy = ay + uy * d;
    ctx.moveTo(jx + nx * half, jy + ny * half);
    ctx.lineTo(jx - nx * half, jy - ny * half);
  }
  for (const k of [-0.5, 0, 0.5]) {
    ctx.moveTo(ax + nx * half * k - ux * 100, ay + ny * half * k - uy * 100);
    ctx.lineTo(bx + nx * half * k + ux * 100, by + ny * half * k + uy * 100);
  }
  ctx.stroke();
  // slab highlights + wear
  ctx.strokeStyle = 'rgba(160,190,180,0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let d = -100; d < dl + 100; d += 96) {
    const jx = ax + ux * d + ux * 3;
    const jy = ay + uy * d + uy * 3;
    ctx.moveTo(jx + nx * half, jy + ny * half);
    ctx.lineTo(jx - nx * half, jy - ny * half);
  }
  ctx.stroke();
  // lane edge borders
  ctx.strokeStyle = 'rgba(245,200,107,0.16)';
  ctx.lineWidth = 2;
  for (const sg of [1, -1]) {
    ctx.beginPath();
    ctx.moveTo(ax + nx * half * sg - ux * 100, ay + ny * half * sg - uy * 100);
    ctx.lineTo(bx + nx * half * sg + ux * 100, by + ny * half * sg + uy * 100);
    ctx.stroke();
  }
  // moss + tufts along lane edges
  for (let d = 0; d < dl; d += 38) {
    for (const sg of [1, -1]) {
      const h = hash(d * 0.37 + sg * 17);
      const off = half + (h - 0.4) * 22;
      const px = ax + ux * d + nx * off * sg;
      const py = ay + uy * d + ny * off * sg;
      if (px < vx0 - 30 || px > vx1 + 30 || py < vy0 - 30 || py > vy1 + 30) continue;
      ctx.fillStyle = `rgba(66,126,80,${0.3 + h * 0.3})`;
      ellipse(ctx, px, py, 7 + h * 9, 3 + h * 4);
      ctx.fill();
      if (h > 0.5) {
        ctx.strokeStyle = 'rgba(110,190,110,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let b = -1; b <= 1; b++) {
          ctx.moveTo(px + b * 3, py);
          ctx.lineTo(px + b * 5, py - 6 - h * 4);
        }
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // central rune medallion (subtle, stone-inlaid)
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.strokeStyle = 'rgba(94,234,212,0.10)';
  ctx.lineWidth = 2;
  for (const r of [110, 160]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
  }
  ctx.setLineDash([12, 12]);
  ctx.strokeStyle = 'rgba(245,200,107,0.10)';
  ctx.beginPath();
  ctx.arc(0, 0, 135, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // beveled stone perimeter walls
  const wall = 22;
  ctx.fillStyle = '#1a252b';
  ctx.fillRect(0, 0, W, wall);
  ctx.fillRect(0, H - wall, W, wall);
  ctx.fillRect(0, 0, wall, H);
  ctx.fillRect(W - wall, 0, wall, H);
  ctx.strokeStyle = 'rgba(190,210,205,0.22)'; // top bevel highlight
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);
  ctx.strokeStyle = 'rgba(0,0,0,0.65)'; // inner shadow edge
  ctx.lineWidth = 3;
  ctx.strokeRect(wall, wall, W - wall * 2, H - wall * 2);
  ctx.strokeStyle = 'rgba(6,12,15,0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = 60; x < W; x += 60) {
    ctx.moveTo(x, 0); ctx.lineTo(x, wall);
    ctx.moveTo(x, H - wall); ctx.lineTo(x, H);
  }
  for (let y = 60; y < H; y += 60) {
    ctx.moveTo(0, y); ctx.lineTo(wall, y);
    ctx.moveTo(W - wall, y); ctx.lineTo(W, y);
  }
  ctx.stroke();

  // lantern / torchlight corner accents
  const corners: [number, number][] = [[wall + 14, wall + 14], [W - wall - 14, wall + 14], [wall + 14, H - wall - 14], [W - wall - 14, H - wall - 14]];
  corners.forEach(([cx, cy], i) => {
    const fl2 = 0.8 + 0.2 * Math.sin(t * 7 + i * 1.7) * Math.sin(t * 3.1 + i);
    glow(ctx, cx, cy, 70, '#ffb347', 0.28 * fl2);
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#6b4a1e';
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, TAU);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  });
}

/* ----------------------------- Footsteps / markers ------------------------ */

function drawFootsteps(ctx: CanvasRenderingContext2D, s: GameState): void {
  ctx.save();
  for (const f of s.footsteps) {
    const a = Math.max(0, 1 - f.age / f.maxAge);
    if (a <= 0) continue;
    ctx.save();
    ctx.translate(f.pos.x, f.pos.y);
    ctx.rotate(f.angle);
    ctx.globalAlpha = a * 0.32;
    ctx.fillStyle = '#04080a';
    const side = f.side === 'left' ? -1 : 1;
    ctx.translate(0, side * 0.5);
    ctx.beginPath();
    ctx.ellipse(-1, 0, 5.2, 2.8, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(4.5, 0, 2.4, 2, 0, 0, TAU);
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
    ctx.fillStyle = '#a7f3d0';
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
    const col = m.kind === 'blink' ? '#e9d5ff' : '#5eead4';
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
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 2;
    ctx.globalAlpha = live ? 0.85 : 0.5;
    ctx.setLineDash(live ? [] : [8, 6]);
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, p.radius, 0, TAU);
    ctx.stroke();
    if (!live) {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = 0.15 * f;
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = 0.25;
      ctx.fill();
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
  } else {
    ctx.translate(p.pos.x, p.pos.y);
    ctx.rotate(p.angle);
    const g = ctx.createLinearGradient(-p.radius * 4, 0, 0, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, p.color);
    ctx.fillStyle = g;
    ctx.globalAlpha = 0.6;
    ctx.fillRect(-p.radius * 4, -p.radius * 0.6, p.radius * 4, p.radius * 1.2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius * 0.45, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/* ----------------------------- Kit entities ------------------------------- */

function drawHarpoons(ctx: CanvasRenderingContext2D, s: GameState): void {
  const o = s.player.pos;
  for (const h of s.harpoons) {
    ctx.save();
    // tether chain
    const dx = h.pos.x - o.x;
    const dy = h.pos.y - o.y;
    const len = Math.hypot(dx, dy);
    ctx.strokeStyle = 'rgba(94,234,212,0.55)';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(o.x, o.y);
    ctx.lineTo(h.pos.x, h.pos.y);
    ctx.stroke();
    ctx.strokeStyle = '#d9c28a';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]); // chain links
    ctx.beginPath();
    ctx.moveTo(o.x, o.y);
    ctx.lineTo(h.pos.x, h.pos.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // wake
    const wake = ctx.createLinearGradient(h.pos.x, h.pos.y, h.pos.x - Math.cos(h.angle) * Math.min(90, len), h.pos.y - Math.sin(h.angle) * Math.min(90, len));
    wake.addColorStop(0, 'rgba(94,234,212,0.7)');
    wake.addColorStop(1, 'rgba(94,234,212,0)');
    ctx.strokeStyle = wake;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(h.pos.x, h.pos.y);
    ctx.lineTo(h.pos.x - Math.cos(h.angle) * Math.min(90, len), h.pos.y - Math.sin(h.angle) * Math.min(90, len));
    ctx.stroke();
    // head
    ctx.translate(h.pos.x, h.pos.y);
    ctx.rotate(h.angle);
    glow(ctx, 0, 0, 22, TEAL, 0.5);
    ctx.fillStyle = GOLD;
    ctx.strokeStyle = '#7a5a22';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(3, -6);
    ctx.lineTo(4, -3);
    ctx.lineTo(-2, -5);
    ctx.lineTo(-1, -2);
    ctx.lineTo(-7, -2.4);
    ctx.lineTo(-7, 2.4);
    ctx.lineTo(-1, 2);
    ctx.lineTo(-2, 5);
    ctx.lineTo(4, 3);
    ctx.lineTo(3, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawEcho(ctx: CanvasRenderingContext2D, e: UndertowEcho, s: GameState, t: number): void {
  const ret = e.returning;
  const col = ret ? '#22f0ff' : '#14b8a6';
  const p = s.player.pos;
  ctx.save();
  // tether
  ctx.strokeStyle = ret ? 'rgba(34,240,255,0.7)' : 'rgba(20,184,166,0.35)';
  ctx.lineWidth = ret ? 2.4 : 1.4;
  ctx.setLineDash(ret ? [] : [6, 6]);
  ctx.lineDashOffset = -t * 30;
  ctx.beginPath();
  ctx.moveTo(e.pos.x, e.pos.y);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // trail
  if (ret && e.trailPoints.length > 1) {
    ctx.strokeStyle = 'rgba(34,240,255,0.5)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    e.trailPoints.forEach((tp, i) => (i === 0 ? ctx.moveTo(tp.x, tp.y) : ctx.lineTo(tp.x, tp.y)));
    ctx.stroke();
  }
  // stun radius hint
  ctx.strokeStyle = ret ? 'rgba(34,240,255,0.35)' : 'rgba(20,184,166,0.18)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.arc(e.pos.x, e.pos.y, e.stunRadius, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  // silhouette
  ctx.translate(e.pos.x, e.pos.y);
  ctx.rotate(s.player.facingAngle);
  ctx.globalAlpha = ret ? 0.85 : 0.42 + 0.12 * Math.sin(t * 6);
  glow(ctx, 0, 0, 30, col, 0.5);
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.ellipse(0, 0, 9, 13, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(2, 0, 6.5, 6.5, 0, 0, TAU);
  ctx.fillStyle = ret ? '#ccfbff' : '#0f766e';
  ctx.fill();
  ctx.fillStyle = col;
  ctx.beginPath(); // drowned cloak wisps
  ctx.moveTo(-6, -9);
  ctx.lineTo(-24, -4 + Math.sin(t * 7) * 3);
  ctx.lineTo(-18, 0);
  ctx.lineTo(-24, 4 - Math.sin(t * 7) * 3);
  ctx.lineTo(-6, 9);
  ctx.closePath();
  ctx.globalAlpha *= 0.6;
  ctx.fill();
  if (ret) {
    ctx.strokeStyle = '#ccfbff';
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1.4;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(-14, i * 5);
      ctx.lineTo(-40 - Math.abs(i) * 6, i * 6);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** executeThreshold may be an absolute HP value or a 0..1 fraction of max HP. */
function execHp(d: EnemyDummy): number {
  return d.executeThreshold <= 1 ? d.executeThreshold * d.maxHp : d.executeThreshold;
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
      ctx.fillRect(-il / 2, -iw / 2 - 0, il, Math.max(2, w * f));
      // border
      ctx.strokeStyle = `rgba(244,63,94,${0.7 + 0.3 * pulse})`;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(-arm, -w / 2, arm * 2, w);
      ctx.strokeStyle = `rgba(245,200,107,${0.55 + 0.3 * pulse})`;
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
    ctx.strokeStyle = 'rgba(245,200,107,0.25)';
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
    for (const [col, k] of [[CRIMSON, 1], [GOLD, 0.35]] as const) {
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
  const hpF = Math.max(0, Math.min(1, d.hp / d.maxHp));
  const exec = d.hp <= execHp(d);
  // shadow
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ellipse(ctx, x - 2, y + r * 0.5, r * 1.1, r * 0.7);
  ctx.fill();
  // mannequin body: armored training champion
  ctx.translate(x, y);
  const flash = d.hitFlash > 0 ? Math.min(1, d.hitFlash * 3) : 0;
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r * 1.2);
  g.addColorStop(0, '#6b7a82');
  g.addColorStop(1, '#2b373d');
  ctx.fillStyle = g;
  ctx.strokeStyle = exec ? CRIMSON : '#94a3b8';
  ctx.lineWidth = 1.6;
  ellipse(ctx, 0, 0, r, r * 0.92);
  ctx.fill();
  ctx.stroke();
  // pauldrons
  ctx.fillStyle = '#425058';
  ellipse(ctx, 0, -r * 0.85, r * 0.45, r * 0.3);
  ctx.fill();
  ellipse(ctx, 0, r * 0.85, r * 0.45, r * 0.3);
  ctx.fill();
  // helm
  ctx.fillStyle = '#556168';
  ellipse(ctx, 0, 0, r * 0.52, r * 0.52);
  ctx.fill();
  ctx.fillStyle = exec ? CRIMSON : '#9fb3bb';
  ctx.fillRect(-r * 0.4, -1.2, r * 0.8, 2.4); // visor slit
  if (flash > 0) {
    ctx.globalAlpha = flash * 0.7;
    ctx.fillStyle = '#fff';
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

  // stun ring
  if (d.stunnedTimer > 0) {
    ctx.save();
    ctx.translate(x, y - r - 26);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const a = t * 6 + (i * TAU) / 3;
      ctx.fillStyle = GOLD;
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

  // overhead segmented HP bar
  const bw = Math.max(54, r * 2.6);
  const bh = 7;
  const bx = x - bw / 2;
  const by = y - r - 18;
  ctx.save();
  ctx.fillStyle = 'rgba(3,8,12,0.85)';
  ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
  const fillCol = exec ? CRIMSON : '#34d399';
  ctx.fillStyle = fillCol;
  if (exec) {
    ctx.shadowColor = CRIMSON;
    ctx.shadowBlur = 8 + 6 * Math.sin(t * 10);
  }
  ctx.fillRect(bx, by, bw * hpF, bh);
  ctx.shadowBlur = 0;
  // segments
  ctx.strokeStyle = 'rgba(3,8,12,0.8)';
  ctx.lineWidth = 1;
  const segs = 6;
  ctx.beginPath();
  for (let i = 1; i < segs; i++) {
    ctx.moveTo(bx + (bw * i) / segs, by);
    ctx.lineTo(bx + (bw * i) / segs, by + bh);
  }
  ctx.stroke();
  // execute threshold notch
  const tf = Math.max(0, Math.min(1, execHp(d) / d.maxHp));
  const nxp = bx + bw * tf;
  ctx.shadowColor = GOLD;
  ctx.shadowBlur = 6;
  ctx.fillStyle = exec ? '#fff' : GOLD;
  ctx.fillRect(nxp - 1, by - 4, 2, bh + 8);
  ctx.shadowBlur = 0;
  ctx.restore();

  // pulsing X mark
  if (exec) {
    ctx.save();
    ctx.translate(bx + bw + 11, by + bh / 2);
    const pu = 0.75 + 0.25 * Math.sin(t * 10);
    ctx.scale(pu, pu);
    ctx.strokeStyle = CRIMSON;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.shadowColor = CRIMSON;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(-5, -5); ctx.lineTo(5, 5);
    ctx.moveTo(5, -5); ctx.lineTo(-5, 5);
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
  ctx.fillStyle = 'rgba(4,14,18,0.9)';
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
  ctx.fillStyle = '#05090c';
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
  const vg = ctx.createRadialGradient(viewportW / 2, viewportH / 2, Math.min(viewportW, viewportH) * 0.45, viewportW / 2, viewportH / 2, Math.hypot(viewportW, viewportH) * 0.6);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, viewportW, viewportH);
  if (p.hitFlashTimer > 0) {
    ctx.fillStyle = `rgba(255,40,80,${Math.min(0.3, p.hitFlashTimer)})`;
    ctx.fillRect(0, 0, viewportW, viewportH);
  }
  ctx.restore();

  // cursor — tints crimson over an execute-ready enemy
  let hovering = false;
  for (const d of state.dummies) {
    if (!d.alive || d.hp > execHp(d)) continue;
    if (Math.hypot(d.pos.x - cursorWorld.x, d.pos.y - cursorWorld.y) <= d.radius + 6) {
      hovering = true;
      break;
    }
  }
  drawCursor(ctx, cursorScreen, settings.cursorScale, hovering ? CRIMSON : '#5eead4');
}
