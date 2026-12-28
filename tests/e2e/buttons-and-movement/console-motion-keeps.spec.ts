import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import { NETWORK_ENV } from '../helpers/shows/devices';
import {
  chooseMenuItem,
  importAndGetIds,
  openLibrary,
  sizeSlideEditor,
  slideEditorWindow,
  type PageGlobals,
} from '../helpers/helpers';
import {
  MOTION_RUNS,
  applyRun,
  EDITOR_OWNER,
  isReduced,
  launchMotionApp,
  type MotionRun,
  OPERATOR_OWNER,
  owner,
} from '../helpers/operator-motion-native';

/*
 * What alpha.29's operator motions protected, held on Console's own motion (alpha.31). The owner's approved Console
 * motion (DESIGN.md "Movement" and motion-1220.html, started by the owner on 20 Dec 2026) took the place of M1-01's
 * button face, M1-03's list cascade on a tab press, M1-04's tab marker, M1-06's Library backplate, the menu's M1-07 ghost and D-01's knob, whose cases left
 * operator-motion-items.spec.ts with it. M1-02's row lift has no successor: a Library row pointed at moves nothing.
 *
 * Each case presses the real control in the built app, in Bold, Calm, the saved Reduced and the computer's own reduced
 * motion, then right after a change of the show, then from the keyboard, then with motion switched Off half-way. It holds
 * that exactly the approved movement plays, once, on transform and opacity, and ends; that nothing starts to move within
 * 0.8 s of a change of the show, as in alpha.30; that what is pressed, its words and every show control stay where
 * they are in every frame; that Reduced and the keyboard move nothing; and that Off stops it at once, with no replay.
 */

/** One movement seen: a script's animate(), or a CSS animation or transition. Colours move nothing and are not kept. */
interface Played {
  on: string;
  by: 'script' | 'css';
  properties: string[];
  ms: number;
  loops: boolean;
  /** It moves a show control, something in one or something that holds one. */
  touchesShow: boolean;
  /** Its last frame is the resting one: no transform left on, and wholly opaque. */
  rest: boolean;
  /** How long ago the show had changed as it began (ms). */
  sinceShow: number;
  end: 'running' | 'finished' | 'cancelled';
}
interface AfterOff {
  running: number;
  connected: boolean;
  transform: string;
  opacity: string;
}
interface Exit {
  hidden: string | null;
  inert: boolean;
  words: string;
  children: number;
  box: number[];
  surfaceBox: number[] | null;
  /** As it is drawn: its fill, its line's colour and how wide that is on each side, its corners and its fill's. */
  paint: string[];
  /** The menu's own, as it was pressed away. */
  surfacePaint: string[] | null;
}
interface Seen {
  played: Played[];
  /** Each watched target or show control that was not where it began, in any frame. */
  moved: string[];
  changedWords: string[];
  frames: number;
  /** What the watch itself could not read: one that stopped looking would find nothing. */
  faults: string[];
  exits: Exit[];
  afterOff: AfterOff | null;
  /** How long ago the show had changed at each press of the pointer, down and up (ms). */
  pressedAt: number[];
}
interface Watch {
  seen: Seen;
  live: { animation: Animation; entry: Played }[];
  stop: () => void;
}
type WatchWindow = typeof globalThis & { consoleKeeps?: Watch; consoleTargets?: HTMLElement[] };

/**
 * Watches from inside the page, before the press: every movement started, and in every frame the boxes of the targets
 * and of every show control against where they began. `names` names what may move. With `offOn`, interface motion goes
 * Off in the first frame that part is moving (the attribute the app's own setting writes), read again one frame later.
 */
