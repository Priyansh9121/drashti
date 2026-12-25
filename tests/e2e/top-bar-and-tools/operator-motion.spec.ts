import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import {
  launchApp as launchNative,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { ACTIVE_APPEARANCES } from '../helpers/seeing/approved-appearance-axis';

/** An explicit profile is never enrolled in the general fixture's passing-profile sweep. */
async function launchApp(env: Record<string, string>) {
  const folder = test.info().outputPath('profiles');
  mkdirSync(folder, { recursive: true });
  return launchNative(env, mkdtempSync(join(folder, 'profile-')));
}

interface Observation {
  mode: 'lively' | 'calm' | 'off';
  systemReduced: boolean;
  finePointer: boolean;
  recentInput: 'pointer' | 'keyboard' | 'none';
  opened: boolean;
  sinceShow: number;
  factoryStarts: number;
  animationFactoryStarts: number;
  knobAnimationStarts: number;
  timerStarts: number;
  frameStarts: number;
  activeTimers: number;
  activeFrames: number;
  activeTransient: number;
  activeAmbient: number;
  peakTransient: number;
  peakAmbient: number;
  paintNodes: number;
}
type TraceWindow = typeof globalThis & {
  operatorPaintCalls: {
    paint: boolean;
    /** On the face a notice opens with (motion/notices/notice.ts), which is no part of what is read or pressed. */
    face: boolean;
    /** A part of a control's own icon, as it says what the control does (motion/answers/icon-moves.ts). */
    icon: boolean;
    protected: boolean;
    notice: boolean;
    properties: string[];
    target: {
      tag: string;
      isConnected: boolean;
      id: string;
      hostTestId: string | null;
      data: Record<string, string>;
    };
    options: { duration: number | string | null; easing: string | null; suppliedAs: string };
    stack: string | null;
  }[];
};

/** Missing lifecycle evidence fails; an unobserved engine is never reported as zero. */
async function observation(win: Page): Promise<Observation> {
  const value = await win.evaluate(() => {
    const read: unknown = Reflect.get(
      document.documentElement,
      Symbol.for('drashti.operator-motion.observation'),
    );
    return typeof read === 'function'
      ? { found: true, value: (read as () => Observation)() }
      : { found: false, value: null };
  });
  expect(value.found, 'the actual operator entry installs the approved paint owner').toBe(true);
  if (!value.value) throw new Error('Missing operator lifecycle observation');
  for (const key of [
    'factoryStarts',
    'animationFactoryStarts',
    'knobAnimationStarts',
    'timerStarts',
    'frameStarts',
    'activeTimers',
    'activeFrames',
    'paintNodes',
  ] as const)
    expect(Number.isFinite(value.value[key]), `observed ${key}`).toBe(true);
  return value.value;
}

async function motion(win: Page, mode: Observation['mode']) {
  expect(
    await win.evaluate((m) => (globalThis as PageGlobals).drashti.appearance.setMotion(m), mode),
  ).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-interface-motion', mode);
}

/** A colour whose light stands still: a shiny one's passes over its bars by itself, whatever is pressed (LookMotion.tsx). */
async function stillColour(win: Page) {
  const plain = ACTIVE_APPEARANCES.find((a) => a.base === 'dark' && !a.moving?.kinds.length)?.id ?? '';
  expect(await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), plain)).toEqual({
    ok: true,
  });
  await expect(win.locator('html')).toHaveAttribute('data-appearance', plain);
  await expect(win.locator('html')).toHaveAttribute('data-look-motion', '');
}

