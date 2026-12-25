import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { APPROVED_OPERATOR_ITEMS } from '../../../src/renderer/src/motion/operator/operator-items';
import type { OperatorItem } from '../../../src/renderer/src/motion/operator/operator-runtime';
import { framePeriod } from '../../../src/shared/slides/motion-measure';
import { launchApp as launchNative, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { operatorBudgetFaults, type QaOperatorBudget } from '../top-bar-and-tools/operator-budget';
import {
  operatorFrameFaults,
  operatorMotionFaults,
  type QaOperatorEffect,
  type QaOperatorFrames,
  type QaOperatorMotionObservation,
} from '../top-bar-and-tools/operator-motion-guards';
import { CI_WINDOW, sizeOperatorWindow } from './seeing/window-size';

/*
 * sc-opmo (alpha.29 scope rows 9 and 10): native evidence for the 14 operator motions and the editor Inspector's
 * D-01, collected from the built app's real document and fed into the QA guards (operator-motion-guards.ts,
 * operator-budget.ts) unchanged. Every counter comes from the installed owner's own observation or from this
 * collector's hooks, started before the effect; nothing unobserved is reported as zero.
 */

export const OPERATOR_OWNER = 'drashti.operator-motion.observation';
export const EDITOR_OWNER = 'drashti.editor-toggle-motion.observation';

export interface MotionRun {
  label: 'Bold' | 'Calm' | 'saved Reduced' | 'system Reduced';
  saved: 'lively' | 'calm' | 'off';
  systemReduced: boolean;
}
/** Bold, Calm, the saved Reduced (Off) and the computer's own reduce-motion over a saved Bold. */
export const MOTION_RUNS: readonly MotionRun[] = [
  { label: 'Bold', saved: 'lively', systemReduced: false },
  { label: 'Calm', saved: 'calm', systemReduced: false },
  { label: 'saved Reduced', saved: 'off', systemReduced: false },
  { label: 'system Reduced', saved: 'lively', systemReduced: true },
];
export const isReduced = (run: MotionRun): boolean => run.saved === 'off' || run.systemReduced;
export const ownerMode = (run: MotionRun): 'lively' | 'calm' | 'off' => (isReduced(run) ? 'off' : run.saved);

export interface OwnerObservation {
  mode?: 'lively' | 'calm' | 'off';
  systemReduced: boolean;
  recentInput: 'pointer' | 'keyboard' | 'none';
  finePointer?: boolean;
  sinceShow?: number;
  factoryStarts: number;
  animationFactoryStarts?: number;
  knobAnimationStarts: number;
  timerStarts: number;
  frameStarts: number;
  activeTransient: number;
  activeAmbient: number;
  activeTimers: number;
  activeFrames: number;
  peakTransient: number;
  peakAmbient: number;
  paintNodes: number;
}

/** The installed owner's own counters; a missing owner or counter fails rather than becoming zero. */
export async function owner(page: Page, key = OPERATOR_OWNER): Promise<OwnerObservation> {
  const value = await page.evaluate((symbol) => {
    const read: unknown = Reflect.get(document.documentElement, Symbol.for(symbol));
    return typeof read === 'function' ? (read as () => OwnerObservation)() : null;
  }, key);
  return validOwner(value, key);
}

/** An owner's observation, with every counter a number. */
export function validOwner(value: OwnerObservation | null, key = OPERATOR_OWNER): OwnerObservation {
  expect(value, `the actual ${key} owner is installed`).not.toBeNull();
  if (!value) throw new Error(`Missing ${key}`);
  for (const counter of [
    'factoryStarts',
    'knobAnimationStarts',
    'timerStarts',
    'frameStarts',
    'activeTransient',
    'activeAmbient',
    'activeTimers',
    'activeFrames',
    'peakTransient',
    'peakAmbient',
    'paintNodes',
  ] as const)
    expect(Number.isFinite(value[counter]), `observed ${counter}`).toBe(true);
  return value;
}

/** Every owned effect released: no lease, timer, frame loop or paint node left. */
export async function ownerIdle(page: Page, key = OPERATOR_OWNER, ambient = 0): Promise<void> {
  await expect
    .poll(async () => {
      const o = await owner(page, key);
      return [o.activeTransient, o.activeAmbient, o.activeTimers, o.activeFrames, o.paintNodes];
    })
    .toEqual([0, ambient, 0, 0, ambient]);
}

/** An explicit profile is never enrolled in the general fixture's passing-profile sweep. */
export async function launchMotionApp(
  env: Record<string, string> = {},
): Promise<{ app: ElectronApplication; win: Page }> {
  const folder = test.info().outputPath('profiles');
  mkdirSync(folder, { recursive: true });
  const { app } = await launchNative(
    { DRASHTI_TEST_GPU_COMPOSITING: 'enabled', ...env },
    mkdtempSync(join(folder, 'profile-')),
  );
  // GitHub's Windows asks for reduced motion, and there nothing of this would play: every window is told that this computer
  // does not, as an operator's says, until a spec asks for Reduced.
  app.on(
    'window',
    (page) => void page.emulateMedia({ reducedMotion: 'no-preference' }).catch(() => undefined),
  );
  const win = await operatorPage(app);
  // GitHub's Windows asks for reduced motion. A test about that asks for it itself, once this has started.
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  await operatorReady(win);
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await win.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMoving(false))).toEqual({
    ok: true,
  });
  await expect(win.locator('html')).toHaveAttribute('data-moving', 'off');
  return { app, win };
}

