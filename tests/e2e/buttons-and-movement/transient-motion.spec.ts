import { expect, test, type Locator, type Page } from '@playwright/test';
import { CHAT_API } from '../../../src/shared/phones/chat';
import { apiCall, NETWORK_ENV, networkOn, pairToken } from '../helpers/shows/devices';
import { holdNext } from '../helpers/seeing/every-frame';
import {
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

interface Exit {
  surface: string;
  closed: boolean;
  inert: boolean;
  hidden: string | null;
  private: boolean;
  bounded: boolean;
  /** The pace its leaving copy takes (motion.ts's leave): 'sheet' for a sheet a fold's fade carries out (the Library). */
  pace: string | null;
  /** Each animation in the copy's root: its time, and which one on what (a failure names it; CI's log is all we read). */
  timings: { ms: number; delay: number; easing: string; name: string; on: string }[];
  stopped?: boolean;
}
type ExitWindow = typeof globalThis & { surfaceExits: Exit[] };

/** Keep the closed roots only in this test, and record at animationstart so short exits cannot be missed. */
async function watchExits(win: Page, stopNextPop = false): Promise<void> {
  await win.evaluate((stop) => {
    const w = globalThis as ExitWindow;
    w.surfaceExits = [];
    const attach = Object.getOwnPropertyDescriptor(Element.prototype, 'attachShadow')?.value as (
      this: Element,
      init: ShadowRootInit,
    ) => ShadowRoot;
    Element.prototype.attachShadow = function (this: Element, init: ShadowRootInit) {
      const root = attach.call(this, init);
      let recorded = false;
      /** An element as a failure names it: its tag, the copy's kind and test id, and its classes. */
      const named = (el: Element) => {
        const kind = el.getAttribute('data-leaving');
        const testId = el.getAttribute('data-copy-testid');
        const classes = [...el.classList].join('.');
        return [
          el.localName,
          kind === null ? '' : `[data-leaving=${kind}]`,
          testId === null ? '' : `[data-copy-testid=${testId}]`,
          classes === '' ? '' : `.${classes}`,
        ]
          .join('')
          .slice(0, 160);
      };
      // Read the exit once leave() has built it, not at its first frame: a slow runner can draw no frame before the
      // exit's own fallback timer removes the copy, and the record must not depend on frame timing.
      queueMicrotask(() => {
        if (recorded) return;
        const copy = root.querySelector<HTMLElement>('[data-leaving]');
        const host = root.host as HTMLElement;
        if (!copy || !host.hasAttribute('data-leaving-host')) return;
        recorded = true;
        const bounds = host.getBoundingClientRect();
        const record: Exit = {
          surface: copy.classList.contains('motionui-tooltip')
            ? 'tooltip'
            : copy.classList.contains('motionui-chat-pop')
              ? 'chat'
              : (host.dataset['leavingHost'] ?? ''),
          closed: host.shadowRoot === null,
          inert: host.inert,
          hidden: host.getAttribute('aria-hidden'),
          private: host.hasAttribute('data-report-private'),
          bounded: bounds.width < innerWidth && bounds.height < innerHeight,
          pace: copy.dataset['leavingPace'] ?? null,
          timings: root.getAnimations().map((a) => {
            const timing = a.effect?.getTiming();
            const target = (a.effect as KeyframeEffect | null)?.target;
            return {
              ms: Number(timing?.duration ?? 0),
              delay: timing?.delay ?? 0,
              easing: target ? getComputedStyle(target).animationTimingFunction : '',
              name:
                a instanceof CSSAnimation
                  ? a.animationName
                  : a instanceof CSSTransition
                    ? `transition ${a.transitionProperty}`
                    : a.id || 'scripted',
              on: target ? named(target) : '',
            };
          }),
        };
        w.surfaceExits.push(record);
        if (stop && record.surface === 'pop') {
          document.documentElement.dataset['interfaceMotion'] = 'off';
          requestAnimationFrame(() => {
            record.stopped = !host.isConnected;
          });
        }
      });
      return root;
    };
  }, stopNextPop);
}

const exits = (win: Page) => win.evaluate(() => (globalThis as ExitWindow).surfaceExits);
const style = (el: Locator) =>
  el.evaluate((node) => {
    const seen = getComputedStyle(node);
    return {
      name: seen.animationName,
      ms: Number.parseFloat(seen.animationDuration) * 1000,
      delay: seen.animationDelay,
      transition: seen.transitionDuration,
    };
  });

/** A blank face the operator window's motion owner starts (alpha.29), with the surface it is drawn in. */
interface Face {
  host: Element;
  ms: number;
  delay: number;
  properties: string[];
}
type FaceWindow = typeof globalThis & { surfaceFaces: Face[] };

/**
 * alpha.29 (the owner's approved M1-07 menus and tooltips and M1-08 dialogs: N/reports/ui29/motion/APPROVED-29.json):
 * in the operator window one owner paints a blank face behind a tooltip or a dialog, in transform and opacity only,
 * and operator-motion.css takes that surface's own CSS entrance away, so its words and hit box never move (a menu's
 * and a notice's visual children keep their alpha.28 entrance: arrives). Record each face as it starts.
 */
async function watchFaces(win: Page): Promise<void> {
  await win.evaluate(() => {
    const w = globalThis as FaceWindow;
    w.surfaceFaces = [];
    const animate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')
      ?.value as Element['animate'];
    Element.prototype.animate = function (this: Element, frames, options) {
      const paint = this.closest('[data-operator-motion-paint]');
      const choice = this.closest('[role="menu"][data-console-choice-menu]');
      // alpha.31: a notice opens from the pill round its icon, on a face of Console's own (motion/notices/notice.ts).
      const pill = this.matches('[data-answer-face31]') ? this.parentElement : null;
      const host = choice ?? pill ?? paint?.parentElement;
      if (host) {
        const timing = typeof options === 'number' ? { duration: options } : (options ?? {});
        const keys = Array.isArray(frames)
          ? frames.flatMap((frame) => Object.keys(frame))
          : Object.keys(frames ?? {});
        w.surfaceFaces.push({
          host,
          ms: Number(timing.duration ?? 0),
          delay: timing.delay ?? 0,
          properties: [...new Set(keys.filter((key) => !['offset', 'easing', 'composite'].includes(key)))],
        });
      }
      return animate.call(this, frames, options);
    };
  });
}

/**
 * A tooltip or dialog as alpha.29 brings it in: no CSS entrance on the surface itself (its words and hit box still),
 * and the owner's face for it (drawn in it, or in its dim) started, in transform or opacity, done within `max` ms. Only a
 * menu and a notice may name other properties (alpha.31, the owner's twenty small movements, 16 and 17): each its own.
 */
async function paints(el: Locator, max: number, how = ['transform', 'opacity']): Promise<void> {
  expect((await style(el)).name, 'the surface’s own words do not move').toBe('none');
  const faces = () =>
    el.evaluate((node) =>
      (globalThis as FaceWindow).surfaceFaces
        .filter((face) => face.host === node || face.host === node.parentElement)
        .map(({ ms, delay, properties }) => ({ ms, delay, properties })),
    );
  await expect
    .poll(async () => (await faces()).length, { message: 'the owner paints its face' })
    .toBeGreaterThan(0);
  for (const face of await faces()) {
    expect(face.ms).toBeGreaterThan(0);
    expect(face.ms + face.delay).toBeLessThanOrEqual(max);
    expect(face.properties.filter((property) => !how.includes(property))).toEqual([]);
  }
}

/**
 * A dialog that holds a protected picture or show control arrives still in alpha.29: no CSS entrance, and no face (M1-08's
 * approved boundary, M1-HANDOFF.md: "A protected descendant vetoes whole-surface motion"; operatorTargetSafe).
 */
async function arrivesStill(el: Locator): Promise<void> {
  expect((await style(el)).name, 'the surface’s own words do not move').toBe('none');
  await el.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
  expect(
    await el.evaluate(
      (node) =>
        (globalThis as FaceWindow).surfaceFaces.filter(
          (face) => face.host === node || face.host === node.parentElement,
        ).length,
    ),
    'no face on a surface M1-08 leaves still',
  ).toBe(0);
}

test('Calm tooltips, menus, notices and sheets arrive and leave within budget without moving the show controls', async () => {
  // With a graphics chip on every runner (chipforce, the lead's 20:45 plan): the Library sheet's exit is a fold's fade,
  // made only with one (fold.ts), and CI's Windows draws without one, so there it was never made nor timed. The chip is
  // chosen as rail-drawer.spec.ts chooses it, and data-chip proves it took.
  const { app } = await launchApp({ DRASHTI_TEST_GPU_COMPOSITING: 'enabled' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await expect(win.locator('html')).toHaveAttribute('data-opened', '');
    await watchExits(win);
    await watchFaces(win);
    await openLibrary(win);
    const row = win.getByTestId('presentation-list').getByRole('button').first();
    const show = win.getByTestId('blackout-button');
    const before = await show.boundingBox();
    expect(before).not.toBeNull();

    // A key that has a tooltip of the window's own: those of the top bar have one card between them (alpha.31).
    await win.getByTestId('help-toggle').hover();
    const tip = win.locator('[role="tooltip"]');
    await expect(tip).toBeVisible();
    await paints(tip, 120);
    expect(await show.boundingBox()).toEqual(before);
    await win.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);

    // Escape also closes the Library sheet that owns the row. Restore it for the menu checks.
    await expect(win.getByTestId('library-sheet')).toHaveCount(0);
    await openLibrary(win);
    await row.focus();
    await row.click({ button: 'right' });
    // The owner's Console menu grows out of what opened it, a cut of its face, its last row there in 240 ms; the old
    // 180 ms CSS surface-in is retired.
    await paints(win.getByRole('menu'), 240, ['clipPath', 'opacity', 'translate']);
    await win.keyboard.press('Escape');
    await expect(row).toBeFocused();

    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    const sheet = win.locator('[data-motion="sheet"]');
    await expect(sheet).toBeVisible();
    // The Screens sheet holds the screens' live pictures ([data-a11y-picture], ScreenCards.tsx): it arrives still.
    await expect(sheet.locator('[data-a11y-picture]').first()).toBeAttached();
    await arrivesStill(sheet);
    await win.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    expect(await show.boundingBox()).toEqual(before);

    // This is the pointer-positive notice path; the preceding Escape correctly suppresses keyboard motion.
    await win.mouse.move(1, 1);
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows())
        if (w.webContents.getURL().includes('index.html'))
          w.webContents.send('app:notice', { text: 'Placeholder transient notice' });
    });
    const notice = win.getByTestId('operator-notice');
    await expect(notice).toBeVisible();
    // From its pill to its full width in 300 ms (alpha.31, no. 17), where its face came up 6 px within 180: that was not
    // seen. Its frame and what is pressed in it still hold still from the first frame.
    await paints(notice, 300, ['clipPath', 'opacity']);
    expect(await show.boundingBox()).toEqual(before);
    await notice.getByRole('button', { name: 'Dismiss', exact: true }).click();
    await expect(notice).toHaveCount(0);
    // Each left at once (alpha.29: the owner's close is a blank face, by pointer only, never a copy of the surface's
    // words; motion.ts and fold.ts build no leaving copy in the operator window, M1-IMPLEMENTATION-left.md).
    expect(await exits(win)).toEqual([]);
    await expect(win.locator('[data-leaving-host]')).toHaveCount(0);
    expect(await show.boundingBox()).toEqual(before);
  } finally {
    await app.close();
  }
});

