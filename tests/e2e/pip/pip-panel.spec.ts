import { DEFAULT_LIGHT, DEFAULT_DARK } from '../helpers/seeing/approved-appearance-axis';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Locator, type Page, test } from '@playwright/test';
import type { PipPlace } from '../../../src/shared/engine/state';
import { pipRect } from '../../../src/renderer/src/render/pip-box/pip';
import { pipSwapMs } from '../../../src/shared/pip/pip';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import { answersLate } from '../every-colour/cards';
import {
  chooseMenuItem,
  closeLibrary,
  holdStill,
  importAndGetIds,
  launchApp,
  operatorPage,
  openLibrary,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
  windowShowing,
} from '../helpers/helpers';
import { drawPicture, engineState, goLive, makeSlides, plain } from '../helpers/shows/placeholder-slides';
import { smallestContent, sizeWindow } from '../helpers/seeing/fit-sweep';
import { cutOff, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { selectLiveTool } from '../helpers/seeing/live-tools';
import { practiceDialog, practicePlaylist, proModeAgain, simpleModeWithPip } from './pip-window';

/*
 * Picture in Picture's panel beside LIVE (alpha.27, pipux10; the owner, 9 Dec 2026: "it was hard for users to figure
 * out how to use it, even with the guide, a user should be able to use it very easily"). One panel in the Picture in
 * Picture tool's place under LIVE, nothing modal, so LIVE stays in view and the show's keys keep working: three tiles
 * (Camera, Picture or video, The slides), one "Show on the screens" right under them with a line saying what it does or
 * why it can't, a red "On the screens now" block with "Swap big and small" and "Take off" while a box is up, four
 * corners and three sizes that act at once while it is up, and "More choices…" for the dialog. A new thing in a box
 * that is up waits for "Put this in instead" (the lead's answer 2). Its tool in the rail opens it; since alpha.28 (P6,
 * P7, P8: the owner on 10 Dec, "a button in the top bar only, opening a simple window") the top bar, Tools › Picture
 * in Picture… and LIVE's Change… open Picture in Picture's own window instead (ui-pip-window.spec.ts), and the
 * bottom strip has no Picture in Picture (alpha.27's answer 3 had them all open the panel); the practice show has no
 * panel and they open the dialog, where nothing that reaches the hall can be pressed (review9, rc4/rc5). Simple Mode
 * kept its section and dialog until alpha.31; it has the button at the top alone since, as Pro Mode.
 * Since the owner's look of 11 Dec 2026 ~18:27 ("remove picture in picture from right side. only keep on top."; it replaced
 * his "Keep both for 28") Pro Mode has no Picture in Picture tool, so no panel: each test that drove the panel drives
 * the window the top bar opens instead, with the same checks on the engine, the hall and the window's own controls
 * (HANDOVER-owner-pipspecs.md maps each one). The panel's first-time hint, and the last thing put in coming first
 * next time, are the window's too since (HANDOVER-owner-pipgaps.md: the lead, 11 Dec ~20:2x, "removing PiP from the
 * tools mustn't cost the operator anything"). LIVE standing over a tall open panel is checked with Chat since, the
 * tallest panel under LIVE (the lead, 11 Dec ~20:2x: the same sizes and the same LIVE-stands checks).
 * Chromium's fake camera (DRASHTI_TEST_FAKE_DEVICES), placeholder names and generated pictures only. Quiet: the hall's
 * screen as a window.
 */

const WINDOWED = { DRASHTI_WINDOWED_OUTPUTS: '1' };
const CAMERA = { ...WINDOWED, DRASHTI_TEST_FAKE_DEVICES: '1' };

/**
 * Scrollbars that take room, as Windows' and CI's Mac VM's do: a Mac with a trackpad floats them over the page, so on
 * a Mac this start asks AppKit for classic ones through its own argument domain (-AppleShowScrollBars Always), for
 * this one process only. Electron takes the first argument that is not a switch as the app, so the app comes first.
 */
function classicBars(): string[] {
  if (process.platform !== 'darwin') return [];
  return [process.env['DRASHTI_E2E_APP_DIR'] ?? '.', '-AppleShowScrollBars', 'Always'];
}

/** The two sizes every newcomer check is made at (CI's operator window, and a laptop's). */
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
] as const;
/** Both looks: CI's light runners and its Black job. */
const LOOKS = [DEFAULT_LIGHT.id, DEFAULT_DARK.id] as const;

type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
type Size = 'small' | 'medium' | 'large';

/** The words checked here (test-owned: never read from the product). */
const WORDS = {
  practice: 'Practice is on: Picture in Picture works the hall’s screens. Stop practising first.',
  takeOff: 'Take off',
  /** Take off's name for a screen reader (the bottom strip's lit button had the same until alpha.28). */
  takeOffName: 'Take off Picture in Picture',
  gotIt: 'Got it',
} as const;

const TILES = ['Camera', 'Picture or video', 'The slides'] as const;
const CORNER_NAMES: Record<Corner, string> = {
  'top-left': 'Top left',
  'top-right': 'Top right',
  'bottom-left': 'Bottom left',
  'bottom-right': 'Bottom right',
};
const SIZE_NAMES: Record<Size, string> = { small: 'Small', medium: 'Medium', large: 'Large' };

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** The box as the engine has it now. */
const pipNow = async (win: Page) => (await engineState(win)).layers.pip;

/** The slide LIVE is on. */
const slideNow = async (win: Page) => (await engineState(win)).live.slideIndex;

/** Chromium's fake camera's name, as Media's Video inputs would offer it. */
async function fakeCamera(win: Page): Promise<string> {
  const label = await win.evaluate(async () => {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.find((d) => d.kind === 'videoinput' && d.label !== '')?.label ?? '';
  });
  return label || 'fake_device_0';
}

/** A camera named under Video inputs (the fake one): its id. */
async function addCamera(win: Page, name = 'Placeholder camera'): Promise<string> {
  const device = await fakeCamera(win);
  return win.evaluate(
    async ({ name, device }) => {
      const made = await (globalThis as PageGlobals).drashti.videoInputs.add({ name, device, fit: 'fit' });
      if (!made.ok) throw new Error(made.message);
      return made.view.inputs.find((i) => i.name === name)?.id ?? '';
    },
    { name, device },
  );
}

/** Placeholder words up on LIVE, `count` slides, the first up. */
async function wordsUp(win: Page, count = 4): Promise<string> {
  const slides = await makeSlides(
    win,
    'Placeholder panel words',
    Array.from({ length: count }, (_, i) => ({ words: `Placeholder words ${String(i + 1)}` })),
    { kind: 'cut', durationMs: 0 },
  );
  // Chosen in the library too, as an operator's would be: with another presentation chosen and not live, Next starts
  // that one at its first slide instead of going on (operator/actions.ts).
  const sheet = await openLibrary(win);
  const row = sheet.getByTestId('presentation-row').filter({ hasText: 'Placeholder panel words' });
  await row.click();
  await expect(row).toHaveAttribute('aria-current', 'true');
  await closeLibrary(win);
  await goLive(win, slides, 0);
  await expect.poll(() => slideNow(win)).toBe(0);
  return slides;
}

/** The hall's screen (as a window) and its output page. */
async function hallScreen(app: ElectronApplication, win: Page): Promise<Page> {
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  return hall;
}

/** What the hall's screen draws of the box, or null. */
function hallBox(hall: Page) {
  return hall.evaluate(() => {
    const box = document.querySelector<HTMLElement>('[data-testid="pip-box"]');
    const scene = document.querySelector<HTMLElement>('[data-testid="scene"]');
    return box
      ? {
          canvas: scene?.dataset['canvas'] ?? '',
          source: box.dataset['pipSource'] ?? '',
          corner: box.dataset['pipCorner'] ?? '',
          size: box.dataset['pipSize'] ?? '',
          swapped: box.dataset['pipSwapped'] ?? '',
          rect: box.dataset['pipRect'] ?? '',
        }
      : null;
  });
}

/** Where the box should be on a screen of this canvas ("1920x1080"), as its marks write it. */
function rectOn(canvas: string, place: Pick<PipPlace, 'corner' | 'size'>): string {
  const [width = 1920, height = 1080] = canvas.split('x').map(Number);
  const r = pipRect(
    { corner: place.corner, x: 0, y: 0, size: place.size, border: true, rounded: true, motion: 'fade' },
    {
      width,
      height,
    },
  );
  return `${String(r.x)},${String(r.y)},${String(r.width)},${String(r.height)}`;
}

/**
 * Chat: the tallest panel that still opens under LIVE in Pro Mode since Picture in Picture left its tools (the owner, 11
 * Dec 2026 ~18:27: "remove picture in picture from right side. only keep on top."; ui-live-size.spec.ts TALL_PANELS),
 * with its messages the part LIVE measures (data-live-whole, operator/live/live-stand.ts wholeNeeds). The checks of LIVE
 * standing over a tall open panel are made with it since (the lead, 11 Dec ~20:2x: "the same sizes and the same
 * LIVE-stands assertions"; HANDOVER-owner-pipgaps.md maps each).
 */
const CHAT_PART = '[data-testid="tool-slot-chat"] [data-live-whole]';
const chatButton = (win: Page) => win.getByTestId('tool-rail-chat');
const chatPart = (win: Page) => win.locator(CHAT_PART);

/** Chat opened from Pro Mode's tools, its messages drawn. */
async function openChat(win: Page): Promise<void> {
  await selectLiveTool(win, 'chat');
  await expect(chatPart(win)).toBeVisible();
}

/*
 * LIVE standing in Pro Mode since alpha.29. Pro mounts no LiveColumn, so there is no `live-column` and no `data-still`
 * verdict there (d10581c36 "Mount native arrangement composition in operator App": LiveColumn is Simple Mode's alone,
 * SimpleApp.tsx): LIVE is the arranged monitor (`arrangement-live`) in its own grid slot, the open tool in its own
 * `tool` slot under it, scrolling in `tool-drawer-scroll`, and the Sound desk in its slot at the column's foot
 * (2d2aa5976 "Build live monitor and canonical arranged tool host"; BUILD-SPEC.md:359-372, §5: the desk is fixed there,
 * "never scrolls and never moves"). The equal of "LIVE stands", lead-approved, 16 Dec (SC-SPECS2B-REPORT.md "Needs
 * owner", pip-panel): the live slot whole (scrollHeight <= clientHeight) and unscrolled (scrollTop 0), `live-preview`
 * in the viewport at ratio 1, and the boxes of `arrangement-live`, `live-preview`, `show-back`, `show-next` and the desk
 * slot equal before and after (a tool opening, a box going up, a message coming). "LIVE gives way" (the whole column
 * scrolling, data-still false) has no Pro state: its precondition becomes the open tool's content overflowing its
 * drawer, with no scroll event on the live slot or on `arrangement-live`. Simple Mode keeps LiveColumn (unchanged here).
 */
const LIVE_SLOT = '[data-arrangement-slot="live"]';
const TOOL_SLOT = '[data-arrangement-slot="tool"]';
const DESK_SLOT = '[data-arrangement-slot="desk"]';
const LIVE_PICTURE = `${LIVE_SLOT} [data-testid="live-preview"]`;
/** The boxes that stay where they are while LIVE stands: arranged LIVE, its picture, Back, Next, and the Sound desk. */
const LIVE_BOXES = {
  live: `${LIVE_SLOT} [data-testid="arrangement-live"]`,
  picture: LIVE_PICTURE,
  back: `${LIVE_SLOT} [data-testid="show-back"]`,
  next: `${LIVE_SLOT} [data-testid="show-next"]`,
  desk: DESK_SLOT,
} as const;
type LivePart = keyof typeof LIVE_BOXES;
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
type LiveBoxes = Partial<Record<LivePart, Box>>;
const ALL_LIVE_PARTS = Object.keys(LIVE_BOXES) as LivePart[];

/** Where each of `parts` is now (all of LIVE_BOXES by default); each must be drawn. */
async function liveBoxes(win: Page, parts: readonly LivePart[] = ALL_LIVE_PARTS): Promise<LiveBoxes> {
  const { boxes, missing } = await win.evaluate(
    (wanted) => {
      const boxes: Record<string, { x: number; y: number; width: number; height: number }> = {};
      const missing: string[] = [];
      for (const [name, selector] of wanted) {
        const r = document.querySelector(selector)?.getBoundingClientRect();
        if (r) boxes[name] = { x: r.x, y: r.y, width: r.width, height: r.height };
        else missing.push(name);
      }
      return { boxes, missing };
    },
    parts.map((part): [string, string] => [part, LIVE_BOXES[part]]),
  );
  if (missing.length > 0) throw new Error(`LIVE's parts not drawn: ${missing.join(', ')}`);
  return boxes;
}

/**
 * LIVE stands in Pro Mode (the lead-approved equal above): its place whole and unscrolled, its whole picture in the
 * window, and, given `before`, those boxes where they were.
 */
async function liveStands(win: Page, where: string, before?: LiveBoxes): Promise<void> {
  await expect
    .poll(
      () =>
        win
          .locator(LIVE_SLOT)
          .evaluate((slot) => ({ whole: slot.scrollHeight <= slot.clientHeight, scrollTop: slot.scrollTop })),
      { message: `${where}: LIVE stands, its place whole and unscrolled` },
    )
    .toEqual({ whole: true, scrollTop: 0 });
  await expect(win.locator(LIVE_PICTURE), `${where}: LIVE’s whole picture in sight`).toBeInViewport({
    ratio: 1,
  });
  if (before)
    expect(
      await liveBoxes(win, Object.keys(before) as LivePart[]),
      `${where}: LIVE, its picture, Back and Next, and the Sound desk where they were`,
    ).toEqual(before);
}

/** The scroll events on the live slot and on `arrangement-live`, as LiveScrollWatch keeps them in the page. */
interface LiveScrollWatch {
  pipPanelLiveScrolls?: { count: number; drawn: boolean; stop: AbortController };
}