/** The saved Motion choice through the app's own bridge, and the computer's reduce-motion as Chromium reports it. */
export async function applyRun(win: Page, run: MotionRun): Promise<void> {
  expect(
    await win.evaluate((m) => (globalThis as PageGlobals).drashti.appearance.setMotion(m), run.saved),
  ).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-interface-motion', run.saved);
  await win.emulateMedia({ reducedMotion: run.systemReduced ? 'reduce' : 'no-preference' });
  await expect
    .poll(() => win.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches))
    .toBe(run.systemReduced);
}

/** One Element.animate call, as the app's Motion made it, with how its playback ended. */
export interface NativeCall {
  paintKind: string | null;
  /** Console's own motion that the same press starts beside this one, by the name its case gives it (alpha.31). */
  beside: string | null;
  protected: boolean;
  properties: string[];
  finals: Record<string, string>;
  /** The width and height (px) it had as the call was made: a cut is written in shares of them (motion/showpieces/cut.ts). */
  box?: readonly [number, number];
  durationMs: number | null;
  delayMs: number;
  easing: string | null;
  hostTestId: string | null;
  hostRole: string | null;
  hostId: string;
  /** The same number for every call on one host element (a retarget replaces its earlier lease). */
  hostKey: number;
  /** The host is one of this case's own (its selector), so the call is the motion under test. */
  own: boolean;
  watched: boolean;
  connected: boolean;
  status: 'running' | 'finished' | 'cancelled';
  opened: boolean;
  startedAt: number;
  endedAt: number | null;
  owner: OwnerObservation | null;
}
export interface NativeEvidence {
  calls: NativeCall[];
  frames: number[];
  changes: number[];
  presses: { type: string; at: number }[];
  peaks: { activeTransient: number; activeAmbient: number; activeFrames: number; activeTimers: number };
  effects: QaOperatorEffect[];
  movedWatched: number;
  movedProtected: number;
  changedWords: number;
  /** Frames whose boxes were compared with the frame before (no native change between them). */
  comparedFrames: number;
  hiddenPaint: number;
  webglContexts: number;
  persistentWillChanges: number;
  lingeringAnimations: number;
  hostStylesRestored: boolean;
  /** Each watched native target whose own style is not as it was, its style before and after (for the report). */
  styleEnds: { target: string; before: string; after: string }[];
  /** The owner's observation in the frame the evidence ended (null without an owner's key), and when, on the calls' clock. */
  ownerAtEnd: OwnerObservation | null;
  endedAt: number;
  /** The page's own frames and visibility beside the record's (pageGaps). */
  page: PageDraws;
}

/**
 * The page's own frames and visibility, beside the record's (the lead, 16 Dec): a frame loop of its own on the page's
 * requestAnimationFrame as the evidence began (before any test holds it), and a sample every 100 ms, and at each
 * visibility change, of document.hidden, the window's data-window-visible and its focus. Where the record has no
 * frame for 750 ms, they say whether the page drew nothing or the record missed it (pageGaps).
 */
export interface PageDraws {
  frames: number[];
  /** [at, hidden (1 or 0), data-window-visible ('' without one), focused (1 or 0)]. */
  samples: [number, number, string, number][];
}

