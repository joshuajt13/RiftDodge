/**
 * Settings & Keybinds modal.
 *
 * - Click-to-rebind for Q / W / E / R / D / F / Hydra / A / S / Retry /
 *   Center Camera / Toggle Camera Lock.
 * - 1-click Swap D/F (Ignite <-> Flash).
 * - Quick Cast with Indicator toggle + Shift+QWER control note.
 * - Edge-Pan Speed slider (800–3,200 u/s), Show Turret Attack Ranges toggle.
 * - Boots Tier selector (335 / 360 / 380).
 * - Reset Defaults.
 * - Pauses canvas input capture while open (main listens via `onOpenChange`).
 * - Key captures use physical `KeyboardEvent.code`, matching `InputManager`.
 */

import {
  DEFAULT_KEYBINDS,
  formatKeyCode,
  swapSummonerKeys,
  type KeybindConfig,
} from '../input/keybinds';
import type { BootsTier } from '../sim/types';

type BindField =
  | 'Q'
  | 'W'
  | 'E'
  | 'R'
  | 'D'
  | 'F'
  | 'HYDRA'
  | 'ATTACK_MOVE'
  | 'STOP'
  | 'RETRY'
  | 'CENTER_CAMERA'
  | 'TOGGLE_CAM_LOCK';

const FALLBACK_BINDING: Record<BindField, string> = {
  Q: 'KeyQ',
  W: 'KeyW',
  E: 'KeyE',
  R: 'KeyR',
  D: 'KeyD',
  F: 'KeyF',
  HYDRA: 'Digit1',
  ATTACK_MOVE: 'KeyA',
  STOP: 'KeyS',
  RETRY: 'Tab',
  CENTER_CAMERA: 'Space',
  TOGGLE_CAM_LOCK: 'KeyY',
};

const DEFAULT_EDGE_PAN_SPEED = 1800;
const MIN_EDGE_PAN_SPEED = 800;
const MAX_EDGE_PAN_SPEED = 3200;

function getBinding(cfg: KeybindConfig, field: BindField): string {
  const rec = cfg as unknown as Record<string, unknown>;
  const value = rec[field];
  return typeof value === 'string' && value.length > 0 ? value : FALLBACK_BINDING[field];
}

function getEdgePanSpeed(cfg: KeybindConfig): number {
  const rec = cfg as unknown as Record<string, unknown>;
  const value = rec.edgePanSpeed;
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_EDGE_PAN_SPEED;
  return Math.max(MIN_EDGE_PAN_SPEED, Math.min(MAX_EDGE_PAN_SPEED, Math.round(value)));
}

function getShowTurretRanges(cfg: KeybindConfig): boolean {
  const rec = cfg as unknown as Record<string, unknown>;
  return typeof rec.showTurretRanges === 'boolean' ? rec.showTurretRanges : true;
}

function formatSpeed(value: number): string {
  return `${String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} u/s`;
}

interface BindMeta {
  field: BindField;
  label: string;
  desc: string;
}

const BIND_ROWS: BindMeta[] = [
  { field: 'Q', label: 'Q — Edge of Ixtal', desc: 'Base slash / elemental Q' },
  { field: 'W', label: 'W — Terrashape', desc: 'Terrain grab + dash' },
  { field: 'E', label: 'E — Audacity', desc: 'Dash + E-Q auto-aim buffer' },
  { field: 'R', label: 'R — Supreme Display', desc: 'Shockwave / R-Flash' },
  { field: 'D', label: 'D — Ignite', desc: 'Summoner spell 1' },
  { field: 'F', label: 'F — Flash', desc: 'Summoner spell 2' },
  { field: 'HYDRA', label: '1 — Profane Hydra', desc: 'Item cleave / AA cancel' },
  { field: 'ATTACK_MOVE', label: 'A — Attack-Move', desc: 'Quick attack-move' },
  { field: 'STOP', label: 'S — Stop', desc: 'Cancel move & queued AA' },
  { field: 'CENTER_CAMERA', label: 'Center Camera', desc: 'Hold to snap & follow Qiyana (Space)' },
  { field: 'TOGGLE_CAM_LOCK', label: 'Toggle Camera Lock', desc: 'Switch Locked / Free camera (Y)' },
  { field: 'RETRY', label: 'Retry', desc: 'Instant retry' },
];

