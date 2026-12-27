/**
 * Post-attempt diagnostics card.
 *
 * Appears on the right side of the arena (never covering the mid-lane fight or
 * the mouse trail) when an attempt reaches `passed` or `failed`:
 *  - Big grade badge (S+ / S / A / B / C / FAIL)
 *  - Total combo time vs par, damage, flick metrics, AA cancel quality
 *  - Millisecond timeline of every pressed input + key combat events
 *  - Exact rule-based mistake callouts from `report.diagnostics`
 *  - Instant Retry (Tab / Space) and Next Drill buttons
 */

import type {
  AttemptReport,
  DiagnosticIssue,
  InputAction,
  InputCommand,
  SimEvent,
} from '../sim/types';

export interface DiagnosticsCallbacks {
  onRetry: () => void;
  onNextDrill: () => void;
  onClose: () => void;
}

export interface DiagnosticsContext {
  inputLog?: InputCommand[];
}

type TlKind = 'input' | 'aa' | 'good' | 'gold' | 'info' | 'error';

interface TimelineEntry {
  t: number;
  order: number;
  chip: string;
  text: string;
  kind: TlKind;
}

const ACTION_CHIP: Record<string, { chip: string; text: string; kind: TlKind }> = {
  move: { chip: 'RMB', text: 'Move command', kind: 'input' },
  attack: { chip: 'AA', text: 'Attack command', kind: 'aa' },
  attackMove: { chip: 'A+AA', text: 'Attack-move command', kind: 'aa' },
  stop: { chip: 'S', text: 'Stop command', kind: 'input' },
  q: { chip: 'Q', text: 'Q pressed', kind: 'input' },
  w: { chip: 'W', text: 'W pressed', kind: 'input' },
  e: { chip: 'E', text: 'E pressed', kind: 'input' },
  r: { chip: 'R', text: 'R pressed', kind: 'input' },
  flash: { chip: 'F', text: 'Flash pressed', kind: 'input' },
  ignite: { chip: 'D', text: 'Ignite pressed', kind: 'input' },
  hydra: { chip: '1', text: 'Profane Hydra pressed', kind: 'input' },
  retry: { chip: '↻', text: 'Retry', kind: 'input' },
};