/** A stretch of the evidence with no recorded frame, and what the page itself did in it. */
export interface PageGap {
  from: number;
  to: number;
  ms: number;
  /** The page's own frames inside it: none, the page drew nothing; some, the record missed them. */
  pageFrames: number;
  samples: number;
  hidden: number;
  unfocused: number;
  windowVisible: string[];
}

/**
 * Each stretch of `minMs` or more with no recorded frame, from the evidence's first frame to its end, with the page's
 * own frames and visibility samples inside it (a runner's stall, or a record that missed what the page drew).
 */
export function pageGaps(e: Pick<NativeEvidence, 'frames' | 'endedAt' | 'page'>, minMs = 750): PageGap[] {
  const marks = [...e.frames, e.endedAt];
  const gaps: PageGap[] = [];
  for (let i = 1; i < marks.length; i++) {
    const from = marks[i - 1] ?? 0;
    const to = marks[i] ?? 0;
    if (to - from < minMs) continue;
    const inside = (at: number) => at > from && at < to;
    const samples = e.page.samples.filter(([at]) => inside(at));
    gaps.push({
      from,
      to,
      ms: Math.round(to - from),
      pageFrames: e.page.frames.filter(inside).length,
      samples: samples.length,
      hidden: samples.filter(([, hidden]) => hidden === 1).length,
      unfocused: samples.filter(([, , , focused]) => focused === 0).length,
      windowVisible: [...new Set(samples.map(([, , visible]) => visible))],
    });
  }
  return gaps;
}

interface Collector {
  calls: NativeCall[];
  frames: number[];
  changes: number[];
  presses: { type: string; at: number }[];
  peaks: NativeEvidence['peaks'];
  effects: Map<Element, QaOperatorEffect>;
  watched: { node: Element; box: DOMRect; text: string; style: string }[];
  protectedBoxes: { node: Element; box: DOMRect }[];
  moved: Set<Element>;
  movedProtected: Set<Element>;
  hidden: Set<Element>;
  webgl: number;
  last: string;
  rebase: boolean;
  compared: number;
  raf: number | null;
  animations: { animation: Animation; target: Element; beside: boolean }[];
  page: PageDraws;
  restore: () => void;
}

/**
 * Start collecting before the effect: every Element.animate call (with its end), every frame's paint, the owner's
 * peaks, the effect styles on each paint node, any WebGL context, the watched native targets' and every show
 * control's boxes, and the press times of the named events. `watch` marks the native targets of this case.
 */
