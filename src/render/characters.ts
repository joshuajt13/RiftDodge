/**
 * RiftDodge — Vaelor, Abyssal Harpooner (100% original art, drawn procedurally).
 * Top-down grounded humanoid with alternating boots, cloak, hood, bone-gold harpoon.
 * World-space; call inside the camera transform. Local frame: +x = facing.
 */
import type { GameState, PlayerState } from '../types/game';
import { VAELOR_CHAMPION } from '../types/game';

const TAU = Math.PI * 2;
export const Q_MIN_RANGE = 360;
export const Q_MAX_RANGE = 760;
const TEAL = VAELOR_CHAMPION.primaryColor;
const GOLD = VAELOR_CHAMPION.accentColor;
const CRIMSON = VAELOR_CHAMPION.executeColor;

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
}

function glowDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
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

/** Current Q hook range for a given charge time. */
export function qRangeFor(p: PlayerState): number {
  const f = Math.min(1, p.qChargeTime / Math.max(0.001, p.qMaxCharge));
  return Q_MIN_RANGE + (Q_MAX_RANGE - Q_MIN_RANGE) * f;
}

interface Pose {
  moving: number; // 0..1 stride amount
  phase: number;
  chargeF: number; // 0..1 Q charge
  castF: number; // 0..1 cast anim fraction
}