async function watchMotion(
  page: Page,
  targets: Locator[],
  names: Readonly<Record<string, string>>,
  offOn: string | null = null,
): Promise<void> {
  await page.evaluate(() => {
    (globalThis as WatchWindow).consoleTargets = [];
  });
  for (const target of targets)
    await target.evaluate((node) => {
      (globalThis as WatchWindow).consoleTargets?.push(node as HTMLElement);
    });
  await page.evaluate(
    ({ names, offOn, clocks }) => {
      const w = globalThis as WatchWindow;
      w.consoleKeeps?.stop();
      const seen: Seen = {
        played: [],
        moved: [],
        changedWords: [],
        frames: 0,
        faults: [],
        exits: [],
        afterOff: null,
        pressedAt: [],
      };
      // The window's own clock of the show, as its operator or editor motion reads it.
      const sinceShow = () => {
        for (const key of clocks) {
          const read: unknown = Reflect.get(document.documentElement, Symbol.for(key));
          if (typeof read === 'function')
            return (read as () => { sinceShow?: number })().sinceShow ?? Number.NaN;
        }
        return Number.NaN;
      };
      const live: Watch['live'] = [];
      const known = new WeakSet<Animation>();
      const STILL =
        /colou?r|^background$|^fill$|^stroke$|shadow|^outline|^visibility$|^content-visibility$/iu;
      const UNSEEN = '[data-warm-up], [data-chip-warm-up], [data-warm-ui-drawing]';
      const ABOUT = ['offset', 'computedOffset', 'easing', 'composite'];
      const nameOf = (node: Element): string => {
        const root = node.getRootNode();
        if (root instanceof ShadowRoot) return `words in ${nameOf(root.host)}`;
        for (const [name, selector] of Object.entries(names)) if (node.matches(selector)) return name;
        const near = node.closest('[data-testid]')?.getAttribute('data-testid') ?? '';
        const marks = [...node.attributes].map((a) => a.name).filter((name) => name.startsWith('data-'));
        return `${node.localName}${node.id ? `#${node.id}` : ''}${marks.length ? `[${marks.join(' ')}]` : ''} in ${near}`;
      };
      // The start's own unseen warm-ups (WarmUp.tsx, PanelWarmUp.tsx) come and go in LIVE's picture in the first seconds.
      const wordsOf = (node: Element) => {
        const shown = node.cloneNode(true) as Element;
        for (const unseen of shown.querySelectorAll(UNSEEN)) unseen.remove();
        return shown.textContent;
      };
      const boxOf = (node: Element) => {
        const b = node.getBoundingClientRect();
        return [b.x, b.y, b.width, b.height];
      };
      /** No transform is left on: one in parts of its own size (translateX(100%)) is none that a matrix can say. */
      const untouched = (transform: string | undefined) => {
        if (transform === undefined || transform === 'none') return true;
        try {
          return new DOMMatrixReadOnly(transform).isIdentity;
        } catch {
          return false;
        }
      };
      const keep = (animation: Animation, by: Played['by']) => {
        if (known.has(animation)) return;
        known.add(animation);
        const effect = animation.effect;
        if (!(effect instanceof KeyframeEffect) || !effect.target) return;
        const target = effect.target;
        // The start's own unseen warm-ups have nothing to do with a press.
        if (target.closest(UNSEEN)) return;
        // Nor have the two keys the owner asked to move while there is nothing to go on with (ui/buttons/floating.css).
        if (
          animation instanceof CSSAnimation &&
          /^floating-(lift|shadow|import|new)$/u.test(animation.animationName) &&
          target.closest('[data-floating]')
        )
          return;
        const frames = effect.getKeyframes();
        const properties = (
          animation instanceof CSSTransition
            ? [animation.transitionProperty]
            : [...new Set(frames.flatMap((frame) => Object.keys(frame)))].filter((k) => !ABOUT.includes(k))
        )
          .filter((property) => !STILL.test(property))
          // One that goes from where it is to where it is moves nothing.
          .filter(
            (property) =>
              animation instanceof CSSTransition ||
              frames.length < 2 ||
              new Set(frames.map((frame) => frame[property])).size > 1,
          );
        if (properties.length === 0) return;
        const timing = effect.getComputedTiming();
        // Nor one that takes no time: what a key opens keeps its arrival's name and stands there at once.
        if (timing.duration === 0) return;
        const { transform, opacity } = (frames.at(-1) ?? {}) as {
          transform?: string;
          opacity?: string | number;
        };
        const entry: Played = {
          on: nameOf(target),
          by,
          properties: properties.sort(),
          ms: Number(timing.duration),
          loops: timing.iterations === Infinity,
          touchesShow:
            target.closest('[data-show-control], [data-a11y-picture]') !== null ||
            target.querySelector('[data-show-control], [data-a11y-picture]') !== null,
          rest: untouched(transform) && (opacity === undefined || Number(opacity) === 1),
          sinceShow: sinceShow(),
          end: 'running',
        };
        seen.played.push(entry);
        live.push({ animation, entry });
        animation.finished.then(
          () => (entry.end = 'finished'),
          () => (entry.end = 'cancelled'),
        );
      };
      const own = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as Element['animate'];
      let cut = offOn;
      Element.prototype.animate = function (this: Element, keyframes, options) {
        const animation = own.call(this, keyframes, options);
        keep(animation, 'script');
        if (cut !== null && this.matches(cut)) {
          cut = null;
          requestAnimationFrame(() => {
            document.documentElement.dataset['interfaceMotion'] = 'off';
            requestAnimationFrame(() => {
              const style = getComputedStyle(this);
              seen.afterOff = {
                running: live.filter((l) => l.animation.playState === 'running').length,
                connected: this.isConnected,
                transform: style.transform,
                opacity: style.opacity,
              };
            });
          });
        }
        return animation;
      };
      const targets = [
        ...(w.consoleTargets ?? []).map((node) => ({ node, name: `target ${nameOf(node)}` })),
        ...[...document.querySelectorAll<HTMLElement>('[data-show-control]')].map((node) => ({
          node,
          name: `show control ${node.dataset['testid'] ?? node.textContent}`,
        })),
      ].map((t) => ({ ...t, box: boxOf(t.node), words: wordsOf(t.node) }));
      const menuAt = () => {
        const menu = [...document.querySelectorAll<HTMLElement>('[role="menu"]')].find(
          (node) => node.getBoundingClientRect().width > 0,
        );
        if (!menu) return null;
        // Its own ground, line and corners: they are its own again once it has grown (`arm` waits for that).
        const drawn = getComputedStyle(menu);
        const [line, corner] = [parseFloat(drawn.borderTopWidth), parseFloat(drawn.borderTopLeftRadius)];
        return {
          box: boxOf(menu).map(Math.round),
          paint: [
            drawn.backgroundColor,
            drawn.borderTopColor,
            [line, line, line, line].join(' '),
            String(corner),
            String(corner - line),
          ],
        };
      };
      /**
       * What a part is cut to: how far in from its top, right, bottom and left, and its corners, across and down; all in
       * px. It is written in shares of the part's own box (motion/showpieces/cut.ts): a cut in px, which a 2x screen paints at
       * half, reads as no cut at all here. The browser may leave out a side or a corner that is as another.
       */
      const cutOf = (style: CSSStyleDeclaration) => {
        const box = { across: parseFloat(style.width), down: parseFloat(style.height) };
        const inPx = (words: string, whole: number) =>
          [...words.matchAll(/(-?[\d.]+)%/gu)].map(([, share]) => (Number(share) / 100) * whole);
        const [cut = '', round = ''] = style.clipPath.split('round');
        const [[top = NaN, , up = top], [first = NaN, right = first, , left = right]] = [
          inPx(cut, box.down),
          inPx(cut, box.across),
        ];
        const [across = '', down = across] = round.split('/');
        return {
          sides: [top, right, up, left],
          round: [...inPx(across, box.across), ...inPx(down, box.down)],
        };
      };
      /** To a hundredth of a px: a share has four places. As many corners as there are, once if they are all the same. */
      const said = (px: number[]) => px.map((one) => String(Math.round(one * 100) / 100));
      const corners = (px: number[]) => [...new Set(said(px))].join(' ');
      let menu = menuAt();
      const press = () => {
        seen.pressedAt.push(sinceShow());
        menu = menuAt();
      };
      const letGo = () => {
        seen.pressedAt.push(sinceShow());
      };
      document.addEventListener('pointerdown', press, true);
      document.addEventListener('pointerup', letGo, true);
      const left = new MutationObserver((records) => {
        for (const record of records)
          for (const node of record.addedNodes)
            if (node instanceof HTMLElement && node.dataset['consoleChoiceExit'] !== undefined) {
              // Its line goes round whatever it is cut to, so it is no border: a ground in the line's colour, cut to the
              // menu's corners, and on it the menu's own, cut inside the line (ui/movement/answers31.css). Read in its first frame.
              const [line, ground] = [getComputedStyle(node, '::before'), getComputedStyle(node, '::after')];
              const [cut, inner] = [cutOf(getComputedStyle(node)), cutOf(ground)];
              const s = node.style;
              seen.exits.push({
                hidden: node.getAttribute('aria-hidden'),
                inert: node.inert,
                words: node.textContent,
                children: node.childElementCount,
                box: [s.left, s.top, s.width, s.height].map((v) => Math.round(Number.parseFloat(v))),
                surfaceBox: menu?.box ?? null,
                paint: [
                  ground.backgroundColor,
                  line.backgroundColor,
                  said(inner.sides.map((side, i) => side - (cut.sides[i] ?? NaN))).join(' '),
                  corners(cut.round),
                  corners(inner.round),
                ],
                surfacePaint: menu?.paint ?? null,
              });
            }
      });
      left.observe(document.body, { childList: true });
      let frame = 0;
      const look = () => {
        for (const animation of document.getAnimations())
          if (animation instanceof CSSAnimation || animation instanceof CSSTransition) keep(animation, 'css');
        for (const { node, name, box } of targets) {
          if (!node.isConnected || node.getClientRects().length === 0) continue;
          const now = boxOf(node);
          if (now.some((v, i) => Math.abs(v - (box[i] ?? 0)) > 0.01) && !seen.moved.includes(name))
            seen.moved.push(name);
        }
      };
      const tick = () => {
        frame = requestAnimationFrame(tick);
        seen.frames++;
        try {
          look();
        } catch (error) {
          seen.faults.push(String(error));
        }
      };
      frame = requestAnimationFrame(tick);
      w.consoleKeeps = {
        seen,
        live,
        stop: () => {
          cancelAnimationFrame(frame);
          left.disconnect();
          document.removeEventListener('pointerdown', press, true);
          document.removeEventListener('pointerup', letGo, true);
          Element.prototype.animate = own;
          seen.changedWords = targets
            .filter((t) => t.node.isConnected && wordsOf(t.node) !== t.words)
            .map((t) => `${t.name}: "${t.words}" now "${wordsOf(t.node)}"`);
          delete w.consoleKeeps;
        },
      };
    },
    { names, offOn, clocks: [OPERATOR_OWNER, EDITOR_OWNER] },
  );
}

