/**
 * RiftDodge — Procedural Web Audio SFX Engine
 * -----------------------------------------------------------------------------
 * 100% original synthesized sound effects built entirely from Web Audio API
 * oscillators, filtered noise, and gain envelopes. Zero external audio files,
 * zero third-party samples — every cue is generated fresh in the browser.
 * Every entry point is a safe no-op when `AudioContext` is unavailable
 * (headless Node / jsdom) or when audio is muted.
 */

import type { GameEvent, GameEventType } from '../types/game';

type AudioContextCtor = typeof AudioContext;

interface SfxToneOptions {
  type?: OscillatorType;
  freq: number;
  endFreq?: number;
  delay?: number;
  duration: number;
  gain: number;
  attack?: number;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterEndFreq?: number;
  filterQ?: number;
  detune?: number;
}

interface SfxNoiseOptions {
  delay?: number;
  duration: number;
  gain: number;
  attack?: number;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterEndFreq?: number;
  filterQ?: number;
}

export interface SfxEngineConfig {
  volume?: number;
  muted?: boolean;
}

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof globalThis === 'undefined') return null;
  const scope = globalThis as typeof globalThis & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

function clampVolume(value: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

export class SfxEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume = 0.7;
  private muted = false;
  private unlocked = false;

  constructor(config?: SfxEngineConfig) {
    if (config) {
      this.setConfig(
        config.volume ?? this.volume,
        config.muted ?? this.muted,
      );
    }
  }

  /* ------------------------------ public API ------------------------------ */

  /** Create/resume the AudioContext. Call from a user gesture to satisfy autoplay. */
  unlock(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.unlocked = true;
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const resumed = ctx.resume();
        if (resumed && typeof (resumed as Promise<void>).catch === 'function') {
          (resumed as Promise<void>).catch(() => {
            // Autoplay policy may reject until the next gesture; ignore.
          });
        }
      }
    } catch {
      // Audio must never break gameplay.
    }
  }

  /** Update master volume (0–1) and mute state. */
  setConfig(volume: number, muted: boolean): void {
    this.volume = clampVolume(volume, this.volume);
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      try {
        const target = this.muted ? 0 : this.volume;
        const gain = this.masterGain.gain;
        const now = this.ctx.currentTime ?? 0;
        if (typeof gain.setTargetAtTime === 'function') {
          gain.setTargetAtTime(target, now, 0.012);
        } else {
          gain.value = target;
        }
      } catch {
        // Ignore parameter update failures.
      }
    }
  }

  /** Play a single simulation event as an original synthesized cue. */
  playEvent(event: GameEvent): void {
    if (!event || this.muted || this.volume <= 0) return;
    try {
      const ctx = this.ctx ?? this.ensureContext();
      if (!ctx || ctx.state === 'closed') return;

      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const resumed = ctx.resume();
        if (resumed && typeof (resumed as Promise<void>).catch === 'function') {
          (resumed as Promise<void>).catch(() => {});
        }
      }
      this.synthesize(ctx, event.type, event.value);
    } catch {
      // Audio must never break gameplay.
    }
  }

  /** Play a batch of events emitted during a simulation tick. */
  playEvents(events: GameEvent[]): void {
    if (!Array.isArray(events)) return;
    for (const event of events) {
      if (event) this.playEvent(event);
    }
  }

  /* ------------------------------ internals ------------------------------ */

  private ensureContext(): AudioContext | null {
    if (this.ctx && this.ctx.state !== 'closed') {
      if (!this.masterGain) {
        try {
          const master = this.ctx.createGain();
          master.gain.value = this.muted ? 0 : this.volume;
          master.connect(this.ctx.destination);
          this.masterGain = master;
        } catch {
          return this.ctx;
        }
      }
      return this.ctx;
    }

    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = master;
      return ctx;
    } catch {
      this.ctx = null;
      this.masterGain = null;
      return null;
    }
  }

  private tone(ctx: AudioContext, opts: SfxToneOptions): void {
    const master = this.masterGain;
    if (!master) return;

    const delay = opts.delay ?? 0;
    const duration = Math.max(0.02, opts.duration);
    const attack = Math.max(0, Math.min(opts.attack ?? 0.006, duration * 0.5));
    const t0 = ctx.currentTime + delay;
    const tEnd = t0 + duration;

    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    let filter: BiquadFilterNode | null = null;

    osc.type = opts.type ?? 'sine';
    if (typeof opts.detune === 'number') {
      try {
        osc.detune.setValueAtTime(opts.detune, t0);
      } catch {
        // Ignore detune support issues.
      }
    }
    osc.frequency.setValueAtTime(Math.max(1, opts.freq), t0);
    if (typeof opts.endFreq === 'number') {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.endFreq), tEnd);
    }

    if (opts.filterType && typeof opts.filterFreq === 'number') {
      filter = ctx.createBiquadFilter();
      filter.type = opts.filterType;
      filter.frequency.setValueAtTime(Math.max(20, opts.filterFreq), t0);
      if (typeof opts.filterEndFreq === 'number') {
        filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.filterEndFreq), tEnd);
      }
      if (typeof opts.filterQ === 'number') filter.Q.setValueAtTime(opts.filterQ, t0);
      osc.connect(filter);
      filter.connect(gainNode);
    } else {
      osc.connect(gainNode);
    }

    const peak = Math.max(0.0002, opts.gain);
    const gain = gainNode.gain;
    gain.setValueAtTime(0.0001, t0);
    if (attack > 0) {
      gain.exponentialRampToValueAtTime(peak, t0 + attack);
    } else {
      gain.setValueAtTime(peak, t0);
    }
    gain.exponentialRampToValueAtTime(0.0001, tEnd);

    gainNode.connect(master);
    osc.start(t0);
    osc.stop(tEnd + 0.02);
    osc.onended = () => {
      try {
        osc.disconnect();
        gainNode.disconnect();
        filter?.disconnect();
      } catch {
        // Ignore cleanup failures.
      }
    };
  }

  private noise(ctx: AudioContext, opts: SfxNoiseOptions): void {
    const master = this.masterGain;
    if (!master) return;

    const delay = opts.delay ?? 0;
    const duration = Math.max(0.02, opts.duration);
    const sampleRate = ctx.sampleRate || 44100;
    const frameCount = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    let filter: BiquadFilterNode | null = null;
    const gainNode = ctx.createGain();
    const t0 = ctx.currentTime + delay;
    const tEnd = t0 + duration;

    const attack = Math.max(0.001, Math.min(opts.attack ?? 0.004, duration * 0.5));
    const gain = gainNode.gain;
    gain.setValueAtTime(0.0001, t0);
    gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain), t0 + attack);
    gain.exponentialRampToValueAtTime(0.0001, tEnd);

    if (opts.filterType && typeof opts.filterFreq === 'number') {
      filter = ctx.createBiquadFilter();
      filter.type = opts.filterType;
      filter.frequency.setValueAtTime(Math.max(20, opts.filterFreq), t0);
      if (typeof opts.filterEndFreq === 'number') {
        filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.filterEndFreq), tEnd);
      }
      if (typeof opts.filterQ === 'number') filter.Q.setValueAtTime(opts.filterQ, t0);
      source.connect(filter);
      filter.connect(gainNode);
    } else {
      source.connect(gainNode);
    }

    gainNode.connect(master);
    source.start(t0);
    source.stop(tEnd + 0.02);
    source.onended = () => {
      try {
        source.disconnect();
        gainNode.disconnect();
        filter?.disconnect();
      } catch {
        // Ignore cleanup failures.
      }
    };
  }

  private synthesize(ctx: AudioContext, type: GameEventType, value?: number): void {
    switch (type) {
      case 'move_click': {
        // Very soft, low-key ground click tick.
        this.tone(ctx, {
          type: 'sine',
          freq: 880,
          endFreq: 720,
          duration: 0.04,
          gain: 0.032,
          attack: 0.002,
        });
        this.noise(ctx, {
          duration: 0.025,
          gain: 0.02,
          filterType: 'highpass',
          filterFreq: 2600,
        });
        break;
      }

      case 'stop_cmd': {
        // Tight brake thump — immediate halt feedback.
        this.tone(ctx, {
          type: 'sine',
          freq: 175,
          endFreq: 58,
          duration: 0.14,
          gain: 0.26,
          attack: 0.003,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 112,
          endFreq: 50,
          duration: 0.1,
          gain: 0.12,
          attack: 0.002,
        });
        this.noise(ctx, {
          duration: 0.05,
          gain: 0.06,
          filterType: 'lowpass',
          filterFreq: 1400,
          filterEndFreq: 320,
        });
        break;
      }

      case 'q_charge_start': {
        // Rising abyssal tension hum as the harpoon charges.
        this.tone(ctx, {
          type: 'sawtooth',
          freq: 72,
          endFreq: 190,
          duration: 0.5,
          gain: 0.07,
          attack: 0.04,
          filterType: 'lowpass',
          filterFreq: 360,
          filterEndFreq: 980,
          filterQ: 3,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 144,
          endFreq: 380,
          duration: 0.46,
          gain: 0.05,
          attack: 0.05,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 420,
          endFreq: 860,
          duration: 0.38,
          gain: 0.025,
          attack: 0.04,
          delay: 0.04,
        });
        this.noise(ctx, {
          duration: 0.42,
          gain: 0.03,
          attack: 0.08,
          filterType: 'bandpass',
          filterFreq: 280,
          filterEndFreq: 900,
          filterQ: 1.4,
        });
        break;
      }

      case 'q_cast': {
        // Harpoon launch snap — taut line snapping forward.
        this.noise(ctx, {
          duration: 0.13,
          gain: 0.15,
          attack: 0.002,
          filterType: 'bandpass',
          filterFreq: 1500,
          filterEndFreq: 3400,
          filterQ: 1.8,
        });
        this.tone(ctx, {
          type: 'sawtooth',
          freq: 780,
          endFreq: 185,
          duration: 0.15,
          gain: 0.09,
          attack: 0.002,
          filterType: 'bandpass',
          filterFreq: 1200,
          filterEndFreq: 2600,
          filterQ: 1.2,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 1520,
          endFreq: 620,
          duration: 0.09,
          gain: 0.05,
          attack: 0.002,
        });
        break;
      }

      case 'q_hook_hit': {
        // Metallic chain clank plus a dragging pull tone.
        this.tone(ctx, {
          type: 'square',
          freq: 1180,
          endFreq: 1040,
          duration: 0.07,
          gain: 0.055,
          attack: 0.002,
          filterType: 'bandpass',
          filterFreq: 1700,
          filterQ: 4,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 1730,
          endFreq: 1520,
          duration: 0.09,
          gain: 0.05,
          attack: 0.002,
          delay: 0.005,
        });
        this.tone(ctx, {
          type: 'square',
          freq: 2360,
          endFreq: 2050,
          duration: 0.055,
          gain: 0.03,
          attack: 0.002,
          delay: 0.01,
        });
        this.noise(ctx, {
          duration: 0.045,
          gain: 0.085,
          filterType: 'highpass',
          filterFreq: 3200,
        });
        // Pull sweep: low chain drag toward the player.
        this.tone(ctx, {
          type: 'sine',
          freq: 200,
          endFreq: 88,
          duration: 0.3,
          gain: 0.12,
          attack: 0.02,
          delay: 0.03,
        });
        this.tone(ctx, {
          type: 'sawtooth',
          freq: 150,
          endFreq: 70,
          duration: 0.26,
          gain: 0.05,
          attack: 0.02,
          delay: 0.03,
          filterType: 'lowpass',
          filterFreq: 520,
          filterEndFreq: 200,
        });
        break;
      }

      case 'w_surge': {
        // Submerged watery whoosh with a bubbling undertone.
        this.noise(ctx, {
          duration: 0.46,
          gain: 0.16,
          attack: 0.05,
          filterType: 'bandpass',
          filterFreq: 260,
          filterEndFreq: 1250,
          filterQ: 1.3,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 105,
          endFreq: 225,
          duration: 0.4,
          gain: 0.1,
          attack: 0.04,
          filterType: 'lowpass',
          filterFreq: 620,
          filterEndFreq: 300,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 180,
          endFreq: 92,
          duration: 0.36,
          gain: 0.06,
          attack: 0.05,
          delay: 0.02,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 520,
          endFreq: 740,
          duration: 0.14,
          gain: 0.035,
          attack: 0.02,
          delay: 0.1,
        });
        break;
      }

      case 'e_dash': {
        // Quick tidal rush slicing across the lane.
        this.noise(ctx, {
          duration: 0.22,
          gain: 0.16,
          attack: 0.012,
          filterType: 'bandpass',
          filterFreq: 700,
          filterEndFreq: 2900,
          filterQ: 1.15,
        });
        this.tone(ctx, {
          type: 'sawtooth',
          freq: 520,
          endFreq: 175,
          duration: 0.17,
          gain: 0.075,
          attack: 0.008,
          filterType: 'bandpass',
          filterFreq: 900,
          filterEndFreq: 2400,
          filterQ: 1.5,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 300,
          endFreq: 120,
          duration: 0.16,
          gain: 0.055,
          attack: 0.01,
        });
        break;
      }

      case 'e_echo_return': {
        // Spectral zip as the delayed echo sweeps back through.
        this.tone(ctx, {
          type: 'triangle',
          freq: 430,
          endFreq: 1320,
          duration: 0.19,
          gain: 0.075,
          attack: 0.004,
          filterType: 'bandpass',
          filterFreq: 900,
          filterEndFreq: 2200,
          filterQ: 2,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 1320,
          endFreq: 660,
          duration: 0.22,
          gain: 0.06,
          attack: 0.006,
          delay: 0.07,
        });
        this.noise(ctx, {
          duration: 0.14,
          gain: 0.05,
          attack: 0.01,
          delay: 0.02,
          filterType: 'highpass',
          filterFreq: 2400,
          filterEndFreq: 4600,
        });
        break;
      }

      case 'e_stun': {
        // Crisp impact crack on stun.
        this.noise(ctx, {
          duration: 0.065,
          gain: 0.17,
          attack: 0.002,
          filterType: 'highpass',
          filterFreq: 1900,
        });
        this.tone(ctx, {
          type: 'square',
          freq: 250,
          endFreq: 92,
          duration: 0.095,
          gain: 0.1,
          attack: 0.002,
          filterType: 'lowpass',
          filterFreq: 1400,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 890,
          endFreq: 440,
          duration: 0.06,
          gain: 0.05,
          attack: 0.002,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 155,
          endFreq: 58,
          duration: 0.19,
          gain: 0.17,
          attack: 0.003,
        });
        break;
      }

      case 'r_cast': {
        // Deep resonant warning bell before the X detonates.
        this.tone(ctx, {
          type: 'sine',
          freq: 164.8,
          endFreq: 146.8,
          duration: 1.05,
          gain: 0.16,
          attack: 0.008,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 329.6,
          duration: 0.85,
          gain: 0.075,
          attack: 0.008,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 82.4,
          duration: 1.15,
          gain: 0.1,
          attack: 0.012,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 493.9,
          duration: 0.55,
          gain: 0.035,
          attack: 0.006,
          delay: 0.01,
        });
        this.noise(ctx, {
          duration: 0.12,
          gain: 0.04,
          filterType: 'highpass',
          filterFreq: 2800,
        });
        break;
      }

      case 'r_execute': {
        // D-012 Sick Deep-Sea Execution Sound Effect.
        // 100% original procedural synthesis: layered deep-sea execution sting.
        // Chain-tier pitch lift for multi-execute chains (500 / 1000 / 1500+).
        const chainValue = typeof value === 'number' && Number.isFinite(value) ? value : 0;
        const tier = Math.min(3, Math.max(0, Math.floor(chainValue / 500)));
        const lift = Math.pow(2, tier / 12);

        // --- Layer 1: Deep Abyssal Sub-Bass Drop (150Hz -> 34Hz over 0.55s) ---
        this.tone(ctx, {
          type: 'sine',
          freq: 150,
          endFreq: 34,
          duration: 0.55,
          gain: 0.24,
          attack: 0.004,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 150,
          endFreq: 34,
          duration: 0.55,
          gain: 0.1,
          attack: 0.004,
          detune: -4,
          filterType: 'lowpass',
          filterFreq: 420,
          filterEndFreq: 120,
          filterQ: 1.2,
        });
        // Sub tail so the drop still rumbles under the bell decay.
        this.tone(ctx, {
          type: 'sine',
          freq: 34,
          endFreq: 28,
          duration: 0.5,
          gain: 0.09,
          attack: 0.02,
          delay: 0.42,
        });

        // --- Layer 2: Haunted Underwater Bell / Brass Foghorn Chord (1.15s tail) ---
        // Inharmonic metallic bell partials: 110, 155.56 (Eb3), 220, 311.13 + upper 622 / 880.
        this.tone(ctx, {
          type: 'sine',
          freq: 110 * lift,
          duration: 1.15,
          gain: 0.13,
          attack: 0.008,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 155.56 * lift,
          duration: 1.1,
          gain: 0.085,
          attack: 0.01,
          detune: -7,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 220 * lift,
          duration: 1.0,
          gain: 0.065,
          attack: 0.012,
          detune: 5,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 311.13 * lift,
          duration: 0.92,
          gain: 0.05,
          attack: 0.012,
          detune: -4,
          delay: 0.01,
        });
        // Metallic upper partials give the bell its haunted shimmer.
        this.tone(ctx, {
          type: 'sine',
          freq: 622 * lift,
          duration: 0.62,
          gain: 0.028,
          attack: 0.006,
          delay: 0.012,
          detune: 8,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 880 * lift,
          duration: 0.46,
          gain: 0.022,
          attack: 0.006,
          delay: 0.02,
          detune: -9,
        });
        // Low-pass brass foghorn swell underneath the bell.
        this.tone(ctx, {
          type: 'sawtooth',
          freq: 110 * lift,
          duration: 1.0,
          gain: 0.055,
          attack: 0.05,
          delay: 0.015,
          filterType: 'lowpass',
          filterFreq: 560,
          filterEndFreq: 220,
          filterQ: 2.2,
        });
        this.tone(ctx, {
          type: 'sawtooth',
          freq: 155.56 * lift,
          duration: 0.86,
          gain: 0.042,
          attack: 0.055,
          delay: 0.025,
          detune: 6,
          filterType: 'lowpass',
          filterFreq: 680,
          filterEndFreq: 260,
          filterQ: 2,
        });

        // --- Layer 3: Razor X-Slash Whip + Shimmering Kill Chime ---
        // Cross-slash bandpass noise burst on impact (0.09s).
        this.noise(ctx, {
          duration: 0.09,
          gain: 0.13,
          attack: 0.002,
          filterType: 'bandpass',
          filterFreq: 3600,
          filterEndFreq: 7200,
          filterQ: 2.2,
        });
        this.noise(ctx, {
          duration: 0.08,
          gain: 0.085,
          attack: 0.002,
          delay: 0.022,
          filterType: 'bandpass',
          filterFreq: 5600,
          filterEndFreq: 2600,
          filterQ: 2.4,
        });
        // Bright shimmering kill chime (E6 + B6 + E7) cutting through at +0.04s.
        this.tone(ctx, {
          type: 'sine',
          freq: 1318.5 * lift,
          duration: 0.44,
          gain: 0.055,
          attack: 0.003,
          delay: 0.04,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 1975.5 * lift,
          duration: 0.38,
          gain: 0.04,
          attack: 0.003,
          delay: 0.048,
          detune: 5,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 2637 * lift,
          duration: 0.3,
          gain: 0.028,
          attack: 0.003,
          delay: 0.056,
          detune: -4,
        });
        break;
      }

      case 'r_hit': {
        // Heavy abyssal splash when a target is caught by the X.
        this.noise(ctx, {
          duration: 0.44,
          gain: 0.2,
          attack: 0.006,
          filterType: 'lowpass',
          filterFreq: 1450,
          filterEndFreq: 220,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 122,
          endFreq: 44,
          duration: 0.38,
          gain: 0.24,
          attack: 0.004,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 300,
          endFreq: 120,
          duration: 0.17,
          gain: 0.075,
          attack: 0.004,
        });
        this.noise(ctx, {
          duration: 0.28,
          gain: 0.07,
          attack: 0.02,
          delay: 0.04,
          filterType: 'bandpass',
          filterFreq: 820,
          filterEndFreq: 300,
          filterQ: 1.1,
        });
        break;
      }

      case 'blink': {
        // Crystalline teleport shimmer.
        this.tone(ctx, {
          type: 'sine',
          freq: 1174.7,
          duration: 0.32,
          gain: 0.085,
          attack: 0.004,
          filterType: 'highpass',
          filterFreq: 780,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 1760,
          duration: 0.28,
          gain: 0.06,
          attack: 0.004,
          delay: 0.025,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 2349.3,
          duration: 0.22,
          gain: 0.035,
          attack: 0.003,
          delay: 0.05,
        });
        this.noise(ctx, {
          duration: 0.09,
          gain: 0.04,
          filterType: 'highpass',
          filterFreq: 4200,
        });
        break;
      }

      case 'graze': {
        // Shimmering high sparkle ping for a close dodge.
        this.tone(ctx, {
          type: 'sine',
          freq: 2480,
          endFreq: 3200,
          duration: 0.12,
          gain: 0.055,
          attack: 0.003,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 3720,
          endFreq: 4100,
          duration: 0.09,
          gain: 0.03,
          attack: 0.002,
          delay: 0.012,
        });
        break;
      }

      case 'player_hit': {
        // Low impact crunch.
        this.tone(ctx, {
          type: 'sine',
          freq: 132,
          endFreq: 42,
          duration: 0.3,
          gain: 0.32,
          attack: 0.004,
        });
        this.tone(ctx, {
          type: 'sawtooth',
          freq: 98,
          endFreq: 36,
          duration: 0.22,
          gain: 0.1,
          attack: 0.004,
          filterType: 'lowpass',
          filterFreq: 420,
          filterEndFreq: 160,
        });
        this.noise(ctx, {
          duration: 0.18,
          gain: 0.14,
          filterType: 'lowpass',
          filterFreq: 700,
          filterEndFreq: 180,
        });
        break;
      }

      case 'game_over': {
        // Descending abyssal cadence.
        this.tone(ctx, {
          type: 'triangle',
          freq: 659.25,
          duration: 0.36,
          gain: 0.11,
          attack: 0.01,
          filterType: 'lowpass',
          filterFreq: 2200,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 523.25,
          duration: 0.36,
          gain: 0.1,
          attack: 0.01,
          delay: 0.14,
          filterType: 'lowpass',
          filterFreq: 2000,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 392,
          duration: 0.44,
          gain: 0.1,
          attack: 0.01,
          delay: 0.28,
          filterType: 'lowpass',
          filterFreq: 1700,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 196,
          duration: 0.44,
          gain: 0.06,
          attack: 0.02,
          delay: 0.28,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 73.4,
          duration: 0.7,
          gain: 0.08,
          attack: 0.03,
          delay: 0.3,
        });
        break;
      }

      case 'ambusher_appear': {
        // Low foggy swell as an ambusher condenses out of the sea mist.
        this.noise(ctx, {
          duration: 0.95,
          gain: 0.14,
          attack: 0.16,
          filterType: 'lowpass',
          filterFreq: 240,
          filterEndFreq: 90,
          filterQ: 0.8,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 58,
          endFreq: 40,
          duration: 0.9,
          gain: 0.12,
          attack: 0.12,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 116,
          endFreq: 74,
          duration: 0.72,
          gain: 0.045,
          attack: 0.1,
          delay: 0.04,
          filterType: 'lowpass',
          filterFreq: 320,
          filterEndFreq: 180,
        });
        this.noise(ctx, {
          duration: 0.55,
          gain: 0.035,
          attack: 0.18,
          delay: 0.08,
          filterType: 'bandpass',
          filterFreq: 520,
          filterEndFreq: 240,
          filterQ: 1.4,
        });
        break;
      }

      case 'grab_cast': {
        // Metallic pneumatic launch of the brass grappling claw.
        this.noise(ctx, {
          duration: 0.16,
          gain: 0.16,
          attack: 0.002,
          filterType: 'bandpass',
          filterFreq: 1100,
          filterEndFreq: 2600,
          filterQ: 1.6,
        });
        this.tone(ctx, {
          type: 'sawtooth',
          freq: 620,
          endFreq: 140,
          duration: 0.18,
          gain: 0.1,
          attack: 0.002,
          filterType: 'bandpass',
          filterFreq: 1400,
          filterEndFreq: 520,
          filterQ: 1.4,
        });
        this.tone(ctx, {
          type: 'square',
          freq: 1480,
          endFreq: 1180,
          duration: 0.07,
          gain: 0.05,
          attack: 0.002,
          filterType: 'bandpass',
          filterFreq: 1900,
          filterQ: 3,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 150,
          endFreq: 52,
          duration: 0.2,
          gain: 0.14,
          attack: 0.003,
        });
        this.noise(ctx, {
          duration: 0.09,
          gain: 0.05,
          attack: 0.002,
          delay: 0.01,
          filterType: 'highpass',
          filterFreq: 3000,
        });
        break;
      }

      case 'spear_cast': {
        // Sharp slicing whoosh of the hunting spear.
        this.noise(ctx, {
          duration: 0.2,
          gain: 0.15,
          attack: 0.004,
          filterType: 'bandpass',
          filterFreq: 2800,
          filterEndFreq: 620,
          filterQ: 1.5,
        });
        this.tone(ctx, {
          type: 'triangle',
          freq: 1760,
          endFreq: 420,
          duration: 0.13,
          gain: 0.065,
          attack: 0.003,
          filterType: 'highpass',
          filterFreq: 700,
        });
        this.tone(ctx, {
          type: 'sine',
          freq: 520,
          endFreq: 240,
          duration: 0.12,
          gain: 0.045,
          attack: 0.004,
          delay: 0.012,
        });
        this.noise(ctx, {
          duration: 0.1,
          gain: 0.045,
          attack: 0.003,
          delay: 0.015,
          filterType: 'highpass',
          filterFreq: 4200,
          filterEndFreq: 2600,
        });
        break;
      }

      default:
        break;
    }
  }
}

export default SfxEngine;
