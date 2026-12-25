import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  launchApp,
  OWN_APPEARANCE,
  operatorPage,
  operatorReady,
  setUpScreen,
} from '../helpers/helpers';
import { expectLiveWords } from '../helpers/seeing/live-words';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * A dialog's header (alpha.27, ui-dialogs11; the owner, 9 Dec: "i still see a lot of UI mis-center in the app"): its
 * close button and its other header buttons centred on the title's first line, within half a pixel. Until rc6 they
 * sat at the top of the header beside the title, a 32 px button against a 24.75 px line, 3.75 px below the title's
 * middle, in every dialog (ui/dialogs/Dialog.tsx). A title on two lines keeps them on its first. The buttons keep their 32 px
 * box, the whole of it and its 2 px focus ring (2 px out) inside the header, in a contrast theme too. Both Depth
 * looks, at CI's 1024 × 645 and at 1280 × 720.
 */

const LOOKS = ['depth-dark', 'depth-light'] as const;
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
] as const;

/** Dialogs with a close button: Screens has header buttons too and a subtitle; Phones a subtitle. */
const OPEN: readonly { name: string; open: (app: ElectronApplication, win: Page) => Promise<void> }[] = [
  {
    name: 'Screens',
    open: (_app, win) => win.getByRole('button', { name: 'Screens', exact: true }).first().click(),
  },
  {
    name: 'Phones and tablets',
    open: (_app, win) => win.getByRole('button', { name: 'Phones', exact: true }).first().click(),
  },
  { name: 'Keyboard shortcuts', open: (app) => chooseMenuItem(app, 'keyboard-shortcuts') },
  { name: 'Drop folder', open: (app) => chooseMenuItem(app, 'drop-folder') },
];

async function look(app: ElectronApplication, win: Page, which: (typeof LOOKS)[number]): Promise<void> {
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('follow')),
  ).toMatchObject({ ok: true });
  await app.evaluate(({ nativeTheme }, dark) => {
    nativeTheme.themeSource = dark ? 'dark' : 'light';
  }, which === 'depth-dark');
  await expect(win.locator('html')).toHaveAttribute(
    'data-appearance',
    which === 'depth-dark' ? DEFAULT_DARK.id : DEFAULT_LIGHT.id,
  );
}

interface HeaderGeometry {
  title: string;
  lines: number;
  firstLineMiddle: number;
  header: { top: number; bottom: number; left: number; right: number };
  buttons: {
    name: string;
    middle: number;
    width: number;
    height: number;
    /** What the pointer finds just inside each edge of its box: the button itself (or what is in it), or not. */
    edgesAnswer: boolean;
    /** Its box grown by its focus ring (2 px out, 2 px wide) stays inside the header. */
    ringInHeader: boolean;
    /** Nothing between it and the dialog clips what spills over its box. */
    clipped: boolean;
  }[];
}

