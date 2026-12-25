import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';
import buildSettings from '../../../../electron.vite.config.ts?raw';
import { laterPiece } from './later-piece';

/* A piece the page's start does without (later-piece.ts); its page-by-page use is lower-third-drawing-load.test.ts's. */

/** No style sheet of this page's is missing. */
const sheets = (all: unknown[] = []) => {
  vi.stubGlobal('document', { querySelectorAll: () => all });
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a piece a page asks for later', () => {
  it('is asked for again after a failure, by the next that wants it', async () => {
    sheets();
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

  it('asks again by itself 2, 10 and 30 s after a failure, and tells those that wait for it', async () => {
    vi.useFakeTimers();
    sheets();
    const ask = vi.fn<() => Promise<{ there: true }>>().mockRejectedValue(new Error('no network'));
    const piece = laterPiece(ask);
    const heard = vi.fn();
    piece.on(heard);
    await expect(piece.load()).rejects.toThrow('no network');
    for (const [after, times] of [
      [2000, 2],
      [10_000, 3],
      [30_000, 4],
    ] as const) {
      await vi.advanceTimersByTimeAsync(after - 1);
      expect(ask).toHaveBeenCalledTimes(times - 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(ask).toHaveBeenCalledTimes(times);
    }
    // No more by itself after that: the next that draws with it asks once more.
    await vi.advanceTimersByTimeAsync(600_000);
    expect(ask).toHaveBeenCalledTimes(4);
    ask.mockResolvedValue({ there: true });
    await piece.load();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(piece.now()).toEqual({ there: true });
  });

  it('has its style sheet asked for anew first: it draws nothing without it', async () => {
    const fresh: { sheet: null; replaceWith: Mock; onload?: () => void } = {
      sheet: null,
      replaceWith: vi.fn(),
    };
    const page: unknown[] = [{ sheet: { cssRules: [] } }];
    const lost = {
      href: 'piece.css',
      sheet: {
        get cssRules(): never {
          throw new Error('it could not load');
        },
      },
      cloneNode: () => fresh,
      replaceWith: vi.fn(() => (page[1] = fresh)),
    };
    page.push(lost);
    sheets(page);
    const asks = [0, 1].map(() =>
      vi.fn<() => Promise<object>>().mockRejectedValueOnce(new Error('gone')).mockResolvedValue({}),
    );
    const pieces = asks.map((ask) => laterPiece(ask));
    for (const piece of pieces) await expect(piece.load()).rejects.toThrow('gone');
    // Both asked for again at the same moment, as after the same loss of the Wi-Fi: one asking, and both wait for it.
    const again = pieces.map((piece) => piece.load());
    await Promise.resolve();
    expect(lost.replaceWith).toHaveBeenCalledExactlyOnceWith(fresh);
    expect(fresh.replaceWith, 'on its way: it stays').not.toHaveBeenCalled();
    for (const ask of asks) expect(ask).toHaveBeenCalledTimes(1);
    fresh.onload?.();
    await Promise.all(again);
    for (const ask of asks) expect(ask).toHaveBeenCalledTimes(2);
  });

  it('is built with none of its own scripts asked for beside it: they have no second address', () => {
    const config = /LATER_PIECE =\s+\/\(\?:([^)]+)\)/u.exec(buildSettings)?.[1];
    const here = import.meta.glob<string>(['./**/*.ts', './**/*.tsx'], {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    // Every use of it, all of them in this folder.
    const pieces = Object.entries(here)
      .filter(([file]) => /^\.\/(?!later-piece).*(?<!\.test)\.tsx?$/u.test(file))
      .flatMap(([, words]) => [
        ...words.matchAll(/= laterPiece(?:<\w+>)?\(\s*\(\) =>\s+import\('.*\/([\w-]+)'\)/gu),
      ])
      .map((use) => use[1]);
    expect(config?.split('|').sort()).toEqual(pieces.sort());
  });

  it('asked for ahead: a failure says nothing, and it can be asked for ahead again', async () => {
    sheets();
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
