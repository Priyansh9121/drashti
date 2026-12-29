import { expect, type Page, test } from '@playwright/test';
import type { EngineCommand } from '../../../src/shared/engine/commands';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { openPlaylist, row } from '../helpers/seeing/hall-looks';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import { device, networkOn, pairByQr, pairingCode } from '../helpers/shows/devices';
import { launchMain, launchNode, pairNode } from '../helpers/shows/nodes';
import { makeSlides } from '../helpers/shows/placeholder-slides';
import { PDF_ENV, phoneAsks, placeholderPdf, playlistOf } from '../helpers/shows/pro-phone';

/*
 * Everyone's presses at once (alpha.33, hard testing): the keyboard, a paired phone and a second computer press Next in
 * the same moment, a message or a lower third goes at its time under a press on its way, and the window goes from Pro
 * to Simple and back while Next is pressed. Placeholder words and generated pages only.
 */

/** The engine's newest revision and its run: what a page that has seen everything sends with a press. */
const newest = (win: Page) =>
  win.evaluate(async () => {
    const { rev, session } = await (globalThis as PageGlobals).drashti.engine.snapshot();
    return { rev, session: session ?? '' };
  });

const slideOf = async (win: Page) => {
  const { slide } = (await snapshot(win)).layers;
  return { index: slide?.slideIndex ?? -1, id: slide?.slide.id ?? '' };
};

/** The playlist open in the middle and its first row up, as a person does it: the window's own Next goes by what is open. */
async function putUp(win: Page, name: string, list: { playlistId: string; rows: string[] }): Promise<void> {
  const itemId = list.rows[0] ?? '';
  await openPlaylist(win, name);
  await row(win, itemId).click();
  await dispatch(win, { type: 'playItem', playlistId: list.playlistId, itemId });
}

