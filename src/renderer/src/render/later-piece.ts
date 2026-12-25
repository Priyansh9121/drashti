import { useEffect, useSyncExternalStore } from 'react';
import { AGAIN_MS, wait } from './letters/font-again';
import { loadOnceDrawnAndIdle, onceDrawnAndIdle } from './warm-up/once-drawn-idle';

/** The style sheets on their way again, for every piece that waits for them. */
let sheets: Promise<unknown> | null = null;
const rulesOf = (link: HTMLLinkElement) => link.sheet?.cssRules;
/** The style sheets that did not come, asked for anew: Vite asks for a piece's own only once a page. */
function sheetsAgain(): Promise<unknown> {
  if (sheets) return sheets;
  const lost = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].filter((link) => {
    try {
      // One still on its way has none yet and stays: taken out of the page, Safari's engine never says that it came.
      rulesOf(link);
      return false;
    } catch {
      // The rules of one that could not load cannot be read; Drashti's own pages have no others of the kind.
      return true;
    }
  });
  sheets = Promise.all(
    lost.map(
      (link) =>
        new Promise((come, not) => {
          const anew = link.cloneNode() as HTMLLinkElement;
          anew.onload = come;
          anew.onerror = () => {
            not(new Error(`No style sheet: ${link.href}`));
          };
          link.replaceWith(anew);
        }),
    ),
  ).finally(() => {
    sheets = null;
  });
  return sheets;
}

/**
 * A piece that could not load, asked for the `time`-th time. Safari asks the network again; Chromium keeps the failure
 * for as long as the page stands, so there it is the same file under an address of its own. What the piece itself
 * loads has no second address: so none of it is asked for before the piece has come (electron.vite.config.ts).
 */
async function askedAgain<M>(ask: () => Promise<M>, time: number): Promise<M> {
  await sheetsAgain();
  try {
    return await ask();
  } catch (error) {
    const file = error instanceof Error ? /\S+\.js$/u.exec(error.message)?.[0] : undefined;
    if (file === undefined) throw error;
    return (await import(/* @vite-ignore */ `${file}?again=${String(time)}`)) as M;
  }
}

/**
 * A piece of what the screens draw with that a page's start does without, a chunk of its own (sc-pstart, for the
 * owner's older Intel Macs; tests/e2e/start-and-quit/page-weight.spec.ts). Each page asks for it once it has drawn and is idle (200 ms
 * at most: a film leaves no idle moment), so it is there before it is first wanted. One that could not load (a phone or
 * a stage tablet whose Wi-Fi was gone for a moment) is asked for again by itself, 2, 10 and 30 s after (font-again.ts),
 * and by the next that draws with it.
 */
export function laterPiece<M extends object>(ask: () => Promise<M>) {
  let piece: M | null = null;
  let loading: Promise<M> | null = null;
  let asked = false;
  let times = 0;
  const heard = new Set<() => void>();

  /** The piece once loaded; null until then. */
  const now = (): M | null => piece;

  /** Called once it has loaded. Its removal. */
  const on = (listener: () => void): (() => void) => {
    heard.add(listener);
    return () => {
      heard.delete(listener);
    };
  };

  /** Loads it (once; every later call shares the first). One that fails is asked for again: soon, and by the next call. */
  const load = (): Promise<M> => {
    loading ??= (times++ === 0 ? ask() : askedAgain(ask, times)).then(
      (loaded) => {
        piece = loaded;
        for (const listener of [...heard]) listener();
        return loaded;
      },
      (error: unknown) => {
        loading = null;
        const after = AGAIN_MS[times - 1];
        if (after !== undefined)
          void wait(after)
            .then(load)
            .catch(() => undefined);
        throw error;
      },
    );
    return loading;
  };

  /** Asks for it once this page has drawn and is idle (once a page; a later call does nothing). */
  const preload = (): void => {
    if (asked || loading || typeof requestAnimationFrame !== 'function') return;
    asked = true;
    onceDrawnAndIdle(() => {
      void load().catch(() => {
        asked = false;
      });
    });
  };

  /** For a warm-up that draws with it: asked for as `preload` does; resolves once it is loaded (or could not be). */
  const loadOnceDrawn = (): Promise<void> =>
    loading
      ? loading.then(
          () => undefined,
          () => undefined,
        )
      : loadOnceDrawnAndIdle(load);

  /**
   * The piece, or null until it is there: asked for at once with something up that draws with it (`up`), else ahead.
   */
  const use = (up: unknown): M | null => {
    const there = useSyncExternalStore(on, now, now);
    useEffect(() => {
      if (there) return;
      if (up === null) preload();
      else void load().catch(() => undefined);
    }, [there, up]);
    return there;
  };

  return { now, on, load, preload, loadOnceDrawn, use };
}