async function trackPaint(win: Page) {
  await win.evaluate(() => {
    const w = globalThis as TraceWindow;
    w.operatorPaintCalls = [];
    const native = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as
      Element['animate'] | undefined;
    if (!native) throw new Error('Native animation observation unavailable');
    Element.prototype.animate = function (this: Element, frames, options) {
      const keys = Array.isArray(frames)
        ? frames.flatMap((frame) => Object.keys(frame))
        : Object.keys(frames ?? {});
      const duration = typeof options === 'number' ? options : options?.duration;
      w.operatorPaintCalls.push({
        paint: this.closest('[data-operator-motion-paint]') !== null,
        face: this.closest('[data-answer-face]') !== null,
        icon: this.closest('svg.lucide[data-moves]') !== null,
        protected:
          this.closest('[data-show-control], [data-a11y-picture], body.output') !== null ||
          this.querySelector('[data-show-control], [data-a11y-picture]') !== null,
        notice: this.closest('[data-notice]') !== null,
        properties: [...new Set(keys.filter((key) => !['offset', 'easing', 'composite'].includes(key)))],
        target: {
          tag: this.tagName,
          isConnected: this.isConnected,
          id: this.id,
          hostTestId: this.closest('[data-testid]')?.getAttribute('data-testid') ?? null,
          data: Object.fromEntries(
            [...this.attributes]
              .filter((attribute) => attribute.name.startsWith('data-'))
              .map((attribute) => [attribute.name, attribute.value]),
          ),
        },
        options: {
          duration:
            duration === undefined ? null : typeof duration === 'number' ? duration : String(duration),
          easing: typeof options === 'object' ? (options.easing ?? null) : null,
          suppliedAs: options === undefined ? 'absent' : typeof options,
        },
        stack: new Error('Operator Element.animate call').stack ?? null,
      });
      return native.call(this, frames, options);
    };
  });
}

/** Read the owner's real mouse without moving it; unavailable evidence never becomes a guessed point. */
function nativePointerEvidence() {
  const source = 'NSEvent.mouseLocation';
  if (process.platform !== 'darwin') return { source, status: 'unavailable on this host' };
  const startedAt = new Date().toISOString();
  try {
    const raw = execFileSync(
      '/usr/bin/osascript',
      [
        '-l',
        'JavaScript',
        '-e',
        'ObjC.import("AppKit"); var p = $.NSEvent.mouseLocation; JSON.stringify({x:Number(p.x),y:Number(p.y)});',
      ],
      { encoding: 'utf8', timeout: 2000 },
    );
    const value: unknown = JSON.parse(raw);
    return {
      source,
      startedAt,
      finishedAt: new Date().toISOString(),
      coordinateSystem: 'AppKit screen points',
      value,
    };
  } catch (error) {
    return { source, startedAt, status: 'unavailable', reason: String(error) };
  }
}

async function recordPaintCalls(win: Page, phase: string) {
  const calls = await win.evaluate(() => (globalThis as TraceWindow).operatorPaintCalls);
  const hover = await win.evaluate(() => ({
    recordedAt: new Date().toISOString(),
    focused: document.hasFocus(),
    mode: document.documentElement.dataset['interfaceMotion'] ?? null,
    base: document.documentElement.dataset['base'] ?? null,
    elements: [...document.querySelectorAll(':hover')].slice(-6).map((node) => ({
      tag: node.tagName,
      id: node.id,
      testId: node.getAttribute('data-testid'),
    })),
  }));
  const pointer = nativePointerEvidence();
  const evidence = { phase, calls, hover, pointer };
  await test.info().attach(`operator-animate-${phase}.json`, {
    body: JSON.stringify(evidence, null, 2),
    contentType: 'application/json',
  });
  console.log('OPERATOR_ANIMATE_CALLS', JSON.stringify(evidence));
  return calls;
}

const protectedBoxes = (win: Page) =>
  win.locator('[data-show-control]').evaluateAll((nodes) =>
    nodes.map((node) => {
      const r = node.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }),
  );

for (const systemReduced of [false, true])
  test(`Reduced owner creates no target, animation, timer, frame or paint (${systemReduced ? 'system override' : 'saved off'})`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_GPU_COMPOSITING: 'enabled' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await motion(win, systemReduced ? 'lively' : 'off');
      if (systemReduced) await win.emulateMedia({ reducedMotion: 'reduce' });
      await win.reload();
      await operatorReady(win);
      await sizeOperatorWindow(app, win, CI_WINDOW);
      const before = await observation(win);
      expect(before).toMatchObject({
        mode: 'off',
        systemReduced,
        factoryStarts: 0,
        animationFactoryStarts: 0,
        knobAnimationStarts: 0,
        timerStarts: 0,
        frameStarts: 0,
        paintNodes: 0,
      });
      const library = await openLibrary(win);
      await library.getByTestId('library-close').click();
      await win.getByTestId('library-button').press('Enter');
      await expect(win.getByTestId('library-sheet')).toBeVisible();
      await win.keyboard.press('Escape');
      expect(await observation(win)).toMatchObject({
        factoryStarts: 0,
        animationFactoryStarts: 0,
        knobAnimationStarts: 0,
        timerStarts: 0,
        frameStarts: 0,
        activeTimers: 0,
        activeFrames: 0,
        paintNodes: 0,
      });
    } finally {
      await app.close();
    }
  });

