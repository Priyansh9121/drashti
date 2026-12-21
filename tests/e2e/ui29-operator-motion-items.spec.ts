import { DEFAULT_DARK } from './approved-appearance-axis';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OPERATOR_PROTECTED } from '../../src/renderer/src/motion/operator-paint';
import type { OperatorItem } from '../../src/renderer/src/motion/operator-runtime';
import { CHAT_API } from '../../src/shared/chat';
import { IPC } from '../../src/shared/ipc';
import { apiCall, NETWORK_ENV, networkOn, pairToken } from './devices';
import {
  chooseMenuItem,
  dropFiles,
  importAndGetIds,
  letTimePass,
  openLibrary,
  outputPage,
  outputReady,
  setUpScreen,
  slideEditorWindow,
  sizeSlideEditor,
  type PageGlobals,
} from './helpers';
import { dispatch, row as liveRow } from './time-bar-helpers';
import { caseWindowFilled, unseenOnlyInHoles, type QaOperatorFrames } from './ui29-operator-motion-guards';
import { ciVirtualMacProcessor } from './ci-virtual-mac';
import { makeTestVideo } from './test-media';
import { closeVerdict, frameOf, ghostFramesDrawn } from './opmo-ghost-guard';
import { casePressAt, ownCalls } from './ui29-operator-motion-press';
import {
  EDITOR_OWNER,
  MOTION_RUNS,
  OPERATOR_OWNER,
  applyRun,
  approvedChannels,
  beginEvidence,
  endEvidence,
  evidenceSoFar,
  guardFaults,
  isReduced,
  launchMotionApp,
  owner,
  ownerIdle,
  ownerMode,
  pageGaps,
  validOwner,
  type MotionRun,
  type NativeCall,
  type NativeEvidence,
  type OwnerObservation,
  type PageGap,
} from './ui29-operator-motion-native';

/*
 * sc-opmo (alpha.29 scope rows 9 and 10): every operator motion, M1-01…M1-12 with D-01 (the operator's settings knob
 * and the slide editor's Inspector) and D-02, on its own native route in the built app, in Bold, Calm, the saved
 * Reduced and the computer's reduce-motion. Each run checks that the motion starts on its real trigger, plays only the
 * approved channels of its mode on paint (never a native word, hit box or show control), ends (every animation
 * finished, every paint node, timer and frame loop released, the host's own style as it was) and that Reduced starts
 * nothing at all. The real counters then feed the QA guards unchanged.
 */

type M1Item = Exclude<OperatorItem, 'D-01' | 'D-02'>;
interface Declared {
  property: string;
  durationMs: number;
  token: string;
  spring: boolean;
}
interface Ctx {
  app: ElectronApplication;
  win: Page;
  /** The page whose owner plays the motion (the editor for the Inspector). */
  page: Page;
  key: string;
  state: Record<string, string>;
}
interface ItemCase {
  item: OperatorItem;
  title: string;
  /** The hosts whose paint is this motion's. */
  own: string;
  /** Only these paint kinds on those hosts (another item may paint the same host). */
  kinds?: readonly string[];
  /** The event that presses the motion's trigger; 'state' where a state change starts it (its first factory). */
  pressType: string;
  env?: Record<string, string>;
  timeout?: number;
  setup?: (ctx: Ctx) => Promise<void>;
  /** The native state before the trigger, and the native targets that must keep still. */
  arm: (ctx: Ctx, run: MotionRun) => Promise<Locator[]>;
  trigger: (ctx: Ctx, run: MotionRun) => Promise<void>;
  /** The native end state the trigger reached (in every mode). */
  settled: (ctx: Ctx, run: MotionRun) => Promise<void>;
  reset?: (ctx: Ctx, run: MotionRun) => Promise<void>;
  /** The channels the approved item plays in this mode. */
  declared: (ctx: Ctx, mode: 'lively' | 'calm') => Promise<Declared[]>;
  /** 'subset' where the shared 3-target budget may refuse some members (a cascade). */
  match?: 'exact' | 'subset';
  /** The approved set length for the frame verdict. */
  setMs: (declared: Declared[]) => number;
  stagger?: boolean;
  /** An ambient loop, ended by the operator's next key. */
  ambient?: boolean;
  /** Modes in which the approved item has no channel at all (M1-11 in Calm). */
  silentIn?: readonly ('lively' | 'calm')[];
  /** The trigger itself is the app changing the watched words (a clock's next second, a playlist's count). */
  nativeWords?: boolean;
  /**
   * The motion comes round by itself (M1-10's next second). The evidence may hold more than one round, each judged
   * on its own channels. A run whose own motion was cut, with a show change after it started (by design the runtime
   * releases it), is recorded and played again with fresh evidence, at most twice.
   */
  againWhenCutByShow?: boolean;
}

/** Whether a run's own motion was cut, each host's last call cancelled, with a show change after it started. */
const cutByShow = (evidence: NativeEvidence, own: NativeCall[]) => {
  const show = evidence.ownerAtEnd?.sinceShow;
  if (own.length === 0 || show === undefined || !Number.isFinite(show)) return false;
  const lastPerHost = new Map(own.map((call) => [`${call.hostKey}:${call.paintKind ?? ''}`, call]));
  const cut = [...lastPerHost.values()].every((call) => call.status === 'cancelled');
  return cut && evidence.endedAt - show >= Math.min(...own.map((call) => call.startedAt));
};

/**
 * The frame verdict's timing faults (late, uneven) judge the machine as much as the motion: on a computer shared by
 * other runs they belong to the allocated frame run (DRASHTI_OPMO_FRAMES=1), where every fault counts. Elsewhere the
 * record, the windows, the required motion and Reduced's single change still count; late and uneven are kept in the
 * evidence file.
 */
const FRAME_RUN = process.env['DRASHTI_OPMO_FRAMES'] === '1';
const TIMING = ['late by existing motion-measure rule', 'uneven by existing motion-measure rule'];
const NOT_OBSERVED = 'required motion not observed';
/**
 * O91 and O97 (the lead's rulings of 18 Dec 2026): on CI's virtual Mac alone, a required motion not observed because the
 * window drew at most one frame over its whole length (unseenOnlyInHoles) is not judged, said in an OPMO-VM-HOLE line.
 * GA29s's Mac part 9 (job 154494530039): D-02 both tries and M1-05 once, M1-05 Calm's press with no frame for 1.06 s
 * after it against its 90 ms; GA29t's (job 154668198519): D-01 Bold, one frame 33 ms after its press, then none for
 * 1.38 s against its 180 ms. Every other fault, and this one with two frames or more in the motion's length or on any
 * real Mac, as before.
 */
const frameVerdict = ({ frames, sample }: { frames: string[]; sample: QaOperatorFrames }) => {
  const judged = FRAME_RUN ? frames : frames.filter((f) => !TIMING.includes(f));
  if (!judged.includes(NOT_OBSERVED) || !ciVirtualMacProcessor() || !unseenOnlyInHoles(sample)) return judged;
  console.info(
    `OPMO-VM-HOLE ${JSON.stringify({ name: sample.name, windows: sample.windows, setMs: sample.setMs })}`,
  );
  return judged.filter((f) => f !== NOT_OBSERVED);
};
/** Each run's whole evidence, in the test's own output folder and attached to its report. */
async function keep(name: string, value: unknown) {
  const file = test.info().outputPath(`${name.replace(/[^\w.-]+/gu, '-')}.json`);
  writeFileSync(file, JSON.stringify(value, null, 2));
  await test.info().attach(`${name}.json`, { path: file, contentType: 'application/json' });
}
const longest = (declared: Declared[]) => Math.max(0, ...declared.map((d) => d.durationMs));
const table =
  (item: M1Item, triggers: readonly string[]) =>
  async (ctx: Ctx, mode: 'lively' | 'calm'): Promise<Declared[]> =>
    approvedChannels(ctx.page, item, mode, triggers);
const tokenMs = (page: Page, token: string) =>
  page.evaluate((name) => {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const value = Number.parseFloat(raw);
    return Number.isFinite(value) ? value * (raw.endsWith('ms') ? 1 : 1000) : NaN;
  }, token);
const neutral = async (win: Page) => {
  const title = win.locator('#live-preview-title');
  const box = await title.boundingBox();
  if (!box) throw new Error('LIVE’s title is not on screen');
  await win.mouse.move(box.x + 2, box.y + box.height / 2);
};
/** A Library row nobody has chosen (the chosen one is the operator's, and M1-02 leaves it alone by design). */
const unchosen = (win: Page) =>
  win
    .getByTestId('library-sheet')
    .locator('[data-testid="presentation-row"]:not([aria-current="true"])')
    .first();
const chosenRows = (win: Page) =>
  win.getByTestId('library-sheet').locator('[data-testid="presentation-row"][aria-current="true"]');
const dropNode = (win: Page) =>
  win.getByTestId('playlists').getByTestId('playlist-node').filter({ hasText: 'Placeholder opmo drop' });
const band = (win: Page) => win.locator('[data-band][data-testid="band"]').first();
const bandHeight = (win: Page) => band(win).evaluate((el) => el.getBoundingClientRect().height);
const appearanceDialog = (win: Page) => win.getByTestId('appearance-dialog');
/**
 * Gives the current Layout an appearance with a band. alpha.29's colour sets (every Layout's own catalogue) have
 * none; an appearance of one's own (Make your own…) does, and it is listed in every Layout.
 */
async function bandAppearance(win: Page) {
  if ((await bandHeight(win)) > 0) return;
  const made = await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.appearance.make({
      name: 'Placeholder opmo band',
      base: 'dark',
      accent: '#0b5c7a',
    }),
  );
  expect(made).toMatchObject({ ok: true });
  await expect.poll(() => bandHeight(win)).toBeGreaterThan(0);
}
/** What the editor's knob owner reads before it moves anything: shown, opened, a fine pointer. */
const editorFacts = (ed: Page) =>
  ed.evaluate(() => ({
    hidden: document.hidden,
    windowVisible: document.documentElement.dataset['windowVisible'] ?? null,
    opened: document.documentElement.hasAttribute('data-opened'),
    fine: matchMedia('(hover: hover) and (pointer: fine)').matches,
    forced: matchMedia('(forced-colors: active)').matches,
  }));
/**
 * The editor window's own show clock, read only, as its knob owner reads it: its observation's sinceShow
 * (editor-toggle-bindings.ts), never a function found in a built chunk by a name minifying could change (C099).
 */
const editorSinceShow = (ed: Page) =>
  ed.evaluate((key) => {
    const observe = Reflect.get(document.documentElement, Symbol.for(key)) as
      (() => { sinceShow?: number }) | undefined;
    return observe?.().sinceShow ?? Number.NaN;
  }, EDITOR_OWNER);
/** Every gate the Inspector's knob owner reads from the switch itself (editor-toggle-bindings.ts, read). */
const knobGates = (toggle: Locator) =>
  toggle.evaluate((button) => {
    const knob = button.querySelector('[data-toggle-track] > span');
    const unseen: string[] = [];
    for (let p: Element | null = button; p; p = p.parentElement) {
      const style = getComputedStyle(p);
      if (style.opacity === '0' || style.visibility === 'hidden' || style.display === 'none')
        unseen.push(`${p.tagName}:${p.getAttribute('data-testid') ?? ''}`);
    }
    const box = button.getBoundingClientRect();
    return {
      inInspector: button.closest('[data-testid="inspector"]') !== null,
      covered: button.closest('[hidden], [inert], [data-aside="true"]')?.tagName ?? null,
      refused: button.matches(
        ':disabled, [aria-disabled="true"], [aria-current="true"], [data-live="true"], [data-dragging]',
      ),
      unseen,
      knob: knob !== null,
      box: [box.x, box.y, box.width, box.height].map(Math.round),
      viewport: [innerWidth, innerHeight],
      motion: document.documentElement.dataset['interfaceMotion'] ?? null,
      chip: document.documentElement.dataset['chip'] ?? null,
      owner: document.documentElement.dataset['editorToggleMotion'] !== undefined,
    };
  });
/** The button's own words, including Console's paint wrapper; the hit must belong to this exact button. */
const onItsWords = (button: Locator) =>
  button.evaluate((node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let text = walker.nextNode();
    while (
      text &&
      (!text.textContent?.trim() || text.parentElement?.closest('kbd,svg,[aria-hidden="true"],[hidden]'))
    )
      text = walker.nextNode();
    if (!text) return null;
    const range = document.createRange();
    range.selectNodeContents(text);
    const box = range.getBoundingClientRect();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    return document.elementFromPoint(at.x, at.y)?.closest('button') === node ? at : null;
  });
/**
 * The centre of a button's first icon. Inert Console paint can pass the hit directly to its button; a foreign
 * control or overlay is still rejected. Null where a press there lands elsewhere.
 */
const atItsIcon = (button: Locator) =>
  button.evaluate((node) => {
    const icon = node.querySelector('svg');
    if (!icon) return null;
    const box = icon.getBoundingClientRect();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const hit = document.elementFromPoint(at.x, at.y);
    return hit?.closest('button') === node ? at : null;
  });