export async function beginEvidence(
  page: Page,
  watch: Locator[],
  pressTypes: readonly string[],
  own: string,
  key = OPERATOR_OWNER,
  /** Its selector, by its name. */
  beside: Readonly<Record<string, string>> = {},
): Promise<OwnerObservation | null> {
  await watchTargets(page, watch);
  return page.evaluate(
    async ({ symbol, types, ownSelector, besides }) => {
      const w = globalThis as typeof globalThis & { opmoEvidence?: Collector; opmoWatch?: Element[] };
      if (w.opmoEvidence) throw new Error('sc-opmo evidence already running');
      const read = () => {
        const fn: unknown = Reflect.get(document.documentElement, Symbol.for(symbol));
        return typeof fn === 'function' ? (fn as () => OwnerObservation)() : null;
      };
      // It begins in a frame where the owner is idle, as it ends, so a motion that comes round again by itself
      // (M1-10's next second) never holds a native target as its style and box are first read; after 3 s it begins
      // anyway, and the idle checks say so.
      const until = performance.now() + 3000;
      await new Promise<void>((done) => {
        const check = () => {
          const o = read();
          const idle =
            o !== null &&
            [o.activeTransient, o.activeAmbient, o.activeTimers, o.activeFrames, o.paintNodes].every(
              (n) => n === 0,
            );
          if (idle || performance.now() > until) done();
          else requestAnimationFrame(check);
        };
        check();
      });
      const epoch = (t: number) => performance.timeOrigin + t;
      const hostKeys = new WeakMap<Element, number>();
      let hosts = 0;
      const hostKey = (host: Element | null) => {
        if (!host) return 0;
        const known = hostKeys.get(host);
        if (known !== undefined) return known;
        hosts++;
        hostKeys.set(host, hosts);
        return hosts;
      };
      const watched = (w.opmoWatch ?? []).map((node) => ({
        node,
        box: node.getBoundingClientRect(),
        text: node.textContent,
        style: node instanceof HTMLElement ? node.style.cssText : '',
      }));
      const protectedBoxes = [...document.querySelectorAll('[data-show-control]')].map((node) => ({
        node,
        box: node.getBoundingClientRect(),
      }));
      const c: Collector = {
        calls: [],
        frames: [],
        changes: [],
        presses: [],
        peaks: { activeTransient: 0, activeAmbient: 0, activeFrames: 0, activeTimers: 0 },
        effects: new Map(),
        watched,
        protectedBoxes,
        moved: new Set(),
        movedProtected: new Set(),
        hidden: new Set(),
        webgl: 0,
        last: '',
        rebase: false,
        compared: 0,
        raf: null,
        animations: [],
        page: { frames: [], samples: [] },
        restore: () => undefined,
      };
      w.opmoEvidence = c;
      const press = (event: Event) => {
        c.presses.push({ type: event.type, at: epoch(event.timeStamp) });
      };
      for (const type of types) window.addEventListener(type, press, true);
      const nativeAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as
        Element['animate'] | undefined;
      const nativeContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')
        ?.value as HTMLCanvasElement['getContext'] | undefined;
      if (!nativeAnimate || !nativeContext) throw new Error('Native animation observation unavailable');
      Element.prototype.animate = function (this: Element, keyframes, options) {
        const list = Array.isArray(keyframes) ? keyframes : [];
        const record = Array.isArray(keyframes) ? null : (keyframes ?? null);
        const properties = [
          ...new Set(
            (record ? Object.keys(record) : list.flatMap((frame) => Object.keys(frame))).filter(
              (k) => !['offset', 'easing', 'composite'].includes(k),
            ),
          ),
        ];
        const finals: Record<string, string> = {};
        for (const property of properties) {
          const values = record
            ? ([] as unknown[]).concat((record as Record<string, unknown>)[property])
            : list
                .map((frame) => (frame as Record<string, unknown>)[property])
                .filter((v) => v !== undefined);
          finals[property] = String(values.at(-1));
        }
        const timing = typeof options === 'number' ? { duration: options } : (options ?? {});
        const paint = this.closest('[data-operator-motion-paint]');
        const host =
          paint?.getAttribute('data-operator-motion-paint') === 'knob'
            ? paint.closest('button')
            : paint?.getAttribute('data-operator-motion-paint') === 'digit'
              ? (paint.parentElement?.parentElement ?? null)
              : (paint?.parentElement ?? null);
        const watchedHost = (w.opmoWatch ?? []).some(
          (node) => host !== null && (node === host || node.contains(host) || host.contains(node)),
        );
        const size = this.getBoundingClientRect();
        const call: NativeCall = {
          paintKind: paint?.getAttribute('data-operator-motion-paint') ?? null,
          beside: paint ? null : (besides.find(([, at]) => this.matches(at))?.[0] ?? null),
          protected:
            this.closest('[data-show-control], [data-a11y-picture], body.output') !== null ||
            this.querySelector('[data-show-control], [data-a11y-picture]') !== null,
          properties,
          finals,
          box: [size.width, size.height],
          durationMs: typeof timing.duration === 'number' ? timing.duration : null,
          delayMs: typeof timing.delay === 'number' ? timing.delay : 0,
          easing: typeof timing.easing === 'string' ? timing.easing : null,
          hostTestId: host?.closest('[data-testid]')?.getAttribute('data-testid') ?? null,
          hostRole: host?.getAttribute('role') ?? null,
          hostId: host?.id ?? '',
          hostKey: hostKey(host),
          own: host?.matches(ownSelector) ?? false,
          watched: watchedHost,
          connected: this.isConnected,
          status: 'running',
          opened: document.documentElement.hasAttribute('data-opened'),
          startedAt: epoch(performance.now()),
          endedAt: null,
          owner: read(),
        };
        c.calls.push(call);
        const animation = nativeAnimate.call(this, keyframes, options);
        c.animations.push({ animation, target: this, beside: call.beside !== null });
        animation.finished.then(
          () => {
            call.status = 'finished';
            call.endedAt = epoch(performance.now());
          },
          () => {
            call.status = 'cancelled';
            call.endedAt = epoch(performance.now());
          },
        );
        return animation;
      };
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        configurable: true,
        writable: true,
        value: function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
          if (/webgl/iu.test(type)) c.webgl++;
          return Reflect.apply(nativeContext, this, [type, ...rest]) as unknown;
        },
      });
      const differs = (a: DOMRect, b: DOMRect) =>
        Math.abs(a.x - b.x) > 0.01 ||
        Math.abs(a.y - b.y) > 0.01 ||
        Math.abs(a.width - b.width) > 0.01 ||
        Math.abs(a.height - b.height) > 0.01;
      const running = (node: Element) => node.getAnimations().some((a) => a.playState === 'running');
      const isPaint = (node: Node) =>
        node instanceof Element && node.closest('[data-operator-motion-paint]') !== null;
      const tick = (at: number) => {
        // Chromium can run a frame's callbacks twice with the same begin-frame time (no new frame is made): a frame
        // counts once, when its time moves on.
        const time = epoch(at);
        if (time > (c.frames.at(-1) ?? -Infinity)) c.frames.push(time);
        const paints = [...document.querySelectorAll<HTMLElement>('[data-operator-motion-paint]')];
        const signature = paints
          .map((node) => {
            const style = getComputedStyle(node);
            const transform = style.transform;
            if (!c.effects.has(node))
              c.effects.set(node, {
                target: node.getAttribute('data-operator-motion-paint') ?? 'paint',
                running: false,
                durationMs: 0,
                filter: 'none',
                backdropFilter: 'none',
                maskImage: 'none',
                perspective: 'none',
                transformIs2D: true,
              });
            const effect = c.effects.get(node);
            if (effect) {
              const running = node.getAnimations().filter((a) => a.playState === 'running');
              effect.running ||= running.length > 0;
              for (const a of running) {
                const d = a.effect?.getComputedTiming().duration;
                if (typeof d === 'number') effect.durationMs = Math.max(effect.durationMs, d);
              }
              for (const [key, value] of [
                ['filter', style.filter],
                ['backdropFilter', style.backdropFilter],
                ['maskImage', style.maskImage],
                ['perspective', style.perspective],
              ] as const)
                if (value !== 'none') effect[key] = value;
              if (transform !== 'none' && !new DOMMatrixReadOnly(transform).is2D)
                effect.transformIs2D = false;
            }
            const box = node.getBoundingClientRect();
            if (
              running(node) &&
              (box.right <= 0 ||
                box.bottom <= 0 ||
                box.left >= innerWidth ||
                box.top >= innerHeight ||
                node.closest('[hidden], [inert]:not([data-operator-motion-paint])') !== null)
            )
              c.hidden.add(node);
            return `${transform}|${style.opacity}|${box.x.toFixed(1)},${box.y.toFixed(1)}`;
          })
          .join(';');
        if (signature !== c.last && c.changes.at(-1) !== c.frames.length - 1)
          c.changes.push(c.frames.length - 1);
        c.last = signature;
        // A native change (a sheet mounting, a notice pushing its row down, a Layout change, a scroll) moves boxes by
        // itself, at once: boxes are measured again from that frame. So does the app's own CSS motion (a transition or
        // a keyframe animation on its own elements, never the paint's, which the owner plays through animate()). A box
        // that moves between two frames with neither between them is moved by the operator's motion, and counts.
        const nativeMoving = document
          .getAnimations()
          .some(
            (a) =>
              (a instanceof CSSTransition || a instanceof CSSAnimation) &&
              a.playState === 'running' &&
              !(a.effect instanceof KeyframeEffect && a.effect.target !== null && isPaint(a.effect.target)),
          );
        if (nativeMoving) c.rebase = true;
        // With no operator paint in the page and none of its animations running, nothing of the operator's is there
        // to move a box: a move then is the app's own (a rule set through the CSSOM, which no observer sees).
        const operatorPresent =
          document.querySelector('[data-operator-motion-paint]') !== null ||
          c.animations.some(({ animation }) => animation.playState === 'running');
        if (!operatorPresent) c.rebase = true;
        if (c.rebase) {
          c.rebase = false;
          for (const item of [...c.watched, ...c.protectedBoxes])
            item.box = item.node.getBoundingClientRect();
        } else {
          c.compared++;
          for (const item of c.watched)
            if (item.node.isConnected && differs(item.node.getBoundingClientRect(), item.box))
              c.moved.add(item.node);
          for (const item of c.protectedBoxes)
            if (item.node.isConnected && differs(item.node.getBoundingClientRect(), item.box))
              c.movedProtected.add(item.node);
        }
        const o = read();
        if (o)
          for (const key of ['activeTransient', 'activeAmbient', 'activeFrames', 'activeTimers'] as const)
            c.peaks[key] = Math.max(c.peaks[key], o[key]);
        c.raf = requestAnimationFrame(tick);
      };
      const layout = new MutationObserver((records) => {
        for (const record of records) {
          if (isPaint(record.target)) continue;
          if (
            record.type === 'childList' &&
            [...record.addedNodes, ...record.removedNodes].every(
              (node) => node instanceof Element && node.hasAttribute('data-operator-motion-paint'),
            )
          )
            continue;
          c.rebase = true;
        }
      });
      layout.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
      const moved = () => {
        c.rebase = true;
      };
      // A picture arriving lays its box out again, and so does a font.
      for (const type of ['scroll', 'resize', 'load']) window.addEventListener(type, moved, true);
      document.fonts.addEventListener('loadingdone', moved);
      c.raf = requestAnimationFrame(tick);
      // The page's own frames and visibility beside the record (PageDraws): its own loop on the page's frame callback
      // as it is now, before any test holds it, doing nothing a frame could throw on.
      const pageFrame = window.requestAnimationFrame.bind(window);
      const pageCancel = window.cancelAnimationFrame.bind(window);
      let pageRaf = 0;
      const drawn = (at: number) => {
        c.page.frames.push(epoch(at));
        pageRaf = pageFrame(drawn);
      };
      pageRaf = pageFrame(drawn);
      const sample = () => {
        c.page.samples.push([
          epoch(performance.now()),
          document.hidden ? 1 : 0,
          document.documentElement.dataset['windowVisible'] ?? '',
          document.hasFocus() ? 1 : 0,
        ]);
      };
      sample();
      const sampling = window.setInterval(sample, 100);
      document.addEventListener('visibilitychange', sample);
      c.restore = () => {
        pageCancel(pageRaf);
        window.clearInterval(sampling);
        document.removeEventListener('visibilitychange', sample);
        layout.disconnect();
        for (const type of ['scroll', 'resize', 'load']) window.removeEventListener(type, moved, true);
        document.fonts.removeEventListener('loadingdone', moved);
        if (c.raf !== null) cancelAnimationFrame(c.raf);
        for (const type of types) window.removeEventListener(type, press, true);
        Element.prototype.animate = nativeAnimate;
        Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
          configurable: true,
          writable: true,
          value: nativeContext,
        });
      };
      return read();
    },
    { symbol: key, types: [...pressTypes], ownSelector: own, besides: Object.entries(beside) },
  );
}

