import { expect, type Page } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';

/** Asks Drashti for one video of several and waits until it stands in Media: the new video's id. */
export async function combinedVideo(
  win: Page,
  how: Parameters<PageGlobals['drashti']['media']['combineVideos']>[0],
): Promise<string> {
  const id = await win.evaluate(async (how) => {
    const asked = await (globalThis as PageGlobals).drashti.media.combineVideos(how);
    if (!asked.ok) throw new Error(asked.message);
    return asked.job?.id;
  }, how);
  let mediaId = '';
  await expect
    .poll(
      async () => {
        const list = await win.evaluate(() => (globalThis as PageGlobals).drashti.media.combineList());
        const job = list.find((one) => one.id === id);
        mediaId = job?.mediaId ?? '';
        return job?.state === 'done' ? 'done' : `${job?.state ?? 'gone'} ${job?.message ?? ''}`;
      },
      { timeout: 60_000 },
    )
    .toBe('done');
  return mediaId;
}
