import type { CDPSession, ElectronApplication, Page } from '@playwright/test';
import { closeSync, existsSync, mkdtempSync, openSync, readSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, parse } from 'node:path';
import { flowTablePage, makeFlowPdf } from '../../../src/main/documents/testing/sabha-flow-pdfs';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import { DEFAULT_TIMER_LOOK, type TimerShow } from '../../../src/shared/messages-and-timers/timer-look';
import {
  chooseMenuItem,
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type OutputGlobals,
  outputPages,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';
import { PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { makeTestImage, makeTestTone, makeTestVideo } from '../helpers/shows/test-media';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * A child at the keyboard (alpha.31, the hard testing of 23 Dec 2026): a walk of steps, each written so that it can be
 * done again in another Drashti (a control by its test id, its words and its place among those alike, never by a pixel
 * alone), and what must hold after each of them. hard-monkey.strict.ts makes walks by chance from a seed;
 * hard-found.strict.ts does those again that once found something. Placeholder words and generated media only;
 * nothing leaves this computer: every box of its own is cancelled, no page, folder or mail is opened, no name resolves.
 */

// ---- a step -----------------------------------------------------------------------------------------------------

/** A control as a step names it. */
export interface Target {
  id: string;
  name: string;
  nth: number;
}
/** What can be put on the screens by its kind: the walk's Drashti has one of each. */
export const PUTS = [
  'slide',
  'long slide',
  'picture',
  'video',
  'sound',
  'music',
  'message',
  'message with a timer',
  'lower third',
  'box of slides',
  'box of video',
  'camera',
  'wallpaper',
  'black-out',
] as const;
export type Put = (typeof PUTS)[number];
/** Which window a step is for: the operator's, or one opened from it. */
const OTHERS = [
  'pip.html',
  'slide-editor.html',
  'lower-thirds.html',
  'tools.html?tool=messages',
  'tools.html?tool=timers',
] as const;
export type Where = 'main' | (typeof OTHERS)[number];

export type Step = {
  in?: Where;
  /** How long the child looks at it before the next step (ms); left out, not at all. */
  then?: number;
} & (
  | { do: 'press'; on: Target; how: 'click' | 'double' | 'right'; times?: number }
  | { do: 'hold'; on: Target; ms: number }
  | { do: 'key'; key: string; times?: number }
  | { do: 'type'; text: string }
  | { do: 'choose'; on: Target; at: number }
  | { do: 'scroll'; x: number; y: number; dy: number }
  | {
      do: 'drag';
      on: Target;
      to: Target | { x: number; y: number };
      end: 'drop' | 'escape' | 'there and back';
    }
  | { do: 'empty'; x: number; y: number }
  | { do: 'files'; kind: 'words' | 'picture' | 'broken' }
  | { do: 'put'; what: Put }
  | {
      do: 'timer';
      show: TimerShow | 'dots' | 'letters';
      seconds: number;
      place: 'full' | 'bottom-right';
      atZero: 'stay' | 'message' | 'gone';
    }
  | { do: 'menu'; id: string }
  | { do: 'mode' }
  | { do: 'size'; width: number; height: number }
  | { do: 'colour'; id: string }
  | { do: 'reload' }
  | { do: 'answers'; which: Control }
  | { do: 'undo'; twice?: boolean }
  | { do: 'put back' }
  | { do: 'close all' }
  | { do: 'agree' }
  | { do: 'rest' }
);

export const CONTROLS = ['next', 'back', 'oops', 'black-out', 'clear all'] as const;
export type Control = (typeof CONTROLS)[number];
const CONTROL_AT: Record<Control, string> = {
  next: '[data-testid="show-next"]',
  back: '[data-testid="show-back"]',
  oops: '[data-testid="show-oops"]',
  'black-out': '[data-testid="blackout-button"], [data-testid="simple-blackout"]',
  'clear all': '[data-bar-room="clear-all"] > button',
};

/** Something that went wrong: `kind` says which rule and where, so the same fault is known again. */
export interface Fault {
  kind: string;
  said: string;
}

/** Never pressed: what leaves this computer, opens its own boxes, ends Drashti, or writes into the owner's folders. */
export const NEVER =
  /quit|print|sign (in|out)|check for updates|stream|broadcast|record|install|restart|start again|another computer|\bnode\b|transfer|back ?up|restore library|export|download|save (a|the|as)|copy|clipboard|report|send|website|https?:|e-?mail|import from a link|youtube|drop folder|choose (a )?folder|access list|open (the )?folder|finder|uninstall|look up|get the|fetch/iu;

const PRESSABLE =
  'button, a[href], [role="tab"], [role="option"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="switch"], [role="radio"], [role="slider"], [role="separator"][tabindex], input, select, textarea, summary, [contenteditable="true"], [data-testid="playlist-item"], [data-testid="playlist-node"], [data-testid="presentation-row"], [data-testid="media-row"], [draggable="true"]';

// ---- what a page is asked ----------------------------------------------------------------------------------------

export interface Found extends Target {
  x: number;
  y: number;
  tag: string;
  type: string;
  /** Whether it, or something around it, takes the keyboard as it is pressed. */
  focusable: boolean;
  draggable: boolean;
}
/** Everything that can be pressed now, with nothing over it. */
export const pressable = (page: Page): Promise<Found[]> =>
  page.evaluate((what) => {
    const seen = new Map<string, number>();
    return [...document.querySelectorAll<HTMLElement>(what)].flatMap((el) => {
      const r = el.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      if (r.width < 4 || r.height < 4 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return [];
      const top = document.elementFromPoint(x, y);
      if (!top || !(el.contains(top) || top.contains(el))) return [];
      const name = `${el.getAttribute('aria-label') ?? ''} ${el.textContent} ${el.title}`
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, 60);
      const id = el.dataset['testid'] ?? el.getAttribute('role') ?? el.tagName.toLowerCase();
      const key = `${id}|${name}`;
      const nth = seen.get(key) ?? 0;
      seen.set(key, nth + 1);
      return [
        {
          id,
          name,
          nth,
          x,
          y,
          tag: el.tagName,
          type: el.getAttribute('type') ?? '',
          focusable:
            el.closest(
              'a[href], button:not(:disabled), input:not(:disabled), select, textarea, summary, [tabindex], [contenteditable="true"]',
            ) !== null,
          draggable: el.draggable,
        },
      ];
    });
  }, PRESSABLE);

/** The control a step names, as this window has it now; null where it has none. */
async function find(page: Page, t: Target): Promise<Found | null> {
  const all = await pressable(page);
  return (
    all.find((f) => f.id === t.id && f.name === t.name && f.nth === t.nth) ??
    all.find((f) => f.id === t.id && f.name === t.name) ??
    all.filter((f) => f.id === t.id)[t.nth] ??
    null
  );
}

interface Watch {
  ground: boolean;
  focused: number;
  long: number;
  /** Each that runs: how often, and where in the app it was started. */
  intervals: Map<unknown, string>;
  timeouts: Set<unknown>;
  frames: number;
  /** The page's own, not counted: for what this file itself looks at frame by frame. */
  frame: typeof requestAnimationFrame;
}
interface HallSpan {
  from: number;
  ms: number;
  frames: number;
  /** What the scene held as it went blank. */
  was: string;
}
interface HallWatch {
  since: number | null;
  frames: number;
  was: string;
  spans: HallSpan[];
  /** The last change of the show this page was told of, and when. */
  heard: { rev: number; at: number } | null;
}
type Watched = typeof globalThis & { a31Hard?: Watch; a31Hall?: HallWatch };

/** Before any code of the page's own: the timers and frames it asks for are counted. */
function countTimers(): void {
  const g = globalThis as Watched;
  const w: Watch = {
    ground: false,
    focused: 0,
    long: 0,
    intervals: new Map(),
    timeouts: new Set(),
    frames: 0,
    frame: globalThis.requestAnimationFrame.bind(globalThis),
  };
  g.a31Hard = w;
  const { setInterval: every, clearInterval: noMore, setTimeout: later, clearTimeout: never } = globalThis;
  Object.assign(globalThis, {
    setInterval: (...args: Parameters<typeof every>) => {
      const id = every(...args);
      const from = new Error().stack?.split('\n')[2] ?? '';
      w.intervals.set(
        id,
        `${String(args[1] ?? 0)} ms, ${from.slice(from.lastIndexOf('/') + 1).replace(')', '')}`,
      );
      return id;
    },
    clearInterval: (id: never) => {
      w.intervals.delete(id);
      noMore(id);
    },
    setTimeout: (run: unknown, ms?: number, ...rest: unknown[]) => {
      const id: unknown = later(
        (...given: unknown[]) => {
          w.timeouts.delete(id);
          if (typeof run === 'function') (run as (...a: unknown[]) => void)(...given);
        },
        ms,
        ...rest,
      );
      w.timeouts.add(id);
      return id;
    },
    clearTimeout: (id: never) => {
      w.timeouts.delete(id);
      never(id);
    },
    requestAnimationFrame: (run: FrameRequestCallback) => {
      w.frames += 1;
      return w.frame(run);
    },
  });
  // Who asked for what the page's own policy refuses: the console's line names the page alone.
  addEventListener('securitypolicyviolation', (e) => {
    // zod tries once in each page whether it may make a function, and catches the no (its util.js, allowsEval). One
    // refused and not caught is an error of the page's own, and said as that.
    if (e.blockedURI === 'eval') return;
    console.error(
      `the page's policy refused ${e.effectiveDirective} ${e.blockedURI}, asked for at ${e.sourceFile || 'no script'}:${String(e.lineNumber)}`,
    );
  });
  // Whether the last press landed on bare ground: any window lets go of the keyboard there, and that is no fault.
  addEventListener(
    'pointerdown',
    (e) => {
      const on = e.target instanceof Element ? e.target : null;
      w.ground =
        on?.closest(
          'a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, summary, [tabindex], [contenteditable="true"]',
        ) === null;
    },
    true,
  );
  addEventListener(
    'focusin',
    () => {
      w.focused += 1;
    },
    true,
  );
}

/** Whether LIVE's own unseen warm-up is being drawn now. */
const warmsLive = () => document.querySelector('[data-testid="live-preview"] [data-warm-up]') !== null;

/** What the window is like now. */
const look = (page: Page) =>
  page.evaluate((controls) => {
    const w = (globalThis as Watched).a31Hard;
    const describe = (el: Element | null): string => {
      if (!el) return 'nothing';
      const near = el.closest<HTMLElement>('[data-testid]');
      const label = el.getAttribute('aria-label') ?? el.textContent.replace(/\s+/gu, ' ').trim().slice(0, 30);
      return `${el.tagName.toLowerCase()}${near ? ` in ${near.dataset['testid'] ?? ''}` : ''} "${label}"`;
    };
    const modals = [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].filter(
      (n) => n.getClientRects().length > 0 && n.closest('[inert]') === null,
    );
    const column = document.querySelector('[data-testid="live-scroll"]');
    const at: Record<
      string,
      { place: string; scrolled: boolean; covered: string | null; menu: boolean; off: boolean }
    > = {};
    for (const [name, where] of Object.entries(controls)) {
      const el = document.querySelector<HTMLButtonElement>(where);
      const r = el?.getBoundingClientRect();
      if (!el || !r || r.width === 0) continue;
      const scrolled = el.closest('[data-testid="live-scroll"]') ? (column?.scrollTop ?? 0) : 0;
      let covered: string | null = null;
      let menu = true;
      // Its middle and the middle of each side: its round corners are not its own.
      const [mx, my] = [r.x + r.width / 2, r.y + r.height / 2];
      for (const [x, y] of [
        [mx, my],
        [r.x + 5, my],
        [r.right - 5, my],
        [mx, r.y + 4],
        [mx, r.bottom - 4],
      ] as const) {
        const top = document.elementFromPoint(x, y);
        // Out of a scrolled column's sight it is not covered: it has gone with what it stands in.
        if (scrolled !== 0 || (top !== null && el.contains(top))) continue;
        covered = top === null ? 'the window’s own edge' : describe(top);
        // Every point covered is under an open menu, and nothing else.
        menu &&= top?.closest('[role="menu"]') != null;
      }
      at[name] = {
        place: `${r.x.toFixed(0)},${(r.y + scrolled).toFixed(0)} ${r.width.toFixed(0)}×${r.height.toFixed(0)}`,
        scrolled: scrolled !== 0,
        covered,
        menu: covered !== null && menu,
        off: el.disabled || el.getAttribute('aria-disabled') === 'true',
      };
    }
    const now = document.activeElement;
    const root = document.scrollingElement;
    return {
      mode: document.querySelector('[data-console-mode="simple"], [data-testid="simple-leave"]')
        ? ('simple' as const)
        : ('pro' as const),
      grid:
        document.querySelector('[data-testid="arrangement-grid"]')?.getAttribute('data-arrangement') ?? '',
      controls: at,
      modal: modals.length === 0 ? null : describeModal(modals.at(-1)),
      // The practice show has LIVE and the controls to itself: the hall goes on by itself meanwhile.
      practising: document.querySelector('[data-testid="practice-banner"]') !== null,
      menus: document.querySelectorAll('[role="menu"]:not([hidden])').length,
      focus: now === null || now === document.body ? null : describe(now),
      typing:
        now instanceof HTMLTextAreaElement ||
        now instanceof HTMLInputElement ||
        (now instanceof HTMLElement && now.isContentEditable),
      focused: w?.focused ?? 0,
      ground: w?.ground ?? false,
      error:
        document.querySelector('[data-window-error]') !== null
          ? 'the window says it stopped working'
          : document.querySelector('[data-render-error]') !== null
            ? 'a picture of the screens could not be drawn'
            : null,
      empty: document.body.childElementCount === 0 || document.body.getClientRects().length === 0,
      sideways: root ? root.scrollWidth - root.clientWidth : 0,
    };
    function describeModal(el: HTMLElement | undefined): string {
      const by = el?.getAttribute('aria-labelledby');
      const title =
        (by ? document.getElementById(by)?.textContent : null) ?? el?.getAttribute('aria-label') ?? '';
      return `${el?.dataset['testid'] ?? 'dialog'} "${title.replace(/\s+/gu, ' ').slice(0, 60)}"`;
    }
  }, CONTROL_AT);
export type Look = Awaited<ReturnType<typeof look>>;

/**
 * What a scene draws, by its own markup, so that LIVE and a hall can be held against each other: a cover, the slide's
 * words, the picture or video behind it, the box, the lower third, the timer, the messages.
 */
const SCENE = (root: string) => {
  const scene = document.querySelector(`${root} [data-testid="scene"]`);
  if (!scene) return null;
  const words = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/gu, '').slice(0, 200);
  const seen = (el: Element) => {
    for (let at: Element | null = el; at && at !== scene.parentElement; at = at.parentElement) {
      const s = getComputedStyle(at);
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) < 0.02) return false;
    }
    return true;
  };
  const all = (where: string) => [...scene.querySelectorAll<HTMLElement>(where)];
  const slots = all('[data-bg-slot]').filter((e) => e.dataset['state'] !== 'loading' && seen(e));
  return {
    cover: scene.querySelector(':scope [data-layer="blackout"]')
      ? 'black-out'
      : scene.querySelector('[data-layer="wallpaper"][data-testid="wallpaper"], [data-testid="wallpaper"]')
        ? 'wallpaper'
        : 'none',
    nothing: scene.getAttribute('data-nothing-up') ?? '',
    slide: words(scene.querySelector('[data-layer="slide"]')),
    background: slots
      .map((e) => e.dataset['mediaId'] ?? e.tagName)
      .sort()
      .join(','),
    pip: all('[data-layer="pip"]')
      .map(
        (e) =>
          `${e.dataset['pipSource'] ?? ''} ${e.dataset['pipCorner'] ?? ''} ${e.dataset['pipSwapped'] ?? ''}`,
      )
      .join(','),
    timer: all('[data-layer="timer"]')
      .map((e) => `${e.dataset['timer'] ?? ''} ${e.dataset['place'] ?? ''}`)
      .join(','),
    lowerThird: scene.querySelector('[data-testid="lower-third-layer"]') !== null,
    messages: all('[data-layer="messages"], [data-message-box]').map(words).filter(Boolean).length,
  };
};
export type Scene = NonNullable<Awaited<ReturnType<typeof sceneOf>>>;
const sceneOf = (page: Page, root: string) => page.evaluate(SCENE, root);

