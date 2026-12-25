import { expect, test, type Locator } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { settled } from '../helpers/a11y';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { makeTestTone } from '../helpers/shows/test-media';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

for (const kind of ['presentations', 'media', 'playlists', 'audio-playlists', 'audio-tracks'] as const)
  test(`${kind}: a real box begins at the list edge and selects two rows without moving them`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_SEED_PLACEHOLDERS: '' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, { width: 1440, height: 980 });
      const dir = mkdtempSync(join(tmpdir(), 'drashti-select-edge-'));
      const ids = await importAndGetIds(
        win,
        [330, 440, 550].map((hz, i) =>
          makeTestTone(join(dir, `Placeholder edge tone ${i + 1}.wav`), { seconds: 1, hz }),
        ),
      );
      await win.evaluate(async (ids) => {
        const d = (globalThis as PageGlobals).drashti;
        for (let i = 1; i <= 3; i++) {
          const title = `Placeholder edge ${i}`;
          const words = await d.library.newFromWords(title, title);
          const playlist = await d.playlists.create(title, null, false);
          const music = await d.music.create(title);
          if (!words.ok || !playlist.ok || !music.ok || !music.id)
            throw new Error('Could not make native edge-selection fixture');
          const tracks = await d.music.addTracks(music.id, ids, null);
          if (!tracks.ok) throw new Error('Could not add native edge-selection tracks');
        }
      }, ids);
      let list: Locator;
      let rows: Locator;
      if (kind === 'presentations' || kind === 'media') {
        const sheet = await openLibrary(win);
        if (kind === 'media') await sheet.getByRole('tab', { name: 'Media', exact: true }).click();
        list = sheet.getByTestId(kind === 'media' ? 'media-list' : 'presentation-list');
        rows = list.getByTestId(kind === 'media' ? 'media-row' : 'presentation-row');
      } else if (kind === 'playlists') {
        list = win.getByTestId('playlist-tree');
        rows = list.getByTestId('playlist-node');
      } else {
        await openSection(win, 'audio');
        const panel = win.getByTestId('audio-group');
        await panel.getByTestId('music-playlist').first().click();
        list = panel.getByTestId(kind === 'audio-tracks' ? 'music-tracks' : 'music-playlists');
        rows = list.getByTestId(kind === 'audio-tracks' ? 'music-track' : 'music-playlist');
      }
      await expect(rows).toHaveCount(3);
      await rows.first().scrollIntoViewIfNeeded();
      await rows.nth(1).scrollIntoViewIfNeeded();
      await settled(win);
      const [outer, first, second] = await Promise.all([
        list.boundingBox(),
        rows.first().boundingBox(),
        rows.nth(1).boundingBox(),
      ]);
      if (!outer || !first || !second) throw new Error('Native list rows are not drawn');
      console.log('EDGE_LAYOUT', JSON.stringify({ kind, outer, first, second }));
      const start = { x: outer.x + 3, y: first.y + first.height / 2 };
      expect(
        await list.evaluate((node, p) => {
          const hit = document.elementFromPoint(p.x, p.y);
          return (
            hit !== null &&
            node.contains(hit) &&
            hit.closest('button,a,input,select,textarea,[data-select-id],[data-show-control]') === null
          );
        }, start),
        'the visible list edge is an empty place where a selection box can start',
      ).toBe(true);
      await win.mouse.move(start.x, start.y);
      await win.mouse.down();
      await win.mouse.move(second.x + Math.min(60, second.width / 2), second.y + second.height / 2, {
        steps: 10,
      });
      await expect(win.getByTestId('select-box')).toHaveCount(1);
      expect(await rows.first().boundingBox(), 'first row stays put while the box is held').toEqual(first);
      expect(await rows.nth(1).boundingBox(), 'second row stays put while the box is held').toEqual(second);
      await win.mouse.up();
      await expect(win.getByTestId('select-box')).toHaveCount(0);
      // Media exposes selection on its primary button inside the painted row.
      const markedRows = kind === 'media' ? list.getByTestId('media-item') : rows;
      await expect
        .poll(() =>
          markedRows.evaluateAll(
            (nodes) =>
              nodes.filter(
                (node) =>
                  node.getAttribute('data-marked') === 'true' || node.getAttribute('aria-pressed') === 'true',
              ).length,
          ),
        )
        .toBe(2);
    } finally {
      await app.close();
    }
  });
