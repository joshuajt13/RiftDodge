import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { X } from './Icons';
import { SETTING_LIMITS, type Keybinds, type MouseSettings } from '../types/game';
import { formatKeybind } from '../input/controller';

export interface SettingsDrawerProps {
  open: boolean;
  settings: MouseSettings;
  onChange: (next: MouseSettings) => void;
  onReset: () => void;
  onClose: () => void;
}

const BINDS: { key: keyof Keybinds; label: string }[] = [
  { key: 'stop', label: 'Stop' },
  { key: 'skillQ', label: 'Q — Tide Bolt' },
  { key: 'skillW', label: 'W Surge' },
  { key: 'skillE', label: 'E Dash' },
  { key: 'skillR', label: 'R Execute' },
  { key: 'blink', label: 'F Blink' },
  { key: 'centerCamera', label: 'Center Camera' },
  { key: 'toggleCameraLock', label: 'Toggle Camera Lock' },
  { key: 'quickRestart', label: 'Quick Restart' },
  { key: 'resetCooldowns', label: 'Reset CDs' },
];

const h3: CSSProperties = {
  fontSize: 12,
  letterSpacing: '0.2em',
  color: '#2ef2b2',
  margin: '4px 0 10px',
};

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div style={{ padding: '10px 0', borderBottom: '1px solid rgba(46,242,178,.10)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span style={{ fontSize: 13 }}>{label}</span>
        {children}
      </div>
      {hint && <p style={{ fontSize: 11, color: 'var(--dt-text-dim)', marginTop: 4, lineHeight: 1.4 }}>{hint}</p>}
    </div>
  );
}

function Toggle({ on, onClick, label, testId }: { on: boolean; onClick: () => void; label: string; testId?: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      data-testid={testId}
      onClick={onClick}
      style={{
        width: 42,
        height: 22,
        borderRadius: 999,
        position: 'relative',
        flexShrink: 0,
        background: on ? '#10b981' : 'rgba(138,181,173,.25)',
        boxShadow: on ? 'var(--dt-glow-accent)' : undefined,
        transition: 'background .15s',
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: 3,
          left: on ? 23 : 3,
          width: 16,
          height: 16,
          borderRadius: '50%',
          background: '#fff',
          transition: 'left .15s',
        }}
      />
    </button>
  );
}