/**
 * Counts the scroll events on the live slot and on `arrangement-live` from now on (Pro's equal of LIVE never giving
 * way, lead-approved, 16 Dec); the function returned stops and gives the count, two frames on (a scroll event is fired
 * with the next frame), or -1 if either was not drawn.
 */
async function watchLiveScrolls(win: Page): Promise<() => Promise<number>> {
  await win.evaluate((live) => {
    const g = globalThis as typeof globalThis & LiveScrollWatch;
    g.pipPanelLiveScrolls?.stop.abort();
    const stop = new AbortController();
    const parts = [
      document.querySelector(live),
      document.querySelector(`${live} [data-testid="arrangement-live"]`),
    ];
    const watch = { count: 0, drawn: parts.every((part) => part !== null), stop };
    for (const part of parts)
      part?.addEventListener(
        'scroll',
        () => {
          watch.count += 1;
        },
        { signal: stop.signal },
      );
    g.pipPanelLiveScrolls = watch;
  }, LIVE_SLOT);
  return () =>
    win.evaluate(
      () =>
        new Promise<number>((done) => {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const watch = (globalThis as typeof globalThis & LiveScrollWatch).pipPanelLiveScrolls;
              watch?.stop.abort();
              done(watch?.drawn ? watch.count : -1);
            }),
          );
        }),
    );
}

/**
 * Chat opened in a short window under a standing LIVE brings its newest messages into sight itself, as Picture in
 * Picture's panel brought its first part (the lead, 12 Dec 2026 ~00:2x, with the owner's rule that a tool's panel opens
 * under its button and is scrolled into view): the tools' box alone scrolls, so LIVE stands as it did and the column
 * itself never scrolls (ui-live-size.spec.ts), and the keyboard stays where the opening put it, on Chat's button.
 * The test scrolls nothing. alpha.29 (Pro Mode, lead-approved, 16 Dec): LIVE stands as liveStands has it (LiveColumn's
 * data-still before, d10581c36), its boxes where they were before Chat opened when `before` is given, and the column
 * that never scrolls is LIVE's own place, the live slot (LiveColumn's live-scroll before).
 */
async function cameIntoSight(win: Page, where: string, before?: LiveBoxes): Promise<void> {
  console.log(
    'FOCUS',
    where,
    await win.evaluate(() => {
      const el = document.activeElement;
      return el?.getAttribute('data-testid') ?? el?.tagName ?? 'none';
    }),
  );
  await seenWhole(chatPart(win), `${where}: Chat’s newest messages, in sight on opening`);
  await liveStands(win, `${where}: LIVE stands`, before);
  expect(
    await win.locator(LIVE_SLOT).evaluate((el) => el.scrollTop),
    `${where}: the column itself never scrolls`,
  ).toBe(0);
  await expect(chatButton(win), `${where}: the keyboard where the opening put it`).toBeFocused();
}

/** Chat folded (its button pressed again), so the next opening opens it afresh. */
async function closeChat(win: Page): Promise<void> {
  if ((await chatButton(win).getAttribute('aria-expanded')) === 'true') await chatButton(win).click();
  await expect(chatButton(win)).toHaveAttribute('aria-expanded', 'false');
  await expect(chatPart(win)).not.toBeVisible();
}

/** Whether a page is the Picture in Picture window's (pip.html, alpha.28 P8). */
function isPip(page: Page): boolean {
  try {
    return new URL(page.url()).pathname.endsWith('/pip.html');
  } catch {
    return false;
  }
}

/** The Picture in Picture window's page, if one is open. */
function pipWindows(app: ElectronApplication): Page[] {
  return app.windows().filter(isPip);
}

/**
 * The Picture in Picture window, found by its page (helpers.ts windowShowing, 30 s), never taken as the next "window"
 * event: another page can open first (the HEVC check's own, 2 s late in a restarted app under load, a28-prefinal s07),
 * and the event then names that page, which closes.
 */
const pipShowing = (app: ElectronApplication): Promise<Page> =>
  windowShowing(app, isPip, 'Picture in Picture');

/**
 * The Picture in Picture window's words (alpha.28 P8, pip/pip-window.ts; test-owned: never read from the product). Since
 * the owner's look of 11 Dec 2026 ~18:27 ("remove picture in picture from right side. only keep on top."; it replaced his
 * "Keep both for 28") the window, from the top bar, does every job the panel beside LIVE did: these tests drive it there.
 */
const WINDOW = {
  name: 'Picture in Picture window',
  nothing: 'Nothing small on the screens',
  goLive: 'Go live in Picture in Picture',
  // The panel's hint's second sentence, word for word, while the window shows the corners and sizes (the lead, 12 Dec).
  hintPlace: 'A corner or a size below moves it.',
  isLive: 'Live in Picture in Picture',
  instead: 'Put this in instead',
  goOff: 'Go off',
  swap: 'Swap big and small',
  more: 'Border and motion…',
  notYet: 'Nothing reaches the screens until you press Go live.',
  waits: 'What is on the screens stays until you press Put this in instead.',
  offLine: 'Go off takes only the box off: the picture, background and sound stay.',
  chooseFirst: 'Choose what to show small first.',
  noCamera:
    'No camera yet: add one in Drashti’s main window (Media, Video inputs), or choose a picture or video.',
  noMedia: 'No pictures or videos yet: import some in the Library first.',
} as const;

/** The window's parts, by its own test ids (pip/PipWindow.tsx, pip/PipLayoutSlot.tsx). */
function windowParts(pip: Page) {
  const kinds = pip.getByRole('radiogroup', { name: 'What to show small', exact: true });
  return {
    main: pip.getByRole('main', { name: WINDOW.name, exact: true }),
    state: pip.getByTestId('pip-window-state'),
    kinds,
    kind: (name: (typeof TILES)[number]) => kinds.getByRole('radio', { name, exact: true }),
    camera: pip.getByTestId('pip-window-input'),
    picture: pip.getByTestId('pip-window-media'),
    goLive: pip.getByTestId('pip-window-go-live'),
    goOff: pip.getByTestId('pip-window-go-off'),
    line: pip.getByTestId('pip-window-line'),
    swap: pip.getByTestId('pip-window-swap'),
    more: pip.getByTestId('pip-window-more'),
    look: pip.getByTestId('pip-window-look'),
    corner: (c: Corner) => pip.getByTestId(`pip-window-corner-${c}`),
    size: (s: Size) => pip.getByTestId(`pip-window-size-${s}`),
    hint: pip.getByTestId('pip-window-hint'),
    gotIt: pip.getByTestId('pip-window-hint-ok'),
  };
}

/** The top bar's Picture in Picture pressed: its one window (opened, or brought forward), nothing over LIVE. */
async function openWindow(app: ElectronApplication, win: Page): Promise<Page> {
  await win.getByTestId('open-pip').click();
  await pipShowing(app);
  await expect.poll(() => pipWindows(app).length, { message: 'one Picture in Picture window' }).toBe(1);
  const pip = pipWindows(app)[0];
  if (!pip) throw new Error('No Picture in Picture window');
  await expect(windowParts(pip).main).toBeVisible();
  await expect(win.getByTestId('pip-dialog'), 'no dialog over LIVE').toHaveCount(0);
  await expect(win.locator('[aria-modal="true"]'), 'nothing modal over LIVE').toHaveCount(0);
  return pip;
}

/** The window closed as its own close button does (the window's, not the page's). */
async function closeWindow(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('/pip.html'))
      ?.close();
  });
  await expect.poll(() => pipWindows(app).length).toBe(0);
}

/**
 * `part` wholly seen where it is now, with nothing scrolled by the test: no part of its box cut off by the window or by
 * any box around it that clips (window-size.ts cutOff). Polled, as the tool's opening may still be settling.
 */
async function seenWhole(part: Locator, what: string): Promise<void> {
  await expect(part, `${what} is drawn`).toBeVisible();
  await expect
    .poll(
      async () => {
        const cut = await cutOff(part);
        return Math.max(cut.height, cut.width) <= 0.5 ? 'whole' : JSON.stringify(cut);
      },
      { message: `${what} is seen whole without scrolling` },
    )
    .toBe('whole');
}

/** Effective opacity and colour of each control in `root`, and the forced palette's system colours. */
function forcedReadings(root: Locator) {
  return root.evaluate((node) => {
    const probe = document.createElement('span');
    probe.style.forcedColorAdjust = 'none';
    document.body.append(probe);
    const palette = [
      'CanvasText',
      'ButtonText',
      'GrayText',
      'Highlight',
      'HighlightText',
      'LinkText',
      'Canvas',
      'ButtonFace',
      'FieldText',
    ].map((colour) => {
      probe.style.color = colour;
      return getComputedStyle(probe).color;
    });
    probe.remove();
    const controls = [
      ...node.querySelectorAll<HTMLElement>('button, [role="radio"], select, a[href]'),
    ].filter((el) => el.getClientRects().length > 0);
    return {
      palette,
      controls: controls.map((el) => {
        let opacity = 1;
        for (let at: Element | null = el; at; at = at.parentElement)
          opacity *= Number(getComputedStyle(at).opacity);
        return {
          name: (el.getAttribute('aria-label') ?? el.innerText).trim().replace(/\s+/gu, ' '),
          disabled: el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true',
          opacity,
          colour: getComputedStyle(el).color,
        };
      }),
    };
  });
}

/** How a choice is drawn apart from the others in forced colours: its edge, outline and fill. */
const choiceLook = (choice: Locator) =>
  choice.evaluate((el) => {
    const s = getComputedStyle(el);
    return [
      s.borderTopStyle,
      s.borderTopWidth,
      s.borderTopColor,
      s.outlineStyle,
      s.outlineWidth,
      s.outlineColor,
      s.backgroundColor,
    ].join(' ');
  });

/**
 * Where the keyboard is, if inside Picture in Picture's window (its page's main; the panel's until the owner's "only keep
 * on top"): its name, and whether it shows the keyboard's ring.
 */
function focusInPanel(pip: Page) {
  return pip.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    const panel = document.querySelector('main[aria-label="Picture in Picture window"]');
    if (!el || !panel?.contains(el) || el === panel) return null;
    const s = getComputedStyle(el);
    const outline = s.outlineStyle !== 'none' && Number.parseFloat(s.outlineWidth) > 0;
    const shadow = s.boxShadow !== '' && s.boxShadow !== 'none';
    return {
      name: (el.getAttribute('aria-label') ?? el.innerText).trim().replace(/\s+/gu, ' '),
      id: el.dataset['testid'] ?? '',
      ring: el.matches(':focus-visible') && (outline || shadow),
    };
  });
}

/**
 * The window's Tab stops from its first to its last, by the keyboard alone. Its page holds nothing outside the window,
 * so Tab goes round it (it never leaves, as the panel's did into LIVE's column): Tab to its first stop, the chosen kind,
 * then on until the focus leaves it or comes round to that first stop again. Each stop's name and whether it showed
 * its ring.
 */
async function tabStops(pip: Page): Promise<{ name: string; id: string; ring: boolean }[]> {
  for (let i = 0; i < 30 && !(await focusInPanel(pip))?.id.startsWith('pip-window-kind-'); i++)
    await pip.keyboard.press('Tab');
  const stops: { name: string; id: string; ring: boolean }[] = [];
  for (let i = 0; i < 30; i++) {
    const at = await focusInPanel(pip);
    if (!at || at.id === stops[0]?.id) break;
    stops.push(at);
    await pip.keyboard.press('Tab');
  }
  return stops;
}

/** The stops among `expected` (test ids), in the order the keyboard met them (any others left out). */
const ordered = (stops: readonly { id: string }[], expected: readonly string[]) =>
  stops.map((s) => s.id).filter((id) => expected.includes(id));

