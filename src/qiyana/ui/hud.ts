/**
 * Live HUD for the Qiyana Combo Trainer.
 *
 * Renders:
 *  - Top bar: brand, drill selector (Pre-6 / Level 6+ + Sandbox), mode toggle,
 *    tempo pills, ghost-hints toggle, camera-lock pill (Y), turret-range
 *    toggle pill, mute, settings, retry.
 *  - Top-left drill objective card: drill name, par, live timer, step chips
 *    (green = done, gold = active), and Drill 1 live terrain flick prompt.
 *  - Bottom-center authentic Qiyana ability HUD: element emblem, Royal Privilege
 *    passive indicator, dynamically styled Q / W / E / R / D / F / 1 slots with
 *    radial cooldown sweeps and keybind labels, champion stats strip, dummy HP.
 *  - Live scrolling input ticker directly above the ability bar.
 *  - Toasts for W_REJECTED / diagnostic feedback.
 */

import { DRILLS } from '../sim/drills';
import type {
  AttemptTracker,
  BootsTier,
  DrillDef,
  DrillMode,
  Element,
  InputAction,
  SimEvent,
  SimState,
} from '../sim/types';
import type { KeybindConfig } from '../input/keybinds';
import { formatKeyCode } from '../input/keybinds';

export interface HudCallbacks {
  onDrillSelect: (drillId: number | null) => void;
  onModeSelect: (mode: DrillMode) => void;
  onTempoSelect: (tempo: number) => void;
  onGhostHintsToggle: (enabled: boolean) => void;
  onToggleCameraLock: () => void;
  onToggleTurretRanges: () => void;
  onBootsTierChange: (tier: BootsTier) => void;
  onMuteToggle: (muted: boolean) => void;
  onOpenSettings: () => void;
  onRetry: () => void;
}

export type TickerKind = 'input' | 'aa' | 'good' | 'gold' | 'info' | 'error';

export interface TickerEntry {
  timeMs: number;
  label: string;
  kind: TickerKind;
  sub?: string;
}

export type ToastKind = 'error' | 'success' | 'info' | 'gold';

type SlotKey = 'q' | 'w' | 'e' | 'r' | 'd' | 'f' | 'hydra';
type BindKey = SlotKey | 'attack' | 'stop' | 'retry' | 'toggleCam' | 'centerCam';
type HudCameraMode = 'locked' | 'free';

type StepState = 'done' | 'active' | 'pending';

interface StepChip {
  id: string;
  label: string;
  state: StepState;
  element?: Element;
  seq?: boolean;
}

interface SlotEls {
  root: HTMLDivElement;
  key: HTMLSpanElement;
  cd: HTMLDivElement;
  cdText: HTMLSpanElement;
  badge: HTMLSpanElement | null;
}

const ELEMENT_LABEL: Record<Element, string> = {
  none: 'NONE',
  rock: 'ROCK',
  ice: 'ICE',
  grass: 'GRASS',
};

const ELEMENT_SHORT: Record<Element, string> = {
  none: 'BASE',
  rock: 'ROCK',
  ice: 'ICE',
  grass: 'GRASS',
};

const ELEMENT_PROMPT: Record<Element, string> = {
  none: 'NEUTRAL',
  rock: 'ROCK WALL',
  ice: 'RIVER (ICE)',
  grass: 'BRUSH (GRASS)',
};

const ELEMENT_GLYPH: Record<Element, string> = {
  none: '◇',
  rock: '▲',
  ice: '❄',
  grass: '❖',
};

const DEFAULT_KEY_CODE: Record<BindKey, string> = {
  q: 'KeyQ',
  w: 'KeyW',
  e: 'KeyE',
  r: 'KeyR',
  d: 'KeyD',
  f: 'KeyF',
  hydra: 'Digit1',
  attack: 'KeyA',
  stop: 'KeyS',
  retry: 'Tab',
  toggleCam: 'KeyY',
  centerCam: 'Space',
};

const KEY_CANDIDATES: Record<BindKey, string[]> = {
  q: ['Q', 'q', 'keyQ', 'abilityQ'],
  w: ['W', 'w', 'keyW', 'abilityW'],
  e: ['E', 'e', 'keyE', 'abilityE'],
  r: ['R', 'r', 'keyR', 'abilityR'],
  d: ['D', 'd', 'keyD', 'ignite'],
  f: ['F', 'f', 'keyF', 'flash'],
  hydra: ['HYDRA', 'hydra', 'Hydra', 'item1', 'item', 'digit1', 'one', 'slot1'],
  attack: ['ATTACK_MOVE', 'attackMove', 'attack', 'A', 'a', 'keyA'],
  stop: ['STOP', 'stop', 'S', 's', 'keyS'],
  retry: ['RETRY', 'retry', 'tab', 'retryKey', 'retryPrimary'],
  toggleCam: ['TOGGLE_CAM_LOCK', 'toggleCamLock', 'toggleCam', 'cameraLock'],
  centerCam: ['CENTER_CAMERA', 'centerCamera', 'centerCam'],
};

const CD_MAX: Record<SlotKey, number> = {
  q: 7,
  w: 7,
  e: 10,
  r: 100,
  d: 180,
  f: 300,
  hydra: 10,
};

const SLOT_META: Array<{
  slot: SlotKey;
  bind: BindKey;
  kind: 'main' | 'utility';
  title: string;
  icon: string;
}> = [
  {
    slot: 'q',
    bind: 'q',
    kind: 'main',
    title: 'Edge of Ixtal / Elemental Wrath',
    icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5 19.5 12 12 21.5 4.5 12Z" opacity=".26"/><path d="M12 5.6 17 12l-5 6.4L7 12Z"/></svg>',
  },
  {
    slot: 'w',
    bind: 'w',
    kind: 'main',
    title: 'Terrashape — flick onto Rock / Ice / Grass terrain',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M3 19 9.2 7.4l4.1 6.9 2.8-4.3L21 19Z" fill="currentColor" fill-opacity=".24"/></svg>',
  },
  {
    slot: 'e',
    bind: 'e',
    kind: 'main',
    title: 'Audacity — dash through target (press Q mid-dash to buffer)',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h12"/><path d="m11 6 6 6-6 6"/><path d="M20 5v14" opacity=".45"/></svg>',
  },
  {
    slot: 'r',
    bind: 'r',
    kind: 'main',
    title: 'Supreme Display of Talent — aim into terrain for stun + damage',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="2.5" fill="currentColor"/><circle cx="12" cy="12" r="6.2" opacity=".45"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/></svg>',
  },
  {
    slot: 'd',
    bind: 'd',
    kind: 'utility',
    title: 'Ignite — targeted true damage DoT (600u)',
    icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.4 2.5c.6 3 2.3 4.6 3.7 6.3 1.4 1.7 2.4 3.3 2.4 5.6A6.5 6.5 0 0 1 12 21a6.5 6.5 0 0 1-6.5-6.6c0-2.6 1.4-4.4 2.8-5.6.2 1.7.9 2.8 1.8 3.4-.1-3.6.8-6.6 2.3-9.7z"/></svg>',
  },
  {
    slot: 'f',
    bind: 'f',
    kind: 'utility',
    title: 'Flash — 400u instant blink (works during R windup)',
    icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13.5 2 4.8 13.6h5.7L9 22l9-12.2h-5.8z"/></svg>',
  },
  {
    slot: 'hydra',
    bind: 'hydra',
    kind: 'utility',
    title: 'Profane Hydra — radial cleave, cancels AA recovery',
    icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.5 2.4 6.3 6.3 2.4-6.3 2.4L12 20l-2.4-6.4L3.3 11.2l6.3-2.4z"/><circle cx="12" cy="11.2" r="1.7" fill="#0b0f16"/></svg>',
  },
];