/** Nothing on the page is moving: what is watched next is the press's alone, not what came before it. */
const atRest = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(() =>
          document
            .getAnimations()
            .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity)
            .map((a) =>
              a.effect instanceof KeyframeEffect ? (a.effect.target?.outerHTML.slice(0, 120) ?? '') : '',
            ),
        ),
      'the page is at rest before the press',
    )
    .toEqual([]);

/** Lets the watch look at so many more frames: nothing that begins in them goes unseen. */
const watchedFor = (page: Page, frames: number) =>
  page.evaluate(async (frames) => {
    const until = ((globalThis as WatchWindow).consoleKeeps?.seen.frames ?? Infinity) + frames;
    while (((globalThis as WatchWindow).consoleKeeps?.seen.frames ?? Infinity) < until)
      await new Promise((drawn) => requestAnimationFrame(drawn));
  }, frames);
/** Half a second of frames: longer than any wait before a movement begins. */
const HALF_A_SECOND = 30;

/** The window's own clock of the show: how long ago it changed, as the window's movements ask it. */
const sinceShow = async (page: Page) => {
  const key = await page.evaluate(
    (editor) =>
      typeof Reflect.get(document.documentElement, Symbol.for(editor)) === 'function' ? editor : null,
    EDITOR_OWNER,
  );
  return (await owner(page, key ?? OPERATOR_OWNER)).sinceShow ?? 0;
};
/** For 0.8 s after the show changed nothing starts to move (engine/show-quiet.ts), as in alpha.30. */
const QUIET_MS = 800;
const quietOver = (page: Page) =>
  expect.poll(() => sinceShow(page), 'the show has not changed for 0.8 s').toBeGreaterThan(QUIET_MS);
/** A change of the show that no screen and no word here shows: whether a slide's prepared translation is left out. */
async function changeShow(win: Page, page: Page): Promise<void> {
  const changed = await win.evaluate(async () => {
    const { engine } = (globalThis as PageGlobals).drashti;
    const hidden = !(await engine.snapshot()).state.translationHidden;
    return (await engine.dispatch({ type: 'setTranslationHidden', hidden })).ok;
  });
  expect(changed, 'the show changed').toBe(true);
  await expect.poll(() => sinceShow(page), 'and the window knows').toBeLessThan(QUIET_MS);
}

/**
 * Something on the screens, as in a sabha, or nothing. The movements of these cases play in both; what plays only while
 * nothing is live (rows one by one, words that unfold, a page out of its button) would hide one too many.
 */
async function onScreen(win: Page, live: boolean): Promise<void> {
  const done = await win.evaluate(async (live) => {
    const { engine } = (globalThis as PageGlobals).drashti;
    const message = { id: 'placeholder-keeps', text: 'Placeholder message' };
    return (await engine.dispatch(live ? { type: 'showMessage', message } : { type: 'clearAll' })).ok;
  }, live);
  expect(done, live ? 'a message goes up' : 'the screens are cleared').toBe(true);
  // LIVE's badge in the top bar, not the word over the picture: that one lights for a slide, a picture or a video alone.
  const badge = win.getByTestId('live-status').locator('[data-live-badge-room] > [data-badge]');
  await (live ? expect(badge).toHaveText('Live') : expect(badge).not.toHaveText('Live'));
}

/** What was seen, once every movement that ends has ended and two more frames are drawn. */
async function seenMotion(page: Page): Promise<Seen> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (globalThis as WatchWindow).consoleKeeps?.live.filter(
              (l) => !l.entry.loops && l.animation.playState === 'running',
            ).length,
        ),
      'every movement ends',
    )
    .toBe(0);
  return page.evaluate(async () => {
    const watch = (globalThis as WatchWindow).consoleKeeps;
    if (!watch) throw new Error('nothing is watched');
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    watch.stop();
    return watch.seen;
  });
}

