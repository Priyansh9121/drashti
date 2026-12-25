import type { ElectronApplication, Page } from '@playwright/test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { withoutFirstKinds } from '../helpers/first-kinds-held';
import {
  closeLibrary,
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { mouseDrag } from '../helpers/mouse-drag';
import { pauseStructuralArrival, watchStructuralCss } from './motionpanels-arrival';
import {
  prepareStructuralFrameMarker,
  structuralFrameMatches,
  waitForStructuralPaint,
} from './motionpanels-rendering';
import { makeTestImage } from '../helpers/shows/test-media';

interface MotionRecord {
  name: string;
  target: string;
  unsafe: boolean;
  /** What is drawn on a playlist's row comes in over its button, which stands still (comesInOnRow below). */
  rowPaint?: true;
}
/** What moved, named for a failure's attachment: never compared, only read when a stillness check fails. */
interface Named {
  tag: string;
  classes: string;
  /** The nearest testid and role at or above it (in its own tree: a closed root's copy names its host instead). */
  testid: string | null;
  role: string | null;
  /** The keyframes' properties (WAAPI), or a CSS animation's or transition's name. */
  keyframes: string[];
  host: string | null;
}
interface Probe {
  motionpanels: {
    records: MotionRecord[];
    named: Named[];
    describe: (target: Element, keyframes: string[]) => Named;
    exits: { kind: string; inert: boolean; clipped: boolean }[];
    /** Playlist rows whose own button did not stay where it was while what is drawn on it came in. */
    shifted: string[];
    lastShow: number;
  };
}

/** Watch from inside the renderer, including animations that finish before a CI click returns. */
async function watch(win: Page) {
  const record = await win.evaluateHandle(() => {
    const near = (target: Element, attribute: string) =>
      target.closest(`[${attribute}]`)?.getAttribute(attribute) ?? null;
    const describe = (target: Element, keyframes: string[]): Named => {
      const root = target.getRootNode();
      const host = root instanceof ShadowRoot ? root.host : null;
      return {
        tag: target.tagName,
        classes: typeof target.className === 'string' ? target.className : '',
        testid: near(target, 'data-testid'),
        role: near(target, 'role'),
        keyframes,
        host: host
          ? `${host.tagName}${host instanceof HTMLElement && host.dataset['leavingHost'] ? ` (leaving ${host.dataset['leavingHost']})` : ''}`
          : null,
      };
    };
    const probe = {
      lastShow: performance.now(),
      records: [] as MotionRecord[],
      named: [] as Named[],
      describe,
      exits: [] as { kind: string; inert: boolean; clipped: boolean }[],
      shifted: [] as string[],
    };
    (globalThis as unknown as Probe).motionpanels = probe;
    (globalThis as PageGlobals).drashti.engine.onMessage(() => {
      probe.lastShow = performance.now();
    });
    const record = (target: Element, name: string): boolean => {
      // The normal, unseen startup warm-up is independent of structural motion under test.
      if (target.closest('[data-warm-up], [data-chip-warm-up]')) return false;
      probe.records.push({
        name,
        target:
          target.getAttribute('data-structure-feedback') ??
          target.getAttribute('data-structure-row') ??
          target.getAttribute('data-testid') ??
          target.getAttribute('role') ??
          target.tagName,
        unsafe:
          target.closest('[data-show-control], body.output, [data-a11y-picture]') !== null ||
          target.querySelector('[data-show-control], [data-a11y-picture]') !== null,
      });
      return true;
    };
    /*
     * alpha.31: a playlist opened by the mouse comes in row by row (761c24115, motion/cards/cascade.ts), and a dropped row
     * says what it is as the card that brought it goes (8dcae11c2, motion/cards/drag-lift.ts). A playlist's row is a show
     * control, and what is pressed never moves: only its child that is drawn on it does, from one first frame of opacity
     * and translate (what the compositor does alone) to its place, within half a second, with nothing live. Anything
     * else in, on or round a show control, and any other property, place or time, is as unsafe as before.
     */
    const comesInOnRow = (target: Element, frames: object[], options: unknown): boolean => {
      const button = target.parentElement;
      if (!target.matches('[data-item-body]') || !button?.matches('[data-testid="playlist-item"]'))
        return false;
      const live = document.querySelector('[data-testid="live-status"]');
      if (!live || live.matches('[data-on-air]') || live.textContent.includes('Black-out')) return false;
      const [from] = frames as [{ offset?: number; opacity?: number; translate?: string }?];
      const time = options as KeyframeAnimationOptions;
      const only =
        Object.keys(from ?? {}).every((key) => ['offset', 'opacity', 'translate'].includes(key)) &&
        Object.keys(time).every((key) => ['duration', 'delay', 'easing', 'fill'].includes(key));
      return (
        frames.length === 1 &&
        only &&
        from?.offset === 0 &&
        from.opacity === 0 &&
        [undefined, '0 14px'].includes(from.translate) &&
        time.fill === 'backwards' &&
        (time.delay ?? 0) + Number(time.duration) <= 480
      );
    };
    /**
     * Where the button is in its own row: the slides of the item above may be read meanwhile and lay the row lower, which
     * no movement does, and a movement of the row itself or of its list is unsafe by what it holds.
     */
    const placeOf = (button: Element): number[] => {
      const at = button.getBoundingClientRect();
      const row = button.closest('li')?.getBoundingClientRect();
      return [at.left - (row?.left ?? 0), at.top - (row?.top ?? 0), at.width, at.height];
    };
    const animate = Reflect.get(Element.prototype, 'animate');
    Element.prototype.animate = function (keyframes, options) {
      if (record(this, 'waapi')) {
        const frames: object[] = Array.isArray(keyframes) ? keyframes : keyframes ? [keyframes] : [];
        const properties = [...new Set(frames.flatMap((frame) => Object.keys(frame)))].filter(
          (key) => !['offset', 'easing', 'composite'].includes(key),
        );
        probe.named.push(describe(this, properties));
        const button = this.parentElement;
        const made = probe.records.at(-1);
        if (button && made && comesInOnRow(this, frames, options)) {
          made.rowPaint = true;
          const from = placeOf(button);
          const played = animate.call(this, keyframes, options);
          const still = () => {
            if (placeOf(button).some((now, i) => Math.abs(now - (from[i] ?? 0)) > 0.01))
              probe.shifted.push(button.textContent);
          };
          still();
          void played.finished.then(still, () => undefined);
          return played;
        }
      }
      return animate.call(this, keyframes, options);
    };
    new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes)
          if (node instanceof HTMLElement && ['sheet', 'fold'].includes(node.dataset['leavingHost'] ?? ''))
            probe.exits.push({
              kind: node.dataset['leavingHost'] ?? '',
              inert: node.inert,
              clipped: node.style.clipPath !== '',
            });
    }).observe(document.body, { childList: true });
    return record;
  });
  const observer = await win.evaluateHandle(watchStructuralCss, record);
  await observer.dispose();
  await record.dispose();
}
const records = (win: Page) => win.evaluate(() => (globalThis as unknown as Probe).motionpanels.records);
/** Everything unsafe but what is drawn on a playlist's row as it comes in, and that no such row's button moved. */
async function onlyRowsPaint(win: Page, rows: number): Promise<void> {
  const unsafe = (await records(win)).filter((r) => r.unsafe);
  expect(unsafe.filter((r) => !r.rowPaint)).toEqual([]);
  expect(unsafe.length, 'what is drawn on a row comes in once').toBeLessThanOrEqual(rows);
  expect(
    await win.evaluate(() => (globalThis as unknown as Probe).motionpanels.shifted),
    'the place pressed stands still under it',
  ).toEqual([]);
}
const clear = (win: Page) =>
  win.evaluate(() => {
    (globalThis as unknown as Probe).motionpanels.records = [];
    (globalThis as unknown as Probe).motionpanels.named = [];
  });