const CASES: ItemCase[] = [
  {
    item: 'M1-01',
    title: 'Button face spring on the Wallpaper row’s arrow',
    // M1-01 hosts the app's Button ([data-variant]) that stays where it is: the Library button gives way to its sheet.
    own: '[data-testid="wallpaper-choose"]',
    kinds: ['face'],
    pressType: 'pointerdown',
    arm: async ({ win }) => {
      const choose = win.getByTestId('wallpaper-choose');
      await expect(win.getByTestId('wallpaper-picker')).toHaveCount(0);
      await expect(choose).toHaveAttribute('data-variant', /./u);
      await choose.scrollIntoViewIfNeeded();
      await neutral(win);
      return [choose];
    },
    trigger: async ({ win }) => {
      await win.getByTestId('wallpaper-choose').click();
    },
    settled: async ({ win }) => {
      await expect(win.getByTestId('wallpaper-choose')).toHaveAttribute('aria-expanded', 'true');
      await expect(win.getByTestId('wallpaper-picker')).toBeVisible();
    },
    reset: async ({ win }) => {
      await win.getByTestId('wallpaper-picker-close').click();
      await expect(win.getByTestId('wallpaper-picker')).toHaveCount(0);
    },
    declared: table('M1-01', ['pointer-press', 'pointer-release']),
    // Press then release retarget one face; Calm has the press only.
    match: 'subset',
    setMs: longest,
  },
  {
    item: 'M1-01',
    title: 'Button face spring on an icon-only button pressed on its icon (the Phones button)',
    // A press on an icon lands on its svg (or a path in it), and the button it is drawn in is the one pressed (sc-specs3,
    // 16 Dec: the header's icon-only buttons painted nothing pressed at their centre, only at a corner).
    own: '[data-testid="open-network"]',
    kinds: ['face'],
    pressType: 'pointerdown',
    env: NETWORK_ENV,
    arm: async ({ win }) => {
      const network = win.getByTestId('open-network');
      await expect(win.getByTestId('network-panel')).toHaveCount(0);
      await expect(network).toHaveAttribute('data-variant', /./u);
      await neutral(win);
      expect(await atItsIcon(network), 'the press lands on the button’s icon').not.toBeNull();
      return [network];
    },
    trigger: async ({ win }) => {
      await win.getByTestId('open-network').locator('svg').first().click();
    },
    settled: async ({ win }) => {
      await expect(win.getByTestId('network-panel')).toBeVisible();
    },
    reset: async ({ win }) => {
      await win.getByRole('button', { name: 'Close phones and tablets' }).click();
      await expect(win.getByTestId('network-panel')).toHaveCount(0);
    },
    declared: table('M1-01', ['pointer-press', 'pointer-release']),
    match: 'subset',
    setMs: longest,
  },
  {
    item: 'M1-02',
    title: 'Library card lift and light on a real unchosen row',
    own: '[data-testid="presentation-row"]',
    pressType: 'pointerover',
    arm: async ({ win, state }) => {
      await openLibrary(win);
      const row = unchosen(win);
      await expect(row).toBeVisible();
      state['chosen'] = String(await chosenRows(win).count());
      await row.scrollIntoViewIfNeeded();
      await neutral(win);
      return [row];
    },
    trigger: async ({ win }) => {
      const box = await unchosen(win).boundingBox();
      if (!box) throw new Error('The unchosen row is not on screen');
      await win.mouse.move(box.x + 8, box.y + box.height / 2);
    },
    settled: async ({ win, state }) => {
      // Pointing chooses nothing: the chosen rows are the ones there were.
      await expect(unchosen(win)).toBeVisible();
      await expect(chosenRows(win)).toHaveCount(Number(state['chosen']));
    },
    reset: async ({ win }) => {
      await neutral(win);
    },
    declared: table('M1-02', ['pointer-enter']),
    setMs: longest,
  },
  {
    item: 'M1-03',
    title: 'Visible list cascade as the Presentations tab brings its rows',
    own: '[data-testid="presentation-row"]',
    pressType: 'click',
    arm: async ({ win }) => {
      await openLibrary(win);
      await win.getByTestId('library-tab-media').click();
      await expect(win.getByTestId('library-tab-media')).toHaveAttribute('aria-selected', 'true');
      await expect(win.getByTestId('library-sheet').getByTestId('presentation-row')).toHaveCount(0);
      await neutral(win);
      return [win.getByTestId('library-tab-presentations')];
    },
    trigger: async ({ win }) => {
      await win.getByTestId('library-tab-presentations').click();
    },
    settled: async ({ win }) => {
      await expect(win.getByTestId('library-sheet').getByTestId('presentation-row')).not.toHaveCount(0);
    },
    declared: table('M1-03', ['play']),
    match: 'subset',
    stagger: true,
    setMs: longest,
  },
  {
    item: 'M1-04',
    title: 'Tab marker glide between the Library’s tabs',
    own: '[role="tab"]',
    pressType: 'click',
    arm: async ({ win }) => {
      await openLibrary(win);
      const tab = win.getByTestId('library-tab-presentations');
      if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await neutral(win);
      return [tab, win.getByTestId('library-tab-media')];
    },
    trigger: async ({ win }) => {
      await win.getByTestId('library-tab-media').click();
    },
    settled: async ({ win }) => {
      await expect(win.getByTestId('library-tab-media')).toHaveAttribute('aria-selected', 'true');
    },
    reset: async ({ win }) => {
      await win.getByTestId('library-tab-presentations').click();
      await expect(win.getByTestId('library-tab-presentations')).toHaveAttribute('aria-selected', 'true');
    },
    declared: table('M1-04', ['play']),
    setMs: longest,
  },
  {
    item: 'M1-05',
    title: 'Panel backplate as a tool’s body opens from the rail',
    own: '[data-tool-body], [id$="-body"], [data-testid="tool-drawer"]',
    pressType: 'click',
    arm: async ({ win }) => {
      const tool = win.getByTestId('tool-rail-timers');
      await expect(tool).toBeVisible();
      if ((await tool.getAttribute('aria-expanded')) === 'true') await tool.click();
      await expect(tool).toHaveAttribute('aria-expanded', 'false');
      await tool.scrollIntoViewIfNeeded();
      await neutral(win);
      return [tool];
    },
    trigger: async ({ win }) => {
      await win.getByTestId('tool-rail-timers').click();
    },
    settled: async ({ win }) => {
      await expect(win.getByTestId('tool-rail-timers')).toHaveAttribute('aria-expanded', 'true');
      await expect(win.getByTestId('open-calendar')).toBeVisible();
    },
    reset: async ({ win }) => {
      await win.getByTestId('tool-rail-timers').click();
      await expect(win.getByTestId('tool-rail-timers')).toHaveAttribute('aria-expanded', 'false');
    },
    declared: table('M1-05', ['play']),
    setMs: longest,
  },
  {
    item: 'M1-06',
    title: 'Library surface continuity as the sheet opens',
    own: '[data-testid="library-sheet"]',
    pressType: 'click',
    arm: async ({ win }) => {
      if ((await win.getByTestId('library-sheet').count()) > 0)
        await win.getByTestId('library-close').click();
      await expect(win.getByTestId('library-sheet')).toHaveCount(0);
      await neutral(win);
      // The Library button goes as its sheet comes (one space at a time): the column it opens in stays.
      return [win.getByTestId('column-left')];
    },
    trigger: async ({ win }) => {
      await win.getByTestId('library-button').click();
    },
    settled: async ({ win }) => {
      await expect(win.getByTestId('library-sheet')).toBeVisible();
    },
    reset: async ({ win }) => {
      await win.getByTestId('library-close').click();
      await expect(win.getByTestId('library-sheet')).toHaveCount(0);
    },
    declared: table('M1-06', ['play']),
    setMs: longest,
    // The column takes the sheet's own words as it opens.
    nativeWords: true,
  },
  {
    item: 'M1-07',
    title: 'Chooser origin as the Wallpaper picker opens from its arrow',
    own: '#wallpaper-picker',
    pressType: 'click',
    arm: async ({ win }) => {
      await expect(win.getByTestId('wallpaper-picker')).toHaveCount(0);
      const choose = win.getByTestId('wallpaper-choose');
      await choose.scrollIntoViewIfNeeded();
      await neutral(win);
      return [choose];
    },
    trigger: async ({ win }) => {
      await win.getByTestId('wallpaper-choose').click();
    },
    settled: async ({ win }) => {
      await expect(win.getByTestId('wallpaper-picker')).toBeVisible();
    },
    reset: async ({ win }) => {
      await win.getByTestId('wallpaper-picker-close').click();
      await expect(win.getByTestId('wallpaper-picker')).toHaveCount(0);
    },
    declared: table('M1-07', ['open']),
    setMs: longest,
  },
  {
    item: 'M1-08',
    title: 'Dialog surface settle as New… opens the words editor',
    own: '[role="dialog"], [role="alertdialog"], :has(> [role="dialog"][aria-modal="true"])',
    pressType: 'click',
    arm: async ({ win }) => {
      await openLibrary(win);
      await expect(win.getByTestId('words-editor')).toHaveCount(0);
      await neutral(win);
      return [win.getByTestId('library-tools').getByRole('button', { name: 'New…' })];
    },
    trigger: async ({ win }) => {
      await win.getByTestId('library-tools').getByRole('button', { name: 'New…' }).click();
    },
    settled: async ({ win }) => {
      await expect(win.getByTestId('words-editor')).toBeVisible();
    },
    reset: async ({ win }) => {
      await win.getByTestId('words-editor').getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(win.getByTestId('words-editor')).toHaveCount(0);
    },
    declared: table('M1-08', ['open']),
    setMs: (declared) => longest(declared) + 40,
  },
  {
    item: 'M1-09',
    title: 'Notice arrival for the words editor’s own refusal',
    own: '[data-notice], [data-testid="undo-removal"]',
    pressType: 'click',
    arm: async ({ win }) => {
      await openLibrary(win);
      if ((await win.getByTestId('words-editor').count()) > 0)
        await win.getByTestId('words-editor').getByRole('button', { name: 'Cancel', exact: true }).click();
      await win.getByTestId('library-tools').getByRole('button', { name: 'New…' }).click();
      const editor = win.getByTestId('words-editor');
      await expect(editor).toBeVisible();
      await expect(editor.locator('[data-notice]')).toHaveCount(0);
      await neutral(win);
      return [editor.getByRole('button', { name: 'Make slides' })];
    },
    trigger: async ({ win }) => {
      await win.getByTestId('words-editor').getByRole('button', { name: 'Make slides' }).click();
    },
    settled: async ({ win }) => {
      await expect(win.getByTestId('words-editor').locator('[data-notice]')).toHaveText(
        'Give the presentation a name.',
      );
    },
    reset: async ({ win }) => {
      await win.getByTestId('words-editor').getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(win.getByTestId('words-editor')).toHaveCount(0);
    },
    declared: table('M1-09', ['play']),
    setMs: longest,
  },
  {
    item: 'M1-10',
    title: 'Exact-value number ticker on the background video’s time bar',
    own: '[data-testid$="-elapsed"]',
    pressType: 'state',
    env: { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' },
    timeout: 240_000,
    setup: async ({ app, win, state }) => {
      const dir = mkdtempSync(join(tmpdir(), 'drashti-opmo-ticker-'));
      const file = await makeTestVideo(win, join(dir, 'Placeholder ticker clip.webm'), {
        seconds: 40,
        hue: 200,
        tone: 440,
      });
      const [mediaId = ''] = await importAndGetIds(win, [file]);
      state['mediaId'] = mediaId;
      await setUpScreen(win, 'Main Hall', 0);
      // The hall's warm-up over before the clip starts (the lead, 16 Dec 20:31: "M1-10 setup (b) wait for the output's
      // warm-up end before the background video (keeps first-second coverage)"). On GitHub's runners the operator page
      // drew no frame for about a second inside a windowed output's warm-up (j9w OPMO_GAP 953 and 984 ms, the page
      // visible and focused), where the clip's first second rolls; the freeze is sc-a11y-2's. The first second is still
      // judged, after the warm-up.
      const hall = await outputPage(app);
      await outputReady(hall);
      await expect(hall.getByTestId('output-root')).not.toHaveAttribute('data-warm-up', 'warming');
      await dispatch(win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
      });
      await expect(liveRow(win, 'background').getByTestId('time-bar-elapsed')).toHaveText(/^\d+:\d\d$/, {
        timeout: 20_000,
      });
      // And the show settled before the runs. With the hall warmed, Main's last change for the clip's start comes 40 to
      // 270 ms after its time bar first reads (sc-opmo-2's probe, 16 Dec), where the first run's move to its neutral spot
      // falls: a show change within 500 ms of that move counts as the pointer's, and the LIVE aura (M1-11) it starts in
      // Lively keeps the owner busy (opmo-83: ownerIdle [0, 1, 0, 1, 1] for 20 s, the evidence never begun).
      await expect.poll(async () => (await owner(win)).sinceShow ?? 0).toBeGreaterThan(800);
    },
    arm: async ({ win }) => {
      const elapsed = liveRow(win, 'background').getByTestId('time-bar-elapsed');
      await elapsed.scrollIntoViewIfNeeded();
      await neutral(win);
      return [elapsed];
    },
    trigger: async ({ win }, run) => {
      // The clip plays on by itself: its elapsed time changes at its next whole second.
      const elapsed = liveRow(win, 'background').getByTestId('time-bar-elapsed');
      // What the owner knew as it judged each second: this observer, made after the owner's own, runs just after it
      // in the same moment, so its show clock and start count are the ones the owner's roll was judged on.
      // With it, what the owner's roll reads as it judges a second (operator-bindings.ts roll, operatorTargetVisible):
      // the words, an opaque ground under them, the box left in the window, the page's hidden flag and the paint budget
      // in use. GitHub's Windows runner refused every second with none of its reasons in the log (round A3).
      // And the runtime's own gates (operator-runtime.ts modeNow and allowed, operator-paint.ts): the saved mode and the
      // chip, the window opened, forced colours, the input in the last 500 ms and a fine pointer, the box as the owner
      // sees it (a hiding ancestor, an unseen style, every clipping ancestor) and whether it is safe (a protected or live
      // row). Only noted, never judged.
      await elapsed.evaluate(
        (node, [key, guarded]) => {
          const read = Reflect.get(document.documentElement, Symbol.for(key)) as () => {
            sinceShow?: number;
            factoryStarts: number;
            activeTransient: number;
            mode: string;
            savedMode?: string | null;
            chip?: string | null;
            opened?: boolean;
            recentInput?: string;
            finePointer?: boolean;
          };
          const name = (el: Element) =>
            `${el.localName}${el.id ? `#${el.id}` : ''}[${el.getAttribute('data-testid') ?? ''}]`;
          // operatorTargetVisible, as the owner reads it.
          const seenAsOwner = () => {
            const target = node as HTMLElement;
            if (!target.isConnected) return 'not in the page';
            if (target.hidden) return 'hidden';
            const hider = target.closest('[hidden], [inert], [data-aside="true"]');
            if (hider) return `under ${name(hider)}`;
            const rect = target.getBoundingClientRect();
            let left = Math.max(0, rect.left),
              right = Math.min(innerWidth, rect.right);
            let top = Math.max(0, rect.top),
              bottom = Math.min(innerHeight, rect.bottom);
            for (let parent: HTMLElement | null = target; parent; parent = parent.parentElement) {
              const style = getComputedStyle(parent);
              if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0')
                return `unseen at ${name(parent)}: ${style.visibility}, ${style.display}, opacity ${style.opacity}`;
              if (parent === target) continue;
              const clipX = style.overflowX !== 'visible',
                clipY = style.overflowY !== 'visible';
              if (!clipX && !clipY) continue;
              const box = parent.getBoundingClientRect();
              if (clipX) {
                left = Math.max(left, box.left + parent.clientLeft);
                right = Math.min(right, box.left + parent.clientLeft + parent.clientWidth);
              }
              if (clipY) {
                top = Math.max(top, box.top + parent.clientTop);
                bottom = Math.min(bottom, box.top + parent.clientTop + parent.clientHeight);
              }
              if (!(right > left && bottom > top)) return `clipped to nothing at ${name(parent)}`;
            }
            return `${String(Math.round(right - left))}x${String(Math.round(bottom - top))} left`;
          };
          // operatorTargetSafe(host), as the roll's play asks it (not a surface).
          const safeAsOwner = () => {
            const target = node as HTMLElement;
            const guard = target.closest(guarded);
            if (guard) return `inside ${name(guard)}`;
            const inner = target.querySelector(`${guarded}, [data-live-dot], [data-live-edge]`);
            if (inner) return `holds ${name(inner)}`;
            if (
              target.matches(
                ':disabled, [aria-disabled="true"], [aria-current="true"], [data-live="true"], [data-dragging]',
              )
            )
              return 'its own state';
            return 'safe';
          };
          const ground = () => {
            for (
              let around: HTMLElement | null = node as HTMLElement;
              around;
              around = around.parentElement
            ) {
              const colour = getComputedStyle(around).backgroundColor;
              if (colour !== 'transparent' && !/^rgba\([^)]*,\s*0\)$/u.test(colour)) return colour;
            }
            return null;
          };
          const shown = () => {
            const r = node.getBoundingClientRect();
            const w = Math.min(innerWidth, r.right) - Math.max(0, r.left);
            const h = Math.min(innerHeight, r.bottom) - Math.max(0, r.top);
            return `${String(Math.round(Math.max(0, w)))}x${String(Math.round(Math.max(0, h)))} of ${String(Math.round(r.width))}x${String(Math.round(r.height))} in ${String(innerWidth)}x${String(innerHeight)}`;
          };
          const ticks: Record<string, unknown>[] = [];
          (Reflect.get(globalThis, 'opmoTickWatch') as MutationObserver | undefined)?.disconnect();
          const watch = new MutationObserver(() => {
            const o = read();
            ticks.push({
              sinceShow: o.sinceShow ?? Number.NaN,
              factoryStarts: o.factoryStarts,
              words: node.textContent,
              connected: node.isConnected,
              hidden: document.hidden,
              shown: shown(),
              ground: ground(),
              activeTransient: o.activeTransient,
              mode: o.mode,
              savedMode: o.savedMode,
              chip: o.chip,
              opened: o.opened,
              forced: matchMedia('(forced-colors: active)').matches,
              recentInput: o.recentInput,
              finePointer: o.finePointer,
              seenAsOwner: seenAsOwner(),
              safe: safeAsOwner(),
            });
          });
          watch.observe(node, { characterData: true, childList: true, subtree: true });
          Reflect.set(globalThis, 'opmoTickWatch', watch);
          Reflect.set(globalThis, 'opmoTicks', ticks);
          Reflect.set(globalThis, 'opmoTickFrom', node.textContent);
        },
        [OPERATOR_OWNER, OPERATOR_PROTECTED] as const,
      );
      let starts = (await owner(win)).factoryStarts;
      for (let tick = 0; tick < 4; tick++) {
        const now = await elapsed.textContent();
        await expect(elapsed).not.toHaveText(now ?? '', { timeout: 5_000 });
        if (isReduced(run)) return;
        const seen = await win.evaluate(() =>
          (Reflect.get(globalThis, 'opmoTicks') as { sinceShow: number; factoryStarts: number }[]).at(-1),
        );
        // By design nothing starts within 800 ms of a show change (any engine patch): when one landed with this
        // second, the ticker stood down, and the next second is the one to watch. Any other refusal fails below.
        // A second its observer missed (the words node made anew) is not judged: the next one is.
        if (!seen) continue;
        if (seen.factoryStarts > starts) {
          // A played second's reading, so a runner that refuses can be set beside one that plays.
          console.log('OPMO_M110_PLAYED', JSON.stringify({ run: run.label, tick: seen }));
          return;
        }
        if (seen.sinceShow > 800) {
          // Refused outside the quiet window: the verdict below fails it; this says what the roll read.
          const refused = await win.evaluate(() => Reflect.get(globalThis, 'opmoTicks') as unknown[]);
          const from = await win.evaluate(() => Reflect.get(globalThis, 'opmoTickFrom') as unknown);
          console.log('OPMO_M110_REFUSED', JSON.stringify({ run: run.label, from, ticks: refused }));
          test.info().annotations.push({
            type: `M1-10 refused (${run.label})`,
            description: JSON.stringify(refused.at(-1)),
          });
          return;
        }
        starts = seen.factoryStarts;
      }
    },
    settled: async ({ win }) => {
      await expect(liveRow(win, 'background').getByTestId('time-bar-elapsed')).toHaveText(/^\d+:\d\d$/);
    },
    declared: table('M1-10', ['play']),
    setMs: longest,
    nativeWords: true,
    againWhenCutByShow: true,
  },
  {
    item: 'M1-11',
    title: 'Breathing LIVE aura after the show’s quiet period',
    own: '[data-testid="live-dot"]',
    pressType: 'pointerdown',
    ambient: true,
    silentIn: ['calm'],
    setup: async ({ win }) => {
      const problem = await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const id = (await d.library.listPresentations()).find((p) => p.name === 'Language test slides')?.id;
        if (!id) return 'no placeholder presentation';
        await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 });
        return '';
      });
      expect(problem).toBe('');
      await expect(win.locator('#live-preview-title')).toHaveAttribute('data-lit', 'true');
    },
    arm: ({ win }) => Promise.resolve([win.getByTestId('live-dot'), win.locator('#live-preview-title')]),
    trigger: async ({ win }) => {
      const box = await win.locator('#live-preview-title').boundingBox();
      if (!box) throw new Error('LIVE’s title is not on screen');
      await win.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
    },
    settled: async ({ win }) => {
      await expect(win.locator('#live-preview-title')).toHaveAttribute('data-lit', 'true');
    },
    declared: table('M1-11', ['play']),
    setMs: longest,
  },
  {
    item: 'M1-12',
    title: 'List settle as a file from the Finder drops onto a playlist’s row',
    own: '[data-testid="playlist-node"]',
    pressType: 'drop',
    setup: async ({ win, state }) => {
      const made = await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.playlists.create('Placeholder opmo drop', null, false),
      );
      expect(made).toMatchObject({ ok: true });
      // One file for each run, so each drop adds one item.
      const dir = mkdtempSync(join(tmpdir(), 'drashti-opmo-drop-'));
      for (const n of [1, 2, 3, 4])
        writeFileSync(
          join(dir, `Placeholder opmo drop ${String(n)}.txt`),
          `[Verse]\nPlaceholder opmo drop ${String(n)}\n`,
        );
      state['dir'] = dir;
    },
    arm: async ({ win }) => {
      // The Library shut, so the list is in view and stays so: a drag from the Library's sheet lands too (the sheet
      // stands aside), but the sheet comes back over the list at once and, by design, cuts the settle (the report).
      if ((await win.getByTestId('library-sheet').count()) > 0)
        await win.getByTestId('library-close').click();
      await expect(win.getByTestId('library-sheet')).toHaveCount(0);
      await expect(dropNode(win)).toBeVisible();
      await neutral(win);
      return [dropNode(win)];
    },
    trigger: async ({ win, state }) => {
      const n = Number(state['drops'] ?? '0') + 1;
      // The repo's drop from the Finder (helpers.ts dropFiles): real files on the row, through the app's own handlers.
      await dropFiles(
        win,
        dropNode(win),
        [join(state['dir'] ?? '', `Placeholder opmo drop ${String(n)}.txt`)],
        {
          overlay: false,
        },
      );
      state['drops'] = String(n);
    },
    settled: async ({ win, state }) => {
      await expect
        .poll(async () =>
          win.evaluate(async () => {
            const d = (globalThis as PageGlobals).drashti;
            const node = (await d.playlists.tree()).find((n) => n.name === 'Placeholder opmo drop');
            return node ? (await d.playlists.items(node.id)).length : -1;
          }),
        )
        .toBe(Number(state['drops']));
    },
    declared: table('M1-12', ['pointer-drop']),
    setMs: longest,
    nativeWords: true,
  },
  {
    item: 'D-01',
    title: 'Settings knob glide on the Appearance window’s Moving switch',
    own: 'button[role="switch"]',
    pressType: 'pointerdown',
    setup: async ({ app, win }) => {
      await chooseMenuItem(app, 'appearance-window');
      await expect(win.getByTestId('appearance-dialog')).toBeVisible();
    },
    arm: async ({ win }) => {
      const toggle = win.getByTestId('appearance-moving');
      await toggle.scrollIntoViewIfNeeded();
      await neutral(win).catch(() => undefined);
      return [toggle];
    },
    trigger: async ({ win, state }) => {
      const toggle = win.getByTestId('appearance-moving');
      state['checked'] = (await toggle.getAttribute('aria-checked')) ?? '';
      await toggle.click();
    },
    settled: async ({ win, state }) => {
      await expect(win.getByTestId('appearance-moving')).toHaveAttribute(
        'aria-checked',
        state['checked'] === 'true' ? 'false' : 'true',
      );
      await expect(
        win.getByTestId('appearance-moving').locator('[data-toggle-track] > span'),
      ).not.toHaveAttribute('data-operator-motion-paint', /./u);
    },
    declared: async ({ page }, mode) => [
      {
        property: 'transform',
        durationMs: await tokenMs(page, mode === 'lively' ? '--dur-move' : '--dur-hover'),
        token: mode === 'lively' ? '--dur-move' : '--dur-hover',
        spring: mode === 'lively',
      },
    ],
    setMs: longest,
  },
  {
    item: 'D-02',
    title: 'Band sweep as the Layout changes from the Appearance window',
    own: '[data-band] > *',
    pressType: 'state',
    setup: async ({ app, win, state }) => {
      await chooseMenuItem(app, 'appearance-window');
      await expect(appearanceDialog(win)).toBeVisible();
      await bandAppearance(win);
      const first = await win.locator('html').getAttribute('data-appearance');
      if (!first) throw new Error('No chosen band appearance');
      const second = DEFAULT_DARK.id;
      state['pair'] = `${first} ${second}`;
      await appearanceDialog(win)
        .locator(`[data-testid="appearance-choice"][data-choice="${second}"]`)
        .click();
      await expect(win.locator('html')).toHaveAttribute('data-appearance', second);
    },
    arm: async ({ win, state }) => {
      const [first = '', second = ''] = (state['pair'] ?? '').split(' ');
      if ((await win.locator('html').getAttribute('data-appearance')) !== second) {
        await appearanceDialog(win).locator(`[data-choice="${second}"]`).click();
        await expect(win.locator('html')).toHaveAttribute('data-appearance', second);
      }
      state['next'] = first;
      const choice = appearanceDialog(win).locator(`[data-choice="${first}"]`);
      await choice.scrollIntoViewIfNeeded();
      return [choice];
    },
    trigger: async ({ win, state }) => {
      await appearanceDialog(win)
        .locator(`[data-choice="${state['next'] ?? ''}"]`)
        .click();
    },
    settled: async ({ win, state }) => {
      await expect(win.locator('html')).toHaveAttribute('data-appearance', state['next'] ?? '');
      await expect.poll(() => bandHeight(win)).toBeGreaterThan(0);
    },
    // The Layout's card takes its own chosen mark.
    nativeWords: true,
    declared: async ({ page }, mode) =>
      mode === 'lively'
        ? ['opacity', 'transform'].map((property) => ({
            property,
            durationMs: 320,
            token: '--dur-sweep',
            spring: false,
          }))
        : [
            {
              property: 'opacity',
              durationMs: await tokenMs(page, '--dur-crossfade'),
              token: '--dur-crossfade',
              spring: false,
            },
          ],
    match: 'subset',
    stagger: true,
    setMs: (declared) => longest(declared) + 4 * 40,
  },
];

