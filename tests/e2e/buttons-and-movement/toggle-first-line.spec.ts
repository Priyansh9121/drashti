import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  OWN_APPEARANCE,
  operatorPage,
  operatorReady,
  sizeSlideEditor,
  slideEditorWindow,
} from '../helpers/helpers';

/*
 * A switch (ui/buttons/Toggle.tsx) on the middle of its words' first line, its words from the left (alpha.27, ui-dialogs11; seen
 * by ui-editor12). A switch is a button, and a button centres its words: where they wrapped, the words were centred
 * and the track sat between their two lines. The slide editor's Inspector at 1024 × 645, a text box chosen: “On every
 * screen, whatever its languages” takes two lines there, and “Shrink the words to fit the box” one, which sits as it
 * always did.
 */

/** A switch's track and its words' lines: their middles down the window, and where each line starts. */
const switchLines = (toggle: Locator) =>
  toggle.evaluate((node) => {
    const track = node.querySelector('[data-toggle-track], [data-switch-face]')?.getBoundingClientRect();
    const words = node.querySelector(':scope > span:not([data-toggle-track], [data-switch-face])');
    if (!track || !words) throw new Error('A switch with its words is missing');
    const range = document.createRange();
    range.selectNodeContents(words);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0.5);
    const lines = new Map<number, DOMRect>();
    for (const r of rects) {
      const at = Math.round(r.top);
      const seen = lines.get(at);
      if (!seen || r.left < seen.left) lines.set(at, r);
    }
    const ordered = [...lines.values()].sort((a, b) => a.top - b.top);
    const first = ordered[0];
    if (!first) throw new Error('Its words have no lines');
    return {
      track: track.top + track.height / 2,
      firstLine: first.top + first.height / 2,
      lines: ordered.length,
      fromLeft: ordered.map((r) => r.left - words.getBoundingClientRect().left),
    };
  });

test('a switch on its words’ first line and its words from the left, one line or two (the slide editor’s Inspector, 1024 × 645)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(
      mkdtempSync(join(tmpdir(), 'drashti-toggle-first-line-')),
      'Placeholder Switch Kirtan.txt',
    );
    writeFileSync(file, '[Verse]\nPlaceholder switch line one\nPlaceholder switch line two\n');
    await importAndGetIds(win, [file]);
    await openLibrary(win);
    await win
      .getByTestId('presentation-list')
      .getByRole('button', { name: /^Placeholder Switch Kirtan/u })
      .click();
    await win.getByTestId('edit-slides').click();
    const { ed, editor } = await slideEditorWindow(app);
    await sizeSlideEditor(app, ed, { width: 1024, height: 645 });
    await editor.getByTestId('editor-slide').locator('[data-element]').first().click();
    await expect(editor.getByTestId('editor-status')).toContainText('Text box');
    const everyScreen = editor.getByTestId('field-every-screen');
    // Folded behind its button in a small window: opened, and kept open beside the slide (as ui-editor12 saw it).
    const opener = editor.getByRole('button', { name: 'Settings of what is chosen', exact: true });
    await expect(everyScreen.or(opener).first()).toBeVisible();
    if (await opener.isVisible()) {
      await opener.click();
      await editor.getByRole('button', { name: 'Keep it open' }).click();
    }
    await everyScreen.scrollIntoViewIfNeeded();
    await expect(everyScreen).toBeVisible();
    await ed.evaluate(() => document.fonts.ready.then(() => undefined));

    const two = await switchLines(everyScreen);
    const one = await switchLines(editor.getByTestId('field-shrink'));
    expect(two.lines, 'On every screen…’s words take two lines here').toBeGreaterThan(1);
    expect(one.lines, 'Shrink the words…’s one').toBe(1);
    for (const [what, s] of [
      ['On every screen, whatever its languages', two],
      ['Shrink the words to fit the box', one],
    ] as const) {
      expect(
        Math.abs(s.track - s.firstLine),
        `${what}: the track on its words’ first line`,
      ).toBeLessThanOrEqual(0.5);
      for (const left of s.fromLeft)
        expect(Math.abs(left), `${what}: each line of its words from the left`).toBeLessThanOrEqual(0.5);
    }
  } finally {
    await app.close();
  }
});