function Slider({
  value,
  limits,
  onChange,
  label,
  testId,
}: {
  value: number;
  limits: { min: number; max: number; step: number };
  onChange: (v: number) => void;
  label: string;
  testId?: string;
}) {
  const pct = ((value - limits.min) / (limits.max - limits.min)) * 100;
  return (
    <input
      type="range"
      aria-label={label}
      data-testid={testId}
      min={limits.min}
      max={limits.max}
      step={limits.step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{ ['--range-fill' as string]: `${pct}%`, width: 170 }}
    />
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const readout: CSSProperties = { width: 44, textAlign: 'right', fontSize: 12, color: 'var(--dt-text)' };

export function SettingsDrawer({ open, settings, onChange, onReset, onClose }: SettingsDrawerProps) {
  const [rebinding, setRebinding] = useState<keyof Keybinds | null>(null);
  const set = <K extends keyof MouseSettings>(k: K, v: MouseSettings[K]) => onChange({ ...settings, [k]: v });

  useEffect(() => {
    if (!rebinding) return;
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') {
        const nextKeybinds = { ...settings.keybinds };
        const newCode = e.code;
        for (const otherAction of Object.keys(settings.keybinds) as (keyof Keybinds)[]) {
          if (otherAction !== rebinding && settings.keybinds[otherAction] === newCode) {
            nextKeybinds[otherAction] = settings.keybinds[rebinding];
          }
        }
        nextKeybinds[rebinding] = newCode;
        onChange({ ...settings, keybinds: nextKeybinds });
      }
      setRebinding(null);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [rebinding, settings, onChange]);

  useEffect(() => {
    if (!open) setRebinding(null);
  }, [open]);

  useEffect(() => {
    if (!open || rebinding) return;
    const handler = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, rebinding, onClose]);

  const reticle = 22 * settings.cursorScale;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 50,
        pointerEvents: open ? 'auto' : 'none',
      }}
      aria-hidden={!open}
    >
      <div
        data-testid="settings-backdrop"
        onClick={onClose}
        style={{
          position: 'absolute',
          inset: 0,
          background: 'rgba(2,9,10,.92)',
          opacity: open ? 1 : 0,
          transition: 'opacity .2s',
        }}
      />
      <aside
        data-testid="settings-drawer"
        data-open={open}
        role="dialog"
        aria-label="Settings"
        className="dt-panel"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          width: 'min(420px, 100vw)',
          borderRadius: '16px 0 0 16px',
          display: 'flex',
          flexDirection: 'column',
          transform: open ? 'translateX(0)' : 'translateX(105%)',
          transition: 'transform .28s var(--dt-ease-out)',
          visibility: open ? 'visible' : 'hidden',
        }}
      >
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--dt-border)' }}>
          <h2 className="dt-display" style={{ fontSize: 22, fontWeight: 700, letterSpacing: '0.14em' }}>
            Settings
          </h2>
          <button aria-label="Close settings" data-testid="settings-close-btn" onClick={onClose} style={{ color: 'var(--dt-text-muted)' }}>
            <X size={20} />
          </button>
        </header>

        <div style={{ flex: 1, overflowY: 'auto', padding: '12px 20px' }}>
          <h3 className="dt-display" style={h3}>Mouse &amp; Camera</h3>
          <Row label="Cursor Scale">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 44, height: 44, display: 'grid', placeItems: 'center' }} aria-hidden>
                <div
                  data-testid="reticle-preview"
                  style={{
                    width: reticle,
                    height: reticle,
                    borderRadius: '50%',
                    border: '2px solid #2ef2b2',
                    position: 'relative',
                    boxShadow: 'var(--dt-glow-accent)',
                  }}
                >
                  <span style={{ position: 'absolute', left: '50%', top: '50%', width: 4, height: 4, marginLeft: -2, marginTop: -2, borderRadius: '50%', background: '#fff' }} />
                </div>
              </div>
              <Slider label="Cursor Scale" testId="slider-cursor-scale" value={settings.cursorScale} limits={SETTING_LIMITS.cursorScale} onChange={(v) => set('cursorScale', v)} />
              <span className="dt-mono" style={readout}>{pct(settings.cursorScale)}</span>
            </div>
          </Row>
          <Row label="Mouse Speed / Sensitivity">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Slider label="Mouse Speed" testId="slider-mouse-speed" value={settings.mouseSpeed} limits={SETTING_LIMITS.mouseSpeed} onChange={(v) => set('mouseSpeed', v)} />
              <span className="dt-mono" style={readout}>{pct(settings.mouseSpeed)}</span>
            </div>
          </Row>
          <Row
            label="Pointer Lock (Virtual Cursor)"
            hint="Locks pointer on arena click for true hardware-independent mouse speed. Press ESC to release."
          >
            <Toggle label="Pointer Lock" testId="toggle-pointer-lock" on={settings.usePointerLock} onClick={() => set('usePointerLock', !settings.usePointerLock)} />
          </Row>
          <Row label={`Camera: ${settings.cameraLocked ? 'Locked' : 'Unlocked Edge-Pan'}`}>
            <Toggle label="Camera Locked" testId="toggle-camera-locked" on={settings.cameraLocked} onClick={() => set('cameraLocked', !settings.cameraLocked)} />
          </Row>
          <Row label="Camera Move Speed">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Slider label="Camera Move Speed" testId="slider-camera-speed" value={settings.cameraMoveSpeed} limits={SETTING_LIMITS.cameraMoveSpeed} onChange={(v) => set('cameraMoveSpeed', v)} />
              <span className="dt-mono" style={readout}>{pct(settings.cameraMoveSpeed)}</span>
            </div>
          </Row>
          <Row label="Click-Drag Move" hint="Hold right-click to steer continuously.">
            <Toggle label="Click-Drag Move" testId="toggle-click-drag" on={settings.clickDragMove} onClick={() => set('clickDragMove', !settings.clickDragMove)} />
          </Row>

          <h3 className="dt-display" style={{ ...h3, marginTop: 20 }}>Training Aids &amp; Audio</h3>
          <Row label="Hitbox Visualization" hint="Shows exact player and graze rings.">
            <Toggle label="Hitbox Visualization" testId="toggle-hitboxes" on={settings.showHitboxes} onClick={() => set('showHitboxes', !settings.showHitboxes)} />
          </Row>
          <Row label="Range & Aim Indicators">
            <Toggle label="Range and Aim Indicators" testId="toggle-range" on={settings.showRangeIndicators} onClick={() => set('showRangeIndicators', !settings.showRangeIndicators)} />
          </Row>
          <Row label="Zero Cooldowns" hint="Remove cooldowns on Q, W, E, R, and Blink for instant-cast practice.">
            <Toggle label="Zero Cooldowns" testId="toggle-zero-cooldowns" on={settings.zeroCooldowns} onClick={() => set('zeroCooldowns', !settings.zeroCooldowns)} />
          </Row>
          <Row label="SFX Mute">
            <Toggle label="SFX Mute" testId="toggle-sfx-mute" on={settings.sfxMuted} onClick={() => set('sfxMuted', !settings.sfxMuted)} />
          </Row>
          <Row label="SFX Volume">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: settings.sfxMuted ? 0.45 : 1 }}>
              <Slider label="SFX Volume" testId="slider-sfx-volume" value={settings.sfxVolume} limits={SETTING_LIMITS.sfxVolume} onChange={(v) => set('sfxVolume', v)} />
              <span className="dt-mono" style={readout}>{pct(settings.sfxVolume)}</span>
            </div>
          </Row>

          <h3 className="dt-display" style={{ ...h3, marginTop: 20 }}>Keybinds</h3>
          {BINDS.map(({ key, label }) => {
            const active = rebinding === key;
            return (
              <Row key={key} label={label}>
                <button
                  data-testid={`keybind-${key}`}
                  onClick={() => setRebinding(active ? null : key)}
                  className="dt-mono"
                  style={{
                    minWidth: 112,
                    padding: '6px 12px',
                    borderRadius: 8,
                    fontSize: 12,
                    border: `1px solid ${active ? 'var(--dt-gold)' : 'var(--dt-border-strong)'}`,
                    background: active ? 'rgba(232,185,84,.14)' : 'var(--dt-surface-2)',
                    color: active ? 'var(--dt-gold)' : 'var(--dt-text)',
                  }}
                >
                  {active ? 'Press key...' : formatKeybind(settings.keybinds[key])}
                </button>
              </Row>
            );
          })}
        </div>

        <footer style={{ display: 'flex', gap: 10, padding: '14px 20px', borderTop: '1px solid var(--dt-border)' }}>
          <button
            data-testid="settings-reset-btn"
            onClick={onReset}
            style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid var(--dt-border-strong)', background: 'var(--dt-surface-2)', fontWeight: 600 }}
          >
            Reset Defaults
          </button>
          <button
            data-testid="settings-done-btn"
            onClick={onClose}
            style={{ flex: 1, padding: '10px', borderRadius: 10, background: 'linear-gradient(180deg, #2ef2b2, #10b981)', color: '#02110d', fontWeight: 700 }}
          >
            Done
          </button>
        </footer>
      </aside>
    </div>
  );
}

export default SettingsDrawer;