/**
 * On a hall's page: every stretch of frames in which its picture was black with nothing to say so (no Black-out, and
 * nothing drawn), kept until asked for.
 */
const watchHall = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as Watched;
    if (g.a31Hall) return;
    const w: HallWatch = { since: null, frames: 0, was: '', spans: [], heard: null };
    g.a31Hall = w;
    (g as unknown as PageGlobals).drashti.engine.onMessage(({ rev }) => {
      w.heard = { rev, at: performance.now() };
    });
    // Not the page's own to ask for: counted, it was the hall's frames at rest, and kept its late-frame counter awake.
    const frame = g.a31Hard?.frame ?? requestAnimationFrame;
    const drawn = (): boolean => {
      const root = document.querySelector<HTMLElement>('[data-testid="output-root"]');
      // A stage screen or a key and fill pair is black where it is asked to be (audienceHall).
      if ((root?.dataset['role'] ?? 'audience') !== 'audience') return true;
      const scene = root?.querySelector('[data-testid="scene"]');
      if (!scene) return false;
      if (scene.querySelector('[data-layer="blackout"]')) return true;
      const shows = (el: Element) => {
        const s = getComputedStyle(el);
        return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.01;
      };
      for (const el of scene.querySelectorAll<HTMLElement>('[data-bg-slot]'))
        if (el.dataset['state'] !== 'loading' && el.dataset['state'] !== 'failed' && shows(el)) return true;
      for (const img of scene.querySelectorAll<HTMLImageElement>('[data-testid="wallpaper-picture"] img'))
        if (img.complete && img.naturalWidth > 0 && shows(img)) return true;
      if (
        scene.querySelector(
          '[data-layer="background"][data-kind="color"], [data-layer="pip"], [data-layer="timer"]',
        )
      )
        return true;
      // A slide that still waits for its pictures is on the page and not yet to be seen. A change drawn by the graphics
      // chip (Through the universes) hides both slides under its canvas, which is shown once it has drawn them.
      return [
        ...scene.querySelectorAll(
          '[data-layer="slide"] :is([data-slide-in], [data-slide-out], canvas[data-transition-shader])',
        ),
      ].some(shows);
    };
    const holds = () => {
      const scene = document.querySelector<HTMLElement>('[data-testid="output-root"] [data-testid="scene"]');
      if (!scene) return 'no scene';
      const parts = [...scene.querySelectorAll<HTMLElement>('[data-layer], [data-bg-slot], [data-testid]')]
        .slice(0, 14)
        .map(
          (e) =>
            `${e.dataset['layer'] ?? e.dataset['testid'] ?? 'slot'}${e.dataset['state'] ? `=${e.dataset['state']}` : ''}@${getComputedStyle(e).opacity}:${String(e.childElementCount)}`,
        );
      return `nothing-up=${scene.dataset['nothingUp'] ?? ''} ${parts.join(' ')}`;
    };
    let begun = false;
    const tick = () => {
      // A page still loading has drawn nothing yet, not its scene either: it counts from its first scene on.
      begun ||= document.querySelector('[data-testid="output-root"] [data-testid="scene"]') !== null;
      if (!begun) {
        frame(tick);
        return;
      }
      const now = performance.now();
      if (drawn()) {
        if (w.since !== null)
          w.spans.push({
            from: Math.round(w.since),
            ms: Math.round(now - w.since),
            frames: w.frames,
            was: w.was,
          });
        w.since = null;
      } else {
        if (w.since === null) {
          w.since = now;
          w.frames = 0;
          w.was = holds();
        }
        w.frames += 1;
      }
      frame(tick);
    };
    frame(tick);
  });

// ---- the walk's Drashti -----------------------------------------------------------------------------------------

export interface Start {
  mode: 'pro' | 'simple';
  width: number;
  height: number;
  colour: string;
  /** The Lower Thirds window, a new message's and a new timer's, all open from the start and after each rest. */
  windows?: boolean;
}
interface Files {
  words: string;
  picture: string;
  broken: string;
  wall: string;
  sound: string;
  video: string;
  flow: string;
}
let files: Files | null = null;
/** Generated once for all the Drashtis of a run. */
async function makeFiles(win: Page): Promise<Files> {
  if (files) return files;
  const dir = mkdtempSync(join(tmpdir(), 'drashti-hard-'));
  const words = join(dir, 'Placeholder dropped words.txt');
  writeFileSync(words, 'Placeholder dropped one\n\nનમૂના બે\n\nPlaceholder dropped three\n');
  const broken = join(dir, 'Placeholder broken video.mp4');
  writeFileSync(broken, Buffer.alloc(4096, 7));
  const flow = join(dir, 'Placeholder flow.pdf');
  writeFileSync(
    flow,
    await makeFlowPdf([
      flowTablePage({
        title: 'Placeholder flow',
        headers: ['No.', 'Program', 'Duration'],
        rows: Array.from({ length: 6 }, (_, i) => [
          String(i + 1),
          `Placeholder item ${String(i + 1)}`,
          '1 min',
        ]),
        widths: [40, 200, 100],
      }),
    ]),
  );
  files = {
    flow,
    words,
    broken,
    picture: await makeTestImage(win, join(dir, 'Placeholder dropped.png'), {
      width: 640,
      height: 360,
      color: '#7c2d12',
    }),
    wall: await makeTestImage(win, join(dir, 'Placeholder wall.png'), {
      width: 640,
      height: 360,
      color: '#1e3a8a',
    }),
    sound: makeTestTone(join(dir, 'Placeholder tone.wav'), { seconds: 20 }),
    video: await makeTestVideo(win, join(dir, 'Placeholder long clip.webm'), {
      seconds: 12,
      tone: 330,
      hue: 200,
    }),
  };
  return files;
}

