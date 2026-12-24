import { afterEach, describe, expect, it, vi } from 'vitest';
import { laterPiece } from './later-piece';

/* A piece the page's start does without (later-piece.ts); its page-by-page use is lower-third-drawing-load.test.ts's. */

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a piece a page asks for later', () => {
  it('is asked for again after a failure, by the next that wants it', async () => {
    const ask = vi.fn<() => Promise<{ there: true }>>();
    ask.mockRejectedValueOnce(new Error('no network')).mockResolvedValue({ there: true });
    const piece = laterPiece(ask);
    await expect(piece.load()).rejects.toThrow('no network');
    expect(piece.now()).toBeNull();
    await expect(piece.load()).resolves.toEqual({ there: true });
    expect(piece.now()).toEqual({ there: true });
    await piece.load();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('asked for ahead: a failure says nothing, and it can be asked for ahead again', async () => {
    const waiting: (() => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => waiting.push(run));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal('requestIdleCallback', (run: () => void) => waiting.push(run));
    vi.stubGlobal('cancelIdleCallback', () => undefined);
    const step = () => {
      for (const run of waiting.splice(0)) run();
    };
    const ask = vi.fn<() => Promise<object>>().mockRejectedValueOnce(new Error('gone')).mockResolvedValue({});
    const piece = laterPiece(ask);
    piece.preload();
    for (let turn = 0; turn < 3; turn++) step();
    expect(ask).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      piece.preload();
      expect(waiting).not.toEqual([]);
    });
    for (let turn = 0; turn < 3; turn++) step();
    await vi.waitFor(() => {
      expect(piece.now()).not.toBeNull();
    });
  });
});