const MODIFIER_CODES = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'CapsLock',
]);

export interface SettingsPanelOptions {
  container: HTMLElement;
  getKeybinds: () => KeybindConfig;
  onKeybindsChange: (cfg: KeybindConfig) => void;
  getBootsTier?: () => BootsTier;
  onBootsTierChange?: (tier: BootsTier) => void;
  onOpenChange?: (open: boolean) => void;
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function keyLabel(code: string): string {
  const label = formatKeyCode(code);
  return label.length > 0 ? label : code;
}

export class SettingsPanel {
  private opts: SettingsPanelOptions;
  private backdrop: HTMLDivElement;
  private card: HTMLDivElement;
  private keyButtons = new Map<BindField, HTMLButtonElement>();
  private keyRows = new Map<BindField, HTMLElement>();
  private indicatorToggle!: HTMLButtonElement;
  private edgePanRange!: HTMLInputElement;
  private edgePanValue!: HTMLSpanElement;
  private turretRangesToggle!: HTMLButtonElement;
  private bootsButtons = new Map<BootsTier, HTMLButtonElement>();
  private conflictBox!: HTMLDivElement;
  private swapNote!: HTMLSpanElement;
  private resetBtn!: HTMLButtonElement;
  private closeBtn!: HTMLButtonElement;
  private doneBtn!: HTMLButtonElement;

  private openState = false;
  private listening: BindField | null = null;
  private previousFocus: HTMLElement | null = null;

