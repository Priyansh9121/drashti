import { beforeEach, expect, it, vi } from 'vitest';
import type { ImportProgress, ImportResult, ImportRunSummary } from '../../../../shared/library/import';
import { emptyTotals } from '../../../../shared/library/import';
import { useOperatorWork30 } from '../../operator/start/operator-work';
import { importFromButton31, importPaths, useImports, watchImports } from './import-store';

/*
 * The Import button fills with the true count of its own import's files (alpha.31, the owner's pictures: a button that
 * becomes its progress). Placeholder names only.
 */
let say: (progress: ImportProgress) => void = () => undefined;
let answers: ((result: ImportResult) => void)[] = [];
const run = (id: string): ImportRunSummary => ({
  id,
  startedAt: '2026-12-23T00:00:00Z',
  finishedAt: '2026-12-23T00:00:01Z',
  status: 'done',
  paths: ['/placeholder'],
  totals: { ...emptyTotals(), files: 4, imported: 4 },
  message: null,
});
const progress = (runId: string, phase: ImportProgress['phase'], done = 0, total = 0): void =>
  say({ runId, phase, done, total, current: null });
const button = (scope = 'library-import') => useOperatorWork30.getState().entries[scope];

vi.stubGlobal('window', {
  drashti: {
    library: {
      onImportProgress: (listener: typeof say) => (say = listener),
      onAutomaticImportNotice: () => undefined,
      takeAutomaticImportNotices: () => Promise.resolve([]),
      importPaths: () => new Promise<ImportResult>((resolve) => answers.push(resolve)),
      getImportReport: (id: string) => Promise.resolve({ ...run(id), items: [] }),
    },
  },
});

beforeEach(() => {
  answers = [];
  useImports.setState({ runs: {}, finished: null });
  useOperatorWork30.setState({ entries: {} });
  watchImports();
});

it('runs its light until the files are counted, then fills file by file, and is done', async () => {
  const importing = importFromButton31('library-import', ['/placeholder'], null);
  expect(button()).toMatchObject({ state: 'busy' });
  progress('a', 'queued');
  progress('a', 'scanning');
  expect(button()?.progress).toBeUndefined();
  progress('a', 'importing', 0, 4);
  expect(button()?.progress).toBe(0);
  progress('a', 'importing', 3, 4);
  expect(button()?.progress).toBe(0.75);
  progress('a', 'finished', 4, 4);
  expect(button()).toMatchObject({ state: 'busy', progress: 1 });
  answers[0]?.({ ok: true, run: run('a') });
  await importing;
  expect(button()).toMatchObject({ state: 'done', progress: 1 });
});

it('keeps the light for one file: nought of one says nothing, and a bar that stands still looks stuck', () => {
  void importFromButton31('library-import', ['/placeholder/one.txt'], null);
  progress('one', 'queued');
  progress('one', 'importing', 0, 1);
  expect(button()).toMatchObject({ state: 'busy' });
  expect(button()?.progress).toBeUndefined();
  progress('one', 'finished', 1, 1);
  answers[0]?.({ ok: false, message: 'Placeholder.' });
});

it('two imports at once each fill their own button, and what came in by a drop fills none', async () => {
  void importFromButton31('library-import', ['/placeholder'], null);
  void importPaths(['/placeholder dropped'], undefined, null);
  void importFromButton31('audio-import', ['/placeholder sounds'], null);
  for (const id of ['a', 'dropped', 'b']) progress(id, 'queued');
  // Said again while it waits for the screens: still the same run.
  progress('b', 'queued');
  progress('a', 'importing', 1, 4);
  progress('dropped', 'importing', 3, 4);
  progress('b', 'importing', 1, 2);
  expect(button()?.progress).toBe(0.25);
  expect(button('audio-import')?.progress).toBe(0.5);
  for (const answer of answers) answer({ ok: false, message: 'Placeholder.' });
  await vi.waitFor(() => expect(button('audio-import')?.state).toBe('idle'));
});

it('an import refused before it began leaves nothing for the next run to fill', async () => {
  const refused = importFromButton31('library-import', ['relative'], null);
  answers[0]?.({ ok: false, message: 'Import needs full file paths.' });
  await refused;
  expect(button()?.state).toBe('idle');
  void importFromButton31('audio-import', ['/placeholder'], null);
  progress('next', 'queued');
  progress('next', 'importing', 1, 2);
  expect(button('audio-import')?.progress).toBe(0.5);
  expect(button()?.progress).toBeUndefined();
});
