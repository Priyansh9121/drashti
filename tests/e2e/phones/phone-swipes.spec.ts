import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { device, type Engine, networkOn, NETWORK_ENV, pairByQr, pairingCode } from '../helpers/shows/devices';
import {
  holdStill,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { addPhoneDeck } from '../helpers/shows/phone-deck';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { webkitStep } from '../helpers/shows/webkit-step';

/*
 * Swipes on the phone's live picture (Session 55, Part 9): the finger moving left is Next and moving right is Back,
 * like turning a page; two fingers (zooming) never count as a swipe, nor a drag up or down (the page scrolls); the
 * Back and Next buttons stay. In Chrome's engine the fingers are a touch screen's own (Chromium's input, so the page's
 * touch-action is as a phone's); in Safari's, the pointer events a phone's touches make (Playwright has no second
 * finger of its own there). Since alpha.23 (QA23-PHONE-1, the owner's "Only PPT and PDF") only a PowerPoint or a PDF
 * turns from a phone, in Pro Mode: a kirtan up, the phone has no Back or Next and a swipe turns nothing. Placeholder
 * content only (a generated PDF).
 */

const snapshot = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

const slideNow = async (win: Page) => (await snapshot(win)).layers.slide?.slideIndex ?? null;

/** The live picture's top in the page's pixels, read after two frames (a scroll the compositor did is the page's). */
const liveTop = (p: Page) =>
  p
    .getByTestId('remote-live')
    .evaluate(
      (el) =>
        new Promise<number>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(el.getBoundingClientRect().top))),
        ),
    );

/**
 * How long the finger rested before it lifted, as the page saw the touches (their own times: its last touchmove to its
 * touchend), in Chrome's engine. Chromium takes a finger that lifts 80 ms or more after it last moved as at rest and
 * starts no fling (ui/events/velocity_tracker, kAssumePointerUpStoppedTimeMs).
 */
async function restBeforeLift(p: Page, gesture: () => Promise<void>): Promise<number | null> {
  const watch = await p.evaluateHandle(() => {
    let moved: number | null = null;
    let lifted: number | null = null;
    const onMove = (e: TouchEvent) => {
      if (e.isTrusted && lifted === null) moved = e.timeStamp;
    };
    const onEnd = (e: TouchEvent) => {
      if (e.isTrusted && lifted === null) lifted = e.timeStamp;
    };
    document.addEventListener('touchmove', onMove, { capture: true, passive: true });
    document.addEventListener('touchend', onEnd, { capture: true, passive: true });
    return {
      done: () =>
        new Promise<number | null>((resolve) =>
          requestAnimationFrame(() => {
            document.removeEventListener('touchmove', onMove, true);
            document.removeEventListener('touchend', onEnd, true);
            resolve(moved === null || lifted === null ? null : lifted - moved);
          }),
        ),
    };
  });
  try {
    await gesture();
    return await watch.evaluate((w) => w.done());
  } finally {
    await watch.dispose();
  }
}

/** The middle of the live picture, in the page's pixels. */
async function middle(p: Page): Promise<{ x: number; y: number; width: number }> {
  const box = await p.getByTestId('remote-live').boundingBox();
  if (!box) throw new Error('no live picture');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width };
}

/**
 * How long fingers that stop rest before they lift: past the 80 ms after which Chromium takes a finger as at rest
 * (restBeforeLift), so it starts no fling.
 */
const AT_REST_MS = 100;

/**
 * Fingers on the live picture, each from its start by (dx, dy) in eight moves over about 200 ms: a touch screen's own
 * in Chrome's engine, the pointer events a phone's touches make in Safari's. They lift as they move (a flick), or,
 * with `stop`, rest first: a drag that scrolls the page must stop, as a headless Chromium never animates a fling and
 * keeps it until the next touch, which Chrome on Windows then takes as the touch that stops it, with no click.
 */