for (const mode of ['calm', 'lively'] as const)
  test(`${mode}: the native target, label and show boxes stay still while its paint responds`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_GPU_COMPOSITING: 'enabled' });
    let evidenceWindow: Page | undefined;
    try {
      const win = await operatorPage(app);
      evidenceWindow = win;
      await operatorReady(win);
      await sizeOperatorWindow(app, win, CI_WINDOW);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await motion(win, mode);
      await stillColour(win);
      await expect(win.locator('html')).toHaveAttribute('data-opened', '');
      await expect.poll(async () => (await observation(win)).sinceShow).toBeGreaterThan(800);
      await trackPaint(win);
      const button = win.getByTestId('library-button');
      const beforeBox = await button.boundingBox();
      expect(beforeBox).not.toBeNull();
      if (!beforeBox) throw new Error('Missing native Library button');
      const label = await button.textContent();
      const show = await protectedBoxes(win);
      expect(show.length).toBeGreaterThan(0);
      const before = await observation(win);
      // Read from the press on, for 600 ms, what the press itself starts: it gives within 80 ms (alpha.31), over before
      // the checks below have come back. By a timer, not by the frames: GitHub's Mac can draw none in that time.
      await button.evaluate((node) => {
        const paints: { owned: boolean; show: boolean }[] = [];
        const seen = new Set<Animation>();
        Reflect.set(
          globalThis,
          '__pressPaint',
          new Promise<typeof paints>((resolve) => {
            node.addEventListener(
              'pointerdown',
              () => {
                const pressed = performance.now();
                const at = Number(document.timeline.currentTime);
                const look = () => {
                  for (const a of node.getAnimations({ subtree: true })) {
                    if (seen.has(a) || a.startTime === null || Number(a.startTime) < at) continue;
                    seen.add(a);
                    const effect = a.effect as KeyframeEffect;
                    if (!effect.getKeyframes().some((f) => 'transform' in f || 'opacity' in f)) continue;
                    const target = effect.target;
                    paints.push({
                      owned:
                        target instanceof Element &&
                        target !== node &&
                        target.closest('[data-console-button]') === node,
                      show: target instanceof Element && target.closest('[data-show-control]') !== null,
                    });
                  }
                  if (performance.now() - pressed < 600) return;
                  clearInterval(looks);
                  resolve(paints);
                };
                const looks = setInterval(look, 4);
              },
              { once: true, capture: true },
            );
          }),
        );
      });
      await win.mouse.move(beforeBox.x + beforeBox.width / 2, beforeBox.y + beforeBox.height / 2);
      await win.mouse.down();
      const during = await button.boundingBox();
      expect(during).not.toBeNull();
      if (!during) throw new Error('Native target moved away');
      for (const key of ['x', 'y', 'width', 'height'] as const)
        expect(Math.abs(during[key] - beforeBox[key])).toBeLessThanOrEqual(0.01);
      expect(await button.textContent()).toBe(label);
      const currentShow = await protectedBoxes(win);
      expect(currentShow).toHaveLength(show.length);
      for (let i = 0; i < show.length; i++) {
        const a = show[i],
          b = currentShow[i];
        if (!a || !b) throw new Error('A protected target vanished');
        for (const key of ['x', 'y', 'width', 'height'] as const)
          expect(Math.abs(a[key] - b[key])).toBeLessThanOrEqual(0.01);
      }
      const after = await observation(win);
      // E9: Console CSS owns the approved press; the replaced legacy factory must stay idle.
      expect(after.factoryStarts).toBe(before.factoryStarts);
      const activePaint = await win.evaluate(
        () => Reflect.get(globalThis, '__pressPaint') as Promise<{ owned: boolean; show: boolean }[]>,
      );
      expect(activePaint.length).toBeGreaterThan(0);
      for (const paint of activePaint) expect(paint).toEqual({ owned: true, show: false });
      expect(after.peakTransient).toBeLessThanOrEqual(3);
      expect(after.peakAmbient).toBeLessThanOrEqual(1);
      const calls = await recordPaintCalls(win, `${mode}-before-assertion`);
      // alpha.31: in Lively the book in Library's own icon closes half and opens again; in Calm it lies still.
      const book = calls.filter((call) => call.icon);
      if (mode === 'calm') expect(book).toEqual([]);
      else expect(book.length, 'the icon says what it opens').toBeGreaterThan(0);
      for (const { protected: held, properties, target, options } of book)
        expect([held, properties, target.tag, target.hostTestId, options.duration]).toEqual([
          false,
          ['scale'],
          'path',
          'library-button',
          300,
        ]);
      // CSS transition events are proved above; legacy WAAPI calls, if any, still obey their original guards.
      for (const call of calls.filter((c) => !c.icon)) {
        expect(call.paint).toBe(true);
        expect(call.protected).toBe(false);
        expect(call.properties.every((property) => ['transform', 'opacity'].includes(property))).toBe(true);
      }
      await win.mouse.up();
      await expect(win.getByTestId('library-sheet')).toBeVisible();
      await win.getByTestId('library-close').click();
      await expect(button).toBeFocused();
    } finally {
      try {
        if (evidenceWindow && !evidenceWindow.isClosed())
          await recordPaintCalls(evidenceWindow, `${mode}-before-teardown`);
      } finally {
        await app.close();
      }
    }
  });