test('a transient containing, inside, or itself a show control stays completely still in Calm and Lively', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    for (const mode of ['calm', 'lively'] as const) {
      expect(
        await win.evaluate(
          (m: 'calm' | 'lively' | 'off') => (globalThis as PageGlobals).drashti.appearance.setMotion(m),
          mode,
        ),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-interface-motion', mode);
      const moving = await win.evaluate(() => {
        const fixture = document.createElement('div');
        fixture.style.cssText = 'position:fixed;top:8px;left:8px';
        for (const kind of ['scrim', 'dialog', 'sheet', 'pop', 'notice']) {
          const parent = document.createElement('div');
          parent.dataset['motion'] = kind;
          const control = document.createElement('button');
          control.dataset['showControl'] = '';
          control.textContent = 'Placeholder show control';
          const child = document.createElement('span');
          child.dataset['motion'] = kind;
          control.append(child);
          parent.append(control);
          const visual = document.createElement('span');
          visual.className = 'motionui-visual';
          visual.textContent = 'Placeholder protected visual';
          parent.append(visual);
          fixture.append(parent);
          const self = control.cloneNode(true) as HTMLElement;
          self.dataset['motion'] = kind;
          fixture.append(self);
        }
        document.body.append(fixture);
        const found = [...fixture.querySelectorAll('*')].flatMap((node) => {
          const seen = getComputedStyle(node);
          return seen.animationName !== 'none' ||
            seen.transitionDuration.split(',').some((d) => Number.parseFloat(d) > 0)
            ? [`${node.tagName}: ${seen.animationName} ${seen.transitionDuration}`]
            : [];
        });
        fixture.remove();
        return found;
      });
      expect(moving, mode).toEqual([]);
    }
  } finally {
    await app.close();
  }
});

