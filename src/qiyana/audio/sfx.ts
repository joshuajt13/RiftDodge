/**
 * Procedural Web Audio SFX engine (zero external audio assets).
 *
 * - Lazy `AudioContext` creation, unlocked on the first user gesture.
 * - Every public method is exception-safe and a silent no-op when Web Audio is
 *   unavailable (headless Node/Vitest, restricted iframes, muted state).
 * - Distinct tactile synth designs for terrain grabs, abilities, AA/Hydra,
 *   Flash, Ignite sizzle, terrain-miss buzz, and pass/grade fanfares.
 */

import type { Element, Grade, SimEvent } from '../sim/types';

const MASTER_VOLUME = 0.42;
const MIN_GAIN = 0.0001;

interface ToneOptions {
  type?: OscillatorType;
  freq: number;
  freqEnd?: number;
  duration: number;
  gain?: number;
  attack?: number;
  delay?: number;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterFreqEnd?: number;
  filterQ?: number;
}

interface NoiseOptions {
  duration: number;
  gain?: number;
  attack?: number;
  delay?: number;
  filterType?: BiquadFilterType;
  filterFreq: number;
  filterFreqEnd?: number;
  filterQ?: number;
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export class SfxEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private unlockAttached = false;
  private disposed = false;
  private unlockHandler: (() => void) | null = null;
  private lastMissAt = -Infinity;
  private lastFanfareAt = -Infinity;
  private readonly lastEventAt = new Map<string, number>();

  constructor() {
    this.attachUnlockListeners();
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  public setMuted(muted: boolean): void {
    this.muted = !!muted;
    try {
      if (this.ctx && this.master) {
        const t = this.ctx.currentTime;
        const target = this.muted ? 0 : MASTER_VOLUME;
        this.master.gain.cancelScheduledValues(t);
        this.master.gain.setTargetAtTime(target, t, 0.015);
      }
    } catch {
      // Audio graph may be tearing down — ignore.
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playForEvents(events: SimEvent[]): void {
    if (this.muted || !Array.isArray(events)) return;
    try {
      for (const ev of events) {
        try {
          this.playEvent(ev);
        } catch {
          // Never let one malformed event break the frame loop.
        }
      }
    } catch {
      // ignore
    }
  }

  /** Harsh low buzz for `NO_TERRAIN_UNDER_CURSOR` W rejections. */
  public playTerrainMiss(): void {
    if (this.muted) return;
    const now = nowMs();
    if (now - this.lastMissAt < 60) return;
    this.lastMissAt = now;
    this.synth((ctx) => this.terrainMissSynth(ctx));
  }

  /** Pass / fail fanfare oriented to the final grade (`S+` gets an extra sparkle tail). */
  public playDrillPass(grade: Grade): void {
    if (this.muted) return;
    const now = nowMs();
    if (now - this.lastFanfareAt < 200) return;
    this.lastFanfareAt = now;
    this.synth((ctx) => this.drillFanfareSynth(ctx, grade));
  }

  // -------------------------------------------------------------------------
  // Context & unlock plumbing
  // -------------------------------------------------------------------------

  private attachUnlockListeners(): void {
    if (this.unlockAttached || this.disposed || typeof window === 'undefined') return;
    this.unlockAttached = true;
    const unlock = (): void => {
      if (this.disposed) return;
      try {
        const ctx = this.getContext();
        if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          const p = ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => undefined);
        }
      } catch {
        // ignore
      }
    };
    this.unlockHandler = unlock;
    try {
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('mousedown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
      window.addEventListener('touchstart', unlock, { passive: true });
    } catch {
      // ignore
    }
  }

  /** Complete teardown: removes unlock listeners and closes the AudioContext. */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.unlockHandler && typeof window !== 'undefined') {
      try {
        window.removeEventListener('pointerdown', this.unlockHandler);
        window.removeEventListener('mousedown', this.unlockHandler);
        window.removeEventListener('keydown', this.unlockHandler);
        window.removeEventListener('touchstart', this.unlockHandler);
      } catch {
        // ignore
      }
    }
    this.unlockHandler = null;
    this.unlockAttached = false;
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.lastEventAt.clear();
    if (ctx) {
      try {
        if (ctx.state !== 'closed' && typeof ctx.close === 'function') {
          const p = ctx.close();
          if (p && typeof p.catch === 'function') p.catch(() => undefined);
        }
      } catch {
        // ignore close failure during teardown
      }
    }
  }

  private getContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    try {
      const w = window as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      };
      const Ctor: typeof AudioContext | undefined =
        w.AudioContext ?? w.webkitAudioContext ?? (typeof AudioContext !== 'undefined' ? AudioContext : undefined);
      if (!Ctor) return null;
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : MASTER_VOLUME;