/**
 * Only when a stillness check is about to fail: an attachment naming what moved (motionpanels :330's two DIVs on the Mac,
 * 16 Dec, named by nothing in its record). Each animation started since the last clear, and each running now (WAAPI,
 * CSS animation or transition): its tag, classes, nearest testid and role, and keyframes. It changes no check.
 */
async function nameWhatMoved(win: Page, at: string, moved: readonly MotionRecord[]): Promise<void> {
  if (moved.length === 0) return;
  const named = await win.evaluate(() => {
    const probe = (globalThis as unknown as Probe).motionpanels;
    const running = document.getAnimations().flatMap((animation) => {
      const effect = animation.effect;
      const target = effect instanceof KeyframeEffect ? effect.target : null;
      if (!target || !(effect instanceof KeyframeEffect)) return [];
      const names =
        animation instanceof CSSAnimation
          ? [`@keyframes ${animation.animationName}`]
          : animation instanceof CSSTransition
            ? [`transition ${animation.transitionProperty}`]
            : [...new Set(effect.getKeyframes().flatMap((frame) => Object.keys(frame)))].filter(
                (key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key),
              );
      return [{ ...probe.describe(target, names), playState: animation.playState }];
    });
    return { started: probe.named, running };
  });
  await test.info().attach(`${at}: what moved`, {
    body: JSON.stringify(named, null, 2),
    contentType: 'application/json',
  });
}

interface Made {
  kind: string;
  host: string;
}
/**
 * alpha.29's operator motion (847a5be00 "Add approved operator paint motion with strict safety gates"): every paint
 * layer as it is made, with the element it paints (operator-paint.ts appends it there; a close's ghost goes to the
 * body), and any alpha.28 structure mark (structure-motion.ts feedback), each kept though it may go at once.
 */
async function watchMade(win: Page) {
  await win.evaluate(() => {
    const made: { kind: string; host: string }[] = [];
    (globalThis as unknown as { motionpanelsMade: typeof made }).motionpanelsMade = made;
    new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          const mark = node.dataset['structureFeedback'];
          const kind =
            node.dataset['operatorMotionPaint'] ?? (mark === undefined ? undefined : `alpha.28 ${mark}`);
          if (kind === undefined) continue;
          const host = change.target instanceof HTMLElement ? change.target : document.body;
          made.push({ kind, host: host.dataset['testid'] ?? (host.id || host.tagName) });
        }
    }).observe(document.documentElement, { childList: true, subtree: true });
  });
}
const made = (win: Page) =>
  win.evaluate(() => (globalThis as unknown as { motionpanelsMade: Made[] }).motionpanelsMade);
const madeOn = async (win: Page, host: string) =>
  (await made(win)).filter((m) => m.host === host).map((m) => m.kind);
const clearMade = (win: Page) =>
  win.evaluate(() => {
    (globalThis as unknown as { motionpanelsMade: Made[] }).motionpanelsMade.length = 0;
  });

/** Every element a script moves from now on (Console's own motion, alpha.31), and how many of them match each selector. */
const watchConsoleMoves = (win: Page) =>
  win.evaluate(() => {
    const w = globalThis as unknown as { consoleMoved?: Element[] };
    if (w.consoleMoved) {
      w.consoleMoved.length = 0;
      return;
    }
    const moved: Element[] = (w.consoleMoved = []);
    const animate = Reflect.get(Element.prototype, 'animate');
    Element.prototype.animate = function (keyframes, options) {
      moved.push(this);
      return animate.call(this, keyframes, options);
    };
  });
const consoleMoves = (win: Page, selectors: string[]) =>
  win.evaluate(
    (all) =>
      all.map(
        (selector) =>
          (globalThis as unknown as { consoleMoved: Element[] }).consoleMoved.filter((node) =>
            node.matches(selector),
          ).length,
      ),
    selectors,
  );

/**
 * Observe the engine in this renderer, then establish an applied-state barrier with two reversible placeholder
 * show changes. Their revisions supersede a late initial snapshot. The quiet interval restarts on every received
 * engine update; a status bar alone says nothing about that initial snapshot or the last show change.
 */
