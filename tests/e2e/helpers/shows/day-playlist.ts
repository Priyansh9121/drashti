import { expect, type Page } from '@playwright/test';
import type { PageGlobals } from '../helpers';

/**
 * Simple Mode's playlist for the day ("Sabha, <date>"), open in its middle and empty. Since alpha.33 Simple Mode makes it
 * only with the first thing added: a placeholder header here, taken out again. Its id.
 */
export async function simpleDayPlaylist(win: Page): Promise<string> {
  const id = await win.evaluate(async () => {
    const { playlists } = (globalThis as PageGlobals).drashti;
    const made = await playlists.startWith([{ kind: 'header', label: 'Placeholder first' }]);
    if (!made.ok) throw new Error(made.message);
    const out = await playlists.removeItems(made.ids);
    if (!out.ok) throw new Error(out.message);
    return made.playlistId;
  });
  await win.getByTestId('column-left').locator(`[data-testid="playlist-node"][data-node-id="${id}"]`).click();
  await expect(win.getByTestId('playlist-title')).toHaveText(/^Sabha, /u);
  return id;
}
