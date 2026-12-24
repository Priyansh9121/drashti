import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PresentationDoc } from '../../../shared/library';
import { useDocs, useWantDocs, wantDocs } from './docs-store';

/*
 * F2 (alpha.27; review3 docsdrop's optional gap, the lead's L21): useWantDocs holds its docs by the release wantDocs
 * gives back, as its effect's cleanup. So React lets them go when the list shows others or none, and StrictMode's check
 * of a new mount (the effect, its cleanup, the effect again) leaves them held once, not twice. The unit tests run in
 * Node, without a DOM to draw React into: its useEffect is stood in for by a runner that keeps an effect's cleanup for
 * its next run, the rest of React as it is (zustand's). The main process is a fake. Placeholder ids.
 */

const react = vi.hoisted(() => {
  let deps: readonly unknown[] | undefined;
  let run: (() => unknown) | null = null;
  let due = false;
  let cleanup: unknown;
  // React's test of an effect's dependencies: as many, each Object.is the one before.
  const same = (before: readonly unknown[], now: readonly unknown[]) =>
    before.length === now.length && now.every((dep, i) => Object.is(dep, before[i]));
  const cleanUp = () => {
    const was = cleanup;
    cleanup = undefined;
    if (typeof was === 'function') (was as () => void)();
  };
  return {
    useEffect: (effect: () => unknown, now?: readonly unknown[]) => {
      if (deps && now && same(deps, now)) return;
      deps = now;
      run = effect;
      due = true;
    },
    /** The commit's passive effect: the cleanup the last run gave, then this one. */
    commit: () => {
      if (!due || !run) return;
      due = false;
      cleanUp();
      cleanup = run();
    },
    /** StrictMode's check of a new mount: the effect's cleanup, then the effect again. */
    strict: () => {
      cleanUp();
      cleanup = run?.();
    },
    unmount: () => {
      cleanUp();
      deps = undefined;
      run = null;
    },
  };
});
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useEffect: react.useEffect,
}));

const deck = (id: string): PresentationDoc => ({
  id,
  name: `Placeholder ${id}`,
  width: 1920,
  height: 1080,
  groups: [],
  arrangements: [],
  selectedArrangementId: null,
  transition: null,
  loop: false,
  kirtan: null,
  source: null,
});

const fake = {
  library: {
    onChanged: () => () => undefined,
    getPresentation: (id: string) => Promise.resolve(deck(id)),
  },
  playlists: { onChanged: () => () => undefined },
};

/** Every read answered and shown (in the turn after the last answer's), and every release's sweep (a microtask) done. */
const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
};
const held = () => Object.keys(useDocs.getState().docs).sort();
// One render of a list showing these presentations' rows, which holds their docs.
const ListRender = ({ ids }: { ids: readonly string[] }) => {
  useWantDocs(ids);
};

/** The list showing these presentations' rows: drawn, then its commit. */
const show = (ids: readonly string[]) => {
  ListRender({ ids });
  react.commit();
};

beforeEach(() => {
  (globalThis as { window?: unknown }).window = { drashti: fake };
  react.unmount();
  useDocs.setState({ docs: {} });
});

describe('the rows’ docs are let go by useWantDocs’ cleanup (F2, L21)', () => {
  it('lets go of those the list no longer shows, and of all of them when it goes', async () => {
    show(['A', 'B']);
    await settle();
    expect(held()).toEqual(['A', 'B']);
    show(['C', 'B']);
    await settle();
    expect(held()).toEqual(['B', 'C']);
    react.unmount();
    await settle();
    expect(held()).toEqual([]);
  });

  it('holds them once through StrictMode’s check of a new mount', async () => {
    show(['A']);
    react.strict();
    await settle();
    expect(held()).toEqual(['A']);
    // Another list holds it too: the one going leaves it to that list, which then lets it go.
    const other = wantDocs(['A']);
    react.unmount();
    await settle();
    expect(held(), 'held by the other list').toEqual(['A']);
    other();
    await settle();
    expect(held()).toEqual([]);
  });
});