/** alpha.29's paint that Console kept (an opening picker's face, a list's rows): ui29-operator-motion-items has it. */
const KEPT_PAINT = { 'operator paint': '[data-operator-motion-paint], [data-operator-motion-paint] *' };

interface Play {
  on: string;
  properties: string[];
  ms: number;
}
interface KeepCase {
  name: string;
  env?: Record<string, string>;
  /** The parts that may move, by a selector each. The last is the one that "Off half-way" cuts, if a script moves it. */
  parts: Record<string, string>;
  /** Exactly what the pointer's press moves, once: the part, what of it and for how long. */
  plays: Play[];
  /**
   * What the pressed button's icon says with it (styles/icon-moves.css): these lines of its drawing, each once, in Bold
   * alone. In Calm, as in every other run, an icon stands still.
   */
  icon?: { lines: string; plays: Pick<Play, 'properties' | 'ms'>[] };
  setup?: (app: ElectronApplication, win: Page) => Promise<void>;
  /** The page the control is in, where that is not the operator's. */
  page?: (app: ElectronApplication, win: Page) => Promise<Page>;
  /** What the press opens, whose own arrival is another case's (the dialogs' M1-08): never on a key or in Reduced. */
  opens?: string;
  /** The state before the press, and the targets that must keep still. */
  arm: (page: Page) => Promise<Locator[]>;
  press: (page: Page, moving: boolean) => Promise<void>;
  /** The same press from the keyboard. */
  key: (page: Page) => Promise<void>;
  settled: (page: Page) => Promise<void>;
  reset?: (page: Page) => Promise<void>;
  /** Nothing of alpha.29's plays beside the approved movement: where the plan replaced it, never the two at once. */
  alone?: true;
  /** What each leaves once it has gone (a menu's exit). */
  leaves?: (seen: Seen, moving: boolean) => void;
}

const neutral = async (win: Page) => {
  const box = await win.locator('#live-preview-title').boundingBox();
  if (!box) throw new Error('LIVE’s title is not on screen');
  await win.mouse.move(box.x + 2, box.y + box.height / 2);
};
/** The painted face of a button: its label or icon, never the button itself. */
const FACE = ':is([data-console-label], [data-console-icon], [data-console-motion-paint])';
const faceScale = (button: Locator) =>
  button
    .locator(`:scope > ${FACE}`)
    .first()
    .evaluate((node) => {
      const t = getComputedStyle(node).transform;
      return t === 'none' ? 1 : new DOMMatrixReadOnly(t).a;
    });
/** Holds the pointer on a button at a point: its face gives by 0.97 while it is held, or not at all. */
async function heldPress(page: Page, button: Locator, at: { x: number; y: number }, moving: boolean) {
  if (moving)
    await expect(button.locator(`:scope > ${FACE}`), 'the button has a face to give').not.toHaveCount(0);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await expect.poll(() => button.evaluate((node) => node.matches(':active'))).toBe(true);
  if (moving)
    await expect
      .poll(
        async () => ({
          scale: Math.round((await faceScale(button)) * 1000) / 1000,
          ...(await button.evaluate((node) => {
            const { consoleMotion: motion, consolePointer: pointer } = document.documentElement.dataset;
            // Let go only when it has given: CSS shortens the way back of a give cut short.
            const giving = node.getAnimations({ subtree: true }).length;
            return { giving, held: node.matches(':active'), motion, pointer, hidden: document.hidden };
          })),
        }),
        'the face gives as it is held',
      )
      .toEqual({ scale: 0.97, giving: 0, held: true, motion: 'on', pointer: 'yes', hidden: false });
  else {
    // Held for longer than a give's way down, with the watch looking at every frame.
    await watchedFor(page, HALF_A_SECOND / 3);
    // With no movement the button has no face of its own to give: neither it nor anything in it has moved.
    expect(
      await button.evaluate((node) =>
        [node, ...node.children].map((part) => {
          const { transform, scale } = getComputedStyle(part);
          return `${transform} ${scale}`;
        }),
      ),
      'Reduced: all of the button stays',
    ).toEqual(await button.evaluate((node) => [node, ...node.children].map(() => 'none none')));
  }
  await page.mouse.up();
}
const centre = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error('the target is not on screen');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
/** A switch answers its press at once, however its knob travels. */
async function pressSwitch(toggle: Locator, press: (toggle: Locator) => Promise<void>) {
  const before = await toggle.getAttribute('aria-checked');
  await press(toggle);
  await expect(toggle).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
}
/** A point in `area` where a press lands on nothing that acts. */
const quietPoint = (area: Locator) =>
  area.evaluate((node) => {
    const acts =
      'button, a, input, select, textarea, label, [tabindex]:not([tabindex="-1"]), [draggable="true"], [role="menu"], [role="tab"], [role="switch"], [data-show-control], [data-a11y-picture], [data-testid="presentation-row"]';
    const box = node.getBoundingClientRect();
    for (let y = box.top + 6; y < box.bottom - 6; y += 8)
      for (let x = box.left + 6; x < box.right - 6; x += 8) {
        const hit = document.elementFromPoint(x, y);
        if (hit && node.contains(hit) && !hit.closest(acts)) return { x, y };
      }
    return null;
  });
// alpha.31's buttons (styles/buttons.css), asked for and approved by the owner: down in 80 ms, back in 220 ms, and an
// icon swells a little as the pointer comes and goes. Until then 90 and 240 ms, and no swell.
const PRESS_MS = 80;
const pressOf = (on: string) => [
  { on, properties: ['transform'], ms: PRESS_MS },
  { on, properties: ['transform'], ms: 220 },
];
const SWELL = { on: 'face', properties: ['scale'], ms: 260 };
const ICON_PLAY = { properties: ['scale'], ms: 300 };
/** A settings switch's knob, in either of the two a colour has by itself: Plain, or Glass in the colours of glass. */
const KNOB = ":is([data-toggle-track], [data-switch-face='glass']) > span";
const KNOB_PLAYS = [
  { on: 'knob', properties: ['transform'], ms: 240 },
  { on: 'knob', properties: ['transform'], ms: 240 },
];
const libraryRow = (win: Page) =>
  win
    .getByTestId('library-sheet')
    .locator('[data-testid="presentation-row"]:not([aria-current="true"])')
    .first();
