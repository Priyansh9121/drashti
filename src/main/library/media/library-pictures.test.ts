import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  emptyTotals,
  type ImportItemReport,
  type ImportResult,
  type ImportRunSummary,
  NO_COUNTS,
} from '../../../shared/library/import';
import { LibraryPictures } from './library-pictures';

const run = { id: 'run', status: 'done', totals: emptyTotals() } as unknown as ImportRunSummary;
const item = (over: Partial<ImportItemReport> = {}): ImportItemReport => ({
  id: 'item',
  sourcePath: '/x',
  format: 'media',
  outcome: 'imported',
  name: 'x',
  target: { kind: 'media', id: 'media-1' },
  counts: NO_COUNTS,
  message: null,
  issues: [],
  ...over,
});
const FULL =
  'Not enough free space on the drive to copy QR code.png (12 KB). Drashti keeps 2 GB free for the show.';
const full = item({
  outcome: 'failed',
  target: null,
  issues: [{ severity: 'error', code: 'no-space', message: FULL, fix: null }],
});

let items: ImportItemReport[] = [];
const start = vi.fn((_file: string, _signal?: AbortSignal): Promise<ImportResult> =>
  Promise.resolve({ ok: true, run }),
);
const turn = vi.fn((): Promise<void> | null => null);
const takeBack = vi.fn((_mediaId: string) => undefined);
const log = vi.fn((_message: string) => undefined);
const pictures = new LibraryPictures({
  start,
  report: () => ({ items }),
  isVideo: (id) => id === 'video-1',
  turn,
  takeBack,
  log,
});
const bytes = new Uint8Array([1, 2, 3]);

beforeEach(() => {
  items = [item()];
  vi.clearAllMocks();
});

it('keeps one Drashti made through an import of a temporary file of that name, which then goes', async () => {
  let file = '';
  start.mockImplementationOnce(async (path) => {
    file = path;
    expect([...(await readFile(path))]).toEqual([1, 2, 3]);
    return { ok: true, run };
  });
  await expect(pictures.keep(bytes, 'QR code.png', 'drashti-qr-')).resolves.toEqual({
    ok: true,
    mediaId: 'media-1',
  });
  expect([basename(file), basename(dirname(file)).slice(0, 11)]).toEqual(['QR code.png', 'drashti-qr-']);
  expect(existsSync(dirname(file))).toBe(false);
});

it('says the import’s own reason: a full disk, an import that never ran, a folder that cannot be written', async () => {
  items = [full];
  await expect(pictures.keep(bytes, 'QR code.png', 'drashti-qr-')).resolves.toEqual({
    ok: false,
    message: FULL,
  });
  start.mockResolvedValueOnce({ ok: false, message: 'Drashti is quitting.' });
  await expect(pictures.keep(bytes, 'QR code.png', 'drashti-qr-')).resolves.toEqual({
    ok: false,
    message: 'Drashti is quitting.',
  });
  await expect(pictures.keep(bytes, 'no such folder/QR code.png', 'drashti-qr-')).resolves.toEqual({
    ok: false,
    message: expect.stringMatching(/^The picture could not be kept\. A file went away/u) as string,
  });
  expect(log).toHaveBeenCalledWith('Library: a picture Drashti made could not be kept (ENOENT)');
});

it('does not ask to choose another of a picture nobody chose: its import was stopped', async () => {
  items = [];
  await expect(pictures.keep(bytes, 'QR code.png', 'drashti-qr-')).resolves.toEqual({
    ok: false,
    message: 'The picture was not kept: its import was stopped. Try again.',
  });
  await expect(pictures.take('/a.png')).resolves.toMatchObject({
    message: 'Drashti couldn’t add that file. Choose another.',
  });
});

it('gives a chosen file’s own words, a video cut short among them', async () => {
  items = [full];
  await expect(pictures.take('/a.png')).resolves.toEqual({ ok: false, message: FULL });
  const cut = { severity: 'warning', code: 'not-whole', message: 'It stops part-way.', fix: null } as const;
  items = [item({ target: { kind: 'media', id: 'video-1' }, issues: [cut] })];
  await expect(pictures.take('/a.mp4')).resolves.toEqual({ ok: false, message: 'It stops part-way.' });
  items = [item({ issues: [cut] })];
  await expect(pictures.take('/a.png')).resolves.toEqual({ ok: true, mediaId: 'media-1' });
});

it('let go while it is imported: a new one leaves the library again, one that was there before stays', async () => {
  for (const [outcome, times] of [
    ['imported', 1],
    ['skipped', 0],
  ] as const) {
    takeBack.mockClear();
    items = [item({ outcome })];
    const wish = new AbortController();
    start.mockImplementationOnce((_file, signal) => {
      expect(signal).toBe(wish.signal);
      wish.abort();
      return Promise.resolve({ ok: true, run });
    });
    await expect(pictures.keep(bytes, 'Felt.jpg', 'drashti-background-', wish.signal)).resolves.toMatchObject(
      {
        ok: false,
      },
    );
    expect(takeBack, outcome).toHaveBeenCalledTimes(times);
  }
});

it('taken back while the library is held, waits its turn: the write never waits in Main', async () => {
  const wish = new AbortController();
  start.mockImplementationOnce(() => {
    wish.abort();
    return Promise.resolve({ ok: true, run });
  });
  let free: () => void = () => undefined;
  turn.mockReturnValueOnce(new Promise<void>((go) => (free = go)));
  const kept = pictures.keep(bytes, 'Felt.jpg', 'drashti-background-', wish.signal);
  await vi.waitFor(() => expect(turn).toHaveBeenCalledOnce());
  expect(takeBack).not.toHaveBeenCalled();
  free();
  await expect(kept).resolves.toMatchObject({ ok: false });
  expect(takeBack).toHaveBeenCalledExactlyOnceWith('media-1');
});