/**
 * Where the record has no frame for 400 ms, a note of the page's own frames and visibility in that stretch (the lead,
 * 16 Dec; GitHub's Mac runner drew none of D-02's held sweeps; 750 ms until j9w's M1-10 played into gaps of 734 and
 * 594 ms that went unnoted): none, the page drew nothing; some, the record missed them. Times are from the record's
 * first frame. Print-only.
 */
function noteGaps(name: string, evidence: NativeEvidence): PageGap[] {
  const gaps = pageGaps(evidence, 400);
  const first = evidence.frames[0] ?? 0;
  if (gaps.length > 0)
    console.log(
      'OPMO_GAP',
      JSON.stringify({
        name,
        gaps: gaps.map((gap) => ({
          ...gap,
          from: Math.round(gap.from - first),
          to: Math.round(gap.to - first),
        })),
      }),
    );
  return gaps;
}

/** How long the evidence waits, at most, for enough frames to judge a case (caseWindowFilled). */
const FRAMES_WAIT_MS = 3000;
/**
 * Keeps the evidence going until its frames are enough to judge the case (the lead, 16 Dec): from its press, as the
 * frame guard takes it, to its approved set length. A runner that drew no frame for a while (GitHub's Mac runner,
 * round A3) is waited for; past FRAMES_WAIT_MS the record is judged as it stands, and fails as before. Where the frames
 * are already enough, as on a runner that draws every frame, it returns at once.
 */
async function framesToJudge(c: ItemCase, ctx: Ctx, run: MotionRun): Promise<void> {
  const mode = ownerMode(run);
  const setMs = c.setMs(mode === 'off' ? [] : await c.declared(ctx, mode));
  const until = Date.now() + FRAMES_WAIT_MS;
  for (;;) {
    const e = await evidenceSoFar(ctx.page);
    // The case window's press as guardFaults takes it: a state-started motion's is its own start, not the first frame.
    const pressAt = casePressAt(c, e);
    if (caseWindowFilled(e.frames, pressAt, setMs) || Date.now() > until) return;
    await letTimePass(ctx.page, 50, 'the runner draws again before its frames are judged');
  }
}

async function playOnce(c: ItemCase, ctx: Ctx, run: MotionRun) {
  const { page, key, win } = ctx;
  const mode = ownerMode(run);
  // The operator is at this window: in front and shown (a covered window is hidden to Chromium, and by design the
  // owner starts nothing in a hidden window).
  await page.bringToFront();
  await expect
    .poll(() =>
      page.evaluate(() => document.hidden || document.documentElement.dataset['windowVisible'] === 'no'),
    )
    .toBe(false);
  const watch = await c.arm(ctx, run);
  if (key === OPERATOR_OWNER)
    await expect.poll(async () => (await owner(win)).sinceShow ?? 0).toBeGreaterThan(800);
  await ownerIdle(page, key);
  const pressTypes = c.pressType === 'state' ? [] : [c.pressType];
  // The owner as the evidence began, in the same frame.
  const before = validOwner(await beginEvidence(page, watch, pressTypes, c.own, key), key);
  if (key === OPERATOR_OWNER) expect(before).toMatchObject({ mode, systemReduced: run.systemReduced });
  else expect(before).toMatchObject({ systemReduced: run.systemReduced });
  let evidence: NativeEvidence;
  let during: OwnerObservation | null = null;
  try {
    await c.trigger(ctx, run);
    if (c.ambient && mode === 'lively') {
      await expect.poll(async () => (await owner(page, key)).activeAmbient).toBe(1);
      during = await owner(page, key);
      // The loop breathes a while, so its frames are seen, then the operator's next key ends it at once, and it never
      // starts again from the keyboard.
      await letTimePass(page, 400, 'the ambient loop breathes before the key');
      await page.keyboard.press('Shift');
      await ownerIdle(page, key);
      await letTimePass(page, 1200, 'a keyboard-only gap must not restart the ambient loop');
    } else if (isReduced(run) || c.silentIn?.includes(mode as 'lively' | 'calm')) {
      await letTimePass(page, 400, 'nothing may start in Reduced or where the mode has no channel');
    }
    await ownerIdle(page, key);
    await framesToJudge(c, ctx, run);
  } finally {
    evidence = await endEvidence(page, key);
  }
  // The owner as the evidence ended, in the same frame: a motion that comes round again by itself starts after it.
  const after = validOwner(evidence.ownerAtEnd, key);
  return { before, after, during, evidence };
}

/*
 * The page a run had, where a runner's own speed can decide the verdict (D-02's band sweep, M1-10's roll; the lead, 16
 * Dec): annotated on each run, so a CI result shows the page it was measured on. Only noted, never judged here.
 * Chromium's own gpu_compositing beside the app's chip word, which launchMotionApp pins (DRASHTI_TEST_GPU_COMPOSITING),
 * and the frames the frame guard counts in the run's window (operatorFrameFaults: pressAt <= at < until).
 */