const tab = (win: Page, name: string) => win.getByTestId(`library-tab-${name}`);
const chosenRows = (win: Page) =>
  win
    .getByTestId('library-sheet')
    .locator('[data-testid="presentation-row"][aria-current="true"]')
    .allTextContents();

/** What was chosen in the Library before a row was pointed at. */
let chosenBefore: string[] = [];

const CASES: KeepCase[] = [
  {
    name: 'M1-01, the Wallpaper row’s arrow gives under the pointer',
    // The arrow turns with the picker it opens, in 200 ms (ui/movement/arrows.css); the face around it gives.
    parts: {
      turn: '[data-testid="wallpaper-choose"] [data-fold-chevron]',
      face: `[data-testid="wallpaper-choose"] > ${FACE}`,
    },
    plays: [...pressOf('face'), { on: 'turn', properties: ['--arrow-turn'], ms: 200 }],
    arm: async (win) => {
      const choose = win.getByTestId('wallpaper-choose');
      await expect(win.getByTestId('wallpaper-picker')).toHaveCount(0);
      await choose.scrollIntoViewIfNeeded();
      await neutral(win);
      return [choose];
    },
    press: async (win, moving) => {
      const choose = win.getByTestId('wallpaper-choose');
      await heldPress(win, choose, await centre(choose), moving);
    },
    key: async (win) => {
      await win.getByTestId('wallpaper-choose').focus();
      await win.keyboard.press('Enter');
    },
    settled: async (win) => {
      await expect(win.getByTestId('wallpaper-choose')).toHaveAttribute('aria-expanded', 'true');
      await expect(win.getByTestId('wallpaper-picker')).toBeVisible();
    },
    reset: async (win) => {
      await win.getByTestId('wallpaper-picker-close').click();
      await expect(win.getByTestId('wallpaper-picker')).toHaveCount(0);
    },
  },
  {
    name: 'M1-01, the Phones button gives when it is pressed on its icon',
    env: NETWORK_ENV,
    parts: {
      face: `[data-testid="open-network"] > ${FACE}`,
      words: '[data-testid="open-network"] > [data-header-words]',
    },
    opens: '[data-testid="network-panel"]',
    plays: [SWELL, SWELL, ...pressOf('face'), ...pressOf('words')],
    // The phone's call goes out on its two sides, and back.
    icon: {
      lines: '[data-testid="open-network"] .lucide-smartphone > :nth-child(n + 3)',
      plays: [ICON_PLAY, ICON_PLAY],
    },
    arm: async (win) => {
      await expect(win.getByTestId('network-panel')).toHaveCount(0);
      await neutral(win);
      return [win.getByTestId('open-network')];
    },
    press: async (win, moving) => {
      const network = win.getByTestId('open-network');
      const at = await centre(network.locator('svg').first());
      expect(
        await network.evaluate(
          (node, p) => document.elementFromPoint(p.x, p.y)?.closest('button') === node,
          at,
        ),
        'the press lands on the button’s icon',
      ).toBe(true);
      await heldPress(win, network, at, moving);
    },
    key: async (win) => {
      await win.getByTestId('open-network').focus();
      await win.keyboard.press('Enter');
    },
    settled: async (win) => {
      await expect(win.getByTestId('network-panel')).toBeVisible();
    },
    reset: async (win) => {
      await win.getByRole('button', { name: 'Close phones and tablets' }).click();
      await expect(win.getByTestId('network-panel')).toHaveCount(0);
    },
  },
  {
    name: 'M1-02, a Library row pointed at moves nothing and chooses nothing',
    parts: {},
    plays: [],
    arm: async (win) => {
      await openLibrary(win);
      const row = libraryRow(win);
      await row.scrollIntoViewIfNeeded();
      await neutral(win);
      chosenBefore = await chosenRows(win);
      return [row];
    },
    press: async (win) => {
      const box = await libraryRow(win).boundingBox();
      if (!box) throw new Error('the row is not on screen');
      await win.mouse.move(box.x + 8, box.y + box.height / 2);
      await win.mouse.move(box.x + 24, box.y + box.height / 2);
      await watchedFor(win, HALF_A_SECOND);
    },
    key: (win) => libraryRow(win).focus(),
    settled: async (win) => {
      expect(await chosenRows(win), 'the row chosen before is the one chosen').toEqual(chosenBefore);
    },
  },
  {
    name: 'M1-04, one pill glides to the tab pressed as its page comes',
    parts: { pill: '[data-console-choice-pill]', page: '#library-panel-media' },
    plays: [
      { on: 'page', properties: ['opacity', 'transform'], ms: 200 },
      { on: 'pill', properties: ['transform'], ms: 240 },
    ],
    arm: async (win) => {
      await openLibrary(win);
      if ((await tab(win, 'presentations').getAttribute('aria-selected')) !== 'true')
        await tab(win, 'presentations').click();
      await expect(tab(win, 'presentations')).toHaveAttribute('aria-selected', 'true');
      await neutral(win);
      return [tab(win, 'presentations'), tab(win, 'media'), win.getByTestId('library-close')];
    },
    press: (win) => tab(win, 'media').click(),
    key: async (win) => {
      await tab(win, 'presentations').focus();
      await win.keyboard.press('ArrowRight');
      await expect(tab(win, 'media')).toBeFocused();
    },
    settled: async (win) => {
      await expect(tab(win, 'media')).toHaveAttribute('aria-selected', 'true');
      await expect(win.locator('#library-panel-media')).toBeVisible();
    },
    alone: true,
  },
  {
    name: 'M1-03, the list’s rows come with their page and move no second time',
    parts: { pill: '[data-console-choice-pill]', page: '#library-panel-presentations' },
    plays: [
      { on: 'page', properties: ['opacity', 'transform'], ms: 200 },
      { on: 'pill', properties: ['transform'], ms: 240 },
    ],
    arm: async (win) => {
      await openLibrary(win);
      await tab(win, 'media').click();
      await expect(tab(win, 'media')).toHaveAttribute('aria-selected', 'true');
      await expect(win.getByTestId('library-sheet').getByTestId('presentation-row')).toHaveCount(0);
      await neutral(win);
      return [tab(win, 'presentations'), tab(win, 'media'), win.getByTestId('library-close')];
    },
    press: (win) => tab(win, 'presentations').click(),
    key: async (win) => {
      await tab(win, 'media').focus();
      await win.keyboard.press('ArrowLeft');
      await expect(tab(win, 'presentations')).toBeFocused();
    },
    settled: async (win) => {
      await expect(win.getByTestId('library-sheet').getByTestId('presentation-row')).not.toHaveCount(0);
    },
    alone: true,
  },
  {
    name: 'M1-06, the Library comes as one page over the playlists',
    // Its key gives and its icon swells under the hand; then it goes as its page comes, so nothing of it comes back.
    parts: {
      face: '[data-testid="library-button"] > [data-console-icon]',
      words: '[data-testid="library-button"] > [data-console-label]',
      page: '[data-testid="library-sheet"]',
    },
    plays: [
      SWELL,
      { on: 'face', properties: ['transform'], ms: PRESS_MS },
      { on: 'words', properties: ['transform'], ms: PRESS_MS },
      { on: 'page', properties: ['opacity', 'transform'], ms: 200 },
    ],
    // The book closes half and opens.
    icon: {
      lines: '[data-testid="library-button"] .lucide-book-open > :nth-child(2)',
      plays: [ICON_PLAY],
    },
    arm: async (win) => {
      if ((await win.getByTestId('library-sheet').count()) > 0)
        await win.getByTestId('library-close').click();
      await expect(win.getByTestId('library-sheet')).toHaveCount(0);
      await neutral(win);
      // The Library button goes as its page comes, and its column takes the Library's words: LIVE's title stays.
      return [win.locator('#live-preview-title')];
    },
    // Held as a hand holds it. A click with no time between down and up shows its key's own movement on a slow frame only.
    press: async (win, moving) => {
      const key = win.getByTestId('library-button');
      await heldPress(win, key, await centre(key), moving);
    },
    key: async (win) => {
      await win.getByTestId('library-button').focus();
      await win.keyboard.press('Enter');
    },
    settled: async (win) => {
      await expect(win.locator('#library-search')).toBeFocused();
    },
    alone: true,
  },
  {
    name: 'D-01, the knob of a settings switch travels and stretches',
    parts: { knob: `[data-testid="appearance-moving"] ${KNOB}` },
    plays: KNOB_PLAYS,
    setup: async (app, win) => {
      await chooseMenuItem(app, 'appearance-window');
      await expect(win.getByTestId('appearance-dialog')).toBeVisible();
    },
    arm: async (win) => {
      const toggle = win.getByTestId('appearance-moving');
      await toggle.scrollIntoViewIfNeeded();
      await toggle.hover();
      return [toggle];
    },
    press: (win) => pressSwitch(win.getByTestId('appearance-moving'), (toggle) => toggle.click()),
    key: (win) => pressSwitch(win.getByTestId('appearance-moving'), (toggle) => toggle.press('Enter')),
    settled: () => Promise.resolve(),
  },
  {
    name: 'D-01, the knob of the slide editor’s Inspector does the same in its own window',
    parts: { knob: `[data-testid="field-shrink"] ${KNOB}` },
    plays: KNOB_PLAYS,
    page: async (app, win) => {
      const file = join(mkdtempSync(join(tmpdir(), 'drashti-keeps-')), 'Placeholder Keeps Kirtan.txt');
      writeFileSync(file, '[Verse]\nPlaceholder keeps line one\nPlaceholder keeps line two\n');
      await importAndGetIds(win, [file]);
      await openLibrary(win);
      await win
        .getByTestId('presentation-list')
        .getByRole('button', { name: /^Placeholder Keeps Kirtan/u })
        .click();
      await win.getByTestId('edit-slides').click();
      const { ed, editor } = await slideEditorWindow(app);
      await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
      await editor.getByTestId('editor-slide').locator('[data-element]').first().click();
      await expect(editor.getByTestId('editor-status')).toContainText('Text box');
      const toggle = editor.getByTestId('field-shrink');
      const opener = editor.getByRole('button', { name: 'Settings of what is chosen', exact: true });
      await expect(toggle.or(opener).first()).toBeVisible();
      if (await opener.isVisible()) {
        await opener.click();
        await editor.getByRole('button', { name: 'Keep it open' }).click();
      }
      return ed;
    },
    arm: async (ed) => {
      const toggle = ed.getByTestId('field-shrink');
      await toggle.scrollIntoViewIfNeeded();
      await toggle.hover();
      return [toggle];
    },
    press: (ed) => pressSwitch(ed.getByTestId('field-shrink'), (toggle) => toggle.click()),
    key: (ed) => pressSwitch(ed.getByTestId('field-shrink'), (toggle) => toggle.press('Enter')),
    settled: () => Promise.resolve(),
  },
  {
    name: 'M1-07, a menu left by the pointer goes as paint alone, and Escape leaves nothing',
    // alpha.31: it folds back into what it came out of, its ground and its line cut alike, and its words fade in it.
    parts: { exit: '[data-console-choice-exit]' },
    plays: [
      { on: 'exit', properties: ['clipPath'], ms: 130 },
      { on: 'exit', properties: ['clipPath'], ms: 130 },
      { on: 'exit', properties: ['opacity'], ms: 130 },
      { on: 'words in exit', properties: ['opacity'], ms: 90 },
    ],
    arm: async (win) => {
      await openLibrary(win);
      const row = win.getByTestId('library-sheet').getByTestId('presentation-row').first();
      await row.click({ button: 'right' });
      const menu = win.getByRole('menu');
      await expect(menu).toBeVisible();
      // Grown: its own ground stands again in its face's stead (motion/console/console-choice-motion.ts, growMenu31).
      await expect(menu.locator('[data-console-choice-surface]')).toBeHidden();
      await expect.poll(() => menu.evaluate((node) => node.getAnimations({ subtree: true }).length)).toBe(0);
      // The hand is over the menu, as the operator's is: a key pressed now is still a key.
      const at = await centre(menu);
      await win.mouse.move(at.x, at.y);
      await win.mouse.move(at.x + 3, at.y + 2);
      return [row];
    },
    press: async (win) => {
      const point = await quietPoint(win.getByTestId('library-sheet'));
      expect(point, 'a quiet spot in the Library').not.toBeNull();
      if (point) await win.mouse.click(point.x, point.y);
    },
    key: (win) => win.keyboard.press('Escape'),
    settled: async (win) => {
      await expect(win.getByRole('menu')).toHaveCount(0);
    },
    leaves: (seen, moving) => {
      expect(seen.exits).toHaveLength(moving ? 1 : 0);
      const exit = seen.exits[0];
      if (!exit) return;
      expect(exit).toMatchObject({ hidden: 'true', inert: true, words: '', children: 0 });
      expect(exit.box, 'it stands where the menu was').toEqual(exit.surfaceBox);
      expect(exit.paint, 'drawn in the menu’s own fill, edge and corners').toEqual(exit.surfacePaint);
    },
  },
];

