import { expect, test } from '@playwright/test';
import { SWITCH_STYLES } from '../../../src/shared/appearance/switches/switches';
import { operatorReady, type PageGlobals } from '../helpers/helpers';
import { applyRun, launchMotionApp, MOTION_RUNS, owner } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Pro / Simple is drawn as the switches chosen in the Appearance window (alpha.32; the owner, 28 Dec 2026: "whichever
 * animation is selected shows there as well"), and it stays in sight while the window turns, so its movement is seen.
 */
type Seen = typeof globalThis & { faces31?: string[] };

test('Pro / Simple has the chosen switch between its words, which moves as the mode changes, seen through the turning window; Plain keeps its knob', async () => {
  test.setTimeout(180_000);
  const { app, win } = await launchMotionApp();
  try {
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    const bold = MOTION_RUNS.find((run) => run.label === 'Bold');
    if (!bold) throw new Error('no Bold');
    await applyRun(win, bold);
    const group = win.locator('.console-mode-group');
    for (const id of SWITCH_STYLES)
      await test.step(id, async () => {
        await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.setSwitches(id), id);
        const face = group.locator('[data-switch-face]');
        if (id === 'plain') {
          await expect(face).toHaveCount(0);
          await expect(group.locator('[data-console-choice-pill]')).toBeVisible();
        } else {
          await expect(face).toHaveAttribute('data-switch-face', id);
          await expect(group.locator('[data-console-choice-pill]')).toHaveCount(0);
          // Between the two words, on one line with them, and in the groove.
          const [groove, drawn, pro, simple] = await Promise.all([
            group.boundingBox(),
            face.boundingBox(),
            group.getByText('Pro', { exact: true }).boundingBox(),
            group.getByText('Simple', { exact: true }).boundingBox(),
          ]);
          if (!groove || !drawn || !pro || !simple) throw new Error('not drawn');
          expect(pro.x + pro.width).toBeLessThanOrEqual(drawn.x + 0.5);
          expect(drawn.x + drawn.width).toBeLessThanOrEqual(simple.x + 0.5);
          expect(drawn.y).toBeGreaterThanOrEqual(groove.y);
          expect(drawn.y + drawn.height).toBeLessThanOrEqual(groove.y + groove.height);
        }
        // There and back: a style is chosen in Pro Mode alone.
        for (const to of ['simple', 'pro'] as const) {
          // The window keeps still for 0.8 s after anything changes on the screens.
          await expect.poll(async () => (await owner(win)).sinceShow ?? 0).toBeGreaterThan(800);
          await win.evaluate(() => {
            const faces: string[] = [];
            (globalThis as Seen).faces31 = faces;
            const look = () => {
              const turn = document.querySelector<HTMLElement>('[data-showpiece="turn"]');
              const drawn = document.querySelector('.console-mode-group [data-switch-face]');
              const at = drawn?.getBoundingClientRect();
              // What lies over the middle of the switch: a hole is cut for it, or all of it is under the top bar.
              const over =
                at && turn && (turn.style.clipPath || turn.getBoundingClientRect().top >= at.bottom)
                  ? 'seen'
                  : 'covered';
              const face =
                drawn instanceof HTMLCanvasElement
                  ? drawn.toDataURL()
                  : (drawn?.firstElementChild?.getBoundingClientRect().left.toFixed(1) ?? '');
              if (turn && face && faces.at(-1) !== `${over} ${face}`) faces.push(`${over} ${face}`);
              if ((globalThis as Seen).faces31 === faces) requestAnimationFrame(look);
            };
            look();
          });
          await group.getByRole('button').first().dblclick();
          await expect(group).toHaveAttribute('data-console-mode', to);
          await expect(win.locator('[data-showpiece]')).toHaveCount(0);
          const seen = await win.evaluate(() => {
            const faces = (globalThis as Seen).faces31 ?? [];
            delete (globalThis as Seen).faces31;
            return faces.filter((face) => face.startsWith('seen')).length;
          });
          // Its steps on the way: a jump would be one.
          if (id !== 'plain')
            expect(seen, `${id} to ${to}: pictures of its movement seen as the window turns`).toBeGreaterThan(
              4,
            );
        }
      });
    // In a narrow window Pro's top bar has the switch and Simple alone, in the room the knob had: what is live needs it.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setSwitches('ink'));
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await expect(group.locator('.console-mode-current')).toBeHidden();
    await expect(group.locator('[data-switch-face]')).toBeVisible();
    await expect(group.getByText('Simple', { exact: true })).toBeVisible();
    expect((await group.boundingBox())?.width).toBeLessThanOrEqual(120);
  } finally {
    await app.close();
  }
});