async function fingers(
  p: Page,
  engine: Engine,
  starts: { x: number; y: number }[],
  dx: number[],
  dy: number[],
  { stop = false }: { stop?: boolean } = {},
): Promise<void> {
  const rest = () =>
    stop
      ? letTimePass(p, AT_REST_MS, 'the fingers rest before they lift: a drag that stops')
      : Promise.resolve();
  const STEPS = 8;
  const at = (i: number, step: number) => ({
    x: (starts[i]?.x ?? 0) + ((dx[i] ?? 0) * step) / STEPS,
    y: (starts[i]?.y ?? 0) + ((dy[i] ?? 0) * step) / STEPS,
  });
  if (engine === 'chromium') {
    const cdp = await p.context().newCDPSession(p);
    const points = (step: number) => starts.map((_, i) => ({ ...at(i, step), id: i }));
    // Each event carries the swipe's own time, 25 ms a step (CDP's timestamp, which the page's timeStamp follows): a
    // loaded runner's slow sends never stretch it (alpha.20.1's final CI, CI's Mac: Back's sends took 1.04 s, past the
    // phone's 1 s, so it was no swipe).
    const t0 = Date.now() / 1000;
    const stamp = (ms: number) => t0 + ms / 1000;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: points(0),
      timestamp: stamp(0),
    });
    for (let step = 1; step <= STEPS; step++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: points(step),
        timestamp: stamp(step * 25),
      });
      await letTimePass(p, 25, 'a finger moves through its 200 ms swipe');
    }
    await rest();
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
      timestamp: stamp(STEPS * 25 + (stop ? AT_REST_MS : 0)),
    });
    await cdp.detach();
    return;
  }
  // The same swipe's own time here (the event's timeStamp, from the page's clock at the first touch), as in Chrome's
  // engine: a loaded runner's slow round trips never stretch it past the phone's 1 s.
  const fire = (type: string, step: number, t0: number | null, ms: number) =>
    webkitStep(p, engine, `a finger's ${type}, step ${String(step)}`, () =>
      p.getByTestId('remote-live').evaluate(
        (el, { starts, dx, dy, steps, step, type, t0, ms }) => {
          const first = t0 ?? performance.now();
          starts.forEach((start, id) => {
            const clientX = start.x + ((dx[id] ?? 0) * step) / steps;
            const clientY = start.y + ((dy[id] ?? 0) * step) / steps;
            const target = document.elementFromPoint(clientX, clientY) ?? el;
            const event = new PointerEvent(type, {
              pointerId: 100 + id,
              pointerType: 'touch',
              isPrimary: id === 0,
              clientX,
              clientY,
              bubbles: true,
              cancelable: true,
            });
            Object.defineProperty(event, 'timeStamp', { value: first + ms });
            target.dispatchEvent(event);
          });
          return first;
        },
        { starts, dx, dy, steps: STEPS, step, type, t0, ms },
      ),
    );
  const t0 = await fire('pointerdown', 0, null, 0);
  for (let step = 1; step <= STEPS; step++) {
    await fire('pointermove', step, t0, step * 25);
    await letTimePass(p, 25, 'a finger moves through its 200 ms swipe');
  }
  await rest();
  await fire('pointerup', STEPS, t0, STEPS * 25 + (stop ? AT_REST_MS : 0));
}