/** Holds in every run: nothing pressed, no word and no show control moved, and nothing of the show was animated. */
function keptStill(seen: Seen, run: string) {
  expect(seen.frames, `${run}: frames were drawn`).toBeGreaterThan(1);
  expect(seen.faults, `${run}: and all of them were read`).toEqual([]);
  expect(seen.moved, `${run}: targets and show controls keep their boxes`).toEqual([]);
  expect(seen.changedWords, `${run}: and their words`).toEqual([]);
  expect(
    seen.played.filter((p) => p.touchesShow),
    `${run}: no movement on a show control`,
  ).toEqual([]);
  expect(
    seen.played.filter((p) => p.loops),
    `${run}: nothing goes on for ever`,
  ).toEqual([]);
  expect(
    seen.played.filter((p) => !(p.sinceShow > QUIET_MS)),
    `${run}: nothing starts within 0.8 s of a change of the show`,
  ).toEqual([]);
}
const inOrder = (plays: Play[]) =>
  plays
    .map(({ on, properties, ms }) => ({ on, properties, ms }))
    .sort(
      (a, b) =>
        a.on.localeCompare(b.on) || a.properties.join().localeCompare(b.properties.join()) || a.ms - b.ms,
    );
/** Console's own movements. */
const ownOf = (seen: Seen) =>
  inOrder(seen.played.filter((p) => p.on !== 'operator paint' && p.on !== 'what it opens'));
