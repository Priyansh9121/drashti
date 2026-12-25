import { afterEach, describe, expect, it, vi } from 'vitest';
import { laterPiece } from '../render/later-piece';
import {
  DID_NOT_LOAD,
  isPagePart,
  OPEN_AGAIN_AFTER_MS,
  openedAgainKey,
  type Place,
  recoverOnce,
} from './recover-once';

/*
 * A phone page that could not load one of its own parts opens itself once more, then says so (GA28). The browser's
 * side (a script refused, the page opened again, the words and Try again) is tests/e2e/network/network-pairing.spec.ts's.
 */

/** A window's stand-in: its listeners, its tab's notes, how often it was opened again and said it didn't load. */
function stand(path = '/pair', notes = new Map<string, string>(), storage = true) {
  const listeners = new Map<string, ((event: Event) => void)[]>();
  const seen = { reloads: 0, said: 0, captured: new Map<string, boolean>(), waits: [] as number[] };
  const w: Place = {
    addEventListener: (type, listener, capture) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
      seen.captured.set(type, capture === true);
    },
    location: { pathname: path, reload: () => (seen.reloads += 1) },
    sessionStorage: {
      getItem: (key) => {
        if (!storage) throw new Error('no storage');
        return notes.get(key) ?? null;
      },
      setItem: (key, value) => {
        if (!storage) throw new Error('no storage');
        notes.set(key, value);
      },
    },
    // The moment's wait, over at once: its length is kept.
    setTimeout: (handler, ms) => {
      seen.waits.push(ms);
      handler();
    },
  };
  recoverOnce(w, () => (seen.said += 1));
  const fire = (type: string, target: unknown) => {
    const event = { target, defaultPrevented: false, preventDefault: () => (event.defaultPrevented = true) };
    for (const listener of listeners.get(type) ?? []) listener(event as unknown as Event);
    return event;
  };
  return { seen, notes, fire };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const element = (tagName: string, rel?: string) => ({
  tagName,
  getAttribute: (name: string) => (name === 'rel' ? (rel ?? null) : null),
});

describe('a phone page that could not load one of its parts (GA28)', () => {
  it('counts only its own scripts, module preloads and style sheets, never a picture, an icon or an error in its code', () => {
    expect(isPagePart(element('SCRIPT'))).toBe(true);
    expect(isPagePart(element('LINK', 'modulepreload'))).toBe(true);
    expect(isPagePart(element('LINK', 'stylesheet'))).toBe(true);
    expect(isPagePart(element('LINK', 'icon'))).toBe(false);
    expect(isPagePart(element('LINK', 'apple-touch-icon'))).toBe(false);
    expect(isPagePart(element('IMG'))).toBe(false);
    expect(isPagePart(element('VIDEO'))).toBe(false);
    // An error thrown by the page's code is the window's own event, not a part's.
    expect(isPagePart({})).toBe(false);
    expect(isPagePart(null)).toBe(false);
  });

  it('is opened once more by itself, noting it in the tab, however many of its parts failed; it hears them as they fail', () => {
    const { seen, notes, fire } = stand('/pair');
    expect(seen.captured.get('error'), 'a part’s failure never bubbles: heard on its way down').toBe(true);
    fire('error', element('LINK', 'modulepreload'));
    fire('error', element('SCRIPT'));
    expect(seen.reloads).toBe(1);
    expect(seen.said).toBe(0);
    expect(notes.get(openedAgainKey('/pair'))).toBe('yes');
    // A moment later, so Drashti's 50 requests a second give back more than a page's files (never refused as too many).
    expect(seen.waits).toEqual([OPEN_AGAIN_AFTER_MS]);
    expect(OPEN_AGAIN_AFTER_MS).toBe(1500);
  });

  it('opened once more and failing again, it says so (with Try again) and is not opened again by itself', () => {
    const notes = new Map([[openedAgainKey('/pair'), 'yes']]);
    const { seen, fire } = stand('/pair', notes);
    fire('error', element('SCRIPT'));
    fire('error', element('SCRIPT'));
    expect(seen.reloads).toBe(0);
    expect(seen.said).toBe(1);
  });

  it('each page has its own once: the pairing page’s does not count for the remote it opens', () => {
    const notes = new Map([[openedAgainKey('/pair'), 'yes']]);
    const remote = stand('/remote', notes);
    remote.fire('error', element('SCRIPT'));
    expect(remote.seen.reloads).toBe(1);
    expect(remote.seen.said).toBe(0);
  });

  it('a picture that failed, or an error in the page’s code, changes nothing', () => {
    const { seen, fire } = stand();
    fire('error', element('IMG'));
    fire('error', {});
    expect(seen.reloads).toBe(0);
    expect(seen.said).toBe(0);
  });

  it('a module imported later that failed: opened once more, its failure kept from the page; a second time it is the page’s', () => {
    const notes = new Map<string, string>();
    const first = stand('/remote', notes);
    expect(first.fire('vite:preloadError', null).defaultPrevented).toBe(true);
    expect(first.seen.reloads).toBe(1);
    const second = stand('/remote', notes);
    expect(second.fire('vite:preloadError', null).defaultPrevented).toBe(false);
    expect(second.seen.reloads).toBe(0);
    expect(second.seen.said).toBe(0);
  });

  it('a page that runs keeps its picture: a style sheet it asks for later and does not get puts no words over it', () => {
    const notes = new Map([[openedAgainKey('/stage'), 'yes']]);
    const { seen, fire } = stand('/stage', notes);
    fire('DOMContentLoaded', null);
    fire('error', element('LINK', 'stylesheet'));
    fire('vite:preloadError', null);
    expect(seen).toMatchObject({ reloads: 0, said: 0 });
  });

  it('a page that runs is never opened again by itself: a piece it did not get is told as lost, and comes while it stands', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { querySelectorAll: () => [] });
    const { seen, fire } = stand('/stage');
    fire('DOMContentLoaded', null);
    const file = vi.fn<() => Promise<{ there: true }>>();
    file.mockRejectedValueOnce(new Error('no Wi-Fi')).mockResolvedValue({ there: true });
    // As Vite's own helper asks for a module: a failure the page keeps from it is no failure, and answers nothing.
    const piece = laterPiece(() =>
      file().catch((error: unknown) => {
        if (!fire('vite:preloadError', null).defaultPrevented) throw error;
        return undefined as never;
      }),
    );
    await expect(piece.load()).rejects.toThrow('no Wi-Fi');
    await vi.advanceTimersByTimeAsync(2000);
    expect(piece.now()).toEqual({ there: true });
    expect(seen).toMatchObject({ reloads: 0, said: 0 });
  });

  it('without the tab’s storage it is never opened again by itself (it could go round), it says so at once', () => {
    const { seen, fire } = stand('/pair', new Map(), false);
    fire('error', element('SCRIPT'));
    expect(seen.reloads).toBe(0);
    expect(seen.said).toBe(1);
  });

  it('says what happened and what to do, in typographic apostrophes', () => {
    expect(DID_NOT_LOAD).toBe(
      'This page didn’t load. Check this device is on the same Wi-Fi as the computer running Drashti, then try again.',
    );
    expect(DID_NOT_LOAD).not.toContain("'");
  });
});