test('the newcomer: the top bar opens Picture in Picture’s own window on the camera; one press puts it bottom right, Medium on the hall; a corner and a size move it at once; Swap big and small; Go off from the window and Take off from LIVE’s line; the top bar lit while it is up', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  const slides = await wordsUp(win);
  const inputId = await addCamera(win);
  const hall = await hallScreen(app, win);
  expect(await pipNow(win)).toBeNull();

  // 1. The top bar's Picture in Picture: its own window (the rail's tool opened the panel beside LIVE until the owner's
  // "only keep on top", 11 Dec 2026), nothing over LIVE.
  const pip = await openWindow(app, win);
  const w = windowParts(pip);
  await expect(win.getByTestId('live-preview')).toBeVisible();

  // 2. Camera chosen by itself (the one camera named), never The slides; one tab stop, the choices in plain words.
  await expect(w.kinds.getByRole('radio')).toHaveCount(3);
  for (const [i, name] of TILES.entries())
    await expect(w.kinds.getByRole('radio').nth(i), `choice ${String(i + 1)}`).toHaveAccessibleName(
      new RegExp(`^${name}`, 'u'),
    );
  await expect(w.kind('Camera')).toHaveAttribute('aria-checked', 'true');
  await expect(w.kind('The slides')).toHaveAttribute('aria-checked', 'false');
  await expect(w.camera).toHaveValue(inputId);
  await expect(w.camera.locator('option:checked')).toHaveText('Placeholder camera');
  await expect(w.goLive).toHaveText(WINDOW.goLive);
  await expect(w.goLive).toBeEnabled();
  // The line under it says what the button does; the first-time hint over the buttons says what to do (its own test
  // below).
  await expect(w.line).toHaveText(WINDOW.notYet);
  await expect(w.state).toContainText(WINDOW.nothing);
  await expect(w.goOff).toBeDisabled();
  await expect(w.swap).toBeDisabled();
  // Nothing reaches the hall before the button.
  expect(await pipNow(win)).toBeNull();
  expect(await hallBox(hall)).toBeNull();
  await settled(pip);
  await expectNoSeriousA11yIssues(pip, 'Picture in Picture’s window, nothing up');

  // 3. One press: the camera on the hall at the bottom right, Medium.
  await w.goLive.click();
  await expect
    .poll(async () => (await pipNow(win))?.source ?? null)
    .toMatchObject({ kind: 'input', inputId, name: 'Placeholder camera' });
  expect(await pipNow(win)).toMatchObject({
    swapped: false,
    place: { corner: 'bottom-right', size: 'medium' },
  });
  await expect.poll(async () => (await hallBox(hall))?.corner ?? null).toBe('bottom-right');
  const up = await hallBox(hall);
  expect(up).toMatchObject({ source: 'input', corner: 'bottom-right', size: 'medium', swapped: 'false' });
  expect(up?.rect).toBe(rectOn(up?.canvas ?? '', { corner: 'bottom-right', size: 'medium' }));
  await expect(
    hall.locator('[data-testid="pip-box"] [data-pip-picture="input"]'),
    'the camera itself, live',
  ).toHaveAttribute('data-input-state', 'live', { timeout: 15_000 });
  // The window stays open and says so in red at its top (LIVE, what, where, how big); LIVE shows the box.
  await expect(w.main).toBeVisible();
  await expect(w.state).toHaveAttribute('data-live', 'true');
  await expect(w.state).toContainText('LIVE');
  await expect(w.state).toContainText('Placeholder camera · bottom right, Medium');
  await expect(w.swap).toHaveText(WINDOW.swap);
  await expect(w.swap).toBeEnabled();
  await expect(w.goOff).toHaveText(WINDOW.goOff);
  await expect(w.goOff).toBeEnabled();
  // Nothing new to put in: the big button says it is live and cannot be pressed; its line says what Go off does.
  await expect(w.goLive).toHaveText(WINDOW.isLive);
  await expect(w.goLive).toHaveAttribute('aria-disabled', 'true');
  await expect(w.line).toHaveText(WINDOW.offLine);
  await expect(win.getByTestId('live-preview').getByTestId('pip-box')).toHaveCount(1);
  // The top bar's Picture in Picture lit while it is up (alpha.28 P6), its name the same.
  const topBar = win.getByTestId('open-pip');
  await expect(topBar).toHaveAttribute('data-live', 'true');
  await expect(topBar).toHaveAccessibleName('Picture in Picture');
  await expect(w.corner('bottom-right')).toHaveAttribute('aria-checked', 'true');
  await expect(w.size('medium')).toHaveAttribute('aria-checked', 'true');
  await settled(pip);
  await expectNoSeriousA11yIssues(pip, 'Picture in Picture’s window, a box up');

  // 4. A corner moves it at once, on the hall.
  await expect(w.corner('top-left')).toHaveAccessibleName(CORNER_NAMES['top-left']);
  await w.corner('top-left').click();
  await expect.poll(async () => (await pipNow(win))?.place.corner ?? null).toBe('top-left');
  await expect.poll(async () => (await hallBox(hall))?.corner ?? null).toBe('top-left');
  await expect(w.corner('top-left')).toHaveAttribute('aria-checked', 'true');
  await expect(w.corner('bottom-right')).toHaveAttribute('aria-checked', 'false');
  await expect(w.state).toContainText('Placeholder camera · top left, Medium');

  // 5. A size changes it at once, on the hall.
  await expect(w.size('large')).toHaveAccessibleName(new RegExp(`^${SIZE_NAMES.large}`, 'u'));
  await w.size('large').click();
  await expect.poll(async () => (await pipNow(win))?.place.size ?? null).toBe('large');
  await expect.poll(async () => (await hallBox(hall))?.size ?? null).toBe('large');
  await expect
    .poll(async () => {
      const moved = await hallBox(hall);
      return moved ? moved.rect === rectOn(moved.canvas, { corner: 'top-left', size: 'large' }) : false;
    })
    .toBe(true);
  await expect(w.size('large')).toHaveAttribute('aria-checked', 'true');
  await expect(w.state).toContainText('Placeholder camera · top left, Large');
  // Still the camera: a corner or a size never changes what is in it.
  expect((await pipNow(win))?.source).toMatchObject({ kind: 'input', inputId, name: 'Placeholder camera' });

  // 6. Swap big and small, and back.
  await w.swap.click();
  await expect.poll(async () => (await pipNow(win))?.swapped ?? null).toBe(true);
  await expect.poll(async () => (await hallBox(hall))?.swapped ?? null).toBe('true');
  await expect(w.state).toContainText(
    'Placeholder camera, swapped: it is big, the background is small · top left, Large',
  );
  // Back once the first swap is over by the engine's clock: one pressed while a swap still runs changes nothing
  // (Session 51, as pip.spec.ts waits).
  const swappedAt = (await pipNow(win))?.changed?.at ?? 0;
  await expect.poll(() => Date.now() - swappedAt).toBeGreaterThanOrEqual(pipSwapMs([]));
  await w.swap.click();
  await expect.poll(async () => (await pipNow(win))?.swapped ?? null).toBe(false);

  // 7a. Go off, from the window: only the box comes off; the window stays, ready to put one up again.
  await w.goOff.click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await expect.poll(() => hallBox(hall)).toBeNull();
  expect((await engineState(win)).layers.slide?.presentationId ?? null, 'the slide stays up').toBe(slides);
  await expect(w.main).toBeVisible();
  await expect(w.state).not.toHaveAttribute('data-live', 'true');
  await expect(w.state).toContainText(WINDOW.nothing);
  await expect(w.goLive).toHaveText(WINDOW.goLive);
  await expect(w.goLive).toBeEnabled();
  await expect(w.line).toHaveText(WINDOW.notYet);
  await expect(topBar).not.toHaveAttribute('data-live', 'true');

  // 7b. Up again with one press (where it was last: top left, Large), then off from LIVE's line.
  await w.goLive.click();
  await expect
    .poll(async () => (await pipNow(win))?.place ?? null)
    .toMatchObject({ corner: 'top-left', size: 'large' });
  await expect(topBar).toHaveAttribute('data-live', 'true');
  const liveTakeOff = win.getByTestId('live-pip-take-off');
  await expect(liveTakeOff).toHaveText(WORDS.takeOff);
  await expect(liveTakeOff).toHaveAttribute('title', new RegExp(`^${WORDS.takeOffName}`, 'u'));
  await liveTakeOff.click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await expect.poll(() => hallBox(hall)).toBeNull();
  expect((await engineState(win)).layers.slide?.presentationId ?? null, 'the slide stays up').toBe(slides);
  await expect(w.main, 'the window stays open with nothing up').toBeVisible();
  await expect(w.state).toContainText(WINDOW.nothing);
  await expect(w.goLive).toHaveText(WINDOW.goLive);
  await app.close();
});

test('Put this in instead: a new choice in the window while a box is up changes nothing on the hall until it is pressed; the last thing put in comes first next time', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  const inputId = await addCamera(win);
  const hall = await hallScreen(app, win);
  const pip = await openWindow(app, win);
  const w = windowParts(pip);
  await w.goLive.click();
  await expect
    .poll(async () => (await pipNow(win))?.source ?? null)
    .toMatchObject({ kind: 'input', inputId, name: 'Placeholder camera' });

  // The slides chosen while the camera is up: the button and its line say what will happen; the hall keeps the camera.
  await w.kind('The slides').click();
  await expect(w.kind('The slides')).toHaveAttribute('aria-checked', 'true');
  await expect(w.goLive).toHaveText(WINDOW.instead);
  await expect(w.goLive).toBeEnabled();
  await expect(w.line).toHaveText(WINDOW.waits);
  await expect(w.state).toContainText('Placeholder camera · bottom right, Medium');
  await holdStill(
    async () => {
      const source = (await pipNow(win))?.source;
      return (
        source?.kind === 'input' && source.inputId === inputId && (await hallBox(hall))?.source === 'input'
      );
    },
    800,
    'a choice alone never changes what is on the hall',
  );

  // Pressed: the slides in the box, in the same corner and size; the button says it is live, as nothing new is chosen.
  await w.goLive.click();
  await expect.poll(async () => (await pipNow(win))?.source ?? null).toEqual({ kind: 'slides' });
  await expect.poll(async () => (await hallBox(hall))?.source ?? null).toBe('slides');
  expect(await pipNow(win)).toMatchObject({ place: { corner: 'bottom-right', size: 'medium' } });
  await expect(w.goLive).toHaveText(WINDOW.isLive);
  await expect(w.goLive).toHaveAttribute('aria-disabled', 'true');
  await expect(w.line, 'the line says what Go off does').toHaveText(WINDOW.offLine);
  await expect(w.state).toContainText('The slides · bottom right, Medium');

  // The camera chosen again: Put this in instead again, until Go off; then Go live in Picture in Picture.
  await w.kind('Camera').click();
  await expect(w.goLive).toHaveText(WINDOW.instead);
  await w.goOff.click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await expect(w.goLive).toHaveText(WINDOW.goLive);
  await expect(w.line).toHaveText(WINDOW.notYet);

  // Opened again: the last thing put in the box this run (the slides) comes first.
  await closeWindow(app);
  const again = windowParts(await openWindow(app, win));
  await expect(again.kind('The slides')).toHaveAttribute('aria-checked', 'true');
  await app.close();
});

for (const look of LOOKS)
  test(`Picture in Picture’s window in ${look}, at the size it opens at and at its least: the choices, Go live in Picture in Picture and its line are seen on opening without scrolling; while a box is up, LIVE in red at its top with Swap big and small and Go off is too`, async () => {
    test.setTimeout(180_000);
    const { app } = await launchApp({ ...CAMERA, DRASHTI_TEST_APPEARANCE: look });
    const win = await operatorPage(app);
    await operatorReady(win);
    await wordsUp(win);
    await addCamera(win);
    // The operator window at CI's size, as the panel's check had it first (the window is a window of its own since).
    await sizeOperatorWindow(app, win, SIZES[0]);
    let pip = await openWindow(app, win);
    const opened = await pip.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    for (const size of [opened, await smallestContent(app, 'pip.html')]) {
      const where = `${look}, the window at ${String(size.width)} × ${String(size.height)}`;
      await sizeWindow(app, pip, 'pip.html', size);
      const w = windowParts(pip);

      // Opened, nothing up.
      await seenWhole(w.kinds, `${where}: the choices`);
      await seenWhole(w.goLive, `${where}: Go live in Picture in Picture`);
      await seenWhole(w.line, `${where}: the line under it`);
      await expect(w.line).toHaveText(WINDOW.notYet);

      // Up: LIVE in red at its top, its two buttons, all in view.
      await w.goLive.click();
      await expect.poll(async () => (await pipNow(win)) !== null).toBe(true);
      await expect(w.state).toHaveAttribute('data-live', 'true');
      await seenWhole(w.state, `${where}: LIVE at its top`);
      await seenWhole(w.swap, `${where}: Swap big and small`);
      await seenWhole(w.goOff, `${where}: Go off`);

      // Opened afresh while it is up (closed, then the top bar again): the same, without scrolling.
      await closeWindow(app);
      pip = await openWindow(app, win);
      await sizeWindow(app, pip, 'pip.html', size);
      const again = windowParts(pip);
      await seenWhole(again.state, `${where}, opened with a box up: LIVE at its top`);
      await seenWhole(again.swap, `${where}, opened with a box up: Swap big and small`);
      await seenWhole(again.goOff, `${where}, opened with a box up: Go off`);
      await seenWhole(again.kinds, `${where}, opened with a box up: the choices`);
      await again.goOff.click();
      await expect.poll(() => pipNow(win)).toBeNull();
    }
    await app.close();
  });

test('opened by the mouse, then brought forward by the keyboard: on the chosen kind, and an arrow there is no Next (alpha.31)', async () => {
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win, 6);
  await addCamera(win);
  const topBar = win.getByTestId('open-pip');
  await topBar.click();
  const pip = await pipShowing(app);
  const w = windowParts(pip);
  await expect(w.kind('Camera')).toHaveAttribute('aria-checked', 'true');
  await expect(pip.locator(':focus'), 'the mouse: nothing has the keyboard').toHaveCount(0);
  await topBar.focus();
  await win.keyboard.press('Shift+Tab');
  await win.keyboard.press('Tab');
  await expect(topBar).toBeFocused();
  await win.keyboard.press('Enter');
  await expect(w.kind('Camera')).toBeFocused();
  await pip.keyboard.press('ArrowRight');
  await expect(w.kind('Picture or video')).toHaveAttribute('aria-checked', 'true');
  expect(await slideNow(win), 'the slide stayed').toBe(0);

  // While it is up, after Swap, which the mouse pressed: it gave its keys to the show and still has the keyboard.
  await pip.keyboard.press('ArrowLeft');
  await w.goLive.click();
  await expect(w.state).toContainText('LIVE');
  await w.swap.click();
  await expect(w.swap).toBeFocused();
  await topBar.focus();
  await win.keyboard.press('Shift+Tab');
  await win.keyboard.press('Tab');
  await expect(topBar).toBeFocused();
  await win.keyboard.press('Enter');
  await expect(w.kind('Camera')).toBeFocused();
  await pip.keyboard.press('ArrowRight');
  await expect(w.kind('Picture or video')).toHaveAttribute('aria-checked', 'true');
  expect(await slideNow(win), 'the slide stayed after Swap too').toBe(0);
});