/** Passive, bounded source-of-input evidence; it never changes the gesture or opens the viewer. */
async function observeFinalTap(p: Page) {
  return p.evaluateHandle(() => {
    type Category =
      | 'remote-live-look'
      | 'remote-live'
      | 'remote-next-button'
      | 'remote-back'
      | 'viewer-close'
      | 'viewer'
      | 'other';
    interface InputRecord {
      sequence: number;
      phase: 'capture' | 'bubble';
      type: string;
      timeStamp: number;
      observedAt: number;
      clientX: number | null;
      clientY: number | null;
      pointerType: 'touch' | 'pen' | 'mouse' | 'other' | 'none';
      target: Category;
      trusted: boolean;
      defaultPrevented: boolean;
      touches: number | null;
      finalTap: boolean;
    }
    const categories: readonly Category[] = [
      'remote-live-look',
      'remote-live',
      'remote-next-button',
      'remote-back',
      'viewer-close',
      'viewer',
    ];
    const category = (target: EventTarget | null): Category => {
      if (!(target instanceof Element)) return 'other';
      return categories.find((name) => target.closest(`[data-testid="${name}"]`)) ?? 'other';
    };
    const events: InputRecord[] = [];
    const scrolls: { at: number; x: number; y: number }[] = [];
    const viewerChanges: { at: number; present: boolean }[] = [];
    const swipeMarkers: { at: number; way: 'next' | 'back'; pointerUpTimeStamp: number | null }[] = [];
    let droppedEvents = 0;
    let droppedScrolls = 0;
    let sequence = 0;
    let finalTap = false;
    let lastPointerUpTimeStamp: number | null = null;
    let lastSwipeTimeStamp: number | null = null;
    let marker: string | null = null;
    const presentInitially = document.querySelector('[data-testid="viewer"]') !== null;
    let viewerPresent = presentInitially;
    let viewerEverMounted = presentInitially;
    let viewerEverUnmounted = false;
    const snapshot = () => {
      const live = document.querySelector('[data-testid="remote-live"]')?.getBoundingClientRect();
      const viewport = window.visualViewport;
      return {
        at: performance.now(),
        scroll: { x: window.scrollX, y: window.scrollY },
        viewport: {
          innerWidth,
          innerHeight,
          width: viewport?.width ?? null,
          height: viewport?.height ?? null,
          offsetLeft: viewport?.offsetLeft ?? null,
          offsetTop: viewport?.offsetTop ?? null,
          scale: viewport?.scale ?? null,
        },
        live: live ? { x: live.x, y: live.y, width: live.width, height: live.height } : null,
        viewerPresent: document.querySelector('[data-testid="viewer"]') !== null,
      };
    };
    const snapshots = {
      beforeGestures: snapshot(),
      beforeFinalTap: null as ReturnType<typeof snapshot> | null,
    };
    const note = (phase: 'capture' | 'bubble') => (event: Event) => {
      const target = category(event.target);
      if (target === 'other' && !finalTap) return;
      const point =
        event instanceof MouseEvent
          ? event
          : 'changedTouches' in event
            ? (event as TouchEvent).changedTouches.item(0)
            : null;
      const rawType = 'pointerType' in event ? event.pointerType : null;
      const pointerType =
        rawType === 'touch' || rawType === 'pen' || rawType === 'mouse'
          ? rawType
          : rawType === null
            ? 'none'
            : 'other';
      events.push({
        sequence: sequence++,
        phase,
        type: event.type,
        timeStamp: event.timeStamp,
        observedAt: performance.now(),
        clientX: point?.clientX ?? null,
        clientY: point?.clientY ?? null,
        pointerType,
        target,
        trusted: event.isTrusted,
        defaultPrevented: event.defaultPrevented,
        touches: 'touches' in event ? (event as TouchEvent).touches.length : null,
        finalTap,
      });
      if (events.length > 160) {
        events.shift();
        droppedEvents += 1;
      }
      if (phase === 'capture' && event.type === 'pointerup' && target.startsWith('remote-live'))
        lastPointerUpTimeStamp = event.timeStamp;
    };
    const capture = note('capture');
    const bubble = note('bubble');
    const kinds = [
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'touchstart',
      'touchend',
      'touchcancel',
      'click',
    ];
    for (const kind of kinds) {
      document.addEventListener(kind, capture, { capture: true, passive: true });
      document.addEventListener(kind, bubble, { passive: true });
    }
    const onScroll = () => {
      scrolls.push({ at: performance.now(), x: window.scrollX, y: window.scrollY });
      if (scrolls.length > 24) {
        scrolls.shift();
        droppedScrolls += 1;
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    const noteViewer = (present: boolean) => {
      if (present !== viewerPresent) {
        if (viewerChanges.length < 16) viewerChanges.push({ at: performance.now(), present });
        viewerEverMounted ||= present;
        viewerEverUnmounted ||= !present;
        viewerPresent = present;
      }
    };
    const observe = () => {
      noteViewer(document.querySelector('[data-testid="viewer"]') !== null);
      const way = document.querySelector('[data-testid="remote-swiped"]')?.getAttribute('data-way') ?? null;
      if ((way === 'next' || way === 'back') && way !== marker) {
        lastSwipeTimeStamp = lastPointerUpTimeStamp;
        if (swipeMarkers.length < 16)
          swipeMarkers.push({ at: performance.now(), way, pointerUpTimeStamp: lastPointerUpTimeStamp });
      }
      marker = way;
    };
    const containsViewer = (node: Node) =>
      node instanceof Element &&
      (node.matches('[data-testid="viewer"]') || node.querySelector('[data-testid="viewer"]') !== null);
    const observer = new MutationObserver((records) => {
      // Added/removed nodes catch a viewer that mounts and unmounts within one observer turn too.
      for (const record of records) {
        for (const node of record.addedNodes) if (containsViewer(node)) noteViewer(true);
        for (const node of record.removedNodes) if (containsViewer(node)) noteViewer(false);
      }
      observe();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-way'],
    });
    return {
      markFinalTap: () => {
        observe();
        snapshots.beforeFinalTap = snapshot();
        finalTap = true;
      },
      finish: () => {
        observe();
        observer.disconnect();
        for (const kind of kinds) {
          document.removeEventListener(kind, capture, true);
          document.removeEventListener(kind, bubble);
        }
        window.removeEventListener('scroll', onScroll);
        const finalEvents = events.filter((event) => event.finalTap);
        const clicks = finalEvents.filter((event) => event.type === 'click');
        const lastClick = clicks.findLast((event) => event.phase === 'bubble') ?? clicks.at(-1);
        const delta =
          lastClick && lastSwipeTimeStamp !== null ? lastClick.timeStamp - lastSwipeTimeStamp : null;
        const after = snapshot();
        const classification = after.viewerPresent
          ? 'viewer-present'
          : viewerEverMounted && viewerEverUnmounted
            ? 'viewer-mounted-then-removed'
            : !lastClick
              ? 'no-final-tap-click-observed'
              : lastClick.target !== 'remote-live-look'
                ? 'click-routed-away-from-look-overlay'
                : delta === null
                  ? 'overlay-click-without-viewer-guard-timing-unknown'
                  : delta < 500
                    ? 'overlay-click-matches-observed-guard-window'
                    : 'overlay-click-without-viewer-outside-known-guard-window';
        return {
          classification,
          classificationLimit:
            'DOM events and badge-derived timing only; no app handlers/state were changed or inspected.',
          events,
          droppedEvents,
          scrolls,
          droppedScrolls,
          snapshots: { ...snapshots, after },
          viewer: {
            presentInitially,
            presentAtFinish: after.viewerPresent,
            everMounted: viewerEverMounted,
            everUnmounted: viewerEverUnmounted,
            changes: viewerChanges,
          },
          swipeMarkers,
          finalClickObserved: clicks.length > 0,
          finalClickCaptured: clicks.some((event) => event.phase === 'capture'),
          finalClickBubbled: clicks.some((event) => event.phase === 'bubble'),
          finalClickMinusLastAnnouncedSwipeMs: delta,
          clickTimeStampEarlierThanAnnouncedSwipe: delta !== null && delta < 0,
        };
      },
    };
  });
}

for (const engine of ['chromium', 'webkit'] as const satisfies readonly Engine[])
  test(`a swipe on the phone’s live picture turns a PDF’s page (${engine === 'webkit' ? 'Safari’s' : 'Chrome’s'} engine): to the left is Next, to the right is Back; two fingers never, nor a drag up or down; the buttons stay; a kirtan never`, async () => {
    test.setTimeout(180_000);
    const { app } = await launchApp(NETWORK_ENV);
    const win = await operatorPage(app);
    await operatorReady(win);
    const show = await setUpPlaceholderShow(win);
    const deck = await addPhoneDeck(win, show.playlistId);
    const { base } = await networkOn(win);
    const code = await pairingCode(win, 'remote', 'Placeholder phone');
    const phone = await device(engine);
    const p = phone.page;
    let finalTapDiagnostic: Awaited<ReturnType<typeof observeFinalTap>> | null = null;
    try {
      await p.setViewportSize({ width: 375, height: 812 });
      await pairByQr(p, base, code, '/remote');
      await expect(p.getByTestId('connection')).toHaveText('Connected');
      /** A presentation up from the computer at a slide, from its row. */
      const upAt = (presentationId: string, slideIndex: number) =>
        win.evaluate(
          async ({ presentationId, slideIndex, playlistId }) => {
            const d = (globalThis as PageGlobals).drashti;
            const item = (await d.playlists.items(playlistId)).find(
              (i) => i.kind === 'presentation' && i.presentationId === presentationId,
            );
            await d.engine.dispatch({
              type: 'goLive',
              presentationId,
              slideIndex,
              playlist: item ? { playlistId, itemId: item.id } : null,
            });
          },
          { presentationId, slideIndex, playlistId: show.playlistId },
        );
      // The PDF up at its second page, from its row: Back and Next are on the phone.
      await upAt(deck.deckId, 1);
      await expect.poll(() => slideNow(win)).toBe(1);
      await expect(p.getByTestId('remote-next-button')).toBeVisible();
      finalTapDiagnostic = await webkitStep(p, engine, 'the final tap’s watch set up', () =>
        observeFinalTap(p),
      );
      const m = await middle(p);
      const reach = Math.round(m.width * 0.4);

      // The pill that says so, on the picture's middle the moment it shows (alpha.27, ui-phones12: it sat half its height
      // low). Measured as it comes: it goes again after 450 ms.
      await webkitStep(p, engine, 'the swipe’s pill watched for', () =>
        p.evaluate(() => {
          const at = globalThis as { swipedOff?: number };
          const seen = new MutationObserver(() => {
            const pill = document.querySelector('[data-testid="remote-swiped"]');
            const live = document.querySelector('[data-testid="remote-live"]');
            if (!pill || !live) return;
            seen.disconnect();
            const a = pill.getBoundingClientRect();
            const b = live.getBoundingClientRect();
            at.swipedOff = (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2;
          });
          seen.observe(document.body, { childList: true, subtree: true });
        }),
      );
      // The finger moving left: Next.
      await fingers(p, engine, [{ x: m.x + reach / 2, y: m.y }], [-reach], [0]);
      await expect.poll(() => slideNow(win)).toBe(2);
      const pillOff = await webkitStep(p, engine, 'the swipe’s pill read', () =>
        p.evaluate(() => (globalThis as { swipedOff?: number }).swipedOff ?? null),
      );
      expect(pillOff, 'the swipe’s pill was measured as it showed').not.toBeNull();
      expect(
        Math.abs(pillOff ?? 0),
        'the swipe’s pill, off the live picture’s middle (px)',
      ).toBeLessThanOrEqual(1);
      // Moving right: Back.
      await fingers(p, engine, [{ x: m.x - reach / 2, y: m.y }], [reach], [0]);
      await expect.poll(() => slideNow(win)).toBe(1);

      // Two fingers coming together (zooming out, which a page already whole leaves as it is), the second moving well
      // to the left: never a swipe.
      await fingers(
        p,
        engine,
        [
          { x: m.x - 60, y: m.y },
          { x: m.x + 60, y: m.y },
        ],
        [0, -100],
        [0, 0],
      );
      // A drag mostly up or down: the page's own scroll, never a swipe. It stops before the finger lifts, so the page
      // stays where the finger left it: a fling would stay, unseen, in a headless Chromium (CI's Windows never moved
      // the page on), and Chrome on Windows takes the next touch, the tap below, as stopping it, with no click.
      const rested = await webkitStep(p, engine, 'a drag up that stops, its rest read', () =>
        restBeforeLift(p, () => fingers(p, engine, [{ x: m.x, y: m.y + 40 }], [-30], [-120], { stop: true })),
      );
      if (engine === 'chromium')
        expect(
          rested,
          'the finger rests 80 ms or more before it lifts: a drag that stops',
        ).toBeGreaterThanOrEqual(80);
      const left = await webkitStep(p, engine, 'the live picture’s top', () => liveTop(p));
      // A moment for anything that would have gone through.
      await holdStill(
        async () =>
          (await slideNow(win)) === 1 &&
          (await webkitStep(p, engine, 'the live picture’s top, held', () => liveTop(p))) === left,
        700,
        'two fingers and vertical gestures never turn the page, and the page stays where the finger left it (no fling)',
      );
      expect(await slideNow(win)).toBe(1);

      // The buttons stay, and still turn it.
      await expect(p.getByTestId('remote-back')).toBeVisible();
      await expect(p.getByTestId('remote-next-button')).toBeVisible();
      await p.getByTestId('remote-next-button').click();
      await expect.poll(() => slideNow(win)).toBe(2);
      // And a tap on the picture still looks closer.
      const diagnostic = finalTapDiagnostic;
      await webkitStep(p, engine, 'the final tap marked', () =>
        diagnostic.evaluate((monitor) => monitor.markFinalTap()),
      );
      await p.getByTestId('remote-live').tap();
      await expect(p.getByTestId('viewer')).toBeVisible();
      await p.getByTestId('viewer-close').click();
      await expect(p.getByTestId('viewer')).toHaveCount(0);

      // A kirtan up from the computer (QA23-PHONE-1): no Back or Next on the phone, and a swipe turns nothing.
      await upAt(show.kirtanId, 1);
      await expect.poll(async () => (await snapshot(win)).live.presentationId).toBe(show.kirtanId);
      await expect(p.getByTestId('remote-back')).toHaveCount(0);
      await expect(p.getByTestId('remote-next-button')).toHaveCount(0);
      const k = await middle(p);
      await fingers(p, engine, [{ x: k.x + reach / 2, y: k.y }], [-reach], [0]);
      await holdStill(
        async () => (await slideNow(win)) === 1,
        700,
        'a swipe never turns a kirtan from a phone',
      );
      await expect(p.getByTestId('remote-swiped')).toHaveCount(0);
    } finally {
      try {
        if (finalTapDiagnostic && !p.isClosed()) {
          const diagnostic = finalTapDiagnostic;
          const report = await webkitStep(p, engine, 'the final-tap diagnostic read', () =>
            diagnostic.evaluate((monitor) => monitor.finish()),
          ).catch(() => null);
          console.log(
            'Phone final-tap diagnostic',
            JSON.stringify(report ? { engine, ...report } : { engine, unavailable: 'collection-failed' }),
          );
        } else if (finalTapDiagnostic) {
          console.log('Phone final-tap diagnostic', JSON.stringify({ engine, unavailable: 'page-closed' }));
        }
      } finally {
        try {
          await finalTapDiagnostic?.dispose().catch(() => {
            console.log(
              'Phone final-tap diagnostic',
              JSON.stringify({ engine, unavailable: 'handle-disposal-failed' }),
            );
          });
        } finally {
          await phone.close();
        }
      }
    }
    await app.close();
  });
