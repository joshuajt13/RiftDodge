/**
 * RiftDodge — original particle / ring / callout VFX system (world-space).
 * Ocean / brine / spectral sea-green palette (D-007). Render inside the camera
 * transform. Particle count is hard-capped.
 */
import type { GameEvent } from '../types/game';

const TAU = Math.PI * 2;
const MAX_PARTICLES = 400;
const MAX_TEXTS = 28;

// Spectral sea-green / brine / harbor-brass palette
const SEA = '#2ef2b2';
const EMERALD = '#10b981';
const DEEP = '#059669';
const FOAM = '#a7f3d0';
const BRASS = '#e8b954';
const CRIMSON = '#f43f5e';

type Kind = 'spark' | 'ring' | 'line' | 'mist' | 'xslash';

interface Particle {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  /** ring: final radius; line: length; xslash: arm length */
  grow: number;
  angle: number;
  drag: number;
  color: string;
}

interface FloatText {
  text: string;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export class VfxSystem {
  private particles: Particle[] = [];
  private texts: FloatText[] = [];

  clear(): void {
    this.particles.length = 0;
    this.texts.length = 0;
  }

  private add(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push(p);
  }

  private sparks(x: number, y: number, n: number, speed: number, color: string, life = 0.5, size = 2.4, baseAngle?: number, spread = TAU): void {
    for (let i = 0; i < n; i++) {
      const a = baseAngle === undefined ? Math.random() * TAU : baseAngle + (Math.random() - 0.5) * spread;
      const sp = speed * (0.3 + Math.random() * 0.7);
      this.add({
        kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0, maxLife: life * (0.6 + Math.random() * 0.6), size, grow: 0, angle: a, drag: 4, color,
      });
    }
  }

  private mist(x: number, y: number, n: number, color: string, radius = 24): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = 20 + Math.random() * 50;
      this.add({
        kind: 'mist', x: x + Math.cos(a) * radius * 0.3, y: y + Math.sin(a) * radius * 0.3,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 8, life: 0, maxLife: 0.6 + Math.random() * 0.4,
        size: 8 + Math.random() * 10, grow: 14, angle: a, drag: 2.5, color,
      });
    }
  }

  /** Low ocean-spray mist burst: wide, gently rising brine puffs. */
  private brine(x: number, y: number, n: number, color: string, radius = 22): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = 34 + Math.random() * 64;
      this.add({
        kind: 'mist', x: x + Math.cos(a) * radius * 0.4, y: y + Math.sin(a) * radius * 0.4,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.55 - 4, life: 0, maxLife: 0.7 + Math.random() * 0.5,
        size: 10 + Math.random() * 12, grow: 18, angle: a, drag: 2.2, color,
      });
    }
  }

  private ring(x: number, y: number, radius: number, color: string, life = 0.4, width = 3): void {
    this.add({ kind: 'ring', x, y, vx: 0, vy: 0, life: 0, maxLife: life, size: width, grow: radius, angle: 0, drag: 0, color });
  }

  private streaks(x: number, y: number, n: number, angle: number, color: string, len = 40, spread = 0.4): void {
    for (let i = 0; i < n; i++) {
      const a = angle + Math.PI + (Math.random() - 0.5) * spread;
      this.add({
        kind: 'line', x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(a) * 80, vy: Math.sin(a) * 80, life: 0, maxLife: 0.3 + Math.random() * 0.2,
        size: 1.6, grow: len * (0.6 + Math.random() * 0.6), angle: angle, drag: 3, color,
      });
    }
  }

  private xSlash(x: number, y: number, arm: number): void {
    this.add({ kind: 'xslash', x, y, vx: 0, vy: 0, life: 0, maxLife: 0.55, size: 10, grow: arm, angle: 0, drag: 0, color: CRIMSON });
  }

  private text(text: string, x: number, y: number, color: string, size = 16): void {
    if (this.texts.length >= MAX_TEXTS) this.texts.shift();
    this.texts.push({ text, x, y: y - 18, life: 0, maxLife: 0.9, color, size });
  }

  ingestEvents(events: GameEvent[]): void {
    for (const e of events) {
      if (!e.pos) continue;
      const { x, y } = e.pos;
      const ang = e.angle ?? 0;
      const col = e.color ?? SEA;
      switch (e.type) {
        case 'move_click':
          break; // original low-key marker is drawn by the renderer; no extra ring
        case 'stop_cmd':
          this.sparks(x, y, 5, 60, '#94a3b8', 0.25, 1.4);
          break;
        case 'q_charge_start':
          this.sparks(x, y, 6, 70, SEA, 0.3, 1.6);
          this.sparks(x, y, 3, 50, FOAM, 0.3, 1.3);
          this.brine(x, y, 2, DEEP, 8);
          break;
        case 'q_cast': {
          this.sparks(x, y, 10, 240, FOAM, 0.3, 1.9, ang, 0.95);
          this.sparks(x, y, 8, 260, SEA, 0.32, 1.9, ang, 0.8);
          this.sparks(x, y, 6, 280, BRASS, 0.32, 2, ang, 0.6);
          this.streaks(x, y, 9, ang, FOAM, 58, 0.36);
          this.streaks(x, y, 5, ang, SEA, 48, 0.34);
          this.streaks(x, y, 3, ang, BRASS, 42, 0.3);
          this.brine(x, y, 4, DEEP, 14);
          this.ring(x, y, 22, SEA, 0.24, 2);
          break;
        }
        case 'q_hook_hit': {
          this.sparks(x, y, 16, 340, FOAM, 0.45, 2.4);
          this.sparks(x, y, 14, 320, SEA, 0.46, 2.5);
          this.sparks(x, y, 12, 300, BRASS, 0.5, 2.2, ang, 2.4);
          this.streaks(x, y, 8, ang, FOAM, 54, 0.7);
          this.ring(x, y, 44, SEA, 0.34, 3);
          this.ring(x, y, 28, FOAM, 0.28, 2);
          this.ring(x, y, 22, BRASS, 0.3, 2);
          this.brine(x, y, 8, EMERALD, 20);
          this.brine(x, y, 4, FOAM, 12);
          this.text(`+${Math.round(e.value ?? 220)}`, x, y, BRASS, 18);
          break;
        }
        case 'w_surge': {
          this.brine(x, y, 14, EMERALD, 32);
          this.brine(x, y, 7, FOAM, 18);
          this.mist(x, y, 8, DEEP, 26);
          this.ring(x, y, 74, SEA, 0.5, 2.5);
          this.ring(x, y, 50, EMERALD, 0.62, 2);
          this.ring(x, y, 28, FOAM, 0.55, 1.8);
          this.sparks(x, y, 12, 170, FOAM, 0.5, 1.8);
          this.sparks(x, y, 8, 150, SEA, 0.55, 1.9);
          break;
        }
        case 'e_dash': {
          this.streaks(x, y, 10, ang, SEA, 62, 0.5);
          this.streaks(x, y, 6, ang, FOAM, 46, 0.42);
          this.mist(x, y, 6, DEEP, 14);
          this.brine(x, y, 5, EMERALD, 14);
          this.sparks(x, y, 7, 170, FOAM, 0.4, 1.8);
          break;
        }
        case 'e_echo_return': {
          this.streaks(x, y, 11, ang, SEA, 72, 0.4);
          this.streaks(x, y, 6, ang, FOAM, 56, 0.34);
          this.ring(x, y, 52, SEA, 0.36, 2.5);
          this.ring(x, y, 34, EMERALD, 0.32, 2);
          this.brine(x, y, 7, EMERALD, 18);
          this.sparks(x, y, 9, 220, FOAM, 0.42, 2);
          break;
        }
        case 'e_stun': {
          this.sparks(x, y, 14, 220, BRASS, 0.5, 2.4);
          this.sparks(x, y, 10, 200, SEA, 0.48, 2.2);
          this.sparks(x, y, 6, 180, FOAM, 0.45, 1.9);
          this.ring(x, y, 48, BRASS, 0.4, 3);
          this.ring(x, y, 34, SEA, 0.36, 2);
          this.brine(x, y, 5, EMERALD, 14);
          this.text('STUNNED!', x, y, BRASS, 18);
          break;
        }
        case 'r_cast':
          this.ring(x, y, 62, CRIMSON, 0.4, 2.5);
          this.ring(x, y, 44, SEA, 0.4, 2);
          this.sparks(x, y, 9, 160, CRIMSON, 0.4, 2);
          this.sparks(x, y, 6, 140, SEA, 0.4, 1.8);
          this.sparks(x, y, 4, 130, BRASS, 0.4, 1.8);
          this.brine(x, y, 4, DEEP, 14);
          break;
        case 'r_execute':
          this.xSlash(x, y, 140);
          this.ring(x, y, 154, CRIMSON, 0.55, 4);
          this.ring(x, y, 120, SEA, 0.5, 3);
          this.ring(x, y, 92, BRASS, 0.45, 2.5);
          this.sparks(x, y, 30, 430, CRIMSON, 0.7, 3);
          this.sparks(x, y, 20, 360, SEA, 0.68, 2.6);
          this.sparks(x, y, 18, 300, BRASS, 0.6, 2.4);
          this.sparks(x, y, 12, 280, FOAM, 0.55, 2);
          this.mist(x, y, 8, DEEP, 36);
          this.brine(x, y, 8, EMERALD, 30);
          this.text('EXECUTED!', x, y, CRIMSON, 24);
          break;
        case 'r_hit':
          this.sparks(x, y, 14, 260, CRIMSON, 0.4, 2.4);
          this.sparks(x, y, 6, 220, SEA, 0.38, 2);
          this.brine(x, y, 4, DEEP, 12);
          break;
        case 'blink':
          this.ring(x, y, 48, col, 0.3, 2.5);
          this.ring(x, y, 34, SEA, 0.26, 2);
          this.sparks(x, y, 12, 240, col, 0.35, 2);
          this.sparks(x, y, 6, 200, FOAM, 0.34, 1.8);
          this.brine(x, y, 5, EMERALD, 14);
          if (e.value === 1) this.text('RESET!', x, y, BRASS, 22);
          break;
        case 'graze':
          this.sparks(x, y, 7, 160, '#fff2a8', 0.3, 1.8);
          this.sparks(x, y, 4, 140, FOAM, 0.3, 1.6);
          this.text('+GRAZE', x, y, '#fff2a8', 13);
          break;
        case 'player_hit':
          this.ring(x, y, 70, CRIMSON, 0.45, 4);
          this.ring(x, y, 44, SEA, 0.32, 2);
          this.sparks(x, y, 26, 380, '#fb7185', 0.6, 3);
          this.sparks(x, y, 10, 300, FOAM, 0.5, 2);
          this.text('HIT!', x, y, CRIMSON, 20);
          break;
        case 'game_over':
          this.ring(x, y, 160, CRIMSON, 0.9, 4);
          this.ring(x, y, 110, SEA, 0.8, 2.5);
          this.sparks(x, y, 40, 420, '#fb7185', 0.9, 3);
          break;
        case 'ambusher_appear':
          // 10 dark sea-fog mist puffs billowing around the ambusher.
          this.mist(x, y, 5, '#0f3d38', 28);
          this.mist(x, y, 5, '#14534b', 28);
          break;
        case 'grab_cast':
          // Brass sparks, metallic ring, and forward launch streaks.
          this.sparks(x, y, 12, 260, BRASS, 0.42, 2.2, ang, 0.9);
          this.sparks(x, y, 6, 200, '#fff2a8', 0.36, 1.8, ang, 0.6);
          this.ring(x, y, 36, BRASS, 0.34, 3);
          this.ring(x, y, 22, '#f0d38a', 0.28, 1.8);
          this.streaks(x, y, 9, ang, BRASS, 62, 0.32);
          this.streaks(x, y, 5, ang, '#fff2a8', 46, 0.28);
          break;
        case 'spear_cast':
          // Pale jade-ivory velocity streaks and sharp sparks.
          this.streaks(x, y, 11, ang, '#5eead4', 74, 0.3);
          this.streaks(x, y, 7, ang, '#e6fff7', 58, 0.26);
          this.sparks(x, y, 10, 280, '#5eead4', 0.34, 1.9, ang, 0.7);
          this.sparks(x, y, 6, 240, '#e6fff7', 0.3, 1.6, ang, 0.5);
          break;
      }
    }
  }

  update(dt: number): void {
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        ps[i] = ps[ps.length - 1];
        ps.pop();
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    const ts = this.texts;
    for (let i = ts.length - 1; i >= 0; i--) {
      const t = ts[i];
      t.life += dt;
      t.y -= 36 * dt;
      if (t.life >= t.maxLife) ts.splice(i, 1);
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.lineCap = 'round';
    // mist first (normal blend), then additive glow
    for (const p of this.particles) {
      if (p.kind !== 'mist') continue;
      const f = p.life / p.maxLife;
      ctx.globalAlpha = (1 - f) * 0.35;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size + p.grow * f, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const f = p.life / p.maxLife;
      const a = 1 - f;
      ctx.globalAlpha = a;
      switch (p.kind) {
        case 'spark': {
          const r = p.size * (0.4 + a * 0.8);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = a * 0.3;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 2.6, 0, TAU);
          ctx.fill();
          break;
        }
        case 'ring': {
          const e = 1 - (1 - f) * (1 - f);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size * a + 0.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4 + p.grow * e, 0, TAU);
          ctx.stroke();
          break;
        }
        case 'line': {
          const len = p.grow * a;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - Math.cos(p.angle) * len, p.y - Math.sin(p.angle) * len);
          ctx.stroke();
          break;
        }
        case 'xslash': {
          const e = Math.min(1, f * 4);
          const arm = p.grow * (0.5 + 0.5 * e);
          const layers: readonly (readonly [string, number])[] = [
            [CRIMSON, p.size * a + 2],
            [SEA, (p.size * a + 2) * 0.55],
            [BRASS, (p.size * a + 2) * 0.32],
          ];
          for (const [col, w] of layers) {
            ctx.strokeStyle = col;
            ctx.lineWidth = w;
            ctx.beginPath();
            const d = arm * Math.SQRT1_2;
            ctx.moveTo(p.x - d, p.y - d);
            ctx.lineTo(p.x + d, p.y + d);
            ctx.moveTo(p.x + d, p.y - d);
            ctx.lineTo(p.x - d, p.y + d);
            ctx.stroke();
          }
          break;
        }
        default:
          break;
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const f = t.life / t.maxLife;
      const pop = f < 0.12 ? 0.6 + (f / 0.12) * 0.6 : 1.2 - Math.min(0.2, (f - 0.12) * 0.4);
      ctx.globalAlpha = f < 0.6 ? 1 : 1 - (f - 0.6) / 0.4;
      ctx.font = `800 ${Math.round(t.size * pop)}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(3,8,12,0.9)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }
}
