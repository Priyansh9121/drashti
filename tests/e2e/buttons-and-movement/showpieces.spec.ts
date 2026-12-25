import { expect, type Locator, type Page, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { NEW_LOWER_THIRD } from '../../../src/shared/lower-thirds/lower-thirds';
import {
  chooseMenuItem,
  closeLibrary,
  importAndGetIds,
  openLibrary,
  openSection,
  type PageGlobals,
} from '../helpers/helpers';
import { drawPicture, plain } from '../helpers/shows/placeholder-slides';
import { makeTestTone } from '../helpers/shows/test-media';
import { applyRun, launchMotionApp, MOTION_RUNS, owner } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The owner's showpieces (23 Dec 2026: "add delete playlist transitions, crazy animations and transitions from the
 * photos"): a deleted row goes as gold dust and Undo gathers it back, confetti when files have come in, sparks for a
 * heart, a colour that spreads from its card. Each takes no press and leaves nothing behind, and none plays while
 * anything is live, for a press made on the keyboard, or with movement off. Placeholder names only.
 */
type Action = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const dispatch = (win: Page, action: Action) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);
type Seen = typeof globalThis & { played31?: string[]; figures31?: string[] };
/** Every showpiece since the last look, in its order: they last under two seconds, so the page itself keeps count. */
const played = (win: Page) =>
  win.evaluate(() => {
    const was = (globalThis as Seen).played31 ?? [];
    (globalThis as Seen).played31 = [];
    return was;
  });
/** The window keeps still for 0.8 s after anything changes on the screens (QUIET_MS, ui/movement/motion.ts). */
const quiet = (win: Page) =>
  expect
    .poll(async () => (await owner(win)).sinceShow ?? 0, 'the window’s own quiet after the show changed')
    .toBeGreaterThan(800);
/** Nothing has played, nor plays in the next half second of frames: the page keeps count of all of them. */
async function nonePlays(win: Page): Promise<void> {
  await win.evaluate(async () => {
    for (let frame = 0; frame < 30; frame++) await new Promise((drawn) => requestAnimationFrame(drawn));
  });
  expect(await played(win)).toEqual([]);
}
async function watch(win: Page): Promise<void> {
  await win.evaluate(() => {
    (globalThis as Seen).played31 = [];
    // Dust and paper go behind LIVE, never over it; a question's own sparks may, and a change of the whole window does.
    const overLive = (node: HTMLElement) => {
      const live = document.querySelector('[data-testid="live-preview"]')?.getBoundingClientRect();
      const at = node.getBoundingClientRect();
      return (
        /^(?:dust|gather|confetti)$/u.test(node.dataset['showpiece'] ?? '') &&
        (!live ||
          (at.right > live.left && at.left < live.right && at.bottom > live.top && at.top < live.bottom))
      );
    };
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof HTMLElement && node.dataset['showpiece']) {
            (globalThis as Seen).played31?.push(
              `${node.dataset['showpiece']}${getComputedStyle(node).pointerEvents === 'none' ? '' : ' takes presses'}${overLive(node) ? ' over LIVE' : ''}`,
            );
            // Its movements are made in the same turn as it is laid there, before this is told.
            (globalThis as Seen).figures31 = node.getAnimations({ subtree: true }).map(({ effect }) => {
              const { duration, easing, iterations } = effect?.getTiming() ?? {};
              const end = (effect as KeyframeEffect).getKeyframes().at(-1);
              return `${String(duration)} ms ${String(easing)}, times ${String(iterations)}: opacity ${String(end?.['opacity'])}, transform ${String(end?.['transform'])}`;
            });
          }
    }).observe(document.body, { childList: true });
  });
}
const rows = (win: Page) => win.getByTestId('playlist-node').locator('[data-testid="playlist-node-name"]');
async function deleteRow(win: Page, name: string, how: 'mouse' | 'keyboard'): Promise<void> {
  const row = win.getByTestId('playlist-node').filter({ hasText: name });
  if (how === 'mouse') {
    await row.click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Delete…' }).click();
    await win.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  } else {
    await row.focus();
    await win.keyboard.press('Shift+F10');
    await win.getByRole('menuitem', { name: 'Delete…' }).press('Enter');
    await win.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).press('Enter');
  }
  await expect(row).toHaveCount(0);
}
const undo = (win: Page) => win.getByRole('button', { name: /^Undo/u }).first().click();

