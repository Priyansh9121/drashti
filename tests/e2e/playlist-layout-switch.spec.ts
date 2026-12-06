import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';

test('direct playlist switches restore each saved view without carrying or overwriting another playlist choice', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const ids = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const doc = await d.library.newFromWords(
        'Placeholder layout switch',
        'Placeholder first\n\nPlaceholder second',
      );
      if (!doc.ok) throw new Error(doc.message);
      const ids: string[] = [];
      for (const name of ['Placeholder view one', 'Placeholder view two']) {
        const made = await d.playlists.create(name, null, false);
        if (!made.ok || !made.ids[0]) throw new Error('No playlist');
        const added = await d.playlists.addItems(made.ids[0], null, [
          { kind: 'presentation', presentationId: doc.id },
        ]);
        if (!added.ok) throw new Error(added.message);
        ids.push(made.ids[0]);
      }
      return ids;
    });
    const first = win.getByTestId('playlist-node').filter({ hasText: 'Placeholder view one' });
    const second = win.getByTestId('playlist-node').filter({ hasText: 'Placeholder view two' });
    const open = win.getByTestId('open-playlist');
    const view = open.getByLabel('Playlist layout', { exact: true });
    await first.click();
    await expect(view).toHaveValue('list');
    await open.getByTestId('slide-thumb').first().click();
    const live = () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.live);
    const originalLive = await live();
    const order = () =>
      win.evaluate(
        async (ids) => Promise.all(ids.map((id) => (globalThis as PageGlobals).drashti.playlists.items(id))),
        ids,
      );
    const originalOrder = await order();
    await view.selectOption('grid');
    await second.click();
    await expect(view).toHaveValue('list');
    await view.selectOption('cards');
    for (let i = 0; i < 2; i++) {
      await first.click();
      await expect(view).toHaveValue('grid');
      await second.click();
      await expect(view).toHaveValue('cards');
    }
    expect(await live()).toEqual(originalLive);
    expect(await order()).toEqual(originalOrder);
    await open.getByTestId('playlist-close').click();
    await first.click();
    await expect(view).toHaveValue('grid');
    await second.click();
    await expect(view).toHaveValue('cards');
  } finally {
    await app.close();
  }
});