test('a live Off change cancels actual owned paint immediately and cannot replay on keyboard input', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_GPU_COMPOSITING: 'enabled' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await motion(win, 'lively');
    await expect(win.locator('html')).toHaveAttribute('data-opened', '');
    await expect.poll(async () => (await observation(win)).sinceShow).toBeGreaterThan(800);
    const button = win.getByTestId('library-button');
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await button.hover();
    await win.mouse.down();
    await expect
      .poll(() =>
        button.evaluate(
          (node) => node.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
        ),
      )
      .toBeGreaterThan(0);
    await motion(win, 'off');
    await expect
      .poll(() =>
        button.evaluate(
          (node) => node.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
        ),
      )
      .toBe(0);
    expect(await observation(win)).toMatchObject({
      mode: 'off',
      activeTransient: 0,
      activeAmbient: 0,
      activeTimers: 0,
      activeFrames: 0,
      paintNodes: 0,
    });
    await win.mouse.move(1, 1);
    await win.mouse.up();
    const before = await observation(win);
    await win.getByTestId('library-button').press('Enter');
    await expect(win.getByTestId('library-sheet')).toBeVisible();
    expect((await observation(win)).factoryStarts).toBe(before.factoryStarts);
    expect(
      await win
        .getByTestId('library-sheet')
        .evaluate(
          (node) => node.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
        ),
    ).toBe(0);
  } finally {
    await app.close();
  }
});

test('keyboard validation keeps the native notice immediate without starting state paint', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_GPU_COMPOSITING: 'enabled' });
  let evidenceWindow: Page | undefined;
  try {
    const win = await operatorPage(app);
    evidenceWindow = win;
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await motion(win, 'lively');
    await expect.poll(async () => (await observation(win)).sinceShow).toBeGreaterThan(800);
    await openLibrary(win);
    const newPresentation = win.getByTestId('library-tools').getByRole('button', { name: 'New…' });
    await newPresentation.click();
    const editor = win.getByTestId('words-editor');
    const make = editor.getByRole('button', { name: 'Make slides' });
    const notice = editor.locator('[data-notice]');
    await expect(editor).toBeVisible();
    await expect(notice).toHaveCount(0);
    await expect.poll(async () => (await observation(win)).activeTransient).toBe(0);
    expect(await observation(win)).toMatchObject({ mode: 'lively', finePointer: true });
    await trackPaint(win);

    // The real Main validation response proves this native notice can start its eligible paint.
    await make.click();
    await expect(notice).toHaveText('Give the presentation a name.');
    const pointerCalls = await recordPaintCalls(win, 'notice-pointer-positive');
    // alpha.31 (the owner's twenty small movements, no. 17): it opens from the pill round its icon, on Console's own face
    // (motion/notices/notice.ts), where M1-09's face came up 6 px.
    expect(
      pointerCalls.some(
        (call) =>
          call.notice &&
          call.target.data['data-answer-face'] !== undefined &&
          call.properties.includes('clipPath'),
      ),
    ).toBe(true);

    // Cancel/reopen uses the native route and gives the keyboard a newly mounted notice to reveal.
    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await newPresentation.click();
    await expect(editor).toBeVisible();
    await expect(notice).toHaveCount(0);
    await make.focus();
    await expect.poll(async () => (await observation(win)).activeTransient).toBe(0);
    const before = await observation(win);
    const beforeCalls = await recordPaintCalls(win, 'notice-keyboard-before');
    await make.press('Enter');
    await expect(notice).toHaveText('Give the presentation a name.');
    const after = await observation(win);
    const afterCalls = await recordPaintCalls(win, 'notice-keyboard-after');
    console.log('OPERATOR_KEYBOARD_STATE', JSON.stringify({ before, after }));
    expect(after).toMatchObject({
      recentInput: 'keyboard',
      factoryStarts: before.factoryStarts,
      animationFactoryStarts: before.animationFactoryStarts,
      timerStarts: before.timerStarts,
      frameStarts: before.frameStarts,
      activeTransient: 0,
      activeTimers: 0,
      activeFrames: 0,
      paintNodes: 0,
    });
    expect(afterCalls.slice(beforeCalls.length).filter((call) => call.notice)).toEqual([]);
  } finally {
    try {
      if (evidenceWindow && !evidenceWindow.isClosed())
        await recordPaintCalls(evidenceWindow, 'notice-state-before-teardown');
    } finally {
      await app.close();
    }
  }
});

