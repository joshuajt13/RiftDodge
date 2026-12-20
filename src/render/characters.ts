/**
 * RiftDodge — Vaelor, Abyssal Harpooner (100% original procedural art — zero external IP).
 * Drowned spectral pirate-captain presentation (D-012): weathered tricorne hat
 * with harbor-brass trim and sea-green plume, sea-scarf collar, deep sea-emerald
 * & maritime navy captain's longcoat with brass buttons and buckled leather
 * baldric, barnacled sea-iron armor, and a big curved barbed fishing hook
 * pulsing with bioluminescent sea-green ocean energy.
 * Top-down grounded humanoid. World-space; call inside the camera transform.
 * Local frame: +x = facing.
 */
import type { GameState, PlayerState } from '../types/game';

const TAU = Math.PI * 2;
export const Q_MIN_RANGE = 360;
export const Q_MAX_RANGE = 760;

/* Spectral sea-phantom palette (D-007): drowned harbor sea-greens + tarnished brass. */
const SEA_GREEN = '#2ef2b2';
const SEA_GREEN_SOFT = '#d1fae5';
const EMERALD = '#10b981';
const ABYSS_DARK = '#051d1c';
const ABYSS_MID = '#0a352f';
const PAULDRON_DARK = '#0d3f36';
const PAULDRON_LIGHT = '#155e4e';
const BRASS = '#e8b954';
const CRIMSON = '#f43f5e';

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
}

function glowDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
  if (r <= 0 || alpha <= 0) return;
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