  constructor(opts: SettingsPanelOptions) {
    this.opts = opts;

    const backdrop = h('div', 'modal-backdrop hidden');
    backdrop.setAttribute('data-settings-root', 'true');
    const card = h('div', 'settings-card glass');
    card.tabIndex = -1;
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', 'Settings and keybinds');

    // Header
    const head = h('div', 'settings-head');
    const headText = h('div');
    const title = h('h3', 'settings-title', 'Settings & Keybinds');
    const sub = h('p', 'settings-sub', 'Rebind any key · changes save locally');
    headText.append(title, sub);
    const closeBtn = h('button', 'diag-close', '×');
    closeBtn.type = 'button';
    closeBtn.title = 'Close settings (Esc)';
    closeBtn.setAttribute('aria-label', 'Close settings');
    closeBtn.addEventListener('click', () => this.close());
    head.append(headText, closeBtn);

    // Body
    const body = h('div', 'settings-body');

    // Keybinds section
    const kbSection = h('section');
    kbSection.appendChild(h('h4', 'settings-section-title', 'Keybinds — click a key to rebind'));
    const kbGrid = h('div', 'keybind-grid');
    for (const meta of BIND_ROWS) {
      const row = h('div', 'keybind-row');
      const info = h('div', 'keybind-info');
      const label = h('span', 'keybind-label', meta.label);
      const desc = h('span', 'keybind-desc', meta.desc);
      info.append(label, desc);
      const btn = h('button', 'keybind-btn', '—');
      btn.type = 'button';
      btn.dataset.bindField = meta.field;
      btn.title = `Click, then press a key to bind ${meta.label}`;
      btn.addEventListener('click', () => this.startListening(meta.field));
      row.append(info, btn);
      kbGrid.appendChild(row);
      this.keyButtons.set(meta.field, btn);
      this.keyRows.set(meta.field, row);
    }
    kbSection.appendChild(kbGrid);

    const conflictBox = h('div', 'settings-conflict hidden');
    kbSection.appendChild(conflictBox);
    body.appendChild(kbSection);

    // Summoner spells section
    const summonerSection = h('section');
    summonerSection.appendChild(h('h4', 'settings-section-title', 'Summoner Spells'));
    const swapRow = h('div', 'settings-row');
    const swapInfo = h('div', 'settings-row-info');
    swapInfo.append(
      h('span', 'settings-row-label', 'Swap D / F'),
      h('span', 'settings-row-desc', 'Instantly exchange Ignite (D) and Flash (F) keys.'),
    );
    const swapRight = h('div', 'settings-actions-right');
    const swapNote = h('span', 'settings-row-desc', '');
    const swapBtn = h('button', 'btn', '⇄ Swap D / F');
    swapBtn.type = 'button';
    swapBtn.title = 'Swap Ignite (D) and Flash (F)';
    swapBtn.addEventListener('click', () => {
      this.cancelListening();
      const next = swapSummonerKeys(this.opts.getKeybinds());
      this.opts.onKeybindsChange(next);
      this.showNote(`Swapped — Ignite: ${keyLabel(next.D)}, Flash: ${keyLabel(next.F)}`);
      this.refresh();
      swapBtn.blur();
    });
    swapRight.append(swapNote, swapBtn);
    swapRow.append(swapInfo, swapRight);
    summonerSection.appendChild(swapRow);
    body.appendChild(summonerSection);

    // Cast mode section
    const castSection = h('section');
    castSection.appendChild(h('h4', 'settings-section-title', 'Cast Mode'));
    const toggleRow = h('div', 'settings-row');
    const toggleInfo = h('div', 'settings-row-info');
    toggleInfo.append(
      h('span', 'settings-row-label', 'Quick Cast with Indicator'),
      h(
        'span',
        'settings-row-desc',
        'Hold Q / W / E / R to preview range, release to cast. RMB or Esc cancels. Off = instant Quick Cast.',
      ),
    );
    const toggle = h('button', 'toggle');
    toggle.type = 'button';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-checked', 'false');
    toggle.setAttribute('aria-label', 'Quick Cast with Indicator');
    toggle.title = 'Toggle Quick Cast with Indicator';
    toggle.addEventListener('click', () => {
      this.cancelListening();
      const cfg = this.opts.getKeybinds();
      const next: KeybindConfig = { ...cfg, quickCastWithIndicator: !cfg.quickCastWithIndicator };
      this.opts.onKeybindsChange(next);
      this.refresh();
      toggle.blur();
    });
    toggleRow.append(toggleInfo, toggle);
    castSection.appendChild(toggleRow);
    castSection.appendChild(
      h(
        'p',
        'settings-note',
        'Shift + Q/W/E/R = Quick Cast with Indicator (release to cast, RMB/Esc to cancel)',
      ),
    );
    body.appendChild(castSection);

    // Camera & arena section
    const cameraSection = h('section');
    cameraSection.appendChild(h('h4', 'settings-section-title', 'Camera & Arena'));

    const panRow = h('div', 'settings-row');
    const panInfo = h('div', 'settings-row-info');
    panInfo.append(
      h('span', 'settings-row-label', 'Edge-Pan Speed'),
      h('span', 'settings-row-desc', 'Free Cam edge-pan speed (800–3,200 u/s).'),
    );
    const panControl = h('div', 'setting-range-wrap');
    const panInput = h('input', 'setting-range');
    panInput.type = 'range';
    panInput.min = String(MIN_EDGE_PAN_SPEED);
    panInput.max = String(MAX_EDGE_PAN_SPEED);
    panInput.step = '100';
    const initialPan = getEdgePanSpeed(this.opts.getKeybinds());
    panInput.value = String(initialPan);
    panInput.setAttribute('aria-label', 'Edge-Pan Speed');
    const panValue = h('span', 'setting-range-value');
    panValue.textContent = formatSpeed(initialPan);
    panInput.addEventListener('input', () => {
      this.cancelListening();
      const speed = Math.max(
        MIN_EDGE_PAN_SPEED,
        Math.min(MAX_EDGE_PAN_SPEED, Math.round(Number(panInput.value) || DEFAULT_EDGE_PAN_SPEED)),
      );
      panValue.textContent = formatSpeed(speed);
      const cfg = this.opts.getKeybinds();
      const next = { ...cfg, edgePanSpeed: speed } as unknown as KeybindConfig;
      this.opts.onKeybindsChange(next);
    });
    panInput.addEventListener('change', () => panInput.blur());
    panControl.append(panInput, panValue);
    panRow.append(panInfo, panControl);
    cameraSection.appendChild(panRow);

    const turretRow = h('div', 'settings-row');
    const turretInfo = h('div', 'settings-row-info');
    turretInfo.append(
      h('span', 'settings-row-label', 'Show Turret Attack Ranges'),
      h('span', 'settings-row-desc', 'Draw exact 838 u turret aggro rings in the arena.'),
    );
    const turretToggle = h('button', 'toggle');
    turretToggle.type = 'button';
    turretToggle.setAttribute('role', 'switch');
    turretToggle.setAttribute('aria-checked', 'true');
    turretToggle.setAttribute('aria-label', 'Show Turret Attack Ranges');
    turretToggle.title = 'Toggle turret attack range rings';
    turretToggle.addEventListener('click', () => {
      this.cancelListening();
      const cfg = this.opts.getKeybinds();
      const next = {
        ...cfg,
        showTurretRanges: !getShowTurretRanges(cfg),
      } as unknown as KeybindConfig;
      this.opts.onKeybindsChange(next);
      this.refresh();
      turretToggle.blur();
    });
    turretRow.append(turretInfo, turretToggle);
    cameraSection.appendChild(turretRow);

    const bootsRow = h('div', 'settings-row boots-row');
    const bootsInfo = h('div', 'settings-row-info');
    bootsInfo.append(
      h('span', 'settings-row-label', 'Boots Tier'),
      h('span', 'settings-row-desc', 'Base move speed: No Boots 335 / Tier 1 360 / Tier 2 380 u/s.'),
    );
    const bootsSeg = h('div', 'segmented boots-seg');
    bootsSeg.setAttribute('role', 'group');
    bootsSeg.setAttribute('aria-label', 'Boots tier');
    const bootOptions: Array<{ tier: BootsTier; label: string }> = [
      { tier: 'none', label: 'No Boots (335)' },
      { tier: 'tier1', label: 'Tier 1 (360)' },
      { tier: 'tier2', label: 'Tier 2 (380)' },
    ];
    for (const option of bootOptions) {
      const btn = h('button', 'seg-btn', option.label);
      btn.type = 'button';
      btn.dataset.bootsTier = option.tier;
      btn.addEventListener('click', () => {
        this.cancelListening();
        this.opts.onBootsTierChange?.(option.tier);
        this.refresh();
        btn.blur();
      });
      this.bootsButtons.set(option.tier, btn);
      bootsSeg.appendChild(btn);
    }
    bootsRow.append(bootsInfo, bootsSeg);
    cameraSection.appendChild(bootsRow);
    body.appendChild(cameraSection);

    // Footer actions
    const actions = h('div', 'settings-actions');
    const resetBtn = h('button', 'btn btn-danger', 'Reset Defaults');
    resetBtn.type = 'button';
    resetBtn.title = 'Restore default keybinds and Quick Cast mode';
    resetBtn.addEventListener('click', () => {
      this.cancelListening();
      const defaults: KeybindConfig = { ...DEFAULT_KEYBINDS };
      this.opts.onKeybindsChange(defaults);
      this.showNote('Defaults restored');
      this.refresh();
      resetBtn.blur();
    });
    const right = h('div', 'settings-actions-right');
    const doneBtn = h('button', 'btn btn-primary', 'Done');
    doneBtn.type = 'button';
    doneBtn.style.flex = '0 0 auto';
    doneBtn.addEventListener('click', () => this.close());
    right.appendChild(doneBtn);
    actions.append(resetBtn, right);

    card.append(head, body, actions);
    backdrop.appendChild(card);
    this.opts.container.appendChild(backdrop);

    // Close when clicking the dimmed backdrop outside the card.
    backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === backdrop) this.close();
    });

    this.backdrop = backdrop;
    this.card = card;
    this.indicatorToggle = toggle;
    this.edgePanRange = panInput;
    this.edgePanValue = panValue;
    this.turretRangesToggle = turretToggle;
    this.conflictBox = conflictBox;
    this.swapNote = swapNote;
    this.resetBtn = resetBtn;
    this.closeBtn = closeBtn;
    this.doneBtn = doneBtn;

    this.refresh();
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  public isOpen(): boolean {
    return this.openState;
  }

  public open(): void {
    if (this.openState) return;
    this.openState = true;
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.listening = null;
    this.hideNote();
    this.refresh();
    this.backdrop.classList.remove('hidden');
    window.addEventListener('keydown', this.onWindowKeyDown, true);
    try {
      this.card.focus({ preventScroll: true });
    } catch {
      this.card.focus();
    }
    this.opts.onOpenChange?.(true);
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.cancelListening();
    window.removeEventListener('keydown', this.onWindowKeyDown, true);
    this.backdrop.classList.add('hidden');
    this.hideNote();
    try {
      this.previousFocus?.focus({ preventScroll: true });
    } catch {
      /* ignore focus restore failure */
    }
    this.previousFocus = null;
    this.opts.onOpenChange?.(false);
  }

  public refresh(): void {
    const cfg = this.opts.getKeybinds();
    for (const meta of BIND_ROWS) {
      const btn = this.keyButtons.get(meta.field);
      if (!btn) continue;
      if (this.listening === meta.field) {
        btn.textContent = 'Press a key…';
        btn.classList.add('listening');
      } else {
        btn.textContent = keyLabel(getBinding(cfg, meta.field));
        btn.classList.remove('listening');
      }
      const row = this.keyRows.get(meta.field);
      if (row) row.dataset.listening = String(this.listening === meta.field);
    }
    this.indicatorToggle.setAttribute('aria-checked', String(!!cfg.quickCastWithIndicator));
    this.indicatorToggle.classList.toggle('on', !!cfg.quickCastWithIndicator);

    const panSpeed = getEdgePanSpeed(cfg);
    this.edgePanRange.value = String(panSpeed);
    this.edgePanValue.textContent = formatSpeed(panSpeed);

    const turretOn = getShowTurretRanges(cfg);
    this.turretRangesToggle.setAttribute('aria-checked', String(turretOn));
    this.turretRangesToggle.classList.toggle('on', turretOn);

    const activeBoots = this.opts.getBootsTier?.() ?? 'tier1';
    for (const [tier, btn] of this.bootsButtons) {
      const active = tier === activeBoots;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.disabled = !this.opts.onBootsTierChange;
    }
  }

  public destroy(): void {
    if (this.openState) this.close();
    this.backdrop.remove();
  }

  // -------------------------------------------------------------------------
  // Rebind capture
  // -------------------------------------------------------------------------

  private startListening(field: BindField): void {
    if (this.listening === field) {
      this.cancelListening();
      return;
    }
    this.listening = field;
    this.hideNote();
    this.refresh();
  }

  private cancelListening(): void {
    if (!this.listening) return;
    this.listening = null;
    this.refresh();
  }

  private readonly onWindowKeyDown = (e: KeyboardEvent): void => {
    if (!this.openState) return;
    // Swallow every key while settings are open so the arena never reacts.
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (this.listening) {
      e.preventDefault();
      const code = e.code || e.key;
      if (!code) return;
      if (code === 'Escape') {
        this.cancelListening();
        return;
      }
      if (MODIFIER_CODES.has(code)) return; // wait for a real key
      this.applyRebind(this.listening, code);
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      this.close();
    }
  };

  private applyRebind(field: BindField, code: string): void {
    const current = this.opts.getKeybinds();
    const oldCode = getBinding(current, field);
    if (oldCode === code) {
      this.listening = null;
      this.refresh();
      this.hideNote();
      return;
    }

    const nextRecord: Record<string, unknown> = { ...current, [field]: code };
    let swappedWith: BindField | null = null;
    for (const meta of BIND_ROWS) {
      if (meta.field === field) continue;
      if (getBinding(current, meta.field) === code) {
        nextRecord[meta.field] = oldCode;
        swappedWith = meta.field;
        break;
      }
    }

    this.listening = null;
    this.opts.onKeybindsChange(nextRecord as unknown as KeybindConfig);
    this.refresh();

    if (swappedWith) {
      const swappedLabel = BIND_ROWS.find((m) => m.field === swappedWith)?.label ?? swappedWith;
      const fieldLabel = BIND_ROWS.find((m) => m.field === field)?.label ?? field;
      this.showNote(`Swapped: ${fieldLabel} → ${keyLabel(code)}, ${swappedLabel} → ${keyLabel(oldCode)}`);
    } else {
      this.showNote(`Bound ${field} → ${keyLabel(code)}`);
    }
  }

  private showNote(message: string): void {
    this.conflictBox.textContent = message;
    this.conflictBox.classList.remove('hidden');
  }

  private hideNote(): void {
    this.conflictBox.classList.add('hidden');
    this.conflictBox.textContent = '';
  }
}