// C084, retired with the owner's own yes (16 Dec 2026, in sc-opmo's session; asked by the lead at 11:27). Both judged
// alpha.28's leaving copy, a clone of the surface in a closed shadow root, which alpha.29's operator motion replaced
// with a paint-only ghost (847a5be00; motion.ts leave() → leaveOperatorPaint). Their rules are kept, at least as
// strictly, on the native routes in operator-motion-items.spec.ts:
// - 'switching Off removes a menu exit already running inside a closed shadow root': its M1-07 case (a menu's pointer
//   close leaves a ghost that goes within a frame of Off; Escape makes none).
// - 'chat arrives calmly, its exit stays private, and Off or reduced motion leaves chat and tooltips still': its M1-09
//   case (the chat takes no focus and moves nothing as it comes; focus stays on Black-out; its close is a wordless,
//   inert ghost at its card; in Off and reduced motion the chat and a tooltip arrive still, and no ghost is made).

test('secondary desktop exits retain their original timing, curve and animation', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    const defaults = await win.evaluate(() => {
      const was = document.body.className;
      const fixture = document.createElement('div');
      fixture.style.cssText = 'position:fixed;left:-9999px;top:0';
      try {
        document.body.classList.remove('operator');
        for (const kind of ['dialog', 'sheet', 'pop', 'notice']) {
          const copy = document.createElement('div');
          copy.dataset['leaving'] = kind;
          copy.append(document.createElement('div'));
          fixture.append(copy);
        }
        document.body.append(fixture);
        return [...fixture.children].flatMap((copy) => {
          const parts = [
            copy,
            ...(copy.matches('[data-leaving="dialog"], [data-leaving="sheet"]') ? copy.children : []),
          ];
          return parts.map((part) => {
            const st = getComputedStyle(part);
            return {
              kind: copy.getAttribute('data-leaving'),
              panel: part !== copy,
              name: st.animationName,
              ms: Number.parseFloat(st.animationDuration) * 1000,
              easing: st.animationTimingFunction,
            };
          });
        });
      } finally {
        fixture.remove();
        document.body.className = was;
      }
    });
    expect(defaults).toHaveLength(6);
    for (const result of defaults) {
      const sheet = result.kind === 'sheet' && result.panel;
      expect(result.name).toBe(
        result.panel
          ? sheet
            ? 'sheet-out'
            : 'drop-out'
          : result.kind === 'pop' || result.kind === 'notice'
            ? 'drop-out'
            : 'fade-out',
      );
      expect(result.ms).toBe(150);
      expect(result.easing).toBe(sheet ? 'cubic-bezier(0.32, 0.72, 0, 1)' : 'cubic-bezier(0.23, 1, 0.32, 1)');
    }
  } finally {
    await app.close();
  }
});