/** Sea-iron boot with tarnished brass toe cap and barnacle flecks. */
function drawBoot(ctx: CanvasRenderingContext2D, x: number, y: number, planted: boolean, t: number): void {
  ctx.save();
  ctx.translate(x, y);
  const g = ctx.createLinearGradient(-6, -4, 7, 4);
  g.addColorStop(0, '#0a2422');
  g.addColorStop(1, '#03100f');
  ctx.fillStyle = g;
  ctx.strokeStyle = planted ? 'rgba(232,185,84,0.6)' : 'rgba(46,242,178,0.38)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-5.8, -3.4);
  ctx.quadraticCurveTo(0, -4.9, 5.8, -2.6);
  ctx.quadraticCurveTo(8.4, 0, 5.8, 2.6);
  ctx.quadraticCurveTo(0, 4.7, -5.8, 3.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Tarnished harbor-brass toe cap
  ctx.fillStyle = '#8a6a2c';
  ctx.beginPath();
  ctx.ellipse(4, 0, 2.8, 2.3, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(46,242,178,0.4)';
  ctx.beginPath();
  ctx.ellipse(4.2, -0.4, 1.4, 1.1, 0, 0, TAU);
  ctx.fill();
  // Wet barnacle fleck
  ctx.fillStyle = 'rgba(209,250,229,0.45)';
  ctx.beginPath();
  ctx.arc(-2.4 + Math.sin(t * 0.7 + y) * 0.2, -1.2, 0.8, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * Split, flared, tattered brine-soaked captain's longcoat tails streaming behind
 * Vaelor (-x): dark maritime navy outer cloth with deep sea-emerald lining,
 * tarnished brass coat buttons, glowing frayed hems, and drifting emerald mist.
 */
function drawCloak(ctx: CanvasRenderingContext2D, pose: Pose, t: number): void {
  const m = pose.moving;
  const sway = Math.sin(t * 5 + pose.phase * 0.5) * (2 + m * 3);
  const billow = Math.sin(t * 6.4 + 1.3) * (1 + m * 2.2);
  const reach = 27 + m * 11;

  ctx.save();
  for (const s of [-1, 1] as const) {
    const ssway = sway * (s < 0 ? 1 : 0.86);
    // Flared maritime navy outer coattail panel
    const outer = ctx.createLinearGradient(0, s * 4, -reach, s * 20);
    outer.addColorStop(0, '#0a2c3d');
    outer.addColorStop(0.5, '#071c2b');
    outer.addColorStop(1, '#030f18');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.moveTo(-1.5, s * 3.5);
    ctx.quadraticCurveTo(-10, s * 7.5 + ssway * 0.4, -reach * 0.72, s * (13 + m * 2) + ssway);
    ctx.lineTo(-reach, s * (18 + m * 3) + ssway * 1.1 + billow * 0.5);
    ctx.lineTo(-reach * 0.93, s * 14.5 + ssway * 0.85);
    ctx.lineTo(-reach * 1.04, s * 11 + ssway * 0.65);
    ctx.lineTo(-reach * 0.94, s * 8 + ssway * 0.5);
    ctx.lineTo(-reach * 1.02, s * 4.2 + ssway * 0.35);
    ctx.lineTo(-reach * 0.84, s * 1.4 + ssway * 0.2);
    ctx.lineTo(-10, s * 1.2 + ssway * 0.12);
    ctx.lineTo(-1.5, s * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = `rgba(46,242,178,${0.34 + 0.14 * Math.sin(t * 4 + s)})`;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Deep sea-emerald inner lining / turned lapel along the inner split edge
    const lining = ctx.createLinearGradient(0, s * 2, -reach * 0.8, s * 9);
    lining.addColorStop(0, '#0f5a4a');
    lining.addColorStop(0.6, '#0a3d35');
    lining.addColorStop(1, '#062620');
    ctx.fillStyle = lining;
    ctx.beginPath();
    ctx.moveTo(-2, s * 2.0);
    ctx.quadraticCurveTo(-11, s * 3.4 + ssway * 0.2, -reach * 0.62, s * 5.2 + ssway * 0.4);
    ctx.lineTo(-reach * 0.82, s * 6.8 + ssway * 0.5);
    ctx.lineTo(-reach * 0.7, s * 3.2 + ssway * 0.28);
    ctx.lineTo(-11, s * 1.3 + ssway * 0.12);
    ctx.lineTo(-2, s * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(209,250,229,0.28)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Inner spectral sheen fold
    const sheen = ctx.createLinearGradient(-4, s * 4, -reach * 0.8, s * 12);
    sheen.addColorStop(0, 'rgba(46,242,178,0.2)');
    sheen.addColorStop(1, 'rgba(16,185,129,0)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.moveTo(-6, s * 5.5 + ssway * 0.25);
    ctx.quadraticCurveTo(-reach * 0.45, s * 8 + ssway * 0.5, -reach * 0.78, s * 12 + ssway * 0.8);
    ctx.quadraticCurveTo(-reach * 0.5, s * 13 + ssway * 0.9, -reach * 0.7, s * 15 + ssway);
    ctx.quadraticCurveTo(-18, s * 10 + ssway * 0.6, -6, s * 5.5 + ssway * 0.25);
    ctx.closePath();
    ctx.fill();

    // Tarnished brass coat buttons down each coattail
    for (let i = 0; i < 3; i++) {
      const u = 0.26 + i * 0.23;
      const bx = -8 - u * (reach - 8);
      const by = s * (4.4 + u * 8.4) + ssway * (0.4 + u * 0.5);
      ctx.fillStyle = BRASS;
      ctx.beginPath();
      ctx.arc(bx, by, 1.25, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#4c3612';
      ctx.beginPath();
      ctx.arc(bx, by, 0.5, 0, TAU);
      ctx.fill();
    }

    // Tattered brine-soaked strips trailing from the hem
    ctx.strokeStyle = 'rgba(16,185,129,0.5)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const baseY = s * (7 + i * 4) + ssway * 0.5;
      const flick = Math.sin(t * 7 + i * 1.7 + pose.phase + s) * 2.2;
      const len = 6 + m * 6 + (i === 1 ? 2 : 0);
      ctx.beginPath();
      ctx.moveTo(-reach * 0.88, baseY);
      ctx.quadraticCurveTo(-reach * 0.88 - len * 0.6, baseY + flick, -reach * 0.88 - len, baseY + flick * 1.4);
      ctx.stroke();
    }
  }

  // Center back vent seam between the two split coattails
  ctx.strokeStyle = 'rgba(2,10,14,0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(-reach * 0.72, sway * 0.2);
  ctx.stroke();

  // Drifting emerald mist wisps along the hem when walking / dashing
  if (m > 0.06) {
    const count = 5;
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1);
      const drift = ((t * (0.6 + m * 0.7) + i * 0.37) % 1 + 1) % 1;
      const wx = -8 - u * reach * 0.9 - drift * 8;
      const wy = Math.sin(t * 3.1 + i * 2.1 + pose.phase * 0.3) * (7 + m * 3) + (u - 0.5) * 10;
      const wr = 4 + m * 5 - drift * 2;
      glowDot(ctx, wx, wy, Math.max(2, wr), SEA_GREEN, (0.16 + m * 0.2) * (1 - drift) * 0.9);
    }
  }
  ctx.restore();
}

/** Deep-emerald notched, barnacle-accented shoulder pauldron with brass stud. */
function drawPauldron(ctx: CanvasRenderingContext2D, y: number, tilt: number, t: number): void {
  ctx.save();
  ctx.translate(0, y);
  ctx.rotate(tilt);
  const g = ctx.createLinearGradient(-6, -5, 5, 5);
  g.addColorStop(0, PAULDRON_LIGHT);
  g.addColorStop(0.55, PAULDRON_DARK);
  g.addColorStop(1, '#062620');
  ctx.fillStyle = g;
  ctx.strokeStyle = '#031614';
  ctx.lineWidth = 1.1;
  // Jagged notched pauldron silhouette
  ctx.beginPath();
  ctx.moveTo(-6.4, -5.2);
  ctx.lineTo(-1.5, -6.6);
  ctx.lineTo(4.8, -5.2);
  ctx.lineTo(7.2, -3.4);
  ctx.lineTo(5.6, -2.2);
  ctx.lineTo(7.8, -0.8);
  ctx.lineTo(5.5, 0.4);
  ctx.lineTo(7.0, 2.2);
  ctx.lineTo(4.2, 4.9);
  ctx.lineTo(-1.8, 6.4);
  ctx.lineTo(-6.2, 5.0);
  ctx.lineTo(-7.8, 2.4);
  ctx.lineTo(-6.2, 0.2);
  ctx.lineTo(-7.9, -2.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Sea-green rim light
  ctx.strokeStyle = 'rgba(46,242,178,0.45)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-6, -4.4);
  ctx.quadraticCurveTo(0, -6.2, 5.2, -4.2);
  ctx.stroke();
  // Barnacle clusters
  for (let i = 0; i < 4; i++) {
    const bx = -4 + (i % 2) * 5 + Math.sin(i * 2.3) * 1.2;
    const by = -2.4 + Math.floor(i / 2) * 3.5 + Math.cos(i * 1.7) * 0.8;
    ctx.fillStyle = i % 2 ? 'rgba(209,250,229,0.55)' : 'rgba(21,94,78,0.9)';
    ctx.beginPath();
    ctx.arc(bx, by, 1.05, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(2,12,12,0.55)';
    ctx.beginPath();
    ctx.arc(bx, by, 0.42, 0, TAU);
    ctx.fill();
  }
  // Tarnished brass stud
  ctx.fillStyle = BRASS;
  ctx.beginPath();
  ctx.arc(1.6, 0.2 + Math.sin(t * 2.4) * 0.2, 1.25, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * Drowned spectral pirate captain head: weathered dark sea-leather tricorne
 * (pointed front brim along +x, two upturned side brims, tarnished harbor-brass
 * trim + buckle, fluttering sea-green plume), sea-scarf collar, and fierce
 * bioluminescent eyes peeking from beneath the front brim.
 */
function drawHead(ctx: CanvasRenderingContext2D, pose: Pose, t: number): void {
  const m = pose.moving;
  const flutter = Math.sin(t * 6.2) * (1.2 + m * 1.8);

  // Sea-scarf / bandana collar knotted at the back of the neck
  ctx.save();
  const scarf = ctx.createLinearGradient(-6, -8, 3, 8);
  scarf.addColorStop(0, '#0f5a4a');
  scarf.addColorStop(0.55, '#0a3d35');
  scarf.addColorStop(1, '#062620');
  ctx.fillStyle = scarf;
  ctx.beginPath();
  ctx.moveTo(-5.6, -6.8);
  ctx.quadraticCurveTo(-1.4, -9.4, 2.8, -7.2);
  ctx.quadraticCurveTo(0.4, -1.6, 2.8, 7.2);
  ctx.quadraticCurveTo(-1.4, 9.4, -5.6, 6.8);
  ctx.quadraticCurveTo(-7.8, 0, -5.6, -6.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.5)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // Scarf knot and fluttering tails
  ctx.fillStyle = EMERALD;
  ctx.beginPath();
  ctx.arc(-6.2, 4.8, 2.0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#0b3c36';
  ctx.beginPath();
  ctx.arc(-6.2, 4.8, 1.0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-6.4, 5.2);
  ctx.quadraticCurveTo(-10.5, 5.4 + flutter * 0.6, -12.5, 3.4 + flutter);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-6.4, 5.6);
  ctx.quadraticCurveTo(-9.5, 7.2 + flutter * 0.5, -11.2, 7.6 + flutter);
  ctx.stroke();
  ctx.restore();

  // Shadowed drowned head / face beneath the hat
  const skin = ctx.createRadialGradient(4.6, -1.5, 1, 2, 0, 7.4);
  skin.addColorStop(0, '#123c38');
  skin.addColorStop(0.65, '#08211f');
  skin.addColorStop(1, '#031110');
  ctx.fillStyle = skin;
  ellipse(ctx, 2.2, 0, 7.4, 6.9);
  ctx.fill();

  // --- Weathered tricorne pirate hat ---
  ctx.save();
  // Brim underside shadow / silhouette (three corners)
  ctx.fillStyle = '#041314';
  ctx.beginPath();
  ctx.moveTo(13.4, 0);
  ctx.quadraticCurveTo(10, -5.6, 6.8, -7.6);
  ctx.lineTo(2.4, -11.2);
  ctx.lineTo(-2.6, -9.6);
  ctx.lineTo(-8.2, -4.6);
  ctx.lineTo(-9.8, 0);
  ctx.lineTo(-8.2, 4.6);
  ctx.lineTo(-2.6, 9.6);
  ctx.lineTo(2.4, 11.2);
  ctx.lineTo(6.8, 7.6);
  ctx.quadraticCurveTo(10, 5.6, 13.4, 0);
  ctx.closePath();
  ctx.fill();

  // Central weathered sea-leather crown
  const crown = ctx.createRadialGradient(1.2, -2.2, 1, 0.2, 0, 8.6);
  crown.addColorStop(0, '#143539');
  crown.addColorStop(0.45, '#0d2629');
  crown.addColorStop(1, '#08181a');
  ctx.fillStyle = crown;
  ctx.beginPath();
  ctx.ellipse(0.2, 0, 6.2, 7.2, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Crown top seam / worn leather crease
  ctx.strokeStyle = 'rgba(4,16,18,0.85)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-4.2, -2.2);
  ctx.quadraticCurveTo(0.6, 0, -4.2, 2.2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(209,250,229,0.12)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-3.4, -1.8);
  ctx.quadraticCurveTo(0.8, -0.2, -3.4, 1.8);
  ctx.stroke();

  // Two upturned side brims (left and right), weathered leather with brass trim
  for (const s of [-1, 1] as const) {
    const tilt = s * (0.4 + Math.sin(t * 1.4 + s) * 0.06);
    ctx.save();
    ctx.translate(0.4, 0);
    ctx.rotate(tilt);
    const side = ctx.createLinearGradient(0, s * 4, -2, s * 13);
    side.addColorStop(0, '#0d2629');
    side.addColorStop(0.55, '#0a1f21');
    side.addColorStop(1, '#08181a');
    ctx.fillStyle = side;
    ctx.beginPath();
    ctx.moveTo(4.2, s * 5.4);
    ctx.quadraticCurveTo(4.0, s * 9.4, 1.6, s * 12.2);
    ctx.lineTo(-1.6, s * 10.8);
    ctx.quadraticCurveTo(-4.8, s * 8.8, -5.8, s * 5.8);
    ctx.quadraticCurveTo(-1.4, s * 8.0, 4.2, s * 5.4);
    ctx.closePath();
    ctx.fill();
    // Brushed brass trim along the upturned outer brim edge
    ctx.strokeStyle = '#8a6a2c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(4.2, s * 5.4);
    ctx.quadraticCurveTo(4.0, s * 9.4, 1.6, s * 12.2);
    ctx.stroke();
    ctx.strokeStyle = BRASS;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(4.2, s * 5.4);
    ctx.quadraticCurveTo(4.0, s * 9.4, 1.6, s * 12.2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(247,220,138,0.85)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(3.9, s * 5.7);
    ctx.quadraticCurveTo(3.7, s * 9.2, 1.5, s * 11.8);
    ctx.stroke();
    // Subtle emerald rim light along the inner fold
    ctx.strokeStyle = 'rgba(46,242,178,0.3)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-5.4, s * 5.8);
    ctx.quadraticCurveTo(-1.4, s * 7.8, 3.8, s * 5.6);
    ctx.stroke();
    ctx.restore();
  }

  // Rear upturned brim fold
  ctx.fillStyle = '#071a1c';
  ctx.beginPath();
  ctx.moveTo(-3.4, -5.0);
  ctx.lineTo(-10.0, 0);
  ctx.lineTo(-3.4, 5.0);
  ctx.quadraticCurveTo(-5.6, 0, -3.4, -5.0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.7)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-3.4, -4.6);
  ctx.lineTo(-9.2, 0);
  ctx.lineTo(-3.4, 4.6);
  ctx.stroke();

  // Pointed front brim swept forward along +x (up-turned peak, eyes peek behind it)
  const front = ctx.createLinearGradient(8, 0, 13.8, 0);
  front.addColorStop(0, '#0d2629');
  front.addColorStop(0.65, '#113034');
  front.addColorStop(1, '#08181a');
  ctx.fillStyle = front;
  ctx.beginPath();
  ctx.moveTo(13.8, 0);
  ctx.quadraticCurveTo(11.6, -3.4, 8.8, -5.2);
  ctx.quadraticCurveTo(8.0, 0, 8.8, 5.2);
  ctx.quadraticCurveTo(11.6, 3.4, 13.8, 0);
  ctx.closePath();
  ctx.fill();
  // Front brim center ridge
  ctx.strokeStyle = 'rgba(4,14,16,0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(9.0, 0);
  ctx.lineTo(12.8, 0);
  ctx.stroke();
  // Tarnished harbor-brass trim along the pointed front brim edges
  ctx.strokeStyle = '#8a6a2c';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(8.6, -5.3);
  ctx.quadraticCurveTo(11.6, -3.4, 13.8, 0);
  ctx.quadraticCurveTo(11.6, 3.4, 8.6, 5.3);
  ctx.stroke();
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(8.6, -5.3);
  ctx.quadraticCurveTo(11.6, -3.4, 13.8, 0);
  ctx.quadraticCurveTo(11.6, 3.4, 8.6, 5.3);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(247,220,138,0.9)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(8.9, -4.7);
  ctx.quadraticCurveTo(11.5, -3.1, 13.3, 0);
  ctx.quadraticCurveTo(11.5, 3.1, 8.9, 4.7);
  ctx.stroke();
  // Small tarnished brass tip cap
  ctx.fillStyle = BRASS;
  ctx.beginPath();
  ctx.moveTo(14.0, 0);
  ctx.lineTo(12.0, -1.4);
  ctx.lineTo(12.0, 1.4);
  ctx.closePath();
  ctx.fill();

  // Tarnished brass hat-buckle clasp on the front-left crown
  ctx.save();
  ctx.translate(5.0, -1.2);
  ctx.rotate(0.18);
  ctx.fillStyle = BRASS;
  ctx.strokeStyle = '#4c3612';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.rect(-2.0, -1.7, 4.0, 3.4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#08181a';
  ctx.fillRect(-1.05, -0.8, 2.1, 1.6);
  ctx.fillStyle = 'rgba(247,220,138,0.9)';
  ctx.fillRect(-1.7, -1.45, 3.4, 0.55);
  ctx.restore();
  // Fluttering spectral sea-green plume tucked on the side of the hat
  ctx.save();
  ctx.translate(1.2, -9.0);
  ctx.rotate(-0.5 + Math.sin(t * 3.2) * 0.08);
  const plumeLen = 13 + m * 2.5;
  const plumeGrad = ctx.createLinearGradient(0, 0, -plumeLen, -3);
  plumeGrad.addColorStop(0, SEA_GREEN_SOFT);
  plumeGrad.addColorStop(0.35, SEA_GREEN);
  plumeGrad.addColorStop(0.75, EMERALD);
  plumeGrad.addColorStop(1, 'rgba(16,185,129,0.15)');
  for (let i = 0; i < 3; i++) {
    const spread = (i - 1) * (2.1 + m * 0.8);
    const tipX = -plumeLen - i * 1.6;
    const tipY = spread * 1.6 + Math.sin(t * 6.2 + i * 1.4) * (1.4 + m * 1.1) + flutter * 0.5;
    ctx.fillStyle = plumeGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(tipX * 0.45, spread * 0.6 - 2.4 + Math.sin(t * 5.2 + i) * 1.0, tipX, tipY);
    ctx.quadraticCurveTo(tipX * 0.5, spread * 0.6 + 2.4 + Math.sin(t * 5.6 + i) * 1.0, 0, 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(2,16,14,0.45)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
  // Quill spine + emerald glow
  ctx.strokeStyle = 'rgba(209,250,229,0.8)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0.4, 0.2);
  ctx.quadraticCurveTo(-plumeLen * 0.5, -1.6 + flutter * 0.3, -plumeLen, -2.4 + flutter * 0.6);
  ctx.stroke();
  glowDot(ctx, -plumeLen * 0.55, -1.2, 7.5, SEA_GREEN, 0.28 + 0.1 * Math.sin(t * 4));
  // Brass quill clasp
  ctx.fillStyle = BRASS;
  ctx.beginPath();
  ctx.arc(0.4, 0, 1.4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#4c3612';
  ctx.beginPath();
  ctx.arc(0.4, 0, 0.55, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.restore();

  // Intense bioluminescent spectral sea-green eyes peeking beneath the front brim
  const eyeGlow = 0.75 + 0.25 * Math.sin(t * 5.5);
  const trailLen = 4 + m * 5 + pose.chargeF * 4;
  // Shadowed brow sockets so the eyes read as glaring from beneath the brim
  ctx.fillStyle = 'rgba(2,10,10,0.7)';
  ellipse(ctx, 7.2, -3.15, 3.0, 1.7, -0.12);
  ctx.fill();
  ellipse(ctx, 7.2, 3.15, 3.0, 1.7, 0.12);
  ctx.fill();
  for (const ey of [-3.15, 3.15]) {
    const trail = ctx.createLinearGradient(6.8, ey, 6.8 - trailLen, ey * 1.1);
    trail.addColorStop(0, `rgba(46,242,178,${0.42 * eyeGlow})`);
    trail.addColorStop(1, 'rgba(46,242,178,0)');
    ctx.strokeStyle = trail;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(6.8, ey);
    ctx.quadraticCurveTo(6.8 - trailLen * 0.5, ey + Math.sin(t * 4 + ey) * 0.8, 6.8 - trailLen, ey * 1.1);
    ctx.stroke();
    glowDot(ctx, 7.5, ey, 5.4, SEA_GREEN, 0.85 * eyeGlow);
    ctx.fillStyle = SEA_GREEN;
    ctx.beginPath();
    ctx.ellipse(7.3, ey, 2.0, 1.05, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = SEA_GREEN_SOFT;
    ctx.beginPath();
    ctx.ellipse(7.55, ey, 0.98, 0.55, 0, 0, TAU);
    ctx.fill();
  }
}

/**
 * Big curved barbed fishing hook in the captain's right gauntlet:
 * rope-wrapped timber/brass grip, sea-iron shank, sweeping J-curve hook with
 * tarnished brass edge, sharp forward-pointing inner barb (+x), and pulsing
 * spectral sea-green ocean energy along the curve during Q charge / casts.
 */
function drawHarpoon(ctx: CanvasRenderingContext2D, pose: Pose, t: number): void {
  const pull = pose.chargeF * 10;
  const thrust = pose.castF * 10;
  const hx = 8 - pull + thrust;
  const hy = 9.5;
  const energy = Math.max(pose.chargeF, pose.castF);

  ctx.save();
  // Maritime navy sleeve / gauntlet arm reaching from shoulder to grip
  ctx.strokeStyle = '#0a2433';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 9.5);
  ctx.lineTo(hx - 3, hy);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(46,242,178,0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0.5, 8.4);
  ctx.lineTo(hx - 3.2, hy - 1.1);
  ctx.stroke();

  // Weathered turned-back sleeve cuff with brass trim
  ctx.save();
  ctx.translate(hx - 6.4, hy);
  const cuff = ctx.createLinearGradient(-2.4, -3, 2.4, 3);
  cuff.addColorStop(0, '#124a41');
  cuff.addColorStop(1, '#082a25');
  ctx.fillStyle = cuff;
  ctx.strokeStyle = 'rgba(232,185,84,0.8)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.6, 4.0, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(247,220,138,0.7)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.ellipse(0.7, 0, 1.6, 3.2, 0, -1.1, 1.1);
  ctx.stroke();
  ctx.restore();

  // Rope-wrapped weathered timber grip with brass ferrule and pommel
  ctx.strokeStyle = '#0b1f20';
  ctx.lineWidth = 6.2;
  ctx.beginPath();
  ctx.moveTo(hx - 8.5, hy);
  ctx.lineTo(hx + 2.2, hy);
  ctx.stroke();
  ctx.strokeStyle = '#3a2416';
  ctx.lineWidth = 4.4;
  ctx.beginPath();
  ctx.moveTo(hx - 8.0, hy);
  ctx.lineTo(hx + 2.0, hy);
  ctx.stroke();
  // Rope wraps (tarnished harbor rope)
  ctx.strokeStyle = 'rgba(201,160,90,0.85)';
  ctx.lineWidth = 1.15;
  for (let i = 0; i < 5; i++) {
    const wx = hx - 6.6 + i * 1.7;
    ctx.beginPath();
    ctx.moveTo(wx, hy - 2.1);
    ctx.lineTo(wx + 1.0, hy + 2.1);
    ctx.stroke();
  }
  // Brass ferrule where shank meets grip
  ctx.fillStyle = BRASS;
  ctx.beginPath();
  ctx.arc(hx + 2.2, hy, 2.6, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#4c3612';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.fillStyle = '#3a2a0e';
  ctx.beginPath();
  ctx.arc(hx + 2.2, hy, 1.0, 0, TAU);
  ctx.fill();
  // Brass pommel eyelet ring
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.arc(hx - 9.2, hy, 2.3, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = ABYSS_DARK;
  ctx.beginPath();
  ctx.arc(hx - 9.2, hy, 1.1, 0, TAU);
  ctx.fill();

  // Large curved J-shaped hook (barbed point sweeping forward along +x)
  const hookPath = (): void => {
    ctx.beginPath();
    ctx.moveTo(hx + 1.6, hy);
    ctx.quadraticCurveTo(hx + 5.5, hy - 1.4, hx + 9.5, hy - 1.6);
    ctx.bezierCurveTo(hx + 18.5, hy - 2.4, hx + 25.2, hy + 1.6, hx + 23.0, hy + 7.2);
    ctx.bezierCurveTo(hx + 21.5, hy + 10.8, hx + 17.0, hy + 12.2, hx + 13.4, hy + 10.6);
    ctx.bezierCurveTo(hx + 18.0, hy + 13.4, hx + 22.8, hy + 13.4, hx + 27.0, hy + 11.2);
  };

  // Sea-iron outer body of the hook
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#071a1c';
  ctx.lineWidth = 5.8;
  hookPath();
  ctx.stroke();
  ctx.strokeStyle = '#1b4744';
  ctx.lineWidth = 3.8;
  hookPath();
  ctx.stroke();
  // Tarnished brass / sea-steel edge highlight
  ctx.strokeStyle = 'rgba(232,185,84,0.9)';
  ctx.lineWidth = 1.5;
  hookPath();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(209,250,229,0.55)';
  ctx.lineWidth = 0.65;
  hookPath();
  ctx.stroke();

  // Sharpened hook point + inner barb pointing forward along +x
  const tipX = hx + 27.0;
  const tipY = hy + 11.2;
  ctx.fillStyle = '#e8d9a8';
  ctx.strokeStyle = '#3a2a0e';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(tipX + 4.4, tipY - 0.6);
  ctx.quadraticCurveTo(tipX + 1.2, tipY - 1.9, tipX - 2.4, tipY - 2.6);
  ctx.quadraticCurveTo(tipX + 0.2, tipY - 0.2, tipX - 0.8, tipY + 1.6);
  ctx.quadraticCurveTo(tipX + 1.6, tipY + 0.9, tipX + 4.4, tipY - 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Inner barb spike (points forward along +x, inside the hook curve)
  ctx.fillStyle = '#f7e6b0';
  ctx.beginPath();
  ctx.moveTo(hx + 24.0, hy + 8.6);
  ctx.lineTo(hx + 20.4, hy + 7.4);
  ctx.lineTo(hx + 22.4, hy + 10.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#3a2a0e';
  ctx.lineWidth = 0.55;
  ctx.stroke();

  // Spectral sea-green ocean energy pulsing along the barbed hook curve
  const pulse = 0.7 + 0.3 * Math.sin(t * (9 + energy * 9));
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(46,242,178,${0.22 + energy * 0.4 * pulse})`;
  ctx.lineWidth = 1.6 + energy * 0.6;
  hookPath();
  ctx.stroke();
  if (energy > 0.02) {
    glowDot(ctx, hx + 20.5, hy + 6.0, 10 + energy * 20, SEA_GREEN, (0.3 + energy * 0.5) * pulse);
    glowDot(ctx, hx + 26.5, hy + 10.6, 5 + energy * 9, SEA_GREEN_SOFT, 0.45 + energy * 0.4);
    ctx.strokeStyle = `rgba(46,242,178,${0.45 * pulse * energy})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(hx + 21.5, hy + 6.5, 9 + Math.sin(t * 9) * 1.3, 14, 0.3, 0, TAU);
    ctx.stroke();
  } else {
    glowDot(ctx, hx + 22.5, hy + 6.5, 5.5, SEA_GREEN, 0.16 * pulse);
  }

  // Sea-iron gauntlet hand gripping the rope handle
  const hand = ctx.createLinearGradient(hx - 3, hy - 3, hx + 2, hy + 3);
  hand.addColorStop(0, '#155e4e');
  hand.addColorStop(1, '#082a25');
  ctx.fillStyle = hand;
  ctx.strokeStyle = 'rgba(232,185,84,0.65)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(hx - 1.2, hy, 2.7, 3.1, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(209,250,229,0.28)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(hx - 2.8, hy - 1.0);
  ctx.lineTo(hx + 0.4, hy - 1.0);
  ctx.stroke();
  ctx.restore();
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

  // Tattered brine-soaked cloak trails behind the body
  drawCloak(ctx, pose, t);

  // Grounded sea-iron boots
  drawBoot(ctx, lx, -6.5 - wide, -s > 0, t);
  drawBoot(ctx, rx, 6.5 + wide, s > 0, t);

  // Deep sea-emerald & dark maritime navy captain's longcoat torso
  const g = ctx.createLinearGradient(0, -13, 0, 13);
  g.addColorStop(0, '#0e4a40');
  g.addColorStop(0.45, '#0a332d');
  g.addColorStop(0.72, '#0a2433');
  g.addColorStop(1, '#051824');
  ctx.fillStyle = g;
  ellipse(ctx, 0, 0, 9.4, 13.2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Flared longcoat skirt / tasset plates behind the hips
  ctx.fillStyle = '#071c2b';
  ctx.strokeStyle = 'rgba(46,242,178,0.38)';
  ctx.lineWidth = 0.8;
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(-6.4, s * 5.8);
    ctx.lineTo(-14.2, s * 6.8);
    ctx.lineTo(-11.6, s * 2.8);
    ctx.lineTo(-13.8, s * 0.6);
    ctx.lineTo(-7.2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232,185,84,0.55)';
    ctx.beginPath();
    ctx.moveTo(-13.6, s * 6.5);
    ctx.lineTo(-14.0, s * 7.4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(46,242,178,0.38)';
  }

  // Dark maritime navy coat lapels framing the chest
  for (const s of [-1, 1] as const) {
    ctx.fillStyle = '#071c2b';
    ctx.strokeStyle = 'rgba(232,185,84,0.4)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(8.2, s * 0.4);
    ctx.lineTo(4.4, s * 8.4);
    ctx.lineTo(1.2, s * 9.2);
    ctx.lineTo(2.2, s * 4.0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Sea-emerald lapel trim
    ctx.strokeStyle = 'rgba(46,242,178,0.45)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(7.6, s * 1.2);
    ctx.lineTo(4.4, s * 7.6);
    ctx.stroke();
  }
  // Front coat overlap seam
  ctx.strokeStyle = 'rgba(3,12,16,0.8)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(8.4, 0);
  ctx.lineTo(1.2, 0);
  ctx.stroke();

  // Barnacle flecks on the longcoat
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3;
    ctx.fillStyle = i % 2 ? 'rgba(209,250,229,0.3)' : 'rgba(21,94,78,0.8)';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 4.2 - 1.4, Math.sin(a) * 7.8, 0.85, 0, TAU);
    ctx.fill();
  }

  // Double-breasted tarnished brass coat buttons
  for (const s of [-1, 1] as const) {
    for (let i = 0; i < 3; i++) {
      const bx = 6.6 - i * 2.3;
      const by = s * 2.7;
      ctx.fillStyle = BRASS;
      ctx.beginPath();
      ctx.arc(bx, by, 1.15, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#4c3612';
      ctx.lineWidth = 0.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(247,220,138,0.85)';
      ctx.beginPath();
      ctx.arc(bx - 0.3, by - 0.3, 0.4, 0, TAU);
      ctx.fill();
    }
  }

  // Diagonal tarnished-brass buckled leather baldric across torso/shoulders
  ctx.save();
  // Dark leather strap body
  ctx.strokeStyle = '#1f1209';
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(-6.2, -10.9);
  ctx.lineTo(6.2, 10.9);
  ctx.stroke();
  ctx.strokeStyle = '#3a2416';
  ctx.lineWidth = 4.0;
  ctx.beginPath();
  ctx.moveTo(-6.2, -10.9);
  ctx.lineTo(6.2, 10.9);
  ctx.stroke();
  // Tarnished brass stitching along both edges
  ctx.strokeStyle = 'rgba(232,185,84,0.65)';
  ctx.lineWidth = 0.6;
  ctx.setLineDash([2.2, 2.0]);
  for (const off of [-1.55, 1.55]) {
    const nx = -off * 0.868;
    const ny = off * 0.497;
    ctx.beginPath();
    ctx.moveTo(-6.2 + nx, -10.9 + ny);
    ctx.lineTo(6.2 + nx, 10.9 + ny);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // Large central brass buckle + two shoulder buckles
  const bAng = Math.atan2(21.8, 12.4);
  const buckles: ReadonlyArray<readonly [number, number, number]> = [
    [0.2, 0.4, 1.15],
    [-4.2, -7.4, 0.72],
    [4.2, 7.4, 0.72],
  ];
  for (const [bx, by, bs] of buckles) {
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(bAng);
    ctx.fillStyle = BRASS;
    ctx.strokeStyle = '#4c3612';
    ctx.lineWidth = 0.7;
    ctx.fillRect(-2.3 * bs, -1.9 * bs, 4.6 * bs, 3.8 * bs);
    ctx.strokeRect(-2.3 * bs, -1.9 * bs, 4.6 * bs, 3.8 * bs);
    ctx.fillStyle = '#1f1209';
    ctx.fillRect(-1.2 * bs, -0.8 * bs, 2.4 * bs, 1.6 * bs);
    ctx.fillStyle = 'rgba(247,220,138,0.9)';
    ctx.fillRect(-2.0 * bs, -1.6 * bs, 4.0 * bs, 0.5 * bs);
    // Buckle prong
    ctx.strokeStyle = '#f7dc8a';
    ctx.lineWidth = 0.7 * bs;
    ctx.beginPath();
    ctx.moveTo(-1.2 * bs, 0);
    ctx.lineTo(0.8 * bs, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Subtle glowing sea-green runes etched into the coat rear
  const runePulse = 0.55 + 0.45 * Math.sin(t * 3.4 + pose.phase * 0.2);
  ctx.strokeStyle = `rgba(46,242,178,${0.55 * runePulse + 0.15})`;
  ctx.lineWidth = 1;
  ctx.lineCap = 'round';
  const rx0 = -2.6;
  for (let i = 0; i < 3; i++) {
    const ry = -5 + i * 5;
    ctx.beginPath();
    ctx.moveTo(rx0 - 2, ry - 1.4);
    ctx.lineTo(rx0 + 1.6, ry);
    ctx.lineTo(rx0 - 2, ry + 1.4);
    ctx.stroke();
  }
  glowDot(ctx, 0, 0, 14, SEA_GREEN, 0.1 * runePulse);

  // Off-hand weathered cuffed sleeve and gauntlet at the left flank
  ctx.strokeStyle = ABYSS_MID;
  ctx.lineWidth = 4.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.8, -10.4);
  ctx.lineTo(4.8, -11.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(46,242,178,0.35)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-0.4, -11.4);
  ctx.lineTo(4.4, -12.4);
  ctx.stroke();
  // Weathered turned cuff
  const cuffL = ctx.createLinearGradient(3.8, -14, 6, -9.5);
  cuffL.addColorStop(0, '#155e4e');
  cuffL.addColorStop(1, '#082a25');
  ctx.fillStyle = cuffL;
  ctx.strokeStyle = 'rgba(232,185,84,0.8)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(4.9, -11.5, 2.0, 2.7, -0.25, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Off-hand gauntlet
  ctx.fillStyle = '#0d3f36';
  ctx.strokeStyle = 'rgba(232,185,84,0.6)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(6.3, -11.7, 2.0, 1.7, -0.25, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Deep-emerald notched, barnacle-accented shoulder pauldrons (drawn last among armor)
  drawPauldron(ctx, -12, -0.32, t);
  drawPauldron(ctx, 12, 0.32, t);

  // Harpoon lance in gauntlet hand
  drawHarpoon(ctx, pose, t);

  // Hooded phantom head + brass rebreather + spectral eyes
  drawHead(ctx, pose, t);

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
  ctx.strokeStyle = 'rgba(46,242,178,0.25)';
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 6]);
  ctx.strokeRect(14, -w, Q_MAX_RANGE - 14, w * 2);
  ctx.setLineDash([]);
  const gr = ctx.createLinearGradient(14, 0, range, 0);
  gr.addColorStop(0, 'rgba(16,185,129,0.1)');
  gr.addColorStop(1, `rgba(232,185,84,${0.14 + f * 0.2})`);
  ctx.fillStyle = gr;
  ctx.fillRect(14, -w, range - 14, w * 2);
  ctx.strokeStyle = `rgba(46,242,178,${0.6 + f * 0.3})`;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(14, -w, range - 14, w * 2);
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(range - 12, -w - 4);
  ctx.lineTo(range + 4, 0);
  ctx.lineTo(range - 12, w + 4);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(232,185,84,0.5)';
  ctx.lineWidth = 1;
  for (let r = Q_MIN_RANGE; r <= range; r += 100) {
    ctx.beginPath();
    ctx.moveTo(r, -w - 3);
    ctx.lineTo(r, w + 3);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(232,185,84,0.92)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(range * 0.5, -w - 8);
  if (Math.cos(p.qAimAngle) < 0) ctx.rotate(Math.PI);
  ctx.fillText(`${Math.round(range)}u`, 0, 0);
  ctx.restore();
  ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 14);
  ctx.fillStyle = SEA_GREEN_SOFT;
  ctx.beginPath();
  ctx.arc(range, 0, 3, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * W Abyssal Surge — drowned ocean-dive effect:
 * dark abyssal whirlpool pool, concentric bioluminescent ripples,
 * circling spectral fin / wave-crest arcs, and ghostly harbor-mist camouflage ring.
 */
function drawWSurge(ctx: CanvasRenderingContext2D, p: PlayerState, t: number): number {
  if (p.wActiveTimer <= 0) return 0;
  const f = Math.min(1, p.wActiveTimer / Math.max(0.001, p.wDuration));
  const fade = Math.min(1, f * 4, (1 - f) * 8 + 0.4);
  ctx.save();
  ctx.translate(p.pos.x, p.pos.y);

  // 1. Dark abyssal whirlpool / water-pool beneath Vaelor
  const pool = ctx.createRadialGradient(0, 2, 2, 0, 2, 44);
  pool.addColorStop(0, `rgba(2,18,17,${0.92 * fade})`);
  pool.addColorStop(0.5, `rgba(5,42,38,${0.72 * fade})`);
  pool.addColorStop(0.82, `rgba(10,79,68,${0.4 * fade})`);
  pool.addColorStop(1, 'rgba(16,185,129,0)');
  ctx.fillStyle = pool;
  ellipse(ctx, 0, 3, 46, 33);
  ctx.fill();

  // Rotating whirlpool swirl arms
  ctx.save();
  ctx.translate(0, 3);
  ctx.rotate(t * 1.8);
  ctx.strokeStyle = `rgba(16,185,129,${0.35 * fade})`;
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    const a0 = (i * TAU) / 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 30, 21, 0, a0, a0 + 1.15);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Concentric bioluminescent sea-green water ripples
  for (let i = 0; i < 5; i++) {
    const ph = (t * 0.85 + i / 5) % 1;
    const rx = 8 + ph * 36;
    const ry = 5 + ph * 25;
    ctx.strokeStyle = `rgba(46,242,178,${(1 - ph) * 0.55 * fade})`;
    ctx.lineWidth = 1.8 - ph * 0.9;
    ellipse(ctx, 0, 3, rx, ry);
    ctx.stroke();
  }
  const corePulse = 0.65 + 0.35 * Math.sin(t * 6);
  ctx.strokeStyle = `rgba(209,250,229,${0.55 * fade * corePulse})`;
  ctx.lineWidth = 1.4;
  ellipse(ctx, 0, 3, 13 + corePulse * 2, 8 + corePulse * 1.4);
  ctx.stroke();

  // 3. Circling spectral fin / wave-crest arcs orbiting the pool
  for (let i = 0; i < 4; i++) {
    const a = t * 2.3 + (i * TAU) / 4;
    const fx = Math.cos(a) * 31;
    const fy = Math.sin(a) * 21 + 3;
    const depth = 0.65 + 0.35 * Math.sin(a);
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(a + Math.PI / 2);
    ctx.globalAlpha = (0.55 + 0.35 * depth) * fade;
    // Wave-crest arc
    ctx.strokeStyle = 'rgba(46,242,178,0.85)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(0, 0, 6, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    // Spectral fin blade
    const fin = ctx.createLinearGradient(0, -5, 0, 4);
    fin.addColorStop(0, SEA_GREEN_SOFT);
    fin.addColorStop(0.45, SEA_GREEN);
    fin.addColorStop(1, PAULDRON_DARK);
    ctx.fillStyle = fin;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.quadraticCurveTo(5.4, -1.5, 3.2, 4);
    ctx.quadraticCurveTo(0, 1.4, -2.6, 3.2);
    ctx.quadraticCurveTo(-3.6, -2.2, 0, -7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(209,250,229,0.6)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Ghostly sea-green harbor mist camouflage ring
  const mistAlpha = fade * (0.7 + 0.3 * Math.sin(t * 2.4));
  const veil = ctx.createRadialGradient(0, 0, 60, 0, 0, 96);
  veil.addColorStop(0, 'rgba(16,185,129,0)');
  veil.addColorStop(0.72, `rgba(46,242,178,${0.08 * mistAlpha})`);
  veil.addColorStop(0.9, `rgba(16,185,129,${0.16 * mistAlpha})`);
  veil.addColorStop(1, 'rgba(16,185,129,0)');
  ctx.fillStyle = veil;
  ellipse(ctx, 0, 0, 96, 96 * 0.78);
  ctx.fill();

  ctx.setLineDash([9, 7]);
  ctx.lineDashOffset = -t * 18;
  ctx.strokeStyle = `rgba(46,242,178,${0.55 * mistAlpha})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 92, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = `rgba(209,250,229,${0.28 * mistAlpha})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 88, 0, TAU);
  ctx.stroke();

  // Drifting harbor mist puffs around the camouflage ring
  for (let i = 0; i < 8; i++) {
    const a = -t * 0.6 + (i * TAU) / 8;
    const mr = 92 + Math.sin(t * 1.7 + i * 1.9) * 4;
    glowDot(
      ctx,
      Math.cos(a) * mr,
      Math.sin(a) * mr * 0.78,
      12 + Math.sin(t * 2 + i) * 3,
      SEA_GREEN,
      0.14 * mistAlpha,
    );
  }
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
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 1.2;
  ellipse(ctx, 0, 0, 33, 23);
  ctx.setLineDash([6, 8]);
  ctx.lineDashOffset = t * 20;
  ctx.stroke();
  ctx.setLineDash([]);
  const n = Math.max(1, p.rResetCharges);
  for (let i = 0; i < n; i++) {
    const a = t * 3 + (i * TAU) / n;
    ctx.fillStyle = i % 2 ? BRASS : CRIMSON;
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

  // Spectral wake trailing behind a Riptide Echo dash
  if (isDash) {
    ctx.save();
    const a = p.facingAngle + Math.PI;
    for (let i = 1; i <= 4; i++) {
      glowDot(
        ctx,
        p.pos.x + Math.cos(a) * i * 12,
        p.pos.y + Math.sin(a) * i * 12,
        9 - i * 1.4,
        SEA_GREEN,
        0.2 * (1 - i / 5),
      );
    }
    ctx.restore();
  }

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
    g.addColorStop(0, 'rgba(46,242,178,0.5)');
    g.addColorStop(1, 'rgba(16,185,129,0)');
    ctx.fillStyle = g;
    ellipse(ctx, p.pos.x, p.pos.y + 6, 24, 16);
    ctx.fill();
    ctx.restore();
  }

  if (showHitboxes) {
    ctx.strokeStyle = 'rgba(46,242,178,0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, p.radius, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232,185,84,0.55)';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, p.grazeRadius, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function pseudo(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Main-menu showcase: Vaelor walking on a drowned bay-harbor ocean-floor pedestal,
 * surrounded by gentle sea-green water ripples, drifting brine mist, and
 * shimmering harbor-lantern reflections.
 */
export function renderChampionPreview(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
): void {
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  const t = timeSec;
  const cx = width / 2;
  const cy = height * 0.58;
  const sc = Math.min(width, height) / 110;

  // --- Moody drowned bay-harbor ocean floor backdrop ---
  const sea = ctx.createLinearGradient(0, 0, 0, height);
  sea.addColorStop(0, '#02110f');
  sea.addColorStop(0.42, '#041f1d');
  sea.addColorStop(0.62, '#062a26');
  sea.addColorStop(1, '#020d0c');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, width, height);

  // Abyssal center glow
  const bg = ctx.createRadialGradient(cx, cy - height * 0.05, 4, cx, cy, Math.max(width, height) * 0.72);
  bg.addColorStop(0, 'rgba(16,185,129,0.22)');
  bg.addColorStop(0.45, 'rgba(10,53,47,0.25)');
  bg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const horizonY = height * 0.3;

  // Distant drowned harbor skyline (warehouse silhouettes, dock pilings)
  ctx.save();
  ctx.fillStyle = '#021312';
  const blocks: ReadonlyArray<readonly [number, number, number]> = [
    [0.04, 0.12, 0.06],
    [0.18, 0.08, 0.04],
    [0.3, 0.1, 0.07],
    [0.72, 0.09, 0.05],
    [0.84, 0.13, 0.07],
  ];
  for (const [bx, bw, bh] of blocks) {
    const x = bx * width;
    const w = bw * width;
    const h = bh * height;
    ctx.fillRect(x, horizonY - h, w, h);
    ctx.beginPath();
    ctx.moveTo(x - w * 0.08, horizonY - h);
    ctx.lineTo(x + w * 0.5, horizonY - h - h * 0.35);
    ctx.lineTo(x + w * 1.08, horizonY - h);
    ctx.closePath();
    ctx.fill();
  }
  // Dock pilings
  ctx.fillStyle = '#031a18';
  for (let i = 0; i < 6; i++) {
    const px = width * (0.46 + i * 0.016);
    ctx.fillRect(px, horizonY - height * (0.06 + (i % 2) * 0.015), width * 0.008, height * 0.08);
  }
  ctx.fillRect(width * 0.45, horizonY - 2, width * 0.14, 2);
  ctx.restore();

  // Harbor lanterns + shimmering water reflections
  const lanterns = [
    { x: 0.15, y: horizonY - height * 0.09, s: 1 },
    { x: 0.52, y: horizonY - height * 0.075, s: 0.85 },
    { x: 0.86, y: horizonY - height * 0.1, s: 1.05 },
  ];
  for (let i = 0; i < lanterns.length; i++) {
    const L = lanterns[i];
    const lx = L.x * width;
    const ly = L.y;
    const flicker = 0.78 + 0.22 * Math.sin(t * 3.1 + i * 2.4);
    ctx.fillStyle = '#041a17';
    ctx.fillRect(lx - 2.5 * L.s, ly - 3 * L.s, 5 * L.s, 8 * L.s);
    glowDot(ctx, lx, ly, 22 * L.s, BRASS, 0.42 * flicker);
    glowDot(ctx, lx, ly, 7 * L.s, '#fff0c2', 0.85 * flicker);
    // Wobbling brass reflection column on the harbour water
    for (let r = 0; r < 5; r++) {
      const ry = horizonY + 6 + r * height * 0.035;
      const wobble = Math.sin(t * 2.2 + i + r * 0.9) * 3 * sc;
      const rw = Math.max(1, (9 - r * 1.3) * L.s * sc * 0.55 + 2);
      ctx.fillStyle = `rgba(232,185,84,${(0.2 - r * 0.032) * flicker})`;
      ellipse(ctx, lx + wobble, ry, rw, 1.6 + r * 0.3);
      ctx.fill();
    }
  }

  // Gentle animated sea-green water ripples gliding across the floor
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    const ph = (t * 0.16 + i / 6) % 1;
    const y = height * (0.34 + ph * 0.66);
    const amp = 2.4 + Math.sin(t * 1.4 + i) * 1.1;
    const alpha = Math.max(0.03, 0.1 + 0.08 * Math.sin(t * 1.9 + i * 1.7));
    ctx.strokeStyle = `rgba(46,242,178,${alpha})`;
    ctx.beginPath();
    for (let x = -10; x <= width + 10; x += 12) {
      const yy = y + Math.sin(x * 0.045 + t * 1.6 + i * 1.3) * amp;
      if (x === -10) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  // Slow expanding bioluminescent rings behind the pedestal
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.35 + i / 3) % 1;
    ctx.strokeStyle = `rgba(46,242,178,${(1 - ph) * 0.16})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 14 * sc, (36 + ph * 80) * sc, (15 + ph * 34) * sc, 0, 0, TAU);
    ctx.stroke();
  }

  // Drifting brine mist particles
  for (let i = 0; i < 18; i++) {
    const seed = pseudo(i + 1);
    const speed = 0.12 + pseudo(i + 40) * 0.2;
    const rawX = ((pseudo(i + 9) * 1.2 - 0.1) * width + t * speed * width * 0.35) % (width * 1.2);
    const x = rawX < 0 ? rawX + width * 1.2 : rawX;
    const y = height * (0.18 + pseudo(i + 21) * 0.74) + Math.sin(t * (0.6 + seed) + i * 1.7) * 5;
    const r = 4 + pseudo(i + 3) * 11;
    const a = 0.08 + 0.1 * (0.5 + 0.5 * Math.sin(t * 1.2 + i * 2.1));
    glowDot(ctx, x, y, r, i % 3 === 0 ? SEA_GREEN_SOFT : SEA_GREEN, a);
  }

  // Drowned harbor stone pedestal (wet, barnacled, puddled)
  ctx.save();
  ctx.translate(cx, cy + 14 * sc);
  const rx = 48 * sc;
  const ry = 20 * sc;
  const puddle = ctx.createRadialGradient(0, 2 * sc, 2, 0, 2 * sc, rx * 1.25);
  puddle.addColorStop(0, 'rgba(2,14,13,0.75)');
  puddle.addColorStop(0.75, 'rgba(10,53,47,0.5)');
  puddle.addColorStop(1, 'rgba(16,185,129,0)');
  ctx.fillStyle = puddle;
  ellipse(ctx, 0, 6 * sc, rx * 1.22, ry * 1.5);
  ctx.fill();

  ctx.fillStyle = '#03110f';
  ellipse(ctx, 0, 7 * sc, rx, ry);
  ctx.fill();
  const stone = ctx.createLinearGradient(0, -ry, 0, ry);
  stone.addColorStop(0, '#1a3a35');
  stone.addColorStop(0.55, '#122826');
  stone.addColorStop(1, '#081614');
  ctx.fillStyle = stone;
  ellipse(ctx, 0, 0, rx, ry);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,185,84,0.5)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Stone cracks
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  for (let i = -3; i <= 3; i++) {
    const u = i * 0.28;
    const h = ry * Math.sqrt(Math.max(0, 1 - u * u));
    ctx.beginPath();
    ctx.moveTo(u * rx, -h);
    ctx.lineTo(u * rx + Math.sin(i * 2) * 2, h);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-rx, 0);
  ctx.lineTo(rx, 0);
  ctx.stroke();
  // Algae / spectral moss rim
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.4;
    const p = 0.55 + 0.45 * Math.sin(t * 1.5 + i);
    ctx.fillStyle = `rgba(46,242,178,${0.18 + 0.16 * p})`;
    ellipse(ctx, Math.cos(a) * rx * 0.95, Math.sin(a) * ry * 0.95, 4 * sc, 1.8 * sc);
    ctx.fill();
  }
  // Barnacle clusters around the rim
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.9;
    ctx.fillStyle = i % 2 ? 'rgba(209,250,229,0.5)' : 'rgba(21,94,78,0.85)';
    ellipse(ctx, Math.cos(a) * rx * 0.84, Math.sin(a) * ry * 0.84, 1.8 * sc, 1.1 * sc);
    ctx.fill();
  }
  // Wet sheen highlight
  ctx.strokeStyle = 'rgba(209,250,229,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.72, ry * 0.66, 0, Math.PI * 0.08, Math.PI * 0.92);
  ctx.stroke();
  ctx.restore();

  // Expanding wrist ripples under the walking boots
  const phase = t * 6.2;
  const bob = Math.abs(Math.sin(phase)) * 1.2;
  const k = sc * 1.4;
  for (let i = 0; i < 2; i++) {
    const ph = (t * 0.9 + i * 0.5) % 1;
    ctx.strokeStyle = `rgba(46,242,178,${(1 - ph) * 0.28})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12 * sc, (14 + ph * 16) * k * 0.5, (6 + ph * 7) * k * 0.5, 0, 0, TAU);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ellipse(ctx, -2, 8, 17, 11);
  ctx.fill();
  ctx.translate(0, -bob);
  ctx.rotate(-0.35 + Math.sin(t * 0.5) * 0.15);
  const charging = Math.sin(t * 1.3) > 0.8 ? 0.8 : 0;
  drawBody(ctx, { moving: 1, phase, chargeF: charging, castF: 0 }, t, 0, 0);
  ctx.restore();

  // Subtle deep-sea vignette
  const vig = ctx.createRadialGradient(
    cx,
    cy,
    Math.min(width, height) * 0.25,
    cx,
    cy,
    Math.max(width, height) * 0.78,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,8,7,0.62)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}