/** The open dialog's header: its title's first line and every button in it. */
function headerGeometry(dialog: Locator): Promise<HeaderGeometry> {
  return dialog.evaluate((root) => {
    const header = root.querySelector('header');
    const h2 = header?.querySelector('h2');
    if (!header || !h2) throw new Error('The dialog has no header with a title');
    const range = document.createRange();
    range.selectNodeContents(h2);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0.5);
    const tops = [...new Set(rects.map((r) => Math.round(r.top)))];
    const first = rects.reduce((a, b) => (b.top < a.top ? b : a));
    const hb = header.getBoundingClientRect();
    const buttons = [...header.querySelectorAll('button')]
      .filter((b) => b.getBoundingClientRect().width > 0)
      .map((b) => {
        const r = b.getBoundingClientRect();
        // Just inside the middle of each edge (its corners are rounded, and so is where it answers).
        const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
        const edges: [number, number][] = [
          [cx, r.top + 1],
          [cx, r.bottom - 1],
          [r.left + 1, cy],
          [r.right - 1, cy],
        ];
        const edgesAnswer = edges.every(([x, y]) => {
          const hit = document.elementFromPoint(x, y);
          return hit !== null && (hit === b || b.contains(hit));
        });
        let clipped = false;
        for (let up = b.parentElement; up && up !== root; up = up.parentElement) {
          const s = getComputedStyle(up);
          if (s.overflowX !== 'visible' || s.overflowY !== 'visible' || s.clipPath !== 'none') clipped = true;
        }
        return {
          name: b.getAttribute('aria-label') ?? b.innerText.trim(),
          middle: r.top + r.height / 2,
          width: r.width,
          height: r.height,
          edgesAnswer,
          ringInHeader:
            r.top - 4 >= hb.top - 0.01 &&
            r.bottom + 4 <= hb.bottom + 0.01 &&
            r.left - 4 >= hb.left - 0.01 &&
            r.right + 4 <= hb.right + 0.01,
          clipped,
        };
      });
    return {
      title: h2.textContent,
      lines: tops.length,
      firstLineMiddle: first.top + first.height / 2,
      header: { top: hb.top, bottom: hb.bottom, left: hb.left, right: hb.right },
      buttons,
    };
  });
}

function expectCentred(g: HeaderGeometry, at: string): void {
  expect(g.buttons.length, `${at}: the header has its close button`).toBeGreaterThan(0);
  for (const b of g.buttons) {
    const what = `${at}: “${b.name}”`;
    expect(
      Math.abs(b.middle - g.firstLineMiddle),
      `${what} centred on the title's first line`,
    ).toBeLessThanOrEqual(0.5);
    expect(b.edgesAnswer, `${what}: all of its box answers the pointer`).toBe(true);
    expect(b.ringInHeader, `${what}: its focus ring inside the header`).toBe(true);
    expect(b.clipped, `${what}: nothing clips it`).toBe(false);
  }
  const close = g.buttons.at(-1);
  expect(close && [close.width, close.height], `${at}: the close button keeps its 32 px box`).toEqual([
    32, 32,
  ]);
}

async function settle(win: Page): Promise<void> {
  await win.evaluate(() => document.fonts.ready.then(() => undefined));
  // The dialog rises 8 px as it arrives (Calm in the tests): measured once it has.
  await expect
    .poll(() =>
      win
        .locator('[aria-modal="true"]')
        .last()
        .evaluate((d) => d.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length),
    )
    .toBe(0);
}

for (const which of LOOKS)
  test(`a dialog's header buttons centred on its title's first line: ${which}, 1024 × 645 and 1280 × 720, a two-line title, a contrast theme`, async () => {
    test.setTimeout(180_000);
    const { app } = await launchApp(OWN_APPEARANCE);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await look(app, win, which);
      for (const size of SIZES) {
        await sizeOperatorWindow(app, win, size);
        for (const d of OPEN) {
          const at = `${d.name}, ${which}, ${String(size.width)} × ${String(size.height)}`;
          await d.open(app, win);
          const dialog = win.getByRole('dialog', { name: d.name });
          await expect(dialog).toBeVisible();
          await settle(win);
          expectCentred(await headerGeometry(dialog), at);
          // A contrast theme (Windows' forced colours): the same.
          await win.emulateMedia({ forcedColors: 'active' });
          expectCentred(await headerGeometry(dialog), `${at}, forced colours`);
          await win.emulateMedia({ forcedColors: 'none' });
          await win.keyboard.press('Escape');
          await expect(dialog).toHaveCount(0);
        }
      }
      // A title long enough to take two lines: the buttons stay on its first. Its words are only for this measure.
      await OPEN[0]?.open(app, win);
      const dialog = win.getByRole('dialog', { name: 'Screens' });
      await expect(dialog).toBeVisible();
      await settle(win);
      const title = 'Placeholder title long enough to go onto a second line '.repeat(3);
      await dialog.locator('header h2').evaluate((h2, words) => (h2.textContent = words), title);
      // Named by its title (aria-labelledby), it is now called that: found by its new name, no longer “Screens”.
      const renamed = win.getByRole('dialog', { name: title.trim(), exact: true });
      await expect(renamed).toBeVisible();
      const long = await headerGeometry(renamed);
      expect(long.lines, 'the placeholder title takes more than one line').toBeGreaterThan(1);
      expectCentred(long, `a ${String(long.lines)}-line title, ${which}`);
    } finally {
      await app.close();
    }
  });