const NOTED_PAGES: readonly OperatorItem[] = ['D-02', 'M1-10'];
async function runPageNote(
  app: ElectronApplication,
  win: Page,
  mode: string | undefined,
  sample: {
    record: { frames: readonly number[] };
    windows: readonly { pressAt: number; until: number }[];
    periodMs: number;
  },
): Promise<string> {
  const compositing = await app.evaluate(({ app: a }) => a.getGPUFeatureStatus().gpu_compositing);
  const chip = await win.evaluate(() => document.documentElement.dataset['chip'] ?? '(none)');
  const window = sample.windows[0];
  const frames = window ? sample.record.frames.filter((at) => at >= window.pressAt && at < window.until) : [];
  const gaps = frames.slice(1).map((at, i) => at - (frames[i] ?? at));
  const ms = (n: number) => (Number.isFinite(n) ? `${n.toFixed(1)} ms` : 'none');
  return [
    `mode ${mode ?? '(none)'}`,
    `chip ${chip}`,
    `gpu_compositing ${compositing}`,
    `${String(frames.length)} frames in its window`,
    `median gap ${ms(sample.periodMs)}`,
    `largest gap ${ms(gaps.length > 0 ? Math.max(...gaps) : Number.NaN)}`,
  ].join(', ');
}
/** Chromium's renderer, read from Main once a test, after its runs (on Windows 'complete' starts a collection). */
async function rendererNote(app: ElectronApplication): Promise<string> {
  // The 5 s bound is the test's own timer: no Node timer runs inside a call into Main (e2e-main-evaluate.test.ts).
  const read = app.evaluate(async ({ app: a }) => {
    const info = (await a.getGPUInfo('complete')) as {
      auxAttributes?: { glRenderer?: string; softwareRendering?: boolean };
    };
    const aux = info.auxAttributes ?? {};
    const name = aux.glRenderer?.trim() ?? '';
    return `${name === '' ? '(unnamed)' : name}${aux.softwareRendering ? ', software rendering' : ''}`;
  });
  read.catch(() => undefined);
  let bound: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<string>((done) => {
    bound = setTimeout(() => done('not answered within 5 s'), 5000);
  });
  try {
    return await Promise.race([read, late]);
  } finally {
    clearTimeout(bound);
  }
}
/**
 * Main holds the operator window's appearance:changed for the time holdFor last set (0: sent at once), as an older
 * computer's write lands late: Main keeps the choice and tells every window before <html> is drawn. sc-opmo's probe (16
 * Dec) held it 600 and 900 ms on a Mac, and D-02's sweep, its cause read from a gesture 500 ms old at most, was skipped.
 */
async function holdAppearanceWrites(app: ElectronApplication, win: Page): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, [url, changed]) => {
      const own = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === url);
      if (!own) throw new Error('no operator window');
      const contents = own.webContents;
      const send = contents.send.bind(contents);
      Reflect.set(globalThis, '__opmoAppearanceHold', 0);
      contents.send = (channel: string, ...args: unknown[]) => {
        const ms = Number(Reflect.get(globalThis, '__opmoAppearanceHold') ?? 0);
        if (channel === changed && ms > 0) setTimeout(() => send(channel, ...args), ms);
        else send(channel, ...args);
      };
    },
    [win.url(), IPC.appearance.changed] as const,
  );
}
const holdFor = (app: ElectronApplication, ms: number) =>
  app.evaluate((_electron, hold) => {
    Reflect.set(globalThis, '__opmoAppearanceHold', hold);
  }, ms);

/*
 * D-02 with its write landing late (the lead's design B, 16 Dec): Main holds the Layout's write 600 and 900 ms after the
 * press, and the sweep plays exactly as the D-02 case approves it (Bold's slide and fade, staggered; Calm's crossfade;
 * nothing in Reduced). Its cause is the press itself, matched to the write it started, never a clock.
 */
const D02 = CASES.find((c) => c.item === 'D-02');
if (!D02) throw new Error('no D-02 case');
const HELD_D02: ItemCase[] = [600, 900].map((ms) => ({
  ...D02,
  title: `${D02.title}, its write landing ${String(ms)} ms after the press`,
  setup: async (ctx) => {
    await D02.setup?.(ctx);
    await holdAppearanceWrites(ctx.app, ctx.win);
  },
  trigger: async (ctx, run) => {
    await holdFor(ctx.app, ms);
    try {
      const pressed = Date.now();
      await D02.trigger(ctx, run);
      // The evidence holds the late write: the sweep starts as <html> lands.
      await expect(ctx.win.locator('html')).toHaveAttribute('data-appearance', ctx.state['next'] ?? '');
      expect(Date.now() - pressed, 'the Layout’s write landed late').toBeGreaterThanOrEqual(ms);
    } finally {
      await holdFor(ctx.app, 0);
    }
  },
}));

for (const c of [...CASES, ...HELD_D02])
  test(`${c.item}: ${c.title} (Bold, Calm, saved Reduced, system Reduced)`, async () => {
    test.setTimeout(c.timeout ?? 150_000);
    const { app, win } = await launchMotionApp(c.env);
    const report: Record<string, unknown>[] = [];
    try {
      const ctx: Ctx = { app, win, page: win, key: OPERATOR_OWNER, state: {} };
      await c.setup?.(ctx);
      for (const run of MOTION_RUNS) {
        await applyRun(win, run);
        const mode = ownerMode(run);
        const ownOf = (e: NativeEvidence) => ownCalls(c, e.calls);
        let played = await playOnce(c, ctx, run);
        const cutAndPlayedAgain: unknown[] = [];
        while (
          c.againWhenCutByShow &&
          cutAndPlayedAgain.length < 2 &&
          cutByShow(played.evidence, ownOf(played.evidence))
        ) {
          cutAndPlayedAgain.push(played.evidence.calls.map((call) => [call.paintKind, call.status]));
          played = await playOnce(c, ctx, run);
        }
        // A096: a roll under way plays whole through a show change; one due in the quiet window is skipped, never cut.
        if (c.againWhenCutByShow)
          expect(cutAndPlayedAgain, 'a roll under way is never cut by a show change').toEqual([]);
        const { before, after, during, evidence } = played;
        const own = ownOf(evidence);
        const silent = mode === 'off' || c.silentIn?.includes(mode);
        const declared = mode === 'off' ? [] : await c.declared(ctx, mode);
        const feed = {
          name: `${c.item} ${run.label}`,
          run,
          before,
          after,
          evidence,
          declared: silent ? [] : declared,
          pressType: c.pressType,
          setMs: c.setMs(declared),
          stagger: c.stagger
            ? {
                members: new Set(own.map((call) => call.hostKey)).size,
                groupMs: Math.max(0, ...own.map((call) => call.delayMs + (call.durationMs ?? 0))),
              }
            : undefined,
        };
        // A state-started motion is pressed by its state change: its first factory, else the first frame watched.
        if (c.pressType === 'state')
          evidence.presses.unshift({
            type: 'state',
            at: own[0]?.startedAt ?? evidence.frames[0] ?? Number.NaN,
          });
        const faults = guardFaults(feed);
        if (NOTED_PAGES.includes(c.item))
          test.info().annotations.push({
            type: `page (${run.label})`,
            description: await runPageNote(app, win, before.mode, faults.sample),
          });
        report.push({ run: run.label, before, after, during, evidence, faults });
        await keep(`${c.item}-${run.label}`, { before, after, during, evidence, faults, cutAndPlayedAgain });
        console.log(
          'OPMO',
          JSON.stringify({
            item: c.item,
            run: run.label,
            calls: evidence.calls.map((call) => [
              call.own,
              call.paintKind,
              call.properties.join('+'),
              call.status,
            ]),
            frames: evidence.frames.length,
            cutAndPlayedAgain: cutAndPlayedAgain.length,
            changes: evidence.changes.length,
            faults,
          }),
        );
        noteGaps(`${c.item} ${run.label}`, evidence);
        // The native end state the trigger reached, checked once its evidence is kept.
        await c.settled(ctx, run);
        // Every call this run made, of any item, is paint alone on transform/opacity, never a show control.
        for (const call of evidence.calls) {
          expect(call.paintKind, 'an operator animation on its own paint').not.toBeNull();
          expect(call.protected).toBe(false);
          expect(call.properties.every((p) => p === 'transform' || p === 'opacity')).toBe(true);
        }
        expect(evidence.movedWatched, 'the native targets keep their boxes').toBe(0);
        // Where the app itself changes the words (the clock's next second), the paint copies never stand in for them.
        if (!c.nativeWords) expect(evidence.changedWords, 'the native targets keep their words').toBe(0);
        expect(evidence.hostStylesRestored, 'the native targets keep their own style').toBe(true);
        expect(after).toMatchObject({
          activeTransient: 0,
          activeAmbient: 0,
          activeTimers: 0,
          activeFrames: 0,
          paintNodes: 0,
        });
        if (silent) {
          expect(evidence.calls.filter((call) => call.own)).toEqual([]);
          if (mode === 'off') {
            expect(evidence.calls).toEqual([]);
            for (const k of ['factoryStarts', 'timerStarts', 'frameStarts', 'knobAnimationStarts'] as const)
              expect(after[k], `Reduced: ${k}`).toBe(before[k]);
          }
        } else {
          expect(own.length, `${c.item} plays on its native trigger`).toBeGreaterThan(0);
          expect(after.factoryStarts).toBeGreaterThan(before.factoryStarts);
          const want = declared.map((d) => d.property).sort();
          // A motion that comes round by itself may show more than one round: each round (its calls starting
          // together, within 100 ms) is judged on its own.
          const rounds: NativeCall[][] = [];
          for (const call of own) {
            const round = rounds.at(-1);
            if (c.againWhenCutByShow && round?.[0] && call.startedAt - round[0].startedAt <= 100)
              round.push(call);
            else if (c.againWhenCutByShow || !round) rounds.push([call]);
            else round.push(call);
          }
          for (const round of rounds) {
            const got = round
              .map((call) => call.properties)
              .flat()
              .sort();
            if (c.match === 'subset')
              for (const p of got) expect(want, `${c.item} ${mode} property`).toContain(p);
            else expect(got, `${c.item} ${mode} plays exactly its approved channels`).toEqual(want);
          }
          if (c.ambient) {
            expect(during).toMatchObject({ activeAmbient: 1 });
            expect(
              own.every((call) => call.status === 'cancelled'),
              'the key ended the loop',
            ).toBe(true);
          } else {
            // Each host's last call runs to its end; an earlier one may only have been retargeted by a later
            // call on the same host and channel (M1-01's release replacing its press, a second roll).
            const ends = own.map((call, i) => {
              const later = own
                .slice(i + 1)
                .some((next) => next.hostKey === call.hostKey && next.paintKind === call.paintKind);
              return call.status === 'finished' || (later && call.status === 'cancelled')
                ? 'ended'
                : call.status;
            });
            expect(ends, `${c.item} reaches its end state`).toEqual(own.map(() => 'ended'));
          }
        }
        expect(faults.motion, 'operatorMotionFaults').toEqual([]);
        expect(faults.budget, 'operatorBudgetFaults').toEqual([]);
        // A mode with no channel of this item has no motion for the frame verdict to time.
        if (!(silent && mode !== 'off')) expect(frameVerdict(faults), 'operatorFrameFaults').toEqual([]);
        await c.reset?.(ctx, run);
      }
    } finally {
      console.log('OPMO_REPORT', c.item, JSON.stringify(report.map((r) => [r['run'], r['faults']])));
      if (NOTED_PAGES.includes(c.item))
        test.info().annotations.push({
          type: 'renderer',
          description: await rendererNote(app).catch((error: unknown) => `not read: ${String(error)}`),
        });
      await app.close();
    }
  });