/** Mark the native targets this case must keep still (their boxes, words and inline style). */
export async function watchTargets(page: Page, targets: Locator[]): Promise<void> {
  await page.evaluate(() => {
    (globalThis as typeof globalThis & { opmoWatch?: Element[] }).opmoWatch = [];
  });
  for (const target of targets)
    await target.evaluate((node) => {
      (globalThis as typeof globalThis & { opmoWatch?: Element[] }).opmoWatch?.push(node);
    });
}

/**
 * Ends the evidence. With an owner's key, it ends in the same frame the page sees that owner idle (no transient,
 * ambient, timer, frame loop or paint), so a motion that comes round again by itself (M1-10's next second) is not
 * caught half-way by the round trip from the test; after 3 s it ends anyway, and the idle checks after it say so.
 */
/** The evidence as it stands, while it goes on: its frames, presses and calls so far. */
export async function evidenceSoFar(
  page: Page,
): Promise<Pick<NativeEvidence, 'frames' | 'presses' | 'calls'>> {
  return page.evaluate(() => {
    const c = (globalThis as typeof globalThis & { opmoEvidence?: Collector }).opmoEvidence;
    if (!c) throw new Error('sc-opmo evidence was never started');
    return { frames: [...c.frames], presses: [...c.presses], calls: [...c.calls] };
  });
}