/** The middle of `el`'s box, down the window. */
const middleOf = (el: Locator) =>
  el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    return r.top + r.height / 2;
  });

/** A tick box and the first and last lines of its words: their middles, down the window. */
const tickLines = (label: Locator) =>
  label.evaluate((node) => {
    const box = node.querySelector('input')?.getBoundingClientRect();
    const words = node.querySelector('span');
    if (!box || !words) throw new Error('A tick box with its words is missing');
    const range = document.createRange();
    range.selectNodeContents(words);
    const lines = [...range.getClientRects()].filter((r) => r.width > 0.5).sort((a, b) => a.top - b.top);
    const first = lines[0];
    if (!first) throw new Error('Its words have no lines');
    return {
      box: box.top + box.height / 2,
      firstLine: first.top + first.height / 2,
      lines: new Set(lines.map((r) => Math.round(r.top))).size,
    };
  });

// Phones › Port (alpha.27, ui-dialogs11): Use this port beside its field, centred on it, where until rc6 it sat 20 px
// lower, beside the hint under the field. And a tick box (ui/buttons/Toggle.tsx's Checkbox) on the middle of its words' first
// line, whether they take one line or wrap onto more: Report a Problem's picture one wrapped and had its box between
// its two lines, 10 px low.
test('Phones: Use this port centred on its field; a tick box on its words’ first line, one line or two (Report a Problem)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      const at = `${String(size.width)} × ${String(size.height)}`;
      await OPEN[1]?.open(app, win);
      const phones = win.getByRole('dialog', { name: 'Phones and tablets' });
      await expect(phones).toBeVisible();
      await settle(win);
      await phones.getByText('Change the port', { exact: true }).click();
      const field = phones.getByTestId('network-port');
      const use = phones.getByRole('button', { name: 'Use this port', exact: true });
      await field.scrollIntoViewIfNeeded();
      expect(
        Math.abs((await middleOf(use)) - (await middleOf(field))),
        `${at}: Use this port centred on the Port field`,
      ).toBeLessThanOrEqual(0.5);
      await win.keyboard.press('Escape');
      await expect(phones).toHaveCount(0);

      await chooseMenuItem(app, 'report-problem');
      const report = win.getByRole('dialog', { name: 'Report a Problem' });
      await expect(report).toBeVisible();
      await settle(win);
      const diagnostics = report.locator('label').filter({ hasText: /^Diagnostics and show health: / });
      const picture = report.locator('label').filter({ hasText: /^A picture of this window/u });
      await picture.scrollIntoViewIfNeeded();
      const one = await tickLines(diagnostics);
      const two = await tickLines(picture);
      expect(two.lines, `${at}: the picture's words take more than one line here`).toBeGreaterThan(1);
      for (const [what, t] of [
        ['Diagnostics', one],
        ['A picture of this window', two],
      ] as const)
        expect(
          Math.abs(t.box - t.firstLine),
          `${at}: ${what}'s box on its words' first line (${String(t.lines)} line(s))`,
        ).toBeLessThanOrEqual(0.5);
      await win.keyboard.press('Escape');
      await expect(report).toHaveCount(0);
    }
  } finally {
    await app.close();
  }
});