async function structuralMotionReady(win: Page): Promise<void> {
  await expect(win.locator('html')).toHaveAttribute('data-opened', '');
  const probe = await win.evaluateHandle(() => {
    let last = performance.now();
    let rev = -1;
    const off = (globalThis as PageGlobals).drashti.engine.onMessage((message) => {
      last = performance.now();
      rev = message.rev;
    });
    return { sinceChange: () => performance.now() - last, revision: () => rev, off };
  });
  try {
    const before = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
    for (const on of [!before.state.blackout, before.state.blackout]) {
      const changed = await win.evaluate(
        (on) => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'setBlackout', on }),
        on,
      );
      if (!changed.ok) throw new Error(changed.message);
      await win.waitForFunction(({ probe, rev }) => probe.revision() >= rev, { probe, rev: changed.rev });
      const badge = win.getByTestId('live-status').getByText('Black-out', { exact: true });
      if (on) await expect(badge).toBeVisible();
      else await expect(badge).toHaveCount(0);
    }
    await win.waitForFunction(
      (sample) => document.documentElement.dataset['opened'] !== undefined && sample.sinceChange() > 800,
      probe,
    );
  } finally {
    await probe.evaluate((sample) => sample.off());
    await probe.dispose();
  }
}

/*
 * alpha.29 (lead-approved, 16 Dec): alpha.28's sheet arrivals (structure-sheet-in in Lively, structure-sheet-fade in
 * Calm, a sheet or fold exit copy) were replaced by the operator motion, 847a5be00: operator-motion.css stops the sheet's
 * own animations, fold.ts newMotionNow makes none while the layer owns motion, and its sheet motion is M1-06 "Library
 * and flow surface continuity" (operator-items.ts; operator-bindings.ts surfaceFor), a paint on the sheet's face. The
 * layer plays nothing for a keyboard cause (operator-runtime.ts allowed()), so the keyboard opening below makes no
 * motion in any scene, and a pointer opening paints the sheet once: Lively's channel, or Calm's in Calm and on a
 * computer without a graphics chip (operator-bindings.ts mode()), none in Off or reduced motion. A sheet's close makes
 * no ghost (only M1-07's and M1-08's do) and no exit copy.
 *
 * alpha.30 (c6209da78, the approved DESIGN.md "Movement"): with a chip, in Lively and in Calm, the sheet comes as Console's
 * own page (ui/buttons/use-console-page.ts), moved itself, once, for a pointer alone, and M1-06's face no longer plays beside it.
 * alpha.31 (e7ab34058; the lead's ruling, 23 Dec 2026): shut by the pointer in Lively it leaves as a dialog does, one ghost
 * over --dur-exit (M1-08's close, which Calm does not have); shut by a key it is gone at once.
 * And since 325d0ca11 (the owner's nine rules, 23 Dec: "expand the same element"; motion/showpieces/pour.ts) the Library grows out
 * of its button in Lively, still its own one movement, and shut by the pointer goes back into it: one inert copy over
 * 220 ms, in place of the ghost. A computer that draws slowly keeps the page and the ghost (motion/showpieces/showpiece.ts).
 */
