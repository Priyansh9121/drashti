import { beforeEach, expect, it, vi } from 'vitest';
import type { ImportItemReport, ImportResult } from '../../../../shared/library/import';
import { emptyTotals } from '../../../../shared/library/import';
import type { NewItem } from '../../../../shared/playlists/playlists';
import { burst31 } from '../../motion/showpieces/burst';
import { flyToPlaylist31, flyToRows31, type TakeOff31, useFlights31 } from '../../motion/cards/fly';
import { importPaths } from './import-store';

/*
 * One showpiece for one import (alpha.31, seen in its films: confetti fell over the pictures flying into their playlist):
 * what flies has no confetti, what comes in without flying has. Placeholder names only.
 */
vi.mock('../../motion/showpieces/burst', () => ({ burst31: vi.fn() }));
vi.mock('../../motion/showpieces/showpiece', () => ({ showpiece31: () => true, flourish31: () => true }));

const box = { left: 0, top: 0, right: 200, bottom: 400, width: 200, height: 400 };
/** As much of a window as a flight asks for: one place, seen whole, for the list, its rows and their pictures. */
const place: object = {
  closest: () => null,
  getBoundingClientRect: () => box,
  querySelector: () => place,
  setAttribute: () => undefined,
};
const frames: (() => void)[] = [];
const file = '/placeholder/song.txt';
const item: ImportItemReport = {
  id: 'one',
  sourcePath: file,
  format: 'text',
  outcome: 'imported',
  name: 'Placeholder song',
  target: { kind: 'presentation', id: 'p' },
  counts: emptyTotals(),
  message: null,
  issues: [],
};
const run = {
  id: 'r',
  startedAt: '2026-12-23T00:00:00Z',
  finishedAt: '2026-12-23T00:00:01Z',
  status: 'done' as const,
  paths: [file],
  totals: { ...emptyTotals(), files: 1, imported: 1 },
  message: null,
};
vi.stubGlobal('document', { querySelector: () => place });
vi.stubGlobal('CSS', { escape: (id: string) => id });
vi.stubGlobal('requestAnimationFrame', (draw: () => void) => frames.push(draw));
vi.stubGlobal('window', {
  drashti: {
    library: {
      importPaths: (): Promise<ImportResult> => Promise.resolve({ ok: true, run }),
      getImportReport: () => Promise.resolve({ ...run, items: [item] }),
    },
  },
});
const press = (): TakeOff31 => ({ x: 600, y: 40, on: null, at: performance.now() });
const bring = (to: ((items: NewItem[]) => void) | null) =>
  importPaths(
    [file],
    undefined,
    to &&
      ((items) => {
        to(items);
        return Promise.resolve();
      }),
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  frames.length = 0;
  vi.mocked(burst31).mockClear();
  useFlights31.setState({ flights: [] });
});

it('what flies into its playlist’s row has no confetti over it', async () => {
  await bring((items) => flyToPlaylist31(press(), ['P'], items));
  expect(useFlights31.getState().flights).toHaveLength(1);
  expect(burst31).not.toHaveBeenCalled();
});

it('nor what leaves with the next frame, onto the new row, or has landed before the playlist was read again', async () => {
  await bring((items) => flyToRows31(press(), items, ['i']));
  expect(useFlights31.getState().flights).toHaveLength(0);
  expect(burst31).not.toHaveBeenCalled();
  for (const draw of frames) draw();
  expect(useFlights31.getState().flights).toHaveLength(1);
  await bring((items) => {
    flyToPlaylist31(press(), ['P'], items);
    useFlights31.setState({ flights: [] });
  });
  expect(burst31).not.toHaveBeenCalled();
});

it('what comes in without flying has its confetti: into the library alone, or dropped on a playlist', async () => {
  await bring(null);
  await bring((items) => flyToPlaylist31(null, ['P'], items));
  expect(vi.mocked(burst31).mock.calls).toEqual([
    ['confetti', 'main'],
    ['confetti', 'main'],
  ]);
});