      let tail: AudioNode = ctx.destination;
      try {
        if (typeof ctx.createDynamicsCompressor === 'function') {
          const comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -16;
          comp.knee.value = 18;
          comp.ratio.value = 6;
          comp.attack.value = 0.003;
          comp.release.value = 0.18;
          comp.connect(ctx.destination);
          tail = comp;
        }
      } catch {
        tail = ctx.destination;
      }

      master.connect(tail);
      this.ctx = ctx;
      this.master = master;
      return ctx;
    } catch {
      return null;
    }
  }

  private ensureCtx(): AudioContext | null {
    const ctx = this.getContext();
    if (!ctx) return null;
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      }
    } catch {
      // ignore
    }
    return ctx;
  }

  private synth(fn: (ctx: AudioContext) => void): void {
    if (this.muted) return;
    try {
      const ctx = this.ensureCtx();
      if (!ctx || !this.master) return;
      fn(ctx);
    } catch {
      // Never throw out of audio synthesis.
    }
  }

  private allow(key: string, minIntervalMs: number): boolean {
    const now = nowMs();
    const last = this.lastEventAt.get(key);
    if (last !== undefined && now - last < minIntervalMs) return false;
    this.lastEventAt.set(key, now);
    if (this.lastEventAt.size > 64) {
      for (const [k, t] of this.lastEventAt) {
        if (now - t > 2000) this.lastEventAt.delete(k);
      }
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // Low-level synthesis primitives
  // -------------------------------------------------------------------------

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer;
    try {
      const length = Math.max(1, Math.floor(ctx.sampleRate * 1.0));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  private tone(ctx: AudioContext, opts: ToneOptions): void {
    const master = this.master;
    if (!master) return;
    const t0 = ctx.currentTime + Math.max(0, opts.delay ?? 0);
    const dur = Math.max(0.02, opts.duration);
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(1, opts.freq), t0);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.freqEnd), t0 + dur);
    }
    const peak = Math.max(MIN_GAIN, opts.gain ?? 0.18);
    const attack = Math.min(dur * 0.5, Math.max(0.002, opts.attack ?? 0.006));
    env.gain.setValueAtTime(MIN_GAIN, t0);
    env.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    env.gain.exponentialRampToValueAtTime(MIN_GAIN, t0 + dur);

    let node: AudioNode = osc;
    if (opts.filterType) {
      const filter = ctx.createBiquadFilter();
      filter.type = opts.filterType;
      filter.frequency.setValueAtTime(Math.max(20, opts.filterFreq ?? 800), t0);
      if (opts.filterFreqEnd !== undefined) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.filterFreqEnd), t0 + dur);
      }
      if (opts.filterQ !== undefined) filter.Q.setValueAtTime(opts.filterQ, t0);
      node.connect(filter);
      node = filter;
    }
    node.connect(env);
    env.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  }

  private noise(ctx: AudioContext, opts: NoiseOptions): void {
    const master = this.master;
    if (!master) return;
    const buffer = this.getNoiseBuffer(ctx);
    if (!buffer) return;
    const t0 = ctx.currentTime + Math.max(0, opts.delay ?? 0);
    const dur = Math.max(0.02, Math.min(opts.duration, buffer.duration));
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = dur >= buffer.duration - 0.01;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType ?? 'bandpass';
    filter.frequency.setValueAtTime(Math.max(30, opts.filterFreq), t0);
    if (opts.filterFreqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, opts.filterFreqEnd), t0 + dur);
    }
    filter.Q.setValueAtTime(opts.filterQ ?? 0.9, t0);
    const env = ctx.createGain();
    const peak = Math.max(MIN_GAIN, opts.gain ?? 0.16);
    const attack = Math.min(dur * 0.5, Math.max(0.002, opts.attack ?? 0.004));
    env.gain.setValueAtTime(MIN_GAIN, t0);
    env.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    env.gain.exponentialRampToValueAtTime(MIN_GAIN, t0 + dur);
    src.connect(filter);
    filter.connect(env);
    env.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.04);
  }

  // -------------------------------------------------------------------------
  // Event mapping
  // -------------------------------------------------------------------------

  private playEvent(ev: SimEvent): void {
    switch (ev.type) {
      case 'W_REJECTED': {
        const reason = typeof ev.data?.reason === 'string' ? ev.data.reason : '';
        if (reason === 'TERRAIN_OUT_OF_RANGE') {
          if (this.allow('w_range_reject', 40)) {
            this.synth((ctx) => this.rangeRejectSynth(ctx));
          }
        } else {
          this.playTerrainMiss();
        }
        break;
      }
      case 'W_GRABBED':
      case 'W_CAST': {
        const el = this.elementOf(ev);
        if (!this.allow(`w_grab_${el ?? 'none'}`, 25)) break;
        if (el === 'rock') this.synth((ctx) => this.rockGrabSynth(ctx));
        else if (el === 'ice') this.synth((ctx) => this.iceGrabSynth(ctx));
        else if (el === 'grass') this.synth((ctx) => this.grassGrabSynth(ctx));
        else this.synth((ctx) => this.genericWhooshSynth(ctx));
        break;
      }
      case 'Q_CAST': {
        const el: Element = this.elementOf(ev) ?? 'none';
        if (this.allow('q_cast', 25)) this.synth((ctx) => this.qSlashSynth(ctx, el, false));
        break;
      }
      case 'Q_PHASE2': {
        const el: Element = this.elementOf(ev) ?? 'none';
        if (this.allow('q_phase2', 25)) this.synth((ctx) => this.qSlashSynth(ctx, el, true));
        break;
      }
      case 'Q_HIT':
        if (this.allow('q_hit', 25)) this.synth((ctx) => this.qHitSynth(ctx));
        break;
      case 'Q_AUTO_AIMED':
        if (this.allow('q_auto', 40)) this.synth((ctx) => this.autoAimPingSynth(ctx));
        break;
      case 'ICE_ROOT':
        if (this.allow('ice_root', 40)) this.synth((ctx) => this.iceRootSynth(ctx));
        break;
      case 'ROCK_EXECUTE':
        if (this.allow('rock_execute', 40)) this.synth((ctx) => this.rockExecuteSynth(ctx));
        break;
      case 'GRASS_CANOPY':
        if (this.allow('canopy', 30)) this.synth((ctx) => this.canopySynth(ctx));
        break;
      case 'E_CAST':
      case 'E_START':
        if (this.allow('e_cast', 60)) this.synth((ctx) => this.eDashSynth(ctx));
        break;
      case 'E_HIT':
        if (this.allow('e_hit', 30)) this.synth((ctx) => this.eHitSynth(ctx));
        break;
      case 'E_REJECTED':
        if (this.allow('e_reject', 40)) this.synth((ctx) => this.rangeRejectSynth(ctx));
        break;
      case 'R_CAST':
        if (this.allow('r_cast', 40)) this.synth((ctx) => this.rCastSynth(ctx));
        break;
      case 'R_SHOCKWAVE_LAUNCH':
        if (this.allow('r_launch', 40)) this.synth((ctx) => this.rShockwaveSynth(ctx));
        break;
      case 'R_TERRAIN_HIT':
        if (this.allow('r_terrain_hit', 40)) this.synth((ctx) => this.rTerrainHitSynth(ctx));
        break;
      case 'R_DETONATED': {
        const el = this.elementOf(ev);
        if (this.allow('r_detonate', 40)) {
          this.synth((ctx) => this.rDetonationSynth(ctx, el));
        }
        break;
      }
      case 'R_NO_TERRAIN_HIT':
      case 'R_FLASH_LATE':
        if (this.allow('r_whiff', 80)) this.synth((ctx) => this.rangeRejectSynth(ctx));
        break;
      case 'R_STUN':
        if (this.allow('r_stun', 40)) this.synth((ctx) => this.stunPingSynth(ctx));
        break;
      case 'R_FLASH_EXECUTED':
      case 'FLASH_CAST':
        if (this.allow('flash', 50)) this.synth((ctx) => this.flashSynth(ctx));
        break;
      case 'IGNITE_CAST':
        if (this.allow('ignite_cast', 50)) this.synth((ctx) => this.igniteCastSynth(ctx));
        break;
      case 'IGNITE_TICK':
        if (this.allow('ignite_tick', 120)) this.synth((ctx) => this.igniteTickSynth(ctx));
        break;
      case 'HYDRA_CAST':
        if (this.allow('hydra_cast', 50)) this.synth((ctx) => this.hydraSynth(ctx));
        break;
      case 'HYDRA_HIT':
        if (this.allow('hydra_hit', 50)) this.synth((ctx) => this.hydraHitSynth(ctx));
        break;
      case 'AA_DAMAGE':
        if (this.allow('aa_damage', 25)) {
          const el = this.elementOf(ev);
          this.synth((ctx) => this.aaStrikeSynth(ctx, el));
        }
        break;
      case 'PASSIVE_PROCCED':
        if (this.allow('passive_proc', 40)) this.synth((ctx) => this.passiveProcSynth(ctx));
        break;
      case 'PASSIVE_RESET':
        if (this.allow('passive_reset', 40)) this.synth((ctx) => this.passiveResetSynth(ctx));
        break;
      case 'W_Q_BUFFERED':
        if (this.allow('q_buffer', 40)) this.synth((ctx) => this.bufferClickSynth(ctx));
        break;
      case 'PROMPT_ADVANCED':
        if (this.allow('prompt', 40)) this.synth((ctx) => this.promptSynth(ctx));
        break;
      case 'STEALTH_ENTERED':
        if (this.allow('stealth', 80)) this.synth((ctx) => this.canopySynth(ctx));
        break;
      case 'STEALTH_BROKEN':
        if (this.allow('stealth_break', 80)) this.synth((ctx) => this.bufferClickSynth(ctx));
        break;
      case 'DUMMY_DIED':
        if (this.allow('dummy_died', 200)) this.synth((ctx) => this.dummyDownSynth(ctx));
        break;
      default:
        break;
    }
  }

  private elementOf(ev: SimEvent): Element | undefined {
    if (ev.element && ev.element !== 'none') return ev.element;
    const data = ev.data;
    if (data) {
      const raw = data.element ?? data.terrainElement ?? data.castElement;
      if (raw === 'rock' || raw === 'ice' || raw === 'grass') return raw;
    }
    return undefined;
  }

  // -------------------------------------------------------------------------
  // Sound designs
  // -------------------------------------------------------------------------

  private rockGrabSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 140, freqEnd: 48, duration: 0.2, gain: 0.34, attack: 0.004 });
    this.noise(ctx, {
      duration: 0.16,
      gain: 0.26,
      filterType: 'bandpass',
      filterFreq: 520,
      filterFreqEnd: 180,
      filterQ: 1.1,
      attack: 0.003,
    });
    this.noise(ctx, {
      duration: 0.08,
      gain: 0.14,
      filterType: 'highpass',
      filterFreq: 1400,
      attack: 0.002,
    });
    this.tone(ctx, {
      type: 'square',
      freq: 96,
      freqEnd: 70,
      duration: 0.13,
      gain: 0.1,
      filterType: 'lowpass',
      filterFreq: 420,
      attack: 0.003,
    });
  }

  private iceGrabSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 2093, duration: 0.42, gain: 0.17, attack: 0.003 });
    this.tone(ctx, { type: 'sine', freq: 3136, duration: 0.34, gain: 0.12, delay: 0.015, attack: 0.002 });
    this.tone(ctx, { type: 'triangle', freq: 1568, freqEnd: 1660, duration: 0.3, gain: 0.11, attack: 0.004 });
    this.noise(ctx, {
      duration: 0.16,
      gain: 0.06,
      filterType: 'highpass',
      filterFreq: 4200,
      attack: 0.01,
    });
  }

  private grassGrabSynth(ctx: AudioContext): void {
    this.noise(ctx, {
      duration: 0.24,
      gain: 0.22,
      filterType: 'bandpass',
      filterFreq: 900,
      filterFreqEnd: 3000,
      filterQ: 1.2,
      attack: 0.035,
    });
    this.noise(ctx, {
      duration: 0.2,
      gain: 0.12,
      filterType: 'highpass',
      filterFreq: 2500,
      delay: 0.02,
      attack: 0.04,
    });
    this.tone(ctx, { type: 'sine', freq: 520, freqEnd: 760, duration: 0.16, gain: 0.045, attack: 0.02 });
  }

  private genericWhooshSynth(ctx: AudioContext): void {
    this.noise(ctx, {
      duration: 0.2,
      gain: 0.14,
      filterType: 'bandpass',
      filterFreq: 700,
      filterFreqEnd: 1900,
      filterQ: 1.1,
      attack: 0.03,
    });
  }

  private terrainMissSynth(ctx: AudioContext): void {
    this.tone(ctx, {
      type: 'sawtooth',
      freq: 96,
      freqEnd: 70,
      duration: 0.24,
      gain: 0.22,
      filterType: 'lowpass',
      filterFreq: 520,
      filterQ: 2.5,
      attack: 0.004,
    });
    this.tone(ctx, {
      type: 'square',
      freq: 103,
      freqEnd: 76,
      duration: 0.22,
      gain: 0.14,
      delay: 0.01,
      filterType: 'lowpass',
      filterFreq: 430,
      filterQ: 2,
      attack: 0.004,
    });
    this.noise(ctx, {
      duration: 0.1,
      gain: 0.08,
      filterType: 'lowpass',
      filterFreq: 300,
      attack: 0.003,
    });
  }

  private rangeRejectSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'triangle', freq: 180, freqEnd: 130, duration: 0.14, gain: 0.13, attack: 0.004 });
    this.tone(ctx, {
      type: 'triangle',
      freq: 150,
      freqEnd: 110,
      duration: 0.16,
      gain: 0.1,
      delay: 0.09,
      attack: 0.004,
    });
  }

  private qSlashSynth(ctx: AudioContext, element: Element, phase2: boolean): void {
    const boost = phase2 ? 1.25 : 1;
    this.noise(ctx, {
      duration: phase2 ? 0.25 : 0.15,
      gain: 0.2 * boost,
      filterType: 'bandpass',
      filterFreq: phase2 ? 2400 : 1800,
      filterFreqEnd: 520,
      filterQ: 1.4,
      attack: 0.004,
    });
    this.tone(ctx, {
      type: 'sawtooth',
      freq: phase2 ? 720 : 880,
      freqEnd: phase2 ? 150 : 240,
      duration: phase2 ? 0.22 : 0.14,
      gain: 0.14 * boost,
      filterType: 'lowpass',
      filterFreq: 2400,
      attack: 0.003,
    });
    this.tone(ctx, {
      type: 'triangle',
      freq: phase2 ? 460 : 620,
      freqEnd: 120,
      duration: phase2 ? 0.24 : 0.13,
      gain: 0.12 * boost,
      attack: 0.004,
    });
    if (!phase2) return;
    if (element === 'ice') {
      this.tone(ctx, { type: 'sine', freq: 2349, duration: 0.26, gain: 0.09, delay: 0.05, attack: 0.002 });
      this.tone(ctx, { type: 'sine', freq: 3520, duration: 0.2, gain: 0.06, delay: 0.07, attack: 0.002 });
    } else if (element === 'grass') {
      this.noise(ctx, {
        duration: 0.24,
        gain: 0.14,
        filterType: 'bandpass',
        filterFreq: 1100,
        filterFreqEnd: 2800,
        filterQ: 1.1,
        delay: 0.04,
        attack: 0.03,
      });
    } else if (element === 'rock') {
      this.noise(ctx, {
        duration: 0.2,
        gain: 0.18,
        filterType: 'bandpass',
        filterFreq: 420,
        filterFreqEnd: 160,
        filterQ: 1.2,
        delay: 0.03,
        attack: 0.003,
      });
      this.tone(ctx, { type: 'sine', freq: 95, freqEnd: 42, duration: 0.26, gain: 0.2, delay: 0.04, attack: 0.004 });
    }
  }

  private qHitSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'triangle', freq: 300, freqEnd: 140, duration: 0.08, gain: 0.16, attack: 0.002 });
    this.noise(ctx, {
      duration: 0.06,
      gain: 0.14,
      filterType: 'bandpass',
      filterFreq: 1600,
      filterQ: 1.0,
      attack: 0.002,
    });
  }

  private autoAimPingSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 1320, freqEnd: 1760, duration: 0.09, gain: 0.07, attack: 0.002 });
  }

  private iceRootSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 1760, duration: 0.3, gain: 0.13, attack: 0.002 });
    this.tone(ctx, { type: 'sine', freq: 2637, duration: 0.24, gain: 0.09, delay: 0.02, attack: 0.002 });
    this.tone(ctx, { type: 'triangle', freq: 880, freqEnd: 660, duration: 0.26, gain: 0.09, delay: 0.01, attack: 0.004 });
    this.noise(ctx, {
      duration: 0.09,
      gain: 0.12,
      filterType: 'highpass',
      filterFreq: 3800,
      attack: 0.002,
    });
  }

  private rockExecuteSynth(ctx: AudioContext): void {
    this.noise(ctx, {
      duration: 0.22,
      gain: 0.3,
      filterType: 'bandpass',
      filterFreq: 1500,
      filterFreqEnd: 380,
      filterQ: 0.9,
      attack: 0.002,
    });
    this.noise(ctx, {
      duration: 0.12,
      gain: 0.16,
      filterType: 'highpass',
      filterFreq: 3000,
      delay: 0.02,
      attack: 0.002,
    });
    this.tone(ctx, { type: 'sine', freq: 130, freqEnd: 36, duration: 0.34, gain: 0.3, attack: 0.003 });
    this.tone(ctx, {
      type: 'square',
      freq: 170,
      freqEnd: 62,
      duration: 0.16,
      gain: 0.11,
      filterType: 'lowpass',
      filterFreq: 520,
      attack: 0.003,
    });
    this.tone(ctx, { type: 'sine', freq: 2093, duration: 0.18, gain: 0.06, delay: 0.04, attack: 0.002 });
  }

  private canopySynth(ctx: AudioContext): void {
    this.noise(ctx, {
      duration: 0.3,
      gain: 0.1,
      filterType: 'bandpass',
      filterFreq: 1600,
      filterFreqEnd: 2600,
      filterQ: 1.1,
      attack: 0.06,
    });
  }

  private eDashSynth(ctx: AudioContext): void {
    this.noise(ctx, {
      duration: 0.24,
      gain: 0.2,
      filterType: 'bandpass',
      filterFreq: 420,
      filterFreqEnd: 2600,
      filterQ: 1.3,
      attack: 0.035,
    });
    this.noise(ctx, {
      duration: 0.18,
      gain: 0.12,
      filterType: 'bandpass',
      filterFreq: 2400,
      filterFreqEnd: 900,
      filterQ: 1.5,
      delay: 0.06,
      attack: 0.02,
    });
    this.tone(ctx, {
      type: 'sawtooth',
      freq: 300,
      freqEnd: 520,
      duration: 0.2,
      gain: 0.07,
      filterType: 'lowpass',
      filterFreq: 1500,
      attack: 0.03,
    });
    this.tone(ctx, { type: 'sine', freq: 70, freqEnd: 120, duration: 0.2, gain: 0.14, attack: 0.02 });
  }

  private eHitSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 150, freqEnd: 55, duration: 0.13, gain: 0.24, attack: 0.002 });
    this.noise(ctx, {
      duration: 0.08,
      gain: 0.14,
      filterType: 'bandpass',
      filterFreq: 900,
      filterQ: 0.9,
      attack: 0.002,
    });
  }

  private rCastSynth(ctx: AudioContext): void {
    this.tone(ctx, {
      type: 'sawtooth',
      freq: 60,
      freqEnd: 120,
      duration: 0.24,
      gain: 0.14,
      filterType: 'lowpass',
      filterFreq: 420,
      filterQ: 1.5,
      attack: 0.03,
    });
    this.tone(ctx, { type: 'sine', freq: 80, freqEnd: 160, duration: 0.24, gain: 0.14, attack: 0.04 });
    this.noise(ctx, {
      duration: 0.22,
      gain: 0.08,
      filterType: 'bandpass',
      filterFreq: 300,
      filterFreqEnd: 1200,
      filterQ: 1.2,
      attack: 0.06,
    });
  }

  private rShockwaveSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 110, freqEnd: 38, duration: 0.42, gain: 0.3, attack: 0.006 });
    this.tone(ctx, {
      type: 'sawtooth',
      freq: 190,
      freqEnd: 55,
      duration: 0.36,
      gain: 0.13,
      filterType: 'lowpass',
      filterFreq: 700,
      filterQ: 1.2,
      attack: 0.006,
    });
    this.noise(ctx, {
      duration: 0.38,
      gain: 0.22,
      filterType: 'bandpass',
      filterFreq: 500,
      filterFreqEnd: 140,
      filterQ: 0.9,
      attack: 0.012,
    });
  }

  private rTerrainHitSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 160, freqEnd: 60, duration: 0.14, gain: 0.22, attack: 0.002 });
    this.noise(ctx, {
      duration: 0.12,
      gain: 0.16,
      filterType: 'bandpass',
      filterFreq: 800,
      filterFreqEnd: 300,
      filterQ: 0.8,
      attack: 0.002,
    });
  }

  private rDetonationSynth(ctx: AudioContext, element: Element | undefined): void {
    const isWall = element === 'rock';
    this.tone(ctx, {
      type: 'sine',
      freq: isWall ? 95 : 85,
      freqEnd: 28,
      duration: isWall ? 0.7 : 0.55,
      gain: isWall ? 0.42 : 0.34,
      attack: 0.005,
    });
    this.tone(ctx, { type: 'triangle', freq: 150, freqEnd: 42, duration: 0.32, gain: 0.16, attack: 0.004 });
    this.noise(ctx, {
      duration: isWall ? 0.55 : 0.4,
      gain: 0.26,
      filterType: 'lowpass',
      filterFreq: isWall ? 750 : 600,
      filterFreqEnd: 110,
      filterQ: 0.7,
      attack: 0.004,
    });
    if (isWall) {
      this.noise(ctx, {
        duration: 0.22,
        gain: 0.16,
        filterType: 'bandpass',
        filterFreq: 1800,
        filterFreqEnd: 500,
        filterQ: 0.9,
        delay: 0.02,
        attack: 0.003,
      });
    }
  }

  private stunPingSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 1480, freqEnd: 1110, duration: 0.18, gain: 0.05, attack: 0.004 });
  }

  private flashSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 1900, freqEnd: 420, duration: 0.16, gain: 0.2, attack: 0.003 });
    this.tone(ctx, { type: 'triangle', freq: 2600, freqEnd: 900, duration: 0.12, gain: 0.1, delay: 0.01, attack: 0.002 });
    this.noise(ctx, {
      duration: 0.14,
      gain: 0.14,
      filterType: 'bandpass',
      filterFreq: 3600,
      filterFreqEnd: 800,
      filterQ: 1.3,
      attack: 0.002,
    });
  }

  private igniteCastSynth(ctx: AudioContext): void {
    this.noise(ctx, {
      duration: 0.42,
      gain: 0.2,
      filterType: 'bandpass',
      filterFreq: 3200,
      filterFreqEnd: 2200,
      filterQ: 0.8,
      attack: 0.02,
    });
    this.noise(ctx, {
      duration: 0.34,
      gain: 0.14,
      filterType: 'highpass',
      filterFreq: 4600,
      delay: 0.02,
      attack: 0.015,
    });
    this.tone(ctx, {
      type: 'sawtooth',
      freq: 140,
      freqEnd: 90,
      duration: 0.35,
      gain: 0.08,
      filterType: 'lowpass',
      filterFreq: 500,
      attack: 0.02,
    });
    this.noise(ctx, {
      duration: 0.045,
      gain: 0.1,
      filterType: 'bandpass',
      filterFreq: 5200,
      filterQ: 2.4,
      delay: 0.1,
      attack: 0.001,
    });
    this.noise(ctx, {
      duration: 0.04,
      gain: 0.08,
      filterType: 'bandpass',
      filterFreq: 4300,
      filterQ: 2.8,
      delay: 0.22,
      attack: 0.001,
    });
  }

  private igniteTickSynth(ctx: AudioContext): void {
    this.noise(ctx, {
      duration: 0.07,
      gain: 0.09,
      filterType: 'bandpass',
      filterFreq: 3600,
      filterQ: 1.6,
      attack: 0.002,
    });
    this.tone(ctx, { type: 'sine', freq: 520, freqEnd: 360, duration: 0.07, gain: 0.04, attack: 0.002 });
  }

  private hydraSynth(ctx: AudioContext): void {
    this.noise(ctx, {
      duration: 0.26,
      gain: 0.26,
      filterType: 'bandpass',
      filterFreq: 1800,
      filterFreqEnd: 320,
      filterQ: 1.0,
      attack: 0.003,
    });
    this.tone(ctx, {
      type: 'sawtooth',
      freq: 220,
      freqEnd: 70,
      duration: 0.24,
      gain: 0.14,
      filterType: 'lowpass',
      filterFreq: 900,
      filterQ: 1.2,
      attack: 0.003,
    });
    this.tone(ctx, { type: 'sine', freq: 105, freqEnd: 44, duration: 0.26, gain: 0.24, attack: 0.004 });
    this.tone(ctx, { type: 'triangle', freq: 620, freqEnd: 300, duration: 0.12, gain: 0.08, delay: 0.01, attack: 0.002 });
  }

  private hydraHitSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 130, freqEnd: 48, duration: 0.18, gain: 0.24, attack: 0.002 });
    this.noise(ctx, {
      duration: 0.12,
      gain: 0.16,
      filterType: 'bandpass',
      filterFreq: 700,
      filterFreqEnd: 260,
      filterQ: 0.9,
      attack: 0.002,
    });
  }

  private aaStrikeSynth(ctx: AudioContext, element: Element | undefined): void {
    this.tone(ctx, { type: 'triangle', freq: 260, freqEnd: 120, duration: 0.075, gain: 0.16, attack: 0.002 });
    this.noise(ctx, {
      duration: 0.055,
      gain: 0.16,
      filterType: 'bandpass',
      filterFreq: 2200,
      filterFreqEnd: 900,
      filterQ: 0.8,
      attack: 0.002,
    });
    if (element === 'ice') {
      this.tone(ctx, { type: 'sine', freq: 2637, duration: 0.08, gain: 0.04, attack: 0.002 });
    } else if (element === 'rock') {
      this.tone(ctx, { type: 'sine', freq: 110, freqEnd: 70, duration: 0.09, gain: 0.08, attack: 0.002 });
    }
  }

  private passiveProcSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 1568, duration: 0.14, gain: 0.09, attack: 0.002 });
    this.tone(ctx, { type: 'sine', freq: 2093, duration: 0.12, gain: 0.06, delay: 0.015, attack: 0.002 });
    this.noise(ctx, { duration: 0.06, gain: 0.05, filterType: 'highpass', filterFreq: 5000, attack: 0.002 });
  }

  private passiveResetSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'triangle', freq: 660, duration: 0.1, gain: 0.09, attack: 0.004 });
    this.tone(ctx, { type: 'triangle', freq: 990, duration: 0.14, gain: 0.09, delay: 0.07, attack: 0.004 });
  }

  private bufferClickSynth(ctx: AudioContext): void {
    this.tone(ctx, {
      type: 'square',
      freq: 1400,
      freqEnd: 1100,
      duration: 0.035,
      gain: 0.045,
      filterType: 'lowpass',
      filterFreq: 3000,
      attack: 0.001,
    });
  }

  private promptSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'triangle', freq: 880, duration: 0.07, gain: 0.08, attack: 0.003 });
    this.tone(ctx, { type: 'triangle', freq: 1175, duration: 0.09, gain: 0.07, delay: 0.06, attack: 0.003 });
  }

  private dummyDownSynth(ctx: AudioContext): void {
    this.tone(ctx, { type: 'sine', freq: 220, freqEnd: 70, duration: 0.25, gain: 0.16, attack: 0.003 });
    this.noise(ctx, { duration: 0.16, gain: 0.1, filterType: 'lowpass', filterFreq: 900, attack: 0.003 });
  }

  private drillFanfareSynth(ctx: AudioContext, grade: Grade): void {
    if (grade === 'FAIL') {
      this.tone(ctx, { type: 'triangle', freq: 330, freqEnd: 277, duration: 0.22, gain: 0.14, attack: 0.008 });
      this.tone(ctx, { type: 'triangle', freq: 247, freqEnd: 196, duration: 0.32, gain: 0.15, delay: 0.18, attack: 0.008 });
      this.tone(ctx, { type: 'sine', freq: 123, freqEnd: 98, duration: 0.32, gain: 0.1, delay: 0.18, attack: 0.01 });
      return;
    }

    let notes: number[];
    let noteDur = 0.12;
    let spacing = 0.095;
    let gain = 0.14;
    let shimmer = false;

    switch (grade) {
      case 'S+':
        notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
        noteDur = 0.34;
        spacing = 0.085;
        gain = 0.17;
        shimmer = true;
        break;
      case 'S':
        notes = [523.25, 659.25, 783.99, 1046.5];
        noteDur = 0.3;
        spacing = 0.09;
        gain = 0.16;
        shimmer = true;
        break;
      case 'A':
        notes = [523.25, 659.25, 783.99];
        noteDur = 0.26;
        spacing = 0.095;
        gain = 0.14;
        break;
      case 'B':
        notes = [440, 554.37, 659.25];
        noteDur = 0.24;
        spacing = 0.1;
        gain = 0.13;
        break;
      case 'C':
        notes = [440, 523.25];
        noteDur = 0.22;
        spacing = 0.11;
        gain = 0.12;
        break;
      default:
        notes = [523.25];
        break;
    }

    for (let i = 0; i < notes.length; i += 1) {
      const f = notes[i] ?? 523.25;
      const delay = i * spacing;
      const isLast = i === notes.length - 1;
      this.tone(ctx, {
        type: 'triangle',
        freq: f,
        duration: isLast ? noteDur * 1.6 : noteDur,
        gain,
        delay,
        attack: 0.008,
      });
      this.tone(ctx, {
        type: 'sine',
        freq: f * 2,
        duration: isLast ? noteDur * 1.2 : noteDur * 0.8,
        gain: gain * 0.35,
        delay: delay + 0.01,
        attack: 0.006,
      });
      if (shimmer && isLast) {
        this.tone(ctx, {
          type: 'sine',
          freq: f * 3,
          duration: noteDur * 1.4,
          gain: gain * 0.22,
          delay: delay + 0.02,
          attack: 0.005,
        });
        this.noise(ctx, {
          duration: 0.25,
          gain: 0.05,
          filterType: 'highpass',
          filterFreq: 5200,
          delay,
          attack: 0.02,
        });
      }
    }

    if (grade === 'S+') {
      const tail = [2093, 2637, 3136];
      for (let i = 0; i < tail.length; i += 1) {
        this.tone(ctx, {
          type: 'sine',
          freq: tail[i] ?? 2093,
          duration: 0.22,
          gain: 0.07,
          delay: notes.length * spacing + i * 0.05,
          attack: 0.003,
        });
      }
    }
  }
}