/** Everything a case approves in this run: its press's, and in Bold its icon's. */
const approved = (c: KeepCase, run: MotionRun) =>
  inOrder([
    ...c.plays,
    ...(run.label === 'Bold' ? (c.icon?.plays ?? []).map((play) => ({ on: 'icon', ...play })) : []),
  ]);

for (const c of CASES)
  test(`${c.name}: Bold, Calm, both Reduced, the keyboard and Off half-way`, async () => {
    test.setTimeout(180_000);
    const { app, win } = await launchMotionApp(c.env);
    try {
      await c.setup?.(app, win);
      const page = (await c.page?.(app, win)) ?? win;
      await onScreen(win, true);
      const apply = async (run: MotionRun) => {
        await applyRun(win, run);
        if (page !== win) {
          await page.emulateMedia({ reducedMotion: run.systemReduced ? 'reduce' : 'no-preference' });
          await expect(page.locator('html')).toHaveAttribute('data-interface-motion', run.saved);
        }
        await expect(page.locator('html')).toHaveAttribute(
          'data-console-motion',
          isReduced(run) ? 'off' : 'on',
        );
        await page.bringToFront();
      };
      const names = {
        ...c.parts,
        ...(c.icon ? { icon: c.icon.lines } : {}),
        ...KEPT_PAINT,
        ...(c.opens ? { 'what it opens': `${c.opens}, ${c.opens} *` } : {}),
      };
      for (const run of MOTION_RUNS) {
        const moving = !isReduced(run);
        await apply(run);
        const targets = await c.arm(page);
        await atRest(page);
        await quietOver(page);
        await watchMotion(page, targets, names);
        await c.press(page, moving);
        await c.settled(page);
        const seen = await seenMotion(page);
        keptStill(seen, run.label);
        if (c.alone)
          expect(
            seen.played.filter((p) => p.on === 'operator paint'),
            `${run.label}: alpha.29’s movement does not play beside it`,
          ).toEqual([]);
        if (moving) {
          expect(ownOf(seen), `${run.label}: exactly the approved movement, once`).toEqual(approved(c, run));
          for (const p of seen.played)
            if (p.on in c.parts && !c.leaves) {
              expect(p.end, `${run.label}: ${p.on} reaches its end`).toBe('finished');
              // A pressed face goes in first and comes back: only its return ends at rest.
              if (p.ms !== PRESS_MS) expect(p.rest, `${run.label}: ${p.on} ends at rest`).toBe(true);
            }
        } else expect(seen.played, `${run.label}: nothing moves`).toEqual([]);
        c.leaves?.(seen, moving);
        await c.reset?.(page);
      }
      const bold = MOTION_RUNS[0];
      if (!bold) throw new Error('no Bold run');
      await apply(bold);

      // Pressed right after the show changed: it does what it does, and nothing moves. A slow computer may take longer
      // than 0.8 s to press it: only a run whose whole press fell inside is judged, and one of six must.
      let judged = false;
      for (let n = 0; n < 6 && !judged; n++) {
        const soon = await c.arm(page);
        await atRest(page);
        await quietOver(page);
        await changeShow(win, page);
        await watchMotion(page, soon, names);
        // What the press itself saw give counts where the press is judged: later than the quiet, a button gives as ever.
        let gave: unknown;
        await c.press(page, false).catch(async (error: unknown) => {
          gave = error;
          await page.mouse.up();
        });
        await c.settled(page);
        await watchedFor(page, HALF_A_SECOND / 3);
        const seen = await seenMotion(page);
        judged = seen.pressedAt.every((ms) => ms < QUIET_MS - 200);
        if (judged) {
          expect(gave, 'right after the show changed the button stays').toBeUndefined();
          keptStill(seen, 'right after the show changed');
          expect(seen.played, 'right after the show changed nothing moves').toEqual([]);
          c.leaves?.(seen, false);
        }
        await c.reset?.(page);
      }
      expect(judged, 'one press fell wholly within the show’s quiet').toBe(true);

      const kept = await c.arm(page);
      await atRest(page);
      await watchMotion(page, kept, names);
      await c.key(page);
      await c.settled(page);
      await watchedFor(page, HALF_A_SECOND);
      const keyed = await seenMotion(page);
      keptStill(keyed, 'the keyboard');
      expect(keyed.played, 'the keyboard moves nothing').toEqual([]);
      c.leaves?.(keyed, false);
      await c.reset?.(page);

      // Off half-way, for what a script plays (a pressed face is the pointer's own and ends as it is let go).
      const last = Object.keys(c.parts).at(-1);
      const byScript = last !== undefined && !c.plays.some((p) => p.on === last && p.ms === PRESS_MS);

      // With nothing live, what is pressed grows out of its button, its rows come one by one and its words unfold, each
      // with a test of its own (motion/showpieces/showpiece.ts); alpha.29's movement plays beside none of it either.
      if (c.alone) {
        await onScreen(win, false);
        const free = await c.arm(page);
        await atRest(page);
        await quietOver(page);
        await watchMotion(page, free, names);
        await c.press(page, true);
        await c.settled(page);
        await watchedFor(page, HALF_A_SECOND);
        const seen = await seenMotion(page);
        keptStill(seen, 'with nothing live');
        expect(seen.played.length, 'with nothing live it moves').toBeGreaterThan(0);
        expect(
          seen.played.filter((p) => p.on === 'operator paint'),
          'with nothing live: alpha.29’s movement does not play beside it',
        ).toEqual([]);
        await c.reset?.(page);
        await onScreen(win, true);
      }

      const cut = byScript ? Object.values(c.parts).at(-1) : undefined;
      if (cut === undefined) return;
      const held = await c.arm(page);
      await atRest(page);
      await quietOver(page);
      await watchMotion(page, held, names, cut);
      await c.press(page, true);
      await c.settled(page);
      await expect
        .poll(() => page.evaluate(() => (globalThis as WatchWindow).consoleKeeps?.seen.afterOff ?? null))
        .not.toBeNull();
      const off = await seenMotion(page);
      keptStill(off, 'Off half-way');
      expect(off.afterOff?.running, 'one frame after Off nothing moves').toBe(0);
      if (c.leaves) expect(off.afterOff?.connected, 'and nothing of the menu is left').toBe(false);
      else
        expect(off.afterOff, 'and it stands where it belongs').toMatchObject({
          connected: true,
          transform: 'none',
          opacity: '1',
        });
      // The app's own setting says Off too; back in Bold, nothing that was cut plays again.
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off')),
      ).toEqual({ ok: true });
      await expect(page.locator('html')).toHaveAttribute('data-interface-motion', 'off');
      await watchMotion(page, [], names);
      await apply(bold);
      await watchedFor(page, HALF_A_SECOND);
      expect(
        (await seenMotion(page)).played.filter((p) => p.on in c.parts || p.on === 'operator paint'),
        'nothing plays again',
      ).toEqual([]);
    } finally {
      await app.close();
    }
  });

