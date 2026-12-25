import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import {
  chooseMenuItem,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type OutputGlobals,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { livelyOnAChip } from '../helpers/seeing/watch-movement';

/*
 * The first start (Session 26g): once per library, the lamp lights, then a welcome with three
 * choices. Set Up Screens… opens the wizard; Skip for now leaves the empty places to lead; Try a
 * practice show first puts placeholder slides on the operator's screen only, and they reach no
 * output and change nothing in the show or the library. Never in Simple Mode; in Pro Mode, anyone's
 * (Session 54, E5: roles are gone).
 */

/**
 * A first start as a person meets it: the welcome on, and a new library without the tests' placeholder
 * presentations (Session 50: an operator's new library has none; as helpers.ts's NO_PLACEHOLDERS), so the middle
 * behind the welcome has nothing chosen.
 */
const FIRST = { DRASHTI_TEST_NO_WIZARD: '0', DRASHTI_TEST_SEED_PLACEHOLDERS: '' };

const engine = (win: Page) =>
  win.evaluate(async () => {
    const snap = await (globalThis as PageGlobals).drashti.engine.snapshot();
    return {
      rev: snap.rev,
      live: snap.state.live,
      blackout: snap.state.blackout,
      wallpaper: snap.state.wallpaper,
    };
  });

/** The enabled primary buttons in the window, outside dialogs, by their words. */
const primaries = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll<HTMLButtonElement>('[data-variant="primary"]')]
      .filter((b) => !b.disabled && b.offsetParent !== null && !b.closest('[aria-modal="true"]'))
      .map((b) => {
        // The progress button keeps its inactive Done face in aria-hidden paint.
        const label = b.cloneNode(true) as HTMLElement;
        label.querySelectorAll('[aria-hidden="true"]').forEach((paint) => paint.remove());
        return label.textContent.trim();
      }),
  );

/** The drawn lamp and the card round it, as seen in every frame until the lamp's picture alone is left. */
interface LampSeen {
  flame?: { names: string; delays: string; seen: boolean };
  drawn?: { x: number; y: number; width: number; height: number };
  /** The card's own top and height, each once: by its layout, which its rise does not touch. */
  cards: string[];
  over: boolean;
}
type LampWindow = typeof globalThis & { lampSeen?: LampSeen };

function watchLamp(): void {
  const seen: LampSeen = { cards: [], over: false };
  (globalThis as LampWindow).lampSeen = seen;
  const look = () => {
    const panel = document.querySelector<HTMLElement>('[data-testid="welcome"]');
    const flame = panel?.querySelector('[data-testid="lit-lamp"] .lamp-flame');
    const b = panel?.querySelector('[data-art="emblem-welcome"]')?.getBoundingClientRect();
    if (panel && flame && b && !seen.drawn) {
      const { animationName: names, animationDelay: delays } = getComputedStyle(flame);
      seen.flame = { names, delays, seen: flame.checkVisibility() };
      const p = panel.getBoundingClientRect();
      seen.drawn = { x: b.x - p.x, y: b.y - p.y, width: b.width, height: b.height };
    }
    if (panel && seen.drawn) {
      const card = `${String(panel.offsetTop)} ${String(panel.offsetHeight)}`;
      if (!seen.cards.includes(card)) seen.cards.push(card);
      seen.over = !flame;
    }
    if (!seen.over) requestAnimationFrame(look);
  };
  look();
}

async function welcomeOf(
  app: ElectronApplication,
): Promise<{ win: Page; welcome: ReturnType<Page['getByTestId']> }> {
  const win = await operatorPage(app);
  const welcome = win.getByTestId('welcome');
  await expect(welcome).toBeVisible();
  return { win, welcome };
}