const ICON_BRAND =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2 20 12 12 22 4 12Z"/><path d="M12 7 16 12 12 17 8 12Z" fill="currentColor" stroke="none"/></svg>';

const ICON_GEAR =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.1"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.03 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01a1.7 1.7 0 0 0 1.02-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01a1.7 1.7 0 0 0 1.56 1.02H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.03z"/></svg>';

const ICON_SOUND_ON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" fill="currentColor" fill-opacity=".25"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.2 6.4a8 8 0 0 1 0 11.2"/></svg>';

const ICON_SOUND_OFF =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" fill="currentColor" fill-opacity=".25"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>';

const ICON_GHOST =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2.5 12s3.4-6.2 9.5-6.2S21.5 12 21.5 12s-3.4 6.2-9.5 6.2S2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/></svg>';

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  html?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html !== undefined) node.innerHTML = html;
  return node;
}

function formatKeyLabel(code: string): string {
  try {
    const formatted = formatKeyCode(code);
    if (typeof formatted === 'string' && formatted.length > 0) return formatted;
  } catch {
    /* fall through to local formatting */
  }
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
}

function rawKeyCode(cfg: KeybindConfig | null | undefined, bind: BindKey): string {
  const rec = cfg as unknown as Record<string, unknown> | null | undefined;
  if (rec) {
    for (const name of KEY_CANDIDATES[bind]) {
      const value = rec[name];
      if (typeof value === 'string' && value.length > 0) return value;
    }
  }
  return DEFAULT_KEY_CODE[bind];
}

interface KeyLabels {
  q: string;
  w: string;
  e: string;
  r: string;
  d: string;
  f: string;
  hydra: string;
  attack: string;
  stop: string;
  retry: string;
  toggleCam: string;
  centerCam: string;
}

function resolveKeyLabels(cfg: KeybindConfig | null | undefined): KeyLabels {
  return {
    q: formatKeyLabel(rawKeyCode(cfg, 'q')),
    w: formatKeyLabel(rawKeyCode(cfg, 'w')),
    e: formatKeyLabel(rawKeyCode(cfg, 'e')),
    r: formatKeyLabel(rawKeyCode(cfg, 'r')),
    d: formatKeyLabel(rawKeyCode(cfg, 'd')),
    f: formatKeyLabel(rawKeyCode(cfg, 'f')),
    hydra: formatKeyLabel(rawKeyCode(cfg, 'hydra')),
    attack: formatKeyLabel(rawKeyCode(cfg, 'attack')),
    stop: formatKeyLabel(rawKeyCode(cfg, 'stop')),
    retry: formatKeyLabel(rawKeyCode(cfg, 'retry')),
    toggleCam: formatKeyLabel(rawKeyCode(cfg, 'toggleCam')),
    centerCam: formatKeyLabel(rawKeyCode(cfg, 'centerCam')),
  };
}

function setText(node: HTMLElement, value: string): void {
  if (node.textContent !== value) node.textContent = value;
}

function computeCompletionFlags(
  drill: DrillDef,
  state: SimState,
  tracker: AttemptTracker | null,
): Record<string, boolean> {
  if (!tracker) return {};
  const hits = tracker.qHits;
  const hasIce = hits.some((hit) => hit.element === 'ice');
  const hasRock = hits.some((hit) => hit.element === 'rock');
  const hasGrass = hits.some((hit) => hit.element === 'grass');
  const autoHit = hits.some((hit) => hit.autoAimed);
  const qCast = tracker.qCasts > 0;
  const aa = tracker.aaHitCount;
  const wValid = tracker.wValid > 0;
  const wRock = tracker.wToRockInDrill;
  const eCast = tracker.eCasts > 0;
  const flash = tracker.flashes.length > 0;
  const rCast = tracker.rCasts > 0;
  const rDet = tracker.rDetonationHit;
  const rFlash = tracker.rFlashExecuted;
  const ignite = tracker.igniteCastAtMs !== null;
  const hydra = tracker.hydraCasts.length > 0;

  switch (drill.id) {
    case 2:
      return { q1: hasGrass, w: wRock, q2: hasRock };
    case 3:
      return { e: eCast, q: autoHit, flick: autoHit };
    case 4:
      return { e: eCast, q1: hasIce, w: wRock, q2: hasRock };
    case 5:
      return { e: eCast, aa: aa >= 1, q1: hasIce, w: wRock, q2: hasRock };
    case 6:
      return { q1: hasGrass, w: wValid, q2: hits.length >= 2 };
    case 7:
      return { e: eCast, q1: hasIce, r: rDet, w: wRock, q2: hasRock };
    case 8:
      return { f: flash, e: eCast, q1: hasIce, r: rDet, aa: aa >= 1, w: wRock, q2: hasRock };
    case 9:
      return { r: rCast, f: rFlash, w: wValid, q: hasRock };
    case 10:
      return {
        e: eCast,
        r: rDet,
        d: ignite,
        aa1: aa >= 1,
        hydra,
        q1: hasIce,
        w: wRock,
        aa2: aa >= 2,
        q2: hasRock,
      };
    default: {
      const out: Record<string, boolean> = {};
      for (const step of drill.steps) {
        switch (step.action) {
          case 'Q':
            out[step.id] =
              step.element === 'ice' ? hasIce : step.element === 'rock' ? hasRock : qCast;
            break;
          case 'W':
            out[step.id] = wValid;
            break;
          case 'E':
            out[step.id] = eCast;
            break;
          case 'R':
            out[step.id] = rCast;
            break;
          case 'AA':
            out[step.id] = aa >= 1;
            break;
          case 'F':
            out[step.id] = flash;
            break;
          case 'D':
            out[step.id] = ignite;
            break;
          case '1':
            out[step.id] = hydra;
            break;
          default:
            out[step.id] = false;
            break;
        }
      }
      return out;
    }
  }
}