test('the keyboard, a phone and a second computer press Next at once: no press counts twice, none is lost, all show the same', async () => {
  test.setTimeout(300_000);
  const main = await launchMain(PDF_ENV);
  const { win } = main;
  const node = await launchNode();
  const phone = await device('chromium');
  try {
    const deck = await placeholderPdf(
      win,
      'Placeholder everyone deck',
      Array.from({ length: 48 }, (_, i) => ({
        width: 960,
        height: 540,
        color: [20 + i * 4, 60, 140] as [number, number, number],
        text: `Placeholder page ${String(i + 1)}`,
      })),
    );
    const list = await playlistOf(win, 'Placeholder everyone', [
      { kind: 'presentation', presentationId: deck },
    ]);
    await setUpScreen(win, 'Placeholder Hall', 1);
    const hall = await outputPage(main.app);
    await outputReady(hall);
    await putUp(win, 'Placeholder everyone', list);

    const { base } = await networkOn(win);
    await pairByQr(phone.page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    await expect(phone.page.getByTestId('connection')).toHaveText('Connected');
    const nodeId = await pairNode(main, node);
    await win.evaluate(async (id) => {
      const { nodes } = (globalThis as PageGlobals).drashti;
      await nodes.setController(id, true);
      await nodes.setControllerAreas(id, ['show']);
    }, nodeId);
    const view = node.page.getByTestId('controller-view');
    const theirNext = view.getByRole('button', { name: 'Next', exact: true });
    await expect(theirNext).toBeEnabled();
    const phoneNext = phone.page.getByTestId('remote-next-button');

    /** Every page draws the slide the engine has, and the second computer has its newest revision. */
    const together = async (what: string) => {
      const { id } = await slideOf(win);
      const at = `[data-slide="${id}"]`;
      await expect(hall.locator(`[data-layer="slide"] ${at}`).first(), `the hall, ${what}`).toBeVisible();
      await expect(phone.page.getByTestId('remote-live').locator(at), `the phone, ${what}`).toBeVisible();
      await expect(win.getByTestId('live-preview').locator(at).first(), `LIVE, ${what}`).toBeVisible();
      await expect(view).toHaveAttribute('data-rev', String((await newest(win)).rev));
    };
    // The PDF's pages are drawn on every page before the first press.
    await together('before the first press');

    const pressers: [string, () => Promise<unknown>][] = [
      ['the keyboard', () => win.keyboard.press('ArrowRight')],
      ['the phone', () => phoneNext.click()],
      ['the second computer', () => theirNext.click()],
    ];
    const steps: string[] = [];
    for (let round = 0; round < 9; round++) {
      const from = (await slideOf(win)).index;
      await Promise.all(pressers.map(([, press]) => press()));
      await letTimePass(win, 600, 'every one of the three presses has come and been answered');
      const moved = (await slideOf(win)).index - from;
      steps.push(String(moved));
      // Three presses: one step when all three saw the same slide, never more than three.
      expect(moved, `round ${String(round)}`).toBeGreaterThanOrEqual(1);
      expect(moved, `round ${String(round)}`).toBeLessThanOrEqual(3);
      await together(`round ${String(round)}`);
      // One press alone, everybody having seen the slide: always one step.
      const [who, press] = pressers[round % 3] ?? ['', () => Promise.resolve()];
      await press();
      await expect.poll(async () => (await slideOf(win)).index, { message: who }).toBe(from + moved + 1);
      await letTimePass(win, 200, 'a press counted twice would move on again');
      expect((await slideOf(win)).index, who).toBe(from + moved + 1);
      await together(`after ${who} alone, round ${String(round)}`);
    }
    console.log(`Steps of three presses at once, round by round: ${steps.join(' ')}`);

    // A press on its way as something goes at its time: sent with what its page had seen just before that.
    const goes: [string, EngineCommand, () => Promise<number>][] = [
      [
        'a message',
        { type: 'showMessage', message: { id: 'placeholder', text: 'Placeholder message', seconds: 3 } },
        async () => (await snapshot(win)).layers.messages.length,
      ],
      [
        'a lower third',
        {
          type: 'showLowerThird',
          lowerThird: {
            id: 'placeholder',
            lines: ['Placeholder'],
            look: DEFAULT_LOWER_THIRD_LOOK,
            where: 'both',
            animation: 'fade-steady',
            seconds: 5,
          },
        },
        async () => ((await snapshot(win)).layers.lowerThird ? 1 : 0),
      ],
    ];
    const lost: string[] = [];
    for (const [what, up, left] of goes)
      for (const who of ['the phone', 'the second computer'] as const) {
        const from = (await slideOf(win)).index;
        await dispatch(win, up);
        expect(await left(), what).toBe(1);
        const seen = await newest(win);
        await expect.poll(left, { timeout: 15_000 }).toBe(0);
        const press = () =>
          who === 'the phone'
            ? phoneAsks(phone.page, 'POST', '/api/v1/trigger/next', seen)
            : node.page.evaluate(
                (seen) =>
                  (globalThis as PageGlobals).drashti.node.action({
                    ...seen,
                    id: crypto.randomUUID(),
                    command: { type: 'next' },
                  }),
                seen,
              );
        // Sent twice, as by a phone that asks again: one step all the same.
        const answers = [await press(), await press()];
        const moved = (await slideOf(win)).index - from;
        if (moved !== 1)
          lost.push(`${who}, as ${what} went: ${String(moved)} steps ${JSON.stringify(answers)}`);
        await together(`after ${what}`);
      }
    expect(lost).toEqual([]);
  } finally {
    await phone.close();
    await node.app.close();
    await main.app.close();
  }
});

test('Pro to Simple and back, again and again, while Next is pressed: every press is one step, and the hall never loses its slide', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Placeholder Hall', 1);
    const hall = await outputPage(app);
    await outputReady(hall);
    const deck = await makeSlides(
      win,
      'Placeholder long words',
      Array.from({ length: 80 }, (_, i) => ({
        words: `Placeholder ${String(i + 1)}`,
        background: '#102040',
      })),
      { kind: 'cut', durationMs: 0 },
    );
    const list = await playlistOf(win, 'Placeholder words', [{ kind: 'presentation', presentationId: deck }]);
    await putUp(win, 'Placeholder words', list);
    await expect(hall.locator('[data-layer="slide"]')).toContainText('Placeholder 1');
    // Every frame of the hall from here on: does it have a slide, and which.
    await hall.evaluate(() => {
      const seen = { frames: 0, without: 0 };
      Object.assign(globalThis, { a33Seen: seen });
      const look = () => {
        seen.frames += 1;
        const up = [...document.querySelectorAll('[data-layer="slide"] [data-slide]')].some(
          (el) => Number(getComputedStyle(el).opacity) > 0.01,
        );
        if (!up) seen.without += 1;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    let pressed = 0;
    const answers: unknown[] = [];
    for (let turn = 0; turn < 8; turn++) {
      const mode = turn % 2 === 0 ? 'simple' : 'pro';
      const switching = win.evaluate(
        (to) => (globalThis as PageGlobals).drashti.app.setMode(to as 'pro' | 'simple'),
        mode,
      );
      for (let i = 0; i < 8; i++) {
        await win.keyboard.press('ArrowRight');
        pressed += 1;
        await letTimePass(win, 60, 'the time between two presses');
      }
      answers.push(await switching);
      await expect(
        win.locator(
          mode === 'simple' ? '[data-testid="simple-leave"]' : '[data-testid="simple-mode-switch"]',
        ),
      ).toBeVisible();
      await expect.poll(async () => (await slideOf(win)).index, { message: `turn ${mode}` }).toBe(pressed);
      const { id } = await slideOf(win);
      await expect(hall.locator(`[data-layer="slide"] [data-slide="${id}"]`).first()).toBeVisible();
    }
    console.log(`The mode asked for, as answered: ${JSON.stringify(answers)}`);
    const seen = await hall.evaluate(
      () => (globalThis as unknown as { a33Seen: { frames: number; without: number } }).a33Seen,
    );
    console.log(`The hall's frames: ${JSON.stringify(seen)}`);
    expect(seen.frames).toBeGreaterThan(100);
    expect(seen.without, 'frames of the hall without a slide').toBe(0);
  } finally {
    await app.close();
  }
});