export async function endEvidence(page: Page, key?: string): Promise<NativeEvidence> {
  return page.evaluate(async (symbol) => {
    const w = globalThis as typeof globalThis & { opmoEvidence?: Collector; opmoWatch?: Element[] };
    const c = w.opmoEvidence;
    if (!c) throw new Error('sc-opmo evidence was never started');
    const observe = () => {
      if (symbol === null) return null;
      const read: unknown = Reflect.get(document.documentElement, Symbol.for(symbol));
      return typeof read === 'function' ? (read as () => OwnerObservation)() : null;
    };
    if (symbol !== null) {
      const idle = () => {
        const o = observe() as Record<string, number> | null;
        return (
          o !== null &&
          [
            o['activeTransient'],
            o['activeAmbient'],
            o['activeTimers'],
            o['activeFrames'],
            o['paintNodes'],
          ].every((n) => n === 0) &&
          // Console's own motion beside it is judged once it has ended too (alpha.31).
          c.animations.every((a) => !a.beside || a.animation.playState !== 'running')
        );
      };
      const until = performance.now() + 3000;
      await new Promise<void>((done) => {
        const check = () => {
          if (idle() || performance.now() > until) done();
          else requestAnimationFrame(check);
        };
        check();
      });
    }
    c.restore();
    delete w.opmoEvidence;
    const lingering = c.animations.filter(
      ({ animation, target }) => animation.playState === 'running' && !target.isConnected,
    ).length;
    const touched = new Set<Element>([...c.watched.map((item) => item.node)]);
    const persistent = [...touched, ...document.querySelectorAll('[data-operator-motion-paint]')].filter(
      (node) => node.isConnected && getComputedStyle(node).willChange !== 'auto',
    ).length;
    const restored = c.watched.every(
      (item) => !(item.node instanceof HTMLElement) || item.node.style.cssText === item.style,
    );
    return {
      calls: c.calls,
      frames: c.frames,
      changes: c.changes,
      presses: c.presses,
      peaks: c.peaks,
      effects: [...c.effects.values()],
      movedWatched: c.moved.size,
      movedProtected: c.movedProtected.size,
      changedWords: c.watched.filter((item) => item.node.isConnected && item.node.textContent !== item.text)
        .length,
      comparedFrames: c.compared,
      hiddenPaint: c.hidden.size,
      webglContexts: c.webgl,
      persistentWillChanges: persistent,
      lingeringAnimations: lingering,
      hostStylesRestored: restored,
      styleEnds: c.watched
        .filter((item) => item.node instanceof HTMLElement && item.node.style.cssText !== item.style)
        .map((item) => ({
          target: item.node.getAttribute('data-testid') ?? item.node.tagName,
          before: item.style,
          after: (item.node as HTMLElement).style.cssText,
        })),
      ownerAtEnd: observe(),
      endedAt: performance.timeOrigin + performance.now(),
      page: c.page,
    };
  }, key ?? null);
}