test('Go live and Swap keep the keyboard while their answer is on the way, and a second press then does nothing', async () => {
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win, 6);
  await addCamera(win);
  await win.getByTestId('open-pip').click();
  const pip = await pipShowing(app);
  const w = windowParts(pip);
  await expect(w.goLive).toBeEnabled();
  // A disabled button loses the keyboard at the next frame: the answer is held back for many.
  await answersLate(app, 'tools:command', 600);
  for (const key of [w.goLive, w.swap]) {
    await expect(key).toBeEnabled();
    await key.focus();
    await pip.keyboard.press('Enter');
    await expect(key).toHaveAttribute('aria-disabled', 'true');
    await expect(key, 'while the answer is on the way').toBeFocused();
    await pip.keyboard.press('Enter');
    if (key === w.goLive) await expect(w.state).toContainText('LIVE');
    else await expect.poll(async () => (await pipNow(win))?.swapped ?? null).toBe(true);
    await expect(key, 'and once it came').toBeFocused();
  }
  // The second press of Swap was not kept for later: the picture is still the big one well after its answer's time.
  const swappedAt = (await pipNow(win))?.changed?.at ?? 0;
  await expect.poll(() => Date.now() - swappedAt).toBeGreaterThanOrEqual(1500);
  expect((await pipNow(win))?.swapped).toBe(true);
  await expect(w.swap).toBeFocused();
});

test('by the keyboard alone: the window’s controls in order, each with its ring; the show’s keys keep working in LIVE’s window while it is open, and a choice the mouse made there never takes the arrow keys from Next', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win, 6);
  await addCamera(win);

  // From the top bar by the keyboard: Enter opens the window, the focus on the chosen kind (the panel's opening put it
  // there too).
  const topBar = win.getByTestId('open-pip');
  await topBar.focus();
  await win.keyboard.press('Shift+Tab');
  await win.keyboard.press('Tab');
  await expect(topBar).toBeFocused();
  expect(pipWindows(app), 'no window before Enter').toHaveLength(0);
  await win.keyboard.press('Enter');
  const pip = await pipShowing(app);
  const w = windowParts(pip);
  await expect(w.main).toBeVisible();
  await expect(w.kind('Camera')).toHaveAttribute('aria-checked', 'true');
  await expect(w.kind('Camera'), 'the focus on the chosen kind').toBeFocused();
  // The choices take the arrows: → chooses Picture or video, ← the camera again; no slide moves.
  await pip.keyboard.press('ArrowRight');
  await expect(w.kind('Picture or video')).toHaveAttribute('aria-checked', 'true');
  await expect(w.kind('Picture or video')).toBeFocused();
  await pip.keyboard.press('ArrowLeft');
  await expect(w.kind('Camera')).toHaveAttribute('aria-checked', 'true');
  expect(await slideNow(win), 'the arrows chose a choice; the slide stayed').toBe(0);

  // Nothing up: the chosen kind (one stop for three), which camera, the chosen corner (one stop for four), the chosen
  // size (one for three), Go live in Picture in Picture, Border and motion…; Go off and Swap cannot be pressed.
  const first = [
    'pip-window-kind-input',
    'pip-window-input',
    'pip-window-corner-bottom-right',
    'pip-window-size-medium',
    'pip-window-go-live',
    'pip-window-more',
  ];
  let stops = await tabStops(pip);
  expect(ordered(stops, first), JSON.stringify(stops)).toEqual(first);
  expect(stops.map((s) => s.id)).not.toContain('pip-window-go-off');
  expect(stops.map((s) => s.id)).not.toContain('pip-window-swap');
  for (const stop of stops) expect(stop.ring, `${stop.id || stop.name}: the keyboard's ring`).toBe(true);

  // Go live by Enter.
  await w.goLive.focus();
  await pip.keyboard.press('Shift+Tab');
  await pip.keyboard.press('Tab');
  await expect(w.goLive).toBeFocused();
  await pip.keyboard.press('Enter');
  await expect.poll(async () => (await pipNow(win))?.source.kind ?? null).toBe('input');

  // Up: the kind, the camera, the corner, the size, then Go live (saying it is live), Go off and Swap, Border and motion….
  const upOrder = [
    'pip-window-kind-input',
    'pip-window-input',
    'pip-window-corner-bottom-right',
    'pip-window-size-medium',
    'pip-window-go-live',
    'pip-window-go-off',
    'pip-window-swap',
    'pip-window-more',
  ];
  stops = await tabStops(pip);
  expect(ordered(stops, upOrder), JSON.stringify(stops)).toEqual(upOrder);
  for (const stop of stops) expect(stop.ring, `${stop.id || stop.name}: the keyboard's ring`).toBe(true);

  // The keyboard's own choices: Home on the corners (top left), End on the sizes (Large), each at once on the hall.
  await w.corner('bottom-right').focus();
  await pip.keyboard.press('Shift+Tab');
  await pip.keyboard.press('Tab');
  await expect(w.corner('bottom-right')).toBeFocused();
  await pip.keyboard.press('Home');
  await expect.poll(async () => (await pipNow(win))?.place.corner ?? null).toBe('top-left');
  await expect(w.corner('top-left')).toBeFocused();
  await pip.keyboard.press('Tab');
  await expect(w.size('medium')).toBeFocused();
  await pip.keyboard.press('End');
  await expect.poll(async () => (await pipNow(win))?.place.size ?? null).toBe('large');

  // The show's keys while the window is open, in LIVE's window (the window is a page of its own: the show's keys are
  // the operator's): Page Down is Next, Page Up is Back, and the box stays.
  await expect.poll(() => slideNow(win)).toBe(0);
  await win.keyboard.press('PageDown');
  await expect.poll(() => slideNow(win), { message: 'Page Down is Next with the window open' }).toBe(1);
  await win.keyboard.press('PageUp');
  await expect.poll(() => slideNow(win), { message: 'Page Up is Back with the window open' }).toBe(0);
  expect((await pipNow(win))?.place).toMatchObject({ corner: 'top-left', size: 'large' });

  // A corner, a size and a kind the MOUSE chose in the window keep the arrows and Space for the show: Next moves the
  // slide, never the box. The operator is back in LIVE's window by the mouse first, as a25-ui3-followups puts the mouse's
  // focus there: its focus had stayed on the top bar's Picture in Picture ↗, where the keyboard put it, and Space on a
  // button the keyboard focused presses it (a25 item 1). The panel's size click had moved it; the window's cannot.
  await win.getByTestId('live-preview').click();
  await w.corner('bottom-left').click();
  await expect.poll(async () => (await pipNow(win))?.place.corner ?? null).toBe('bottom-left');
  await win.keyboard.press('ArrowRight');
  await expect.poll(() => slideNow(win), { message: '→ after a corner was clicked is Next' }).toBe(1);
  await holdStill(
    async () => (await pipNow(win))?.place.corner === 'bottom-left',
    500,
    'the box stays where the mouse put it',
  );
  await w.size('small').click();
  await expect.poll(async () => (await pipNow(win))?.place.size ?? null).toBe('small');
  await win.keyboard.press('Space');
  await expect.poll(() => slideNow(win), { message: 'Space after a size was clicked is Next' }).toBe(2);
  await win.keyboard.press('ArrowLeft');
  await expect.poll(() => slideNow(win), { message: '← after a size was clicked is Back' }).toBe(1);
  expect((await pipNow(win))?.place).toMatchObject({ corner: 'bottom-left', size: 'small' });
  await w.kind('The slides').click();
  await win.keyboard.press('ArrowDown');
  await expect.poll(() => slideNow(win), { message: '↓ after a kind was clicked is Next' }).toBe(2);
  await expect(w.kind('The slides')).toHaveAttribute('aria-checked', 'true');
  expect((await pipNow(win))?.source.kind, 'what is in the box waits for its button').toBe('input');

  // LIVE's Next and Back stay pressable with the window open.
  await win.getByTestId('show-next').click();
  await expect.poll(() => slideNow(win)).toBe(3);

  // Go off by the keyboard.
  await w.goOff.focus();
  await pip.keyboard.press('Shift+Tab');
  await pip.keyboard.press('Tab');
  await expect(w.goOff).toBeFocused();
  await pip.keyboard.press('Enter');
  await expect.poll(() => pipNow(win)).toBeNull();
  await app.close();
});

test('a picture and no camera: opened by the mouse, Picture or video is chosen and nothing has the keyboard; opened by the keyboard, Picture or video has it, never Camera beside it (alpha.31)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-opening-'));
  const file = await drawPicture(win, join(dir, 'Placeholder picture.png'), plain('29,78,216'));
  expect((await importAndGetIds(win, [file]))[0]).toBeTruthy();
  let pip = await openWindow(app, win);
  await expect(windowParts(pip).kind('Picture or video')).toHaveAttribute('aria-checked', 'true');
  await expect(pip.locator(':focus'), 'nothing has the keyboard').toHaveCount(0);
  // From there Esc closes the window, and Tab goes to the chosen kind.
  const first = pip;
  await pip.keyboard.press('Escape').catch((error: unknown) => {
    // It closes at the key's press, before its release is answered.
    if (!first.isClosed()) throw error;
  });
  await expect.poll(() => pipWindows(app).length, { message: 'Esc closes it' }).toBe(0);
  pip = await openWindow(app, win);
  await expect(windowParts(pip).kind('Picture or video')).toHaveAttribute('aria-checked', 'true');
  await expect(pip.locator(':focus'), 'nothing has the keyboard').toHaveCount(0);
  await pip.keyboard.press('Tab');
  await expect(windowParts(pip).kind('Picture or video'), 'Tab goes to the chosen kind').toBeFocused();
  await closeWindow(app);
  const topBar = win.getByTestId('open-pip');
  await topBar.focus();
  await win.keyboard.press('Shift+Tab');
  await win.keyboard.press('Tab');
  await expect(topBar).toBeFocused();
  await win.keyboard.press('Enter');
  pip = await pipShowing(app);
  await expect(windowParts(pip).kind('Picture or video')).toHaveAttribute('aria-checked', 'true');
  await expect(windowParts(pip).kind('Picture or video'), 'the focus on the chosen kind').toBeFocused();
  await app.close();
});

test('opened by the keyboard while Media cannot be read: Space and the arrows pressed there are not Next until the mouse is pressed in it; a clicker’s Page Down is (alpha.31)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  let at = (await slideNow(win)) ?? 0;
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('library:list-media');
    ipcMain.handle('library:list-media', () => new Promise(() => undefined));
  });
  const topBar = win.getByTestId('open-pip');
  await topBar.focus();
  await win.keyboard.press('Shift+Tab');
  await win.keyboard.press('Tab');
  await expect(topBar).toBeFocused();
  await win.keyboard.press('Enter');
  const pip = await pipShowing(app);
  await expect(windowParts(pip).main).toBeVisible();
  await expect(pip.locator(':focus'), 'the chosen kind is not known').toHaveCount(0);
  for (const key of ['ArrowRight', 'ArrowDown', 'Space']) await pip.keyboard.press(key);
  await holdStill(async () => (await slideNow(win)) === at, 700, 'the slide stays');
  await pip.keyboard.press('PageDown');
  await expect.poll(() => slideNow(win), { message: 'a clicker’s is never lost' }).toBe(++at);
  await windowParts(pip).state.click();
  await pip.keyboard.press('Space');
  await expect
    .poll(() => slideNow(win), { message: 'Space after a press of the mouse is Next' })
    .toBe(at + 1);
  await app.close();
});

test('in forced colours the window keeps its controls whole in system colours, shows which kind, corner and size are chosen, and edges LIVE at its top', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  await addCamera(win);
  const pip = await openWindow(app, win);
  await pip.emulateMedia({ forcedColors: 'active' });
  const w = windowParts(pip);

  // A disabled Go live too: Picture or video with none imported.
  await w.kind('Picture or video').click();
  await expect(w.goLive).toBeDisabled();
  await expect(w.line).toHaveText(WINDOW.noMedia);
  let read = await forcedReadings(w.main);
  expect(read.controls.length).toBeGreaterThan(8);
  expect(read.controls.some((c) => c.disabled)).toBe(true);
  for (const control of read.controls) {
    expect(control.opacity, `${control.name}: whole`).toBe(1);
    expect(read.palette, `${control.name}: a system colour`).toContain(control.colour);
  }

  // The chosen one drawn apart from the rest, by its edge, outline or fill (not by a shadow, which forced colours drop).
  expect(await choiceLook(w.kind('Picture or video')), 'the chosen kind').not.toBe(
    await choiceLook(w.kind('Camera')),
  );
  expect(await choiceLook(w.corner('bottom-right')), 'the chosen corner').not.toBe(
    await choiceLook(w.corner('top-left')),
  );
  expect(await choiceLook(w.size('medium')), 'the chosen size').not.toBe(await choiceLook(w.size('small')));

  // Up: LIVE at its top has its edge drawn, and Go off and Swap are whole.
  await w.kind('Camera').click();
  await w.goLive.click();
  await expect.poll(async () => (await pipNow(win)) !== null).toBe(true);
  await expect(w.state).toHaveAttribute('data-live', 'true');
  // Go live's own command answered: the window holds Swap while a command of its is on its way, and hears the box go up
  // a frame before that command's answer (LIVE and Go off in that frame, Swap in the next).
  await expect(w.goLive, 'Go live’s own command answered').not.toHaveAttribute('disabled');
  const edge = await w.state.evaluate((el) => {
    const s = getComputedStyle(el);
    return { style: s.borderBottomStyle, width: Number.parseFloat(s.borderBottomWidth) };
  });
  expect(edge.style, 'LIVE at the top has an edge').not.toBe('none');
  expect(edge.width).toBeGreaterThanOrEqual(1);
  read = await forcedReadings(w.main);
  const names = read.controls.filter((c) => !c.disabled).map((c) => c.name);
  expect(names).toContain(WINDOW.goOff);
  expect(names).toContain(WINDOW.swap);
  for (const control of read.controls) {
    expect(control.opacity, `${control.name}: whole`).toBe(1);
    expect(read.palette, `${control.name}: a system colour`).toContain(control.colour);
  }
  await expectNoSeriousA11yIssues(pip, 'Picture in Picture’s window in forced colours', undefined, [
    'color-contrast',
  ]);
  await app.close();
});