// Dialogs while the show is on (alpha.31, ui/lists/beside-show.ts): Report a Problem covered half of LIVE and half of Next at
// 1440 × 900, though there was room for it to their left.
test('while the show is on, a dialog opens beside LIVE where all of its width fits, else where it always does', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    const report = win.getByRole('dialog', { name: 'Report a Problem' });
    const wizard = win.getByRole('dialog', { name: 'Set Up Screens' });
    const place = async (which: string, dialog: Locator) => {
      await chooseMenuItem(app, which);
      await expect(dialog).toBeVisible();
      await settle(win);
      const box = await dialog.boundingBox();
      if (!box) throw new Error(`${which} is not drawn`);
      await win.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      return box;
    };
    const [reportOff, wizardOff] = [
      await place('report-problem', report),
      await place('set-up-screens', wizard),
    ];
    await win.keyboard.press('b');
    await expect(win.getByTestId('blackout-button')).toHaveAccessibleName(/^Black-out is on/u);
    const live = (await win.locator('[data-arrangement-slot="live"]').boundingBox())?.x ?? 0;
    const reportOn = await place('report-problem', report);
    expect(reportOff.x + reportOff.width, 'in the middle it lay over LIVE').toBeGreaterThan(live);
    expect(reportOn.x + reportOn.width).toBeLessThanOrEqual(live);
    expect([reportOn.width, reportOn.y]).toEqual([reportOff.width, reportOff.y]);
    expect(await place('set-up-screens', wizard), 'no room for all of it').toEqual(wizardOff);
  } finally {
    await app.close();
  }
});

// Whatever stands open in a sabha, what its dim leaves lit answers the mouse; the dialog stays, with what is typed in it and
// the keyboard: Enter and Space there never press Next or Black-out again. The same where a question stands over a sheet.
test('while the show is on, Next, Black-out and the clears answer beside an open dialog, which keeps its words and the keyboard', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ ...OWN_APPEARANCE, DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    await setUpScreen(win, 'Placeholder Hall');
    await win.keyboard.press('ArrowRight');
    await expectLiveWords(win, 'Language test slides · slide 1 of 3');

    await chooseMenuItem(app, 'report-problem');
    const report = win.getByRole('dialog', { name: 'Report a Problem' });
    const find = report.getByRole('searchbox', { name: 'Find a feature' });
    await find.fill('time');
    await win.getByTestId('show-next').click();
    await expectLiveWords(win, 'Language test slides · slide 2 of 3');
    const blackout = win.getByTestId('blackout-button');
    await blackout.click();
    await expect(blackout).toHaveAccessibleName(/^Black-out is on/u);
    await expect(find).toBeFocused();
    await win.keyboard.type('r ');
    await win.keyboard.press('Enter');
    await expect(find).toHaveValue('timer ');
    await expect(blackout).toHaveAccessibleName(/^Black-out is on/u);
    await expect(win.getByTestId('live-text')).toHaveText('Language test slides · slide 2 of 3');
    await expect(report).toBeVisible();
    await blackout.click();
    await expect(blackout).not.toHaveAccessibleName(/^Black-out is on/u);
    await win.keyboard.press('Escape');
    await expect(report).toHaveCount(0);

    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    await win
      .getByTestId('screen-row')
      .getByRole('button', { name: /^Remove/u })
      .click();
    const ask = win.getByTestId('screen-remove-confirm');
    const cancel = ask.getByRole('button', { name: 'Cancel' });
    await expect(cancel).toBeFocused();
    await win
      .getByTestId('layer-bar')
      .getByRole('button', { name: /^Clear slide/u })
      .click();
    await expect(win.getByTestId('live-text')).toHaveText('Cleared: Language test slides · slide 2 of 3');
    await expect(cancel).toBeFocused();
    // Space is Cancel's: the question goes, and nothing else does.
    await win.keyboard.press('Space');
    await expect(ask).toHaveCount(0);
    await expect(win.getByTestId('screen-row')).toHaveCount(1);
    await expect(win.getByTestId('live-text')).toHaveText('Cleared: Language test slides · slide 2 of 3');
  } finally {
    await app.close();
  }
});