const FOLDS = [{ kind: 'sheet', inert: true, clipped: false }];
for (const scene of [
  { name: 'Lively', motion: 'lively', page: 1, folds: [220] },
  { name: 'Lively on a slow computer', motion: 'lively', perf: 'light', page: 1, leaves: [150] },
  { name: 'Calm', motion: 'calm', page: 1 },
  { name: 'Off', motion: 'off', page: 0 },
  { name: 'reduced motion', motion: 'lively', reduced: true, page: 0 },
  { name: 'no chip', motion: 'lively', chip: 'disabled_software', page: 0, sheet: ['face'] },
].map((own) => ({
  chip: 'enabled',
  perf: 'capable',
  reduced: false,
  /** What is painted on the sheet as it comes; the ghosts' and the copies' own times as it goes. */
  sheet: [] as string[],
  leaves: [] as number[],
  folds: [] as number[],
  ...own,
  motion: own.motion as 'lively' | 'calm' | 'off',
}))) {
  test(`Library structure: ${scene.name}, immediate focus, safe exit and no replay`, async () => {
    const { app } = await launchApp({
      DRASHTI_TEST_GPU_COMPOSITING: scene.chip,
      DRASHTI_TEST_PERFORMANCE: scene.perf,
    });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await expect(win.locator('html')).toHaveAttribute('data-chip', scene.chip === 'enabled' ? 'yes' : 'no');
      await expect(win.locator('html')).toHaveAttribute('data-perf', scene.perf);
      await win.emulateMedia({ reducedMotion: scene.reduced ? 'reduce' : 'no-preference' });
      await win.evaluate(async (motion) => {
        await (globalThis as PageGlobals).drashti.appearance.setMotion(motion);
      }, scene.motion);
      await expect(win.locator('html')).toHaveAttribute('data-interface-motion', scene.motion);
      await structuralMotionReady(win);
      await watch(win);
      await watchMade(win);
      const pages = () => consoleMoves(win, ['[data-testid="library-sheet"]']);
      await watchConsoleMoves(win);
      await win.mouse.move(0, 0);
      await win.getByTestId('library-button').focus();
      await win.keyboard.press('Enter');
      await expect(win.locator('#library-search')).toBeFocused();
      await letTimePass(win, 600, 'a keyboard opening’s sheet motion would have started and ended');
      expect(
        (await records(win)).filter((r) => r.target === 'library-sheet').map((r) => r.name),
        'the sheet’s own animations',
      ).toEqual([]);
      expect(await madeOn(win, 'library-sheet'), 'a keyboard opening paints nothing').toEqual([]);
      expect(await pages(), 'a keyboard opening moves nothing').toEqual([0]);
      await win.getByTestId('library-close').press('Enter');
      await expect(win.getByTestId('library-button')).toBeFocused();
      await expect(win.getByTestId('library-sheet')).toHaveCount(0);
      const ghosts = async () => (await made(win)).filter((m) => m.kind === 'ghost').length;
      const exits = () => win.evaluate(() => (globalThis as unknown as Probe).motionpanels.exits);
      expect(await ghosts(), 'shut by a key it is gone at once').toBe(0);
      expect(await exits(), 'and leaves no copy').toEqual([]);
      // The pointer opening (Console's page, or the layer's arrival), then its pointer close.
      await watchConsoleMoves(win);
      await win.getByTestId('library-button').click();
      await expect(win.getByTestId('library-sheet')).toBeVisible();
      await letTimePass(win, 600, 'the sheet’s surface motion (--dur-panel) has started and ended');
      expect(await pages(), 'a pointer opening brings the page once').toEqual([scene.page]);
      expect(await madeOn(win, 'library-sheet'), 'and paints it only where no page comes').toEqual(
        scene.sheet,
      );
      /**
       * For 700 ms: how long each ghost's own animation is (its face's, the paint inside it: operator-bindings.ts), and how
       * long each copy that goes back into its button takes to be cut down to it (it is in a closed root, so as it is asked).
       */
      const leaving = win.evaluate(
        () =>
          new Promise<{ ghosts: number[]; folds: number[] }>((resolve) => {
            const seen = new Map<Animation, number>();
            const folds: number[] = [];
            const animate = Reflect.get(Element.prototype, 'animate');
            Element.prototype.animate = function (keyframes, options) {
              const cut = Array.isArray(keyframes) && keyframes.some((frame) => 'clipPath' in frame);
              if (cut && this instanceof HTMLElement && this.dataset['leaving'] === 'folds')
                folds.push(Number(typeof options === 'number' ? options : options?.duration));
              return animate.call(this, keyframes, options);
            };
            const from = performance.now();
            const look = () => {
              for (const a of document.getAnimations()) {
                const target = (a.effect as KeyframeEffect | null)?.target;
                if (target?.closest('[data-operator-motion-paint="ghost"]'))
                  seen.set(a, Number(a.effect?.getComputedTiming().duration));
              }
              if (performance.now() - from < 700) requestAnimationFrame(look);
              else resolve({ ghosts: [...seen.values()], folds });
            };
            look();
          }),
      );
      await closeLibrary(win);
      await expect(win.getByTestId('library-button')).toBeFocused();
      expect(await leaving, 'shut by the pointer it leaves once, in Lively alone').toEqual({
        ghosts: scene.leaves,
        folds: scene.folds,
      });
      expect(await exits(), 'one inert copy where it goes back into its button, and no other').toEqual(
        scene.folds.length > 0 ? FOLDS : [],
      );
      expect(await ghosts(), 'one ghost for it, or none').toBe(scene.leaves.length);
      expect(
        (await made(win)).filter((m) => m.kind.startsWith('alpha.28')),
        'no alpha.28 mark',
      ).toEqual([]);
      expect((await records(win)).filter((r) => r.unsafe)).toEqual([]);
      await letTimePass(win, 500, 'the one-off sheet motion has finished');
      await expect(win.locator('[data-leaving-host]')).toHaveCount(0);
      await expect(win.locator('[data-operator-motion-paint]')).toHaveCount(0);
      expect(await pages(), 'no replay').toEqual([scene.page]);
      expect(await madeOn(win, 'library-sheet'), 'no replay').toEqual(scene.sheet);
    } finally {
      await app.close();
    }
  });
}

test('playlist arrivals, additions, removal and reordering keep all show targets still', async () => {
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
    await watch(win);
    const made = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const [p] = await d.library.listPresentations();
      if (!p) throw new Error('Missing placeholder presentation');
      const list = await d.playlists.create('Placeholder structure', null, false);
      if (!list.ok) throw new Error(list.message);
      const id = list.ids[0] ?? '';
      const added = await d.playlists.addItems(id, null, [
        { kind: 'presentation', presentationId: p.id },
        { kind: 'presentation', presentationId: p.id },
      ]);
      if (!added.ok) throw new Error(added.message);
      return { id, presentationId: p.id, items: added.ids };
    });
    await structuralMotionReady(win);
    await win
      .getByTestId('playlist-node')
      .filter({ hasText: /^Placeholder structure/u })
      .click();
    const rows = win.getByTestId('playlist-item');
    await expect(rows).toHaveCount(2);
    await rows.nth(1).click();
    await letTimePass(win, 600, 'the move buttons accept their first deliberate click');
    await win.locator('[data-move="up"]').click();
    await expect(rows.first()).toHaveAttribute('data-item-id', made.items[1] ?? '');
    await win.getByTestId('playlist-items').hover();
    await win.evaluate(async ({ id, presentationId, items }) => {
      const d = (globalThis as PageGlobals).drashti;
      await d.playlists.addItems(id, 0, [{ kind: 'presentation', presentationId }]);
      await d.playlists.removeItems([items[0] ?? '']);
    }, made);
    await expect(rows).toHaveCount(2);
    // The two rows the playlist opened with, and neither the row moved nor the one added later.
    await onlyRowsPaint(win, 2);

    // While the show is on, nothing in, on or round a show control moves at all, a playlist's row neither, as ever.
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.playlists.create('Placeholder other', null, false);
      await d.engine.dispatch({
        type: 'showMessage',
        message: { id: 'placeholder', text: 'Placeholder message' },
      });
    });
    await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');
    const node = (name: RegExp) => win.getByTestId('playlist-node').filter({ hasText: name });
    await node(/^Placeholder other/u).click();
    await expect(rows).toHaveCount(0);
    await structuralMotionReady(win);
    await clear(win);
    await node(/^Placeholder structure/u).click();
    await expect(rows).toHaveCount(2);
    await letTimePass(win, 500, 'any row that came in has come');
    expect((await records(win)).filter((r) => r.unsafe)).toEqual([]);
  } finally {
    await app.close();
  }
});

