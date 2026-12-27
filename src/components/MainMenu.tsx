import type { CSSProperties } from 'react';
import { Boot, Play, Settings } from './Icons';
import {
  DIFFICULTIES,
  GAME_MODES,
  VAELOR_CHAMPION,
  type DifficultyId,
  type GameModeId,
  type HighScoreEntry,
  type MouseSettings,
} from '../types/game';
import { formatKeybind } from '../input/controller';
import { getBestScore } from '../settings/storage';
import { ChampionPreviewCanvas } from './ChampionPreviewCanvas';

export interface MainMenuProps {
  selectedMode: GameModeId;
  selectedDifficulty: DifficultyId;
  highScores: HighScoreEntry[];
  settings: MouseSettings;
  onSelectMode: (m: GameModeId) => void;
  onSelectDifficulty: (d: DifficultyId) => void;
  onStart: () => void;
  onOpenSettings: () => void;
  /** Switches to the Qiyana Combo Trainer experience. */
  onOpenQiyana?: () => void;
  /** Legacy (single-champion roster): accepted and ignored for compatibility. */
  selectedCharacter?: unknown;
  onSelectCharacter?: (c: never) => void;
}

const sectionTitle: CSSProperties = {
  fontSize: 10,
  letterSpacing: '0.22em',
  color: 'var(--dt-text-muted)',
  margin: '0 0 4px',
};

const MODE_CARDS: Record<GameModeId, { title: string; blurb: string }> = {
  'hook-arena': { title: 'Hook & Combo Arena', blurb: 'Dodge skillshots, land Tide Bolts, chain 1-shot executes.' },
  'hook-drill': { title: 'Hook Precision Drill', blurb: 'No incoming fire — pure Tide Bolt aim and cooldown refund practice.' },
  'combo-chain': { title: 'E-Stun & R-Execute Chain', blurb: 'Riptide Echo stun into a Deep X 1-shot execute under live fire.' },
  practice: { title: 'Free Practice Sandbox', blurb: 'Open grounds, free cooldown resets, toggle shots.' },
};

