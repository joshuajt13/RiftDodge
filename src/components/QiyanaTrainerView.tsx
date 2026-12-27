import { useEffect, useRef, useState, type CSSProperties } from 'react';

export interface QiyanaTrainerViewProps {
  /** Return to the RiftDodge main menu. */
  onBack: () => void;
}

type MountStatus = 'loading' | 'ready' | 'error';

const overlayStyle: CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'grid',
  placeItems: 'center',
  padding: 24,
  background:
    'radial-gradient(900px 520px at 50% 0%, rgba(232,185,84,.10), transparent 70%), radial-gradient(760px 440px at 85% 100%, rgba(46,242,178,.10), transparent 70%), rgba(4,13,14,.92)',
  zIndex: 10,
};

const cardStyle: CSSProperties = {
  maxWidth: 420,
  width: '100%',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 12,
  padding: '22px 24px',
  textAlign: 'center',
};

const backButtonStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
  padding: '8px 16px',
  borderRadius: 9,
  border: '1px solid var(--dt-border-strong)',
  background: 'rgba(7,25,26,.92)',
  color: 'var(--dt-text)',
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: '0.08em',
  transition: 'border-color .2s, box-shadow .2s, color .2s',
};

function BackArrow() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M15 5 L8 12 L15 19" />
      <path d="M8 12 H20" />
    </svg>
  );
}

/**
 * Full-viewport React wrapper around the independently mounted Qiyana Combo
 * Trainer. The trainer is loaded via a code-split dynamic import so the
 * initial RiftDodge bundle stays lean, and its imperative instance is always
 * destroyed on unmount (including if the component unmounts before the chunk
 * finishes loading).
 */
export function QiyanaTrainerView({ onBack }: QiyanaTrainerViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const [status, setStatus] = useState<MountStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) {
      setStatus('error');
      setErrorMessage('Trainer mount container is unavailable.');
      return;
    }

    let cancelled = false;
    let instance: { destroy(): void } | null = null;

    // Clear any stale nodes left behind by a failed previous mount attempt.
    el.replaceChildren();
    setStatus('loading');
    setErrorMessage(null);

    const handleBack = () => {
      onBackRef.current();
    };

    void import('../qiyana/mount')
      .then((mod) => {
        if (cancelled) return;
        const mounted = mod.mountQiyanaTrainer(el, { onBack: handleBack });
        if (cancelled) {
          mounted.destroy();
          return;
        }
        instance = mounted;
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setStatus('error');
        setErrorMessage(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load the Qiyana Combo Trainer.',
        );
      });

    return () => {
      cancelled = true;
      try {
        instance?.destroy();
      } catch {
        /* Never let cleanup errors break the app switch. */
      }
      instance = null;
    };
  }, [attempt]);

  return (
    <div
      data-testid="qiyana-trainer-view"
      style={{
        position: 'fixed',
        inset: 0,
        overflow: 'hidden',
        background: '#040d0e',
        color: 'var(--dt-text)',
      }}
    >
      <div
        ref={mountRef}
        data-testid="qiyana-trainer-mount"
        style={{ position: 'absolute', inset: 0 }}
      />

      {status !== 'ready' && (
        <div
          role={status === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          data-testid={status === 'error' ? 'qiyana-trainer-error' : 'qiyana-trainer-loading'}
          style={overlayStyle}
        >
          <div className="dt-panel dt-rise-in" style={cardStyle}>
            {status === 'loading' ? (
              <>
                <div
                  aria-hidden="true"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    border: '2px solid rgba(232,185,84,.24)',
                    borderTopColor: '#e8b954',
                    animation: 'dt-spin 0.9s linear infinite',
                  }}
                />
                <div>
                  <div
                    className="dt-display"
                    style={{ fontSize: 17, fontWeight: 700, letterSpacing: '0.16em', color: '#e8b954' }}
                  >
                    Qiyana Combo Trainer
                  </div>
                  <div
                    className="dt-mono"
                    style={{ fontSize: 10, letterSpacing: '0.14em', color: 'var(--dt-text-muted)', marginTop: 4 }}
                  >
                    Elements · Animation Cancels · Flash Combos
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="qiyana-fallback-back"
                  onClick={() => onBackRef.current()}
                  style={backButtonStyle}
                >
                  <BackArrow /> Back to RiftDodge
                </button>
              </>
            ) : (
              <>
                <div
                  className="dt-display"
                  style={{ fontSize: 17, fontWeight: 700, letterSpacing: '0.14em', color: 'var(--dt-danger)' }}
                >
                  Trainer Could Not Load
                </div>
                <p style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--dt-text-muted)', margin: 0 }}>
                  {errorMessage ?? 'Unable to load the Qiyana Combo Trainer.'}
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button
                    type="button"
                    onClick={() => setAttempt((n) => n + 1)}
                    className="dt-display"
                    style={{
                      padding: '8px 16px',
                      borderRadius: 9,
                      fontSize: 12,
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      color: '#02110d',
                      background: 'linear-gradient(180deg, #2ef2b2, #10b981)',
                    }}
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    data-testid="qiyana-fallback-back"
                    onClick={() => onBackRef.current()}
                    style={backButtonStyle}
                  >
                    <BackArrow /> Back to RiftDodge
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default QiyanaTrainerView;