interface Ids {
  welcome: string;
  kirtan: string;
  long: string;
  picture: string;
  video: string;
  sound: string;
  music: string;
  timer: string;
  message: string;
  lowerThird: string;
}
/** What is kept, by kind and in its order: each thing's id, with all of it that an Undo has to bring back. */
type Library = Record<string, Record<string, string>>;
/** What can take something out of the library. */
const takes = (s: Step): boolean =>
  s.do === 'drag' ||
  (s.do === 'key' && /Delete|Backspace|Enter|Space/u.test(s.key)) ||
  (s.do === 'press' &&
    /remove|delete|clear|cut|split|undo|keep|discard|yes|menuitem/iu.test(`${s.on.id} ${s.on.name}`));

export class Child {
  readonly faults: Fault[] = [];
  /** How many of them were handed to the walk. */
  private told = 0;
  /** Steps done, and those whose control was not there (a replay's, or a window that changed meanwhile). */
  done = 0;
  missed = 0;
  /** The longest the window took to answer, and how often over a second: said, never a fault on a shared Mac. */
  slowest = 0;
  private places = new Map<string, string>();
  private at = '';
  private before: Look | null = null;
  /** The window as the step before left it. */
  last: Look | null = null;
  private library: Library | null = null;
  private lookedAt = 0;
  private removed: {
    was: Library;
    now: Library;
    where: Where | undefined;
    at: number;
    mode: 'pro' | 'simple';
  } | null = null;
  /** The files dropped, and when: what they make comes in when it does, between two looks at the library too. */
  private readonly drops: { name: string; at: number }[] = [];
  private logRead = 0;
  private quietReload = false;
  private readonly cdp = new Map<Page, CDPSession>();

  private constructor(
    readonly app: ElectronApplication,
    readonly win: Page,
    readonly userData: string,
    readonly ids: Ids,
    private readonly start: Start,
    private mode: 'pro' | 'simple',
    private size: { width: number; height: number },
  ) {}