test('D-01: the slide editor’s Inspector knob glides, ends and respects Calm and Reduced', async () => {
  test.setTimeout(180_000);
  const { app, win } = await launchMotionApp();
  try {
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-opmo-inspector-')), 'Placeholder Opmo Kirtan.txt');
    writeFileSync(file, '[Verse]\nPlaceholder opmo line one\nPlaceholder opmo line two\n');
    await importAndGetIds(win, [file]);
    await openLibrary(win);
    await win
      .getByTestId('presentation-list')
      .getByRole('button', { name: /^Placeholder Opmo Kirtan/u })
      .click();
    await win.getByTestId('edit-slides').click();
    const { ed, editor } = await slideEditorWindow(app);
    await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
    await editor.getByTestId('editor-slide').locator('[data-element]').first().click();
    await expect(editor.getByTestId('editor-status')).toContainText('Text box');
    const toggle = editor.getByTestId('field-shrink');
    const opener = editor.getByRole('button', { name: 'Inspector', exact: true });
    await expect(toggle.or(opener).first()).toBeVisible();
    if (await opener.isVisible()) {
      await opener.click();
      await editor.getByRole('button', { name: 'Keep it open' }).click();
    }
    await toggle.scrollIntoViewIfNeeded();
    await expect(toggle).toBeVisible();
    // When the editor's own window applies an engine message (its show clock), on the calls' clock.
    await ed.evaluate(() => {
      const shows: number[] = [];
      Reflect.set(globalThis, 'opmoEngine', shows);
      (globalThis as PageGlobals).drashti.engine.onMessage(() => {
        shows.push(performance.timeOrigin + performance.now());
      });
    });
    for (const run of MOTION_RUNS) {
      await applyRun(win, run);
      await ed.emulateMedia({ reducedMotion: run.systemReduced ? 'reduce' : 'no-preference' });
      await expect(ed.locator('html')).toHaveAttribute('data-interface-motion', run.saved);
      const mode = ownerMode(run);
      await ownerIdle(ed, EDITOR_OWNER);
      let before = await owner(ed, EDITOR_OWNER);
      let shows: number[] = [];
      const refused: number[] = [];
      const facts: Record<string, unknown>[] = [];
      const flips: number[] = [];
      expect(before).toMatchObject({ systemReduced: run.systemReduced });
      let evidence: NativeEvidence | null = null;
      let sinceShowAtPress = Number.NaN;
      let pressedAt = Number.NaN;
      // By design no knob starts within 800 ms of a show change in its own window (its show clock, read at the
      // press, or an engine message it applies before the flip), nor for a flip more than 500 ms after the press.
      // A refusal with one of those seen is recorded and the toggle tried again, at most twice; any other refusal
      // fails below, with every gate the owner reads kept.
      for (let attempt = 0; attempt < 3; attempt++) {
        // The operator is at the editor: its window in front and shown (a covered window is hidden to Chromium).
        await ed.bringToFront();
        await expect.poll(() => editorFacts(ed)).toMatchObject({ hidden: false, opened: true, fine: true });
        // The editor's show clock past its quiet window. It restarts on every engine message the editor applies and
        // on the engine's first answer as the editor connects, which can come shortly before the first press.
        await expect
          .poll(() => editorSinceShow(ed), 'the editor’s show clock past its quiet window')
          .toBeGreaterThan(800);
        await ownerIdle(ed, EDITOR_OWNER);
        before = await owner(ed, EDITOR_OWNER);
        facts.push({ ...(await editorFacts(ed)), ...(await knobGates(toggle)) });
        const checked = await toggle.getAttribute('aria-checked');
        // When the switch's state flips, on the calls' clock (the knob follows a press only within 500 ms of it), and
        // what the knob owner reads at the press and at the flip: kept for the report when nothing glides.
        await toggle.evaluate((button, key) => {
          const observe = Reflect.get(document.documentElement, Symbol.for(key)) as
            (() => { sinceShow?: number }) | undefined;
          const since = () => observe?.().sinceShow ?? null;
          const knobOf = () => button.querySelector('[data-toggle-track] > span');
          const at = {
            press: null as Record<string, unknown> | null,
            flip: null as Record<string, unknown> | null,
          };
          let pressed: Element | null = null;
          Reflect.set(globalThis, 'opmoFlip', null);
          Reflect.set(globalThis, 'opmoAt', at);
          const root = document.documentElement;
          const read = () => ({
            hidden: document.hidden,
            windowVisible: root.dataset['windowVisible'] ?? null,
            opened: root.hasAttribute('data-opened'),
            motion: root.dataset['interfaceMotion'] ?? null,
            reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
            fine: matchMedia('(hover: hover) and (pointer: fine)').matches,
            checked: button.getAttribute('aria-checked'),
            connected: button.isConnected,
            knobBox: (() => {
              const box = knobOf()?.getBoundingClientRect();
              return box ? [box.x, box.y, box.width, box.height].map(Math.round) : null;
            })(),
          });
          // The editor's show clock as the press reaches the window, before the knob owner reads it.
          window.addEventListener(
            'pointerdown',
            () => {
              Reflect.set(at, 'sinceShowAtPress', since());
            },
            { capture: true, once: true },
          );
          const press = (event: Event) => {
            if (
              !(event.target instanceof Element) ||
              event.target.closest('button[role="switch"]') !== button
            )
              return;
            pressed = knobOf();
            at.press = read();
            document.removeEventListener('pointerdown', press, true);
          };
          document.addEventListener('pointerdown', press, true);
          const watch = new MutationObserver(() => {
            Reflect.set(globalThis, 'opmoFlip', performance.timeOrigin + performance.now());
            at.flip = { ...read(), sameKnob: pressed !== null && knobOf() === pressed };
            watch.disconnect();
          });
          watch.observe(button, { attributes: true, attributeFilter: ['aria-checked'] });
        }, EDITOR_OWNER);
        before = validOwner(
          await beginEvidence(ed, [toggle], ['pointerdown'], 'button[role="switch"]', EDITOR_OWNER),
          EDITOR_OWNER,
        );
        try {
          await toggle.click();
          await expect(toggle).toHaveAttribute('aria-checked', checked === 'true' ? 'false' : 'true');
          if (mode === 'off') await letTimePass(ed, 400, 'nothing may start in Reduced');
          await ownerIdle(ed, EDITOR_OWNER);
        } finally {
          evidence = await endEvidence(ed, EDITOR_OWNER);
        }
        shows = await ed.evaluate(() => [...(Reflect.get(globalThis, 'opmoEngine') as number[])]);
        const flipAt = await ed.evaluate(() => Reflect.get(globalThis, 'opmoFlip') as number | null);
        const pressAt = evidence.presses.find((p) => p.type === 'pointerdown')?.at ?? Number.NaN;
        pressedAt = pressAt;
        const flipMs = flipAt === null ? Number.NaN : flipAt - pressAt;
        flips.push(Math.round(flipMs));
        const atPressAndFlip = await ed.evaluate(
          () => Reflect.get(globalThis, 'opmoAt') as Record<string, unknown>,
        );
        const read = atPressAndFlip['sinceShowAtPress'];
        sinceShowAtPress = typeof read === 'number' ? read : Number.NaN;
        facts.push({
          pressAt: Math.round(pressAt),
          shows: shows.map(Math.round).filter((t) => t > pressAt - 2000),
          atPressAndFlip,
        });
        const quiet =
          sinceShowAtPress <= 800 || shows.some((t) => t > pressAt - 800 && t <= (flipAt ?? pressAt));
        // A flip later than 500 ms after the press is, by design, not the pointer's (a loaded machine can make it so).
        const late = flipMs >= 500;
        if (mode === 'off' || evidence.calls.length > 0 || (!quiet && !late)) break;
        refused.push(attempt);
      }
      if (!evidence) throw new Error('No Inspector evidence');
      const after = validOwner(evidence.ownerAtEnd, EDITOR_OWNER);
      const declared =
        mode === 'off'
          ? []
          : [
              {
                property: 'transform',
                durationMs: await tokenMs(ed, mode === 'lively' ? '--dur-move' : '--dur-hover'),
                token: mode === 'lively' ? '--dur-move' : '--dur-hover',
                spring: mode === 'lively',
              },
            ];
      const faults = guardFaults({
        name: `D-01 Inspector ${run.label}`,
        run,
        before,
        after,
        evidence,
        declared,
        pressType: 'pointerdown',
        setMs: Math.max(0, ...declared.map((d) => d.durationMs)),
        // A start sits in the editor's quiet window when its show clock, read at the press and run on to the start,
        // is 800 ms or less, or an engine message came there within 800 ms before it.
        quietStarts: evidence.calls.filter(
          (call) =>
            sinceShowAtPress + (call.startedAt - pressedAt) <= 800 ||
            shows.some((t) => t <= call.startedAt && call.startedAt - t <= 800),
        ).length,
      });
      console.log(
        'OPMO',
        JSON.stringify({
          item: 'D-01 Inspector',
          run: run.label,
          calls: evidence.calls.map((call) => [
            call.own,
            call.paintKind,
            call.properties.join('+'),
            call.status,
          ]),
          refusedAndRetried: refused.length,
          flipMs: flips,
          faults,
        }),
      );
      await keep(`D-01-inspector-${run.label}`, {
        before,
        after,
        evidence,
        faults,
        refusedAndRetried: refused,
        editorFacts: facts,
        flipMs: flips,
      });
      for (const call of evidence.calls) {
        expect(call.paintKind).toBe('knob');
        expect(call.properties).toEqual(['transform']);
      }
      expect(evidence.movedWatched).toBe(0);
      expect(evidence.changedWords).toBe(0);
      expect(after).toMatchObject({ activeTransient: 0, activeTimers: 0, activeFrames: 0, paintNodes: 0 });
      await expect(toggle.locator('[data-toggle-track] > span')).not.toHaveAttribute(
        'data-operator-motion-paint',
        /./u,
      );
      if (mode === 'off') {
        expect(evidence.calls).toEqual([]);
        for (const k of ['factoryStarts', 'timerStarts', 'frameStarts', 'knobAnimationStarts'] as const)
          expect(after[k], `Reduced: ${k}`).toBe(before[k]);
      } else {
        expect(evidence.calls.length, 'the knob glides on a pointer toggle').toBe(1);
        expect(evidence.calls[0]?.status, 'the glide reaches its end').toBe('finished');
        expect(after.knobAnimationStarts).toBe(before.knobAnimationStarts + 1);
      }
      expect(faults.motion, 'operatorMotionFaults').toEqual([]);
      expect(faults.budget, 'operatorBudgetFaults').toEqual([]);
      expect(frameVerdict(faults), 'operatorFrameFaults').toEqual([]);
    }
  } finally {
    await app.close();
  }
});

/*
 * The close ghosts (alpha.29's M1-07 and M1-09 'close' channels, Bold only). A menu, tooltip, notice or chat that
 * leaves by the pointer is gone at once, and the owner stands a ghost in its place: a fixed, aria-hidden, inert box
 * of the surface's colour holding only paint, never a copied word or control (operator-bindings.ts, leave). Keys
 * make none. These two cases supersede transient-motion.spec.ts :339 and :356, which judged alpha.28's leaving
 * copies (847a5be00 replaced them with this paint).
 */
const GHOST = '[data-operator-motion-paint="ghost"]';
const BOLD: MotionRun = { label: 'Bold', saved: 'lively', systemReduced: false };

/** A ghost as the owner made it, and what became of it. */
interface Ghost {
  hidden: string | null;
  inert: boolean;
  words: string;
  /** Every node in it is paint. */
  onlyPaint: boolean;
  focusable: number;
  position: string;
  pointerEvents: string;
  /** Its box as the owner styled it inline: left, top, width, height (with its position and pointer events). */
  box: number[];
  /** The leaving surface's box at the pointer's press, rounded as the owner rounds it. */
  surfaceBox: number[] | null;
  /** The same box exactly: left, top, right, bottom. */
  surfaceRect: number[] | null;
  /** Its own animations running in the first frame after it was made. */
  runningAtFirstFrame: number | null;
  /** When it was made, the frames in which it was in the page, and the first frame it was gone (the calls' clock). */
  madeAt: number;
  framesShown: number;
  goneAt: number | null;
  /** The leaving surface as drawn at the pointer's press, with the window's own colours then. */
  surfaceDrawn: SurfaceDrawn | null;
  /** What the ghost painted in its first frame: its own box, and its face (the paint inside it, which draws the edge). */
  painted: { ghost: Drawn & { text: string; rect: number[] }; face: Drawn & { rect: number[] } } | null;
  /** Where interface motion was switched Off in that frame: when, and the page one frame later. */
  offAt?: number;
  afterOff?: { connected: boolean; activeTransient: number; paintNodes: number };
}
/** A box's colours as the page computed them: its fill, each edge's colour (top, right, bottom, left) and width. */
interface Drawn {
  fill: string;
  edge: string[];
  edgeWidth: string[];
  radius: string;
}
/** The surface as drawn, with the colour set the window wore and the window's own fill and text colour. */
type SurfaceDrawn = Drawn & { appearance: string | null; windowFill: string; windowText: string };
interface GhostWatch {
  ghosts: Ghost[];
  pressBox: number[] | null;
  pressRect: number[] | null;
  pressDrawn: SurfaceDrawn | null;
  stop: () => void;
}
type GhostWindow = typeof globalThis & { opmoGhosts?: GhostWatch };

/**
 * Records each ghost the owner adds to the page as it is made (its attributes, words, nodes and box), with the
 * leaving surface's box at each pointer press. With `offAtFirstFrame`, interface motion is switched Off in the first
 * frame a ghost is seen running (the html attribute the app's Motion setting writes, as transient-motion :339 did: the
 * setting's round trip through the main process can outlast a 90 ms ghost), and the page is read one frame later.
 */
async function watchGhosts(page: Page, surface: string, offAtFirstFrame = false): Promise<void> {
  await page.evaluate(
    ({ selector, off, symbol }) => {
      const w = globalThis as GhostWindow;
      w.opmoGhosts?.stop();
      const read = () => {
        const fn: unknown = Reflect.get(document.documentElement, Symbol.for(symbol));
        return typeof fn === 'function'
          ? (fn as () => { activeTransient: number; paintNodes: number })()
          : null;
      };
      const state: GhostWatch = {
        ghosts: [],
        pressBox: null,
        pressRect: null,
        pressDrawn: null,
        stop: () => undefined,
      };
      const edges = (node: Element) => {
        const rect = node.getBoundingClientRect();
        return [rect.left, rect.top, rect.right, rect.bottom];
      };
      const drawn = (node: Element): Drawn => {
        const seen = getComputedStyle(node);
        return {
          fill: seen.backgroundColor,
          edge: [seen.borderTopColor, seen.borderRightColor, seen.borderBottomColor, seen.borderLeftColor],
          edgeWidth: [
            seen.borderTopWidth,
            seen.borderRightWidth,
            seen.borderBottomWidth,
            seen.borderLeftWidth,
          ],
          radius: seen.borderRadius,
        };
      };
      const press = () => {
        // The surface on screen (a closed menu elsewhere in the page has no box), as drawn before it closes.
        const surface = [...document.querySelectorAll(selector)].find((node) => {
          const rect = node.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });
        const box = surface?.getBoundingClientRect();
        state.pressBox = box ? [box.left, box.top, box.width, box.height].map(Math.round) : null;
        state.pressRect = surface ? edges(surface) : null;
        const page = getComputedStyle(document.body);
        state.pressDrawn = surface
          ? {
              ...drawn(surface),
              appearance: document.documentElement.dataset['appearance'] ?? null,
              windowFill: /^rgba\(.*,\s*0\)$|^transparent$/u.test(page.backgroundColor)
                ? getComputedStyle(document.documentElement).backgroundColor
                : page.backgroundColor,
              windowText: page.color,
            }
          : null;
      };
      const made = new MutationObserver((records) => {
        for (const record of records)
          for (const node of record.addedNodes) {
            if (!(node instanceof HTMLElement) || node.dataset['operatorMotionPaint'] !== 'ghost') continue;
            const ghost: Ghost = {
              hidden: node.getAttribute('aria-hidden'),
              inert: node.inert,
              words: node.textContent,
              onlyPaint: [...node.querySelectorAll('*')].every((n) =>
                n.hasAttribute('data-operator-motion-paint'),
              ),
              focusable: node.querySelectorAll('button, a, input, select, textarea, [tabindex]').length,
              position: node.style.position,
              pointerEvents: node.style.pointerEvents,
              // As the owner styled it, read as the surface's box is: in whole pixels.
              box: [node.style.left, node.style.top, node.style.width, node.style.height].map((v) =>
                Math.round(Number.parseFloat(v)),
              ),
              surfaceBox: state.pressBox,
              surfaceRect: state.pressRect,
              runningAtFirstFrame: null,
              surfaceDrawn: state.pressDrawn,
              painted: null,
              madeAt: performance.timeOrigin + performance.now(),
              framesShown: 0,
              goneAt: null,
            };
            state.ghosts.push(ghost);
            const shown = () => {
              if (!node.isConnected) {
                ghost.goneAt = performance.timeOrigin + performance.now();
                return;
              }
              ghost.framesShown++;
              requestAnimationFrame(shown);
            };
            requestAnimationFrame(() => {
              ghost.runningAtFirstFrame = node
                .getAnimations({ subtree: true })
                .filter((a) => a.playState === 'running').length;
              const face = node.querySelector('[data-operator-motion-paint]');
              if (node.isConnected && face)
                ghost.painted = {
                  ghost: { ...drawn(node), text: getComputedStyle(node).color, rect: edges(node) },
                  face: { ...drawn(face), rect: edges(face) },
                };
              if (!off || !node.isConnected || ghost.runningAtFirstFrame === 0) return;
              document.documentElement.dataset['interfaceMotion'] = 'off';
              ghost.offAt = performance.timeOrigin + performance.now();
              requestAnimationFrame(() => {
                const o = read();
                ghost.afterOff = {
                  connected: node.isConnected,
                  activeTransient: o?.activeTransient ?? Number.NaN,
                  paintNodes: o?.paintNodes ?? Number.NaN,
                };
              });
            });
            requestAnimationFrame(shown);
          }
      });
      made.observe(document.body, { childList: true });
      document.addEventListener('pointerdown', press, true);
      state.stop = () => {
        made.disconnect();
        document.removeEventListener('pointerdown', press, true);
      };
      w.opmoGhosts = state;
    },
    { selector: surface, off: offAtFirstFrame, symbol: OPERATOR_OWNER },
  );
}
/** The ghosts recorded, read two frames on (so a frame-later reading is in). */
async function ghostsMade(page: Page): Promise<Ghost[]> {
  await page.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
  return page.evaluate(() => {
    const watch = (globalThis as GhostWindow).opmoGhosts;
    watch?.stop();
    return watch?.ghosts ?? [];
  });
}
/** A ghost that is paint alone, hidden from reading and the pointer, standing exactly at its surface's box. */
function wordlessGhostAtItsSurface(ghost: Ghost | undefined): void {
  expect(ghost, 'the owner stands a ghost where the surface was').toBeDefined();
  if (!ghost) return;
  expect(ghost).toMatchObject({
    hidden: 'true',
    inert: true,
    words: '',
    onlyPaint: true,
    focusable: 0,
    position: 'fixed',
    pointerEvents: 'none',
  });
  expect(ghost.surfaceBox, 'the leaving surface was read at the press').not.toBeNull();
  expect(ghost.box, 'the ghost stands at the surface’s box').toEqual(ghost.surfaceBox);
  expect(ghost.runningAtFirstFrame, 'the ghost runs in its first frame').toBeGreaterThan(0);
}
/** A colour that paints nothing: transparent, or with no alpha. */
const clear = (colour: string) =>
  colour === 'transparent' || /^rgba\(.*,\s*0\)$/u.test(colour) || /\/\s*0\)$/u.test(colour);