test('a button the mouse comes back to right after the show changed starts nothing, and swells at the first move after that', async () => {
  test.setTimeout(120_000);
  const bold = MOTION_RUNS[0];
  if (!bold) throw new Error('no Bold run');
  const { app, win } = await launchMotionApp(NETWORK_ENV);
  try {
    await onScreen(win, true);
    await applyRun(win, bold);
    const network = win.getByTestId('open-network');
    const icon = network.locator(':scope > [data-console-icon]');
    const at = await centre(icon);
    // Only a round whose way back to the button fell within the way back of its icon is judged, and one of six must.
    let away = Infinity;
    for (let n = 0; n < 6 && away > 300; n++) {
      await neutral(win);
      await quietOver(win);
      await win.mouse.move(at.x, at.y);
      await expect(icon).toHaveCSS('scale', '1.1');
      const seen = icon.evaluate(
        (node, ms) =>
          new Promise<{ away: number; back: number[] }>((done) => {
            const button = node.parentElement;
            let left = Infinity;
            let over = Infinity;
            const back: number[] = [];
            button?.addEventListener('pointerleave', () => (left = performance.now()), { once: true });
            button?.addEventListener(
              'pointerenter',
              () => {
                over = performance.now();
                const look = () => {
                  back.push(Number.parseFloat(getComputedStyle(node).scale) || 1);
                  if (performance.now() - over < ms) requestAnimationFrame(look);
                  else done({ away: over - left, back });
                };
                requestAnimationFrame(look);
              },
              { once: true },
            );
          }),
        QUIET_MS / 2,
      );
      await win.mouse.move(at.x, at.y + 60);
      await changeShow(win, win);
      await win.mouse.move(at.x, at.y);
      const { away: ms, back } = await seen;
      away = ms;
      if (away <= 300)
        expect(
          back.filter((scale, i) => scale > (back[i - 1] ?? scale)),
          'its icon never grows',
        ).toEqual([]);
    }
    expect(away, 'one round fell within the way back').toBeLessThanOrEqual(300);
    await quietOver(win);
    await win.mouse.move(at.x + 1, at.y);
    await expect(icon, 'the first move after that swells it').toHaveCSS('scale', '1.1');
  } finally {
    await app.close();
  }
});

test('M1-07, a menu’s exit wears the menu’s own colours in a dark and in a light colour', async () => {
  test.setTimeout(120_000);
  const c = CASES.find((k) => k.name.startsWith('M1-07'));
  const bold = MOTION_RUNS[0];
  if (!c || !bold) throw new Error('no menu case');
  const { app, win } = await launchMotionApp();
  try {
    await applyRun(win, bold);
    const fills: (string | undefined)[] = [];
    for (const { id } of [DEFAULT_DARK, DEFAULT_LIGHT]) {
      expect(
        await win.evaluate((colour) => (globalThis as PageGlobals).drashti.appearance.choose(colour), id),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
      const kept = await c.arm(win);
      await quietOver(win);
      await watchMotion(win, kept, c.parts);
      await c.press(win, true);
      await c.settled(win);
      const seen = await seenMotion(win);
      c.leaves?.(seen, true);
      fills.push(seen.exits[0]?.paint[0]);
    }
    expect(fills[0], 'each colour paints its own').not.toBe(fills[1]);
  } finally {
    await app.close();
  }
});