  /** A new Drashti with a small sabha in it, a hall, and everything on one switch away from being up. */
  static async start(start: Start): Promise<Child> {
    const { app, userData } = await launchApp(
      {
        DRASHTI_WINDOWED_OUTPUTS: '1',
        DRASHTI_TEST_FAKE_DEVICES: '1',
        // As an installed Drashti: Lively, and Put it back's ten seconds on the real clock.
        DRASHTI_TEST_MOTION_AT_START: '',
        DRASHTI_TEST_PUT_BACK: '',
      },
      undefined,
      {},
      // Whatever is pressed, no name of the internet's is found from any window.
      ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'],
    );
    try {
      await app.evaluate(({ clipboard, dialog, Menu, shell }) => {
        Object.assign(dialog, {
          showOpenDialog: () => Promise.resolve({ canceled: true, filePaths: [] }),
          showOpenDialogSync: () => undefined,
          showSaveDialog: () => Promise.resolve({ canceled: true, filePath: '' }),
          showMessageBox: (...args: { cancelId?: number }[]) =>
            Promise.resolve({ response: args.at(-1)?.cancelId ?? 1, checkboxChecked: false }),
          showMessageBoxSync: () => 1,
          showErrorBox: (title: string, text: string) => {
            console.error(`a31-hard error box: ${title}: ${text}`);
          },
        });
        Object.assign(shell, {
          openPath: () => Promise.resolve(''),
          openExternal: () => Promise.resolve(),
          showItemInFolder: () => undefined,
          trashItem: () => Promise.resolve(),
          beep: () => undefined,
        });
        Object.assign(clipboard, {
          write: () => undefined,
          writeText: () => undefined,
          writeImage: () => undefined,
        });
        Menu.prototype.popup = () => undefined;
      });
      await app.context().addInitScript(countTimers);
      const win = await operatorPage(app);
      await operatorReady(win);
      await win.reload();
      await operatorReady(win);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await setUpScreen(win, 'Main Hall', 0);
      const show = await setUpPlaceholderShow(win, { video: true });
      const f = await makeFiles(win);
      const [wall = '', sound = '', video = ''] = await importAndGetIds(win, [f.wall, f.sound, f.video]);
      const more = await win.evaluate(
        async ({ wall, sound, look, words, flow }) => {
          const d = (globalThis as PageGlobals).drashti;
          const must = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
            if (!r.ok) throw new Error((r as unknown as { message: string }).message);
            return r as Extract<T, { ok: true }>;
          };
          const papers = must(await d.wallpapers.add([wall], null));
          must(await d.wallpapers.choose(papers.ids[0] ?? null));
          const long = must(await d.library.newFromWords('Placeholder Long Talk', words)).id;
          must(await d.playlists.create('Placeholder Evening', null, false));
          must(await d.playlists.create('Placeholder Youth', null, false));
          const list = must(await d.music.create('Placeholder music')).id ?? '';
          must((await d.flow.choose(flow)) ?? { ok: false, message: 'the Sabha flow was not read' });
          must(await d.videoInputs.add({ name: 'Placeholder camera', device: 'fake_device_0', fit: 'fit' }));
          must(await d.music.addTracks(list, [sound], null));
          for (const line of ['One', 'Two'])
            must(
              await d.lowerThirds.save(null, {
                lines: [`Placeholder ${line}`, 'નમૂના હોદ્દો', ''],
                look,
                where: 'both',
                animation: 'fade-quick',
              }),
            );
          return {
            long,
            music: list,
            timer: (await d.engine.snapshot()).state.timers[0]?.id ?? '',
            message: (await d.messages.list())[0]?.id ?? '',
            lowerThird: (await d.lowerThirds.list())[0]?.id ?? '',
          };
        },
        {
          wall,
          sound,
          flow: f.flow,
          look: DEFAULT_LOWER_THIRD_LOOK,
          words: Array.from(
            { length: 24 },
            (_, i) => `Placeholder point ${String(i + 1)}\nનમૂના ${String(i + 1)}`,
          ).join('\n\n'),
        },
      );
      await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).first().click();
      const child = new Child(
        app,
        win,
        userData,
        {
          welcome: show.welcomeId,
          kirtan: show.kirtanId,
          picture: show.pictureMediaId,
          video,
          sound,
          ...more,
        },
        start,
        'pro',
        { width: 0, height: 0 },
      );
      child.listen();
      await child.setMode(start.mode);
      await child.setColour(start.colour);
      await child.setSize(start.width, start.height);
      await child.newPlaces();
      if (start.windows) await child.openWindows();
      return child;
    } catch (error) {
      await app.close().catch(() => undefined);
      throw error;
    }
  }

  /** Looks at which an open menu lay over Next, Back, Oops, Black-out or Clear all. */
  underMenu = 0;
  /** How often the keyboard was nowhere beside an open dialog, and one Tab took it into that. */
  tabbedBack = 0;
  /** Looks at which the hall's screen had been given another job, and how many of them had it given back. */
  otherJob = 0;
  givenBack = 0;

  private fault(kind: string, said: string): void {
    this.faults.push({ kind, said });
  }

  private listen(): void {
    const on = (page: Page, late: boolean) => {
      const name = () =>
        page === this.win ? 'the window' : basename(new URL(page.url()).pathname) || 'a window';
      page.on('pageerror', (e) => {
        const said = () => {
          this.fault(`threw: ${plain(e.message)}`, `${name()} threw: ${e.stack ?? e.message}`);
        };
        // A window closed while it still fetches a part of itself is refused that part: nobody is there to miss it.
        if (page === this.win || !e.message.startsWith('Failed to fetch dynamically imported module')) said();
        else if (!page.isClosed())
          page.waitForEvent('close', { timeout: 2_000 }).then(
            () => undefined,
            () => {
              if (!page.isClosed()) said();
            },
          );
      });
      page.on('console', (m) => {
        if (m.type() !== 'error') return;
        this.fault(
          `said an error: ${plain(m.text())}`,
          `${name()} said an error: ${m.text().slice(0, 600)} (${m.location().url}:${String(m.location().lineNumber)})`,
        );
      });
      page.on('crash', () => {
        this.fault(`crashed: ${name()}`, `${name()} crashed`);
      });
      if (late) void page.emulateMedia({ reducedMotion: 'no-preference' }).catch(() => undefined);
    };
    for (const page of this.app.windows()) on(page, false);
    this.app.on('window', (page) => {
      on(page, true);
    });
    this.app.process().stderr?.on('data', (d: Buffer) => {
      const said = /a31-hard error box: .*/u.exec(d.toString())?.[0];
      if (said) this.fault(`Main: ${plain(said)}`, said);
    });
  }

  /** Main's log since last asked: what nothing caught, and a window or a process that went. */
  private readLog(): void {
    const log = join(this.userData, 'logs', 'drashti.log');
    const size = existsSync(log) ? statSync(log).size : 0;
    // A new day's file begins again (log.ts).
    if (size < this.logRead) this.logRead = 0;
    if (size === this.logRead) return;
    const more = Buffer.alloc(size - this.logRead);
    const file = openSync(log, 'r');
    readSync(file, more, 0, more.length, this.logRead);
    closeSync(file);
    this.logRead = size;
    for (const line of more.toString().split('\n'))
      if (
        /Uncaught exception|Unhandled promise rejection|Watchdog: .* (crashed|hung|gave-up|render-error)/iu.test(
          line,
        )
      )
        this.fault(`Main: ${plain(line.replace(/^\S+\s+\S+\s+/u, ''))}`, `Main's log: ${line.slice(0, 600)}`);
  }

  // ---- windows ---------------------------------------------------------------------------------------------------

  hall(): Page | null {
    return outputPages(this.app).find((p) => !p.isClosed()) ?? null;
  }
  page(where: Where | undefined): Page | null {
    if (where === undefined || where === 'main') return this.win;
    return this.app.windows().find((p) => !p.isClosed() && p.url().includes(`/${where}`)) ?? null;
  }
  /** The windows opened from the operator's that are open now. */
  others(): Where[] {
    return OTHERS.filter((w) => this.page(w) !== null);
  }
  engine() {
    return this.win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);
  }
  private dispatch(command: Record<string, unknown>) {
    return this.win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);
  }
  /** Everything a volunteer has saved, by its kind: what an Undo has to bring back as it was. */
  lib(): Promise<Library> {
    return this.win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const all = <T extends { id: string }>(list: readonly T[], of: (t: T) => object = (t) => t) =>
        Object.fromEntries(list.map((t) => [t.id, JSON.stringify(of(t))]));
      const { flow } = await d.flow.get();
      const { playlists: music } = await d.music.view();
      const out: Record<string, Record<string, string>> = {
        presentations: all(await d.library.listPresentations()),
        media: all(await d.library.listMedia(), (m) => ({ ...m, playCount: 0, lastPlayedAt: '' })),
        messages: all(await d.messages.list()),
        // As they were made: how far each has counted is the show's.
        timers: all((await d.engine.snapshot()).state.timers, (t) => [
          t.name,
          t.kind,
          t.durationMs,
          t.targetTime,
          t.allowsOverrun,
          t.look,
        ]),
        'lower thirds': all(await d.lowerThirds.list()),
        wallpapers: all((await d.wallpapers.view()).wallpapers, (w) => ({
          ...w,
          pictures: w.pictures.map((p) => p.mediaId),
        })),
        'Sabha flow': Object.fromEntries(
          (flow?.items ?? []).map((i) => [`${i.no} | ${i.cells.join(' | ')}`, '']),
        ),
        music: all(music, (m) => ({ ...m, tracks: m.tracks.length })),
      };
      for (const m of music) out[`sounds of ${m.id}`] = all(m.tracks);
      const lists = (await d.playlists.tree()).filter((n) => n.fromFolder !== true);
      out['playlists'] = all(lists);
      for (const n of lists)
        if (!n.isFolder && n.kind !== 'smart')
          out[`rows of ${n.id}`] = all(await d.playlists.items(n.id), (i) => ({
            ...i,
            durationMs: 0,
            playingMs: 0,
          }));
      return out;
    });
  }
  /** The windows a volunteer may leave open beside the show, all at once. */
  private async openWindows(): Promise<void> {
    await this.win.evaluate(async (id) => {
      const d = (globalThis as PageGlobals).drashti;
      await d.lowerThirds.studio({ id });
      for (const kind of ['messages', 'timers'] as const) await d.tools.open(kind, null);
    }, this.ids.lowerThird);
    // Simple Mode shuts the Lower Thirds window.
    const all = this.mode === 'simple' ? 2 : 3;
    if (!(await this.until(() => Promise.resolve(this.others().length >= all), 20_000)))
      throw new Error(`only ${this.others().join(', ')} opened`);
  }

  private async setMode(mode: 'pro' | 'simple'): Promise<void> {
    await this.win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
    await this.win.waitForFunction(
      (m) => (m === 'simple') === (document.querySelector('[data-testid="simple-leave"]') !== null),
      mode,
    );
    this.mode = mode;
  }
  private async setColour(id: string): Promise<void> {
    await this.win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id);
  }
  private async setSize(width: number, height: number): Promise<void> {
    this.size = { width, height };
    await sizeOperatorWindow(this.app, this.win, this.size);
  }
  /** Where the show's controls stand from here on: read once they have stopped. */
  private async newPlaces(): Promise<void> {
    let was = '';
    for (let i = 0; i < 40; i++) {
      const now = await look(this.win);
      const places = JSON.stringify(Object.entries(now.controls).map(([k, v]) => [k, v.place]));
      this.at = now.grid;
      if (places === was) {
        this.places = new Map(Object.entries(now.controls).map(([k, v]) => [k, v.place]));
        this.mode = now.mode;
        return;
      }
      was = places;
      await letTimePass(this.win, 80, 'the window settles');
    }
    this.fault('controls never settle', `the show's controls still moved after 3 s: ${was}`);
  }

  // ---- a step ----------------------------------------------------------------------------------------------------

  /** One step and all that must hold after it; the faults since the last step was told, those between the two too. */
  async step(s: Step): Promise<Fault[]> {
    const began = Date.now();
    const page = this.page(s.in);
    this.before = this.last ?? (await look(this.win));
    this.last = null;
    if (page) {
      try {
        if (takes(s)) {
          this.lookedAt = Date.now();
          this.library = await this.lib();
        }
        const did = await within(this.act(page, s), 45_000, `the step took over 45 s: ${say(s)}`);
        if (did === 'missed') this.missed += 1;
        else await this.check(s, page, did);
      } catch (error) {
        const text = String(error);
        // A window opened from the operator's may close under a step; the operator's own never.
        if (!(page !== this.win && /closed|Target|navigat/iu.test(text)))
          this.fault(
            `could not go on: ${plain(text)}`,
            `could not go on at ${say(s)}: ${text.slice(0, 600)}`,
          );
      }
    } else this.missed += 1;
    this.done += 1;
    const took = Date.now() - began - (s.then ?? 0);
    this.slowest = Math.max(this.slowest, took);
    this.readLog();
    const brought = this.faults.slice(this.told);
    this.told = this.faults.length;
    return brought;
  }

  /** The step done. 'keyboard' where the keyboard must be somewhere after it, if it was before. */
  private async act(page: Page, s: Step): Promise<'missed' | 'done' | 'keyboard' | 'new places'> {
    const { mouse, keyboard } = page;
    switch (s.do) {
      case 'press': {
        const f = await find(page, s.on);
        if (!f) return 'missed';
        const button = s.how === 'right' ? 'right' : 'left';
        const times = (s.how === 'double' ? 2 : 1) * (s.times ?? 1);
        await mouse.move(f.x, f.y);
        for (let n = 1; n <= times; n++) {
          await mouse.down({ button, clickCount: n });
          await mouse.up({ button, clickCount: n });
        }
        if (/divider|separator|resize|arrangement|layout/iu.test(`${f.id} ${f.name}`)) return 'new places';
        return f.focusable ? 'keyboard' : 'done';
      }
      case 'hold': {
        const f = await find(page, s.on);
        if (!f) return 'missed';
        await mouse.move(f.x, f.y);
        await mouse.down();
        await letTimePass(page, s.ms, 'the mouse held down');
        await mouse.up();
        return 'done';
      }
      case 'key':
        for (let n = 0; n < (s.times ?? 1); n++) await keyboard.press(s.key);
        // On the line between two columns the arrows move it, and the show's controls with it.
        return /separator|divider|column/iu.test(this.before?.focus ?? '') ? 'new places' : 'keyboard';
      case 'type':
        await keyboard.type(s.text);
        return 'keyboard';
      case 'choose': {
        const f = await find(page, s.on);
        if (!f) return 'missed';
        await page.evaluate(
          ({ x, y, at }) => {
            const el = document.elementFromPoint(x, y)?.closest('select');
            if (!el || el.options.length === 0) return;
            el.focus();
            el.selectedIndex = at % el.options.length;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          },
          { x: f.x, y: f.y, at: s.at },
        );
        return 'done';
      }
      case 'scroll': {
        const [w, h] = await page.evaluate(() => [innerWidth, innerHeight] as const);
        await mouse.move(s.x * w, s.y * h);
        await mouse.wheel(0, s.dy);
        return 'done';
      }
      case 'empty': {
        const [w, h] = await page.evaluate(() => [innerWidth, innerHeight] as const);
        const free = await page.evaluate(
          ({ x, y, what }) => document.elementFromPoint(x, y)?.closest(`${what}, [tabindex]`) === null,
          { x: s.x * w, y: s.y * h, what: PRESSABLE },
        );
        if (!free) return 'missed';
        await mouse.click(s.x * w, s.y * h);
        return 'done';
      }
      case 'drag':
        return this.drag(page, s);
      case 'files': {
        const f = await makeFiles(this.win);
        this.drops.push({ name: parse(f[s.kind]).name, at: Date.now() });
        await this.drop(page, f[s.kind]);
        return 'done';
      }
      case 'put':
        await this.put(s.what);
        return 'done';
      case 'timer':
        await this.timer(s);
        return 'done';
      case 'menu':
        await chooseMenuItem(this.app, s.id).catch(() => undefined);
        return s.id.startsWith('appearance') || s.id === 'switch-mode' ? 'new places' : 'done';
      case 'mode': {
        const on = page.locator('[data-testid="simple-mode-switch"], [data-testid="simple-leave"]').first();
        const box = await on.boundingBox();
        if (!box || this.before?.modal != null) return 'missed';
        await mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
        return 'new places';
      }
      case 'size':
        await this.setSize(s.width, s.height);
        return 'new places';
      case 'colour':
        await this.setColour(s.id);
        return 'new places';
      case 'reload': {
        this.quietReload = true;
        // Loaded again, the window has no change of its own to take back: Undo leaves the library as it is. The Lower
        // Thirds window is another one, and still takes back what was deleted there.
        if (this.removed && this.removed.where !== 'lower-thirds.html')
          this.removed = { ...this.removed, was: this.removed.now };
        await this.win.reload();
        await operatorReady(this.win);
        return 'new places';
      }
      case 'answers':
        return this.answers(s.which);
      case 'undo':
        return this.undo(s.twice === true);
      case 'put back':
        return this.putBack();
      case 'close all':
        return this.closeAll();
      case 'agree':
        await this.agree();
        return 'done';
      case 'rest':
        await this.rest();
        return 'new places';
    }
  }

  private async drag(
    page: Page,
    s: Extract<Step, { do: 'drag' }>,
  ): Promise<'missed' | 'done' | 'new places'> {
    const from = await find(page, s.on);
    if (!from) return 'missed';
    const [w, h] = await page.evaluate(() => [innerWidth, innerHeight] as const);
    const to = 'nth' in s.to ? await find(page, s.to) : { x: s.to.x * w, y: s.to.y * h };
    if (!to) return 'missed';
    const { mouse, keyboard } = page;
    await mouse.move(from.x, from.y);
    await mouse.down();
    const held = await within(
      (async () => {
        await mouse.move(from.x + 4, from.y + 4, { steps: 2 });
        await mouse.move(from.x + 12, from.y + 10, { steps: 2 });
        await mouse.move(to.x, to.y, { steps: 5 });
        if (s.end === 'escape') await keyboard.press('Escape');
        if (s.end === 'there and back') await mouse.move(from.x, from.y, { steps: 5 });
        return true;
      })(),
      // Chromium cancelled the drag as it started (its row changed under the hand): Playwright then waits for ever.
      6_000,
      '',
    ).catch(() => false);
    if (!held) await within(keyboard.press('Escape'), 2_000, '').catch(() => undefined);
    await within(mouse.up(), 6_000, 'the hand let go, and the window never heard it');
    return /divider|separator|resize/iu.test(`${from.id} ${from.name}`) ? 'new places' : 'done';
  }

  private async drop(page: Page, path: string): Promise<void> {
    await page.evaluate(() => {
      const input = document.createElement('input');
      input.type = 'file';
      input.id = 'a31-hard-files';
      input.style.display = 'none';
      document.body.append(input);
    });
    await page.setInputFiles('#a31-hard-files', path);
    await page.evaluate(() => {
      const input = document.getElementById('a31-hard-files') as HTMLInputElement;
      const dataTransfer = new DataTransfer();
      for (const file of input.files ?? []) dataTransfer.items.add(file);
      input.remove();
      const on = document.elementFromPoint(innerWidth / 2, innerHeight / 2) ?? document.body;
      for (const type of ['dragenter', 'dragover', 'drop'])
        on.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
    });
  }

  private async put(what: Put): Promise<void> {
    const { ids } = this;
    const media = (mediaId: string, media: 'image' | 'video') => ({
      type: 'setBackground',
      background: { kind: 'media', mediaId, media, fit: 'fill', loop: true },
    });
    const commands: Record<Put, Record<string, unknown>> = {
      slide: { type: 'goLive', presentationId: ids.kirtan, slideIndex: 0 },
      'long slide': { type: 'goLive', presentationId: ids.long, slideIndex: 11 },
      picture: media(ids.picture, 'image'),
      video: media(ids.video, 'video'),
      sound: {
        type: 'playAudio',
        audio: { id: 'a31-hard', title: 'Placeholder tone', mediaId: ids.sound, volume: 0.5, loop: false },
      },
      message: { type: 'showMessage', message: { id: 'a31-hard', text: 'Placeholder message to the hall' } },
      'message with a timer': {
        type: 'showMessage',
        message: {
          id: 'a31-hard-timer',
          text: 'Placeholder starts in',
          parts: [
            { kind: 'text', text: 'Placeholder starts in ' },
            { kind: 'timer', timerId: ids.timer },
          ],
        },
      },
      music: {},
      'lower third': {},
      'box of slides': { type: 'showPip', source: { kind: 'slides' } },
      'box of video': { type: 'showPip', source: { kind: 'media', mediaId: ids.video } },
      camera: {},
      wallpaper: { type: 'toggleWallpaper' },
      'black-out': { type: 'toggleBlackout' },
    };
    if (what === 'lower third')
      await this.win.evaluate(
        (id) => (globalThis as PageGlobals).drashti.lowerThirds.show(id),
        ids.lowerThird,
      );
    else if (what === 'music')
      await this.win.evaluate((id) => (globalThis as PageGlobals).drashti.music.play(id), ids.music);
    else if (what === 'camera')
      await this.win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const id = (await d.videoInputs.list()).inputs[0]?.id;
        if (id) await d.engine.dispatch({ type: 'toggleInput', inputId: id });
      });
    else await this.dispatch(commands[what]);
  }

  private async timer(s: Extract<Step, { do: 'timer' }>): Promise<void> {
    await this.win.evaluate(
      async ({ id, look, durationMs }) => {
        const d = (globalThis as PageGlobals).drashti;
        const known = (await d.engine.snapshot()).state.timers;
        // The child may have deleted it: whichever is left, or a new one.
        let timerId = known.some((t) => t.id === id) ? id : (known[0]?.id ?? '');
        const fields = {
          name: 'Placeholder hard timer',
          kind: 'countdown' as const,
          durationMs,
          targetTime: null,
          allowsOverrun: false,
          look,
        };
        if (timerId === '') {
          const made = await d.timers.create(fields);
          if (made.ok) timerId = made.id;
        } else await d.timers.update(timerId, fields);
        await d.engine.dispatch({ type: 'resetTimer', timerId });
        await d.engine.dispatch({ type: 'startTimer', timerId });
        await d.engine.dispatch({ type: 'showAudienceTimer', timerId });
      },
      {
        id: this.ids.timer,
        durationMs: s.seconds * 1000,
        look: {
          ...DEFAULT_TIMER_LOOK,
          place: s.place,
          atZero: s.atZero,
          ...(s.show === 'letters' ? {} : { digits: s.show }),
        },
      },
    );
  }

  // ---- what must hold --------------------------------------------------------------------------------------------

  private async check(s: Step, page: Page, did: 'done' | 'keyboard' | 'new places'): Promise<void> {
    if (did === 'new places') await this.newPlaces();
    if (s.then) await letTimePass(this.win, s.then, 'the child looks at it');
    let now = await look(this.win);
    // A menu the child opened may lie over a control while it is open (counted); shut, it must leave it free. Left open
    // two times in three, so that the presses that follow meet it.
    if (Object.values(now.controls).some((c) => c.menu)) {
      this.underMenu += 1;
      if (this.underMenu % 3 === 0) {
        await within(this.win.keyboard.press('Escape'), 6_000, 'Escape never came back');
        await letTimePass(this.win, 400, 'the menu goes');
        now = await look(this.win);
        for (const [name, c] of Object.entries(now.controls))
          if (c.menu)
            this.fault(
              `covered: ${name} by a menu Escape does not shut (${this.mode})`,
              `${name} is still covered by ${c.covered ?? ''} after Escape (${this.where()})`,
            );
      }
    }
    this.last = now;
    // The mode or the layout changed by a press of its own: other places from here on, once they stand.
    if (now.mode !== this.mode || now.grid !== this.at) await this.newPlaces();
    else this.standing(now);
    if (now.modal !== null && this.before?.modal == null) this.overNothing = this.before?.focus == null;
    if (did === 'keyboard' && page === this.win) await this.keyboard(s, now);
    if (page !== this.win && !page.isClosed()) {
      const failed = await page
        .evaluate(() => document.querySelector('[data-window-error]') !== null)
        .catch(() => false);
      if (failed) this.fault(`error screen: ${s.in ?? ''}`, `${s.in ?? ''} says it stopped working`);
    }
    if (this.quietReload) this.quietReload = false;
    if (takes(s)) await this.follow(s.in);
  }

  /** No error screen, the window whole, and Next, Back, Oops, Black-out and Clear all in their places and uncovered. */
  private standing(now: Look): void {
    if (now.error) this.fault(`error screen: ${now.error}`, now.error);
    if (now.empty) this.fault('the window is empty', 'nothing is drawn in the operator window');
    if (now.sideways > 0)
      this.fault('scrolls sideways', `the window scrolls sideways by ${String(now.sideways)} px`);
    for (const name of CONTROLS) {
      const is = now.controls[name];
      const was = this.places.get(name);
      if (!is) {
        if (was !== undefined) {
          this.fault(`gone: ${name} (${this.mode})`, `${name} is gone from ${was} (${this.where()})`);
          this.places.delete(name);
        }
        continue;
      }
      if (was !== undefined && was !== is.place)
        this.fault(
          `moved: ${name} (${this.mode})`,
          `${name} went from ${was} to ${is.place} (${this.where()})`,
        );
      this.places.set(name, is.place);
      if (is.covered && !is.menu && now.modal === null)
        this.fault(
          `covered: ${name} by ${plain(is.covered)} (${this.mode})`,
          `${name} is covered by ${is.covered} (${this.where()})`,
        );
    }
  }
  private where(): string {
    return `${this.mode} ${String(this.size.width)} × ${String(this.size.height)}`;
  }

  /** A dialog opened (a menu of the Mac's own) while nothing had the keyboard: closed, it gives it back to nothing. */
  private overNothing = false;

  /** The keyboard was somewhere, a press or a key took it from there, and now it is nowhere. */
  private async keyboard(s: Step, now: Look): Promise<void> {
    if (now.focus !== null) return;
    if (this.overNothing && this.before?.modal != null && now.modal === null) return;
    // Pressed many times, the first press closed what it was on and the last fell on bare ground.
    if (s.do === 'press' && now.ground) return;
    const had = this.before?.focus != null || now.focused > (this.before?.focused ?? 0);
    if (!had) return;
    for (let i = 0; i < 12; i++) {
      await letTimePass(this.win, 60, 'the window gives the keyboard back');
      if ((await look(this.win)).focus !== null) return;
    }
    // A control beside an open dialog went as it was pressed (Hide, with the Manual open): the next Tab must go into the
    // dialog, whose keys still answer.
    if (now.modal !== null) {
      await this.win.keyboard.press('Tab');
      if ((await look(this.win)).focus !== null) {
        this.tabbedBack += 1;
        return;
      }
    }
    const by = s.do === 'press' ? s.on.id : s.do === 'key' ? s.key : s.do;
    this.fault(
      `keyboard lost: ${by} (${this.mode})`,
      `the keyboard was on ${this.before?.focus ?? 'a control'} and is nowhere after ${say(s)} (${this.where()}${now.modal ? `, under ${now.modal}` : ''})`,
    );
  }

  /** What a press took out of the library, so that Undo can be asked for it. */
  private async follow(where: Where | undefined): Promise<void> {
    const was = this.library;
    const now = await this.lib();
    this.library = null;
    // The whole Sabha flow is asked about as it goes, and has no Undo: its PDF is chosen again.
    const flow = (all: typeof was) => Object.keys(all?.['Sabha flow'] ?? {}).length;
    if (flow(was) > 0 && flow(now) === 0) return;
    if (was && Object.keys(was).some((k) => Object.keys(was[k] ?? {}).some((id) => !(id in (now[k] ?? {})))))
      this.removed = { was, now, where, at: this.lookedAt, mode: this.mode };
  }
  /** `now` without what files dropped just before `was` was read brought in since: no Undo is asked to hold that up. */
  private withoutDropped({ was, at }: { was: Library; at: number }, now: Library): Library {
    const out: Library = { ...now };
    for (const { name } of this.drops.filter((d) => at - d.at < 10_000))
      for (const [k, all] of Object.entries(out)) {
        if (k !== 'media' && k !== 'presentations' && !k.startsWith('rows of ')) continue;
        const come = Object.keys(all).find((id) => !(id in (was[k] ?? {})) && all[id]?.includes(name));
        if (come === undefined) continue;
        out[k] = Object.fromEntries(Object.entries(all).filter(([id]) => id !== come));
        const list = k.replace('rows of ', '');
        const node = out['playlists']?.[list];
        if (node === undefined) continue;
        const kept = JSON.parse(node) as { itemCount: number };
        const counted = JSON.stringify({ ...kept, itemCount: kept.itemCount - 1 });
        out['playlists'] = { ...out['playlists'], [list]: counted };
      }
    return out;
  }
  /** Whether a dialog was open before the step just done. */
  get under(): boolean {
    return this.before?.modal != null;
  }
  /** Whether the step just done took something away. */
  get tookAway(): boolean {
    return this.removed !== null;
  }

  /** Asked right after a removal, Undo makes the library what it was: all of it, in its order, and nothing else goes. */
  private async undo(twice: boolean): Promise<'missed' | 'done'> {
    const gone = this.removed;
    const typing = this.before?.typing === true;
    this.removed = null;
    // Something else has changed since: Undo is for that now. And what Pro Mode took out is Pro Mode's to bring back
    // (library/undo/undo.ts): after a rest's change to Simple Mode, its line offers Simple's own last change.
    const same =
      gone !== null &&
      (gone.mode === 'simple' || this.mode === 'pro') &&
      JSON.stringify(await this.lib()) === JSON.stringify(gone.now);
    // The Lower Thirds window takes back what was deleted there by an Undo of its own, in either mode.
    const studio = gone?.where === 'lower-thirds.html' ? this.page('lower-thirds.html') : null;
    const line = this.win.getByTestId('undo-removal').getByRole('button', { name: 'Undo' });
    if (gone && studio) {
      const back = studio.getByTestId('studio-undo');
      if (!(await back.isVisible())) {
        if (same)
          this.fault('no Undo offered: lower-thirds.html', 'one was deleted there, and no Undo is seen');
        return 'done';
      }
      await (twice ? back.dblclick({ timeout: 3_000 }) : back.click({ timeout: 3_000 }));
    } else if (gone && twice && this.before?.modal == null && (await line.isVisible())) {
      await line.dblclick({ timeout: 3_000 });
    } else {
      await chooseMenuItem(this.app, 'undo');
      // In a field Undo undoes the typing; and Simple Mode's is the show's own.
      if (typing || this.mode === 'simple') return gone ? 'missed' : 'done';
    }
    if (!gone || !same) return gone ? 'missed' : 'done';
    let left: string[] = [];
    for (let i = 0; i < 25; i++) {
      const now = this.withoutDropped(gone, await this.lib());
      left = [...new Set([...Object.keys(gone.was), ...Object.keys(now)])].filter(
        (k) => JSON.stringify(gone.was[k]) !== JSON.stringify(now[k]),
      );
      if (left.length === 0) return 'done';
      if (i === 24) left = left.map((k) => `${k}: ${unlike(gone.was[k], now[k])}`);
      else await letTimePass(this.win, 120, 'Undo brings it back');
    }
    const kinds = [...new Set(left.map((k) => k.replace(/:.*| of .*/gsu, '')))].join(', ');
    this.fault(
      `${twice ? 'a double click on Undo' : 'Undo'}: ${kinds} not as before`,
      `after ${twice ? 'a double click on Undo' : 'Undo'} the library is not what it was: ${left.join('; ')}`,
    );
    return 'done';
  }

  /** Clear all, then Put it back (Simple Mode: Undo): the same slide and picture stand again. */
  private async putBack(): Promise<'missed' | 'done'> {
    if (this.before?.modal != null || this.before?.practising === true) return 'missed';
    const up = async () => {
      const { layers } = await this.engine();
      return `${layers.slide ? `${layers.slide.presentationId}/${String(layers.slide.slideIndex)}` : '-'} ${layers.background?.kind === 'media' ? layers.background.mediaId : (layers.background?.kind ?? '-')} ${String(layers.messages.length)}`;
    };
    const was = await up();
    if (was === '- - 0') return 'missed';
    const clear = this.win.locator(CONTROL_AT['clear all']).first();
    if (!(await clear.isEnabled())) return 'missed';
    await clear.click({ timeout: 3_000 });
    if (!(await this.until(async () => (await up()) === '- - 0', 2_000))) {
      this.fault('does not answer: clear all', `Clear all left up: ${await up()}`);
      return 'done';
    }
    if (this.mode === 'simple') await chooseMenuItem(this.app, 'undo');
    else await clear.click({ timeout: 3_000 });
    if (!(await this.until(async () => (await up()) === was, 3_000)))
      this.fault(
        `Put it back lost something (${this.mode})`,
        `was ${was}, and after Put it back ${await up()}`,
      );
    return 'done';
  }

  private async until(is: () => Promise<boolean>, ms: number): Promise<boolean> {
    const end = Date.now() + ms;
    for (;;) {
      if (await is()) return true;
      if (Date.now() >= end) return false;
      await letTimePass(this.win, 60, 'the window answers');
    }
  }

  /** The control pressed as an operator does: the show changes by it, soon. */
  private async answers(which: Control): Promise<'missed' | 'done'> {
    if (this.before?.modal != null || this.before?.practising === true) return 'missed';
    const is = this.before?.controls[which];
    // In a window too low for it, Simple's LIVE goes with its column: scrolled away, its place is not where it is.
    if (!is || is.off || is.covered || is.scrolled) return 'missed';
    const read = async () => {
      const s = await this.engine();
      return {
        black: s.blackout,
        next: s.next !== null || s.cue !== null,
        // All that Oops puts back, whole: a box swapped or moved is a change too.
        up: JSON.stringify([
          s.live,
          s.layers,
          s.blackout,
          s.wallpaper,
          s.canPutBack,
          s.translationHidden,
          s.chosenWallpaper,
        ]),
      };
    };
    const was = await read();
    const [x = 0, y = 0, w = 0, h = 0] = is.place.split(/[ ,×]/u).map(Number);
    await this.win.mouse.click(x + w / 2, y + h / 2);
    const right = async () => {
      const now = await read();
      if (which === 'black-out') return now.black !== was.black;
      if (which === 'next') return !was.next || now.up !== was.up;
      if (which === 'back') return true;
      return now.up !== was.up;
    };
    if (!(await this.until(right, 2_500)))
      this.fault(
        `does not answer: ${which} (${this.mode})`,
        `${which} was pressed at ${is.place}, and nothing changed in 2.5 s: ${was.up}`,
      );
    return 'done';
  }

  /** Every dialog and menu can be closed: by Escape, else by a button of its own that says so. */
  private async closeAll(): Promise<'done' | 'keyboard' | 'new places'> {
    let now = await look(this.win);
    for (let i = 0; i < 10 && (now.modal !== null || now.menus > 0); i++) {
      await this.win.keyboard.press('Escape');
      await letTimePass(this.win, 200, 'it closes');
      now = await look(this.win);
    }
    for (let i = 0; i < 4 && now.modal !== null; i++) {
      const pressed = await this.win.evaluate(() => {
        const top = [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].at(-1);
        const buttons = [...(top?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
        const says = (what: RegExp) =>
          buttons.find((b) => what.test(`${b.getAttribute('aria-label') ?? ''} ${b.textContent}`));
        // Asked about changes not kept, the way out is to let them go: "Keep editing" only leads back.
        const way =
          says(/discard|don.t save|throw (?:them |it )?away|without saving/iu) ??
          says(/close|cancel|done|not now|no,|^ ?no$|keep|got it|ok|leave/iu);
        way?.click();
        return way !== undefined;
      });
      if (!pressed) break;
      await letTimePass(this.win, 300, 'it closes');
      now = await look(this.win);
    }
    if (now.modal !== null)
      this.fault(
        `cannot be closed: ${plain(now.modal)}`,
        `${now.modal} stays after Escape and its own buttons`,
      );
    return 'keyboard';
  }

  /**
   * The hall's page, the screen of the audience's picture, which is what LIVE shows. A child that finds Screens can give
   * its group another job: a stage screen's, or a key and fill pair's, which draws no background and no wallpaper by
   * design. It has the audience's picture back then, and is held against LIVE as ever. Simple Mode has no such choice:
   * there it waits for Pro Mode, at the latest for the next rest.
   */
  private async audienceHall(): Promise<Page | null> {
    const find = async (): Promise<Page | null> => {
      for (const p of outputPages(this.app).filter((o) => !o.isClosed())) {
        const root = p.getByTestId('output-root');
        const job = await root.getAttribute('data-role', { timeout: 1_000 }).catch(() => null);
        if ((job ?? 'audience') === 'audience') return p;
      }
      return null;
    };
    let hall = await find();
    if (hall || !this.hall()) return hall;
    this.otherJob += 1;
    if (this.mode === 'simple') return null;
    await this.win.evaluate(async () => {
      const { screens } = (globalThis as PageGlobals).drashti;
      for (const g of (await screens.get()).groups)
        if (g.screens.length > 0) await screens.setGroupRole(g.id, 'audience');
    });
    if (await this.until(async () => (hall = await find()) !== null, 6_000)) this.givenBack += 1;
    else
      this.fault(
        'no audience picture',
        'the hall’s screen was given the audience’s picture back and never took it',
      );
    return hall;
  }

  /** What the hall's page says of itself, for a find: the last change it was told of, the last it drew, and Main's own. */
  private async hallSays(hall: Page): Promise<string> {
    const { rev } = await this.win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
    const says = await hall
      .evaluate(() => {
        const g = globalThis as Watched & OutputGlobals;
        const heard = g.a31Hall?.heard;
        const drew = g.drashtiPaintLog?.at(-1);
        const told = heard
          ? `${String(heard.rev)}, ${(performance.now() - heard.at).toFixed(0)} ms ago`
          : 'nothing yet';
        return `told of ${told}; drew ${drew ? `${String(drew.rev)}, ${String(Date.now() - drew.wallAt)} ms ago` : 'nothing yet'}`;
      })
      .catch(() => 'gone');
    return `the hall’s page (one of ${String(outputPages(this.app).length)}): ${says}; Main is at ${String(rev)}`;
  }

  /** The engine, LIVE and the hall say the same, within the time a slow movement takes; and the hall was never blank. */
  async agree(): Promise<void> {
    if (this.before?.practising === true) return;
    const hall = await this.audienceHall();
    if (!hall) return;
    await watchHall(hall).catch(() => undefined);
    let last = '';
    const same = await this.until(async () => {
      last = await this.differ(hall);
      return last === '';
    }, 6_000);
    if (!same)
      this.fault(
        `LIVE, hall and engine: ${last.split(':')[0] ?? ''}`,
        `not the same after 6 s: ${last} (${await this.hallSays(hall)})`,
      );
    else {
      const px = await this.pixels(hall);
      if (px) this.fault(`pixels: ${px.split(':')[0] ?? ''}`, px);
    }
    const spans = await hall
      .evaluate(() => {
        const w = (globalThis as Watched).a31Hall;
        if (!w) return [];
        const open =
          w.since === null
            ? []
            : [
                {
                  from: Math.round(w.since),
                  ms: Math.round(performance.now() - w.since),
                  frames: w.frames,
                  was: w.was,
                },
              ];
        return [...w.spans.splice(0), ...open];
      })
      .catch(() => []);
    // A window with no chosen wallpaper is black with nothing up, and says so itself.
    const blank = spans.filter((b) => b.ms > 400 && !b.was.startsWith('nothing-up=black'));
    if (blank.length > 0 && !(await this.saysNothingUp()))
      this.fault(
        'the hall was blank',
        `the hall had nothing drawn for ${blank.map((b) => `${String(b.ms)} ms (${String(b.frames)} frames; ${b.was})`).join(', ')}`,
      );
  }
  private async saysNothingUp(): Promise<boolean> {
    const s = await this.engine();
    return s.chosenWallpaper == null;
  }

  /** What LIVE, the hall and the engine do not agree on; '' where they do. */
  private async differ(hall: Page): Promise<string> {
    if (hall.isClosed()) return '';
    const [live, there, s] = await Promise.all([
      sceneOf(this.win, '[data-testid="live-preview"]'),
      sceneOf(hall, '[data-testid="output-root"]').catch(() => undefined),
      this.engine(),
    ]);
    if (there === undefined) return '';
    if (!live) return (await look(this.win)).modal === null ? 'LIVE has no picture: ' : '';
    if (!there) return 'the hall has no picture: ';
    for (const part of Object.keys(live) as (keyof Scene)[])
      if (live[part] !== there[part])
        return `LIVE and the hall differ in ${part}: LIVE “${String(live[part])}”, the hall “${String(there[part])}”`;
    const { layers } = s;
    const cover = s.blackout ? 'black-out' : s.wallpaper ? 'wallpaper' : 'none';
    if (there.cover !== cover)
      return `the hall's cover is not the engine's: the hall ${there.cover}, the engine ${cover}`;
    if (cover !== 'none') return '';
    if (
      (there.slide !== '') !== (layers.slide !== null) &&
      layers.slide?.slide.elements.some((e) => e.kind === 'text') !== false
    )
      return `the hall's slide is not the engine's: the hall “${there.slide}”, the engine ${layers.slide ? `${layers.slide.presentationId} ${String(layers.slide.slideIndex)}` : 'none'}`;
    // A box of the slides stands only while a slide is up (Scene.tsx boxHere).
    const box = layers.pip !== null && (layers.pip.source.kind !== 'slides' || layers.slide !== null);
    if ((there.pip !== '') !== box) return `the hall's box is not the engine's: “${there.pip}”`;
    if (there.lowerThird !== (layers.lowerThird !== null))
      return `the hall's lower third is not the engine's: ${String(there.lowerThird)}`;
    if (
      layers.background?.kind === 'media' &&
      !there.background.includes(layers.background.mediaId) &&
      layers.pip === null
    )
      return `the hall's picture is not the engine's: “${there.background}”, the engine ${layers.background.mediaId}`;
    return '';
  }

  /** LIVE and the hall as last seen apart, for the one who looks into it. */
  pictures: { live: Buffer; hall: Buffer } | null = null;
  /** How many of LIVE's 24 × 14 parts the last look held against the hall's. */
  compared = 0;
  /** Whether it found only a little too much between them, and no part far off: what a small LIVE's thicker lines give. */
  private nearly = false;

  /**
   * The two pictures held against each other (looks); where they are a little apart all over, once more with the hall's
   * page drawn as small as LIVE is, its window as it was. No line of a timer is thinner than a pixel, so a small LIVE is
   * lighter than a large hall (the crystal's, by 12 to 16 of 255 on average); at one size they are one drawing. More than
   * that counts as it is seen: a hall that drew nothing may well draw again once its size changes.
   */
  private async pixels(hall: Page): Promise<string> {
    const said = await this.looks(hall);
    const kept = this.pictures;
    const live = await this.win.evaluate(() => {
      const r = document
        .querySelector('[data-testid="live-preview"] [data-testid="scene"]')
        ?.getBoundingClientRect();
      return r ? { width: Math.round(r.width), height: Math.round(r.height), ratio: devicePixelRatio } : null;
    });
    if (!said.includes('do not look alike') || !this.nearly || !live || hall.isClosed()) return said;
    const cdp = await this.app.context().newCDPSession(hall);
    try {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: live.width,
        height: live.height,
        deviceScaleFactor: live.ratio,
        mobile: false,
      });
      await letTimePass(this.win, 1500, 'a timer looks at its own size once a second');
      if ((await this.looks(hall)) === '') return '';
      this.pictures = kept;
      return `${said}, and as far with the hall as small as LIVE`;
    } finally {
      await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => undefined);
      await cdp.detach().catch(() => undefined);
    }
  }

  /**
   * The two pictures themselves, 24 × 14 parts of each: no part far lighter or darker in one than in the other, and
   * the hall not one black where LIVE is not. Three looks, as a video or an animated timer moves on between them. The two
   * are taken a moment apart: where that moment alone tells them apart (one has a clock's 7 and the other its 6, and a
   * second pair shows the same parts changed) the look is taken again, up to six times; the parts that stand still, and
   * all of them after that, count as ever.
   * What a question asked before the show began has over LIVE is no part of LIVE's picture: the parts under it, and those
   * beside them for its shadow, are left out, and all the others looked at. Anything else over LIVE is a find of its own.
   */
  private async looks(hall: Page): Promise<string> {
    let worst = '';
    let changing = 0;
    for (let tries = 0; tries < 3; tries++) {
      const at = await this.win.evaluate(() => {
        const live = document.querySelector('[data-testid="live-preview"]');
        const r = live?.querySelector('[data-testid="scene"]')?.getBoundingClientRect();
        if (!r || r.width < 40 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth)
          return null;
        const drawn = (el: Element): boolean => {
          if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
          const s = getComputedStyle(el);
          return (
            s.backgroundImage !== 'none' ||
            !/^transparent$|[,/] ?0\)$/u.test(s.backgroundColor) ||
            el.matches('img, canvas, video, svg *') ||
            [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
          );
        };
        // A tip lets the pointer through, and is found like all else for this one look.
        const all = document.createElement('style');
        all.textContent = '* { pointer-events: auto !important; }';
        document.head.append(all);
        const over = new Set<number>();
        let covering: string | undefined;
        const question = document.querySelector('[aria-modal="true"]') !== null;
        for (let y = r.top + 1; y < r.bottom; y += 4)
          for (let x = r.left + 1; x < r.right; x += 4) {
            const stack = document.elementsFromPoint(x, y);
            const first = stack.findIndex((el) => live?.contains(el) === true);
            if (first >= 0 && !stack.slice(0, first).some(drawn)) continue;
            // A question may lie over LIVE, and LIVE's own frame does; nothing else ever may.
            const lies = stack
              .slice(0, Math.max(0, first))
              .find((el) => drawn(el) && !question && live?.parentElement?.contains(el) !== true);
            if (lies) {
              const part = lies.closest('[role], [data-testid]') ?? lies;
              // One with no name of its own is said with all it carries, and what it hangs on.
              const whole = (el: Element) => el.outerHTML.slice(0, 160).split('>')[0] ?? '';
              const what =
                part.getAttribute('data-testid') ??
                part.getAttribute('role') ??
                `${whole(part)}> in ${part.parentElement ? whole(part.parentElement) : 'nothing'}>`;
              covering ??= `${what} “${lies.textContent.trim().slice(0, 40)}”`;
            }
            const col = Math.floor(((x - r.left) / r.width) * 24);
            const row = Math.floor(((y - r.top) / r.height) * 14);
            for (const down of [-1, 0, 1])
              for (const along of [-1, 0, 1])
                if (col + along >= 0 && col + along < 24) over.add((row + down) * 24 + col + along);
          }
        all.remove();
        return { x: r.x, y: r.y, width: r.width, height: r.height, over: [...over], covering };
      });
      if (!at || hall.isClosed()) return '';
      // Identify's card stands over the hall for a few seconds, as asked, and never in LIVE.
      if ((await hall.getByTestId('identify-name').count()) > 0) return '';
      const pair = () =>
        Promise.all([
          this.win.screenshot({
            clip: { x: at.x, y: at.y, width: at.width, height: at.height },
            scale: 'css',
            animations: 'allow',
          }),
          hall
            .locator('[data-testid="output-root"] [data-testid="scene"]')
            .screenshot({ scale: 'css', animations: 'allow', timeout: 4_000 })
            .catch(() => null),
        ]);
      const [a, b] = await pair();
      if (!b) return '';
      if (at.covering) {
        this.pictures = { live: a, hall: b };
        worst = `something lies over LIVE: ${at.covering}`;
        await letTimePass(this.win, 700, 'what was on its way out has gone');
        continue;
      }
      const live = parts(a);
      const there = parts(b);
      const apart = (but: readonly number[]) => {
        const far = live.flatMap((v, i) => (but.includes(i) ? [] : [Math.abs(v - (there[i] ?? 0))]));
        const most = Math.max(0, ...far);
        const mean = far.reduce((sum, v) => sum + v, 0) / Math.max(1, far.length);
        return { compared: far.length, most, mean, alike: mean < 14 && most < 110 };
      };
      const { compared, most, mean, alike } = apart(at.over);
      this.compared = compared;
      if (alike) return '';
      this.nearly = false;
      if (changing < 6) {
        const [a2, b2] = await pair();
        if (!b2) return '';
        const [liveNext, thereNext] = [parts(a2), parts(b2)];
        const changed = live.flatMap((v, i) =>
          Math.max(Math.abs(v - (liveNext[i] ?? 0)), Math.abs((there[i] ?? 0) - (thereNext[i] ?? 0))) >= 24
            ? [i]
            : [],
        );
        const still = apart([...at.over, ...changed]);
        this.nearly = still.mean < 18 && still.most < 110;
        if (still.alike) {
          changing += 1;
          tries -= 1;
          await letTimePass(this.win, 300, 'what was changing has come to rest');
          if ((await this.differ(hall)) !== '') return '';
          continue;
        }
      }
      this.pictures = { live: a, hall: b };
      worst = `LIVE and the hall do not look alike: ${mean.toFixed(0)} of 255 apart on average, ${most.toFixed(0)} in one part`;
      await letTimePass(this.win, 700, 'both have drawn the same moment');
      if ((await this.differ(hall)) !== '') return '';
    }
    return worst;
  }

  // ---- nothing left behind ----------------------------------------------------------------------------------------

  /** How long the rests waited for LIVE's own warm-up: no part of the walk's time (ms). */
  waited = 0;

  /** Everything put away and still: what is left in the window and the hall, counted. */
  async rest(): Promise<Record<string, number>> {
    const { start } = this;
    await this.closeAll();
    for (const where of this.others())
      await this.page(where)
        ?.close()
        .catch(() => undefined);
    await this.setMode('pro');
    await this.dispatch({ type: 'clearAll' });
    await this.dispatch({ type: 'dropPutBack' });
    await this.dispatch({ type: 'setBlackout', on: false });
    await this.dispatch({ type: 'setWallpaper', on: false });
    if (!this.hall()) await setUpScreen(this.win, 'Main Hall', 0).catch(() => undefined);
    await this.audienceHall();
    await this.win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const papers = await d.wallpapers.view();
      if ((await d.engine.snapshot()).state.chosenWallpaper == null)
        await d.wallpapers.choose(papers.wallpapers[0]?.id ?? null);
    });
    await this.setColour(start.colour);
    await this.setSize(1280, 720);
    // The last press is kept until the next (Drashti's button, Chromium's right-click and chosen words), with all of the
    // window it was in, which may have gone. One each and never more: LIVE's own word here, as at every other rest.
    const word = await this.win.evaluate(() => {
      const r = document.getElementById('live-preview-title')?.getBoundingClientRect();
      return r ? { x: r.x + Math.min(30, r.width / 2), y: r.y + r.height / 2 } : { x: 1, y: 1 };
    });
    await this.win.mouse.click(word.x, word.y);
    await this.win.evaluate(() => {
      const live = document.getElementById('live-preview-title');
      if (live) getSelection()?.selectAllChildren(live);
    });
    await this.win.mouse.click(word.x, word.y, { button: 'right' });
    await this.win.evaluate(() => getSelection()?.removeAllRanges());
    await letTimePass(this.win, 3_000, 'every movement and every answer has ended');
    const count = async (page: Page, name: string): Promise<Record<string, number>> => {
      let cdp = this.cdp.get(page);
      if (!cdp) {
        cdp = await page.context().newCDPSession(page);
        this.cdp.set(page, cdp);
      }
      // What ends by itself is not left behind: a window in its first minute has work that waits for ten seconds with no
      // press (render/warm-up/hands-off.ts), once for each time LIVE came.
      const waiting = () => page.evaluate(() => (globalThis as Watched).a31Hard?.timeouts.size ?? 0);
      await this.until(async () => (await waiting()) <= 4, 12_000);
      // Nor is LIVE's own warm-up, beside the show since alpha.33: it goes on only once nobody has pressed for five seconds,
      // so a walk's lasted from rest to rest, with some 550 listeners in its four places. Over, it leaves none of them.
      if (page === this.win) {
        const began = Date.now();
        await this.until(async () => !(await page.evaluate(warmsLive)), 120_000);
        this.waited += Date.now() - began;
      }
      await cdp.send('HeapProfiler.collectGarbage');
      const dom = await cdp.send('Memory.getDOMCounters');
      const heap = await cdp.send('Runtime.getHeapUsage');
      const own = await page.evaluate(async () => {
        const w = (globalThis as Watched).a31Hard;
        const from = w?.frames ?? 0;
        const began = performance.now();
        while (performance.now() - began < 500)
          await new Promise((r) => (w?.frame ?? requestAnimationFrame)(r));
        let shown = 1;
        for (const all = document.createTreeWalker(document); all.nextNode();) shown += 1;
        // Each kind of interval by itself too, so that a find says whose they are.
        const kinds: Record<string, number> = {};
        for (const which of w?.intervals.values() ?? [])
          kinds[`interval of ${which}`] = (kinds[`interval of ${which}`] ?? 0) + 1;
        return {
          shown,
          elements: document.querySelectorAll('*').length,
          bodies: document.body.childElementCount,
          moving: document
            .getAnimations()
            .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity)
            .length,
          loops: document.getAnimations().filter((a) => a.playState === 'running').length,
          intervals: w?.intervals.size ?? 0,
          ...kinds,
          timeouts: w?.timeouts.size ?? 0,
          frames: (w?.frames ?? 0) - from,
        };
      });
      const { shown, ...rest } = own;
      return Object.fromEntries(
        Object.entries({
          ...rest,
          nodes: dom.nodes,
          // Taken out of the page and still held by something: whatever is open, a window at rest has few.
          gone: dom.nodes - shown,
          listeners: dom.jsEventListeners,
          'heap MB': Math.round(heap.usedSize / 1e6),
        }).map(([k, v]) => [`${name} ${k}`, v]),
      );
    };
    const hall = this.hall();
    const windows = await this.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
    const out = {
      windows,
      ...(await count(this.win, 'window')),
      ...(hall ? await count(hall, 'hall') : {}),
    };
    // Counted in one mode and at one size, so that one rest can be held against another; then on in the walk's own.
    await this.setMode(start.mode);
    await this.setSize(start.width, start.height);
    await this.newPlaces();
    if (start.windows) await this.openWindows();
    this.last = null;
    return out;
  }

  async close(): Promise<void> {
    // A box asking about changes not kept would hold the quit: this Drashti has nothing to keep.
    await within(this.app.close(), 60_000, 'Drashti did not quit in a minute');
  }
}