test('the native Undo line opens out of its pill, its Undo held still, and restores the real presentation', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_GPU_COMPOSITING: 'enabled' });
  let evidenceWindow: Page | undefined;
  try {
    const win = await operatorPage(app);
    evidenceWindow = win;
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await motion(win, 'lively');
    await expect.poll(async () => (await observation(win)).sinceShow).toBeGreaterThan(800);
    const library = await openLibrary(win);
    await library.getByRole('button', { name: 'New…' }).click();
    const editor = win.getByTestId('words-editor');
    const name = 'Operator Undo પરીક્ષણ';
    await editor.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
    await editor.getByTestId('words-text').fill('Placeholder words\nપરીક્ષણ પંક્તિ');
    await editor.getByRole('button', { name: 'Make slides' }).click();
    await expect(editor).toHaveCount(0);
    const allRows = library.getByTestId('presentation-row');
    const presentation = allRows.filter({ hasText: name });
    await expect(presentation).toHaveCount(1);
    await expect(presentation).toContainText(name);
    const beforeRows = await allRows.count();
    await expect.poll(async () => (await observation(win)).activeTransient).toBe(0);
    expect(await observation(win)).toMatchObject({ mode: 'lively', finePointer: true });
    await trackPaint(win);

    await library.getByRole('button', { name: `Delete “${name}”`, exact: true }).click();
    const undo = win.getByTestId('undo-removal');
    await expect(undo).toContainText(name);
    await expect(presentation).toHaveCount(0);
    await expect(allRows).toHaveCount(beforeRows - 1);
    const calls = await recordPaintCalls(win, 'native-undo-before-assertion');
    const undoCalls = calls.filter((call) => call.target.hostTestId === 'undo-removal');
    // alpha.31: as every notice, out of a pill (motion/notices/notice.ts), in the place of M1-09's rise; its pill is its own
    // Undo. A face is cut open behind it; its Undo stands there, and its words, solid, only come up from beside it.
    const opens = undoCalls.filter((call) => call.face && call.properties.includes('clipPath'));
    expect(
      opens.length,
      'the actual UndoBar opens as a notice does, not only ordinary Notice',
    ).toBeGreaterThan(0);
    for (const call of undoCalls) {
      expect(call.target.isConnected).toBe(true);
      expect(call.paint, 'once: never the older rise with it').toBe(false);
      expect(call.protected).toBe(false);
      const may = call.face ? ['clipPath', 'opacity'] : call.target.tag === 'BUTTON' ? [] : ['translate'];
      expect(call.properties.every((property) => may.includes(property))).toBe(true);
      expect(Number(call.options.duration)).toBeLessThanOrEqual(300);
    }
    await expect(undo.locator('[data-answer-face]')).toHaveCount(0);
    expect(await undo.evaluate((node) => (node as HTMLElement).style.cssText)).toBe('');
    await undo.getByRole('button', { name: 'Undo' }).click();
    await expect(presentation).toHaveCount(1);
    await expect(presentation).toContainText(name);
    await expect(allRows).toHaveCount(beforeRows);
    await expect.poll(async () => (await observation(win)).paintNodes).toBe(0);
  } finally {
    try {
      if (evidenceWindow && !evidenceWindow.isClosed())
        await recordPaintCalls(evidenceWindow, 'native-undo-before-teardown');
    } finally {
      await app.close();
    }
  }
});