type PressWindow = typeof globalThis & { edgePress: { down: number; up: number; click: number } };

/** Native input does not wait for a stable locator. Advance the entrance while the same edge press is held. */
async function pressThroughEntrance(win: Page, surface: Locator, action: Locator): Promise<void> {
  const animations = await surface.evaluate((node) => {
    const moving = node.getAnimations({ subtree: true });
    for (const a of moving) {
      a.pause();
      a.currentTime = 0;
    }
    return moving.length;
  });
  expect(animations, 'the test must advance a real entrance, even after a slow IPC reply').toBeGreaterThan(0);
  await action.evaluate((node) => {
    const counts = { down: 0, up: 0, click: 0 };
    (globalThis as PressWindow).edgePress = counts;
    node.addEventListener('mousedown', () => {
      counts.down += 1;
    });
    node.addEventListener('mouseup', () => {
      counts.up += 1;
    });
    node.addEventListener('click', () => {
      counts.click += 1;
    });
  });
  const first = { card: await surface.boundingBox(), action: await action.boundingBox() };
  if (!first.card || !first.action) throw new Error('Transient or action is not drawn');
  const point = { x: first.action.x + first.action.width / 2, y: first.action.y + 0.5 };
  await win.mouse.move(point.x, point.y);
  await win.mouse.down();
  await surface.evaluate((node) => {
    for (const a of node.getAnimations({ subtree: true })) a.finish();
  });
  const last = { card: await surface.boundingBox(), action: await action.boundingBox() };
  await win.mouse.up();
  expect(await win.evaluate(() => (globalThis as PressWindow).edgePress)).toEqual({
    down: 1,
    up: 1,
    click: 1,
  });
  expect(first).toEqual(last);
}