test('the lamp lights once, then Set Up Screens… opens the wizard at its Screens step; never again', async () => {
  const { app, userData } = await launchApp(FIRST);
  const { win, welcome } = await welcomeOf(app);
  // Seen from its page's own start: on a full computer the lamp had burnt down before a first look (25 Dec).
  await app.context().addInitScript(watchLamp);
  await win.reload();
  await expect(welcome.getByRole('heading', { name: 'Welcome to Drashti' })).toBeVisible();
  const lamp = welcome.getByTestId('lit-lamp');
  await expect(lamp).toHaveCount(0, { timeout: 10_000 });
  await expect.poll(() => win.evaluate(() => (globalThis as LampWindow).lampSeen?.over)).toBe(true);
  const { flame, drawn, cards } = await win.evaluate(
    () => (globalThis as LampWindow).lampSeen ?? { flame: undefined, drawn: undefined, cards: [] },
  );
  // The lamp lights over 1.4 s: its parts move in turn, all within --dur-light (the breath after it).
  expect(flame?.seen).toBe(true);
  expect(flame?.names).toBe('lamp-flame, lamp-breath');
  expect(flame?.delays.split(', ')[1]).toBe('1.4s');
  // The card keeps its place and its height as the picture comes (alpha.31: it shrank by 5 px and shifted by 2).
  expect(cards, 'the card, from the drawn lamp to its picture').toHaveLength(1);
  // Lit and breathed, the drawn lamp gives way to Drashti's Blender lamp (alpha.28, ui29 P13), 72 × 72, in the same box
  // (the drawing's 1.7 × 1.25 its size) at the same place in the welcome: nothing moves.
  // Its place in the welcome, the panel's box and the lamp's read in one look: the welcome comes in with a rise (4 px
  // over 180 ms, transient-motion.css), and two looks a moment apart could fall either side of a frame of it (GA28b's
  // Windows installed job, 12 Dec, 150778389326: the panel's then the lamp's, 32.935 against 33).
  const lampBox = welcome.locator('[data-art="emblem-welcome"]');
  const at = () =>
    welcome.evaluate((panel) => {
      const p = panel.getBoundingClientRect();
      const b = panel.querySelector('[data-art="emblem-welcome"]')?.getBoundingClientRect();
      return b ? { x: b.x - p.x, y: b.y - p.y, width: b.width, height: b.height } : null;
    });
  expect(drawn?.width).toBeCloseTo(72 * 1.7, 1);
  expect(drawn?.height).toBeCloseTo(90, 1);
  const picture = lampBox.locator('img');
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  const size = await picture.boundingBox();
  expect([size?.width, size?.height]).toEqual([72, 72]);
  const now = await at();
  expect(now?.width).toBeCloseTo(drawn?.width ?? 0, 1);
  expect(now?.height).toBeCloseTo(drawn?.height ?? 0, 1);
  expect(now?.x).toBeCloseTo(drawn?.x ?? 0, 1);
  expect(now?.y).toBeCloseTo(drawn?.y ?? 0, 1);
  await expectNoSeriousA11yIssues(win, 'the first start’s welcome');
  // The screens set themselves (Session 55): it says so, and Show on is gone. The one primary has the keyboard:
  // Set Up Screens…, whatever displays this computer has.
  await expect(welcome).toContainText('The screens set themselves');
  await expect(welcome.getByTestId('show-on')).toHaveCount(0);
  const primary = welcome.getByRole('button', { name: 'Set Up Screens…' });
  await expect(primary).toBeFocused();
  await expect(welcome.locator('[data-variant="primary"]')).toHaveCount(1);
  await welcome.getByRole('button', { name: 'Set Up Screens…' }).click();
  const wizard = win.getByTestId('setup-wizard');
  await expect(wizard.getByTestId('setup-step')).toHaveText('Screens');
  await expect(welcome).toHaveCount(0);
  await wizard.getByRole('button', { name: 'Close the setup' }).click();
  await app.close();
  // Kept with the library: the next start opens straight to the window.
  const again = await launchApp(FIRST, userData);
  const next = await operatorPage(again.app);
  await operatorReady(next);
  await expect(next.getByTestId('welcome')).toHaveCount(0);
  await expect(next.getByTestId('setup-wizard')).toHaveCount(0);
  await again.app.close();
});

test('with reduced motion the lamp is simply lit', async () => {
  // As a new install starts: the tests' own start is calm.
  const { app } = await launchApp({
    ...FIRST,
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
  });
  const { win, welcome } = await welcomeOf(app);
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  // Keep only the welcome picture's decode pending across reload. The actual first drawing then stays mounted while
  // Reduce motion is already on; no test-built drawing or guessed classes can stand in for its rendered parts.
  await win.addInitScript(() => {
    const decode = Reflect.get(HTMLImageElement.prototype, 'decode');
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => {
      release = done;
    });
    Object.defineProperty(window, '__releaseWelcomeArt', { value: release });
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this);
      if (this.srcset.includes('emblem-welcome')) await held;
    };
  });
  const lamp = welcome.getByTestId('lit-lamp');
  const drawnAgain = async () => {
    await win.reload();
    await expect(welcome).toBeVisible();
    await expect(lamp).toBeVisible();
    return lamp.evaluate((drawing) =>
      ['.lamp-flame', '.lamp-core', '.lamp-halo', '.lamp-bowl'].map((sel) => {
        const el = drawing.querySelector(sel);
        const st = el ? getComputedStyle(el) : null;
        return { sel, animation: st?.animationName, opacity: st?.opacity };
      }),
    );
  };
  // With movement allowed the same look sees each part light.
  await livelyOnAChip(win);
  for (const p of await drawnAgain()) expect(p.animation, `${p.sel}, movement allowed`).toMatch(/^lamp-/u);
  expect(await win.evaluate(() => document.getAnimations().length)).toBeGreaterThan(0);
  await win.emulateMedia({ reducedMotion: 'reduce' });
  for (const p of await drawnAgain())
    expect(p, p.sel).toEqual({ sel: p.sel, animation: 'none', opacity: '1' });
  await win.evaluate(() => {
    const release = Reflect.get(window, '__releaseWelcomeArt') as () => void;
    release();
  });
  await expect(welcome.locator('[data-art="emblem-welcome"] img')).toBeVisible();
  await expect(lamp).toHaveCount(0);
  expect(await win.evaluate(() => document.getAnimations().length)).toBe(0);
  await app.close();
});

