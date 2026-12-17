import type { CSSProperties, ReactNode } from 'react';
import { Heart, Pause, Play, RotateCcw, Settings, Shield } from './Icons';
import { getDifficulty, getGameMode, getRankForScore, type GameState, type MouseSettings } from '../types/game';
import { formatKeybind } from '../input/controller';

export interface HudProps {
  state: GameState;
  settings: MouseSettings;
  isPointerLocked: boolean;
  onOpenSettings: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onReturnMenu: () => void;
  onResetCooldowns: () => void;
  onToggleIncoming: () => void;
  onToggleZeroCooldowns: () => void;
}

const TEAL = '#2ef2b2';
const GOLD = '#e8b954';
const CRIMSON = '#f43f5e';

const glass: CSSProperties = {
  background: 'rgba(4,14,15,.82)',
  border: '1px solid var(--dt-border)',
  borderRadius: 12,
  backdropFilter: 'blur(10px)',
  WebkitBackdropFilter: 'blur(10px)',
};

function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function IconBtn({ onClick, label, testId, children }: { onClick: () => void; label: string; testId?: string; children: ReactNode }) {
  return (
    <button
      data-testid={testId}
      aria-label={label}
      title={label}
      onClick={onClick}
      className="pointer-events-auto"
      style={{ pointerEvents: 'auto', ...glass, width: 36, height: 36, display: 'grid', placeItems: 'center', color: 'var(--dt-text)' }}
    >
      {children}
    </button>
  );
}

function Pill({ children, onClick, testId, active }: { children: ReactNode; onClick: () => void; testId: string; active?: boolean }) {
  return (
    <button
      data-testid={testId}
      onClick={onClick}
      className="pointer-events-auto dt-mono"
      style={{
        pointerEvents: 'auto',
        ...glass,
        borderRadius: 999,
        padding: '3px 12px',
        fontSize: 11,
        color: active ? TEAL : 'var(--dt-text-muted)',
        borderColor: active ? `${TEAL}88` : undefined,
      }}
    >
      {children}
    </button>
  );
}

interface SlotProps {
  testId: string;
  keyLabel: string;
  name: string;
  cd: number;
  maxCd: number;
  color: string;
  /** 0..1 live progress bar (charge / active timer / reset window). */
  bar?: number;
  barColor?: string;
  /** Override highlight state. */
  lit?: boolean;
  caption?: string;
}

