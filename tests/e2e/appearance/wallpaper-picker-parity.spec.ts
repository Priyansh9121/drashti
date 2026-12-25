import { type Locator, expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import { helpOn } from '../helpers/help';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { makeTestImage } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * alpha.29, Pro Mode (RC14; design-zones/BUILD-SPEC.md §1b: "Nothing the alpha.28 panel does is lost", "A wallpaper
 * whose pictures are missing keeps alpha.28's mark and Find…"; QA24-WALLBLACK-1, bughunt S1-1). alpha.28's Wallpapers
 * panel was always in sight under the playlists; in the arrangements it is drawn only in the Wallpaper row's picker. So:
 * - the shut row marks the chosen wallpaper whose pictures are missing (its thumbnail never a silent black, nor quietly
 *   the next picture) and says so after its unchanged name, pointing at Find…;
 * - the open picker holds the panel's own tile marks and notice with Find…, whole in it at CI's 1024 × 645, and its ?;
 * - Help coming moves nothing in the picker (its ?'s room held), and Got it on its card leaves the picker open, as the
 *   panel stayed in sight.
 * A Gujarati wallpaper (its whole picture gone) and an English one (one of its two gone). Generated pictures only.
 */

const GU = 'ઠાકોરજી દર્શન';

/** A wallpaper's tile in the open picker. */
const tileOf = (picker: Locator, id: string) =>
  picker.locator(`[data-testid="wallpaper-tile"][data-wallpaper-id="${id}"]`);

/** What of `inner` lies outside `outer` (CSS px past each side, rounded), or [] when it is whole inside it. */
async function pastEdges(inner: Locator, outer: Locator): Promise<string[]> {
  const a = await inner.boundingBox();
  const b = await outer.boundingBox();
  if (!a || !b) return ['not drawn'];
  const out: string[] = [];
  if (a.x < b.x - 0.5) out.push(`left ${(b.x - a.x).toFixed(1)}`);
  if (a.y < b.y - 0.5) out.push(`top ${(b.y - a.y).toFixed(1)}`);
  if (a.x + a.width > b.x + b.width + 0.5) out.push(`right ${(a.x + a.width - b.x - b.width).toFixed(1)}`);
  if (a.y + a.height > b.y + b.height + 0.5)
    out.push(`bottom ${(a.y + a.height - b.y - b.height).toFixed(1)}`);
  return out;
}

/** Each line of the words in `el` that its own box cuts (none, when every word is drawn whole). */
const cutWords = (el: Locator) =>
  el.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const cut: string[] = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      if (!text.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      for (const r of range.getClientRects())
        if (
          r.left < box.left - 0.5 ||
          r.right > box.right + 0.5 ||
          r.top < box.top - 0.5 ||
          r.bottom > box.bottom + 0.5
        )
          cut.push(text.textContent);
    }
    return cut;
  });

test('the shut Wallpaper row marks a chosen wallpaper whose pictures are missing; its picker keeps alpha.28’s marks, notice with Find… and ? card, Help moving nothing (English and Gujarati, 1024 × 645)', async () => {
  test.setTimeout(180_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-wallpaper-parity-'));
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const [guId = '', oneId = '', twoId = ''] = await importAndGetIds(win, [
    await makeTestImage(win, join(dir, `${GU}.png`), { color: '#1e3a8a' }),
    await makeTestImage(win, join(dir, 'Placeholder one.png'), { color: '#14532d' }),
    await makeTestImage(win, join(dir, 'Placeholder two.png'), { color: '#581c87' }),
  ]);
  expect([guId, oneId, twoId]).not.toContain('');
  const [guWall, enWall] = await win.evaluate(
    async ({ gu, one, two }) => {
      const d = (globalThis as PageGlobals).drashti;
      const a = await d.wallpapers.add([gu], null);
      if (!a.ok) throw new Error(a.message);
      const b = await d.wallpapers.add([one], null);
      if (!b.ok) throw new Error(b.message);
      const c = await d.wallpapers.add([two], b.ids[0] ?? null);
      if (!c.ok) throw new Error(c.message);
      return [a.ids[0] ?? '', b.ids[0] ?? ''];
    },
    { gu: guId, one: oneId, two: twoId },
  );
  const choose = (id: string) =>
    win.evaluate(async (wallpaper) => {
      const chosen = await (globalThis as PageGlobals).drashti.wallpapers.choose(wallpaper);
      if (!chosen.ok) throw new Error(chosen.message);
    }, id);
  const removeMedia = (id: string) =>
    win.evaluate((media) => (globalThis as PageGlobals).drashti.media.remove([media]), id);
  // Their names as the library keeps them (the wallpaper's from its picture's file name).
  const named = await win.evaluate(
    async (id) =>
      (await (globalThis as PageGlobals).drashti.wallpapers.view()).wallpapers
        .filter((w) => w.id === id)
        .map((w) => [w.name, w.pictures[0]?.name ?? ''] as const)[0] ?? (['', ''] as const),
    guWall,
  );
  const [guName, guFile] = named;
  expect(guName.normalize('NFC')).toBe(GU.normalize('NFC'));

  const slot = win.locator('[data-arrangement-slot="wallpaper"]');
  const main = win.getByTestId('wallpaper-button');
  const thumbnail = main.locator('.arrangement-wallpaper-thumbnail');
  const mark = win.getByTestId('wallpaper-row-missing');
  const picker = win.getByTestId('wallpaper-picker');

  // The Gujarati one chosen, its picture there: nothing said.
  await choose(guWall);
  await expect(main).toHaveAttribute('title', `Wallpaper: ${guName}`);
  await expect(thumbnail).toHaveAttribute('data-wallpaper-thumbnail', guId);
  await expect(mark).toHaveCount(0);
  await expect(main).not.toHaveAttribute('aria-describedby');

  // Its picture deleted from Media: the shut row says so, its name unchanged.
  expect(await removeMedia(guId)).toMatchObject({ ok: true });
  await expect(mark).toBeVisible();
  await expect(main).toHaveAttribute('data-missing', 'all');
  await expect(main).toHaveAccessibleName('Wallpaper F12');
  await expect(main).toHaveAccessibleDescription(
    `The wallpaper’s picture is missing: “${guFile}”. With nothing up, the screens show black. Find… is in Choose the wallpaper.`,
  );
  await expect(main).toHaveAttribute('title', `Wallpaper: ${guName}, its picture is missing`);
  // The mark over the whole thumbnail (no picture left to show), the thumbnail whole in the row.
  expect(await mark.boundingBox()).toEqual(await thumbnail.boundingBox());
  expect(await pastEdges(thumbnail, main)).toEqual([]);
  await settled(win);
  await expectNoSeriousA11yIssues(
    win,
    'the Wallpaper row marking a missing picture',
    '[data-arrangement-slot="wallpaper"]',
  );

  // The picker: the tile's words and the notice with Find…, every word whole in the picker at its narrowest.
  await win.getByTestId('wallpaper-choose').click();
  await expect(picker).toBeVisible();
  const notice = picker.getByTestId('wallpaper-missing-notice');
  await expect(notice).toContainText(`The wallpaper’s picture is missing: “${guFile}”.`);
  const find = notice.getByRole('button', { name: 'Find…' });
  await expect(find).toBeVisible();
  await expect(tileOf(picker, guWall).getByTestId('wallpaper-missing')).toHaveText('Picture missing');
  for (const [what, part] of [
    ['the notice', notice],
    ['Find…', find],
    ['the tile', tileOf(picker, guWall)],
  ] as const)
    expect(await pastEdges(part, picker), `${what} whole in the picker`).toEqual([]);
  expect(await cutWords(notice.locator('p')), 'the notice’s words whole').toEqual([]);
  expect(await cutWords(tileOf(picker, guWall).getByTestId('wallpaper-missing'))).toEqual([]);
  // The picker never covers its row (BUILD-SPEC §1b).
  const pickerBox = await picker.boundingBox();
  const slotBox = await slot.boundingBox();
  expect((pickerBox?.y ?? 0) + (pickerBox?.height ?? 0)).toBeLessThanOrEqual((slotBox?.y ?? 0) + 0.5);
  await settled(win);
  await expectNoSeriousA11yIssues(
    win,
    'the picker with a missing wallpaper',
    '[data-testid="wallpaper-picker"]',
  );

  // Help on: the ? at the hint line's end, nothing in the picker moved; its card's Got it leaves the picker open.
  const head = picker.locator('[data-strip]').first();
  const hint = picker.locator('.wallpaper-picker-hint');
  const before = [await head.boundingBox(), await hint.boundingBox(), await picker.boundingBox()];
  await helpOn(win);
  const ask = picker.getByTestId('what-is-this-wallpapers');
  await expect(ask).toBeVisible();
  expect([await head.boundingBox(), await hint.boundingBox(), await picker.boundingBox()]).toEqual(before);
  await ask.click();
  const card = win.getByTestId('what-is-this');
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Got it' }).click();
  await expect(card).toHaveCount(0);
  await expect(picker).toBeVisible();
  await win.getByTestId('help-toggle').dispatchEvent('click');
  await expect(win.locator('[data-what-is-this]')).toHaveCount(0);
  expect([await head.boundingBox(), await hint.boundingBox(), await picker.boundingBox()]).toEqual(before);

  // Find… (the folder answered here by the test): the picture back, nothing said in the row or the picker.
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
  }, dir);
  await find.click();
  await expect(mark).toHaveCount(0, { timeout: 30_000 });
  await expect(notice).toHaveCount(0);
  await expect(main).not.toHaveAttribute('data-missing');
  await expect(picker).toBeVisible();

  // The English one of two pictures, one gone: the other shows in the row with the mark in its corner; in the picker,
  // the tile's mark and its count in two corners, never one over the other.
  await choose(enWall);
  expect(await removeMedia(oneId)).toMatchObject({ ok: true });
  await expect(main).toHaveAttribute('data-missing', 'some');
  await expect(thumbnail).toHaveAttribute('data-wallpaper-thumbnail', twoId);
  await expect(main).toHaveAccessibleDescription(
    'One of the wallpaper’s pictures is missing: “Placeholder one.png”. The others go round on the screens. Find… is in Choose the wallpaper.',
  );
  const thumbBox = await thumbnail.boundingBox();
  const markBox = await mark.boundingBox();
  expect(markBox?.width).toBe(12);
  expect((markBox?.x ?? 0) + (markBox?.width ?? 0)).toBeCloseTo(
    (thumbBox?.x ?? 0) + (thumbBox?.width ?? 0),
    0,
  );
  expect((markBox?.y ?? 0) + (markBox?.height ?? 0)).toBeCloseTo(
    (thumbBox?.y ?? 0) + (thumbBox?.height ?? 0),
    0,
  );
  const enTile = tileOf(picker, enWall);
  await expect(enTile.getByTestId('wallpaper-some-missing')).toHaveText('1');
  await expect(enTile.getByTestId('wallpaper-count')).toHaveText('2 pictures');
  const [someBox, countBox] = [
    await enTile.getByTestId('wallpaper-some-missing').boundingBox(),
    await enTile.getByTestId('wallpaper-count').boundingBox(),
  ];
  const apart =
    !someBox ||
    !countBox ||
    someBox.y + someBox.height <= countBox.y + 0.5 ||
    countBox.y + countBox.height <= someBox.y + 0.5 ||
    someBox.x + someBox.width <= countBox.x + 0.5 ||
    countBox.x + countBox.width <= someBox.x + 0.5;
  expect(apart, 'the tile’s mark and count apart').toBe(true);
  await expect(picker.getByTestId('wallpaper-missing-notice')).toContainText(
    'One of the wallpaper’s pictures is missing: “Placeholder one.png”.',
  );
  await settled(win);
  await expectNoSeriousA11yIssues(
    win,
    'the picker with one of two pictures missing',
    '[data-testid="wallpaper-picker"]',
  );
  await app.close();
});