function computeStepChips(
  drill: DrillDef,
  state: SimState,
  tracker: AttemptTracker | null,
): StepChip[] {
  const passed = state.status === 'passed';

  if (drill.id === 1 && state.prompt) {
    const prompt = state.prompt;
    return prompt.sequence.map((element, index) => {
      const st: StepState = passed
        ? 'done'
        : index < prompt.index
          ? 'done'
          : index === prompt.index
            ? 'active'
            : 'pending';
      return {
        id: `prompt_${index + 1}`,
        label: `${index + 1} ${ELEMENT_SHORT[element]}`,
        state: st,
        element,
        seq: true,
      };
    });
  }

  const flags = computeCompletionFlags(drill, state, tracker);
  const chips: StepChip[] = [];
  let prefixOk = true;
  let activeAssigned = false;

  for (const step of drill.steps) {
    const done = passed || (prefixOk && !!flags[step.id]);
    if (!done) prefixOk = false;
    let st: StepState;
    if (done) {
      st = 'done';
    } else if (!activeAssigned) {
      st = 'active';
      activeAssigned = true;
    } else {
      st = 'pending';
    }
    chips.push({ id: step.id, label: step.label, state: st, element: step.element });
  }

  if (chips.length === 0) {
    let activeAssignedFallback = false;
    for (let i = 0; i < drill.expectedCombo.length; i += 1) {
      const label = drill.expectedCombo[i]!;
      let st: StepState = 'pending';
      if (passed) st = 'done';
      else if (!activeAssignedFallback) {
        st = 'active';
        activeAssignedFallback = true;
      }
      chips.push({ id: `combo_${i}`, label, state: st });
    }
  }

  return chips;
}

export class Hud {
  private callbacks: HudCallbacks;
  private container: HTMLElement;
  private elements: HTMLElement[] = [];

  private drill: DrillDef | null = null;
  private mode: DrillMode = 'guided';
  private tempo = 1;
  private ghostHintsEnabled = true;
  private muted = false;
  private labels: KeyLabels = resolveKeyLabels(null);
  private cameraMode: HudCameraMode = 'locked';
  private turretRanges = true;
  private bootsTier: BootsTier = 'tier1';
  private readonly listenerController = new AbortController();

  private tickerEntries: TickerEntry[] = [];
  private toastTimers = new Set<number>();
  private toastStack!: HTMLDivElement;
  private slots = new Map<SlotKey, SlotEls>();

  // Cached DOM references
  private drillSelect!: HTMLSelectElement;
  private modeButtons = new Map<DrillMode, HTMLButtonElement>();
  private tempoButtons = new Map<string, HTMLButtonElement>();
  private ghostButton!: HTMLButtonElement;
  private cameraButton!: HTMLButtonElement;
  private cameraKeySpan!: HTMLSpanElement;
  private cameraText!: HTMLSpanElement;
  private turretButton!: HTMLButtonElement;
  private turretText!: HTMLSpanElement;
  private muteButton!: HTMLButtonElement;
  private retryButton!: HTMLButtonElement;
  private retryKeySpan!: HTMLSpanElement;

  private objectiveCard!: HTMLElement;
  private modeBadge!: HTMLSpanElement;
  private timerEl!: HTMLSpanElement;
  private titleEl!: HTMLHeadingElement;
  private descEl!: HTMLParagraphElement;
  private promptBanner!: HTMLDivElement;
  private promptMain!: HTMLSpanElement;
  private promptFlickTime!: HTMLSpanElement;
  private chipsWrap!: HTMLDivElement;
  private sandboxTips!: HTMLDivElement;
  private bootsBar!: HTMLDivElement;
  private bootsButtons = new Map<BootsTier, HTMLButtonElement>();
  private parEl!: HTMLSpanElement;
  private progressEl!: HTMLSpanElement;

  private emblem!: HTMLDivElement;
  private emblemGlyph!: HTMLDivElement;
  private emblemLabel!: HTMLDivElement;
  private rpIndicator!: HTMLDivElement;
  private rpText!: HTMLSpanElement;
  private statMs!: HTMLSpanElement;
  private statAs!: HTMLSpanElement;
  private statBuffs!: HTMLSpanElement;
  private targetPanel!: HTMLDivElement;
  private targetHpText!: HTMLSpanElement;
  private targetFill!: HTMLDivElement;
  private targetSub!: HTMLDivElement;