test('the first-time hint says what to do, with Got it, and is shown once: gone after Got it (and after a restart), or after the first box goes up', async () => {
  // The panel's hint (alpha.27 A), in the window since the owner's "only keep on top" (11 Dec 2026): the same rule and
  // the same remembered answer, naming the window's own big button.
  test.setTimeout(150_000);
  const first = await launchApp(CAMERA);
  let win = await operatorPage(first.app);
  await operatorReady(win);
  await addCamera(win);
  let w = windowParts(await openWindow(first.app, win));
  await expect(w.hint).toBeVisible();
  await expect(w.hint).toContainText(WINDOW.goLive);
  await expect(w.hint, 'the classic box: its corners and sizes show').toContainText(WINDOW.hintPlace);
  await expect(w.gotIt).toBeVisible();
  await expect(w.gotIt).toHaveAccessibleName(WORDS.gotIt);
  expect((await w.gotIt.boundingBox())?.height ?? 0, 'Got it: a 24 px target').toBeGreaterThanOrEqual(24);
  await w.gotIt.click();
  await expect(w.hint).toHaveCount(0);
  await expect(w.goLive, 'Got it gone: the keyboard on the button it named').toBeFocused();
  await closeWindow(first.app);
  w = windowParts(await openWindow(first.app, win));
  await expect(w.hint, 'not again in this run').toHaveCount(0);
  await first.app.close();

  // The same library after a restart: still gone.
  const again = await launchApp(CAMERA, first.userData);
  win = await operatorPage(again.app);
  await operatorReady(win);
  w = windowParts(await openWindow(again.app, win));
  await expect(w.main).toBeVisible();
  await expect(w.hint, 'not again after a restart').toHaveCount(0);
  await again.app.close();

  // A new library: the hint, until the first box goes up without Got it.
  const fresh = await launchApp(CAMERA);
  win = await operatorPage(fresh.app);
  await operatorReady(win);
  await wordsUp(win);
  await addCamera(win);
  w = windowParts(await openWindow(fresh.app, win));
  await expect(w.hint).toBeVisible();
  // Its second sentence only while the corners and sizes show: a layout has none (PipLayoutSlot.tsx showsPlace).
  const layout = (name: string) =>
    w.main.getByTestId('pip-window-layout').getByRole('radio', { name, exact: true });
  await layout('Side by side').click();
  await expect(layout('Side by side')).toHaveAttribute('aria-checked', 'true');
  await expect(w.main.getByTestId('pip-window-place'), 'Side by side: no corners or sizes').toHaveCount(0);
  await expect(w.hint).toBeVisible();
  await expect(w.hint, 'Side by side: no corners or sizes to name').not.toContainText(WINDOW.hintPlace);
  await layout('Slides big, speaker small').click();
  await expect(w.main.getByTestId('pip-window-place')).toBeVisible();
  await expect(w.hint, 'the classic box again').toContainText(WINDOW.hintPlace);
  await w.goLive.click();
  await expect.poll(async () => (await pipNow(win)) !== null).toBe(true);
  await expect(w.hint, 'gone once a box is up').toHaveCount(0);
  await w.goOff.click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await closeWindow(fresh.app);
  w = windowParts(await openWindow(fresh.app, win));
  await expect(w.hint, 'not again').toHaveCount(0);
  await fresh.app.close();
});

test('no camera: nothing chosen by itself in the window and its line says to choose; Camera says where to add one; a picture imported comes first instead (never The slides)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  let pip = await openWindow(app, win);
  const w = windowParts(pip);

  // No camera and no pictures: no kind chosen; the button can't be pressed and the line says why.
  for (const tile of TILES) await expect(w.kind(tile), tile).toHaveAttribute('aria-checked', 'false');
  await expect(w.goLive).toBeDisabled();
  await expect(w.line).toHaveText(WINDOW.chooseFirst);

  // Camera: none yet, and where to add one (the panel's Add a camera… button has no window equivalent: the line names
  // the main window's Media, Video inputs; listed in HANDOVER-owner-pipspecs.md).
  await w.kind('Camera').click();
  await expect(w.camera, 'no list of none').toHaveCount(0);
  await expect(w.goLive).toBeDisabled();
  await expect(w.line).toHaveText(WINDOW.noCamera);

  // Picture or video: none yet either.
  await w.kind('Picture or video').click();
  await expect(w.picture, 'no list of none').toHaveCount(0);
  await expect(w.goLive).toBeDisabled();
  await expect(w.line).toHaveText(WINDOW.noMedia);

  // The slides are always there.
  await w.kind('The slides').click();
  await expect(w.goLive).toBeEnabled();
  await expect(w.goLive).toHaveText(WINDOW.goLive);
  expect(await pipNow(win)).toBeNull();

  // A picture imported, still no camera: opened afresh, Picture or video comes first, not The slides.
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-panel-'));
  const [pictureId = ''] = await importAndGetIds(win, [
    await drawPicture(win, join(dir, 'Placeholder picture.png'), plain('29,78,216')),
  ]);
  await closeWindow(app);
  pip = await openWindow(app, win);
  const again = windowParts(pip);
  await expect(again.kind('Picture or video')).toHaveAttribute('aria-checked', 'true');
  await expect(again.kind('The slides')).toHaveAttribute('aria-checked', 'false');
  await expect(again.picture).toHaveValue(pictureId);
  await expect(again.goLive).toBeEnabled();
  await expect(again.line).toHaveText(WINDOW.notYet);
  await closeWindow(app);

  await app.close();
});

test('with nothing to put in, Simple Mode’s window chooses nothing by itself and says so in Simple Mode’s words, Go live not pressable; the dialog (while practising) the same, Show in the box not pressable', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  await simpleModeWithPip(win);
  const pip = await openWindow(app, win);
  const w = windowParts(pip);
  for (const tile of TILES) await expect(w.kind(tile), tile).toHaveAttribute('aria-checked', 'false');
  await expect(w.goLive).toBeDisabled();
  await expect(w.line).toHaveText(WINDOW.chooseFirst);
  // Simple Mode adds no camera and has no Library, so its lines name neither.
  await w.kind('Camera').click();
  await expect(w.goLive).toBeDisabled();
  await expect(w.line).toHaveText('No camera yet: one is added in Pro Mode. Or choose a picture or video.');
  await w.kind('Picture or video').click();
  await expect(w.goLive).toBeDisabled();
  await expect(w.line).toHaveText('No pictures or videos yet: add some to the playlist first.');
  await closeWindow(app);
  await proModeAgain(win);

  const more = await practiceDialog(win, await practicePlaylist(win));
  for (const kind of ['input', 'media', 'slides'])
    await expect(more.getByTestId(`pip-kind-${kind}`), kind).toHaveAttribute('aria-checked', 'false');
  await expect(more.getByTestId('pip-choose-first')).toHaveText('Choose what goes in the box first.');
  await expect(more.getByTestId('pip-show')).toBeDisabled();
  await more.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(more).toHaveCount(0);
  await app.close();
});

// No Picture in Picture among Pro Mode's tools since the owner's look of 11 Dec 2026 ~18:27 ("remove picture in picture
// from right side. only keep on top."; it replaced his "Keep both for 28"): the panel and its More choices… went with the
// rail's tool, whose every job the window does (HANDOVER-owner-tools.md). The dialog only chooses and previews, while
// practising: Simple Mode's section, which put a box up from it, went in alpha.31 (the Simple Mode test below).
test('the ways in (alpha.28 P8): the top bar, Tools › Picture in Picture… and LIVE’s Change… open Picture in Picture’s own window, never a panel or the dialog; none among the tools, only on top', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  await addCamera(win);

  // The top bar and the Tools menu: the one window, nothing beside LIVE or over it in this one.
  const opened = async (how: string, open: () => Promise<void>) => {
    await open();
    await pipShowing(app);
    await expect.poll(() => pipWindows(app).length, { message: `${how}: one window` }).toBe(1);
    await expect(win.getByTestId('pip-panel'), `${how}: no panel`).toHaveCount(0);
    await expect(win.getByTestId('pip-dialog'), `${how}: no dialog`).toHaveCount(0);
  };
  await opened('the top bar', () => win.getByTestId('open-pip').click());
  await opened('Tools › Picture in Picture…', () => chooseMenuItem(app, 'tools-picture-in-picture'));
  // Opened again while open: still the one window.
  await opened('Tools › Picture in Picture… again', () => chooseMenuItem(app, 'tools-picture-in-picture'));
  // Closed as its own close button does (the window's, not the page's).
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('/pip.html'))
      ?.close();
  });
  await expect.poll(() => pipWindows(app).length).toBe(0);

  // Only on top: no Picture in Picture among the tools, so no panel and no More choices… in this window.
  const tools = win.getByRole('toolbar', { name: 'Tools', exact: true });
  await expect(tools).toBeVisible();
  await expect(tools.getByRole('button', { name: 'Audio', exact: true })).toBeVisible();
  await expect(win.getByTestId('tool-rail-picture-in-picture')).toHaveCount(0);
  await expect(win.getByTestId('tool-slot-picture-in-picture')).toHaveCount(0);
  await expect(win.getByTestId('pip-panel')).toHaveCount(0);
  await expect(win.getByTestId('pip-open')).toHaveCount(0);

  // A box put up from the window the top bar opens: The slides, Go live in Picture in Picture.
  await opened('the top bar again', () => win.getByTestId('open-pip').click());
  const pip = pipWindows(app)[0];
  if (!pip) throw new Error('No Picture in Picture window');
  // It starts on the camera, never on The slides.
  await expect(pip.getByTestId('pip-window-kind-input')).toHaveAttribute('aria-checked', 'true');
  await expect(pip.getByTestId('pip-window-kind-slides')).toHaveAttribute('aria-checked', 'false');
  await pip.getByTestId('pip-window-kind-slides').click();
  await pip.getByTestId('pip-window-go-live').click();
  await expect.poll(async () => (await pipNow(win))?.source ?? null).toEqual({ kind: 'slides' });
  await expect(win.getByTestId('pip-panel')).toHaveCount(0);
  await expect(win.getByTestId('pip-dialog')).toHaveCount(0);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('/pip.html'))
      ?.close();
  });
  await expect.poll(() => pipWindows(app).length).toBe(0);

  // LIVE's line while it is up: Change… (no gear) opens the window (the panel until alpha.28, P8), never the dialog.
  const change = win.getByTestId('live-pip-change');
  await expect(change).toHaveText('Change…');
  await expect(win.getByTestId('live-pip-settings')).toHaveCount(0);
  await opened('LIVE’s Change…', () => change.click());
  await win.getByTestId('live-pip-take-off').click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await app.close();
});

test('in practice there is no panel and no window: the openers open the dialog, where Show, Swap, Take off and the place cannot be pressed, with one line saying why; the hall’s box stays', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  await addCamera(win);
  // A box up on the hall before practice starts.
  expect((await dispatch(win, { type: 'showPip', source: { kind: 'slides' } })).ok).toBe(true);
  await expect.poll(async () => (await pipNow(win)) !== null).toBe(true);
  const before = await pipNow(win);

  // Practice, as an operator starts it: a playlist's Practise this playlist.
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const first = (await d.library.listPresentations())[0];
    if (!first) throw new Error('No placeholder presentation');
    const created = await d.playlists.create('Placeholder panel practice', null, false);
    if (!created.ok) throw new Error(created.message);
    const added = await d.playlists.addItems(created.ids[0] ?? '', null, [
      { kind: 'presentation', presentationId: first.id },
    ]);
    if (!added.ok) throw new Error(added.message);
  });
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder panel practice' }).click();
  await win.getByTestId('open-playlist').getByRole('button', { name: 'Playlist actions' }).click();
  await win.getByRole('menuitem', { name: 'Practise this playlist' }).click();
  await expect(win.getByTestId('practice-banner')).toBeVisible();

  const dialog = win.getByTestId('pip-dialog');
  const expectRefused = async (how: string) => {
    await expect(dialog, how).toBeVisible();
    await expect(win.getByTestId('pip-panel'), `${how}: no panel in practice`).toHaveCount(0);
    expect(pipWindows(app), `${how}: no window in practice`).toHaveLength(0);
    await expect(dialog.getByTestId('pip-practice')).toHaveText(WORDS.practice);
    await expect(dialog.getByTestId('pip-show')).toBeDisabled();
    await expect(dialog.getByTestId('pip-swap')).toBeDisabled();
    await expect(dialog.getByTestId('pip-take-off')).toBeDisabled();
    for (const c of Object.keys(CORNER_NAMES))
      await expect(dialog.getByTestId(`pip-corner-${c}`), c).toBeDisabled();
    for (const s of Object.keys(SIZE_NAMES))
      await expect(dialog.getByTestId(`pip-size-${s}`), s).toBeDisabled();
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  };
  // The top bar is unlit in practice (practice's show has no box) and opens the dialog (the bottom strip's Picture in
  // Picture did too, until alpha.28 P7).
  await expect(win.getByTestId('open-pip')).not.toHaveAttribute('data-live', 'true');
  await win.getByTestId('open-pip').click();
  await expectRefused('the top bar in practice');
  await chooseMenuItem(app, 'tools-picture-in-picture');
  await expectRefused('Tools › Picture in Picture… in practice');
  expect(await pipNow(win), 'the hall’s box as it was').toEqual(before);
  await app.close();
});