function drawBoot(ctx: CanvasRenderingContext2D, x: number, y: number, planted: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#0b1115';
  ctx.strokeStyle = planted ? 'rgba(245,200,107,0.55)' : 'rgba(245,200,107,0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-5.5, -3.2);
  ctx.quadraticCurveTo(0, -4.6, 5.5, -2.4);
  ctx.quadraticCurveTo(8, 0, 5.5, 2.4);
  ctx.quadraticCurveTo(0, 4.4, -5.5, 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1b2a30';
  ctx.beginPath();
  ctx.ellipse(3.6, 0, 2.6, 2.2, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawHarpoon(ctx: CanvasRenderingContext2D, pose: Pose, t: number): void {
  const pull = pose.chargeF * 9;
  const thrust = pose.castF * 8;
  const hx = 9 - pull + thrust;
  const hy = 9;
  ctx.strokeStyle = '#13262c';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.strokeStyle = '#3a2d1f';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(hx - 14, hy);
  ctx.lineTo(hx + 20, hy);
  ctx.stroke();
  ctx.save();
  ctx.translate(hx + 20, hy);
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = '#7a5a22';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(3, -4.5);
  ctx.lineTo(4, -2.4);
  ctx.lineTo(-1, -3.8);
  ctx.lineTo(0, -1.8);
  ctx.lineTo(-4, -2);
  ctx.lineTo(-4, 2);
  ctx.lineTo(0, 1.8);
  ctx.lineTo(-1, 3.8);
  ctx.lineTo(4, 2.4);
  ctx.lineTo(3, 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  if (pose.chargeF > 0) {
    const pulse = 0.7 + 0.3 * Math.sin(t * 20);
    glowDot(ctx, 12, 0, 8 + pose.chargeF * 20, TEAL, (0.35 + pose.chargeF * 0.6) * pulse);
    glowDot(ctx, 12, 0, 4 + pose.chargeF * 6, '#fff3c4', 0.5 + pose.chargeF * 0.4);
  }
  ctx.restore();
  ctx.fillStyle = '#c9b38a';
  ctx.beginPath();
  ctx.arc(hx, hy, 2.4, 0, TAU);
  ctx.fill();
}

/** Draws the whole champion body at origin facing +x (caller transforms). */
function drawBody(ctx: CanvasRenderingContext2D, pose: Pose, t: number, hitFlash: number, submerge: number): void {
  const stride = 7 * pose.moving;
  const s = Math.sin(pose.phase);
  const lx = s * stride;
  const rx = -s * stride;
  const wide = pose.moving < 0.05 ? 1.6 : 0;
  ctx.save();
  if (submerge > 0) ctx.globalAlpha *= 1 - submerge * 0.35;
  drawBoot(ctx, lx, -6.5 - wide, -s > 0);
  drawBoot(ctx, rx, 6.5 + wide, s > 0);

  const m = pose.moving;
  const sway = Math.sin(t * 5 + pose.phase * 0.5) * (2 + m * 3);
  ctx.fillStyle = '#0a1e25';
  ctx.beginPath();
  ctx.moveTo(-2, -12);
  ctx.quadraticCurveTo(-16 - m * 6, -14 + sway, -26 - m * 8, -8 + sway);
  ctx.lineTo(-22 - m * 6, -4 + sway * 0.6);
  ctx.lineTo(-29 - m * 8, -1 + sway * 0.4);
  ctx.lineTo(-22 - m * 6, 3 + sway * 0.4);
  ctx.lineTo(-28 - m * 8, 8 + sway);
  ctx.quadraticCurveTo(-16 - m * 6, 14 + sway, -2, 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(20,184,166,0.16)';
  ctx.beginPath();
  ctx.moveTo(-4, -8);
  ctx.quadraticCurveTo(-16, -8 + sway * 0.6, -22, -2 + sway * 0.3);
  ctx.quadraticCurveTo(-16, 6 + sway * 0.6, -4, 8);
  ctx.closePath();
  ctx.fill();

  const g = ctx.createLinearGradient(0, -12, 0, 12);
  g.addColorStop(0, '#12333b');
  g.addColorStop(1, '#0a2229');
  ctx.fillStyle = g;
  ellipse(ctx, 0, 0, 9, 13);
  ctx.fill();
  ctx.strokeStyle = 'rgba(245,200,107,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#17434b';
  ellipse(ctx, 0, -12, 6.5, 4.2, -0.3);
  ctx.fill();
  ctx.stroke();
  ellipse(ctx, 0, 12, 6.5, 4.2, 0.3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.fillRect(-1, -14, 2, 3);
  ctx.strokeStyle = 'rgba(245,200,107,0.5)';
  ctx.beginPath();
  ctx.moveTo(-3, -9);
  ctx.lineTo(-3, 9);
  ctx.stroke();

  ctx.fillStyle = '#c9b38a';
  ctx.beginPath();
  ctx.arc(-s * stride * 0.6 + 1, -11, 2.2, 0, TAU);
  ctx.fill();

  drawHarpoon(ctx, pose, t);

  ctx.fillStyle = '#071318';
  ellipse(ctx, 2, 0, 7.2, 6.8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,184,166,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#0b1f26';
  ctx.beginPath();
  ctx.moveTo(8, -4);
  ctx.lineTo(10.5, 0);
  ctx.lineTo(8, 4);
  ctx.lineTo(5, 0);
  ctx.closePath();
  ctx.fill();
  glowDot(ctx, 8.6, -2.3, 3.5, '#5eead4', 0.8);
  glowDot(ctx, 8.6, 2.3, 3.5, '#5eead4', 0.8);
  ctx.fillStyle = '#d5fff7';
  ctx.fillRect(8, -3, 1.6, 1.4);
  ctx.fillRect(8, 1.6, 1.6, 1.4);

  if (hitFlash > 0) {
    ctx.globalAlpha = Math.min(0.6, hitFlash);
    ctx.fillStyle = '#ff5d7a';
    ellipse(ctx, 0, 0, 12, 15);
    ctx.fill();
  }
  ctx.restore();
}

function drawQIndicator(ctx: CanvasRenderingContext2D, p: PlayerState, t: number): void {
  const range = qRangeFor(p);
  const f = Math.min(1, p.qChargeTime / Math.max(0.001, p.qMaxCharge));
  const w = 8;
  ctx.save();
  ctx.translate(p.pos.x, p.pos.y);
  ctx.rotate(p.qAimAngle);
  ctx.strokeStyle = 'rgba(94,234,212,0.25)';
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 6]);
  ctx.strokeRect(14, -w, Q_MAX_RANGE - 14, w * 2);
  ctx.setLineDash([]);
  const gr = ctx.createLinearGradient(14, 0, range, 0);
  gr.addColorStop(0, 'rgba(20,184,166,0.08)');
  gr.addColorStop(1, `rgba(245,200,107,${0.14 + f * 0.2})`);
  ctx.fillStyle = gr;
  ctx.fillRect(14, -w, range - 14, w * 2);
  ctx.strokeStyle = `rgba(94,234,212,${0.6 + f * 0.3})`;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(14, -w, range - 14, w * 2);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(range - 12, -w - 4);
  ctx.lineTo(range + 4, 0);
  ctx.lineTo(range - 12, w + 4);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(245,200,107,0.5)';
  ctx.lineWidth = 1;
  for (let r = Q_MIN_RANGE; r <= range; r += 100) {
    ctx.beginPath();
    ctx.moveTo(r, -w - 3);
    ctx.lineTo(r, w + 3);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(245,200,107,0.9)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(range * 0.5, -w - 8);
  if (Math.cos(p.qAimAngle) < 0) ctx.rotate(Math.PI);
  ctx.fillText(`${Math.round(range)}u`, 0, 0);
  ctx.restore();
  ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 14);
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(range, 0, 3, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawWSurge(ctx: CanvasRenderingContext2D, p: PlayerState, t: number): number {
  if (p.wActiveTimer <= 0) return 0;
  const f = Math.min(1, p.wActiveTimer / Math.max(0.001, p.wDuration));
  const fade = Math.min(1, f * 4, (1 - f) * 8 + 0.4);
  ctx.save();
  ctx.translate(p.pos.x, p.pos.y);
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
  g.addColorStop(0, `rgba(6,40,50,${0.85 * fade})`);
  g.addColorStop(0.7, `rgba(14,116,125,${0.45 * fade})`);
  g.addColorStop(1, 'rgba(14,116,125,0)');
  ctx.fillStyle = g;
  ellipse(ctx, 0, 2, 34, 24);
  ctx.fill();
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.9 + i / 3) % 1;
    ctx.strokeStyle = `rgba(94,234,212,${(1 - ph) * 0.6 * fade})`;
    ellipse(ctx, 0, 2, 12 + ph * 28, 8 + ph * 19);
    ctx.stroke();
  }
  ctx.strokeStyle = `rgba(167,255,240,${0.65 * fade})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const a = t * 2.4 + (i * TAU) / 4;
    ctx.beginPath();
    ctx.ellipse(0, 2, 26, 18, 0, a, a + 0.7);
    ctx.stroke();
  }
  ctx.setLineDash([9, 7]);
  ctx.lineDashOffset = -t * 18;
  ctx.strokeStyle = `rgba(94,234,212,${0.5 * fade})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 92, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  return 0.6 * fade;
}

function drawRHalo(ctx: CanvasRenderingContext2D, p: PlayerState, t: number): void {
  if (p.rResetTimer <= 0) return;
  const f = Math.min(1, p.rResetTimer / Math.max(0.001, p.rResetMaxTimer));
  const pulse = 0.65 + 0.35 * Math.sin(t * 8);
  ctx.save();
  ctx.translate(p.pos.x, p.pos.y + 4);
  ctx.globalAlpha = (0.35 + 0.4 * f) * pulse;
  ctx.lineWidth = 2;
  ctx.strokeStyle = CRIMSON;
  ellipse(ctx, 0, 0, 28, 19);
  ctx.stroke();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.2;
  ellipse(ctx, 0, 0, 33, 23);
  ctx.setLineDash([6, 8]);
  ctx.lineDashOffset = t * 20;
  ctx.stroke();
  ctx.setLineDash([]);
  const n = Math.max(1, p.rResetCharges);
  for (let i = 0; i < n; i++) {
    const a = t * 3 + (i * TAU) / n;
    ctx.fillStyle = i % 2 ? GOLD : CRIMSON;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 30, Math.sin(a) * 21, 2.4, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function drawChampion(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  timeSec: number,
  showHitboxes: boolean,
): void {
  const p = state.player;
  const t = timeSec;
  ctx.save();
  ctx.lineJoin = 'round';

  for (const a of p.afterimages) {
    if (a.alpha <= 0.01) continue;
    ctx.save();
    ctx.translate(a.pos.x, a.pos.y);
    ctx.rotate(a.angle);
    ctx.globalAlpha = Math.min(1, a.alpha) * 0.5;
    ctx.fillStyle = a.color;
    ellipse(ctx, 0, 0, 10, 14);
    ctx.fill();
    ctx.restore();
  }

  if (p.qCharging) drawQIndicator(ctx, p, t);

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ellipse(ctx, p.pos.x - 2, p.pos.y + 7, 17, 11);
  ctx.fill();
  ctx.restore();

  const submerge = drawWSurge(ctx, p, t);
  drawRHalo(ctx, p, t);

  const speedF = Math.min(1, Math.hypot(p.vel.x, p.vel.y) / Math.max(1, p.baseSpeed));
  const moving = p.isMoving && !p.isStopped ? Math.max(0.35, speedF) : speedF * 0.5;
  const chargeF = p.qCharging ? Math.min(1, p.qChargeTime / Math.max(0.001, p.qMaxCharge)) : 0;
  const castF = p.castAnimTimer > 0 ? Math.min(1, p.castAnimTimer / 0.25) : 0;
  const isDash = p.eDashTimer > 0;
  const pose: Pose = {
    moving: isDash ? 1 : moving,
    phase: p.walkPhase,
    chargeF,
    castF: p.castKind === 'q_cast' ? castF : 0,
  };

  ctx.save();
  ctx.translate(p.pos.x, p.pos.y);
  ctx.rotate(p.qCharging ? p.qAimAngle : p.facingAngle);
  if (isDash) {
    ctx.translate(4, 0);
    ctx.scale(1.12, 0.9);
  }
  if (p.invulnTimer > 0 && Math.floor(t * 20) % 2 === 0) ctx.globalAlpha = 0.55;
  drawBody(ctx, pose, t, p.hitFlashTimer, submerge);
  ctx.restore();

  if (submerge > 0) {
    ctx.save();
    ctx.globalAlpha = submerge * 0.6;
    const g = ctx.createRadialGradient(p.pos.x, p.pos.y + 6, 2, p.pos.x, p.pos.y + 6, 22);
    g.addColorStop(0, 'rgba(94,234,212,0.5)');
    g.addColorStop(1, 'rgba(14,116,125,0)');
    ctx.fillStyle = g;
    ellipse(ctx, p.pos.x, p.pos.y + 6, 24, 16);
    ctx.fill();
    ctx.restore();
  }

  if (showHitboxes) {
    ctx.strokeStyle = 'rgba(94,234,212,0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, p.radius, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245,200,107,0.5)';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, p.grazeRadius, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/** Main-menu showcase: Vaelor walking on a weathered stone rift pedestal. */
export function renderChampionPreview(ctx: CanvasRenderingContext2D, width: number, height: number, timeSec: number): void {
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  const cx = width / 2;
  const cy = height * 0.58;
  const sc = Math.min(width, height) / 110;

  const bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(width, height) * 0.7);
  bg.addColorStop(0, 'rgba(20,184,166,0.18)');
  bg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(cx, cy + 14 * sc);
  const rx = 48 * sc;
  const ry = 20 * sc;
  ctx.fillStyle = '#0a1013';
  ellipse(ctx, 0, 7 * sc, rx, ry);
  ctx.fill();
  ctx.fillStyle = '#25323a';
  ellipse(ctx, 0, 0, rx, ry);
  ctx.fill();
  ctx.strokeStyle = 'rgba(245,200,107,0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  for (let i = -3; i <= 3; i++) {
    const u = i * 0.28;
    const h = ry * Math.sqrt(Math.max(0, 1 - u * u));
    ctx.beginPath();
    ctx.moveTo(u * rx, -h);
    ctx.lineTo(u * rx, h);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-rx, 0);
  ctx.lineTo(rx, 0);
  ctx.stroke();
  ctx.fillStyle = 'rgba(74,140,90,0.35)';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.4;
    ellipse(ctx, Math.cos(a) * rx * 0.95, Math.sin(a) * ry * 0.95, 4 * sc, 1.8 * sc);
    ctx.fill();
  }
  ctx.restore();

  const phase = timeSec * 6.2;
  const bob = Math.abs(Math.sin(phase)) * 1.2;
  const k = sc * 1.4;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ellipse(ctx, -2, 8, 17, 11);
  ctx.fill();
  ctx.translate(0, -bob);
  ctx.rotate(-0.35 + Math.sin(timeSec * 0.5) * 0.15);
  const charging = Math.sin(timeSec * 1.3) > 0.8 ? 0.8 : 0;
  drawBody(ctx, { moving: 1, phase, chargeF: charging, castF: 0 }, timeSec, 0, 0);
  ctx.restore();
  ctx.restore();
}