/** The approved token-backed length of each of an item's channels in this mode, read from the live document. */
export async function approvedChannels(
  page: Page,
  item: Exclude<OperatorItem, 'D-01'>,
  mode: 'lively' | 'calm',
  triggers: readonly string[],
): Promise<{ target: string; property: string; durationMs: number; token: string; spring: boolean }[]> {
  const channels = APPROVED_OPERATOR_ITEMS[item][mode === 'lively' ? 'bold' : 'calm'].filter((channel) =>
    triggers.includes(channel.trigger),
  );
  const tokens = await page.evaluate(
    (names) =>
      names.map((name) => {
        const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        const value = Number.parseFloat(raw);
        return Number.isFinite(value) ? value * (raw.endsWith('ms') ? 1 : 1000) : NaN;
      }),
    channels.flatMap((channel) => [
      channel.durationToken,
      channel.settleDeadlineToken ?? channel.durationToken,
    ]),
  );
  return channels.map((channel, i) => ({
    target: channel.target,
    property: channel.property,
    durationMs: Math.min(tokens[2 * i] ?? NaN, tokens[2 * i + 1] ?? NaN),
    token: channel.durationToken,
    spring: channel.easingToken === 'spring-snappy',
  }));
}

/** The largest value a linear() easing reaches, as a percentage over 1 (a spring's overshoot); 0 for a curve. */
export function overshootPercent(easing: string | null): number {
  if (!easing?.startsWith('linear(')) return 0;
  const values = easing
    .slice(7, -1)
    .split(',')
    .map((part) => Number.parseFloat(part.trim().split(/\s+/u)[0] ?? ''))
    .filter(Number.isFinite);
  // linear() carries four decimals: read the peak as WAAPI has it, so 1.02 is exactly 2 %.
  return Math.max(0, (Math.round(Math.max(...values) * 10000) - 10000) / 100);
}