test('idle library rows settle after membership changes; hovered rows and scrolling stay still', async () => {
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
    await win.evaluate(async () => {
      await (globalThis as PageGlobals).drashti.library.newFromWords(
        'Placeholder motion middle',
        'Placeholder words',
      );
    });
    await openLibrary(win);
    await structuralMotionReady(win);
    await expect(win.getByTestId('library-sheet')).not.toHaveAttribute('data-structure');
    await win.mouse.move(0, 0);
    await watch(win);
    const added = await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.library.newFromWords(
        'A Placeholder motion first',
        'Placeholder words',
      );
      if (!made.ok) throw new Error(made.message);
      return made.id;
    });
    await expect(win.locator(`[data-structure-row="${added}"]`)).toBeVisible();
    await expect.poll(async () => (await records(win)).some((r) => r.name === 'waapi')).toBe(true);
    const list = win.getByTestId('presentation-list');
    await list.hover();
    await clear(win);
    await win.evaluate(async (id) => {
      await (globalThis as PageGlobals).drashti.library.removePresentations([id]);
    }, added);
    await expect(win.locator(`[data-structure-row="${added}"]`)).toHaveCount(0);
    const after = await records(win);
    await nameWhatMoved(
      win,
      'after the removal',
      after.filter((r) => r.name === 'waapi' && r.target !== 'settle'),
    );
    expect(after.filter((r) => r.name === 'waapi' && r.target !== 'settle')).toEqual([]);
    await clear(win);
    await list.evaluate((el) => {
      el.scrollTop += 80;
    });
    await letTimePass(win, 250, 'scrolling draws a new virtual slice without row arrivals');
    await nameWhatMoved(
      win,
      'after the scroll',
      (await records(win)).filter((r) => r.name === 'waapi'),
    );
    expect((await records(win)).filter((r) => r.name === 'waapi')).toEqual([]);
    expect((await records(win)).filter((r) => r.unsafe)).toEqual([]);
  } finally {
    await app.close();
  }
});

/*
 * alpha.29 (lead-approved, 16 Dec): the drag's lift, drop and settle marks were alpha.28's (structure-motion.ts
 * beginDragFeedback), retired by the operator motion, 847a5be00: feedback() makes no mark while the layer owns motion
 * (fold.ts newMotionNow), a drag's start ends every operator motion (operator-bindings.ts dragstart), and the layer's
 * own drop settle, M1-12, is a drop onto a row (operator-bindings.ts drop; ui29-operator-motion-items.spec M1-12), which
 * a drag from the Library's sheet cuts by design as the sheet comes back. No equivalent is left for these three marks,
 * so their presence is retired; that no mark is made at all, the item added, nothing unsafe and the sheet back are kept.
 */
test('a library drag lifts its decoration, marks the drop and settles without moving its source', async () => {
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
    await win.evaluate(async () => {
      await (globalThis as PageGlobals).drashti.playlists.create('Placeholder drop', null, false);
    });
    await win
      .getByTestId('playlist-node')
      .filter({ hasText: /^Placeholder drop/u })
      .click();
    await openLibrary(win);
    await structuralMotionReady(win);
    await expect(win.getByTestId('library-sheet')).not.toHaveAttribute('data-structure');
    await watch(win);
    await watchMade(win);
    await mouseDrag(win, win.getByTestId('presentation-row').first(), win.getByTestId('playlist-items'));
    await expect(win.getByTestId('playlist-item')).toHaveCount(1);
    const seen = await records(win);
    expect(
      seen.filter((r) => ['lift', 'drop', 'settle'].includes(r.target)),
      'no alpha.28 drag animation',
    ).toEqual([]);
    expect(
      (await made(win)).filter((m) => m.kind.startsWith('alpha.28')),
      'no alpha.28 drag mark is made',
    ).toEqual([]);
    await letTimePass(win, 500, 'all drag decorations have settled');
    // The one row dropped.
    await onlyRowsPaint(win, 1);
    await expect(win.locator('[data-structure-feedback]')).toHaveCount(0);
    await expect(win.getByTestId('library-sheet')).not.toHaveAttribute('data-aside', 'true');
  } finally {
    await app.close();
  }
});

/*
 * alpha.29 (lead-approved, 16 Dec): the tab pane's lively-arrive was alpha.28's, replaced by the operator motion
 * (847a5be00; operator-motion.css stops [data-lively]'s animation). The layer's tab motion is M1-04, the marker's glide
 * to the chosen tab (operator-bindings.ts, a pointer cause; operator-items.ts), and nothing plays for a keyboard cause
 * (operator-runtime.ts allowed()). So the keyboard switch keeps its focus and paints nothing; a pointer switch paints
 * the chosen tab's marker once; Off removes it at once, and back to Lively nothing replays, the chosen tab kept focused.
 *
 * alpha.31: the approved Console motion (DESIGN.md "Movement", the owner's start of 20 Dec 2026) took the marker's place:
 * one pill glides to the chosen tab and the tab's page arrives, once each, for the pointer alone. The rest is as it was.
 */