/**
 * The ghost paints the leaving surface's own fill and edge, as the surface was drawn just before it left: the ghost's
 * own box in the surface's fill and corners, its face in the same fill with the surface's edge colour all round.
 * Never a bare ghost's colours (an unset fill is clear, an unset edge is the text colour it inherits from the window)
 * and never a clear box where the surface was coloured. The colours are compared as the page computed them, exactly.
 */
function paintsItsSurface(ghost: Ghost | undefined): void {
  const surface = ghost?.surfaceDrawn;
  const painted = ghost?.painted;
  expect(surface, 'the surface was read as drawn at the press').toBeTruthy();
  expect(painted, 'the ghost was read as painted in its first frame').toBeTruthy();
  if (!surface || !painted) return;
  expect(clear(surface.fill), 'the surface is coloured').toBe(false);
  expect(new Set(surface.edge).size, 'the surface has one edge colour').toBe(1);
  expect(
    surface.edgeWidth.every((w) => Number.parseFloat(w) > 0),
    'the surface has an edge',
  ).toBe(true);
  // The check can tell the surface's edge from the colour a bare ghost inherits (a menu's fill may be the window's
  // own, as in Black: the ghost paints it as the surface did; the window's fill is kept in the evidence).
  expect(surface.edge[0], 'the surface’s edge is its own, not the text colour').not.toBe(surface.windowText);
  expect(painted.ghost.fill, 'the ghost’s fill is the surface’s').toBe(surface.fill);
  expect(painted.ghost.radius, 'the ghost’s corners are the surface’s').toBe(surface.radius);
  expect(painted.face.fill, 'the ghost’s face fill is the surface’s').toBe(surface.fill);
  expect(painted.face.edge, 'the ghost’s face edge is the surface’s').toEqual(surface.edge);
  expect(clear(painted.ghost.fill) || clear(painted.face.fill), 'no clear box over a coloured one').toBe(
    false,
  );
}
/**
 * Wears a built-in colour set of this base (Black or White where the Layout lists them) and checks that the window
 * is dark or light in it: its fill's relative lightness, as a canvas paints it, under 0.4 or over 0.6.
 */
async function wearColourSet(win: Page, base: 'dark' | 'light'): Promise<{ id: string; lightness: number }> {
  const view = await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.view());
  const named = base === 'dark' ? 'black' : 'white';
  const pick =
    view.list.find((a) => a.id === named) ??
    view.list.find((a) => a.base === base && !a.id.startsWith('own-'));
  if (!pick) throw new Error(`no ${base} colour set is listed`);
  expect(pick.base).toBe(base);
  expect(
    await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), pick.id),
  ).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-appearance', pick.id);
  const lightness = await win.evaluate(() => {
    const body = getComputedStyle(document.body).backgroundColor;
    const fill = /^rgba\(.*,\s*0\)$|^transparent$/u.test(body)
      ? getComputedStyle(document.documentElement).backgroundColor
      : body;
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return Number.NaN;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  });
  if (base === 'dark') expect(lightness, 'a dark colour set').toBeLessThan(0.4);
  else expect(lightness, 'a light colour set').toBeGreaterThan(0.6);
  return { id: pick.id, lightness };
}
/**
 * The ghost's edge lands where the surface's edge was: its face (the paint that draws the edge) has the surface's box,
 * as the surface was drawn at the press, each side within 0.5 px. Its own box does too.
 */
function edgeOnItsSurface(ghost: Ghost | undefined): void {
  const surface = ghost?.surfaceRect;
  const painted = ghost?.painted;
  expect(surface, 'the surface’s box was read at the press').toBeTruthy();
  expect(painted, 'the ghost was read in its first frame').toBeTruthy();
  if (!surface || !painted) return;
  const sides = ['left', 'top', 'right', 'bottom'];
  const off = (rect: number[]) =>
    Object.fromEntries(sides.map((side, i) => [side, Math.abs((rect[i] ?? Number.NaN) - (surface[i] ?? 0))]));
  const within = Object.fromEntries(sides.map((side) => [side, true]));
  const near = (rect: number[]) =>
    Object.fromEntries(Object.entries(off(rect)).map(([side, d]) => [side, d <= 0.5]));
  expect(
    near(painted.face.rect),
    `the ghost’s edge is the surface’s, each side within 0.5 px: ${JSON.stringify({ surface, edge: painted.face.rect })}`,
  ).toEqual(within);
  expect(
    near(painted.ghost.rect),
    `the ghost’s box is the surface’s, each side within 0.5 px: ${JSON.stringify({ surface, ghost: painted.ghost.rect })}`,
  ).toEqual(within);
}
/**
 * The ghost is drawn for its whole close, not one frame: its one animation runs its full declared time to its end,
 * the ghost is in the page in more than one frame, and it stays there from when it is made until that time has passed.
 *
 * Both times are measured from the frame each began in, the last frame recorded at or before the call (and at or
 * before the ghost's making), not from the call: an animation called part way into a frame runs on its timeline from
 * that frame. The bar is unchanged. The lead's rulings, 16 Dec: M1-08's dialog close in the evening (job opmo-65,
 * Bold White: called 6.8 ms into its frame, it ran 150.6 ms from that frame and 143.8 ms from the call), then M1-07's
 * menu and M1-09's chat at 20:05 (j6w 49752144501, M1-07 Bold: called 6.9 ms into its frame, it ran 94.9 ms from it and
 * 88.0 ms from the call; its ghost stood 95.8 ms from its frame and 86.9 ms from its making).
 */
function runsItsWholeClose(ghost: Ghost | undefined, own: NativeCall[], frames: readonly number[]): void {
  expect(own, 'one close animation').toHaveLength(1);
  const call = own[0];
  expect(ghost, 'a ghost').toBeDefined();
  if (!ghost || !call) return;
  const full = call.durationMs ?? Number.POSITIVE_INFINITY;
  const began = frameOf(call.startedAt, frames);
  const made = frameOf(ghost.madeAt, frames);
  const times = JSON.stringify({
    call: call.startedAt,
    began,
    ended: call.endedAt,
    made: ghost.madeAt,
    gone: ghost.goneAt,
  });
  expect(call.status, 'the close runs to its end').toBe('finished');
  expect(
    (call.endedAt ?? 0) - began,
    `the close runs its full time from its first frame: ${times}`,
  ).toBeGreaterThanOrEqual(full - 1);
  expect(ghost.framesShown, 'the ghost is drawn in more than one frame').toBeGreaterThanOrEqual(2);
  expect(ghost.goneAt, 'the ghost leaves the page after').not.toBeNull();
  expect(
    (ghost.goneAt ?? 0) - made,
    `the ghost stands for the whole close from the frame it was made in: ${times}`,
  ).toBeGreaterThanOrEqual(full - 1);
}
/** How many times, at most, a close is played again when its runner drew too few frames to judge its ghost. */
const UNDRAWN_REPLAYS = 2;
/**
 * The runner's own frames in which the close's ghost is drawn, from its making until its close ends on the timeline it
 * runs on (opmo-ghost-guard.ts ghostFramesDrawn; O66, the lead's ruling of 17 Dec). Under two, the runner drew too
 * little to see the ghost run (job j3w, Windows: frames 68 and 106 ms after the press around a 90 ms ghost; reh1
 * mac-R12: none through it; GA29i 153882085714, Black: two frames 62 ms apart around a ghost drawn once), so nothing
 * about its frames can be judged. Where there is no ghost or no close, there is nothing to count: the run is judged as
 * it stands.
 */
function framesUnderTheGhost(r: CloseRun): number {
  return ghostFramesDrawn(r.ghosts[0], r.own[0], r.evidence.frames);
}
/**
 * A close whose runner drew under two frames through its ghost (one, where Off cuts the ghost in its first frame) is
 * played again with fresh evidence, the surface opened again first, at most UNDRAWN_REPLAYS times (as
 * againWhenCutByShow does for a show's cut): the last record is judged as it stands, with every bar unchanged. Each
 * replay is printed (OPMO_REPLAY) and noted on the test (its annotations) with the frames it saw, from the ghost's
 * making (the lead's ruling, 16 Dec 19:28).
 */
async function drawnClose(
  reopen: () => Promise<void>,
  close: (again: string) => Promise<CloseRun>,
  need = 2,
): Promise<CloseRun> {
  let r = await close('');
  let replays = 0;
  for (
    let replay = 1;
    replay <= UNDRAWN_REPLAYS && closeVerdict(r.ghosts[0], r.own[0], r.evidence.frames, need) === 'replay';
    replay++
  ) {
    const ghost = r.ghosts[0];
    const note = JSON.stringify({
      run: r.name,
      replay,
      madeAt: ghost?.madeAt,
      durationMs: r.own[0]?.durationMs,
      framesUnderTheGhost: framesUnderTheGhost(r),
      frames: r.evidence.frames.map((frame) => Math.round((frame - (ghost?.madeAt ?? 0)) * 10) / 10),
    });
    console.log('OPMO_REPLAY', note);
    test.info().annotations.push({ type: 'OPMO_REPLAY', description: note });
    await reopen();
    r = await close(`, again ${replay}`);
    replays = replay;
  }
  return { ...r, replays };
}
/** A surface standing still: no CSS animation or transition of its own, and nothing running in it. */
const stillness = (el: Locator) =>
  el.evaluate((node) => {
    const seen = getComputedStyle(node);
    return {
      name: seen.animationName,
      transition: seen.transitionDuration,
      running: node.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
    };
  });
/** A point in `area` where a press lands on nothing that acts (a control, a row, a picture, a show control, a menu). */
const quietPoint = (area: Locator) =>
  area.evaluate((node) => {
    const acts = [
      'button, a, input, select, textarea, label, summary, [contenteditable]',
      '[tabindex]:not([tabindex="-1"]), [draggable="true"]',
      '[role="menu"], [role="menuitem"], [role="button"], [role="tab"], [role="option"], [role="switch"]',
      '[role="checkbox"], [role="link"], [data-show-control], [data-a11y-picture]',
      '[data-testid="presentation-row"], [data-testid="playlist-node"]',
    ].join(', ');
    const box = node.getBoundingClientRect();
    for (let y = box.top + 6; y < box.bottom - 6; y += 8)
      for (let x = box.left + 6; x < box.right - 6; x += 8) {
        const hit = document.elementFromPoint(x, y);
        if (hit && node.contains(hit) && !hit.closest(acts))
          return { x, y, hit: `${hit.localName}[${hit.getAttribute('data-testid') ?? ''}]` };
      }
    return null;
  });

interface CloseRun {
  /** The run's name, as its evidence file and OPMO line give it. */
  name: string;
  before: OwnerObservation;
  after: OwnerObservation;
  evidence: NativeEvidence;
  ghosts: Ghost[];
  own: NativeCall[];
  faults: ReturnType<typeof guardFaults>;
  /** How many times it was played again because its runner drew too few frames through its ghost (drawnClose). */
  replays?: number;
}
/**
 * One close on its native route: the operator's window in front and shown, the show quiet and the owner idle, the
 * evidence begun in an idle frame with the ghosts watched, `act` (the leaving, with what the case reads around it),
 * and the evidence ended in an idle frame, then fed to the guards with the item's close channels as declared. Every
 * call is paint on transform or opacity, the watched targets keep their boxes, everything is released, no alpha.28
 * leaving copy is made, and motion and budget are clean.
 */
async function closeRun(
  win: Page,
  run: MotionRun,
  label: string,
  opts: {
    item: 'M1-07' | 'M1-08' | 'M1-09';
    surface: string;
    watch: Locator[];
    offAtFirstFrame?: boolean;
    act: () => Promise<void>;
  },
): Promise<CloseRun> {
  await win.bringToFront();
  await expect
    .poll(() =>
      win.evaluate(() => document.hidden || document.documentElement.dataset['windowVisible'] === 'no'),
    )
    .toBe(false);
  await expect.poll(async () => (await owner(win)).sinceShow ?? 0).toBeGreaterThan(800);
  await ownerIdle(win);
  await watchGhosts(win, opts.surface, opts.offAtFirstFrame);
  const before = validOwner(await beginEvidence(win, opts.watch, ['pointerdown'], GHOST), OPERATOR_OWNER);
  let evidence: NativeEvidence;
  try {
    await opts.act();
    // Where the mode has no close channel, or in Reduced, the frames go on a while: nothing may start in them.
    if (ownerMode(run) !== 'lively')
      await letTimePass(win, 400, 'nothing may start in Reduced or where the mode has no close channel');
    await ownerIdle(win);
  } finally {
    evidence = await endEvidence(win, OPERATOR_OWNER);
  }
  const after = validOwner(evidence.ownerAtEnd, OPERATOR_OWNER);
  const ghosts = await ghostsMade(win);
  const mode = ownerMode(run);
  const declared = mode === 'off' ? [] : await approvedChannels(win, opts.item, mode, ['close']);
  const name = `${opts.item} close ${label}`;
  const faults = guardFaults({
    name,
    run,
    before,
    after,
    evidence,
    declared,
    pressType: 'pointerdown',
    setMs: longest(declared),
  });
  const own = evidence.calls.filter((call) => call.own);
  await keep(name, { before, after, evidence, ghosts, faults });
  console.log(
    'OPMO',
    JSON.stringify({
      item: `${opts.item} close`,
      run: label,
      calls: evidence.calls.map((call) => [call.own, call.paintKind, call.properties.join('+'), call.status]),
      ghosts: ghosts.map((g) => [g.runningAtFirstFrame, g.afterOff ?? null]),
      frames: evidence.frames.length,
      faults,
    }),
  );
  for (const call of evidence.calls) {
    expect(call.paintKind, 'an operator animation on its own paint').not.toBeNull();
    expect(call.protected).toBe(false);
    expect(call.properties.every((p) => p === 'transform' || p === 'opacity')).toBe(true);
  }
  expect(evidence.movedWatched, 'the native targets keep their boxes').toBe(0);
  expect(after).toMatchObject({
    activeTransient: 0,
    activeAmbient: 0,
    activeTimers: 0,
    activeFrames: 0,
    paintNodes: 0,
  });
  await expect(win.locator('[data-leaving-host]'), 'no alpha.28 leaving copy').toHaveCount(0);
  expect(faults.motion, 'operatorMotionFaults').toEqual([]);
  expect(faults.budget, 'operatorBudgetFaults').toEqual([]);
  return { name, before, after, evidence, ghosts, own, faults };
}
/** Reduced starts nothing: no animation of any kind, and no factory, timer or frame loop. */
function startsNothing(r: CloseRun): void {
  expect(r.evidence.calls).toEqual([]);
  expect(r.ghosts).toEqual([]);
  for (const k of ['factoryStarts', 'timerStarts', 'frameStarts', 'knobAnimationStarts'] as const)
    expect(r.after[k], `Reduced: ${k}`).toBe(r.before[k]);
  expect(frameVerdict(r.faults), 'operatorFrameFaults').toEqual([]);
}