test('Skip for now: the empty places lead, step 1’s Import… the one primary; never again', async () => {
  const { app, userData } = await launchApp(FIRST);
  const { win, welcome } = await welcomeOf(app);
  await welcome.getByRole('button', { name: 'Skip for now' }).click();
  await expect(welcome).toHaveCount(0);
  await expect(win.getByTestId('setup-wizard')).toHaveCount(0);
  const start = win.getByTestId('start-here');
  await expect(start).toBeVisible();
  await expect(start.getByTestId('start-step')).toHaveCount(3);
  // No lamp above the first steps since 11 Dec 2026 (the owner, of that diya and the empty places': "Both of
  // those"): no Blender picture, no drawing, its heading first. Since the alpha.28 UI pass (P8) the steps stand in
  // Today, under its Gujarati greeting. The welcome keeps its lamp (above).
  await expect(start.locator('[data-art], img, [data-testid="unlit-lamp"]')).toHaveCount(0);
  expect(await start.evaluate((el) => el.querySelector('h2, h3, svg, [data-art]')?.tagName)).toBe('H3');
  await expect(start.getByRole('heading', { name: 'Start here · 3 steps' })).toBeVisible();
  await expect(win.getByTestId('today').getByRole('heading', { level: 2 })).toHaveText('જય સ્વામિનારાયણ');
  // Step 1's Import… the one primary, whatever displays this computer has (Session 55: no Show on); step 3 says
  // the screens set themselves.
  expect(await primaries(win)).toEqual(['Import…']);
  await expect(start.getByRole('button', { name: 'Import…', exact: true })).toHaveAccessibleName('Import…');
  await expect(start.getByTestId('start-step').nth(2)).toContainText('The screens set themselves');
  await expect(start.getByTestId('show-on')).toHaveCount(0);
  await expectNoSeriousA11yIssues(win, 'the window after Skip for now');
  await app.close();
  const again = await launchApp(FIRST, userData);
  const next = await operatorPage(again.app);
  await operatorReady(next);
  await expect(next.getByTestId('welcome')).toHaveCount(0);
  await again.app.close();
});

