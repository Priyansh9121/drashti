import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { chooseMenuItem, launchApp, OWN_APPEARANCE, operatorPage, operatorReady } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * A dialog's header (alpha.27, ui-dialogs11; the owner, 9 Dec: "i still see a lot of UI mis-center in the app"): its
 * close button and its other header buttons centred on the title's first line, within half a pixel. Until rc6 they
 * sat at the top of the header beside the title, a 32 px button against a 24.75 px line, 3.75 px below the title's
 * middle, in every dialog (ui/Dialog.tsx). A title on two lines keeps them on its first. The buttons keep their 32 px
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
    which === 'depth-dark' ? 'black' : 'white',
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
      await dialog
        .locator('header h2')
        .evaluate(
          (h2) => (h2.textContent = 'Placeholder title long enough to go onto a second line '.repeat(3)),
        );
      const long = await headerGeometry(dialog);
      expect(long.lines, 'the placeholder title takes more than one line').toBeGreaterThan(1);
      expectCentred(long, `a ${String(long.lines)}-line title, ${which}`);
    } finally {
      await app.close();
    }
  });