  // Last rendered signatures to avoid per-frame DOM churn
  private stepSig = '';
  private promptSig = '';
  private statusSig = '';
  private lastDrillId: number | null | undefined = undefined;

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.build();
    this.setKeybinds(undefined);
    this.setMode('guided');
    this.setTempo(1);
    this.setGhostHints(true);
    this.setCameraMode('locked');
    this.setTurretRanges(true);
    this.setBootsTier('tier1');
    this.setMuted(false);
  }

  // -------------------------------------------------------------------------
  // DOM construction
  // -------------------------------------------------------------------------

  private build(): void {
    this.buildTopBar();
    this.buildObjectiveCard();
    this.buildToastStack();
    this.buildBottomHud();
  }

  private buildTopBar(): void {
    const bar = h('header', 'topbar glass');

    const brand = h('div', 'brand');
    const mark = h('span', 'brand-mark', ICON_BRAND);
    const name = h('span', 'brand-name');
    name.textContent = 'QIYANA COMBO TRAINER';
    brand.append(mark, name);

    const controls = h('div', 'topbar-controls');

    // Drill selector
    const selectWrap = h('div', 'drill-select-wrap');
    const select = h('select', 'drill-select');
    select.setAttribute('aria-label', 'Select drill');
    const pre6Group = document.createElement('optgroup');
    pre6Group.label = 'Pre-6 Fundamentals — Drills 1–6';
    const lv6Group = document.createElement('optgroup');
    lv6Group.label = 'Level 6+ Burst — Drills 7–10';
    for (const drill of DRILLS) {
      const opt = document.createElement('option');
      opt.value = String(drill.id);
      opt.textContent = `${drill.id}. ${drill.name}`;
      (drill.profile === 'pre6' ? pre6Group : lv6Group).appendChild(opt);
    }
    const sandboxOpt = document.createElement('option');
    sandboxOpt.value = 'sandbox';
    sandboxOpt.textContent = 'Free Practice Sandbox';
    select.append(pre6Group, lv6Group, sandboxOpt);
    select.addEventListener('change', () => {
      if (select.value === 'sandbox') {
        this.callbacks.onDrillSelect(null);
      } else {
        const id = Number(select.value);
        if (Number.isFinite(id)) this.callbacks.onDrillSelect(id);
      }
      select.blur();
    });
    selectWrap.append(select);
    this.drillSelect = select;

    // Mode segmented control
    const modeSeg = h('div', 'segmented mode-seg');
    modeSeg.setAttribute('role', 'group');
    modeSeg.setAttribute('aria-label', 'Training mode');
    const modes: Array<{ id: DrillMode; label: string; title: string }> = [
      { id: 'guided', label: 'Guided', title: 'Guided Drill Mode — ghost hints & tempo' },
      { id: 'challenge', label: 'Challenge', title: 'Challenge / Exam Mode — strict 1.0×, no hints' },
      { id: 'sandbox', label: 'Sandbox', title: 'Free Practice Sandbox — open arena' },
    ];
    for (const m of modes) {
      const btn = h('button', 'seg-btn');
      btn.type = 'button';
      btn.dataset.mode = m.id;
      btn.textContent = m.label;
      btn.title = m.title;
      btn.addEventListener('click', () => {
        this.callbacks.onModeSelect(m.id);
        btn.blur();
      });
      this.modeButtons.set(m.id, btn);
      modeSeg.appendChild(btn);
    }

    // Tempo pills
    const tempoSeg = h('div', 'segmented tempo-seg');
    tempoSeg.setAttribute('role', 'group');
    tempoSeg.setAttribute('aria-label', 'Practice tempo');
    const tempos: Array<{ value: number; label: string }> = [
      { value: 0.5, label: '0.5×' },
      { value: 0.75, label: '0.75×' },
      { value: 1, label: '1.0×' },
    ];
    for (const t of tempos) {
      const btn = h('button', 'seg-btn');
      btn.type = 'button';
      btn.dataset.tempo = String(t.value);
      btn.textContent = t.label;
      btn.title = `Practice tempo ${t.label} (Guided only)`;
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        this.callbacks.onTempoSelect(t.value);
        btn.blur();
      });
      this.tempoButtons.set(String(t.value), btn);
      tempoSeg.appendChild(btn);
    }

    // Ghost hints toggle
    const ghostBtn = h('button', 'pill-btn ghost-toggle');
    ghostBtn.type = 'button';
    ghostBtn.title = 'Toggle Ghost Hints (Guided mode only)';
    const ghostIcon = h('span', 'btn-icon', ICON_GHOST);
    ghostIcon.style.display = 'inline-flex';
    ghostIcon.style.width = '14px';
    ghostIcon.style.height = '14px';
    const ghostText = h('span', 'ghost-text');
    ghostText.textContent = 'Ghost Hints';
    ghostBtn.append(ghostIcon, ghostText);
    ghostBtn.addEventListener('click', () => {
      if (ghostBtn.disabled) return;
      this.callbacks.onGhostHintsToggle(!this.ghostHintsEnabled);
      ghostBtn.blur();
    });
    this.ghostButton = ghostBtn;

    // Camera lock pill (Y)
    const camBtn = h('button', 'pill-btn cam-lock-pill');
    camBtn.type = 'button';
    camBtn.dataset.cameraMode = 'locked';
    camBtn.setAttribute('aria-pressed', 'true');
    camBtn.title = 'Toggle Camera Lock (Y)';
    const camKey = h('span', 'pill-key');
    camKey.textContent = this.labels.toggleCam;
    const camText = h('span', 'pill-text');
    camText.textContent = 'Cam: Locked';
    camBtn.append(camKey, camText);
    camBtn.addEventListener(
      'click',
      () => {
        this.callbacks.onToggleCameraLock();
        camBtn.blur();
      },
      { signal: this.listenerController.signal },
    );
    this.cameraButton = camBtn;
    this.cameraKeySpan = camKey;
    this.cameraText = camText;

    // Turret attack-range ring toggle pill
    const turretBtn = h('button', 'pill-btn turret-range-pill');
    turretBtn.type = 'button';
    turretBtn.dataset.enabled = 'true';
    turretBtn.setAttribute('aria-pressed', 'true');
    turretBtn.title = 'Toggle Turret Attack Range Rings';
    const turretText = h('span', 'pill-text');
    turretText.textContent = 'Turret Rings: ON';
    turretBtn.append(turretText);
    turretBtn.addEventListener(
      'click',
      () => {
        this.callbacks.onToggleTurretRanges();
        turretBtn.blur();
      },
      { signal: this.listenerController.signal },
    );
    this.turretButton = turretBtn;
    this.turretText = turretText;

    // Mute toggle
    const muteBtn = h('button', 'icon-btn mute-btn', ICON_SOUND_ON);
    muteBtn.type = 'button';
    muteBtn.title = 'Mute sound';
    muteBtn.setAttribute('aria-label', 'Toggle sound');
    muteBtn.addEventListener('click', () => {
      this.callbacks.onMuteToggle(!this.muted);
      muteBtn.blur();
    });
    this.muteButton = muteBtn;

    // Settings
    const settingsBtn = h('button', 'icon-btn settings-btn', ICON_GEAR);
    settingsBtn.type = 'button';
    settingsBtn.title = 'Settings & Keybinds (Esc / P)';
    settingsBtn.setAttribute('aria-label', 'Open settings');
    settingsBtn.addEventListener('click', () => {
      this.callbacks.onOpenSettings();
      settingsBtn.blur();
    });

    // Retry
    const retryBtn = h('button', 'retry-btn');
    retryBtn.type = 'button';
    retryBtn.title = 'Instant Retry (Tab)';
    const retryKey = h('span', 'retry-key');
    retryKey.textContent = 'Tab';
    const retryLabel = h('span');
    retryLabel.textContent = 'Retry';
    retryBtn.append(retryKey, retryLabel);
    retryBtn.addEventListener('click', () => {
      this.callbacks.onRetry();
      retryBtn.blur();
    });
    this.retryKeySpan = retryKey;
    this.retryButton = retryBtn;

    controls.append(
      selectWrap,
      modeSeg,
      tempoSeg,
      ghostBtn,
      camBtn,
      turretBtn,
      muteBtn,
      settingsBtn,
      retryBtn,
    );
    bar.append(brand, controls);
    this.container.appendChild(bar);
    this.elements.push(bar);
  }

  private buildObjectiveCard(): void {
    const card = h('aside', 'objective-card glass');
    card.setAttribute('aria-label', 'Drill objective');

    const head = h('div', 'objective-head');
    const badge = h('span', 'mode-badge');
    badge.textContent = 'GUIDED';
    const timer = h('span', 'objective-timer');
    timer.textContent = '0.000 s';
    head.append(badge, timer);

    const title = h('h2', 'objective-title');
    title.textContent = 'W Terrain Grab Accuracy';
    const desc = h('p', 'objective-desc');
    desc.textContent = '';

    const promptBanner = h('div', 'prompt-banner hidden');
    promptBanner.dataset.element = 'none';
    const promptMain = h('span', 'prompt-main');
    promptMain.textContent = '';
    const promptFlickTime = h('span', 'prompt-flick-time');
    promptFlickTime.textContent = '';
    promptBanner.append(promptMain, promptFlickTime);

    const chipsWrap = h('div', 'step-chips');

    const sandboxTips = h('div', 'sandbox-tips hidden');
    sandboxTips.innerHTML =
      '<span><b>W</b> — flick onto Rock Wall / Ice River / Grass Brush to grab &amp; dash</span>' +
      '<span><b>E → Q</b> — press Q mid-dash to buffer auto-aimed Q</span>' +
      '<span><b>R → F</b> — Flash inside the 250ms R windup to slide origin</span>' +
      '<span><b>Shift + Q/W/E/R</b> — Quick Cast with Indicator (release to cast, RMB/Esc cancels)</span>' +
      '<span><b>Y</b> Cam · <b>Space</b> Hold Center · <b>Wheel</b> Zoom · <b>Minimap</b> LMB pan / RMB move</span>';

    const bootsBar = h('div', 'sandbox-boots hidden');
    bootsBar.setAttribute('aria-label', 'Boots tier');
    const bootsLabel = h('span', 'boots-label', 'Boots');
    const bootsSeg = h('div', 'segmented boots-seg');
    bootsSeg.setAttribute('role', 'group');
    bootsSeg.setAttribute('aria-label', 'Boots tier move speed');
    const bootOptions: Array<{ tier: BootsTier; label: string }> = [
      { tier: 'none', label: 'No Boots (335)' },
      { tier: 'tier1', label: 'Tier 1 (360)' },
      { tier: 'tier2', label: 'Tier 2 (380)' },
    ];
    for (const option of bootOptions) {
      const btn = h('button', 'seg-btn');
      btn.type = 'button';
      btn.dataset.bootsTier = option.tier;
      btn.textContent = option.label;
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener(
        'click',
        () => {
          this.setBootsTier(option.tier);
          this.callbacks.onBootsTierChange(option.tier);
          btn.blur();
        },
        { signal: this.listenerController.signal },
      );
      this.bootsButtons.set(option.tier, btn);
      bootsSeg.appendChild(btn);
    }
    bootsBar.append(bootsLabel, bootsSeg);

    const foot = h('div', 'objective-foot');
    const par = h('span', 'objective-par');
    par.textContent = '';
    const progress = h('span', 'objective-progress');
    progress.textContent = '';
    foot.append(par, progress);

    card.append(head, title, desc, promptBanner, chipsWrap, sandboxTips, bootsBar, foot);
    this.container.appendChild(card);
    this.elements.push(card);

    this.objectiveCard = card;
    this.modeBadge = badge;
    this.timerEl = timer;
    this.titleEl = title;
    this.descEl = desc;
    this.promptBanner = promptBanner;
    this.promptMain = promptMain;
    this.promptFlickTime = promptFlickTime;
    this.chipsWrap = chipsWrap;
    this.sandboxTips = sandboxTips;
    this.bootsBar = bootsBar;
    this.parEl = par;
    this.progressEl = progress;
  }

  private buildToastStack(): void {
    const stack = h('div', 'toast-stack');
    stack.setAttribute('aria-live', 'polite');
    this.container.appendChild(stack);
    this.elements.push(stack);
    this.toastStack = stack;
  }

  private buildBottomHud(): void {
    const wrap = h('section', 'bottom-hud');

    // Ticker
    const ticker = h('div', 'ticker');
    ticker.setAttribute('aria-live', 'polite');
    wrap.appendChild(ticker);

    // Ability bar
    const bar = h('div', 'ability-bar glass');

    // Champion panel
    const champPanel = h('div', 'champ-panel');
    const champTop = h('div', 'champ-top');
    const emblem = h('div', 'element-emblem');
    emblem.dataset.element = 'none';
    const emblemGlyph = h('div', 'emblem-glyph');
    emblemGlyph.textContent = ELEMENT_GLYPH.none;
    const emblemLabel = h('div', 'emblem-label');
    emblemLabel.textContent = ELEMENT_LABEL.none;
    emblem.append(emblemGlyph, emblemLabel);
    const rpIndicator = h('div', 'rp-indicator');
    rpIndicator.dataset.ready = 'true';
    const rpDot = h('span', 'rp-dot');
    const rpText = h('span', 'rp-text');
    rpText.textContent = 'Royal Privilege';
    rpIndicator.append(rpDot, rpText);
    champTop.append(emblem, rpIndicator);

    const stats = h('div', 'champ-stats');
    const statMs = h('span', 'stat');
    statMs.textContent = 'MS 360';
    const statAs = h('span', 'stat');
    statAs.textContent = 'AS 0.72';
    const statBuffs = h('span', 'stat buffs');
    statBuffs.textContent = '';
    stats.append(statMs, statAs, statBuffs);
    champPanel.append(champTop, stats);

    // Slots row
    const slotsRow = h('div', 'slots-row');
    const mainSlots = SLOT_META.filter((s) => s.kind === 'main');
    const utilitySlots = SLOT_META.filter((s) => s.kind === 'utility');

    const addSlot = (meta: (typeof SLOT_META)[number], row: HTMLElement): void => {
      const root = h('div', `ability-slot ${meta.kind}`);
      root.dataset.slot = meta.slot;
      root.title = meta.title;
      if (meta.slot === 'q') root.dataset.element = 'none';

      const key = h('span', 'slot-key');
      key.textContent = this.labels[meta.bind as SlotKey] ?? '';

      const glyph = h('span', 'slot-glyph', meta.icon);

      const cd = h('div', 'slot-cd');
      cd.dataset.active = 'false';
      cd.style.setProperty('--cd-deg', '0deg');
      const cdText = h('span', 'slot-cd-text');
      cd.appendChild(cdText);

      root.append(key, glyph);
      let badge: HTMLSpanElement | null = null;
      if (meta.slot === 'q') {
        badge = h('span', 'slot-badge');
        badge.textContent = 'BASE';
        root.appendChild(badge);
      }
      root.append(cd);

      row.appendChild(root);
      this.slots.set(meta.slot, { root, key, cd, cdText, badge });
    };

    for (const meta of mainSlots) addSlot(meta, slotsRow);
    slotsRow.appendChild(h('div', 'slot-divider'));
    for (const meta of utilitySlots) addSlot(meta, slotsRow);

    // Target panel
    const targetPanel = h('div', 'target-panel');
    targetPanel.dataset.execute = 'false';
    targetPanel.dataset.dead = 'false';
    const targetHead = h('div', 'target-head');
    const targetName = h('span', 'target-name');
    targetName.textContent = 'Training Dummy';
    const targetHpText = h('span', 'target-hp-text');
    targetHpText.textContent = '700 / 700';
    targetHead.append(targetName, targetHpText);
    const targetBar = h('div', 'target-bar');
    const targetFill = h('div', 'target-fill');
    const targetNotch = h('div', 'target-notch');
    targetBar.append(targetFill, targetNotch);
    const targetSub = h('div', 'target-sub');
    targetSub.textContent = '50% EXECUTE NOTCH';
    targetPanel.append(targetHead, targetBar, targetSub);
    targetPanel.classList.add('hidden');

    bar.append(champPanel, slotsRow, targetPanel);
    wrap.appendChild(bar);
    this.container.appendChild(wrap);
    this.elements.push(wrap);

    this.emblem = emblem;
    this.emblemGlyph = emblemGlyph;
    this.emblemLabel = emblemLabel;
    this.rpIndicator = rpIndicator;
    this.rpText = rpText;
    this.statMs = statMs;
    this.statAs = statAs;
    this.statBuffs = statBuffs;
    this.targetPanel = targetPanel;
    this.targetHpText = targetHpText;
    this.targetFill = targetFill;
    this.targetSub = targetSub;
  }

  // -------------------------------------------------------------------------
  // Public setters
  // -------------------------------------------------------------------------

  public setKeybinds(cfg: KeybindConfig | null | undefined): void {
    this.labels = resolveKeyLabels(cfg);
    for (const meta of SLOT_META) {
      const els = this.slots.get(meta.slot);
      if (!els) continue;
      setText(els.key, this.labels[meta.bind as SlotKey] ?? '');
    }
    setText(this.retryKeySpan, this.labels.retry);
    setText(this.cameraKeySpan, this.labels.toggleCam);
    this.retryButton.title = `Instant Retry (${this.labels.retry})`;
    this.setCameraMode(this.cameraMode);
    // Re-render ticker entries with refreshed keycaps (labels in existing entries stay).
    this.renderTicker();
  }

  public setMode(mode: DrillMode): void {
    this.mode = mode;
    for (const [id, btn] of this.modeButtons) {
      btn.classList.toggle('active', id === mode);
    }
    const guided = mode === 'guided';
    for (const btn of this.tempoButtons.values()) {
      btn.disabled = !guided;
    }
    this.ghostButton.disabled = !guided;
    this.ghostButton.setAttribute('aria-pressed', String(guided && this.ghostHintsEnabled));
    this.modeBadge.textContent = mode.toUpperCase();
    this.modeBadge.dataset.mode = mode;
    this.drillSelect.value = mode === 'sandbox' ? 'sandbox' : this.drill ? String(this.drill.id) : this.drillSelect.value;
  }

  public setTempo(tempo: number): void {
    this.tempo = tempo;
    const activeKey = String(tempo);
    for (const [key, btn] of this.tempoButtons) {
      btn.classList.toggle('active', key === activeKey);
    }
  }

  public setGhostHints(enabled: boolean): void {
    this.ghostHintsEnabled = enabled;
    const effective = this.mode === 'guided' && enabled;
    this.ghostButton.setAttribute('aria-pressed', String(effective));
  }

  public setCameraMode(mode: HudCameraMode): void {
    this.cameraMode = mode;
    const locked = mode === 'locked';
    this.cameraButton.dataset.cameraMode = mode;
    this.cameraButton.setAttribute('aria-pressed', String(locked));
    setText(this.cameraText, locked ? 'Cam: Locked' : 'Cam: Free');
    const key = this.labels.toggleCam;
    this.cameraButton.title = locked
      ? `Camera Locked (${key}) — press ${key} for Free Cam · ${this.labels.centerCam} holds center`
      : `Camera Free (${key}) — press ${key} to lock on Qiyana · ${this.labels.centerCam} holds center`;
  }

  public setTurretRanges(enabled: boolean): void {
    this.turretRanges = enabled;
    this.turretButton.dataset.enabled = String(enabled);
    this.turretButton.setAttribute('aria-pressed', String(enabled));
    setText(this.turretText, `Turret Rings: ${enabled ? 'ON' : 'OFF'}`);
  }

  public setBootsTier(tier: BootsTier): void {
    this.bootsTier = tier;
    for (const [key, btn] of this.bootsButtons) {
      const active = key === tier;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.muteButton.innerHTML = muted ? ICON_SOUND_OFF : ICON_SOUND_ON;
    this.muteButton.classList.toggle('muted', muted);
    this.muteButton.title = muted ? 'Sound muted (click to unmute)' : 'Mute sound';
  }

  public setDrill(drill: DrillDef | null): void {
    this.drill = drill;
    this.stepSig = '';
    this.promptSig = '';
    this.lastDrillId = drill ? drill.id : null;
    if (this.mode !== 'sandbox') {
      this.drillSelect.value = drill ? String(drill.id) : this.drillSelect.value;
    }
  }

  public setSelectedDrill(drillId: number | null): void {
    this.drillSelect.value = drillId === null ? 'sandbox' : String(drillId);
  }

  // -------------------------------------------------------------------------
  // Per-frame update
  // -------------------------------------------------------------------------

  public update(state: SimState, tracker: AttemptTracker | null = null): void {
    const drill = state.drill;
    const drillId = drill ? drill.id : null;
    if (drillId !== this.lastDrillId || (drill && this.drill !== drill)) {
      this.setDrill(drill);
    } else if (state.mode === 'sandbox' && this.lastDrillId !== null) {
      this.drill = null;
      this.lastDrillId = null;
      this.stepSig = '';
      this.promptSig = '';
    }

    // Sync mode/status chrome
    if (state.mode !== this.mode) {
      this.setMode(state.mode);
    }
    if (state.status !== this.statusSig) {
      this.statusSig = state.status;
      this.objectiveCard.dataset.status = state.status;
    }

    // Timer
    setText(this.timerEl, `${(state.timeMs / 1000).toFixed(3)} s`);

    this.updateObjective(state, tracker);
    this.updateAbilityBar(state);
    this.updateTarget(state);
  }

  private updateObjective(state: SimState, tracker: AttemptTracker | null): void {
    const drill = state.drill;

    if (!drill) {
      // Sandbox
      if (this.titleEl.textContent !== 'Free Practice Sandbox') {
        this.titleEl.textContent = 'Free Practice Sandbox';
      }
      if (this.descEl.textContent !== 'Open Mid Lane + River arena — no fail state. Practice any combo.') {
        this.descEl.textContent = 'Open Mid Lane + River arena — no fail state. Practice any combo.';
      }
      this.promptBanner.classList.add('hidden');
      this.chipsWrap.classList.add('hidden');
      this.sandboxTips.classList.remove('hidden');
      this.bootsBar.classList.remove('hidden');
      setText(this.parEl, 'NO FAIL STATE');
      const wStats =
        tracker && tracker.wAttempts > 0
          ? `W ${tracker.wValid}/${tracker.wAttempts} grabs`
          : 'Open practice';
      setText(this.progressEl, wStats);
      return;
    }

    // Drill header
    if (this.titleEl.textContent !== drill.name) {
      this.titleEl.textContent = drill.name;
    }
    if (this.descEl.textContent !== drill.description) {
      this.descEl.textContent = drill.description;
    }
    this.sandboxTips.classList.add('hidden');
    this.bootsBar.classList.add('hidden');
    this.chipsWrap.classList.remove('hidden');

    // Par readout
    if (drill.id === 1) {
      const flickPar = drill.flickPar?.sPlus ?? 160;
      setText(this.parEl, `PAR S+ ≤ ${Math.round(flickPar)}ms avg flick`);
    } else {
      setText(this.parEl, `PAR S+ ≤ ${(drill.par.sPlus / 1000).toFixed(2)}s`);
    }

    // Live progress readout
    let progress = '';
    if (drill.id === 1 && state.prompt) {
      progress = `Prompt ${Math.min(state.prompt.index + 1, state.prompt.total)}/${state.prompt.total} · W ${tracker?.wValid ?? 0}/${tracker?.wAttempts ?? 0}`;
    } else if (tracker) {
      progress = `W ${tracker.wValid}/${tracker.wAttempts} · Q ${tracker.qHits.length}/${tracker.qHits.length + tracker.qMisses.length}`;
    }
    setText(this.progressEl, progress);

    // Prompt banner + step chips
    const chips = computeStepChips(drill, state, tracker);
    const chipsSig = `${drill.id}:${state.status}:${chips.map((c) => `${c.id}=${c.state}`).join(',')}`;
    if (chipsSig !== this.stepSig) {
      this.stepSig = chipsSig;
      this.renderChips(chips, drill.id === 1);
    }

    if (drill.id === 1 && state.prompt) {
      this.renderPromptBanner(state);
    } else {
      this.promptBanner.classList.add('hidden');
      this.promptSig = '';
    }
  }

  private renderChips(chips: StepChip[], isSequence: boolean): void {
    const frag = document.createDocumentFragment();
    for (const chip of chips) {
      const node = h('span', `step-chip ${chip.state}${chip.seq || isSequence ? ' seq' : ''}`);
      node.dataset.element = chip.element ?? 'none';
      node.title = chip.label;
      const check = h('span', 'chip-check');
      check.textContent = chip.state === 'done' ? '✓' : chip.state === 'active' ? '▸' : '·';
      const text = h('span', 'chip-text');
      text.textContent = chip.label;
      node.append(check, text);
      frag.appendChild(node);
    }
    this.chipsWrap.replaceChildren(frag);
  }

  private renderPromptBanner(state: SimState): void {
    const prompt = state.prompt;
    if (!prompt) return;
    const done = state.status === 'passed' || prompt.index >= prompt.total;

    let element: Element = prompt.element;
    let awaiting = false;
    let main: string;
    let flickText = '';

    if (done) {
      main = 'SEQUENCE COMPLETE ✓';
      element = 'none';
    } else if (prompt.awaitingReticle) {
      awaiting = true;
      main = 'RETURN TO CENTER RETICLE';
    } else {
      main = `FLICK ${ELEMENT_PROMPT[prompt.element]} + W`;
      if (prompt.flickStartAtMs !== null && state.status === 'running') {
        const ms = Math.max(0, state.timeMs - prompt.flickStartAtMs);
        flickText = `${Math.round(ms)} ms`;
      }
    }

    const sig = `${main}|${element}|${awaiting}|${done}`;
    if (sig !== this.promptSig) {
      this.promptSig = sig;
      this.promptBanner.classList.remove('hidden');
      this.promptBanner.dataset.element = element;
      this.promptBanner.dataset.awaiting = String(awaiting);
      this.promptBanner.dataset.done = String(done);
      this.promptMain.textContent = main;
    }
    // Live flick timer (updated every frame while the cursor is off the reticle).
    setText(this.promptFlickTime, flickText);
  }

  private updateAbilityBar(state: SimState): void {
    const champ = state.qiyana;
    const element = champ.element;

    // Element emblem
    if (this.emblem.dataset.element !== element) {
      this.emblem.dataset.element = element;
      this.emblemGlyph.textContent = ELEMENT_GLYPH[element];
      this.emblemLabel.textContent = ELEMENT_LABEL[element];
      const qSlot = this.slots.get('q');
      if (qSlot) {
        qSlot.root.dataset.element = element;
        if (qSlot.badge) qSlot.badge.textContent = ELEMENT_SHORT[element];
      }
    } else {
      const qSlot = this.slots.get('q');
      if (qSlot && qSlot.root.dataset.element !== element) {
        qSlot.root.dataset.element = element;
        if (qSlot.badge) qSlot.badge.textContent = ELEMENT_SHORT[element];
      }
    }

    // Royal Privilege passive indicator
    const rpReady = champ.passiveReady;
    const rpReadyStr = String(rpReady);
    if (this.rpIndicator.dataset.ready !== rpReadyStr) {
      this.rpIndicator.dataset.ready = rpReadyStr;
    }
    const rpTitle = rpReady
      ? 'Royal Privilege READY — next attack or damaging ability deals bonus damage'
      : `Royal Privilege SPENT — swap to a different element with W to reset${
          champ.lastElementUsedOnTarget !== 'none'
            ? ` (last used on target: ${champ.lastElementUsedOnTarget})`
            : ''
        }`;
    if (this.rpIndicator.title !== rpTitle) this.rpIndicator.title = rpTitle;
    setText(this.rpText, rpReady ? 'Royal Privilege' : 'Privilege Spent');

    // Stats strip
    setText(this.statMs, `MS ${Math.round(champ.currentMS)}${champ.terrainMsBoost ? ' ▲' : ''}`);
    this.statMs.classList.toggle('boosted', champ.terrainMsBoost);
    this.statMs.title = champ.terrainMsBoost
      ? 'Terrain-proximity +8% move speed active'
      : 'Move speed';
    setText(this.statAs, `AS ${champ.currentAS.toFixed(2)}`);

    const buffs: string[] = [];
    if (champ.element !== 'none') buffs.push('W PASSIVE');
    if (champ.terrainMsBoost) buffs.push('+8% MS');
    if (champ.stealthed || champ.stealthMsBoost) buffs.push('STEALTH');
    setText(this.statBuffs, buffs.join(' · '));

    // Cooldown sweeps
    const cds = champ.cooldowns;
    const values: Record<SlotKey, { remaining: number; max: number }> = {
      q: { remaining: cds.q, max: CD_MAX.q },
      w: { remaining: cds.w, max: state.drill?.wCooldownOverride ?? CD_MAX.w },
      e: { remaining: cds.e, max: CD_MAX.e },
      r: { remaining: cds.r, max: CD_MAX.r },
      d: { remaining: cds.ignite, max: CD_MAX.d },
      f: { remaining: cds.flash, max: CD_MAX.f },
      hydra: { remaining: cds.hydra, max: CD_MAX.hydra },
    };
    for (const slot of Object.keys(values) as SlotKey[]) {
      const els = this.slots.get(slot);
      if (!els) continue;
      const { remaining, max } = values[slot];
      const active = remaining > 0.01;
      const safeMax = max > 0 ? max : 1;
      const frac = Math.max(0, Math.min(1, remaining / safeMax));
      els.cd.style.setProperty('--cd-deg', `${(frac * 360).toFixed(1)}deg`);
      const activeStr = String(active);
      if (els.cd.dataset.active !== activeStr) els.cd.dataset.active = activeStr;
      const readyStr = String(!active);
      if (els.root.dataset.ready !== readyStr) els.root.dataset.ready = readyStr;
      let text = '';
      if (active) {
        text = remaining >= 10 ? String(Math.ceil(remaining)) : remaining.toFixed(1);
      }
      setText(els.cdText, text);
    }
  }

  private updateTarget(state: SimState): void {
    const dummy = state.dummy;
    if (!dummy) {
      if (!this.targetPanel.classList.contains('hidden')) {
        this.targetPanel.classList.add('hidden');
      }
      return;
    }
    if (this.targetPanel.classList.contains('hidden')) {
      this.targetPanel.classList.remove('hidden');
    }
    const hp = Math.max(0, dummy.hp);
    const maxHp = Math.max(1, dummy.maxHp);
    const pct = Math.max(0, Math.min(1, hp / maxHp));
    const dead = !dummy.alive || hp <= 0;
    const execute = !dead && hp / maxHp < 0.5;

    this.targetFill.style.width = `${(pct * 100).toFixed(2)}%`;
    setText(this.targetHpText, `${Math.ceil(hp)} / ${Math.round(maxHp)}`);
    const execStr = String(execute);
    if (this.targetPanel.dataset.execute !== execStr) this.targetPanel.dataset.execute = execStr;
    const deadStr = String(dead);
    if (this.targetPanel.dataset.dead !== deadStr) this.targetPanel.dataset.dead = deadStr;
    setText(
      this.targetSub,
      dead ? 'KILLED' : execute ? 'EXECUTE RANGE (<50%)' : '50% EXECUTE NOTCH',
    );
  }

  // -------------------------------------------------------------------------
  // Ticker
  // -------------------------------------------------------------------------

  private labelForAction(action: InputAction): { label: string; kind: TickerKind; sub?: string } {
    switch (action) {
      case 'q':
        return { label: this.labels.q, kind: 'input' };
      case 'w':
        return { label: this.labels.w, kind: 'input' };
      case 'e':
        return { label: this.labels.e, kind: 'input' };
      case 'r':
        return { label: this.labels.r, kind: 'input' };
      case 'flash':
        return { label: this.labels.f, kind: 'input' };
      case 'ignite':
        return { label: this.labels.d, kind: 'input' };
      case 'hydra':
        return { label: this.labels.hydra, kind: 'input' };
      case 'attack':
        return { label: 'AA', kind: 'aa', sub: 'RMB' };
      case 'attackMove':
        return { label: `${this.labels.attack} AA`, kind: 'aa', sub: 'Move' };
      case 'move':
        return { label: 'RMB', kind: 'input', sub: 'Move' };
      case 'stop':
        return { label: this.labels.stop, kind: 'input' };
      case 'retry':
        return { label: '↻', kind: 'input', sub: 'Retry' };
      default:
        return { label: String(action).toUpperCase(), kind: 'input' };
    }
  }

  public pushAction(action: InputAction, timeMs: number): void {
    const info = this.labelForAction(action);
    this.pushTicker({ timeMs, label: info.label, kind: info.kind, sub: info.sub });
  }

  public pushEvent(ev: SimEvent): void {
    switch (ev.type) {
      case 'Q_AUTO_AIMED':
        this.pushTicker({
          timeMs: ev.timeMs,
          label: `★${this.labels.q}`,
          kind: 'good',
          sub: 'Auto-Aim',
        });
        break;
      case 'ROCK_EXECUTE':
        this.pushTicker({
          timeMs: ev.timeMs,
          label: `⚡${this.labels.q}`,
          kind: 'gold',
          sub: 'Execute',
        });
        break;
      case 'AA_CANCEL': {
        const quality = String(ev.data?.quality ?? '');
        if (quality === 'perfect') {
          this.pushTicker({ timeMs: ev.timeMs, label: '✓AA', kind: 'good', sub: 'Perfect' });
        } else if (quality === 'good') {
          this.pushTicker({ timeMs: ev.timeMs, label: '✓AA', kind: 'good', sub: 'Good' });
        } else {
          this.pushTicker({ timeMs: ev.timeMs, label: '…AA', kind: 'info', sub: 'Slow' });
        }
        break;
      }
      case 'AA_CANCELED_EARLY': {
        const remaining = Math.round(Number(ev.data?.remainingMs ?? 0));
        this.pushTicker({
          timeMs: ev.timeMs,
          label: 'AA✗',
          kind: 'error',
          sub: `-${remaining}ms`,
        });
        break;
      }
      case 'W_REJECTED': {
        const reason = String(ev.data?.reason ?? '');
        const sub =
          reason === 'NO_TERRAIN_UNDER_CURSOR'
            ? `miss ${Math.round(Number(ev.data?.missDistance ?? ev.data?.missDistanceU ?? 0))}u`
            : `range ${Math.round(Number(ev.data?.distanceU ?? 0))}u`;
        this.pushTicker({ timeMs: ev.timeMs, label: `${this.labels.w}✗`, kind: 'error', sub });
        break;
      }
      case 'R_FLASH_EXECUTED':
        this.pushTicker({
          timeMs: ev.timeMs,
          label: `⚡${this.labels.r}→${this.labels.f}`,
          kind: 'gold',
          sub: 'R-Flash',
        });
        break;
      case 'R_FLASH_LATE':
        this.pushTicker({
          timeMs: ev.timeMs,
          label: `${this.labels.r}✗`,
          kind: 'error',
          sub: `late ${Math.round(Number(ev.data?.lateMs ?? 0))}ms`,
        });
        break;
      case 'R_NO_TERRAIN_HIT':
        this.pushTicker({
          timeMs: ev.timeMs,
          label: `${this.labels.r}✗`,
          kind: 'error',
          sub: 'No Terrain',
        });
        break;
      case 'PASSIVE_RESET':
        this.pushTicker({ timeMs: ev.timeMs, label: 'RP↺', kind: 'good', sub: 'Reset' });
        break;
      default:
        break;
    }
  }

  public pushTicker(entry: TickerEntry): void {
    this.tickerEntries.push(entry);
    if (this.tickerEntries.length > 12) {
      this.tickerEntries.splice(0, this.tickerEntries.length - 12);
    }
    this.renderTicker();
  }

  public clearTicker(): void {
    if (this.tickerEntries.length === 0) {
      const ticker = this.container.querySelector('.ticker');
      if (ticker && ticker.childElementCount > 0) ticker.replaceChildren();
      return;
    }
    this.tickerEntries = [];
    this.renderTicker();
  }

  private renderTicker(): void {
    const ticker = this.container.querySelector('.ticker');
    if (!ticker) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < this.tickerEntries.length; i += 1) {
      const entry = this.tickerEntries[i]!;
      const item = h('span', 'tick-item');
      item.dataset.kind = entry.kind;
      if (i > 0) {
        const delta = Math.max(0, Math.round(entry.timeMs - this.tickerEntries[i - 1]!.timeMs));
        const d = h('span', 'tick-delta');
        d.textContent = delta >= 1000 ? `+${(delta / 1000).toFixed(1)}s` : `+${delta}ms`;
        item.appendChild(d);
      }
      const key = h('span', 'tick-key');
      key.textContent = entry.label;
      item.appendChild(key);
      if (entry.sub) {
        const sub = h('span', 'tick-sub');
        sub.textContent = entry.sub;
        item.appendChild(sub);
      }
      frag.appendChild(item);
    }
    ticker.replaceChildren(frag);
  }

  // -------------------------------------------------------------------------
  // Toasts
  // -------------------------------------------------------------------------

  public showToast(message: string, kind: ToastKind = 'info', durationMs = 2200): void {
    while (this.toastStack.childElementCount >= 3) {
      this.toastStack.firstElementChild?.remove();
    }
    const toast = h('div', 'toast');
    toast.dataset.kind = kind;
    toast.textContent = message;
    this.toastStack.appendChild(toast);
    const timer = window.setTimeout(() => {
      this.toastTimers.delete(timer);
      toast.classList.add('toast-out');
      const removeTimer = window.setTimeout(() => {
        this.toastTimers.delete(removeTimer);
        toast.remove();
      }, 200);
      this.toastTimers.add(removeTimer);
    }, Math.max(300, durationMs));
    this.toastTimers.add(timer);
  }

  public destroy(): void {
    this.listenerController.abort();
    for (const timer of this.toastTimers) window.clearTimeout(timer);
    this.toastTimers.clear();
    for (const node of this.elements) node.remove();
    this.elements = [];
    this.bootsButtons.clear();
  }
}