test('tab switches consume their arrival once, keep keyboard focus, and never replay after Off', async () => {
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
    await openLibrary(win);
    await structuralMotionReady(win);
    await expect(win.getByTestId('library-sheet')).not.toHaveAttribute('data-structure');
    await watch(win);
    await watchMade(win);
    await win.mouse.move(0, 0);
    await win.getByTestId('library-tab-presentations').focus();
    expect(
      await win.locator('#library-panel-presentations').evaluate((el) => el.matches(':hover, :focus-within')),
    ).toBe(false);
    // Since 517a28c46 (the owner's nine rules: "reveal with masks") the page itself stands still in Lively: its own ground
    // lies over it, and an edge that goes the way of the tabs clears that away (wipeIn31, motion/showpieces/pour.ts).
    const uncovers = '[data-answer-layer31="pour"]';
    const moves = () => consoleMoves(win, ['[role="tabpanel"]', uncovers, '[data-console-choice-pill]']);
    await watchConsoleMoves(win);
    await win.keyboard.press('ArrowRight');
    await expect(win.getByTestId('library-tab-media')).toBeFocused();
    await letTimePass(win, 600, 'a keyboard switch’s tab motion would have started and ended');
    expect(
      (await records(win)).filter((r) => r.target === 'tabpanel'),
      'the pane’s own animations',
    ).toEqual([]);
    expect(await moves(), 'a keyboard switch moves nothing').toEqual([0, 0, 0]);
    expect(await made(win), 'a keyboard switch paints nothing').toEqual([]);
    const presentations = win.getByTestId('library-tab-presentations');
    await presentations.click();
    await expect(presentations).toHaveAttribute('aria-selected', 'true');
    await expect
      .poll(moves, 'a pointer switch uncovers the page and glides the pill, once each')
      .toEqual([0, 1, 1]);
    expect(
      (await madeOn(win, 'library-tab-presentations')).filter((kind) => kind === 'line'),
      'alpha.29’s marker does not play beside the pill',
    ).toEqual([]);
    await win.evaluate(async () => {
      await (globalThis as PageGlobals).drashti.appearance.setMotion('off');
    });
    await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'off');
    await expect(win.locator('[data-operator-motion-paint]')).toHaveCount(0);
    expect(
      await win
        .locator(`#library-panel-presentations, ${uncovers}, [data-console-choice-pill]`)
        .evaluateAll((nodes) => nodes.flatMap((node) => node.getAnimations()).length),
      'Off stops both at once',
    ).toBe(0);
    await expect(win.locator(uncovers), 'and nothing is left over the page').toHaveCount(0);
    await clear(win);
    await clearMade(win);
    await watchConsoleMoves(win);
    await win.evaluate(async () => {
      await (globalThis as PageGlobals).drashti.appearance.setMotion('lively');
    });
    await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
    await letTimePass(win, 300, 'changing the preference must not replay the consumed tab motion');
    expect((await records(win)).filter((r) => r.target === 'tabpanel')).toEqual([]);
    expect(await moves(), 'nothing moves again').toEqual([0, 0, 0]);
    expect(await made(win), 'nothing replays').toEqual([]);
    await expect(presentations).toBeFocused();
    expect((await records(win)).filter((r) => r.unsafe)).toEqual([]);
  } finally {
    await app.close();
  }
});

test('structural readiness restarts its quiet interval after a late engine update', async () => {
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
    await expect(win.locator('html')).toHaveAttribute('data-opened', '');
    await watch(win);
    await app.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) {
        if (!window.webContents.getURL().includes('index.html')) continue;
        const send = window.webContents.send.bind(window.webContents);
        window.webContents.send = (channel: string, ...args: unknown[]) => {
          if (channel === 'engine:message') setTimeout(() => send(channel, ...args), 700);
          else send(channel, ...args);
        };
      }
    });
    const changed = await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'setBlackout', on: true }),
    );
    expect(changed.ok).toBe(true);
    await structuralMotionReady(win);
    expect(
      await win.evaluate(() => performance.now() - (globalThis as unknown as Probe).motionpanels.lastShow),
      'a full quiet interval follows the delayed engine update',
    ).toBeGreaterThan(800);
    // alpha.29 (lead-approved, 16 Dec; 847a5be00): the sheet's arrival is the operator motion's M1-06, which plays only
    // after the same full quiet interval (operator-runtime.ts modeNow, sinceShow > 800) and only for a pointer cause
    // (allowed()), so the Library opens by pointer, not alpha.28's keyboard.
    // alpha.31: the sheet's motion is Console's own page arrival now (the approved DESIGN.md "Movement"), for a pointer
    // cause still, and M1-06's face no longer plays beside it.
    await watchMade(win);
    await watchConsoleMoves(win);
    await win.getByTestId('library-button').click();
    await expect
      .poll(() => consoleMoves(win, ['[data-testid="library-sheet"]']), 'the sheet arrives once')
      .toEqual([1]);
    expect(await madeOn(win, 'library-sheet'), 'with no second motion on it').toEqual([]);
    expect((await records(win)).filter((r) => r.unsafe)).toEqual([]);
  } finally {
    await app.close();
  }
});

interface PipelineEvent {
  name?: string;
  ph?: string;
  args?: { desc?: string };
}
const startTrace = (app: ElectronApplication) =>
  app.evaluate(async ({ contentTracing }) => {
    await contentTracing.startRecording({
      included_categories: ['disabled-by-default-skia.shaders', 'blink.user_timing'],
      excluded_categories: ['*'],
      recording_mode: 'record-until-full',
      trace_buffer_size_in_kb: 200 * 1024,
    });
  });
const stopTrace = (app: ElectronApplication, file: string) =>
  app.evaluate(async ({ contentTracing }, path) => {
    await contentTracing.stopRecording(path);
  }, file);
function pipelines(file: string): string[] {
  const trace = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: PipelineEvent[] };
  return trace.traceEvents
    .filter((event) => event.ph === 'X' && event.name === 'createGraphicsPipeline')
    .map((event) => event.args?.desc ?? 'unnamed pipeline');
}

/**
 * As motionpanels-warm-pipelines.spec.ts: every structural animation and decoration has ended, then the native
 * compositor has drawn a test-only marker changed after them. A readback of the frame before it is not ready.
 */
