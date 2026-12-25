import { expect, it, vi } from 'vitest';
import type { GuideId } from '../../../shared/help/guides';
import { readGuides, useGuides } from './guides-store';

it('each guide is read from the files once, however often the guides are opened; one that failed is asked for again', async () => {
  let missing: GuideId | null = 'presenter';
  const read = vi.fn((id: GuideId) =>
    Promise.resolve(
      id === missing
        ? { ok: false, message: 'Missing' }
        : { ok: true, text: `# Placeholder ${id}`, sizes: {} },
    ),
  );
  const list = vi.fn(() =>
    Promise.resolve([
      { id: 'operator', tab: 'Operator' },
      { id: 'presenter', tab: 'Presenter' },
    ]),
  );
  vi.stubGlobal('window', { drashti: { guides: { list, read } } });
  await readGuides();
  expect(useGuides.getState().texts.presenter).toMatchObject({ ok: false });
  missing = null;
  await readGuides();
  await readGuides();
  expect(read.mock.calls.map(([id]) => id)).toEqual(['operator', 'presenter', 'presenter']);
  expect(useGuides.getState().texts.presenter).toMatchObject({ ok: true });
});