test('M1-07: a menu’s pointer close leaves a ghost that goes within a frame of Off; Escape makes none (supersedes transient-motion :339)', async () => {
  test.setTimeout(180_000);
  const { app, win } = await launchMotionApp();
  try {
    await openLibrary(win);
    const sheet = win.getByTestId('library-sheet');
    const row = sheet.getByTestId('presentation-row').first();
    const menu = win.getByRole('menu');
    const open = async () => {
      await row.click({ button: 'right' });
      await expect(menu).toBeVisible();
    };
    // The menu's own outside close (Menu.tsx: a mousedown outside it), on a spot of the sheet that does nothing.
    const pressOutside = async () => {
      const point = await quietPoint(sheet);
      expect(point, 'a quiet spot in the Library sheet').not.toBeNull();
      if (!point) return;
      await win.mouse.click(point.x, point.y);
      await expect(menu).toHaveCount(0);
    };
    const menuClose = { item: 'M1-07' as const, surface: '[role="menu"]', watch: [row] };
    // The four runs in a dark colour set; Bold again in a light one, for the ghost's colours.
    const dark = await wearColourSet(win, 'dark');
    let darkGhost: Ghost | undefined;
    for (const run of MOTION_RUNS) {
      await applyRun(win, run);
      await open();
      const r = await drawnClose(open, (again) =>
        closeRun(win, run, `${run.label} (${dark.id})${again}`, { ...menuClose, act: pressOutside }),
      );
      const mode = ownerMode(run);
      if (mode === 'lively') {
        expect(r.ghosts).toHaveLength(1);
        wordlessGhostAtItsSurface(r.ghosts[0]);
        paintsItsSurface(r.ghosts[0]);
        runsItsWholeClose(r.ghosts[0], r.own, r.evidence.frames);
        edgeOnItsSurface(r.ghosts[0]);
        expect(r.ghosts[0]?.surfaceDrawn?.appearance).toBe(dark.id);
        darkGhost = r.ghosts[0];
        expect(r.own.map((call) => call.properties.join('+'))).toEqual(['opacity']);
        expect(
          r.own.map((call) => call.status),
          'the ghost plays to its end',
        ).toEqual(['finished']);
        expect(r.after.factoryStarts).toBeGreaterThan(r.before.factoryStarts);
        expect(frameVerdict(r.faults), 'operatorFrameFaults').toEqual([]);
      } else if (mode === 'calm') {
        // M1-07 has no close channel in Calm.
        expect(r.ghosts).toEqual([]);
        expect(r.own).toEqual([]);
      } else startsNothing(r);
    }
    const light = await wearColourSet(win, 'light');
    await applyRun(win, BOLD);
    await open();
    const lit = await drawnClose(open, (again) =>
      closeRun(win, BOLD, `Bold (${light.id})${again}`, { ...menuClose, act: pressOutside }),
    );
    expect(lit.ghosts).toHaveLength(1);
    wordlessGhostAtItsSurface(lit.ghosts[0]);
    paintsItsSurface(lit.ghosts[0]);
    runsItsWholeClose(lit.ghosts[0], lit.own, lit.evidence.frames);
    edgeOnItsSurface(lit.ghosts[0]);
    expect(lit.ghosts[0]?.surfaceDrawn?.appearance).toBe(light.id);
    expect(
      lit.own.map((call) => call.status),
      'the ghost plays to its end',
    ).toEqual(['finished']);
    expect(lit.ghosts[0]?.painted?.ghost.fill, 'the light set paints its own fill').not.toBe(
      darkGhost?.painted?.ghost.fill,
    );

    // Off while the ghost runs: in the next frame nothing of it is left.
    const backToBold = async () => {
      // The app's own setting says Off too; then back to Bold.
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off')),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'off');
      await applyRun(win, BOLD);
    };
    await open();
    const cut = await drawnClose(
      async () => {
        await backToBold();
        await open();
      },
      (again) =>
        closeRun(win, BOLD, `Bold, Off as the ghost runs${again}`, {
          ...menuClose,
          offAtFirstFrame: true,
          act: pressOutside,
        }),
      1,
    );
    expect(cut.ghosts).toHaveLength(1);
    wordlessGhostAtItsSurface(cut.ghosts[0]);
    expect(cut.ghosts[0]?.offAt, 'Off came while the ghost ran').toBeDefined();
    expect(cut.ghosts[0]?.afterOff, 'one frame after Off, no ghost is left').toEqual({
      connected: false,
      activeTransient: 0,
      paintNodes: 0,
    });
    expect(
      cut.own.map((call) => call.status),
      'Off ended the ghost',
    ).toEqual(['cancelled']);
    await backToBold();

    // Escape, with the hand just moved over the menu (the owner counts a pointer for 500 ms): a key makes no ghost.
    await open();
    const keyed = await closeRun(win, BOLD, 'Bold, Escape after a pointer move', {
      ...menuClose,
      act: async () => {
        const box = await menu.boundingBox();
        if (!box) throw new Error('the menu has no box');
        await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await win.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2 + 2);
        await win.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
      },
    });
    expect(keyed.ghosts, 'Escape makes no ghost').toEqual([]);
    expect(keyed.own).toEqual([]);
  } finally {
    await app.close();
  }
});

test('M1-09: a phone’s chat leaves by the pointer as a wordless ghost at its card; Off and reduced motion keep chat and tooltips still (supersedes transient-motion :356)', async () => {
  test.setTimeout(180_000);
  const { app, win } = await launchMotionApp(NETWORK_ENV);
  try {
    await expect(win.locator('html')).toHaveAttribute('data-opened', '');
    const { port } = await networkOn(win);
    const token = await pairToken(win, port, 'remote', 'Placeholder phone');
    expect(
      (await apiCall(port, CHAT_API.name, { method: 'POST', token, body: { name: 'Placeholder Sender' } }))
        .status,
    ).toBe(200);
    const send = async (text: string) => {
      expect((await apiCall(port, CHAT_API.send, { method: 'POST', token, body: { text } })).status).toBe(
        200,
      );
    };
    const chat = win.getByTestId('chat-pop');
    const blackout = win.getByTestId('blackout-button');
    const tip = win.locator('[role="tooltip"].motionui-tooltip');
    const chatClose = async (run: MotionRun, label: string) => {
      const mode = ownerMode(run);
      await blackout.focus();
      const box = await blackout.boundingBox();
      return closeRun(win, run, label, {
        item: 'M1-09',
        surface: '[data-testid="chat-pop"]',
        watch: [blackout],
        act: async () => {
          await send(`Placeholder ${run.label} chat`);
          await expect(chat).toBeVisible();
          await expect(blackout, 'the chat takes no focus').toBeFocused();
          expect(await blackout.boundingBox()).toEqual(box);
          if (mode === 'off')
            expect(await stillness(chat), 'Reduced: the chat arrives still').toEqual({
              name: 'none',
              transition: '0s',
              running: 0,
            });
          // As an operator's hand would, the dismiss comes once the show is quiet and the arrival has ended.
          await expect.poll(async () => (await owner(win)).sinceShow ?? 0).toBeGreaterThan(800);
          await ownerIdle(win);
          await win.getByTestId('chat-pop-dismiss').click();
          await expect(chat).toHaveCount(0);
          await expect(blackout, 'focus stays on Black-out').toBeFocused();
          if (mode === 'off') {
            await ownerIdle(win);
            await win.getByRole('button', { name: 'Screens', exact: true }).hover();
            await expect(tip).toBeVisible();
            expect(await stillness(tip), 'Reduced: the tooltip arrives still').toEqual({
              name: 'none',
              transition: '0s',
              running: 0,
            });
            await win.keyboard.press('Escape');
            await expect(tip).toHaveCount(0);
          }
        },
      });
    };
    // Each close sends its chat anew (chatClose), so a close played again has nothing to open first.
    const chatComesWithTheClose = () => Promise.resolve();
    // The four runs in a dark colour set; Bold again in a light one, for the ghost's colours.
    const dark = await wearColourSet(win, 'dark');
    let darkGhost: Ghost | undefined;
    for (const run of MOTION_RUNS) {
      await applyRun(win, run);
      const mode = ownerMode(run);
      const r = await drawnClose(chatComesWithTheClose, (again) =>
        chatClose(run, `${run.label} (${dark.id})${again}`),
      );
      if (mode === 'lively') {
        expect(r.ghosts).toHaveLength(1);
        wordlessGhostAtItsSurface(r.ghosts[0]);
        paintsItsSurface(r.ghosts[0]);
        runsItsWholeClose(r.ghosts[0], r.own, r.evidence.frames);
        edgeOnItsSurface(r.ghosts[0]);
        expect(r.ghosts[0]?.surfaceDrawn?.appearance).toBe(dark.id);
        darkGhost = r.ghosts[0];
        expect(r.own.map((call) => call.properties.join('+'))).toEqual(['opacity']);
        expect(
          r.own.map((call) => call.status),
          'the ghost plays to its end',
        ).toEqual(['finished']);
        expect(frameVerdict(r.faults), 'operatorFrameFaults').toEqual([]);
      } else if (mode === 'calm') {
        // M1-09 has no close channel in Calm.
        expect(r.ghosts).toEqual([]);
        expect(r.own).toEqual([]);
      } else startsNothing(r);
    }
    const light = await wearColourSet(win, 'light');
    await applyRun(win, BOLD);
    const lit = await drawnClose(chatComesWithTheClose, (again) =>
      chatClose(BOLD, `Bold (${light.id})${again}`),
    );
    expect(lit.ghosts).toHaveLength(1);
    wordlessGhostAtItsSurface(lit.ghosts[0]);
    paintsItsSurface(lit.ghosts[0]);
    runsItsWholeClose(lit.ghosts[0], lit.own, lit.evidence.frames);
    edgeOnItsSurface(lit.ghosts[0]);
    expect(lit.ghosts[0]?.surfaceDrawn?.appearance).toBe(light.id);
    expect(
      lit.own.map((call) => call.status),
      'the ghost plays to its end',
    ).toEqual(['finished']);
    expect(lit.ghosts[0]?.painted?.ghost.fill, 'the light set paints its own fill').not.toBe(
      darkGhost?.painted?.ghost.fill,
    );
  } finally {
    await app.close();
  }
});

test('M1-08: a dialog’s pointer close leaves a wordless ghost drawn as its panel was, its edge on the panel’s edge', async () => {
  test.setTimeout(180_000);
  const { app, win } = await launchMotionApp();
  try {
    await openLibrary(win);
    const newWords = win.getByTestId('library-tools').getByRole('button', { name: 'New…' });
    const editor = win.getByTestId('words-editor');
    // The words editor (a centred dialog, edged all round), opened by the pointer and left to stand still: its own
    // arrival and the owner's open are over before the press, so the panel is where it is drawn.
    const open = async () => {
      await newWords.click();
      await expect(editor).toBeVisible();
      await expect.poll(async () => (await stillness(editor)).running).toBe(0);
    };
    // Its own close: the pointer on Cancel (nothing was changed, so it asks nothing).
    const cancel = async () => {
      await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(editor).toHaveCount(0);
    };
    const dialogClose = {
      item: 'M1-08' as const,
      surface: '[data-testid="words-editor"]',
      watch: [newWords],
      act: cancel,
    };
    const bold = (r: CloseRun, set: string) => {
      expect(r.ghosts).toHaveLength(1);
      wordlessGhostAtItsSurface(r.ghosts[0]);
      paintsItsSurface(r.ghosts[0]);
      runsItsWholeClose(r.ghosts[0], r.own, r.evidence.frames);
      edgeOnItsSurface(r.ghosts[0]);
      expect(r.ghosts[0]?.surfaceDrawn?.appearance).toBe(set);
      expect(r.own.map((call) => call.properties.join('+'))).toEqual(['opacity']);
      expect(r.after.factoryStarts).toBeGreaterThan(r.before.factoryStarts);
    };
    // The four runs in a dark colour set; Bold again in a light one.
    const dark = await wearColourSet(win, 'dark');
    let darkGhost: Ghost | undefined;
    for (const run of MOTION_RUNS) {
      await applyRun(win, run);
      await open();
      const r = await drawnClose(open, (again) =>
        closeRun(win, run, `${run.label} (${dark.id})${again}`, dialogClose),
      );
      const mode = ownerMode(run);
      if (mode === 'lively') {
        bold(r, dark.id);
        darkGhost = r.ghosts[0];
        expect(frameVerdict(r.faults), 'operatorFrameFaults').toEqual([]);
      } else if (mode === 'calm') {
        // M1-08 has no close channel in Calm.
        expect(r.ghosts).toEqual([]);
        expect(r.own).toEqual([]);
      } else startsNothing(r);
    }
    const light = await wearColourSet(win, 'light');
    await applyRun(win, BOLD);
    await open();
    const lit = await drawnClose(open, (again) =>
      closeRun(win, BOLD, `Bold (${light.id})${again}`, dialogClose),
    );
    bold(lit, light.id);
    expect(lit.ghosts[0]?.painted?.ghost.fill, 'the light set paints its own fill').not.toBe(
      darkGhost?.painted?.ghost.fill,
    );
  } finally {
    await app.close();
  }
});

/*
 * A show control pressed on its icon is a show press, as one pressed on its words is (sc-specs3, 16 Dec): the press
 * starts the show's quiet window at once (operator-bindings.ts showPressedAt), so nothing starts as the show changes.
 * The press is held, so the show does not change before the owner is read: only the press itself can have started it.
 */