const structuralPaint = async (app: ElectronApplication, win: Page) => {
  let marker: ReturnType<typeof prepareStructuralFrameMarker> | undefined;
  await waitForStructuralPaint(win, async () => {
    marker ??= await win.evaluate(prepareStructuralFrameMarker);
    const pixels = await app.evaluate(async ({ BrowserWindow }, sample) => {
      const operator = BrowserWindow.getAllWindows().find((window) =>
        window.webContents.getURL().includes('index.html'),
      );
      if (!operator) throw new Error('No operator window to capture');
      const frame = await operator.webContents.capturePage(undefined, { stayHidden: true });
      if (frame.isEmpty()) throw new Error('The native compositor returned no frame');
      const size = frame.getSize();
      const bitmap = frame.toBitmap();
      return sample.points.map(([x, y]) => {
        const px = Math.min(size.width - 1, Math.floor((x / sample.width) * size.width));
        const py = Math.min(size.height - 1, Math.floor((y / sample.height) * size.height));
        const start = (py * size.width + px) * 4;
        return Array.from({ length: 4 }, (_, channel) => bitmap[start + channel] ?? -1);
      });
    }, marker);
    return structuralFrameMatches(pixels, marker.light);
  });
};

test('the first structural transitions reuse the pipelines made at warm-up', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  let tracing = false;
  try {
    const firstKindsHeld = await withoutFirstKinds(app);
    const warm = join(test.info().outputDir, 'structure-warm.json');
    await startTrace(app);
    tracing = true;
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
    if ((await win.locator('html').getAttribute('data-chip')) === 'yes') {
      await expect
        .poll(
          () =>
            win.evaluate(() =>
              performance
                .getEntriesByType('mark')
                .some(
                  (entry) =>
                    entry.name === 'drashti-warm-up:live-end' || entry.name === 'drashti-warm-up:live-cut',
                ),
            ),
          { timeout: 60_000 },
        )
        .toBe(true);
    }
    await expect.poll(() => win.getByTestId('panel-warm-up').count(), { timeout: 60_000 }).toBe(0);
    await expect
      .poll(() => win.locator('[data-testid="live-preview"] [data-warm-up]').count(), { timeout: 60_000 })
      .toBe(0);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-structure-pipelines-'));
    await importAndGetIds(win, [
      await makeTestImage(win, join(dir, 'Placeholder warm picture.png'), { color: '#1e3a8a' }),
    ]);
    const id = await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.playlists.create(
        'Placeholder warm structure',
        null,
        false,
      );
      if (!made.ok) throw new Error(made.message);
      return made.ids[0] ?? '';
    });
    await structuralMotionReady(win);
    // Initialize the readback's own drawing in the warm trace, before observing any first structural use.
    await structuralPaint(app, win);
    await stopTrace(app, warm);
    tracing = false;
    if (process.platform === 'darwin')
      expect(pipelines(warm).length, 'the start made GPU pipelines').toBeGreaterThan(0);
    const first = join(test.info().outputDir, 'structure-first-use.json');
    await startTrace(app);
    tracing = true;
    // The GPU and renderer marks share the trace clock. Preserve each first operation; never pre-exercise it.
    const operation = (name: string, work: () => Promise<unknown>) =>
      test.step(name, async () => {
        await win.evaluate((name) => {
          performance.mark(`motionpanels:${name}:begin`);
        }, name);
        await work();
        await win.evaluate((name) => {
          performance.mark(`motionpanels:${name}:end`);
        }, name);
      });
    await operation('playlist', () =>
      win
        .getByTestId('playlist-node')
        .filter({ hasText: /^Placeholder warm structure/u })
        .click(),
    );
    await operation('library-open-and-focus', () => openLibrary(win));
    await operation('media-tab', () => win.getByTestId('library-tab-media').click());
    await operation('presentations-tab', () => win.getByTestId('library-tab-presentations').click());
    await operation('drag-and-drop', async () => {
      await mouseDrag(win, win.getByTestId('presentation-row').first(), win.getByTestId('playlist-items'));
      await expect(win.getByTestId('playlist-item')).toHaveCount(1);
    });
    await operation('library-close', () => closeLibrary(win));
    // Surviving real fold: stable words/button body, using the same Panel/fold geometry and GPU path.
    // With the tool rail one LIVE tool body is open at a time: the rail opens the unselected tool inside this
    // first-use trace (no settling helper runs here), and its own header folds it again.
    const rail = win.getByTestId('tool-rail-video-inputs');
    const toggle = win.getByTestId('group-video-inputs-toggle');
    const foldButton = win.getByTestId('section-video-inputs').getByTestId('add-video-input');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(rail).toHaveAttribute('aria-expanded', 'false');
    await operation('fold-open', async () => {
      // Where the top bar folds Video inputs into its More menu (a menuitem there: Windows' runner window), it is
      // reached as the operator reaches it, More first, as selectLiveTool does (live-tools.ts) and as
      // motionpanels-warm-pipelines :129 does (b78077e134; the lead's ruling of 16 Dec 2026).
      if ((await rail.getAttribute('role')) === 'menuitem') {
        const more = win.getByTestId('tool-more');
        await expect(more).toBeVisible();
        if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
        await expect(win.getByTestId('tool-more-menu')).toBeVisible();
        await expect(rail).toBeVisible();
      }
      await rail.click();
      await expect(rail).toHaveAttribute('aria-expanded', 'true');
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(foldButton).toBeVisible();
      const bodyBox = await foldButton.boundingBox();
      expect(bodyBox?.width, 'the real fold body has width').toBeGreaterThan(0);
      expect(bodyBox?.height, 'the real fold body has height').toBeGreaterThan(0);
    });
    await operation('fold-close', async () => {
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(foldButton).toBeHidden();
      await expect(rail).toHaveAttribute('aria-expanded', 'false');
      await expect(win.locator('[data-tool-body="video-inputs"]')).toHaveCount(0);
    });
    await operation('membership-addition', async () => {
      await win.evaluate(async (playlistId) => {
        const d = (globalThis as PageGlobals).drashti;
        const [p] = await d.library.listPresentations();
        if (p) await d.playlists.addItems(playlistId, null, [{ kind: 'presentation', presentationId: p.id }]);
      }, id);
      await expect(win.getByTestId('playlist-item')).toHaveCount(2);
    });
    // The trace remains active through the final animation, decoration cleanup and compositor readback.
    await structuralPaint(app, win);
    await stopTrace(app, first);
    tracing = false;
    await firstKindsHeld(win);
    expect(pipelines(first), 'first structural transitions made no new GPU pipeline').toEqual([]);
  } finally {
    if (tracing) await stopTrace(app, join(test.info().outputDir, 'structure-interrupted.json'));
    await app.close();
  }
});