/** The most that one part of a picture is lighter or darker than the same part of another, of 255. */
export function apart(one: Buffer, other: Buffer): number {
  const [a, b] = [parts(one), parts(other)];
  return Math.max(...a.map((light, i) => Math.abs(light - (b[i] ?? 0))));
}

/** The mean light of each of 24 × 14 parts of a picture, 0 to 255. */
function parts(png: Buffer): number[] {
  const { width, height, rgba } = decodePng(png);
  const out: number[] = [];
  for (let row = 0; row < 14; row++)
    for (let col = 0; col < 24; col++) {
      const [x0, x1] = [Math.floor((col * width) / 24), Math.floor(((col + 1) * width) / 24)];
      const [y0, y1] = [Math.floor((row * height) / 14), Math.floor(((row + 1) * height) / 14)];
      let sum = 0;
      let n = 0;
      for (let y = y0; y < y1; y += 2)
        for (let x = x0; x < x1; x += 2) {
          const i = (y * width + x) * 4;
          sum += 0.299 * (rgba[i] ?? 0) + 0.587 * (rgba[i + 1] ?? 0) + 0.114 * (rgba[i + 2] ?? 0);
          n += 1;
        }
      out.push(n > 0 ? sum / n : 0);
    }
  return out;
}

async function within<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(what));
    }, ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** A fault's words without what changes from one time to the next: ids, numbers and places. */
