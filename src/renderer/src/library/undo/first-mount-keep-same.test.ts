import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PresentationDoc } from '../../../../shared/library/library';
import type * as KeepSame from './keep-same';
import { selectPresentation, useLibrary } from '../list/library-store';

/*
 * The first mount of a presentation's rows takes no part of keepSame (alpha.27 R01, reports/n-a27-firstmount.md §1):
 * responsive-ui's keepSame runs when the presentation shown is read again, never when another is opened. So the
 * first-mount A/B (tests/e2e/playlists/row-mount-ab.spec.ts) switches only the row (today's shell against alpha.25's row), and
 * keepSame "off" would change nothing it times. keep-same.ts itself is not touched here. Placeholder content only.
 */

const kept = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock('./keep-same', async (importOriginal) => {
  const actual = await importOriginal<typeof KeepSame>();
  return {
    ...actual,
    keepSame: <T>(prev: T, next: T): T => {
      kept.calls.push((next as { id?: string }).id ?? '(no id)');
      return actual.keepSame(prev, next);
    },
  };
});

const ROWS = { long: 241, short: 17 } as const;

/** What the library sends for a presentation: a new object at every read, as over IPC. */
function read(id: keyof typeof ROWS): PresentationDoc {
  return {
    id,
    name: `Placeholder ${id} kirtan`,
    groups: [
      {
        id: `${id}-group`,
        slides: Array.from({ length: ROWS[id] }, (_, i) => ({
          id: `${id}-${String(i)}`,
          text: 'Placeholder words',
        })),
      },
    ],
  } as unknown as PresentationDoc;
}

const shown = () => useLibrary.getState().doc;

beforeEach(() => {
  kept.calls.length = 0;
  vi.stubGlobal('window', {
    drashti: { library: { getPresentation: (id: keyof typeof ROWS) => Promise.resolve(read(id)) } },
  });
  useLibrary.setState({
    selectedId: null,
    doc: null,
    marked: [],
    anchorId: null,
    item: null,
    nothingChosen: false,
    unreadId: null,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('keepSame on the first mount of a presentation’s rows', () => {
  it('does not run when a presentation is opened: the slides shown are the ones read', async () => {
    await selectPresentation('short');
    await selectPresentation('long');
    expect(kept.calls).toEqual([]);
    expect(shown()).toEqual(read('long'));
  });

  it('does not run in the A/B’s rounds: the long kirtan opened again and again, the short one between', async () => {
    const opened = new Set<PresentationDoc | null>();
    for (let round = 0; round < 3; round++) {
      await selectPresentation('short');
      await selectPresentation('long');
      opened.add(shown());
    }
    expect(kept.calls).toEqual([]);
    // Each open draws from a new object, as at a first mount: nothing is kept from the last time.
    expect(opened.size).toBe(3);
  });

  it('runs only when the presentation shown is read again (so the check above is a real one)', async () => {
    await selectPresentation('long');
    const first = shown();
    await selectPresentation('long');
    expect(kept.calls).toEqual(['long']);
    expect(shown()).toBe(first);
  });
});
