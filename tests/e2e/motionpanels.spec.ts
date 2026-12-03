import type { ElectronApplication, Page } from '@playwright/test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  closeLibrary,
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';
import { mouseDrag } from './mouse-drag';
import { pauseStructuralArrival, watchStructuralCss } from './motionpanels-arrival';
import {
  prepareStructuralFrameMarker,
  structuralFrameMatches,
  waitForStructuralPaint,
} from './motionpanels-rendering';
import { makeTestImage } from './test-media';

interface MotionRecord {
  name: string;
  target: string;
  unsafe: boolean;
}
interface Probe {
  motionpanels: {
    records: MotionRecord[];
    exits: { kind: string; inert: boolean; clipped: boolean }[];
    lastShow: number;
  };
}

/** Watch from inside the renderer, including animations that finish before a CI click returns. */
async function watch(win: Page) {
  const record = await win.evaluateHandle(() => {
    const probe = {
      lastShow: performance.now(),
      records: [] as MotionRecord[],
      exits: [] as { kind: string; inert: boolean; clipped: boolean }[],
    };
    (globalThis as unknown as Probe).motionpanels = probe;
    (globalThis as PageGlobals).drashti.engine.onMessage(() => {
      probe.lastShow = performance.now();
    });
    const record = (target: Element, name: string) => {
      // The normal, unseen startup warm-up is independent of structural motion under test.
      if (target.closest('[data-warm-up], [data-chip-warm-up]')) return;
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
    };
    const animate = Reflect.get(Element.prototype, 'animate');
    Element.prototype.animate = function (keyframes, options) {
      record(this, 'waapi');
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
const clear = (win: Page) =>
  win.evaluate(() => {
    (globalThis as unknown as Probe).motionpanels.records = [];
  });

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

for (const scene of [
  { name: 'Lively', motion: 'lively', chip: 'enabled', reduced: false, arrival: 'structure-sheet-in' },
  { name: 'Calm', motion: 'calm', chip: 'enabled', reduced: false, arrival: 'structure-sheet-fade' },
  { name: 'Off', motion: 'off', chip: 'enabled', reduced: false, arrival: null },
  { name: 'reduced motion', motion: 'lively', chip: 'enabled', reduced: true, arrival: null },
  { name: 'no chip', motion: 'lively', chip: 'disabled_software', reduced: false, arrival: null },
] as const) {
  test(`Library structure: ${scene.name}, immediate focus, safe exit and no replay`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_GPU_COMPOSITING: scene.chip });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await expect(win.locator('html')).toHaveAttribute('data-chip', scene.chip === 'enabled' ? 'yes' : 'no');
      await win.emulateMedia({ reducedMotion: scene.reduced ? 'reduce' : 'no-preference' });
      await win.evaluate(async (motion) => {
        await (globalThis as PageGlobals).drashti.appearance.setMotion(motion);
      }, scene.motion);
      await expect(win.locator('html')).toHaveAttribute('data-interface-motion', scene.motion);
      await structuralMotionReady(win);
      await watch(win);
      await win.mouse.move(0, 0);
      await win.getByTestId('library-button').focus();
      await win.keyboard.press('Enter');
      await expect(win.locator('#library-search')).toBeFocused();
      await expect
        .poll(async () => (await records(win)).filter((r) => r.target === 'library-sheet').map((r) => r.name))
        .toEqual(scene.arrival ? [scene.arrival] : []);
      await closeLibrary(win);
      await expect(win.getByTestId('library-button')).toBeFocused();
      await expect(win.getByTestId('library-sheet')).toHaveCount(0);
      const exits = await win.evaluate(() => (globalThis as unknown as Probe).motionpanels.exits);
      expect(exits).toEqual(
        scene.arrival
          ? [{ kind: scene.motion === 'calm' ? 'fold' : 'sheet', inert: true, clipped: true }]
          : [],
      );
      expect((await records(win)).filter((r) => r.unsafe)).toEqual([]);
      await letTimePass(win, 500, 'the one-off sheet exit has finished');
      await expect(win.locator('[data-leaving-host]')).toHaveCount(0);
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
    expect(after.filter((r) => r.name === 'waapi' && r.target !== 'settle')).toEqual([]);
    await clear(win);
    await list.evaluate((el) => {
      el.scrollTop += 80;
    });
    await letTimePass(win, 250, 'scrolling draws a new virtual slice without row arrivals');
    expect((await records(win)).filter((r) => r.name === 'waapi')).toEqual([]);
    expect((await records(win)).filter((r) => r.unsafe)).toEqual([]);
  } finally {
    await app.close();
  }
});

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
    await mouseDrag(win, win.getByTestId('presentation-row').first(), win.getByTestId('playlist-items'));
    await expect(win.getByTestId('playlist-item')).toHaveCount(1);
    const seen = await records(win);
    for (const feedback of ['lift', 'drop', 'settle'])
      expect(
        seen.some((r) => r.target === feedback),
        feedback,
      ).toBe(true);
    expect(seen.filter((r) => r.unsafe)).toEqual([]);
    await letTimePass(win, 500, 'all drag decorations have settled');
    await expect(win.locator('[data-structure-feedback]')).toHaveCount(0);
    await expect(win.getByTestId('library-sheet')).not.toHaveAttribute('data-aside', 'true');
  } finally {
    await app.close();
  }
});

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
    await win.mouse.move(0, 0);
    await win.getByTestId('library-tab-presentations').focus();
    expect(
      await win.locator('#library-panel-presentations').evaluate((el) => el.matches(':hover, :focus-within')),
    ).toBe(false);
    await win.keyboard.press('ArrowRight');
    await expect(win.getByTestId('library-tab-media')).toBeFocused();
    await expect
      .poll(async () =>
        (await records(win))
          .filter((r) => r.target === 'tabpanel' && r.name === 'lively-arrive')
          .map((r) => r.name),
      )
      .toEqual(['lively-arrive']);
    await win.evaluate(async () => {
      await (globalThis as PageGlobals).drashti.appearance.setMotion('off');
    });
    await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'off');
    await expect(win.locator('[role="tabpanel"][data-lively]')).toHaveCount(0);
    await clear(win);
    await win.evaluate(async () => {
      await (globalThis as PageGlobals).drashti.appearance.setMotion('lively');
    });
    await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
    await letTimePass(win, 300, 'changing the preference must not replay the consumed tab arrival');
    expect((await records(win)).filter((r) => r.target === 'tabpanel')).toEqual([]);
    await expect(win.getByTestId('library-tab-media')).toBeFocused();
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
    await win.mouse.move(0, 0);
    await win.getByTestId('library-button').focus();
    await win.keyboard.press('Enter');
    await expect
      .poll(async () => (await records(win)).some((r) => r.name === 'structure-sheet-in'))
      .toBe(true);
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
    expect(pipelines(first), 'first structural transitions made no new GPU pipeline').toEqual([]);
  } finally {
    if (tracing) await stopTrace(app, join(test.info().outputDir, 'structure-interrupted.json'));
    await app.close();
  }
});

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
    expect(await pauseArrival('[data-testid="library-button"]', '[data-testid="library-sheet"]')).toBe(1);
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
      expect(await pauseArrival('[data-testid="library-button"]', '[data-testid="library-sheet"]')).toBe(0);
      await expect(win.getByTestId('library-sheet')).not.toHaveAttribute('data-structure');
      await win.mouse.move(0, 0);
      expect(await win.getByTestId('library-sheet').evaluate((el) => el.getAnimations().length)).toBe(0);
      await closeLibrary(win);
      await win.mouse.move(0, 0);
      expect(await pauseArrival('[data-testid="library-button"]', '[data-testid="library-sheet"]')).toBe(1);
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
    expect(await pauseArrival('[data-testid="library-tab-media"]', '#library-panel-media')).toBe(1);
    await win.getByTestId('media-list').focus();
    await expect(win.locator('#library-panel-media')).not.toHaveAttribute('data-lively');
    expect(await win.locator('#library-panel-media').evaluate((el) => el.getAnimations().length)).toBe(0);
    await win.locator('#library-search').focus();
    await letTimePass(win, 300, 'leaving the tab pane must not replay its consumed arrival');
    expect(await win.locator('#library-panel-media').evaluate((el) => el.getAnimations().length)).toBe(0);
  } finally {
    await app.close();
  }
});