test('a deleted playlist goes as gold dust, Undo gathers it, files come in with confetti, a colour spreads from its card', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.appearance.choose('s76');
      for (const name of ['Placeholder one', 'Placeholder two', 'Placeholder three'])
        await d.playlists.create(name, null, false);
      await d.engine.dispatch({ type: 'clearAll' });
    });
    await expect(rows(win).filter({ hasText: 'Placeholder three' })).toBeVisible();
    await watch(win);
    await quiet(win);

    await deleteRow(win, 'Placeholder two', 'mouse');
    await expect.poll(() => played(win)).toEqual(['dust']);
    // The rows under it wait for the dust, and then are where they belong.
    await expect(win.locator('[data-showpiece]')).toHaveCount(0);
    await undo(win);
    await expect(rows(win).filter({ hasText: 'Placeholder two' })).toBeVisible();
    await expect.poll(() => played(win)).toEqual(['gather']);
    await expect(win.locator('[data-showpiece]')).toHaveCount(0);
    expect(
      await win
        .getByTestId('playlist-node')
        .filter({ hasText: 'Placeholder two' })
        .evaluate((el) => getComputedStyle(el.closest('li') ?? el).opacity),
    ).toBe('1');

    const file = test.info().outputPath('Placeholder words.txt');
    writeFileSync(file, 'Placeholder line one\n\nPlaceholder line two\n');
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [file] });
    }, file);
    await (await openLibrary(win)).getByRole('button', { name: 'Import…', exact: true }).click();
    await win.getByRole('menuitem', { name: 'Files…' }).click();
    await expect.poll(() => played(win), { timeout: 20_000 }).toEqual(['confetti']);
    await expect(win.locator('[data-showpiece]')).toHaveCount(0);
    await closeLibrary(win);

    await chooseMenuItem(app, 'appearance-window');
    const sheet = win.getByTestId('appearance-dialog');
    await sheet.getByTestId('appearance-favourite').click();
    await expect.poll(() => played(win)).toEqual(['sparks']);
    await sheet.locator('[role="radio"][data-choice="s79"]').first().click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's79');
    await expect.poll(() => played(win)).toEqual(['colour']);
    await win.keyboard.press('Escape');

    // Pro to Simple and back, two sides of one cube.
    for (const mode of ['simple', 'pro'] as const) {
      await win.locator('.console-mode-group').getByRole('button').first().dblclick();
      await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
      await expect.poll(() => played(win)).toEqual(['turn']);
      await expect(win.locator('[data-showpiece]')).toHaveCount(0);
    }
  } finally {
    await app.close();
  }
});

test('a colour chosen by the mouse is poured once in Bold, with its own time and easing, and nothing is in Calm, in Reduced or with the computer’s reduced motion', async () => {
  const { app, win } = await launchMotionApp();
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s76'));
    await dispatch(win, { type: 'clearAll' });
    await chooseMenuItem(app, 'appearance-window');
    const sheet = win.getByTestId('appearance-dialog');
    await watch(win);
    // Bold first and last: in the runs between it would have been seen.
    const runs = [...MOTION_RUNS, ...MOTION_RUNS.filter((run) => run.label === 'Bold')];
    for (const [n, run] of runs.entries()) {
      await applyRun(win, run);
      await quiet(win);
      const colour = n % 2 === 0 ? 's79' : 's76';
      await sheet.locator(`[role="radio"][data-choice="${colour}"]`).first().click();
      await expect(win.locator('html')).toHaveAttribute('data-appearance', colour);
      if (run.label !== 'Bold') {
        await nonePlays(win);
        continue;
      }
      await expect(win.locator('[data-showpiece]')).toHaveCount(0);
      expect(await played(win)).toEqual(['colour']);
      const figures = await win.evaluate(() => (globalThis as Seen).figures31 ?? []);
      expect(figures).toHaveLength(1);
      expect(figures[0]).toMatch(
        /^620 ms cubic-bezier\(0\.36, 0\.14, 0\.6, 0\.86\), times 1: opacity 0, transform scale\([\d.]+\) rotate\(38deg\)$/u,
      );
    }
  } finally {
    await app.close();
  }
});