for (const mode of ['pro', 'simple'] as const)
  test(`a show control pressed on its icon is a show press, as one pressed on its words is (Next’s chevron, ${mode})`, async () => {
    test.setTimeout(90_000);
    const { app, win } = await launchMotionApp();
    try {
      await win.evaluate((mode) => (globalThis as PageGlobals).drashti.app.setMode(mode), mode);
      if (mode === 'simple') await expect(win.getByTestId('simple-mode')).toBeVisible();
      const problem = await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const id = (await d.library.listPresentations()).find((p) => p.name === 'Language test slides')?.id;
        if (!id) return 'no placeholder presentation';
        await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 });
        return '';
      });
      expect(problem).toBe('');
      const next = win.getByTestId('show-next');
      await expect(next).toBeEnabled();
      await expect(next).toHaveAttribute('data-show-control', '');
      const slideIndex = () =>
        win.evaluate(
          async () =>
            (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.slide?.slideIndex ??
            -1,
        );
      await expect.poll(slideIndex).toBe(0);
      const before = await next.boundingBox();
      expect(
        await next.evaluate((node) => {
          const r = node.getBoundingClientRect(),
            x = r.x + r.width / 2,
            y = r.y + r.height / 2;
          return [
            [x, y],
            [r.left + 1, y],
            [r.right - 1, y],
            [x, r.top + 1],
            [x, r.bottom - 1],
          ].map(([x, y]) =>
            document
              .elementFromPoint(x ?? 0, y ?? 0)
              ?.closest('button')
              ?.getAttribute('data-testid'),
          );
        }),
        'every face edge and centre belongs to Next',
      ).toEqual(Array(5).fill('show-next'));
      console.log(
        'NEXT_HIT_MARKUP',
        await next.evaluate((node) => {
          const label = [...node.querySelectorAll('[data-console-label30]')].find(
            (el) => el.textContent.trim() === 'Next',
          );
          const box = (label ?? node).getBoundingClientRect();
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return {
            directTextCount: [...node.childNodes].filter(
              (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
            ).length,
            hitTag: hit?.tagName,
            owner: hit?.closest('button')?.getAttribute('data-testid'),
          };
        }),
      );
      for (const [where, at] of [
        ['its words', await onItsWords(next)],
        ['its icon', await atItsIcon(next)],
      ] as const) {
        if (!at) throw new Error(`a press at Next's centre of ${where} lands elsewhere`);
        await win.mouse.move(2, 2);
        await expect.poll(async () => (await owner(win)).sinceShow ?? 0, where).toBeGreaterThan(800);
        const previous = await slideIndex();
        await win.mouse.move(at.x, at.y);
        await win.mouse.down();
        const held = (await owner(win)).sinceShow ?? Number.NaN;
        await win.mouse.up();
        expect(held, `Next pressed on ${where} starts the show's quiet window`).toBeLessThan(500);
        await expect
          .poll(slideIndex, `a real press on Next's ${where} advances the slide`)
          .toBe(previous + 1);
        expect(await next.boundingBox(), 'the show control never moves').toEqual(before);
      }
    } finally {
      await app.close();
    }
  });

/*
 * The other half of D-02's cause (the lead's design B, 16 Dec): a write no press on a card started never sweeps, even
 * just after a pointer gesture, as a Layout drawn late, or one told by Main for its own reasons, must not be mistaken for
 * the operator's. The pointer moves over the Appearance window, pressing nothing, and the page then writes the Layout
 * with the band itself (as Main's own write would land), at once and held 900 ms.
 */
test('D-02: a Layout written with no press on its card never sweeps, even just after a pointer gesture, held or not', async () => {
  test.setTimeout(150_000);
  const { app, win } = await launchMotionApp();
  try {
    const ctx: Ctx = { app, win, page: win, key: OPERATOR_OWNER, state: {} };
    await D02.setup?.(ctx);
    await holdAppearanceWrites(app, win);
    const [first = '', second = ''] = (ctx.state['pair'] ?? '').split(' ');
    const write = async (id: string, ms: number) => {
      await holdFor(app, ms);
      try {
        const said = await win.evaluate(
          (command) => (globalThis as PageGlobals).drashti.appearance.choose(command),
          id,
        );
        expect(said).toMatchObject({ ok: true });
        await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
      } finally {
        await holdFor(app, 0);
      }
    };
    const box = await appearanceDialog(win).boundingBox();
    if (!box) throw new Error('the Appearance window has no box');
    for (const run of MOTION_RUNS.filter((r) => !isReduced(r)))
      for (const ms of [0, 900]) {
        await applyRun(win, run);
        await write(second, 0);
        await expect.poll(async () => (await owner(win)).sinceShow ?? 0).toBeGreaterThan(800);
        await ownerIdle(win);
        await beginEvidence(win, [], [], D02.own);
        // A pointer gesture: the pointer moves within the window's own edge, over no card.
        await win.mouse.move(box.x + 6, box.y + 6);
        await win.mouse.move(box.x + 8, box.y + 8);
        await write(first, ms);
        await letTimePass(win, 600, 'a sweep would start as <html> lands');
        await ownerIdle(win);
        const evidence = await endEvidence(win);
        expect(await bandHeight(win), 'the band is shown').toBeGreaterThan(0);
        expect(
          evidence.calls.filter((call) => call.own),
          `${run.label}, the write held ${String(ms)} ms: no press on a card started it, so no sweep`,
        ).toEqual([]);
      }
  } finally {
    await app.close();
  }
});

/** Where stallFrames' hold began: its press, on the record's clock (performance.timeOrigin + now, as a frame's). */
const STALL_FROM = 'drashti.opmo.stall-from';

/**
 * From its next press the page draws no frame for `first` ms, then one frame, then none for `rest` ms more, while its
 * timers run on: each requestAnimationFrame callback is held (its id kept, so a cancel still cancels), and every
 * callback due in that one frame runs in it. GitHub's Mac runner drew M1-07's record so: none for 234 ms, one, the end.
 * The press it began at is kept (STALL_FROM), as a state-started case's record keeps no press of its own.
 */
const stallFrames = (page: Page, first: number, rest: number) =>
  page.evaluate(
    ({ firstMs, restMs, from }) => {
      const nativeFrame = window.requestAnimationFrame.bind(window);
      const nativeCancel = window.cancelAnimationFrame.bind(window);
      const inner = new Map<number, number>();
      let next = 1;
      let until = Number.NEGATIVE_INFINITY;
      let more = restMs;
      let lone = Number.NaN;
      window.addEventListener(
        'pointerdown',
        () => {
          until = performance.now() + firstMs;
          Reflect.set(window, Symbol.for(from), performance.timeOrigin + performance.now());
        },
        { capture: true, once: true },
      );
      window.requestAnimationFrame = (callback) => {
        const id = next++;
        const held = (time: number) => {
          if (time !== lone && performance.now() < until) {
            inner.set(id, nativeFrame(held));
            return;
          }
          if (time !== lone && more > 0 && until > Number.NEGATIVE_INFINITY) {
            lone = time;
            until = performance.now() + more;
            more = 0;
          }
          inner.delete(id);
          callback(time);
        };
        inner.set(id, nativeFrame(held));
        return id;
      };
      window.cancelAnimationFrame = (id) => {
        const now = inner.get(id);
        if (now !== undefined) nativeCancel(now);
        inner.delete(id);
      };
    },
    { firstMs: first, restMs: rest, from: STALL_FROM },
  );

/** Where stallFrames' hold began, or NaN before its press. */
const stallFrom = (page: Page) =>
  page.evaluate((from) => {
    const at: unknown = Reflect.get(window, Symbol.for(from));
    return typeof at === 'number' ? at : Number.NaN;
  }, STALL_FROM);

/*
 * A runner that draws no frame for a while is waited for (the lead, 16 Dec). GitHub's Mac runner (round A3) drew none
 * for 234 ms across M1-07's press, one, and then the evidence ended, so its case window held one frame and was judged
 * missing. Here the page draws none for 400 ms from the press, longer than M1-07's 160 ms, then one, then none for
 * 1.2 s, while its timers run: the owner is idle at that one frame, as there. The evidence holds on for frames to judge
 * once the page draws again; the bar is unchanged, and what no frame showed is judged as not seen.
 */
test('M1-07: a runner that draws one frame in 1.6 s from the press is waited for, so its case window is never empty', async () => {
  test.setTimeout(120_000);
  const m107 = CASES.find((c) => c.item === 'M1-07');
  const bold = MOTION_RUNS[0];
  if (!m107 || !bold) throw new Error('no M1-07 case or Bold run');
  const { app, win } = await launchMotionApp(m107.env);
  try {
    const ctx: Ctx = { app, win, page: win, key: OPERATOR_OWNER, state: {} };
    await m107.setup?.(ctx);
    await applyRun(win, bold);
    const stalled: ItemCase = {
      ...m107,
      trigger: async (c, run) => {
        await stallFrames(win, 400, 1200);
        await m107.trigger(c, run);
      },
    };
    const { before, after, evidence } = await playOnce(stalled, ctx, bold);
    const declared = await m107.declared(ctx, 'lively');
    const faults = guardFaults({
      name: 'M1-07 Bold, one frame in 1.6 s from its press',
      run: bold,
      before,
      after,
      evidence,
      declared,
      pressType: m107.pressType,
      setMs: m107.setMs(declared),
    });
    const pressAt = evidence.presses.find((p) => p.type === m107.pressType)?.at ?? Number.NaN;
    console.log(
      'OPMO_STALL',
      JSON.stringify({
        frames: faults.sample.record.frames.map((f) => Math.round(f - pressAt)),
        faults: faults.frames,
      }),
    );
    expect(
      evidence.frames.filter((at) => at >= pressAt).length,
      'frames from the press, once the page draws again',
    ).toBeGreaterThanOrEqual(2);
    expect(faults.frames, 'the case window is judged on its frames, never missing').not.toContain(
      'missing or invalid case window',
    );
  } finally {
    await app.close();
  }
});

/*
 * A close whose runner draws no frame through its ghost is played again (the lead, 16 Dec night). reh1 mac-R12's runner
 * drew none through M1-07's 90 ms close, and Windows (job j3w) drew one; nothing about the ghost's frames can be judged
 * on such a record. Here the page draws none for 200 ms from the first close's press, then draws as usual: the first
 * record is played again, and the replay is judged with every bar unchanged.
 */
test('M1-07: a close whose runner draws no frame through its ghost is played again, and the replay is judged', async () => {
  test.setTimeout(120_000);
  const { app, win } = await launchMotionApp();
  try {
    await openLibrary(win);
    const sheet = win.getByTestId('library-sheet');
    const row = sheet.getByTestId('presentation-row').first();
    const menu = win.getByRole('menu');
    const open = async () => {
      await row.click({ button: 'right' });
      await expect(menu).toBeVisible();
    };
    const pressOutside = async () => {
      const point = await quietPoint(sheet);
      expect(point, 'a quiet spot in the Library sheet').not.toBeNull();
      if (!point) return;
      await win.mouse.click(point.x, point.y);
      await expect(menu).toHaveCount(0);
    };
    await applyRun(win, BOLD);
    await open();
    let stalled = false;
    const r = await drawnClose(open, async (again) => {
      // Armed once, before the first close's press only: the replays are drawn as the runner draws.
      if (!stalled) await stallFrames(win, 200, 0);
      stalled = true;
      return closeRun(win, BOLD, `Bold, no frame through the ghost${again}`, {
        item: 'M1-07',
        surface: '[role="menu"]',
        watch: [row],
        act: pressOutside,
      });
    });
    expect(r.replays, 'the record with no frame through its ghost is played again').toBeGreaterThanOrEqual(1);
    expect(
      test.info().annotations.filter((note) => note.type === 'OPMO_REPLAY'),
      'each replay is noted on the test',
    ).toHaveLength(r.replays ?? 0);
    expect(r.ghosts).toHaveLength(1);
    wordlessGhostAtItsSurface(r.ghosts[0]);
    runsItsWholeClose(r.ghosts[0], r.own, r.evidence.frames);
    expect(frameVerdict(r.faults), 'operatorFrameFaults').toEqual([]);
  } finally {
    await app.close();
  }
});

/*
 * A state-started motion is waited for from its own start (sc-maxgpu-2, 16 Dec). GitHub's Mac runner (reh1 mac-R12) drew
 * D-02's held cases so: its frames stopped 221 to 666 ms into the evidence, and the sweep began as the late write
 * landed, 975 to 1150 ms in, so no frame of the evidence lay past the sweep's start. The wait for frames took the first
 * frame for the press (the 'state' press is added only once the evidence ends) and was content at once. Here the page
 * draws no frame from the press until past the sweep, then one, then none for 1.2 s, while its timers run: the owner is
 * idle before that one frame, as there. The evidence holds on for frames from the sweep's own start; the bar is
 * unchanged, and what no frame showed is judged as not seen.
 */
test('D-02: a late write’s sweep drawn in no frame is waited for from its own start, so its case window is never empty', async () => {
  test.setTimeout(120_000);
  const held = HELD_D02[0];
  const bold = MOTION_RUNS[0];
  if (!held || !bold) throw new Error('no held D-02 case or Bold run');
  const { app, win } = await launchMotionApp(held.env);
  try {
    const ctx: Ctx = { app, win, page: win, key: OPERATOR_OWNER, state: {} };
    await held.setup?.(ctx);
    await applyRun(win, bold);
    const stalled: ItemCase = {
      ...held,
      trigger: async (c, run) => {
        await stallFrames(win, 1500, 1200);
        await held.trigger(c, run);
      },
    };
    const { before, after, evidence } = await playOnce(stalled, ctx, bold);
    const declared = await held.declared(ctx, 'lively');
    // As the case loop presses a state-started motion: by its first own factory, the sweep's start.
    const startAt = ownCalls(held, evidence.calls)[0]?.startedAt ?? Number.NaN;
    evidence.presses.unshift({ type: 'state', at: startAt });
    const faults = guardFaults({
      name: 'D-02 Bold, its write held 600 ms, no frame drawn from the press until past the sweep',
      run: bold,
      before,
      after,
      evidence,
      declared,
      pressType: held.pressType,
      setMs: held.setMs(declared),
    });
    console.log(
      'MAXGPU_STALL',
      JSON.stringify({
        frames: faults.sample.record.frames.map((f) => Math.round(f - startAt)),
        faults: faults.frames,
      }),
    );
    expect(Number.isFinite(startAt), 'the sweep started as its late write landed').toBe(true);
    expect(
      evidence.frames.filter((at) => at >= startAt).length,
      'frames from the sweep’s start, once the page draws again',
    ).toBeGreaterThanOrEqual(2);
    expect(faults.frames, 'the case window is judged on its frames, never missing').not.toContain(
      'missing or invalid case window',
    );
    // The stretches with no recorded frame are noted with the page's own frames: here the page drew on, visible, and
    // only the record's frames were held, so each note says the record missed them.
    // Only the hold's own stretches are judged (the lead's ruling (a), 16 Dec 21:13): those reaching past its press, as
    // long as they always were (750 ms). One before the press is noted and not judged: GitHub's Mac runner drew no page
    // frame for 1.0 to 1.5 s before it (j9m, the page's own stall, not the hold's). One that runs on into the hold is the
    // hold's: the page drew in the held part. A shorter one, now noted from 400 ms, is never judged here.
    const heldFrom = await stallFrom(win);
    expect(Number.isFinite(heldFrom), 'the hold began at the press').toBe(true);
    const gaps = noteGaps('D-02 Bold, its write held 600 ms, frames held from the press', evidence).filter(
      (gap) => gap.ms >= 750 && gap.to > heldFrom,
    );
    expect(gaps.length, 'the stall is noted').toBeGreaterThan(0);
    for (const gap of gaps) {
      expect(
        gap.pageFrames,
        `the page's own frames in ${String(gap.ms)} ms the record missed`,
      ).toBeGreaterThan(0);
      expect(gap.hidden, 'the page was visible through it').toBe(0);
    }
  } finally {
    await app.close();
  }
});