for (const simple of [false, true]) {
  for (const motion of ['calm', 'lively'] as const) {
    test(`native edge presses survive chat, menu and notice entrances (${simple ? 'Simple' : 'Pro'}, ${motion})`, async () => {
      const { app } = await launchApp(NETWORK_ENV);
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await win.emulateMedia({ reducedMotion: 'no-preference' });
        await sizeOperatorWindow(app, win, CI_WINDOW);
        await expect(win.locator('html')).toHaveAttribute('data-opened', '');
        const { port } = await networkOn(win);
        const token = await pairToken(win, port, 'remote', 'Placeholder phone');
        expect(
          (
            await apiCall(port, CHAT_API.name, {
              method: 'POST',
              token,
              body: { name: 'Placeholder Sender' },
            })
          ).status,
        ).toBe(200);
        expect(
          await win.evaluate(
            async ({ simple, motion }) => {
              const d = (globalThis as PageGlobals).drashti;
              const made = await d.playlists.create('Placeholder edge playlist', null, false);
              if (!made.ok) throw new Error(made.message);
              // Simple Mode locks Appearance: choose the fixture's motion while still in Pro.
              const result = await d.appearance.setMotion(motion);
              if (simple) {
                await d.app.setSimpleFeature('chat', true);
                await d.app.setMode('simple');
              }
              // Both chip paths are intentional: the old Lively 6 px travel is the hardest edge press.
              document.documentElement.dataset['chip'] = 'yes';
              return result;
            },
            { simple, motion },
          ),
        ).toEqual({ ok: true });
        await expect(win.getByTestId('simple-mode')).toHaveCount(simple ? 1 : 0);
        await expect(win.locator('html')).toHaveAttribute('data-interface-motion', motion);
        const send = async (text: string) => {
          expect((await apiCall(port, CHAT_API.send, { method: 'POST', token, body: { text } })).status).toBe(
            200,
          );
        };
        const chat = win.getByTestId('chat-pop');
        await holdNext(win, '[data-testid="chat-pop"]');
        await send('Placeholder dismiss during entrance');
        await expect(chat).toBeVisible();
        await pressThroughEntrance(win, chat, win.getByTestId('chat-pop-dismiss'));
        await expect(chat).toHaveCount(0);
        await holdNext(win, '[data-testid="chat-pop"]');
        await send('Placeholder open during entrance');
        await expect(chat).toBeVisible();
        await pressThroughEntrance(win, chat, win.getByTestId('chat-pop-open'));
        await expect(chat).toHaveCount(0);
        await expect(win.getByTestId('group-chat-toggle')).toHaveAttribute('aria-expanded', 'true');
        await win.getByTestId('group-chat-toggle').click();

        const row = win.getByTestId('playlist-node').filter({ hasText: 'Placeholder edge playlist' });
        await holdNext(win, '[role="menu"]');
        await row.click({ button: 'right' });
        const menu = win.getByRole('menu');
        await pressThroughEntrance(win, menu, menu.getByRole('menuitem', { name: 'Rename…', exact: true }));
        await expect(menu).toHaveCount(0);
        await expect(win.getByTestId('rename-field')).toHaveCount(1);
        await win.getByTestId('rename-field').press('Escape');

        const showNotice = () =>
          app.evaluate(({ BrowserWindow }) => {
            for (const w of BrowserWindow.getAllWindows())
              if (w.webContents.getURL().includes('index.html'))
                w.webContents.send('app:notice', { text: 'Placeholder edge notice' });
          });
        const notice = win.getByTestId('operator-notice');
        await holdNext(win, '[data-testid="operator-notice"]');
        await showNotice();
        await expect(notice).toBeVisible();
        await pressThroughEntrance(
          win,
          notice,
          notice.getByRole('button', { name: 'Report this…', exact: true }),
        );
        const report = win.getByRole('dialog', { name: 'Report a Problem', exact: true });
        await expect(report).toHaveCount(1);
        await win.keyboard.press('Escape');
        await expect(report).toHaveCount(0);
        // A fresh notice mounts a fresh visual entrance for the dismiss press too.
        await notice.getByRole('button', { name: 'Dismiss', exact: true }).click();
        await expect(notice).toHaveCount(0);
        await holdNext(win, '[data-testid="operator-notice"]');
        await showNotice();
        await expect(notice).toBeVisible();
        await pressThroughEntrance(win, notice, notice.getByRole('button', { name: 'Dismiss', exact: true }));
        await expect(notice).toHaveCount(0);
      } finally {
        await app.close();
      }
    });
  }

  test(`tooltip and chat shown during opening remain settled after the hold releases (${simple ? 'Simple' : 'Pro'})`, async () => {
    const { app } = await launchApp(NETWORK_ENV);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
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
      await send('Placeholder initial chat view');
      if (simple) {
        await win.evaluate(async () => {
          const d = (globalThis as PageGlobals).drashti;
          await d.app.setSimpleFeature('chat', true);
          await d.app.setMode('simple');
        });
        await expect(win.getByTestId('simple-mode')).toHaveCount(1);
      }
      await win.addInitScript(() => {
        const idle = window.requestIdleCallback.bind(window);
        const cancel = window.cancelIdleCallback.bind(window);
        const waiting = new Map<number, IdleRequestCallback>();
        let id = 0;
        window.requestIdleCallback = (callback) => {
          waiting.set(++id, callback);
          return id;
        };
        window.cancelIdleCallback = (key) => {
          waiting.delete(key);
        };
        (globalThis as OpeningWindow).releaseOpening = () => {
          window.requestIdleCallback = idle;
          window.cancelIdleCallback = cancel;
          for (const callback of waiting.values()) callback({ didTimeout: false, timeRemaining: () => 50 });
          waiting.clear();
        };
        (globalThis as OpeningWindow).transientStarts = [];
        document.addEventListener('animationstart', (event) => {
          if (
            event.target instanceof Element &&
            event.target.closest('.motionui-tooltip, [data-testid="chat-pop"]')
          )
            (globalThis as OpeningWindow).transientStarts.push(event.animationName);
        });
      });
      await win.reload();
      await operatorReady(win);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await expect(win.locator('html')).not.toHaveAttribute('data-opened');
      // A DOM click, without pointer/key down, reads the initial chat view without settling opening.
      const toggle = win.getByTestId('tool-rail-chat');
      await toggle.evaluate((node: HTMLElement) => node.click());
      await expect(win.getByTestId('chat-text-box')).toBeVisible();
      await expect(win.getByTestId('section-chat')).toContainText('Placeholder initial chat view');
      await toggle.evaluate((node: HTMLElement) => node.click());
      // A tooltip of the window's own: Help's in the show bar (the screens' count's in the top bar until alpha.31, which
      // has one card there).
      await win.getByTestId('help-toggle').hover();
      const tip = win.locator('[role="tooltip"]');
      await expect(tip).toBeVisible();
      await send('Placeholder chat during opening');
      const chat = win.getByTestId('chat-pop');
      await expect(chat).toContainText('Placeholder chat during opening');
      const noArrival = async () => {
        for (const node of [tip, chat]) {
          await expect(node).not.toHaveAttribute('data-motion');
          expect(await node.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
        }
        expect(await win.evaluate(() => (globalThis as OpeningWindow).transientStarts)).toEqual([]);
      };
      await expect(win.locator('html')).not.toHaveAttribute('data-opened');
      await noArrival();
      await win.evaluate(() => (globalThis as OpeningWindow).releaseOpening());
      await expect(win.locator('html')).toHaveAttribute('data-opened', '');
      await win.evaluate(
        () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      );
      await noArrival();
      // New surfaces after release still get their ordinary entrance, so the guard cannot disable all motion.
      await win.getByTestId('chat-pop-dismiss').evaluate((node: HTMLElement) => node.click());
      await expect(chat).toHaveCount(0);
      await send('Placeholder chat after opening');
      await expect(chat).toBeVisible();
      await expect(chat).toHaveAttribute('data-motion', 'notice');
      expect(await chat.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBeGreaterThan(0);
      await win.mouse.move(1, 1);
      await expect(tip).toHaveCount(0);
      await watchFaces(win);
      // The owner makes a second tooltip within300ms immediate; test a genuinely cold new entrance here.
      await letTimePass(win, 301, 'past the approved second-tooltip warm interval');
      await win.getByTestId('help-toggle').hover();
      await expect(tip).toBeVisible();
      await expect(tip).toHaveAttribute('data-motion', 'pop');
      await paints(tip, 120);
    } finally {
      await app.close();
    }
  });
}

type OpeningWindow = typeof globalThis & { releaseOpening: () => void; transientStarts: string[] };
