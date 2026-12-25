import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { chooseView, expectView } from '../helpers/seeing/playlist-view';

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
    await first.click();
    await expectView(open, 'list');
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
    await chooseView(open, 'grid');
    await second.click();
    await expectView(open, 'list');
    await chooseView(open, 'cards');
    for (let i = 0; i < 2; i++) {
      await first.click();
      await expectView(open, 'grid');
      await second.click();
      await expectView(open, 'cards');
    }
    expect(await live()).toEqual(originalLive);
    expect(await order()).toEqual(originalOrder);
    await open.getByTestId('playlist-close').click();
    await first.click();
    await expectView(open, 'grid');
    await second.click();
    await expectView(open, 'cards');
  } finally {
    await app.close();
  }
});