export const plain = (text: string): string =>
  text
    .split('\n')[0]
    ?.replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/giu, '<id>')
    .replace(/(https?|drashti|media|file):\/\/\S+/giu, '<address>')
    .replace(/\d+/gu, '0')
    .slice(0, 110) ?? '';

/** A step in a few words. */
export function say(s: Step): string {
  const on =
    'on' in s ? ` ${s.on.id} "${s.on.name.slice(0, 40)}"${s.on.nth > 0 ? ` #${String(s.on.nth)}` : ''}` : '';
  const more =
    s.do === 'press'
      ? `${s.how}${s.times ? ` × ${String(s.times)}` : ''}`
      : s.do === 'key'
        ? `${s.key}${s.times ? ` × ${String(s.times)}` : ''}`
        : s.do === 'put'
          ? s.what
          : s.do === 'timer'
            ? `${s.show} ${String(s.seconds)} s ${s.place} ${s.atZero}`
            : s.do === 'menu' || s.do === 'colour'
              ? s.id
              : s.do === 'answers'
                ? s.which
                : s.do === 'size'
                  ? `${String(s.width)} × ${String(s.height)}`
                  : s.do === 'drag'
                    ? `to ${'nth' in s.to ? s.to.id : `${s.to.x.toFixed(2)},${s.to.y.toFixed(2)}`}, ${s.end}`
                    : s.do === 'files'
                      ? s.kind
                      : s.do === 'undo' && s.twice
                        ? 'double'
                        : '';
  return `${s.do}${on} ${more}${s.in && s.in !== 'main' ? ` in ${s.in}` : ''}${s.then ? ` (${String(s.then)} ms)` : ''}`;
}

