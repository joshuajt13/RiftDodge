/**
 * Settings & Keybinds modal.
 *
 * - Click-to-rebind for Q / W / E / R / D / F / Hydra / A / S / Retry.
 * - 1-click Swap D/F (Ignite <-> Flash).
 * - Quick Cast with Indicator toggle.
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

type BindField = 'Q' | 'W' | 'E' | 'R' | 'D' | 'F' | 'HYDRA' | 'ATTACK_MOVE' | 'STOP' | 'RETRY';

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
  { field: 'RETRY', label: 'Retry', desc: 'Tab & Space also retry' },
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
    body.appendChild(castSection);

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
        btn.textContent = keyLabel(cfg[meta.field] ?? '');
        btn.classList.remove('listening');
      }
      const row = this.keyRows.get(meta.field);
      if (row) row.dataset.listening = String(this.listening === meta.field);
    }
    this.indicatorToggle.setAttribute('aria-checked', String(!!cfg.quickCastWithIndicator));
    this.indicatorToggle.classList.toggle('on', !!cfg.quickCastWithIndicator);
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
    const oldCode = current[field];
    if (oldCode === code) {
      this.listening = null;
      this.refresh();
      this.hideNote();
      return;
    }

    const next: KeybindConfig = { ...current, [field]: code };
    let swappedWith: BindField | null = null;
    for (const meta of BIND_ROWS) {
      if (meta.field === field) continue;
      if (current[meta.field] === code) {
        next[meta.field] = oldCode;
        swappedWith = meta.field;
        break;
      }
    }

    this.listening = null;
    this.opts.onKeybindsChange(next);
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
