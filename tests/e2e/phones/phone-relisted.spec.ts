import { expect, test } from '@playwright/test';
import { device, networkOn, NETWORK_ENV, pairByQr, pairingCode } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { addPhoneDeck, DECK } from '../helpers/shows/phone-deck';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * A phone's copy of a presentation taken out of every playlist, changed, then put back (alpha.27 P13; libreread's S2,
 * from review3). While it is in no playlist and not live a phone may not read it, so the hint of its change cannot name
 * it: it names none (network-service.ts hint()), and the phone lets go of every copy it has. Back in the playlist, its
 * rows show it as it is now. A hint naming only the ids a phone may read (here none) would leave the phone its old copy,
 * and the rows its old pages. network-service.test.ts runs this sequence on the service; this runs it on a phone, end
 * to end. Pro Mode, a generated PDF only; codes and tokens made at run time.
 */

test('a PDF taken out of the playlist, a page taken off it and put back: the phone’s rows show it as it is now (S2)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const show = await setUpPlaceholderShow(win);
  const deck = await addPhoneDeck(win, show.playlistId);
  const { base } = await networkOn(win);
  const code = await pairingCode(win, 'remote', 'Placeholder phone');
  const phone = await device('chromium');
  const p = phone.page;
  try {
    await pairByQr(p, base, code, '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    await p.getByTestId('remote-tab-playlist').click();
    await expect(p.getByTestId('remote-playlist')).toHaveValue(show.playlistId);
    const pages = p.getByTestId('remote-items').getByTestId('remote-row').filter({ hasText: DECK });
    // The phone has read the PDF and keeps its copy: a row for each of its pages.
    await expect(pages).toHaveCount(deck.pages);

    // Out of every playlist (it is in this one alone): its rows go from the phone.
    const removed = await win.evaluate(
      (ids) => (globalThis as PageGlobals).drashti.playlists.removeItems(ids),
      [deck.itemId],
    );
    expect(removed).toMatchObject({ ok: true });
    await expect(pages).toHaveCount(0);

    // Its last page taken off. The change's hint goes out as the save returns (slides-ipc.ts), the PDF in no playlist.
    const left = await win.evaluate(async (id) => {
      const d = (globalThis as PageGlobals).drashti;
      const opened = await d.library.slidesForEdit(id);
      if (!opened.ok) throw new Error(opened.message);
      const group = opened.doc.groups[0];
      if (!group || group.slides.length < 2) throw new Error('The PDF has too few pages.');
      group.slides.pop();
      const saved = await d.library.saveSlides(id, opened.doc, opened.stamp);
      if (!saved.ok) throw new Error(saved.message);
      return group.slides.length;
    }, deck.deckId);
    expect(left).toBe(deck.pages - 1);

    // Back in the playlist: the phone reads it again, as it is now, never its old copy's pages.
    const added = await win.evaluate(
      ({ playlistId, deckId }) =>
        (globalThis as PageGlobals).drashti.playlists.addItems(playlistId, null, [
          { kind: 'presentation', presentationId: deckId },
        ]),
      { playlistId: show.playlistId, deckId: deck.deckId },
    );
    expect(added).toMatchObject({ ok: true });
    await expect(pages.first()).toBeVisible();
    await expect(pages).toHaveCount(deck.pages - 1);
    await expect(pages.filter({ hasText: `${DECK}_${String(deck.pages)}` })).toHaveCount(0);
  } finally {
    await phone.close();
  }
  await app.close();
});