test('none of it while anything is live, from the keyboard, or with movement off, and the work is done all the same', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.appearance.choose('s76');
      for (const name of ['Placeholder one', 'Placeholder two', 'Placeholder three', 'Placeholder four'])
        await d.playlists.create(name, null, false);
      await d.engine.dispatch({ type: 'clearAll' });
    });
    await expect(rows(win).filter({ hasText: 'Placeholder four' })).toBeVisible();
    await watch(win);
    await quiet(win);

    await deleteRow(win, 'Placeholder one', 'keyboard');
    await nonePlays(win);

    await dispatch(win, { type: 'showMessage', message: { id: 'placeholder', text: 'Placeholder message' } });
    await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');
    await quiet(win);
    await deleteRow(win, 'Placeholder two', 'mouse');
    await undo(win);
    await expect(rows(win).filter({ hasText: 'Placeholder two' })).toBeVisible();
    await chooseMenuItem(app, 'appearance-window');
    const sheet = win.getByTestId('appearance-dialog');
    await sheet.locator('[role="radio"][data-choice="s79"]').first().click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's79');
    await win.keyboard.press('Escape');
    await nonePlays(win);

    await dispatch(win, { type: 'clearAll' });
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await quiet(win);
    await deleteRow(win, 'Placeholder three', 'mouse');
    await nonePlays(win);

    // And it would have been seen: the same press, with nothing in its way.
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await deleteRow(win, 'Placeholder four', 'mouse');
    await expect.poll(() => played(win)).toEqual(['dust']);
  } finally {
    await app.close();
  }
});

test('rows with a picture go as dust too, several together, and the rows left close up where they belong', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    const files = ['One', 'Two', 'Three', 'Four'].map((n) => test.info().outputPath(`Placeholder ${n}.png`));
    for (const [n, file] of files.entries()) await drawPicture(win, file, plain(`${String(60 * n)},90,160`));
    const ids = await importAndGetIds(win, files);
    await win.evaluate(async (ids) => {
      const d = (globalThis as PageGlobals).drashti;
      const list = await d.playlists.create('Placeholder pictures', null, false);
      if (!list.ok) throw new Error(list.message);
      const added = await d.playlists.addItems(
        list.ids[0] ?? '',
        null,
        ids.map((mediaId) => ({ kind: 'media' as const, mediaId })),
      );
      if (!added.ok) throw new Error(added.message);
      await d.engine.dispatch({ type: 'clearAll' });
    }, ids);
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder pictures' }).click();
    const items = win.getByTestId('open-playlist').getByTestId('playlist-item');
    await expect(items).toHaveCount(4);
    await expect(items.first().locator('img').first()).toBeVisible();
    await watch(win);
    await quiet(win);
    const first = await items.first().boundingBox();

    // The first and the last: one dust for both, in a picture that no large screen makes slow.
    await items.first().click({ modifiers: ['ControlOrMeta'] });
    await items.last().click({ modifiers: ['ControlOrMeta'] });
    await items.last().click({ button: 'right' });
    await win.getByRole('menuitem', { name: /^Remove from playlist/u }).click();
    await expect(items).toHaveCount(2);
    await expect.poll(() => played(win)).toEqual(['dust']);
    await expect(win.locator('[data-showpiece]')).toHaveCount(0);
    await expect.poll(async () => (await items.first().boundingBox())?.y).toBe(first?.y);
  } finally {
    await app.close();
  }
});