/*
 * alpha.29 (lead-approved, 16 Dec): what settled here was alpha.28's own arrival on the sheet and the tab pane, cut
 * short as the pointer entered them. The operator motion replaced it, 847a5be00: operator-motion.css stops the sheet's
 * and pane's own animations ([data-structure], [data-lively]), and the layer's sheet and tab motions (M1-06, M1-04)
 * are inert paints that take no pointer (operator-paint.ts), so nothing is left to settle and the arrival at each
 * commit is retired: each commit below now holds none (0, was 1). Every other check is kept as it was: nothing moves
 * the sheet or pane under the pointer at each control, in the list, or on leaving, and nothing replays.
 *
 * alpha.31: the approved Console motion brings the sheet and the pane as one page again (DESIGN.md "Movement", the owner's
 * start of 20 Dec 2026), so a commit the pointer caused holds exactly one arrival, and one the keyboard caused holds none.
 * Console's page plays to its own end, 200 ms, and does not end early as the pointer enters it (alpha.28's did: that has
 * no successor); it is played out here, and every check after it is as it was.
 *
 * Since 517a28c46 a tab's page is uncovered in Lively, not brought: the one arrival is that of what lies over the page
 * (wipeIn31, motion/showpieces/pour.ts), which goes as it ends, and the page itself has none.
 */
test('entering a list settles its tab pane and Library parent, without replay on leaving', async () => {
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
    await structuralMotionReady(win);
    await win.mouse.move(0, 0);
    // Capture and pause at the commit, before a slow rendering frame can outlast the entire entrance.
    const pauseArrival = (click: string, arrival: string) =>
      win.evaluate(pauseStructuralArrival, { click, arrival });
    // The one paused at its commit, played to its end: it is over then, and leaves nothing on the page it brought, nor
    // over it.
    const playOut = async (page: string, arrival = page) => {
      await win.locator(arrival).evaluate(async (el) => {
        for (const animation of el.getAnimations()) {
          animation.play();
          await animation.finished;
        }
        await new Promise((drawn) => requestAnimationFrame(drawn));
      });
      const left = await win.locator(page).evaluate((el) => {
        const { transform, opacity } = getComputedStyle(el);
        const over = el.querySelectorAll(':scope > [data-answer-layer31]').length;
        return { transform, opacity, over, running: el.getAnimations().length };
      });
      expect(left, `${page} stands as it is drawn`).toEqual({
        transform: 'none',
        opacity: '1',
        over: 0,
        running: 0,
      });
    };
    const sheet = '[data-testid="library-sheet"]';
    expect(await pauseArrival('[data-testid="library-button"]', sheet), 'one arrival').toBe(1);
    await playOut(sheet);
    // Each later opening's own arrivals, judged at the end so that every other check is still made.
    const reopened: number[] = [];
    // Every control outside the list must settle the same structural ancestor too.
    for (const selector of [
      '[data-testid="library-close"]',
      '[data-testid="library-tab-presentations"]',
      '#library-search',
      '[data-testid="library-tools"] button',
    ]) {
      const target = win.locator(selector).first();
      const control = await target.boundingBox();
      if (!control) throw new Error(`No box for ${selector}`);
      await win.mouse.move(control.x + control.width / 2, control.y + control.height / 2);
      await expect(win.getByTestId('library-sheet')).not.toHaveAttribute('data-structure');
      expect(await win.getByTestId('library-sheet').evaluate((el) => el.getAnimations().length)).toBe(0);
      // Reopen by keyboard/programmatic click without moving the pointer off this control's final box.
      await win.keyboard.press('Escape');
      expect(await pauseArrival('[data-testid="library-button"]', sheet), 'none from the keyboard').toBe(0);
      await expect(win.getByTestId('library-sheet')).not.toHaveAttribute('data-structure');
      await win.mouse.move(0, 0);
      expect(await win.getByTestId('library-sheet').evaluate((el) => el.getAnimations().length)).toBe(0);
      await closeLibrary(win);
      await win.mouse.move(0, 0);
      reopened.push(await pauseArrival('[data-testid="library-button"]', sheet));
      await playOut(sheet);
    }
    const list = win.getByTestId('presentation-list');
    const box = await list.boundingBox();
    if (!box) throw new Error('The library list has no box');
    await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(win.getByTestId('library-sheet')).not.toHaveAttribute('data-structure');
    expect(await win.getByTestId('library-sheet').evaluate((el) => el.getAnimations().length)).toBe(0);
    await win.mouse.move(0, 0);
    await letTimePass(win, 300, 'leaving the list must not replay its sheet arrival');
    expect(await win.getByTestId('library-sheet').evaluate((el) => el.getAnimations().length)).toBe(0);
    const uncovers = '#library-panel-media > [data-answer-layer31="pour"]';
    expect(await pauseArrival('[data-testid="library-tab-media"]', uncovers), 'one arrival').toBe(1);
    expect(
      await win.locator('#library-panel-media').evaluate((el) => el.getAnimations().length),
      'and none of the page itself',
    ).toBe(0);
    await playOut('#library-panel-media', uncovers);
    await win.getByTestId('media-list').focus();
    await expect(win.locator('#library-panel-media')).not.toHaveAttribute('data-lively');
    expect(await win.locator('#library-panel-media').evaluate((el) => el.getAnimations().length)).toBe(0);
    await win.locator('#library-search').focus();
    await letTimePass(win, 300, 'leaving the tab pane must not replay its consumed arrival');
    expect(await win.locator('#library-panel-media').evaluate((el) => el.getAnimations().length)).toBe(0);
    expect(reopened, 'one arrival each time the pointer opens the Library again').toEqual([1, 1, 1, 1]);
  } finally {
    await app.close();
  }
});
