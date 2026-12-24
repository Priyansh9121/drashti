import { afterEach, expect, it, vi } from 'vitest';
import type { ManualRead } from '../../../shared/manual';
import { manualIndex, readManual, useManual } from './manual-store';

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
  // Its window opens with the words there, and the search goes through them once.
  const text = useManual.getState().text;
  if (!text) throw new Error('The manual was not kept.');
  expect(text.chapters).toHaveLength(1);
  expect(manualIndex(text)).toBe(manualIndex(text));
});