const MODE_LABEL: Record<string, string> = {
  guided: 'GUIDED',
  challenge: 'CHALLENGE',
  sandbox: 'SANDBOX',
};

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

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function fmtMs(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${Math.round(value)}ms`;
}

function fmtSec(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  return `${(ms / 1000).toFixed(3)}s`;
}

function actionChip(action: InputAction | string): { chip: string; text: string; kind: TlKind } {
  const known = ACTION_CHIP[action];
  if (known) return known;
  return { chip: String(action).toUpperCase().slice(0, 8), text: `${action} pressed`, kind: 'input' };
}

function eventToTimelineEntry(ev: SimEvent): TimelineEntry | null {
  const data = ev.data ?? {};
  const t = ev.timeMs;
  const damage = num(ev.damage) ?? num(data.damage) ?? num(data.amount);

  switch (ev.type) {
    case 'W_REJECTED': {
      const reason = String(data.reason ?? '');
      const miss = num(data.missDistance) ?? num(data.missDistanceU) ?? 0;
      const dist = num(data.distanceU) ?? 0;
      const text =
        reason === 'NO_TERRAIN_UNDER_CURSOR'
          ? `W rejected (NO_TERRAIN_UNDER_CURSOR) — missed terrain by ${Math.round(miss)}u`
          : `W rejected (TERRAIN_OUT_OF_RANGE) — ${Math.round(dist)}u away (max 1100u)`;
      return { t, order: 1, chip: 'W✗', text, kind: 'error' };
    }
    case 'W_GRABBED': {
      const el = String(data.element ?? ev.element ?? '');
      const zone = String(data.zoneId ?? '');
      return {
        t,
        order: 1,
        chip: 'W',
        text: `Grabbed ${el}${zone ? ` (${zone})` : ''}${data.passiveReset ? ' — Royal Privilege reset' : ''}`,
        kind: 'good',
      };
    }
    case 'EQ_BUFFER_SET':
      return {
        t,
        order: 1,
        chip: 'Q★',
        text: `Q buffered during E dash (auto-aim armed${data.elapsedMs !== undefined ? ` at ${Math.round(Number(data.elapsedMs))}ms` : ''})`,
        kind: 'good',
      };
    case 'Q_HIT': {
      const el = String(data.element ?? ev.element ?? 'base');
      const extra: string[] = [];
      if (data.execute) extra.push('ROCK EXECUTE');
      if (data.autoAimed) extra.push('auto-aim');
      extra.push(`hp ${Math.round(Number(data.hpPct ?? 0) * 100)}%`);
      return {
        t,
        order: 2,
        chip: 'Q',
        text: `Q(${el}) hit${damage !== null ? ` — ${Math.round(damage)} dmg` : ''}${extra.length ? ` · ${extra.join(' · ')}` : ''}`,
        kind: data.execute ? 'gold' : 'good',
      };
    }
    case 'Q_MISS': {
      const miss = num(data.minDistanceToDummy) ?? 0;
      const el = String(data.element ?? ev.element ?? 'base');
      return {
        t,
        order: 2,
        chip: 'Q✗',
        text: `Q(${el}) missed dummy by ${Math.round(miss)}u`,
        kind: 'error',
      };
    }
    case 'E_HIT':
      return {
        t,
        order: 2,
        chip: 'E',
        text: `E hit${damage !== null ? ` — ${Math.round(damage)} dmg` : ''}`,
        kind: 'good',
      };
    case 'R_TERRAIN_HIT': {
      const el = String(data.element ?? ev.element ?? '');
      return {
        t,
        order: 2,
        chip: 'R',
        text: `R shockwave hit terrain (${el})${data.zoneId ? ` — ${String(data.zoneId)}` : ''}`,
        kind: 'good',
      };
    }
    case 'R_DETONATED': {
      const el = String(data.terrainElement ?? ev.element ?? '');
      return {
        t,
        order: 3,
        chip: 'R✦',
        text: `R detonated ${String(data.zoneId ?? '')} (${el})${damage !== null ? ` — ${Math.round(damage)} dmg + stun` : ' — stun'}`,
        kind: 'gold',
      };
    }
    case 'R_NO_TERRAIN_HIT':
      return {
        t,
        order: 2,
        chip: 'R✗',
        text: 'R shockwave missed all terrain — 0 damage, no stun',
        kind: 'error',
      };
    case 'R_FLASH_EXECUTED':
      return {
        t,
        order: 3,
        chip: 'R→F',
        text: `R-Flash executed inside windup (+${Math.round(Number(data.flashOffsetMs ?? 0))}ms) — aim locked`,
        kind: 'gold',
      };
    case 'R_FLASH_LATE':
      return {
        t,
        order: 3,
        chip: 'R✗F',
        text: `Flash fired ${Math.round(Number(data.lateMs ?? 0))}ms after R windup ended (missed R-Flash)`,
        kind: 'error',
      };
    case 'AA_DAMAGE':
      return {
        t,
        order: 2,
        chip: 'AA',
        text: `AA hit${damage !== null ? ` — ${Math.round(damage)} dmg` : ''}`,
        kind: 'aa',
      };
    case 'AA_CANCEL': {
      const quality = String(data.quality ?? 'good');
      const delta = Math.round(Number(data.deltaMs ?? 0));
      return {
        t,
        order: 2,
        chip: 'AA✓',
        text: `AA recovery canceled by ${String(data.action ?? 'input')} (+${delta}ms — ${quality})`,
        kind: quality === 'slow' ? 'info' : 'good',
      };
    }
    case 'AA_CANCELED_EARLY':
      return {
        t,
        order: 2,
        chip: 'AA✗',
        text: `AA canceled early by ${String(data.action ?? 'input')} — ${Math.round(Number(data.remainingMs ?? 0))}ms before damage frame (0 dmg)`,
        kind: 'error',
      };
    case 'ROCK_EXECUTE':
      return {
        t,
        order: 3,
        chip: '⚡',
        text: `Rock execute (<50% HP) at ${Math.round(Number(data.hpPct ?? 0) * 100)}% HP`,
        kind: 'gold',
      };
    case 'ICE_ROOT':
      return { t, order: 2, chip: '❄', text: 'Ice Q rooted dummy (1.0s)', kind: 'info' };
    case 'HYDRA_CAST':
      return {
        t,
        order: 2,
        chip: '1',
        text: `Profane Hydra cast${data.execute ? ' (execute)' : ''}${damage !== null ? ` — ${Math.round(damage)} dmg` : ''}`,
        kind: 'good',
      };
    case 'IGNITE_CAST':
      return { t, order: 2, chip: 'D', text: 'Ignite applied (5s true damage DoT)', kind: 'good' };
    case 'PASSIVE_RESET':
      return {
        t,
        order: 1,
        chip: 'RP↺',
        text: `Royal Privilege reset via ${String(data.element ?? 'new')} element`,
        kind: 'info',
      };
    case 'DUMMY_DIED':
      return { t, order: 4, chip: 'KILL', text: 'Training dummy killed', kind: 'gold' };
    case 'DRILL_COMPLETED':
      return { t, order: 5, chip: 'PASS', text: 'Drill sequence complete', kind: 'good' };
    case 'DRILL_FAILED':
      return {
        t,
        order: 5,
        chip: 'FAIL',
        text: `Drill failed${data.reason ? ` (${String(data.reason)})` : ''}`,
        kind: 'error',
      };
    default:
      return null;
  }
}

function buildTimeline(report: AttemptReport, inputLog: InputCommand[]): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  let order = 0;

  for (const cmd of inputLog) {
    const info = actionChip(cmd.action);
    const t = typeof cmd.timeMs === 'number' && Number.isFinite(cmd.timeMs) ? cmd.timeMs : 0;
    const pos = `${Math.round(cmd.cursor?.x ?? 0)}, ${Math.round(cmd.cursor?.y ?? 0)}`;
    entries.push({
      t,
      order: order++,
      chip: info.chip,
      text: `${info.text} @ (${pos})`,
      kind: info.kind,
    });
  }

  for (const ev of report.events ?? []) {
    const entry = eventToTimelineEntry(ev);
    if (entry) {
      entries.push({ ...entry, order: 1000 + order++ });
    }
  }

  entries.sort((a, b) => a.t - b.t || a.order - b.order);
  return entries;
}

export class DiagnosticsModal {
  private container: HTMLElement;
  private callbacks: DiagnosticsCallbacks;
  private card: HTMLElement;
  private body: HTMLElement;
  private gradeBadge: HTMLElement;
  private kicker: HTMLElement;
  private drillName: HTMLElement;
  private subLine: HTMLElement;
  private actions: HTMLElement;
  private retryBtn: HTMLButtonElement;
  private nextBtn: HTMLButtonElement;
  private closeBtn: HTMLButtonElement;
  private open = false;

  constructor(container: HTMLElement, callbacks: DiagnosticsCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    const card = h('aside', 'diagnostics-card glass hidden');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Attempt diagnostics');

    // Header
    const head = h('div', 'diag-head');
    const gradeBadge = h('div', 'grade-badge', '—');
    gradeBadge.dataset.grade = 'FAIL';
    const titleWrap = h('div', 'diag-title-wrap');
    const kicker = h('span', 'diag-kicker', 'ATTEMPT REPORT');
    const drillName = h('span', 'diag-drill-name', '');
    const subLine = h('span', 'diag-sub', '');
    titleWrap.append(kicker, drillName, subLine);
    const closeBtn = h('button', 'diag-close', '×');
    closeBtn.type = 'button';
    closeBtn.title = 'Close report';
    closeBtn.setAttribute('aria-label', 'Close report');
    closeBtn.addEventListener('click', () => this.callbacks.onClose());
    head.append(gradeBadge, titleWrap, closeBtn);

    // Body
    const body = h('div', 'diag-body');

    // Actions
    const actions = h('div', 'diag-actions');
    const retryBtn = h('button', 'btn btn-primary');
    retryBtn.type = 'button';
    retryBtn.title = 'Instant retry — resets the attempt with zero reload';
    const retryText = h('span', undefined, 'Retry');
    const kbdTab = h('span', 'btn-kbd', 'Tab');
    const kbdSpace = h('span', 'btn-kbd', 'Space');
    retryBtn.append(retryText, kbdTab, kbdSpace);
    retryBtn.addEventListener('click', () => this.callbacks.onRetry());

    const nextBtn = h('button', 'btn');
    nextBtn.type = 'button';
    nextBtn.textContent = 'Next Drill →';
    nextBtn.title = 'Load the next drill';
    nextBtn.addEventListener('click', () => this.callbacks.onNextDrill());

    actions.append(retryBtn, nextBtn);

    card.append(head, body, actions);
    this.container.appendChild(card);

    this.card = card;
    this.body = body;
    this.gradeBadge = gradeBadge;
    this.kicker = kicker;
    this.drillName = drillName;
    this.subLine = subLine;
    this.actions = actions;
    this.retryBtn = retryBtn;
    this.nextBtn = nextBtn;
    this.closeBtn = closeBtn;
  }

  public isOpen(): boolean {
    return this.open;
  }

  public hide(): void {
    if (!this.open && this.card.classList.contains('hidden')) return;
    this.open = false;
    this.card.classList.add('hidden');
  }

  public show(report: AttemptReport, context: DiagnosticsContext = {}): void {
    this.open = true;
    this.card.classList.remove('hidden');
    this.card.dataset.result = report.passed ? 'passed' : 'failed';
    this.render(report, context.inputLog ?? []);
  }

  private render(report: AttemptReport, inputLog: InputCommand[]): void {
    // Header
    this.gradeBadge.textContent = report.grade;
    this.gradeBadge.dataset.grade = report.grade;
    const modeLabel = MODE_LABEL[report.mode] ?? report.mode.toUpperCase();
    this.kicker.textContent = `${report.passed ? 'DRILL PASSED' : 'DRILL FAILED'} · ${modeLabel} · DRILL ${report.drillId}`;
    this.drillName.textContent = report.drillName;
    const parLabel =
      report.drillId === 1
        ? `par S+ ${Math.round(report.flickPar?.sPlus ?? report.par.sPlus)}ms avg flick`
        : `par S+ ${Math.round(report.par.sPlus)}ms`;
    this.subLine.textContent = `Total ${fmtSec(report.totalTimeMs)} · ${parLabel}`;

    const body = this.body;
    body.replaceChildren();

    body.appendChild(this.buildSummary(report));
    body.appendChild(this.buildFlickSection(report));
    body.appendChild(this.buildTimelineSection(report, inputLog));
    body.appendChild(this.buildMistakesSection(report));

    // Next button label: enabled for drill modes only
    this.nextBtn.disabled = report.mode === 'sandbox';
  }

  private summaryCell(
    label: string,
    value: string,
    valueClass: string,
    sub: string,
    title?: string,
  ): HTMLElement {
    const cell = h('div', 'summary-cell');
    if (title) cell.title = title;
    const l = h('span', 'cell-label', label);
    const v = h('span', `cell-value${valueClass ? ` ${valueClass}` : ''}`, value);
    const s = h('span', 'cell-sub', sub);
    cell.append(l, v, s);
    return cell;
  }

  private buildSummary(report: AttemptReport): HTMLElement {
    const section = h('section');
    const grid = h('div', 'summary-grid');

    const isDrill1 = report.drillId === 1;
    const par = report.par;
    const flickPar = report.flickPar ?? par;

    // 1) Total time / avg flick
    if (isDrill1) {
      const avg = report.avgPromptFlickMs;
      const sPlus = flickPar.sPlus ?? 160;
      const diff = avg !== null ? Math.round(avg - sPlus) : null;
      const cls = avg === null ? '' : avg <= sPlus ? 'gold' : avg <= (flickPar.a ?? 300) ? 'good' : 'bad';
      grid.appendChild(
        this.summaryCell(
          'AVG PROMPT FLICK',
          avg !== null ? `${Math.round(avg)}ms` : '—',
          cls,
          `S+ ≤ ${Math.round(sPlus)}ms${diff !== null ? ` · ${diff >= 0 ? '+' : ''}${diff}ms` : ''} · total ${fmtSec(report.totalTimeMs)}`,
          `Prompt flicks: ${report.promptFlicksMs.map((v) => Math.round(v)).join(', ')}`,
        ),
      );
    } else {
      const diff = report.totalTimeMs - par.sPlus;
      const cls =
        report.grade === 'S+' || report.grade === 'S'
          ? 'gold'
          : report.grade === 'A'
            ? 'good'
            : report.passed
              ? 'cyan'
              : 'bad';
      grid.appendChild(
        this.summaryCell(
          'TOTAL COMBO TIME',
          `${Math.round(report.totalTimeMs)}ms`,
          cls,
          `${diff >= 0 ? '+' : ''}${Math.round(diff)}ms vs S+ ${Math.round(par.sPlus)}ms`,
        ),
      );
    }

    // 2) Flick metric (non-drill-1) / AA cancel quality slot alignment
    const flickValue = isDrill1 ? report.flickTimeMs : report.flickTimeMs;
    grid.appendChild(
      this.summaryCell(
        isDrill1 ? 'ROUND-TRIP FLICK' : 'ROUND-TRIP FLICK',
        fmtMs(flickValue),
        flickValue !== null && flickValue <= (report.flickPar?.sPlus ?? par.sPlus) ? 'gold' : '',
        `T→Terrain ${fmtMs(report.targetToTerrainMs)} · Terrain→T ${fmtMs(report.terrainToTargetMs)}`,
      ),
    );

    // 3) Damage
    const killed = report.dummyKilled;
    grid.appendChild(
      this.summaryCell(
        'DAMAGE DEALT',
        `${Math.round(report.totalDamage)}`,
        killed ? 'gold' : 'cyan',
        report.dummyMaxHp > 0
          ? `Dummy ${Math.max(0, Math.round(report.dummyHp))}/${Math.round(report.dummyMaxHp)}${killed ? ' · KILLED' : ''}`
          : 'No dummy target',
      ),
    );

    // 4) AA cancel quality
    const aaQ = report.aaCancelQuality;
    const aaValue = aaQ
      ? `${aaQ.toUpperCase()}${report.aaCancelDeltaMs !== null ? ` +${Math.round(report.aaCancelDeltaMs)}ms` : ''}`
      : '—';
    const aaClass = aaQ === 'perfect' ? 'gold' : aaQ === 'good' ? 'good' : aaQ === 'slow' ? 'bad' : '';
    grid.appendChild(
      this.summaryCell(
        'AA CANCEL QUALITY',
        aaValue,
        aaClass,
        `Canceled AAs: ${report.canceledAAs} · AA hits: ${report.aaDamageCount} · Hydra: ${report.hydraCastCount}`,
      ),
    );

    // 5) W grabs
    grid.appendChild(
      this.summaryCell(
        'W TERRAIN GRABS',
        report.wAttempts > 0 ? `${report.wValid}/${report.wAttempts}` : '—',
        report.wRejected > 0 || report.wWrongElement > 0 ? 'bad' : report.wValid > 0 ? 'good' : '',
        report.wAttempts > 0
          ? `Rejected: ${report.wRejected} · Wrong element: ${report.wWrongElement}`
          : 'No W attempts',
      ),
    );

    // 6) Cleanliness
    const clean = report.wastedInputs === 0 && report.canceledAAs === 0;
    grid.appendChild(
      this.summaryCell(
        'WASTED INPUTS',
        `${report.wastedInputs}`,
        clean ? 'good' : 'bad',
        `Canceled AAs: ${report.canceledAAs} · Q ${report.qHitCount} hit / ${report.qMissCount} miss`,
      ),
    );

    section.appendChild(grid);

    // Par strip
    const parStrip = h('div', 'par-strip');
    const parSource = isDrill1 ? flickPar : par;
    const tiers: Array<{ grade: string; ms: number }> = [
      { grade: 'S+', ms: parSource.sPlus },
      { grade: 'S', ms: parSource.s },
      { grade: 'A', ms: parSource.a },
      { grade: 'B', ms: parSource.b },
    ];
    for (const tier of tiers) {
      const pill = h(
        'span',
        `par-pill${report.grade === tier.grade ? ' hit' : ''}`,
        `${tier.grade} ${Math.round(tier.ms)}ms`,
      );
      parStrip.appendChild(pill);
    }
    section.appendChild(parStrip);
    return section;
  }

  private buildFlickSection(report: AttemptReport): HTMLElement {
    const section = h('section');
    section.appendChild(h('h4', 'diag-section-title', 'Mouse Flick Breakdown'));

    const grid = h('div', 'flick-grid');
    const flickCells: Array<{ label: string; value: string; highlight?: boolean }> = [
      {
        label: 'TARGET → TERRAIN',
        value: fmtMs(report.targetToTerrainMs),
      },
      {
        label: 'TERRAIN → TARGET',
        value: fmtMs(report.terrainToTargetMs),
      },
      {
        label: report.drillId === 1 ? 'AVG FLICK' : 'ROUND-TRIP',
        value:
          report.drillId === 1
            ? fmtMs(report.avgPromptFlickMs)
            : fmtMs(report.flickTimeMs),
        highlight: true,
      },
    ];
    for (const c of flickCells) {
      const cell = h('div', `flick-cell${c.highlight ? ' highlight' : ''}`);
      cell.append(h('div', 'flick-label', c.label), h('div', 'flick-value', c.value));
      grid.appendChild(cell);
    }
    section.appendChild(grid);

    const meta = h('div', 'flick-meta');
    const metaItems: Array<[string, string]> = [
      ['Peak cursor', `${Math.round(report.peakCursorSpeed)} u/s`],
      [
        'Straightness',
        report.straightness !== null && report.straightness !== undefined
          ? `${Math.round(report.straightness * 100)}%`
          : '—',
      ],
      [
        'AA cancel',
        report.aaCancelQuality
          ? `${report.aaCancelQuality}${report.aaCancelDeltaMs !== null ? ` (+${Math.round(report.aaCancelDeltaMs)}ms)` : ''}`
          : '—',
      ],
      ['E-Q auto-aims', `${report.eqAutoAimHits}`],
      ['R-Flash', report.rFlashOffsetMs !== null ? `+${Math.round(report.rFlashOffsetMs)}ms` : '—'],
      [
        'Defense angle',
        report.defenseAngleDeg !== null ? `${Math.round(report.defenseAngleDeg)}°` : '—',
      ],
    ];
    if (report.promptFlicksMs.length > 0) {
      metaItems.push([
        'Prompt flicks',
        report.promptFlicksMs.map((v) => `${Math.round(v)}`).join(' / ') + ' ms',
      ]);
    }
    for (const [label, value] of metaItems) {
      const span = h('span');
      const b = h('b', undefined, `${label}: `);
      span.append(b, document.createTextNode(value));
      meta.appendChild(span);
    }
    section.appendChild(meta);
    return section;
  }

  private buildTimelineSection(report: AttemptReport, inputLog: InputCommand[]): HTMLElement {
    const section = h('section');
    const entries = buildTimeline(report, inputLog);
    section.appendChild(
      h('h4', 'diag-section-title', `Millisecond Timeline (${entries.length} events)`),
    );

    if (entries.length === 0) {
      const empty = h('div', 'flick-meta', 'No inputs recorded for this attempt.');
      section.appendChild(empty);
      return section;
    }

    const lastT = entries[entries.length - 1]!.t;
    const totalT = Math.max(lastT, report.totalTimeMs, 1);

    const track = h('div', 'timeline-track');
    for (const entry of entries) {
      const tick = h('span', 'timeline-tick');
      tick.dataset.kind = entry.kind;
      const pct = Math.max(0, Math.min(100, (entry.t / totalT) * 100));
      tick.style.left = `${pct.toFixed(2)}%`;
      tick.title = `${Math.round(entry.t)}ms — ${entry.chip}: ${entry.text}`;
      if (entry.kind === 'gold' || entry.kind === 'error') {
        tick.style.width = '3px';
      }
      track.appendChild(tick);
    }
    section.appendChild(track);

    const list = h('div', 'timeline-list');
    for (const entry of entries) {
      const row = h('div', 'timeline-row');
      row.dataset.kind = entry.kind;
      const time = h('span', 'tl-time', `@${Math.round(entry.t)}ms`);
      const chip = h('span', 'tl-chip', entry.chip);
      const text = h('span', 'tl-text', entry.text);
      text.title = entry.text;
      row.title = `${Math.round(entry.t)}ms · ${entry.chip} · ${entry.text}`;
      row.append(time, chip, text);
      list.appendChild(row);
    }
    section.appendChild(list);
    return section;
  }

  private buildMistakesSection(report: AttemptReport): HTMLElement {
    const section = h('section');
    const issues: DiagnosticIssue[] = report.diagnostics ?? report.mistakes ?? [];
    section.appendChild(
      h(
        'h4',
        'diag-section-title',
        issues.length > 0 ? `Mistake Diagnosis (${issues.length})` : 'Mistake Diagnosis',
      ),
    );

    if (issues.length === 0) {
      const failEvent = (report.events ?? []).find((ev) => ev.type === 'DRILL_FAILED');
      const clean = h(
        'div',
        'clean-run',
        report.passed
          ? '✓ Clean execution — no mistakes detected.'
          : `No rule-based mistakes logged${failEvent?.data?.reason ? ` (${String(failEvent.data.reason)})` : ''} — finish the required combo before timeout.`,
      );
      section.appendChild(clean);
      return section;
    }

    const list = h('div', 'mistake-list');
    for (const issue of issues) {
      const item = h('div', 'mistake-item');
      item.dataset.severity = issue.severity;
      const top = h('div', 'mistake-top');
      const rawReason = typeof issue.data?.reason === 'string' ? issue.data.reason : null;
      const codeText =
        rawReason && rawReason !== issue.code ? `${issue.code} · ${rawReason}` : issue.code;
      const code = h('span', 'mistake-code', codeText);
      const time = h('span', 'mistake-time', `@${Math.round(issue.timeMs)}ms`);
      top.append(code, time);
      const msg = h('div', 'mistake-msg', issue.message);
      item.append(top, msg);
      list.appendChild(item);
    }
    section.appendChild(list);
    return section;
  }

  public destroy(): void {
    this.card.remove();
    this.open = false;
  }
}