test('a lower third, a sound, an audio playlist, a picture and a presentation go as dust too, and Undo gathers each', async () => {
  test.setTimeout(120_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    const at = (name: string) => test.info().outputPath(name);
    await drawPicture(win, at('Placeholder picture.png'), plain('60,90,160'));
    writeFileSync(at('Placeholder words.txt'), 'Placeholder line one\n\nPlaceholder line two\n');
    makeTestTone(at('Placeholder tone.wav'), { seconds: 2 });
    await importAndGetIds(win, [at('Placeholder picture.png'), at('Placeholder words.txt')]);
    const tones = await importAndGetIds(win, [at('Placeholder tone.wav')]);
    await win.evaluate(
      async ({ tones, input }) => {
        const d = (globalThis as PageGlobals).drashti;
        const made = await d.music.create('Placeholder music');
        if (!made.ok || !made.id) throw new Error('No audio playlist');
        const added = await d.music.addTracks(made.id, tones, null);
        if (!added.ok) throw new Error(added.message);
        const third = await d.lowerThirds.save(null, input);
        if (!third.ok) throw new Error(third.message);
        await d.engine.dispatch({ type: 'clearAll' });
      },
      { tones, input: { ...NEW_LOWER_THIRD, lines: ['Placeholder name'] } },
    );
    await watch(win);
    /** `row` by its own trash, and the question's Delete where it asks (what no playlist has goes at once); then Undo. */
    const goes = async (row: Locator, trash: Locator, asks: boolean) => {
      await expect(row).toBeVisible();
      await quiet(win);
      await row.hover();
      await trash.click();
      if (asks)
        await win.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
      await expect(row).toHaveCount(0);
      await expect.poll(() => played(win)).toEqual(['dust']);
      await expect(win.locator('[data-showpiece]')).toHaveCount(0);
      await undo(win);
      await expect(row).toBeVisible();
      await expect.poll(() => played(win)).toEqual(['gather']);
      await expect(win.locator('[data-showpiece]')).toHaveCount(0);
      expect(await row.evaluate((el) => getComputedStyle(el.closest('li') ?? el).opacity)).toBe('1');
    };

    await openSection(win, 'lower-thirds');
    await goes(win.getByTestId('lower-third-row'), win.getByTestId('lower-third-delete'), false);

    await openSection(win, 'audio');
    const music = win.getByTestId('music-panel');
    await music.getByTestId('music-playlist').click();
    await goes(
      music.getByTestId('music-track'),
      music.getByRole('button', { name: 'Remove “Placeholder tone.wav” from the music' }),
      false,
    );
    await goes(music.getByTestId('music-playlist'), music.getByTestId('music-delete'), true);

    const library = await openLibrary(win);
    await goes(
      library.getByTestId('presentation-row').filter({ hasText: 'Placeholder words' }),
      library.getByRole('button', { name: 'Delete “Placeholder words”' }),
      false,
    );
    await win.getByTestId('library-tab-media').click();
    await goes(
      library.getByTestId('media-item').filter({ hasText: 'Placeholder picture' }),
      library.getByRole('button', { name: 'Delete “Placeholder picture.png”' }),
      false,
    );
  } finally {
    await app.close();
  }
});

type Held = typeof globalThis & { held31?: boolean; presses31?: string[]; first31?: string[] };
/**
 * Hold the next change of the window at one moment of its movement, so that the slowest computer presses in the middle
 * of it, and write down what each press landed on, and which movement lay over the window then.
 */