/** The first thing that is not as it was, in words. */
function unlike(was: Record<string, string> = {}, now: Record<string, string> = {}): string {
  const lost = Object.keys(was).filter((id) => !(id in now));
  const more = Object.keys(now).filter((id) => !(id in was));
  if (lost.length + more.length > 0) return `${String(lost.length)} missing, ${String(more.length)} too many`;
  const other = Object.keys(was).find((id) => was[id] !== now[id]);
  return other === undefined ? 'in another order' : `${was[other] ?? ''} is now ${now[other] ?? ''}`;
}

// ---- done again, and made short ---------------------------------------------------------------------------------

/** These steps in a new Drashti: the fault of this kind they bring, or null. Stops at the first. */
export async function again(start: Start, steps: readonly Step[], kind?: string): Promise<Fault[]> {
  const child = await Child.start(start);
  try {
    for (const s of steps) {
      const brought = await child.step(s);
      if (brought.length > 0 && (kind === undefined || brought.some((f) => f.kind === kind))) return brought;
    }
    await letTimePass(child.win, 700, 'what the last step brought is said');
    return child.faults.filter((f) => kind === undefined || f.kind === kind);
  } finally {
    await child.close().catch(() => undefined);
  }
}

/**
 * The shortest list of steps this can find that still brings the fault, each tried in a new Drashti: first the last few
 * before it, then more; then, of those, parts left out, ever smaller, for as long as there is time. Null: it did not
 * come again (chance of time, or something from long before).
 */