test('Simple Mode has it at the top alone, as Pro Mode (alpha.31): the button and LIVE’s Change… open the one window, LIVE’s line swaps and takes it off; no section, panel or dialog', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  await simpleModeWithPip(win);
  const live = win.getByRole('complementary', { name: 'Live' });
  const nowhereElse = async (when: string) => {
    for (const id of ['tool-rail-picture-in-picture', 'section-picture-in-picture', 'pip-open'])
      await expect(live.getByTestId(id), `${when}: no ${id}`).toHaveCount(0);
    await expect(win.getByTestId('pip-panel'), when).toHaveCount(0);
    await expect(win.getByTestId('pip-dialog'), when).toHaveCount(0);
  };
  await nowhereElse('nothing up');
  const pip = await openWindow(app, win);
  const w = windowParts(pip);
  // The mouse opened it: nothing there has the keyboard, and the show's keys are the show's before Go live too.
  await expect(pip.locator(':focus'), 'nothing has the keyboard').toHaveCount(0);
  const opened = (await slideNow(win)) ?? 0;
  await pip.keyboard.press('Space');
  await expect.poll(() => slideNow(win), { message: 'Space as it opened is Next' }).toBe(opened + 1);
  await w.kind('The slides').click();
  await w.goLive.click();
  await expect.poll(async () => (await pipNow(win))?.source ?? null).toEqual({ kind: 'slides' });
  await expect(w.goLive).toHaveText(WINDOW.isLive);
  // The window stays and has the keyboard: the next key is the show's all the same, and after a corner clicked there too.
  const slide = await slideNow(win);
  if (slide === null) throw new Error('no slide is up');
  await pip.keyboard.press('Space');
  await expect.poll(() => slideNow(win), { message: 'Space after Go live is Next' }).toBe(slide + 1);
  await w.corner('top-left').click();
  await expect.poll(async () => (await pipNow(win))?.place.corner ?? null).toBe('top-left');
  await pip.keyboard.press('ArrowLeft');
  await expect.poll(() => slideNow(win), { message: '← after a corner was clicked is Back' }).toBe(slide);
  expect((await pipNow(win))?.place.corner, 'and the box stays').toBe('top-left');
  await closeWindow(app);
  await nowhereElse('a box up');
  // LIVE's line has Change… here too (its gear, which opened the dialog, went with it), and it opens the window.
  await expect(win.getByTestId('live-pip-settings')).toHaveCount(0);
  const change = win.getByTestId('live-pip-change');
  await expect(change).toHaveText('Change…');
  // The line's three buttons whole at both sizes, the words (longer than the gear was) in reach.
  for (const size of SIZES) {
    await sizeOperatorWindow(app, win, size);
    for (const id of ['live-pip-swap', 'live-pip-take-off', 'live-pip-change'])
      await seenWhole(win.getByTestId(id), `${id} at ${String(size.width)} × ${String(size.height)}`);
  }
  await change.click();
  await pipShowing(app);
  await expect.poll(() => pipWindows(app).length).toBe(1);
  await nowhereElse('Change…');
  await closeWindow(app);
  await win.getByTestId('live-pip-swap').click();
  await expect.poll(async () => (await pipNow(win))?.swapped ?? null).toBe(true);
  await win.getByTestId('live-pip-take-off').click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await app.close();
});

test('one width whether LIVE stands or the whole column scrolls, so the column never flips round and round with the tallest panel open, Chat (Windows’ thin scrollbars)', async () => {
  // While LIVE stands, the rail's drawer scrolls the open panel and its scrollbar (thin: ~11 px on Windows, none where
  // scrollbars float) takes from the panel's width; while the whole column scrolls, the drawer does not. In a short
  // window LIVE's verdict is judged by the open panel's part that must be seen whole (data-live-whole), so a wider panel
  // there must not be a shorter one, or LIVE's verdict could change with itself (live-stand.ts). Picture in Picture's
  // panel was checked here (pipux10's fix keeps the scrollbar's room at its right while LIVE does not stand, pip-panel.ts
  // gutterWhileScrolling) until it left Pro Mode's tools (the owner, 11 Dec 2026: "only keep on top"); Chat, the
  // tallest panel under LIVE since, is checked the same way, at the same sizes (the lead, 11 Dec ~20:2x), and keeps
  // the same room (operator/layout/columns/drawer-gutter.ts; with an 11 px scrollbar forced on a Mac it was 11 px narrower without).
  // Bars that take room are drawn on a Mac too (classicBars): GA28b's CI Mac VM, which draws them, found Chat 11 px
  // narrower while LIVE stood than while the column scrolled (310 px), once LIVE's room kept a bar's room as well as
  // the drawer (GA28 rehearsal 2, a25-rail-drawer :330), and a Mac with a trackpad had never drawn one here.
  // alpha.29 (Pro Mode; lead-approved, 16 Dec, SC-SPECS2B-REPORT.md "Needs owner", pip-panel): Pro mounts no LiveColumn
  // (d10581c36), so LIVE never gives way and no column scrolls whole; LIVE stands in its own slot and the open tool
  // scrolls in its drawer in the `tool` slot under it (2d2aa5976), where the notices also are (ArrangementNotices.tsx).
  // So the long notice that made the whole column scroll now takes its room from that slot, Chat's content overflowing
  // its drawer, with nothing of LIVE scrolled or moved; the column's inner width is the open tool's place's
  // (`[data-arrangement-slot="tool"]` clientWidth); and LIVE's verdict holding (data-still never flipping) is the drawer
  // and LIVE's place never changing size while nothing is done.
  test.setTimeout(180_000);
  const { app } = await launchApp(CAMERA, undefined, {}, classicBars());
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  await addCamera(win);
  /**
   * The measured part's width (Chat’s messages), the open tool's place's inner width, and whether the drawer scrolls
   * now.
   */
  const widths = () =>
    win.evaluate(
      ({ part: selector, tool }) => {
        const part = document.querySelector<HTMLElement>(selector);
        const slot = document.querySelector<HTMLElement>(tool);
        const drawer = document.querySelector<HTMLElement>('[data-testid="tool-drawer-scroll"]');
        return {
          part: part?.getBoundingClientRect().width ?? -1,
          column: slot?.clientWidth ?? -1,
          drawerScrolls: drawer !== null && drawer.scrollHeight > drawer.clientHeight + 1,
        };
      },
      { part: CHAT_PART, tool: TOOL_SLOT },
    );
  /**
   * How many times the drawer or LIVE's place changes size in `ms`, nothing done meanwhile (-1 if either is not drawn):
   * Pro's equal of LIVE's verdict flipping (lead-approved, 16 Dec). Each one's first report is its size then, not a
   * change.
   */
  const resizes = (ms: number) =>
    win.evaluate(
      ({ wait, live }) =>
        new Promise<number>((done) => {
          const parts = [
            document.querySelector('[data-testid="tool-drawer-scroll"]'),
            document.querySelector(live),
          ];
          const last = new Map<Element, string>();
          let count = 0;
          const seen = new ResizeObserver((entries) => {
            for (const entry of entries) {
              const size = `${String(entry.contentRect.width)} × ${String(entry.contentRect.height)}`;
              const was = last.get(entry.target);
              if (was !== undefined && was !== size) count += 1;
              last.set(entry.target, size);
            }
          });
          for (const part of parts) if (part) seen.observe(part);
          setTimeout(() => {
            seen.disconnect();
            done(parts.every((part) => part !== null) ? count : -1);
          }, wait);
        }),
      { wait: ms, live: LIVE_SLOT },
    );

  // The whole column scrolled (alpha.28): 1024 × 720 with a long notice taking the room under LIVE (LiveColumn.tsx
  // noticesMaxHeight). LIVE stands over an open panel in every short window, the panel scrolling in its own room (ui29
  // P4e below 700 px; the owner's "Yes, up to 740", 11 Dec 2026; live-stand.ts OWN_ROOM_WINDOW), so there the column
  // scrolled whole only when the room under LIVE was taken, as here. 720 px, not 700: from 700 px up the video input
  // chosen here had a row of its own in LIVE's block (36 px, an icon on the levels' row only below 700), which left
  // under the 140 px LIVE's rest needed until about 706 px with nothing open at all (LiveColumn.tsx LIVE_REST_MIN_PX).
  // alpha.29 (Pro): LIVE stands as Chat opens, its boxes where they were (lead-approved, 16 Dec).
  await sizeOperatorWindow(app, win, { width: 1024, height: 720 });
  await closeChat(win);
  const shut = await liveBoxes(win);
  await openChat(win);
  await liveStands(win, '1024 × 720, Chat open: LIVE stands over it', shut);
  const standing = await liveBoxes(win);
  const scrolls = await watchLiveScrolls(win);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
    w?.webContents.send('app:notice', {
      text: 'Placeholder notice with a deliberately long explanation for the operator. '.repeat(30),
    });
  });
  const notice = win.getByTestId('operator-notice');
  await expect(notice).toBeVisible();
  // Was: "1024 × 720, a long notice: the whole column scrolls" (data-still false) and "the drawer does not scroll the
  // panel". Pro has no such state (lead-approved, 16 Dec): the notice takes its room in the open tool's place, Chat's
  // content overflows its drawer, which scrolls it, and LIVE stands where it was, nothing of it scrolled.
  await liveStands(win, '1024 × 720, a long notice: LIVE stands as the notice comes', standing);
  expect(await scrolls(), '1024 × 720, a long notice: no scroll on LIVE’s place or LIVE').toBe(0);
  const scrolling = await widths();
  expect(scrolling.drawerScrolls, '1024 × 720, a long notice: Chat’s content overflows its drawer').toBe(
    true,
  );

  // The notice put away: LIVE stands in the same short window, the drawer scrolling the panel, one width.
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
  await liveStands(win, '1024 × 720, the notice gone: LIVE stands', standing);
  await expect
    .poll(async () => (await widths()).drawerScrolls, { message: '1024 × 720: the drawer scrolls the panel' })
    .toBe(true);
  expect((await widths()).column, '1024 × 720: the open tool’s place is as wide either way').toBe(
    scrolling.column,
  );
  expect(
    Math.abs((await widths()).part - scrolling.part),
    `1024 × 720: Chat’s messages are as wide without the long notice as with it (with it: ${String(scrolling.part)} px)`,
  ).toBeLessThanOrEqual(0.5);

  // LIVE stands: 1024 × 900, not a short window (live-stand.ts SHORT_WINDOW); the drawer scrolls the panel.
  await sizeOperatorWindow(app, win, { width: 1024, height: 900 });
  await liveStands(win, '1024 × 900: LIVE stands');
  await expect
    .poll(async () => (await widths()).drawerScrolls, { message: '1024 × 900: the drawer scrolls the panel' })
    .toBe(true);
  await expect
    .poll(async () => (await widths()).column, { message: 'the open tool’s place is as wide either way' })
    .toBe(scrolling.column);
  await expect
    .poll(async () => Math.abs((await widths()).part - scrolling.part), {
      message: `Chat’s messages are as wide as with the long notice at 1024 × 720 (${String(scrolling.part)} px)`,
    })
    .toBeLessThanOrEqual(0.5);

  // Short windows from CI's height up to the last short one, Chat open, then with a box up (its line in LIVE's block):
  // LIVE's verdict, once settled, holds: alpha.29 (Pro, lead-approved, 16 Dec), neither Chat's drawer nor LIVE's place
  // changes size over a second (LiveColumn's data-still never flipping before).
  const heights = [660, 680, 700, 720, 740];
  for (const height of heights) {
    await sizeOperatorWindow(app, win, { width: 1024, height });
    await resizes(400);
    expect(await resizes(1000), `1024 × ${String(height)}, Chat open: LIVE's verdict holds`).toBe(0);
  }
  const pip = windowParts(await openWindow(app, win));
  await pip.goLive.click();
  await expect.poll(async () => (await pipNow(win)) !== null).toBe(true);
  for (const height of heights) {
    await sizeOperatorWindow(app, win, { width: 1024, height });
    await resizes(400);
    expect(await resizes(1000), `1024 × ${String(height)}, a box up: LIVE's verdict holds`).toBe(0);
  }
  await pip.goOff.click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await app.close();
});

test('in a tall window where LIVE gives way for another reason (long notices), the tallest open panel, Chat, keeps no empty room at its right (review12 E1)', async () => {
  // A room kept at the open panel's right while LIVE does not stand (Picture in Picture's panel kept the drawer's thin
  // scrollbar's, about 11 px on Windows, none where scrollbars float: pip-panel.ts gutterWhileScrolling) is there only so
  // that LIVE's verdict, which in a short window is judged by the panel's part that must be seen whole, cannot change
  // with itself. In a window that is not short (live-stand.ts SHORT_WINDOW) the verdict never depends on the panel, so
  // where LIVE gives way there for another reason, here a long notice taking the room under it, such a room would only be
  // empty. Checked with Chat, the tallest panel under LIVE since Picture in Picture left Pro Mode's tools (the owner, 11
  // Dec 2026: "only keep on top"; the lead, 11 Dec ~20:2x).
  // alpha.29 (Pro Mode; lead-approved, 16 Dec, SC-SPECS2B-REPORT.md "Needs owner", pip-panel): Pro mounts no LiveColumn
  // (d10581c36), so "LIVE gives way" under a long notice has no Pro state: LIVE stands in its own slot and the notice
  // takes its room in the open tool's place under it (2d2aa5976, ArrangementNotices.tsx). The precondition is now Chat's
  // content overflowing its drawer under the notice, with nothing of LIVE scrolled or moved; the room at Chat's right
  // with the notice is still no more than without it.
  test.setTimeout(150_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  await addCamera(win);
  /** From the measured part's right edge (Chat’s messages) to the drawer's own right edge, inside its scrollbar if any. */
  const room = () =>
    win.evaluate((selector) => {
      const part = document.querySelector(selector);
      const drawer = document.querySelector<HTMLElement>('[data-testid="tool-drawer-scroll"]');
      if (!part || !drawer) return -1;
      const box = drawer.getBoundingClientRect();
      return box.left + drawer.clientLeft + drawer.clientWidth - part.getBoundingClientRect().right;
    }, CHAT_PART);
  /** Whether Chat's content overflows its drawer now (the drawer scrolls it). */
  const overflows = () =>
    win.evaluate(() => {
      const drawer = document.querySelector<HTMLElement>('[data-testid="tool-drawer-scroll"]');
      return drawer !== null && drawer.scrollHeight > drawer.clientHeight;
    });

  // 1024 × 900, not a short window: LIVE stands (as in the test above), as Chat opens.
  await sizeOperatorWindow(app, win, { width: 1024, height: 900 });
  await closeChat(win);
  const shut = await liveBoxes(win);
  await openChat(win);
  await liveStands(win, '1024 × 900: LIVE stands', shut);
  const standing = await room();
  expect(standing, 'Chat is in the drawer').toBeGreaterThanOrEqual(0);

  // A notice long enough to take all the room under LIVE (LiveColumn.tsx noticesMaxHeight): in alpha.28 LIVE gave way,
  // in a window still not short, and the whole column scrolled.
  const scrolls = await watchLiveScrolls(win);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
    w?.webContents.send('app:notice', {
      text: 'Placeholder notice with a deliberately long explanation for the operator. '.repeat(30),
    });
  });
  await expect(win.getByTestId('operator-notice')).toBeVisible();
  // Was: "1024 × 900, a long notice: LIVE gives way" (data-still false). Pro (lead-approved, 16 Dec): Chat's content
  // overflows its drawer under the notice, and LIVE stands where it was, nothing of it scrolled.
  await expect
    .poll(overflows, { message: '1024 × 900, a long notice: Chat’s content overflows its drawer' })
    .toBe(true);
  await liveStands(win, '1024 × 900, a long notice: LIVE stands as the notice comes', shut);
  expect(await scrolls(), '1024 × 900, a long notice: no scroll on LIVE’s place or LIVE').toBe(0);
  await expect
    .poll(room, {
      message: `1024 × 900, a long notice: the same room at Chat’s right as without it (${String(standing)} px)`,
    })
    .toBeLessThanOrEqual(standing + 0.5);
  await app.close();
});