export interface GuardFeed {
  name: string;
  run: MotionRun;
  before: OwnerObservation;
  after: OwnerObservation;
  evidence: NativeEvidence;
  /** The approved channels this case played, token-backed (empty in Reduced). */
  declared: { property: string; durationMs: number; token: string; spring: boolean }[];
  /** The press that starts the case (its event type), or null where the owner is fed by a state change. */
  pressType: string;
  setMs: number;
  /** Starts inside the show's quiet window where the owner does not report its own show clock (the editor). */
  quietStarts?: number;
}

/** The guards fed from the native run: [motion faults, budget faults, frame faults, the frame sample]. */
export function guardFaults(feed: GuardFeed): {
  motion: string[];
  budget: string[];
  frames: string[];
  sample: QaOperatorFrames;
} {
  const { evidence: e, before, after, run } = feed;
  const reduced = isReduced(run);
  const observation: QaOperatorMotionObservation = {
    choice: run.saved,
    prefersReducedMotion: run.systemReduced,
    activeTimelines: e.peaks.activeTransient + e.peaks.activeAmbient,
    activeFrameLoops: e.peaks.activeFrames,
    webglContexts: e.webglContexts,
    effects: e.effects,
  };
  const delta = (k: 'factoryStarts' | 'timerStarts' | 'frameStarts') => after[k] - before[k];
  const starts = e.calls.length;
  const budget: QaOperatorBudget = {
    // The owner's lifetime peak counts here only when it rose during this run.
    transientTargets: Math.max(
      e.peaks.activeTransient,
      after.peakTransient > before.peakTransient ? after.peakTransient : 0,
    ),
    ambientTargets: e.peaks.activeAmbient,
    staggerMembers: 0,
    staggerGroupMs: 0,
    protectedMovingTargets: e.movedProtected,
    movingHitBoxes: e.movedWatched,
    nonPaintTargets: e.calls.filter((call) => call.paintKind === null && !call.beside).length,
    startsBeforeSettle: e.calls.filter((call) => !call.opened).length,
    startsInShowQuietWindow:
      feed.quietStarts ??
      e.calls.filter((call) => call.owner?.sinceShow === undefined || call.owner.sinceShow <= 800).length,
    hiddenOrOffscreenInstances: e.hiddenPaint,
    unmountedInstances: e.lingeringAnimations,
    reducedFactoriesStarted: reduced ? delta('factoryStarts') : 0,
    reducedTracksCreated: reduced ? starts : 0,
    reducedRafsScheduled: reduced ? delta('frameStarts') : 0,
    pointerStartsWithoutFineHover: e.calls.filter((call) => call.owner?.finePointer === false).length,
    pointerStartsFromKeyboard: e.calls.filter((call) => call.owner?.recentInput === 'keyboard').length,
    persistentWillChanges: e.persistentWillChanges,
    calmOrGpuFallbackAmbientTargets: run.saved === 'calm' ? e.peaks.activeAmbient : 0,
    transients: feed.declared
      .filter((d) => d.token !== '--dur-breath')
      .map((d) => ({
        durationMs: d.durationMs,
        durationToken: d.token,
        spring: d.spring ? 'spring-snappy' : null,
        overshootPercent: d.spring ? Math.max(0, ...e.calls.map((call) => overshootPercent(call.easing))) : 0,
      })),
  };
  const pressAt = e.presses.find((p) => p.type === feed.pressType)?.at ?? e.frames[0] ?? NaN;
  const periodMs = framePeriod(e.frames);
  const sample: QaOperatorFrames = {
    name: feed.name,
    record: { frames: e.frames, changes: e.changes },
    windows: [{ pressAt, until: (e.frames.at(-1) ?? pressAt) + 2 * periodMs }],
    periodMs,
    setMs: feed.setMs,
    reduced,
  };
  return {
    motion: operatorMotionFaults(observation),
    budget: operatorBudgetFaults(budget),
    frames: operatorFrameFaults(sample),
    sample,
  };
}