export function MainMenu(props: MainMenuProps) {
  const { selectedMode, selectedDifficulty, highScores, settings, onSelectMode, onSelectDifficulty, onStart, onOpenSettings, onOpenQiyana } =
    props;
  const kb = settings.keybinds;
  const c = VAELOR_CHAMPION;

  const kit: { key: string; name: string; desc: string; color: string }[] = [
    { key: formatKeybind(kb.skillQ), name: 'Tide Bolt', desc: 'Near-instant 1-shot linear bolt; hits refund CDs', color: '#e8b954' },
    { key: formatKeybind(kb.skillW), name: 'Abyssal Surge', desc: '+40% decaying movespeed & phantom dive', color: '#2ef2b2' },
    { key: formatKeybind(kb.skillE), name: 'Riptide Echo', desc: 'Dash + delayed spectral echo stun', color: '#10b981' },
    { key: formatKeybind(kb.skillR), name: 'Deep X Execute', desc: 'X-shaped 1-shot execute + blink + reset window', color: '#f43f5e' },
  ];

  const legend: [string, string][] = [
    ['RMB', 'Move'],
    [formatKeybind(kb.stop), 'Stop'],
    [formatKeybind(kb.skillQ), 'Bolt'],
    [formatKeybind(kb.skillW), 'Surge'],
    [formatKeybind(kb.skillE), 'Dash'],
    [formatKeybind(kb.skillR), 'Execute'],
    [formatKeybind(kb.blink), 'Blink'],
    [formatKeybind(kb.centerCamera), 'Camera'],
    [formatKeybind(kb.quickRestart), 'Restart'],
  ];

  return (
    <div
      data-testid="main-menu"
      className="dt-fade-in"
      style={{
        position: 'absolute',
        inset: 0,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '10px 20px 8px',
        overflow: 'hidden',
        justifyContent: 'space-between',
        background:
          'radial-gradient(900px 500px at 50% 0%, rgba(46,242,178,.12), transparent 70%), radial-gradient(700px 400px at 90% 100%, rgba(16,185,129,.10), transparent 70%), radial-gradient(600px 400px at 0% 100%, rgba(232,185,84,.05), transparent 70%), rgba(2,9,10,.92)',
      }}
    >
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            className="dt-display"
            style={{
              width: 30,
              height: 30,
              display: 'grid',
              placeItems: 'center',
              clipPath: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)',
              background: 'linear-gradient(160deg, #10b981, #063b36)',
              color: '#e8b954',
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            RD
          </div>
          <div>
            <h1 className="dt-display" style={{ fontSize: 22, fontWeight: 700, letterSpacing: '0.16em', margin: 0 }}>
              RIFT<span style={{ color: '#2ef2b2' }}>DODGE</span>
            </h1>
            <div className="dt-mono" style={{ fontSize: 10, letterSpacing: '0.18em', color: 'var(--dt-text-muted)' }}>
              Drowned Bay Harbor · Spectral Sea Arena
            </div>
          </div>
        </div>
        <button
          data-testid="menu-settings-btn"
          onClick={onOpenSettings}
          className="dt-panel"
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 10, fontSize: 12 }}
        >
          <Settings size={14} /> Settings
        </button>
      </header>

      <section>
        <h2 className="dt-display" style={sectionTitle}>
          Champion Spotlight
        </h2>
        <div
          className="dt-panel"
          style={{
            display: 'flex',
            gap: 12,
            padding: 8,
            alignItems: 'stretch',
            flexWrap: 'wrap',
            borderColor: `${c.primaryColor}66`,
            boxShadow: `0 0 32px ${c.primaryColor}22`,
          }}
        >
          <div
            style={{
              borderRadius: 12,
              overflow: 'hidden',
              flexShrink: 0,
              background: `radial-gradient(circle at 50% 70%, ${c.primaryColor}33, transparent 70%), radial-gradient(circle at 50% 15%, rgba(46, 242, 178, 0.12), transparent 60%), #031213`,
            }}
          >
            <ChampionPreviewCanvas width={150} height={132} />
          </div>
          <div style={{ flex: 1, minWidth: 320, display: 'flex', flexDirection: 'column', gap: 7 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div className="dt-display" style={{ fontSize: 22, fontWeight: 700, color: c.primaryColor, lineHeight: 1 }}>
                  {c.name}
                </div>
                <div style={{ fontSize: 11, color: 'var(--dt-text-muted)' }}>{c.title}</div>
              </div>
              <span
                data-testid="ms-badge"
                className="dt-mono"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '2px 9px',
                  borderRadius: 999,
                  fontSize: 11,
                  color: c.accentColor,
                  border: `1px solid ${c.accentColor}88`,
                  background: `${c.accentColor}14`,
                }}
              >
                <Boot size={12} /> {c.baseSpeed} MS
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 7 }}>
              {kit.map((k) => (
                <div
                  key={k.name}
                  style={{
                    display: 'flex',
                    gap: 7,
                    alignItems: 'center',
                    padding: '5px 8px',
                    borderRadius: 9,
                    background: 'rgba(7,22,23,.90)',
                    border: `1px solid ${k.color}44`,
                  }}
                >
                  <span
                    className="dt-display"
                    style={{
                      width: 26,
                      height: 26,
                      flexShrink: 0,
                      display: 'grid',
                      placeItems: 'center',
                      borderRadius: 7,
                      fontSize: 14,
                      fontWeight: 700,
                      color: k.color,
                      border: `1px solid ${k.color}`,
                      boxShadow: `0 0 10px ${k.color}44`,
                    }}
                  >
                    {k.key}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="dt-display" style={{ fontSize: 12, fontWeight: 700, color: k.color }}>
                      {k.name}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--dt-text-muted)', lineHeight: 1.3 }}>{k.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {onOpenQiyana && (
        <section>
          <button
            type="button"
            data-testid="launch-qiyana-trainer"
            onClick={onOpenQiyana}
            className="dt-panel"
            aria-label="Open Qiyana Combo Trainer"
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '9px 14px',
              textAlign: 'left',
              borderColor: 'rgba(232,185,84,.42)',
              background:
                'linear-gradient(100deg, rgba(232,185,84,.15), rgba(9,28,30,.94) 42%, rgba(46,242,178,.12))',
              boxShadow: '0 0 26px rgba(232,185,84,.12), inset 0 1px 0 rgba(255,255,255,.05)',
              transition: 'border-color .2s, box-shadow .2s, transform .2s',
            }}
          >
            <span
              className="dt-display"
              style={{
                width: 34,
                height: 34,
                flexShrink: 0,
                display: 'grid',
                placeItems: 'center',
                clipPath: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)',
                background: 'linear-gradient(160deg, #e8b954, #7a4d12)',
                color: '#04100e',
                fontWeight: 700,
                fontSize: 15,
              }}
            >
              Q
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                className="dt-display"
                style={{ fontSize: 16, fontWeight: 700, letterSpacing: '0.14em', color: '#e8b954' }}
              >
                Qiyana Combo Trainer
              </div>
              <div
                className="dt-mono"
                style={{ fontSize: 10, letterSpacing: '0.07em', color: 'var(--dt-text-muted)', marginTop: 2 }}
              >
                Elements · Animation Cancels · Flash Combos
              </div>
            </div>
            <span
              className="dt-display"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 12px',
                borderRadius: 8,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.12em',
                color: '#2ef2b2',
                border: '1px solid rgba(46,242,178,.42)',
                background: 'rgba(46,242,178,.10)',
              }}
            >
              LAUNCH
            </span>
          </button>
        </section>
      )}

      <section>
        <h2 className="dt-display" style={sectionTitle}>
          Training Mode
        </h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
          {GAME_MODES.map((m) => {
            const active = m.id === selectedMode;
            const best = getBestScore(m.id, selectedDifficulty, highScores);
            const card = MODE_CARDS[m.id];
            return (
              <button
                key={m.id}
                data-testid={`mode-${m.id}`}
                aria-pressed={active}
                onClick={() => onSelectMode(m.id)}
                className="dt-panel"
                style={{
                  textAlign: 'left',
                  padding: '7px 9px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  borderColor: active ? m.accentColor : undefined,
                  boxShadow: active ? `0 0 0 1px ${m.accentColor}, 0 0 22px ${m.accentColor}44` : undefined,
                  transition: 'box-shadow .2s, border-color .2s',
                }}
              >
                <div className="dt-display" style={{ fontSize: 13, fontWeight: 700, color: active ? m.accentColor : 'var(--dt-text)' }}>
                  {card.title}
                </div>
                <p style={{ fontSize: 10, lineHeight: 1.35, color: 'var(--dt-text-muted)', margin: 0 }}>{card.blurb}</p>
                <span
                  className="dt-mono"
                  style={{
                    marginTop: 'auto',
                    alignSelf: 'flex-start',
                    fontSize: 10,
                    padding: '1px 7px',
                    borderRadius: 999,
                    background: 'rgba(232,185,84,.12)',
                    color: '#e8b954',
                  }}
                >
                  BEST {best.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6 }} role="group" aria-label="Difficulty">
          {DIFFICULTIES.map((d) => {
            const active = d.id === selectedDifficulty;
            return (
              <button
                key={d.id}
                data-testid={`difficulty-${d.id}`}
                aria-pressed={active}
                title={d.description}
                onClick={() => onSelectDifficulty(d.id)}
                className="dt-display"
                style={{
                  padding: '7px 14px',
                  borderRadius: 9,
                  fontSize: 13,
                  fontWeight: 700,
                  border: `1px solid ${active ? d.accentColor : 'var(--dt-border)'}`,
                  color: active ? d.accentColor : 'var(--dt-text-muted)',
                  background: active ? `${d.accentColor}1c` : 'rgba(7,22,23,.90)',
                  boxShadow: active ? `0 0 16px ${d.accentColor}44` : undefined,
                }}
              >
                {d.name}
              </button>
            );
          })}
        </div>
        <button
          data-testid="start-game-btn"
          onClick={onStart}
          className="dt-display"
          style={{
            marginLeft: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 30px',
            borderRadius: 10,
            fontSize: 17,
            fontWeight: 700,
            letterSpacing: '0.14em',
            color: '#02110d',
            background: 'linear-gradient(180deg, #2ef2b2, #10b981)',
            animation: 'dt-pulse-glow 2.2s ease-in-out infinite',
          }}
        >
          <Play size={15} fill="currentColor" /> ENTER HARBOR
        </button>
      </section>

      <footer
        className="dt-mono"
        style={{
          marginTop: 'auto',
          display: 'flex',
          justifyContent: 'center',
          flexWrap: 'wrap',
          gap: 10,
          fontSize: 10,
          color: 'var(--dt-text-muted)',
          paddingTop: 2,
        }}
      >
        {legend.map(([k, label]) => (
          <span key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <kbd
              style={{
                padding: '1px 7px',
                borderRadius: 5,
                border: '1px solid var(--dt-border-strong)',
                background: 'var(--dt-surface-2)',
                color: 'var(--dt-text)',
                fontFamily: 'inherit',
              }}
            >
              {k}
            </kbd>
            {label}
          </span>
        ))}
      </footer>
    </div>
  );
}

export default MainMenu;