test('in a short window the tallest open panel, Chat, never makes LIVE give way, and where its messages first fit the drawer under a standing LIVE they are seen whole there on opening: below 700 px over the compact LIVE block, and from 700 to 740 over the full one', async () => {
  // In a short window LIVE stands only while the open panel's part that must be seen whole fits the rail's drawer,
  // judged by the part's own height (live-stand.ts wholeNeeds). Picture in Picture's panel was checked here (its scroll
  // margin cut its line under Show at the lowest such height: CI's Windows at 1280 × 720, runs 48214209560 and
  // 48216644383) until it left Pro Mode's tools (the owner, 11 Dec 2026: "only keep on top"); Chat, the tallest panel
  // under LIVE since, is checked the same way at the same sizes (the lead, 11 Dec ~20:2x), its messages the part.
  // Since alpha.28 LIVE stands whatever is open in every short window and the panel scrolls in its own room: below 700
  // px tall first (ui29 P4e, the owner's "Compact LIVE block" and the lead's ruling under his delegation), then up to
  // 740 (the owner's "Yes, up to 740", 11 Dec 2026, his own 1280 × 720 among them). So, with LIVE standing at every
  // height tried, the tightest fit is found by halving on the part fitting the drawer, and checked, in each of the two
  // ranges: the room under LIVE drops at 700 px as its block grows to full size (COMPACT_WINDOW), so each range is
  // halved on its own. From 700 px up the video input chosen here has a row of its own in that block (36 px; below 700
  // an icon on the levels' row, P4e), which leaves the rest under its 140 px at the range's foot (LiveColumn.tsx
  // LIVE_REST_MIN_PX): LIVE gives way there with nothing open at all. So where LIVE first stands with Chat open is found
  // by halving too, and a pixel lower it is checked to give way with Chat closed as well: the 140 px rule, never Chat.
  // alpha.29 (Pro Mode; lead-approved, 16 Dec, SC-SPECS2B-REPORT.md "Needs owner", pip-panel): Pro mounts no LiveColumn
  // (d10581c36), so no verdict and no 140 px rest: LIVE is its own slot over the open tool's (2d2aa5976), the Sound desk
  // fixed at the column's foot (BUILD-SPEC.md:359-372). "Chat never makes LIVE give way" is LIVE standing (liveStands)
  // and unchanged as Chat opens at every height from 645 to 740; with no rest to give way, LIVE stands at each range's
  // foot too, so the halving on Chat's messages fitting `tool-drawer-scroll` starts there; at the tightest fit, the same
  // 8 px bound, the messages seen whole on opening and the keyboard on Chat's button.
  // alpha.31 (7e6460622): the messages leave Chat's box to type in its room, down to 40 px, so they fit at each range's
  // foot already, 40 px tall there: that is their tightest, and is what is checked in place of the 8 px.
  test.setTimeout(240_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  await addCamera(win);
  const width = 1280;
  await sizeOperatorWindow(app, win, { width, height: 740 });
  await closeChat(win);
  await openChat(win);

  // Every height of the short range: Chat opened, LIVE stands, its boxes where they were with Chat closed.
  for (let height = 645; height <= 740; height += 1) {
    const where = `${String(width)} × ${String(height)}`;
    await sizeOperatorWindow(app, win, { width, height });
    await closeChat(win);
    const shut = await liveBoxes(win);
    await chatButton(win).click();
    await expect(chatButton(win), `${where}: Chat opens`).toHaveAttribute('aria-expanded', 'true');
    await expect(chatPart(win), `${where}: Chat’s messages drawn`).toBeVisible();
    await liveStands(win, `${where}, Chat opened: LIVE stands`, shut);
  }

  /** LIVE's verdict at `height`, the part's height and the drawer's room less it, once settled: the same twice. */
  const at = async (height: number): Promise<{ stands: boolean; spare: number; tall: number }> => {
    await sizeOperatorWindow(app, win, { width, height });
    let was = '';
    await expect
      .poll(
        async () => {
          const now = JSON.stringify(
            await win.evaluate(
              ({ part: selector, live }) => {
                const part = document.querySelector<HTMLElement>(selector);
                const drawer = document.querySelector<HTMLElement>('[data-testid="tool-drawer-scroll"]');
                const slot = document.querySelector<HTMLElement>(live);
                const picture = slot?.querySelector('[data-testid="live-preview"]')?.getBoundingClientRect();
                return {
                  // LIVE stands (Pro, lead-approved): its place whole and unscrolled, its whole picture in the window.
                  stands:
                    !!slot &&
                    !!picture &&
                    slot.scrollHeight <= slot.clientHeight &&
                    slot.scrollTop === 0 &&
                    picture.top >= 0 &&
                    picture.left >= 0 &&
                    picture.bottom <= innerHeight &&
                    picture.right <= innerWidth,
                  spare: part && drawer ? drawer.clientHeight - part.offsetHeight : -1,
                  tall: part?.offsetHeight ?? -1,
                };
              },
              { part: CHAT_PART, live: LIVE_SLOT },
            ),
          );
          const same = now === was;
          was = now;
          return same;
        },
        { intervals: [300], message: `${String(width)} × ${String(height)}: LIVE's verdict settles` },
      )
      .toBe(true);
    return JSON.parse(was) as { stands: boolean; spare: number; tall: number };
  };
  /** At the tightest fit: LIVE stands, the part fits at its least height, all of it seen. */
  const tightest = async (height: number, where: string) => {
    await sizeOperatorWindow(app, win, { width, height });
    await closeChat(win);
    const shut = await liveBoxes(win);
    await openChat(win);
    await liveStands(win, `${where}: LIVE stands with Chat open`, shut);
    const { spare, tall } = await at(height);
    expect(spare, `${where}: Chat’s messages fit the drawer`).toBeGreaterThanOrEqual(0);
    // Exactly their least: before 7e6460622 they took the whole room, and Chat's box to type in was out of sight.
    expect(tall, `${where}: at their least height, the rest left to the box to type in`).toBe(40);
    await cameIntoSight(win, where, shut);
  };

  // Each range: LIVE stands at the range's top and at its foot (alpha.28 halved for where it first stood, and checked
  // that a pixel lower it gave way with Chat closed too, its 140 px rest; Pro has none, lead-approved, 16 Dec); from
  // there up it stands at every height tried; the messages fit the drawer from some height on, found by halving.
  for (const [from, to] of [
    [700, 740],
    [645, 699],
  ] as const) {
    expect((await at(to)).stands, `${String(width)} × ${String(to)}: LIVE stands, Chat open`).toBe(true);
    expect((await at(from)).stands, `${String(width)} × ${String(from)}: LIVE stands, Chat open`).toBe(true);
    let low: number = from;
    let high: number = to;
    expect(
      (await at(high)).spare,
      `${String(width)} × ${String(high)}: Chat’s messages fit`,
    ).toBeGreaterThanOrEqual(0);
    // Where LIVE first stands the messages may fit already: there they first fit under a standing LIVE, and are checked.
    if ((await at(low)).spare >= 0) high = low;
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      const now = await at(mid);
      expect(now.stands, `${String(width)} × ${String(mid)}: LIVE stands, Chat open`).toBe(true);
      if (now.spare >= 0) high = mid;
      else low = mid;
    }
    await tightest(
      high,
      `${String(width)} × ${String(high)}, where Chat’s messages first fit under a standing LIVE`,
    );
  }
  await app.close();
});

