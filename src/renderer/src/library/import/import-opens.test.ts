import { beforeEach, expect, it, vi } from 'vitest';
import type { ImportItemReport } from '../../../../shared/library/import';
import { emptyTotals } from '../../../../shared/library/import';
import { getCurrentEngineState } from '../../engine/engine-store';
import { useToday } from '../../operator/today/today-store';
import { usePlaylists } from '../../playlists/panel/playlist-store';
import { importPaths } from './import-store';
import { useLibrary } from '../list/library-store';

/*
 * One presentation brought in with nothing live and no playlist open is opened, as a finished New… is (alpha.31): it
 * came into the list, and the slides that were there before stayed open. Placeholder names only.
 */
vi.mock('../../engine/engine-store', async (real) => ({
  ...(await real<object>()),
  getCurrentEngineState: vi.fn(),
}));
vi.mock('../../motion/showpieces/burst', () => ({ burst31: vi.fn() }));

const nothingUp = {
  slide: null,
  background: null,
  pip: null,
  lowerThird: null,
  messages: [],
  audio: null,
  timer: null,
};
const itemOf = (id: string): ImportItemReport => ({
  id: `report-${id}`,
  sourcePath: `/placeholder/${id}.pptx`,
  format: 'pictures',
  outcome: 'imported',
  name: `Placeholder ${id}`,
  target: { kind: 'presentation', id },
  counts: emptyTotals(),
  message: null,
  issues: [],
});
/** Files brought into the library; `meanwhile` is what happens while they come in. */
const bring = async (ids: string[], meanwhile?: () => void) => {
  const run = {
    id: 'run',
    startedAt: '2026-12-24T00:00:00Z',
    finishedAt: '2026-12-24T00:00:01Z',
    status: 'done' as const,
    paths: ids.map((id) => itemOf(id).sourcePath),
    totals: { ...emptyTotals(), files: ids.length, imported: ids.length },
    message: null,
  };
  vi.stubGlobal('window', {
    drashti: {
      library: {
        importPaths: () => {
          meanwhile?.();
          return Promise.resolve({ ok: true, run });
        },
        getImportReport: () => Promise.resolve({ ...run, items: ids.map(itemOf) }),
        listPresentations: () => Promise.resolve(['old', ...ids].map((id) => ({ id, name: id }))),
        getPresentation: () => Promise.resolve(null),
      },
    },
  });
  await importPaths(run.paths, undefined, null);
};
const live = (layers: object) =>
  vi.mocked(getCurrentEngineState).mockReturnValue({
    layers: { ...nothingUp, ...layers },
  } as unknown as ReturnType<typeof getCurrentEngineState>);

beforeEach(() => {
  live({});
  usePlaylists.setState({ openId: null });
  useToday.setState({ shown: true });
  useLibrary.setState({ selectedId: 'old', marked: ['old'], nothingChosen: false });
});

it('opens the presentation that came in, over what was open and over Today', async () => {
  await bring(['new']);
  expect(useLibrary.getState()).toMatchObject({ selectedId: 'new', marked: ['new'] });
  expect(useToday.getState().shown).toBe(false);
});

it('opens it where nothing was chosen on purpose', async () => {
  useLibrary.setState({ selectedId: null, marked: [], nothingChosen: true });
  await bring(['new']);
  expect(useLibrary.getState()).toMatchObject({ selectedId: 'new', nothingChosen: false });
});

it.each<[string, string[], () => void, (() => void)?]>([
  ['a slide is live', ['new'], () => live({ slide: {} })],
  ['music plays', ['new'], () => live({ audio: {} })],
  ['a playlist is open', ['new'], () => usePlaylists.setState({ openId: 'playlist' })],
  ['several came in', ['new', 'newer'], () => undefined],
  [
    'something else was chosen meanwhile',
    ['new'],
    () => undefined,
    () => useLibrary.setState({ selectedId: 'other' }),
  ],
])('leaves the middle as it is where %s', async (_when, ids, set, meanwhile) => {
  set();
  await bring(ids, meanwhile);
  expect(useLibrary.getState().selectedId).toBe(meanwhile ? 'other' : 'old');
  expect(useToday.getState().shown).toBe(true);
});
