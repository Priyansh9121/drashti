import { afterEach, expect, it, vi } from 'vitest';
import type { ManualRead } from '../../../shared/help/manual';
import { chapterIndex, readManual, useManual } from './manual-store';

const read = vi.fn<() => Promise<ManualRead>>();
vi.stubGlobal('window', { drashti: { manual: { read } } });
afterEach(() => {
  read.mockReset();
});

it('asks Main for the manual once, for its window, every ? and Report a Problem, and again only if it was not there', async () => {
  read.mockResolvedValueOnce({ ok: false, message: 'Not there' });
  expect(await readManual()).toEqual({ ok: false, message: 'Not there' });
  expect(useManual.getState().text).toBeNull();
  read.mockRejectedValueOnce(new Error('Gone'));
  await expect(readManual()).rejects.toThrow('Gone');
  read.mockResolvedValue({
    ok: true,
    chapters: [{ id: 'start', text: '# Start\n\nPlaceholder' }],
    sizes: {},
  });
  await Promise.all([readManual(), readManual()]);
  await readManual();
  expect(read).toHaveBeenCalledTimes(3);
  // Its window opens with the words there.
  expect(useManual.getState().text?.chapters).toHaveLength(1);
});

it('goes through a chapter for the search by itself, and once: all twenty in one go held the window 0.17 s', () => {
  const start = chapterIndex('start', '# Start\n\nPlaceholder words');
  expect(start.passages.map((p) => p.text)).toEqual(['Start', 'Placeholder words']);
  expect(chapterIndex('start', 'Asked for again')).toBe(start);
  expect(chapterIndex('library', '# Library').passages).toHaveLength(1);
});