async function hold(win: Page, at: number): Promise<void> {
  await win.evaluate((at) => {
    const g = globalThis as Held;
    g.presses31 = [];
    if (!g.held31) {
      g.held31 = true;
      for (const kind of ['pointerdown', 'pointerup', 'click'])
        document.addEventListener(
          kind,
          (event) => {
            const over = document.querySelector<HTMLElement>('[data-showpiece]')?.dataset['showpiece'];
            const on = (event.target as Element).closest<HTMLElement>(
              'button, [role="radio"], [data-testid]',
            );
            g.presses31?.push(
              `${kind} on ${on?.dataset['testid'] ?? on?.dataset['choice'] ?? 'nothing'} under ${over ?? 'nothing'}`,
            );
          },
          true,
        );
    }
    new MutationObserver((changes, watch) => {
      const over = changes
        .flatMap((change) => [...change.addedNodes])
        .find((node) => node instanceof HTMLElement && node.dataset['showpiece']);
      if (!over) return;
      watch.disconnect();
      // Its animations are made in the same turn as it is laid there, before this is told.
      for (const animation of document.getAnimations())
        if (over.contains((animation.effect as KeyframeEffect | null)?.target ?? null)) {
          animation.pause();
          animation.currentTime = at;
        }
    }).observe(document.body, { childList: true });
  }, at);
}
/** What lies over the window in the very frame that draws Simple or Pro first: asked as that frame is about to be drawn. */
async function watchFirstFrames(win: Page): Promise<void> {
  await win.evaluate(() => {
    const g = globalThis as Held;
    const isSimple = () => document.querySelector('[data-testid="simple-mode"]') !== null;
    let was = isSimple();
    g.first31 = [];
    new MutationObserver(() => {
      const simple = isSimple();
      if (simple === was) return;
      was = simple;
      requestAnimationFrame(() => {
        const over = document.querySelector<HTMLElement>('[data-showpiece]')?.dataset['showpiece'];
        g.first31?.push(`${simple ? 'simple' : 'pro'} under ${over ?? 'nothing'}`);
      });
    }).observe(document.body, { childList: true, subtree: true });
  });
}
const presses = (win: Page) => win.evaluate(() => (globalThis as Held).presses31 ?? []);
/** The middle of a control as it stands now, for a mouse that waits for nothing (`click()` on a locator waits). */
async function middle(win: Page, testId: string): Promise<{ x: number; y: number }> {
  const box = await win.getByTestId(testId).boundingBox();
  if (!box) throw new Error(`${testId} has no place in the window`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('every press made while the window changes lands where it belongs, once; the movement is gone as something goes live', async () => {
  test.setTimeout(120_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  const over = win.locator('[data-showpiece]');
  const engine = () => win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
  const turn = () => win.locator('.console-mode-group').getByRole('button').first().dblclick();
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.appearance.choose('s76');
      await d.engine.dispatch({ type: 'clearAll' });
    });
    await watch(win);
    await quiet(win);

    await watchFirstFrames(win);
    // Pro to Simple, 100 ms in: Black-out by a bare mouse, held a moment and let go. It is there, it shows the press,
    // takes the focus and does its work once.
    await hold(win, 100);
    await turn();
    await expect(win.getByTestId('simple-mode')).toHaveCount(1);
    await expect(over).toHaveAttribute('data-showpiece', 'turn');
    // The window under it is the real one, at rest: nothing of it is turned, moved or scrolled.
    expect(
      await win.evaluate(() => {
        const root = document.getElementById('root');
        const { left, top, width, height } = root?.getBoundingClientRect() ?? new DOMRect();
        return {
          root: [left, top, width, height],
          moved: root ? getComputedStyle(root).transform : '',
          scrolled: [scrollX, scrollY],
        };
      }),
    ).toEqual({ root: [0, 0, 1440, 860], moved: 'none', scrolled: [0, 0] });
    const blackout = await middle(win, 'simple-blackout');
    await win.evaluate(() => ((globalThis as Held).presses31 = []));
    await win.mouse.move(blackout.x, blackout.y);
    await win.mouse.down();
    expect(
      await win
        .getByTestId('simple-blackout')
        .evaluate((el) => [el.matches(':active'), el.contains(document.activeElement)]),
    ).toEqual([true, true]);
    await win.mouse.up();
    await expect.poll(async () => (await engine()).state.blackout).toBe(true);
    expect(await presses(win)).toEqual([
      'pointerdown on simple-blackout under turn',
      'pointerup on simple-blackout under turn',
      'click on simple-blackout under turn',
    ]);
    // A Black-out is the show's: nothing goes on moving over it.
    await expect(over).toHaveCount(0);
    await dispatch(win, { type: 'setBlackout', on: false });
    await expect.poll(async () => (await engine()).state.blackout).toBe(false);
    await quiet(win);

    // Simple to Pro, half way: a turn of the wheel scrolls the list under it at once.
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      for (let n = 1; n <= 40; n++) await d.playlists.create(`Placeholder ${String(n)}`, null, false);
    });
    await hold(win, 180);
    await turn();
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
    await expect(over).toHaveAttribute('data-showpiece', 'turn');
    const row = win.getByTestId('playlist-node').first();
    await expect(row).toBeVisible();
    const before = await row.boundingBox();
    if (!before) throw new Error('no playlist in the window');
    await win.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await win.mouse.wheel(0, 120);
    await expect.poll(async () => (await row.boundingBox())?.y ?? -9999).toBeLessThan(before.y - 40);
    await expect(over).toHaveAttribute('data-showpiece', 'turn');

    // Neither mode was ever seen bare, before its cube lay over it.
    expect(await win.evaluate(() => (globalThis as Held).first31)).toEqual([
      'simple under turn',
      'pro under turn',
    ]);

    // Next by a bare mouse in the same moment starts the show, once. Back waits, as nothing is live yet, and it is what
    // lies under the mouse at its place.
    const back = await middle(win, 'show-back');
    const next = await middle(win, 'show-next');
    expect(
      await win.evaluate(
        ({ x, y }) =>
          document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-testid="show-back"]') !== null,
        back,
      ),
    ).toBe(true);
    await win.evaluate(() => ((globalThis as Held).presses31 = []));
    await win.mouse.click(next.x, next.y);
    await expect.poll(async () => (await engine()).state.layers.slide !== null).toBe(true);
    expect((await engine()).state.live.slideIndex).toBe(0);
    expect(await presses(win)).toEqual([
      'pointerdown on show-next under turn',
      'pointerup on show-next under turn',
      'click on show-next under turn',
    ]);
    await expect(over).toHaveCount(0);
    await dispatch(win, { type: 'clearAll' });
    await quiet(win);

    // Something goes live from a phone or a schedule meanwhile: gone, though its own time stands still here.
    await hold(win, 180);
    await turn();
    await expect(over).toHaveAttribute('data-showpiece', 'turn');
    await dispatch(win, { type: 'showMessage', message: { id: 'placeholder', text: 'Placeholder message' } });
    await expect(over).toHaveCount(0);
    await dispatch(win, { type: 'clearAll' });
    await quiet(win);
    await turn();
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
    await expect(over).toHaveCount(0);

    // A colour, just poured: the very next card pressed is the next colour.
    await chooseMenuItem(app, 'appearance-window');
    const card = (id: string) =>
      win.getByTestId('appearance-dialog').locator(`[role="radio"][data-choice="${id}"]`).first();
    await card('s76').scrollIntoViewIfNeeded();
    const place = await card('s76').boundingBox();
    await hold(win, 100);
    await card('s79').click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's79');
    await expect(over).toHaveAttribute('data-showpiece', 'colour');
    if (!place) throw new Error('no card in the window');
    const now = (await card('s76').boundingBox()) ?? place;
    await win.evaluate(() => ((globalThis as Held).presses31 = []));
    await win.mouse.click(now.x + now.width / 2, now.y + now.height / 2);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's76');
    const [down] = await presses(win);
    expect(down).toMatch(/under colour$/u);
    await expect(over).toHaveCount(0);
  } finally {
    await app.close();
  }
});