function Slot({ testId, keyLabel, name, cd, maxCd, color, bar, barColor, lit, caption }: SlotProps) {
  const onCd = cd > 0.001;
  const frac = maxCd > 0 ? clamp01(cd / maxCd) : 0;
  const glow = lit || !onCd;
  return (
    <div
      data-testid={testId}
      data-ready={!onCd}
      data-lit={!!lit}
      style={{
        position: 'relative',
        width: 62,
        height: 62,
        borderRadius: 12,
        overflow: 'hidden',
        background: lit ? `${color}22` : 'rgba(7,22,23,.90)',
        border: `1px solid ${glow ? color : 'var(--dt-border)'}`,
        boxShadow: glow ? `0 0 ${lit ? 24 : 14}px ${color}88, inset 0 0 12px ${color}22` : undefined,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'box-shadow .12s, border-color .12s, background .12s',
      }}
    >
      {onCd && !lit && (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${frac * 100}%`, background: 'rgba(138,181,173,.22)' }} />
      )}
      <span className="dt-display" style={{ fontSize: 22, fontWeight: 700, color: glow ? color : 'var(--dt-text-dim)', zIndex: 1, lineHeight: 1 }}>
        {keyLabel}
      </span>
      <span className="dt-mono" style={{ fontSize: 9, zIndex: 1, color: onCd && !lit ? 'var(--dt-text)' : 'var(--dt-text-muted)' }}>
        {caption ?? (onCd ? cd.toFixed(1) : name)}
      </span>
      {bar !== undefined && (
        <div style={{ position: 'absolute', left: 4, right: 4, bottom: 3, height: 4, borderRadius: 2, background: 'rgba(0,0,0,.5)', zIndex: 2 }}>
          <div
            style={{
              width: `${clamp01(bar) * 100}%`,
              height: '100%',
              borderRadius: 2,
              background: barColor ?? color,
              boxShadow: `0 0 6px ${barColor ?? color}`,
            }}
          />
        </div>
      )}
    </div>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.1 }}>
      <span style={{ fontSize: 9, letterSpacing: '0.14em', color: 'var(--dt-text-dim)' }}>{k}</span>
      <span className="dt-mono" style={{ fontSize: 13, color: 'var(--dt-text)' }}>
        {v}
      </span>
    </span>
  );
}

const menuBtn: CSSProperties = {
  pointerEvents: 'auto',
  width: '100%',
  padding: '12px 16px',
  borderRadius: 10,
  fontSize: 15,
  fontWeight: 600,
  background: 'var(--dt-surface-2)',
  border: '1px solid var(--dt-border-strong)',
  color: 'var(--dt-text)',
};

export function Hud({
  state,
  settings,
  isPointerLocked,
  onOpenSettings,
  onTogglePause,
  onRestart,
  onReturnMenu,
  onResetCooldowns,
  onToggleIncoming,
  onToggleZeroCooldowns,
}: HudProps) {
  const { player, stats } = state;
  const kb = settings.keybinds;
  const mode = getGameMode(state.mode);
  const diff = getDifficulty(state.difficulty);
  const rank = getRankForScore(stats.score);
  const paused = state.phase === 'paused';
  const stopLit = player.isStopped || player.stopPoseTimer > 0;
  const camLocked = state.camera.locked;
  const hookPct = stats.hooksFired > 0 ? Math.round((stats.hooksLanded / stats.hooksFired) * 100) : null;
  const surging = player.wActiveTimer > 0;
  const rReset = player.rResetTimer > 0;
  const qFrac = player.qMaxCharge > 0 ? clamp01(player.qChargeTime / player.qMaxCharge) : 0;

  const pips = [];
  for (let i = 0; i < player.maxHp; i++) {
    const full = i < player.hp;
    pips.push(<Heart key={i} size={16} fill={full ? CRIMSON : 'none'} color={full ? CRIMSON : 'var(--dt-text-dim)'} />);
  }

  return (
    <div data-testid="hud" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      {/* Top-left */}
      <div style={{ position: 'absolute', top: 14, left: 14, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
        <div style={{ ...glass, padding: '6px 12px', display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className="dt-display" style={{ fontSize: 14, fontWeight: 700, color: mode.accentColor }}>
            {mode.name}
          </span>
          <span className="dt-mono" style={{ fontSize: 10, padding: '2px 8px', borderRadius: 999, color: diff.accentColor, border: `1px solid ${diff.accentColor}77` }}>
            {diff.name}
          </span>
        </div>
        <div style={{ ...glass, padding: '6px 12px', display: 'flex', gap: 5, alignItems: 'center' }} data-testid="hud-lives">
          <Shield size={14} color={TEAL} style={{ marginRight: 4 }} />
          {pips}
          <span className="dt-mono" style={{ fontSize: 11, marginLeft: 6, color: 'var(--dt-text-muted)' }}>
            {player.hp}/{player.maxHp}
          </span>
        </div>
        <div style={{ ...glass, padding: '4px 12px' }}>
          <span className="dt-mono" data-testid="hud-timer" style={{ fontSize: 22, fontWeight: 700 }}>
            {formatTime(stats.elapsed)}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Pill testId="hud-toggle-zero-cds" onClick={onToggleZeroCooldowns} active={settings.zeroCooldowns}>
            Zero CDs: {settings.zeroCooldowns ? 'ON' : 'OFF'}
          </Pill>
          {state.mode === 'practice' && (
            <>
              <Pill testId="hud-reset-cds" onClick={onResetCooldowns}>
                Reset CDs ({formatKeybind(kb.resetCooldowns)})
              </Pill>
              <Pill testId="hud-toggle-incoming" onClick={onToggleIncoming} active={state.incomingEnabled}>
                Incoming Shots: {state.incomingEnabled ? 'ON' : 'OFF'}
              </Pill>
            </>
          )}
        </div>
      </div>

      {/* Top-center */}
      <div style={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        <div className="dt-mono" data-testid="hud-score" style={{ fontSize: 40, fontWeight: 700, lineHeight: 1, textShadow: '0 0 18px rgba(46,242,178,.5)' }}>
          {Math.floor(stats.score).toLocaleString()}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <span
            className="dt-display"
            data-testid="hud-rank"
            style={{ ...glass, padding: '2px 12px', fontSize: 13, fontWeight: 700, color: rank.color, borderColor: `${rank.color}88` }}
          >
            {rank.name}
          </span>
          {stats.executeChain >= 2 && (
            <span
              className="dt-display dt-pop-in"
              data-testid="hud-execute-chain"
              style={{ ...glass, padding: '2px 12px', fontSize: 14, fontWeight: 700, color: CRIMSON, borderColor: `${CRIMSON}99`, boxShadow: `0 0 14px ${CRIMSON}66` }}
            >
              EXECUTE x{stats.executeChain}
            </span>
          )}
          {stats.combo >= 2 && (
            <span className="dt-mono" data-testid="hud-combo" style={{ ...glass, padding: '2px 12px', fontSize: 14, fontWeight: 700, color: GOLD, borderColor: `${GOLD}99` }}>
              x{stats.combo}
            </span>
          )}
        </div>
      </div>

      {/* Top-right */}
      <div style={{ position: 'absolute', top: 14, right: 14, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <IconBtn label={paused ? 'Resume' : 'Pause'} onClick={onTogglePause} testId="hud-pause-btn">
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </IconBtn>
          <IconBtn label="Restart" onClick={onRestart} testId="hud-restart-btn">
            <RotateCcw size={16} />
          </IconBtn>
          <IconBtn label="Settings" onClick={onOpenSettings} testId="hud-settings-btn">
            <Settings size={16} />
          </IconBtn>
        </div>
        <div data-testid="hud-telemetry" style={{ ...glass, padding: '6px 12px', display: 'flex', gap: 14 }}>
          <Stat k="Q HITS" v={hookPct === null ? '--' : `${hookPct}%`} />
          <Stat k="STUNS" v={String(stats.stunsLanded)} />
          <Stat k="EXECUTES" v={String(stats.executesLanded)} />
          <Stat k="APM" v={String(Math.round(stats.currentApm))} />
        </div>
      </div>

      {/* Bottom-center ability bar */}
      <div style={{ position: 'absolute', bottom: 14, left: '50%', transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
        <span
          className="dt-mono"
          data-testid="hud-movespeed"
          data-surging={surging}
          style={{
            ...glass,
            borderRadius: 999,
            padding: '2px 14px',
            fontSize: 12,
            fontWeight: 700,
            color: surging ? TEAL : 'var(--dt-text)',
            borderColor: surging ? TEAL : undefined,
            boxShadow: surging ? `0 0 16px ${TEAL}aa` : undefined,
          }}
        >
          {Math.round(player.currentSpeed)} MS
        </span>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <div
            data-testid="stop-indicator"
            data-active={stopLit}
            style={{
              width: 62,
              height: 62,
              borderRadius: 12,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              background: stopLit ? `${GOLD}44` : 'rgba(7,22,23,.90)',
              border: `1px solid ${stopLit ? GOLD : 'var(--dt-border)'}`,
              boxShadow: stopLit ? `0 0 24px ${GOLD}cc, inset 0 0 14px ${GOLD}66` : undefined,
              color: stopLit ? '#ffe08a' : 'var(--dt-text-dim)',
              transition: 'all .08s',
            }}
          >
            <span className="dt-display" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1 }}>
              {formatKeybind(kb.stop)}
            </span>
            <span className="dt-mono" style={{ fontSize: 9 }}>STOP</span>
          </div>
          <div style={{ width: 1, height: 44, alignSelf: 'center', background: 'var(--dt-border)' }} />
          <Slot
            testId="ability-q"
            keyLabel={formatKeybind(kb.skillQ)}
            name="Bolt"
            cd={player.qCooldown}
            maxCd={player.qMaxCooldown}
            color={GOLD}
            lit={player.qCharging}
            bar={player.qCharging ? qFrac : undefined}
            caption={player.qCharging ? `${Math.round(qFrac * 100)}%` : undefined}
          />
          <Slot
            testId="ability-w"
            keyLabel={formatKeybind(kb.skillW)}
            name="Surge"
            cd={player.wCooldown}
            maxCd={player.wMaxCooldown}
            color={TEAL}
            lit={surging}
            bar={surging ? (player.wDuration > 0 ? player.wActiveTimer / player.wDuration : 0) : undefined}
            caption={surging ? `${player.wActiveTimer.toFixed(1)}s` : undefined}
          />
          <Slot testId="ability-e" keyLabel={formatKeybind(kb.skillE)} name="Dash" cd={player.eCooldown} maxCd={player.eMaxCooldown} color="#10b981" />
          <Slot
            testId="ability-r"
            keyLabel={formatKeybind(kb.skillR)}
            name="Execute"
            cd={rReset ? 0 : player.rCooldown}
            maxCd={player.rMaxCooldown}
            color={rReset ? '#ff8a5c' : CRIMSON}
            lit={rReset}
            bar={rReset ? (player.rResetMaxTimer > 0 ? player.rResetTimer / player.rResetMaxTimer : 0) : undefined}
            barColor={GOLD}
            caption={rReset ? `${player.rResetTimer.toFixed(1)}s` : undefined}
          />
          <Slot testId="ability-f" keyLabel={formatKeybind(kb.blink)} name="Blink" cd={player.blinkCooldown} maxCd={player.blinkMaxCooldown} color="#2ef2b2" />
        </div>
        <div className="dt-mono" style={{ display: 'flex', gap: 8, fontSize: 10 }}>
          <span
            data-testid="camera-pill"
            style={{ ...glass, padding: '2px 10px', borderRadius: 999, color: camLocked ? TEAL : 'var(--dt-text-muted)' }}
          >
            {camLocked ? 'LOCKED' : 'EDGE-PAN'} · {formatKeybind(kb.toggleCameraLock)}
          </span>
          {settings.usePointerLock && (
            <span
              data-testid="pointer-lock-hint"
              style={{ ...glass, padding: '2px 10px', borderRadius: 999, color: isPointerLocked ? 'var(--dt-success)' : 'var(--dt-warning)' }}
            >
              {isPointerLocked ? 'POINTER LOCKED · ESC to release' : 'Click arena to lock pointer'}
            </span>
          )}
        </div>
      </div>

      {paused && (
        <div
          data-testid="pause-overlay"
          className="dt-fade-in"
          style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(2,9,10,.92)', pointerEvents: 'auto' }}
        >
          <div className="dt-panel dt-pop-in" style={{ width: 320, padding: 24, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 className="dt-display" style={{ fontSize: 26, textAlign: 'center', letterSpacing: '0.2em', marginBottom: 6 }}>
              Paused
            </h2>
            <button data-testid="pause-resume-btn" onClick={onTogglePause} style={{ ...menuBtn, background: TEAL, color: '#02110d', borderColor: 'transparent' }}>
              Resume
            </button>
            <button data-testid="pause-settings-btn" onClick={onOpenSettings} style={menuBtn}>
              Settings
            </button>
            <button data-testid="pause-restart-btn" onClick={onRestart} style={menuBtn}>
              Restart ({formatKeybind(kb.quickRestart)})
            </button>
            <button data-testid="pause-menu-btn" onClick={onReturnMenu} style={menuBtn}>
              Main Menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default Hud;
