import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QiyanaTrainerView } from '../src/components/QiyanaTrainerView';
import { appToHash, resolveAppFromHash } from '../src/App';
import { InputManager, type InputCallbacks } from '../src/qiyana/input/inputManager';
import { DEFAULT_KEYBINDS } from '../src/qiyana/input/keybinds';

const { mountQiyanaTrainerMock } = vi.hoisted(() => ({
  mountQiyanaTrainerMock: vi.fn(),
}));

vi.mock('../src/qiyana/mount', () => ({
  mountQiyanaTrainer: mountQiyanaTrainerMock,
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('QiyanaTrainerView lifecycle', () => {
  let host: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    mountQiyanaTrainerMock.mockReset();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    if (root) {
      const current = root;
      root = null;
      await act(async () => {
        current.unmount();
      });
    }
    host.remove();
    document.body.innerHTML = '';
  });

  it('mounts the trainer once with the container and onBack callback, then destroys on unmount', async () => {
    const destroy = vi.fn();
    mountQiyanaTrainerMock.mockReturnValue({ destroy });
    const onBack = vi.fn();

    await act(async () => {
      root!.render(createElement(QiyanaTrainerView, { onBack }));
    });
    await settle();

    expect(mountQiyanaTrainerMock).toHaveBeenCalledTimes(1);
    const [containerArg, optionsArg] = mountQiyanaTrainerMock.mock.calls[0] as [
      HTMLElement,
      { onBack?: () => void },
    ];
    const mountNode = host.querySelector('[data-testid="qiyana-trainer-mount"]');
    expect(mountNode).toBeTruthy();
    expect(containerArg).toBe(mountNode);
    expect(typeof optionsArg.onBack).toBe('function');

    // The trainer's injected onBack forwards to the React prop.
    act(() => {
      optionsArg.onBack?.();
    });
    expect(onBack).toHaveBeenCalledTimes(1);

    expect(host.querySelector('[data-testid="qiyana-trainer-loading"]')).toBeNull();
    expect(destroy).not.toHaveBeenCalled();

    await act(async () => {
      root!.unmount();
    });
    root = null;

    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('does not leak an instance when unmounted before the dynamic import resolves', async () => {
    const destroy = vi.fn();
    mountQiyanaTrainerMock.mockReturnValue({ destroy });
    const onBack = vi.fn();

    await act(async () => {
      root!.render(createElement(QiyanaTrainerView, { onBack }));
      root!.unmount();
    });
    root = null;
    await settle();

    expect(destroy).not.toHaveBeenCalled();
    // Either the import never resolved before unmount, or a late instance was destroyed immediately.
    for (const result of mountQiyanaTrainerMock.mock.results) {
      if (result.type === 'return') {
        expect(destroy).toHaveBeenCalled();
      }
    }
    expect(mountQiyanaTrainerMock.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('shows an accessible error fallback with a Back button when mounting fails', async () => {
    mountQiyanaTrainerMock.mockImplementation(() => {
      throw new Error('mount exploded');
    });
    const onBack = vi.fn();

    await act(async () => {
      root!.render(createElement(QiyanaTrainerView, { onBack }));
    });
    await settle();

    const errorPanel = host.querySelector('[data-testid="qiyana-trainer-error"]');
    expect(errorPanel).toBeTruthy();
    expect(errorPanel?.textContent).toContain('mount exploded');

    const backBtn = host.querySelector<HTMLButtonElement>('[data-testid="qiyana-fallback-back"]');
    expect(backBtn).toBeTruthy();
    act(() => {
      backBtn!.click();
    });
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('App URL hash routing helpers', () => {
  it('resolves #qiyana (case-insensitive) to the Qiyana trainer', () => {
    expect(resolveAppFromHash('#qiyana')).toBe('qiyana');
    expect(resolveAppFromHash('qiyana')).toBe('qiyana');
    expect(resolveAppFromHash('#QIYANA')).toBe('qiyana');
  });

  it('defaults empty, #riftdodge, and unknown hashes to RiftDodge', () => {
    expect(resolveAppFromHash('')).toBe('riftdodge');
    expect(resolveAppFromHash('#')).toBe('riftdodge');
    expect(resolveAppFromHash('#riftdodge')).toBe('riftdodge');
    expect(resolveAppFromHash('#something-else')).toBe('riftdodge');
  });

  it('maps app ids to canonical hashes', () => {
    expect(appToHash('qiyana')).toBe('#qiyana');
    expect(appToHash('riftdodge')).toBe('#riftdodge');
    expect(resolveAppFromHash(appToHash('qiyana'))).toBe('qiyana');
    expect(resolveAppFromHash(appToHash('riftdodge'))).toBe('riftdodge');
  });
});

describe('InputManager — Shift+QWER Quick Cast with Indicator & camera hotkeys', () => {
  const managers: InputManager[] = [];

  afterEach(() => {
    for (const manager of managers.splice(0, managers.length)) {
      manager.destroy();
    }
    document.body.innerHTML = '';
  });

  function setup(): {
    canvas: HTMLCanvasElement;
    callbacks: {
      screenToWorld: ReturnType<typeof vi.fn>;
      onCommand: ReturnType<typeof vi.fn>;
      onCursorMove: ReturnType<typeof vi.fn>;
      onRetry: ReturnType<typeof vi.fn>;
      onAimIndicatorChange: ReturnType<typeof vi.fn>;
      onSpaceCameraChange: ReturnType<typeof vi.fn>;
      onToggleCameraLock: ReturnType<typeof vi.fn>;
      onZoomWheel: ReturnType<typeof vi.fn>;
      onPointerClientMove: ReturnType<typeof vi.fn>;
      onIndicatorChange: ReturnType<typeof vi.fn>;
    };
  } {
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    const callbacks = {
      screenToWorld: vi.fn((clientX: number, clientY: number) => ({ x: clientX, y: clientY })),
      onCommand: vi.fn(),
      onCursorMove: vi.fn(),
      onRetry: vi.fn(),
      onAimIndicatorChange: vi.fn(),
      onSpaceCameraChange: vi.fn(),
      onToggleCameraLock: vi.fn(),
      onZoomWheel: vi.fn(),
      onPointerClientMove: vi.fn(),
      onIndicatorChange: vi.fn(),
    };
    const manager = new InputManager(canvas, { ...DEFAULT_KEYBINDS }, callbacks as InputCallbacks);
    managers.push(manager);
    return { canvas, callbacks };
  }

  function keydown(code: string, init: KeyboardEventInit = {}): void {
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init }),
    );
  }

  function keyup(code: string, init: KeyboardEventInit = {}): void {
    window.dispatchEvent(
      new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true, ...init }),
    );
  }

  it('Shift+KeyQ keydown emits onIndicatorChange("Q") without casting; KeyQ keyup casts Q even after Shift is released', () => {
    const { canvas, callbacks } = setup();
    canvas.dispatchEvent(
      new MouseEvent('pointermove', { clientX: 777, clientY: 333, bubbles: true }),
    );

    keydown('KeyQ', { shiftKey: true });
    expect(callbacks.onIndicatorChange).toHaveBeenCalledWith('Q');
    expect(callbacks.onCommand).not.toHaveBeenCalled();

    keyup('KeyQ', { shiftKey: false });
    expect(callbacks.onIndicatorChange).toHaveBeenLastCalledWith(null);
    expect(callbacks.onCommand).toHaveBeenCalledTimes(1);
    const cmd = callbacks.onCommand.mock.calls[0]![0] as {
      action: string;
      cursor: { x: number; y: number };
    };
    expect(cmd.action).toBe('q');
    expect(cmd.cursor).toEqual({ x: 777, y: 333 });
  });

  it('Shift+KeyQ/W/E/R each preview an indicator then cast the matching ability on keyup', () => {
    const { callbacks } = setup();
    const cases: Array<[string, string, string]> = [
      ['KeyQ', 'q', 'Q'],
      ['KeyW', 'w', 'W'],
      ['KeyE', 'e', 'E'],
      ['KeyR', 'r', 'R'],
    ];
    for (const [code, action, label] of cases) {
      callbacks.onIndicatorChange.mockClear();
      callbacks.onCommand.mockClear();

      keydown(code, { shiftKey: true });
      expect(callbacks.onIndicatorChange).toHaveBeenCalledWith(label);
      expect(callbacks.onCommand).not.toHaveBeenCalled();

      keyup(code, { shiftKey: false });
      expect(callbacks.onIndicatorChange).toHaveBeenLastCalledWith(null);
      expect(callbacks.onCommand).toHaveBeenCalledTimes(1);
      expect(callbacks.onCommand.mock.calls[0]![0].action).toBe(action);
    }
  });

  it('RMB cancels an active Shift indicator to null without casting the ability', () => {
    const { canvas, callbacks } = setup();
    keydown('KeyE', { shiftKey: true });
    expect(callbacks.onIndicatorChange).toHaveBeenCalledWith('E');
    callbacks.onCommand.mockClear();

    canvas.dispatchEvent(
      new MouseEvent('pointerdown', {
        button: 2,
        clientX: 400,
        clientY: 300,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(callbacks.onIndicatorChange).toHaveBeenLastCalledWith(null);
    const actions = callbacks.onCommand.mock.calls.map((c) => c[0].action);
    expect(actions).not.toContain('e');
    expect(actions).toEqual(['move']);

    canvas.dispatchEvent(
      new MouseEvent('pointerup', { button: 2, clientX: 400, clientY: 300, bubbles: true }),
    );
    // Indicator was already cleared, so the keyup must not cast E.
    keyup('KeyE', { shiftKey: false });
    expect(callbacks.onCommand.mock.calls.map((c) => c[0].action)).not.toContain('e');
  });

  it('Escape cancels an active Shift indicator to null without casting', () => {
    const { callbacks } = setup();
    keydown('KeyR', { shiftKey: true });
    expect(callbacks.onIndicatorChange).toHaveBeenCalledWith('R');
    callbacks.onCommand.mockClear();

    keydown('Escape');
    expect(callbacks.onIndicatorChange).toHaveBeenLastCalledWith(null);
    expect(callbacks.onCommand).not.toHaveBeenCalled();

    keyup('KeyR', { shiftKey: false });
    expect(callbacks.onCommand).not.toHaveBeenCalled();
  });

  it('Space triggers onSpaceCameraChange(true/false) (never Retry); KeyY triggers onToggleCameraLock; Tab retries', () => {
    const { callbacks } = setup();

    keydown('Space');
    expect(callbacks.onSpaceCameraChange).toHaveBeenCalledWith(true);
    expect(callbacks.onRetry).not.toHaveBeenCalled();

    keydown('Space', { repeat: true });
    expect(callbacks.onSpaceCameraChange).toHaveBeenCalledTimes(1);

    keyup('Space');
    expect(callbacks.onSpaceCameraChange).toHaveBeenLastCalledWith(false);
    expect(callbacks.onSpaceCameraChange).toHaveBeenCalledTimes(2);
    expect(callbacks.onRetry).not.toHaveBeenCalled();

    keydown('KeyY');
    expect(callbacks.onToggleCameraLock).toHaveBeenCalledTimes(1);
    keydown('KeyY', { repeat: true });
    expect(callbacks.onToggleCameraLock).toHaveBeenCalledTimes(1);
    keyup('KeyY');

    keydown('Tab');
    expect(callbacks.onRetry).toHaveBeenCalledTimes(1);
    expect(callbacks.onSpaceCameraChange).toHaveBeenCalledTimes(2);
  });
});