test('the practice show: placeholder slides on this screen only, reaching no output and saving nothing', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ ...FIRST, DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  const { win, welcome } = await welcomeOf(app);
  // A hall screen is up (through the bridge, behind the welcome), showing nothing.
  await setUpScreen(win, 'Main Hall', 0);
  const output = await outputPage(app);
  await expect(output.getByTestId('output-root')).toBeVisible();
  // Ready to draw the show (its fonts in, its GPU warmed up: Session 27) before its first frame is waited for: on
  // a fresh CI Mac that took longer than the 10 s the frame gets (Session 57: a job's first test, the output's
  // page busy for 7 s).
  await outputReady(output);
  const beforeEngine = await engine(win);
  const library = () =>
    win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      return JSON.stringify([await d.library.listPresentations(), await d.playlists.tree()]);
    });
  const beforeLibrary = await library();
  const painted = () =>
    output.evaluate(() => ((globalThis as OutputGlobals).drashtiPaintLog ?? []).map((p) => p.rev));
  // The new output has drawn the show as it is (its first paint), before anything is measured.
  await expect.poll(async () => (await painted()).includes(beforeEngine.rev)).toBe(true);
  const beforePaints = await painted();
  const beforePicture = await output.screenshot();

  await welcome.getByRole('button', { name: 'Try a practice show first' }).click();
  await expect(welcome).toHaveCount(0);
  const banner = win.getByTestId('practice-banner');
  await expect(banner).toContainText('nothing is on the screens');
  await expectNoSeriousA11yIssues(win, 'the practice show');
  const thumbs = win.getByTestId('practice-thumb');
  await expect(thumbs).toHaveCount(5);
  // Next, Next, Back, B, F12 (the Wallpaper: Session 55, in the logo's place) and F1 work as in a show, on the window's
  // own LIVE.
  await win.keyboard.press('ArrowRight');
  await expect(thumbs.nth(0)).toHaveAttribute('aria-current', 'true');
  await expect(win.getByTestId('live-preview')).toContainText('Practice slide one');
  await win.keyboard.press('ArrowRight');
  await expect(thumbs.nth(1)).toHaveAttribute('aria-current', 'true');
  await win.keyboard.press('ArrowLeft');
  await expect(thumbs.nth(0)).toHaveAttribute('aria-current', 'true');
  await win.keyboard.press('b');
  await expect(win.getByTestId('blackout-button')).toHaveText(/Black-out is on/u);
  await win.keyboard.press('b');
  await win.keyboard.press('F12');
  await expect(win.getByTestId('wallpaper-button')).toHaveText(/Wallpaper is on/u);
  await win.keyboard.press('F12');
  await expect(win.getByTestId('wallpaper-button')).toHaveText(/^Wallpaper/u);
  await win.keyboard.press('F1');
  await expect(win.getByTestId('put-back')).toBeVisible();
  await win.getByTestId('put-back').click();
  await expect(thumbs.nth(0)).toHaveAttribute('aria-current', 'true');
  // Under Black-out, Clear all, then Put it back: the slide back under Black-out, still on, as in a show
  // (QA24-OOPS-COVERS); off again, the slide is there.
  await win.keyboard.press('b');
  await expect(win.getByTestId('blackout-button')).toHaveText(/Black-out is on/u);
  await win.keyboard.press('F1');
  await win.getByTestId('put-back').click();
  await expect(thumbs.nth(0)).toHaveAttribute('aria-current', 'true');
  await expect(win.getByTestId('blackout-button')).toHaveText(/Black-out is on/u);
  await win.keyboard.press('b');
  await expect(win.getByTestId('blackout-button')).not.toHaveText(/Black-out is on/u);
  await expect(win.getByTestId('live-preview')).toContainText('Practice slide one');
  await thumbs.nth(3).click();
  await expect(thumbs.nth(3)).toHaveAttribute('aria-current', 'true');

  // None of it reached the show: the engine, the output's pages and picture, and the library as they were.
  expect(await engine(win)).toEqual(beforeEngine);
  expect(await painted()).toEqual(beforePaints);
  expect((await output.screenshot()).equals(beforePicture)).toBe(true);
  expect(await library()).toBe(beforeLibrary);

  // Leaving it comes back to the welcome.
  await win.getByTestId('practice-leave').click();
  await expect(win.getByTestId('welcome')).toBeVisible();
  await expect(banner).toHaveCount(0);
  expect(await engine(win)).toEqual(beforeEngine);
  await app.close();
});

test('View › Set Up Screens… still opens the wizard, from the practice show too', async () => {
  const { app } = await launchApp(FIRST);
  const { win, welcome } = await welcomeOf(app);
  await welcome.getByRole('button', { name: 'Try a practice show first' }).click();
  await expect(win.getByTestId('practice-banner')).toBeVisible();
  await chooseMenuItem(app, 'set-up-screens');
  // Straight to the displays (Session 44).
  await expect(win.getByTestId('setup-wizard').getByTestId('setup-step')).toHaveText('Screens');
  await expect(win.getByTestId('practice-banner')).toHaveCount(0);
  await app.close();
});

test('never in Simple Mode; never answered, it comes again when Drashti starts again in Pro Mode, for anyone (Session 54, E5: no role keeps it away)', async () => {
  const { app, userData } = await launchApp(FIRST);
  const { win, welcome } = await welcomeOf(app);
  await welcome.getByRole('button', { name: 'Try a practice show first' }).click();
  const state = () => win.evaluate(() => (globalThis as PageGlobals).drashti.setup.state());
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await expect(win.getByTestId('welcome')).toHaveCount(0);
  await expect(win.getByTestId('practice-banner')).toHaveCount(0);
  expect(await state()).toMatchObject({ firstRun: false, welcome: false });
  await app.close();
  // Started again after a clean quit: Pro Mode, with nothing to type and no button saying who is at the
  // controls. The practice show never answered the welcome, so it comes again, and nothing asks for a PIN.
  const again = await launchApp(FIRST, userData);
  const next = await operatorPage(again.app);
  await operatorReady(next);
  expect(await next.evaluate(() => (globalThis as PageGlobals).drashti.app.getMode())).toBe('pro');
  await expect(next.getByTestId('role-chip')).toHaveCount(0);
  expect(await next.evaluate(() => (globalThis as PageGlobals).drashti.setup.state())).toMatchObject({
    firstRun: true,
    welcome: true,
  });
  await expect(next.getByTestId('welcome')).toBeVisible();
  await expect(next.getByRole('dialog')).toHaveCount(1);
  await again.app.close();
});
