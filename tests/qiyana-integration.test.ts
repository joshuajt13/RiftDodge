import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QiyanaTrainerView } from '../src/components/QiyanaTrainerView';
import { appToHash, resolveAppFromHash } from '../src/App';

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
