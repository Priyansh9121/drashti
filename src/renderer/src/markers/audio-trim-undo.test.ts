import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RowTrimResult } from '../../../shared/video-and-sound/trim';

const notice = vi.hoisted(() => vi.fn());
vi.mock('../operator/notices/notice-store', () => ({ useNotice: { setState: notice } }));
beforeEach(() => {
  vi.resetModules();
  notice.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function fixture() {
  const bridge = vi.fn<(itemId: string, token: string) => Promise<RowTrimResult>>();
  vi.stubGlobal('window', { drashti: { media: { undoRowTrim: bridge } } });
  const history = await import('../library/undo/undo'),
    { useMode } = await import('../operator/top-bar/mode-store');
  const { rememberAudioTrim } = await import('./audio-trim-undo');
  useMode.setState({ mode: 'pro' });
  const texts = () => history.useUndo.getState().stack.map((step) => step.text);
  return { ...history, bridge, rememberAudioTrim, texts };
}

describe('the actual audio Trim renderer Undo closure', () => {
  it('retains an expected active-audio refusal without rejecting or announcing Undone, then succeeds', async () => {
    const x = await fixture();
    x.bridge
      .mockResolvedValueOnce({
        ok: false,
        retryable: true,
        message: 'Take the audio off before undoing this Trim.',
      })
      .mockResolvedValueOnce({ ok: true });
    x.rememberAudioTrim('Placeholder audio', 'audio-row', 'accepted-token');
    const said = x.useUndo.getState().said;
    await expect(x.undoRemoval()).resolves.toBe(false);
    expect(x.texts()).toEqual(['Trimmed audio “Placeholder audio”']);
    expect(x.useUndo.getState().said).toEqual(said);
    expect(notice).toHaveBeenCalledWith({ text: 'Take the audio off before undoing this Trim.' });
    expect(x.bridge).toHaveBeenCalledExactlyOnceWith('audio-row', 'accepted-token');
    expect(await x.undoRemoval()).toBe(true);
    expect(x.texts()).toEqual([]);
    expect(x.useUndo.getState().said.text).toBe('Undone: Trimmed audio “Placeholder audio”');
  });

  it('retains the refused audio operation before a newer concurrent history step', async () => {
    const x = await fixture();
    let finish: (result: RowTrimResult) => void = () => undefined;
    x.bridge.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    x.rememberAudioTrim('Placeholder audio', 'audio-row', 'accepted-token');
    const tried = x.undoRemoval();
    x.pushRemoval({ text: 'Placeholder newer change', restore: () => Promise.resolve({ ok: true }) });
    const said = x.useUndo.getState().said;
    finish({ ok: false, retryable: true, message: 'Take the audio off before undoing this Trim.' });
    await expect(tried).resolves.toBe(false);
    expect(x.texts()).toEqual(['Trimmed audio “Placeholder audio”', 'Placeholder newer change']);
    expect(x.useUndo.getState().said).toEqual(said);
    expect(await x.undoRemoval()).toBe(true);
    expect(x.bridge).toHaveBeenCalledTimes(1);
  });

  it('consumes a stale token without Undo narration and preserves exceptional retry rejection semantics', async () => {
    const x = await fixture();
    x.bridge.mockResolvedValueOnce({ ok: false, message: 'That audio Trim changed.' });
    x.rememberAudioTrim('Placeholder audio', 'audio-row', 'consumed-token');
    const said = x.useUndo.getState().said;
    expect(await x.undoRemoval()).toBe(false);
    expect(x.texts()).toEqual([]);
    expect(x.useUndo.getState().said).toEqual(said);
    x.bridge.mockRejectedValueOnce(new Error('Placeholder transport failure'));
    x.rememberAudioTrim('Placeholder audio', 'audio-row', 'accepted-token');
    await expect(x.undoRemoval()).rejects.toThrow('Placeholder transport failure');
    expect(x.texts()).toEqual(['Trimmed audio “Placeholder audio”']);
  });
});