test('in a laptop’s short window, 1280 × 680, with a camera chosen and nothing up, LIVE stands over the tallest open panel, Chat, and all of its messages are seen on opening', async () => {
  // A 1366 × 768 laptop's window maximised gives about 680 px of content (1920 × 1080 at 150 %: about 670). Picture in
  // Picture's panel was checked here (its compact first part, alpha.27 A: pip-panel:1146, run 48222345694) until it left
  // Pro Mode's tools (the owner, 11 Dec 2026: "only keep on top"); Chat, the tallest panel under LIVE since, is checked
  // at the same size (the lead, 11 Dec ~20:2x): LIVE stands as it opens, and its messages, no taller than the tools' box
  // in a short window (ChatSection.tsx), are seen whole there as it opens, LIVE unmoved.
  // alpha.29 (Pro Mode; lead-approved, 16 Dec, SC-SPECS2B-REPORT.md "Needs owner", pip-panel): Pro mounts no LiveColumn
  // (d10581c36); LIVE stands in its own slot over the open tool's (2d2aa5976) as liveStands has it, its boxes (and the
  // Sound desk's, BUILD-SPEC.md:359-372) where they were with Chat closed.
  test.setTimeout(150_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  await addCamera(win);
  const where = '1280 × 680, a camera chosen, nothing up';
  await sizeOperatorWindow(app, win, { width: 1280, height: 680 });
  await closeChat(win);
  const shut = await liveBoxes(win);
  await openChat(win);
  await liveStands(win, `${where}: LIVE stands`, shut);
  await cameIntoSight(win, where, shut);
  // Opened afresh, the same: LIVE stands from the start.
  await closeChat(win);
  await openChat(win);
  await liveStands(win, `${where}, opened again: LIVE stands`, shut);
  await cameIntoSight(win, `${where}, opened again`, shut);
  await app.close();
});

test('with a box up (its line in LIVE’s block), LIVE stands over the tallest open panel, Chat, in every 1280-wide window from 740 to 800 px, and at 740 its messages fit their room and are seen whole there on opening', async () => {
  // While a box is up, LIVE's own block also holds its Picture in Picture line (live-pip, about 40 px with its gap), so
  // the room under LIVE is that much less than with nothing up. alpha.27 A checked this at 1280 × 740 with Picture in
  // Picture's panel; the owner's "Yes, both" (11 Dec ~13:1x, via the lead) moved it to the shortest 1280-wide window
  // where LIVE stands with a box up and all of that panel's first part fitted the room under it, about 780 px, no taller
  // than 800. Since p4i (the lead's option A, 11 Dec ~16:5x) the LIVE block gives up to 25 px of its empty spacing where
  // the room is short: at 1280 × 740 it gives the 6 px, so LIVE stands there with a box up. Since Picture in Picture
  // left Pro Mode's tools (the owner, 11 Dec 2026: "only keep on top") the box goes up from its window, and Chat, the
  // tallest panel under LIVE, is the one open (the lead, 11 Dec ~20:2x): LIVE stands at every height of that range. In
  // a short window (to 740 px) Chat's messages are no taller than the tools' box (ChatSection.tsx), so at 740 they fit it
  // and are seen whole there as it opens; above 740 they are their own height and the box scrolls them, as every
  // panel taller than its room (HANDOVER-owner-pipgaps.md §5).
  // alpha.29 (Pro Mode; lead-approved, 16 Dec, SC-SPECS2B-REPORT.md "Needs owner", pip-panel): Pro mounts no LiveColumn
  // (d10581c36), so no verdict and no p4i give; LIVE is its own slot, the open tool's slot under it (2d2aa5976), the
  // Sound desk fixed at the column's foot (BUILD-SPEC.md:359-372: it "never scrolls and never moves"). With the box up,
  // LIVE stands: its slot whole and unscrolled with the box's line (`live-pip`) inside it, its whole picture in the
  // window, the open tool's place starting at its foot (within 1 px), and the Sound desk's box as it was before the box
  // went up; at 740 Chat's messages are no taller than the drawer's clientHeight. Then the same at 750 to 800.
  test.setTimeout(240_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  await addCamera(win);
  // The Sound desk's box at each height tried, before any box goes up.
  const heights = [740, 750, 760, 770, 780, 790, 800];
  const desks = new Map<number, Box | undefined>();
  for (const height of heights) {
    await sizeOperatorWindow(app, win, { width: 1280, height });
    desks.set(height, (await liveBoxes(win, ['desk'])).desk);
  }
  await sizeOperatorWindow(app, win, { width: 1280, height: 740 });
  const pip = windowParts(await openWindow(app, win));
  await pip.goLive.click();
  await expect.poll(async () => (await pipNow(win)) !== null).toBe(true);
  await closeChat(win);
  await openChat(win);

  /**
   * At `height`, once settled (the same twice, 300 ms apart): LIVE stands (its place whole and unscrolled, the box's line
   * in it, its whole picture in the window, the open tool's place at its foot), the Sound desk's box, and whether Chat's
   * messages fit the drawer.
   */
  const fitsAt = async (height: number): Promise<{ stands: boolean; desk: Box | null; fits: boolean }> => {
    await sizeOperatorWindow(app, win, { width: 1280, height });
    let was = '';
    await expect
      .poll(
        async () => {
          const now = JSON.stringify(
            await win.evaluate(
              ({ part: selector, live, tool, desk }) => {
                const part = document.querySelector<HTMLElement>(selector);
                const drawer = document.querySelector<HTMLElement>('[data-testid="tool-drawer-scroll"]');
                const slot = document.querySelector<HTMLElement>(live);
                const room = slot?.getBoundingClientRect();
                const line = slot?.querySelector('[data-testid="live-pip"]')?.getBoundingClientRect();
                const picture = slot?.querySelector('[data-testid="live-preview"]')?.getBoundingClientRect();
                const under = document.querySelector(tool)?.getBoundingClientRect();
                const sound = document.querySelector(desk)?.getBoundingClientRect();
                const stands =
                  !!slot &&
                  !!room &&
                  !!line &&
                  !!picture &&
                  !!under &&
                  slot.scrollHeight <= slot.clientHeight &&
                  slot.scrollTop === 0 &&
                  line.top >= room.top &&
                  line.bottom <= room.bottom &&
                  picture.top >= 0 &&
                  picture.left >= 0 &&
                  picture.bottom <= innerHeight &&
                  picture.right <= innerWidth &&
                  Math.abs(under.top - room.bottom) <= 1;
                return {
                  stands,
                  desk: sound ? { x: sound.x, y: sound.y, width: sound.width, height: sound.height } : null,
                  fits: stands && !!part && !!drawer && drawer.clientHeight >= part.offsetHeight,
                };
              },
              { part: CHAT_PART, live: LIVE_SLOT, tool: TOOL_SLOT, desk: DESK_SLOT },
            ),
          );
          const same = now === was;
          was = now;
          return same;
        },
        { intervals: [300], message: `1280 × ${String(height)}, a box up: LIVE's verdict settles` },
      )
      .toBe(true);
    return JSON.parse(was) as { stands: boolean; desk: Box | null; fits: boolean };
  };
  const foot = await fitsAt(740);
  expect(
    foot.stands,
    '1280 × 740, a box up: LIVE stands, the box’s line in its place, the open tool’s place at its foot (was: its block giving the 6 px short, p4i)',
  ).toBe(true);
  expect(foot.desk, '1280 × 740, a box up: the Sound desk where it was').toEqual(desks.get(740));
  expect(foot.fits, '1280 × 740, a box up: Chat’s messages fit their room under LIVE').toBe(true);
  for (let height = 750; height <= 800; height += 10) {
    const now = await fitsAt(height);
    expect(now.stands, `1280 × ${String(height)}, a box up: LIVE stands, Chat open`).toBe(true);
    expect(now.desk, `1280 × ${String(height)}, a box up: the Sound desk where it was`).toEqual(
      desks.get(height),
    );
  }
  const where = '1280 × 740, a box up';
  await sizeOperatorWindow(app, win, { width: 1280, height: 740 });
  // Opened afresh there, as an operator does.
  await closeChat(win);
  const shut = await liveBoxes(win);
  await openChat(win);
  await liveStands(win, `${where}: LIVE stands`, shut);
  await expect(
    win.locator(LIVE_SLOT).getByTestId('live-pip'),
    `${where}: the box’s line in LIVE’s place`,
  ).toBeVisible();
  await cameIntoSight(win, where, shut);
  await pip.goOff.click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await app.close();
});

test('with Chat open at 1280 × 740, a box going up alone (no resize, no tool opened or closed) leaves LIVE standing at once, its block giving the 6 px short, and taken off it still stands', async () => {
  // The box-up test above judges LIVE once Chat is closed and opened again and the window resized; an operator who puts
  // a box up from its window does neither (a28-integ-trial and the lead, 13 Dec 2026 ~04:0x). LIVE's block holds what it
  // gives while anything is under its levels, so live content never moves it (video-cue-still's never-move test, a box
  // going up there with a video's bar), and judges it afresh as the operator's own line, the box's, comes there alone
  // (LiveColumn.tsx, comingHeight).
  // alpha.29 (Pro Mode; lead-approved, 16 Dec, SC-SPECS2B-REPORT.md "Needs owner", pip-panel): Pro mounts no LiveColumn
  // (d10581c36), so no verdict and no p4i give. LIVE stands as in the test above: its slot whole and unscrolled (with
  // the box's line, `live-pip`, inside it while a box is up), its whole picture in the window, the open tool's slot at
  // its foot within 1 px (2d2aa5976), and Chat's messages no taller than the drawer's clientHeight; as Chat opens, LIVE's
  // boxes and the Sound desk's stay where they were; as the box goes up and comes off, LIVE's picture, Back, Next and the
  // Sound desk (BUILD-SPEC.md:359-372: it "never moves") stay where they were (LIVE's own box grows by the box's line
  // under Back and Next while it is up), and with the box off every box is as before it went up.
  test.setTimeout(150_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await wordsUp(win);
  await addCamera(win);
  interface Verdict {
    whole: boolean;
    seen: boolean;
    atFoot: boolean;
    pip: boolean;
    fits: boolean;
  }
  /** LIVE's verdict once settled (the same twice, 300 ms apart). */
  const settled = async (where: string): Promise<Verdict> => {
    let was = '';
    await expect
      .poll(
        async () => {
          const now = JSON.stringify(
            await win.evaluate(
              ({ part: selector, live, tool }) => {
                const part = document.querySelector<HTMLElement>(selector);
                const drawer = document.querySelector<HTMLElement>('[data-testid="tool-drawer-scroll"]');
                const slot = document.querySelector<HTMLElement>(live);
                const room = slot?.getBoundingClientRect();
                const line = slot?.querySelector('[data-testid="live-pip"]')?.getBoundingClientRect();
                const picture = slot?.querySelector('[data-testid="live-preview"]')?.getBoundingClientRect();
                const under = document.querySelector(tool)?.getBoundingClientRect();
                return {
                  whole: !!slot && slot.scrollHeight <= slot.clientHeight && slot.scrollTop === 0,
                  seen:
                    !!picture &&
                    picture.top >= 0 &&
                    picture.left >= 0 &&
                    picture.bottom <= innerHeight &&
                    picture.right <= innerWidth,
                  atFoot: !!room && !!under && Math.abs(under.top - room.bottom) <= 1,
                  pip: !!room && !!line && line.top >= room.top && line.bottom <= room.bottom,
                  fits: !!part && !!drawer && drawer.clientHeight >= part.offsetHeight,
                };
              },
              { part: CHAT_PART, live: LIVE_SLOT, tool: TOOL_SLOT },
            ),
          );
          const same = now === was;
          was = now;
          return same;
        },
        { intervals: [300], message: `${where}: LIVE's verdict settles` },
      )
      .toBe(true);
    return JSON.parse(was) as Verdict;
  };
  const stands: Verdict = { whole: true, seen: true, atFoot: true, pip: false, fits: true };
  await sizeOperatorWindow(app, win, { width: 1280, height: 740 });
  await closeChat(win);
  const shut = await liveBoxes(win);
  await openChat(win);
  expect(await settled('1280 × 740, Chat open'), '1280 × 740, Chat open: LIVE stands').toEqual(stands);
  const rest = await liveBoxes(win);
  expect(
    rest,
    '1280 × 740, Chat opened: LIVE, its picture, Back and Next, and the Sound desk where they were',
  ).toEqual(shut);
  const pip = windowParts(await openWindow(app, win));
  await pip.goLive.click();
  await expect.poll(async () => (await pipNow(win)) !== null).toBe(true);
  await expect(win.locator(LIVE_SLOT).getByTestId('live-pip')).toBeVisible();
  const where = '1280 × 740, Chat open, a box gone up alone';
  expect(
    await settled(where),
    `${where}: LIVE stands, the box’s line in its place (was: its block giving the 6 px short)`,
  ).toEqual({ ...stands, pip: true });
  expect(
    await liveBoxes(win, ['picture', 'back', 'next', 'desk']),
    `${where}: LIVE’s picture, Back and Next, and the Sound desk where they were`,
  ).toEqual({ picture: rest.picture, back: rest.back, next: rest.next, desk: rest.desk });
  await pip.goOff.click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await expect(win.getByTestId('live-pip')).toHaveCount(0);
  expect(
    await settled('1280 × 740, the box taken off'),
    '1280 × 740, the box taken off: LIVE stands',
  ).toEqual(stands);
  expect(
    await liveBoxes(win),
    '1280 × 740, the box taken off: LIVE, its picture, Back and Next, and the Sound desk where they were',
  ).toEqual(rest);
  await app.close();
});

test('with a video input chosen (the mandir’s mixer), below 700 px tall its button on the audience is its icon in the levels’ row, its words said and in its tooltip, and LIVE stands at 1024 × 645 and 1008 × 681, Picture in Picture’s window open too', async () => {
  // The chosen input's "… on the audience" was a row of its own in LIVE's block (36 px): at 1024 × 645 it left 113 px
  // under the whole picture, under the 140 LIVE needs, so the whole column scrolled with nothing open. Below 700 px it
  // joins the levels' row as its icon (the owner's "Yes, both", 11 Dec ~13:1x, via the lead), as Simple Mode's Record.
  // alpha.29 (Pro Mode; lead-approved, 16 Dec, SC-SPECS2B-REPORT.md "Needs owner", pip-panel): the levels and mutes are
  // the Sound desk's, its own slot at the foot of LIVE's column (CHANGES-29.md Layout §6; BUILD-SPEC.md:359-372;
  // 9c3ed8796 "Restore native audio controls in the Sound desk"), so Video's switch is inside that slot, as Audio's
  // level is. The input's button stays in LIVE's own block, among its lines under Back and Next (App.tsx liveAccessory,
  // ArrangementLiveTools.tsx: `arrangement-live-details` in the live slot; 2d2aa5976), below 700 px its icon alone
  // (InputOnAudience.tsx COMPACT_BUTTON). Pro mounts no LiveColumn (d10581c36): LIVE stands as liveStands has it, and
  // with Picture in Picture's window open its boxes, and the Sound desk's, stay where they were.
  test.setTimeout(180_000);
  const { app } = await launchApp(CAMERA);
  const win = await operatorPage(app);
  await operatorReady(win);
  await addCamera(win);
  const input = win.getByTestId('input-on-audience');
  const picture = win.locator(LIVE_PICTURE);
  for (const size of [
    { width: 1024, height: 645 },
    { width: 1008, height: 681 },
  ]) {
    const where = `${String(size.width)} × ${String(size.height)}`;
    await sizeOperatorWindow(app, win, size);
    await expect(input, `${where}: the input's button`).toBeVisible();
    await expect(input).toHaveAccessibleName('Placeholder camera on the audience');
    await expect(input).toHaveAttribute('title', 'Placeholder camera on the audience');
    const row = await win.evaluate(
      ({ live, desk }) => {
        const button = document.querySelector('[data-testid="input-on-audience"]');
        const audio = document.querySelector('[data-testid="sound-level-audio"]');
        const video = document.querySelector('[data-testid="sound-mute-video"]');
        // LIVE's own lines under Back and Next (ArrangementLive.tsx), where App.tsx's liveAccessory is.
        const lines = document.querySelector(`${live} [data-testid="arrangement-live-details"]`);
        const sound = document.querySelector(desk);
        if (!button || !audio || !video || !lines || !sound) return null;
        const own = button.getBoundingClientRect();
        const room = lines.getBoundingClientRect();
        return {
          inLive:
            lines.contains(button) &&
            own.left >= room.left &&
            own.right <= room.right &&
            own.top >= room.top &&
            own.bottom <= room.bottom,
          width: own.width,
          height: own.height,
          inDesk: sound.contains(audio) && sound.contains(video),
          inside: video.getBoundingClientRect().right <= sound.getBoundingClientRect().right + 0.5,
        };
      },
      { live: LIVE_SLOT, desk: DESK_SLOT },
    );
    expect(row, `${where}: the input's button, Audio and Video drawn`).not.toBeNull();
    // Was: on the levels' row (its middle within 2 px of Audio's) and before Audio. alpha.29: the levels are the Sound
    // desk's; the button is in LIVE's own lines.
    expect(row?.inLive, `${where}: in LIVE's own lines, under Back and Next`).toBe(true);
    expect(row?.width ?? 99, `${where}: its icon alone`).toBeLessThanOrEqual(36);
    expect(Math.min(row?.width ?? 0, row?.height ?? 0), `${where}: a 24 px target`).toBeGreaterThanOrEqual(
      24,
    );
    expect(row?.inDesk, `${where}: Audio's level and Video's switch in the Sound desk`).toBe(true);
    expect(row?.inside, `${where}: Video's switch inside the column`).toBe(true);
    await liveStands(win, `${where}: LIVE stands`);
    await expect(picture, `${where}: LIVE's whole picture in sight`).toBeInViewport({ ratio: 1 });
    // Pressed, the input is on the audience; pressed again, it comes off.
    await input.click();
    await expect(input).toHaveAttribute('aria-pressed', 'true');
    await input.click();
    await expect(input).toHaveAttribute('aria-pressed', 'false');
    // Picture in Picture open (its window, from the top bar, since the owner's "only keep on top"): LIVE stands and
    // does not move.
    const before = await picture.boundingBox();
    const still = await liveBoxes(win);
    await openWindow(app, win);
    await liveStands(win, `${where}, Picture in Picture open: LIVE stands`, still);
    expect(await picture.boundingBox(), `${where}, Picture in Picture open: LIVE did not move`).toEqual(
      before,
    );
    await closeWindow(app);
  }
  await app.close();
});