export async function shorten(
  start: Start,
  steps: readonly Step[],
  kind: string,
  until: number,
  tell: (line: string) => void,
): Promise<Step[] | null> {
  const brings = async (list: readonly Step[]) =>
    (await again(start, list, kind).catch(() => [])).some((f) => f.kind === kind);
  let from: Step[] | null = null;
  for (const n of [4, 12, 40, 120, 400]) {
    if (Date.now() > until) {
      tell(`no time to try the last ${String(Math.min(n, steps.length))} steps`);
      return null;
    }
    const last = steps.slice(-n);
    // Twice, as a race may not come each time.
    if ((await brings(last)) || (await brings(last))) {
      from = last;
      break;
    }
    if (last.length === steps.length) break;
  }
  if (!from) return null;
  let short: Step[] = from;
  tell(`comes again from the last ${String(short.length)} steps`);
  let size = Math.ceil(short.length / 2);
  while (Date.now() < until) {
    let less = false;
    for (let i = 0; i < short.length && Date.now() < until;) {
      const without: Step[] = [...short.slice(0, i), ...short.slice(i + size)];
      if (without.length > 0 && without.length < short.length && (await brings(without))) {
        short = without;
        less = true;
        tell(`${String(short.length)} steps`);
      } else i += size;
    }
    if (size === 1 && !less) break;
    size = Math.max(1, Math.floor(size / 2));
  }
  // Then each step as plain as it can be: once, and without a wait.
  for (let i = 0; i < short.length; i++)
    for (const less of ['times', 'then']) {
      if (Date.now() > until || !(less in (short[i] ?? {}))) continue;
      const plainer: Step[] = short.map((step, at) =>
        at === i
          ? (Object.fromEntries(Object.entries(step).filter(([k]) => k !== less)) as unknown as Step)
          : step,
      );
      if (await brings(plainer)) short = plainer;
    }
  return short;
}
