import { expect, test } from '@playwright/test';
import { openLibrary, type PageGlobals } from '../helpers/helpers';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { recordMomentHall } from '../transitions/big-moment-recording';
interface FilterRecord30 {
  duration: number;
  frames: Keyframe[];
  visible: boolean;
}
interface FilterWindow30 {
  filterRecords30: FilterRecord30[];
}
test('filter-only visible rows glide200ms, new rows fade; typing and Reduced do not reflow', async () => {
  const { app, win } = await launchMotionApp({
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_SEED_PLACEHOLDERS: '',
  });
  try {
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await win.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false);
    await sizeOperatorWindow(app, win, { width: 1440, height: 810 });
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.library.setExtras(true);
      for (const name of ['Filter A', 'Filter B']) {
        const r = await d.kirtans.addCategory(name);
        if (!r.ok) throw new Error(r.message);
      }
      for (let i = 0; i < 20; i++) {
        const r = await d.library.newFromWords(
          `Filter proof ${String(i).padStart(2, '0')}`,
          'Supplied filter words',
        );
        if (!r.ok) throw new Error(r.message);
        const details = await d.kirtans.setDetails(r.id, {
          category: i % 2 ? 'Filter B' : 'Filter A',
          kavi: null,
          raag: null,
          occasions: [],
          audioMediaId: null,
        });
        if (!details.ok) throw new Error(details.message);
      }
    });
    await openLibrary(win);
    await win.getByTestId('filter-button').click();
    const select = win.getByTestId('filter-category'),
      list = win.getByTestId('presentation-list');
    await select.hover();
    await win.evaluate(() => {
      const state = globalThis as unknown as FilterWindow30;
      state.filterRecords30 = [];
      const original = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')
        ?.value as Element['animate'];
      Element.prototype.animate = function (frames, options) {
        if (this.matches('[data-structure-row]') && typeof options === 'object' && options.duration === 200) {
          const box = this.getBoundingClientRect(),
            pane = this.closest('[data-testid="presentation-list"]')?.getBoundingClientRect();
          state.filterRecords30.push({
            duration: 200,
            frames: frames as Keyframe[],
            visible:
              !!pane && box.bottom > Math.max(0, pane.top) && box.top < Math.min(innerHeight, pane.bottom),
          });
        }
        return original.call(this, frames, options);
      };
    });
    const stop = await recordMomentHall(win, test.info().outputPath('filter-recording'));
    for (let i = 0; i < 4; i++)
      for (const value of ['Filter A', '']) {
        await select.selectOption(value);
        await expect(list).toHaveAttribute('data-count', value ? '10' : '20');
        await list.evaluate(async (n) => {
          await Promise.all(n.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)));
        });
      }
    const recording = await stop();
    await test.info().attach('filter recording', { path: recording.file, contentType: 'video/mp4' });
    const records = await win.evaluate(() => (globalThis as unknown as FilterWindow30).filterRecords30);
    expect(records.some((r) => r.frames.some((f) => typeof f['translate'] === 'string'))).toBe(true);
    expect(records.some((r) => r.frames.some((f) => f['opacity'] === 0))).toBe(true);
    expect(records.every((r) => r.duration === 200 && r.visible)).toBe(true);
    await win.evaluate(() => ((globalThis as unknown as FilterWindow30).filterRecords30 = []));
    const search = win.getByRole('searchbox').first();
    await search.fill('Filter proof');
    await expect(win.locator('[data-filter-motion30]')).toHaveCount(0);
    expect(await win.evaluate(() => (globalThis as unknown as FilterWindow30).filterRecords30.length)).toBe(
      0,
    );
    await search.fill('');
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await select.selectOption('Filter A');
    await expect(list).toHaveAttribute('data-count', '10');
    expect(await win.evaluate(() => (globalThis as unknown as FilterWindow30).filterRecords30.length)).toBe(
      0,
    );
  } finally {
    await app.close();
  }
});
