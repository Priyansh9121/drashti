import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseMenuItem, letTimePass, type PageGlobals } from './helpers';
import { applyRun, launchMotionApp, MOTION_RUNS } from './ui29-operator-motion-native';

/*
 * The D-02 Layout-write freeze (sc-opmo-2, 16 Dec 2026, the lead's ruling). Chromium's trace on the dev Mac showed that a
 * Bold change of Layout restyled the whole operator page twice in the one task that drew it. The preload's flush (its
 * getAnimations(), which ends the old look's transitions) restyled the page, and the band sweep's turn, written after
 * that flush, restyled it again: 83–94 ms, then 53–58 ms, and up to 1.5 s with no frame on GitHub's Mac. The band sweep's
 * turn now goes with the new look, before the flush.
 *
 * Judged: each change's own task restyles most of the page once. That count does not depend on the machine's speed.
 * Printed, never judged: the task's length and the longest stretch the operator page drew no frame around each change.
 * Those depend on the computer: a budget for them would fail on a slow runner, not on the app (the lead, 16 Dec).
 */

const CHANGES_EACH_WAY = 3;
const dialog = (win: Page) => win.getByTestId('appearance-dialog');
const band = (win: Page) => win.locator('[data-band][data-testid="band"]').first();
const bandHeight = (win: Page) => band(win).evaluate((el) => el.getBoundingClientRect().height);

interface TraceEvent {
  name?: string;
  ph?: string;
  pid?: number;
  tid?: number;
  ts?: number;
  dur?: number;
  args?: { name?: string; elementCount?: number };
}
interface PageRecord {
  frames: number[];
  writes: [number, string][];
  elements: number;
}
type Globals = PageGlobals & { layoutRestyle?: PageRecord };

async function startTrace(app: ElectronApplication) {
  await app.evaluate(async ({ contentTracing }) => {
    await contentTracing.startRecording({
      included_categories: ['toplevel', 'devtools.timeline', 'blink.user_timing'],
      excluded_categories: ['*'],
      recording_mode: 'record-until-full',
      trace_buffer_size_in_kb: 200 * 1024,
    });
  });
}
async function stopTrace(app: ElectronApplication, file: string) {
  await app.evaluate(async ({ contentTracing }, f) => {
    await contentTracing.stopRecording(f);
  }, file);
}

test('a Bold change of Layout restyles the operator page once, not twice (D-02 Layout-write freeze)', async () => {
  test.setTimeout(180_000);
  const bold = MOTION_RUNS.find((run) => run.label === 'Bold');
  if (!bold) throw new Error('no Bold run');
  const { app, win } = await launchMotionApp();
  try {
    await applyRun(win, bold);
    await chooseMenuItem(app, 'appearance-window');
    await expect(dialog(win)).toBeVisible();
    const ids = await dialog(win)
      .locator('[data-arrangement-choice]')
      .evaluateAll((nodes) =>
        nodes.map((n) => [
          n.getAttribute('data-arrangement-choice') ?? '',
          n.getAttribute('aria-checked') ?? '',
        ]),
      );
    const first = ids.find(([, checked]) => checked === 'true')?.[0] ?? '';
    const second = ids.find(([, checked]) => checked !== 'true')?.[0] ?? '';
    expect(first).not.toBe('');
    expect(second).not.toBe('');
    // As D-02: the starting Layout gets an appearance with a band; the other keeps its colour set. So each change is
    // another look, and in Bold its band sweeps.
    if ((await bandHeight(win)) <= 0) {
      const made = await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.appearance.make({
          name: 'Placeholder restyle band',
          base: 'dark',
          accent: '#0b5c7a',
        }),
      );
      expect(made).toMatchObject({ ok: true });
      await expect.poll(() => bandHeight(win)).toBeGreaterThan(0);
    }
    // The page's own frames and the moment each Layout lands, on its clock, with a mark in the trace for each.
    await win.evaluate(() => {
      const record: PageRecord = {
        frames: [],
        writes: [],
        elements: document.getElementsByTagName('*').length,
      };
      (globalThis as Globals).layoutRestyle = record;
      const frame = () => {
        record.frames.push(performance.now());
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      new MutationObserver(() => {
        const now = document.documentElement.dataset['arrangement'] ?? '';
        if (now === record.writes.at(-1)?.[1]) return;
        record.writes.push([performance.now(), now]);
        performance.mark(`layout-restyle-write-${String(record.writes.length)}`);
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-arrangement'] });
    });
    const file = test.info().outputPath('layout-restyle-trace.json');
    await startTrace(app);
    // The page's clock against the trace's: a mark named with the page's own time.
    await win.evaluate(() => performance.mark(`layout-restyle-align-${String(performance.now())}`));
    const sweeps: string[] = [];
    for (let i = 0; i < CHANGES_EACH_WAY; i++)
      for (const to of [second, first]) {
        await dialog(win).locator(`[data-arrangement-choice="${to}"]`).click();
        await expect(win.locator('html')).toHaveAttribute('data-arrangement', to);
        sweeps.push((await win.locator('html').getAttribute('data-band-sweep')) ?? 'none');
        await letTimePass(win, 1200, 'the change, its band sweep and its frames are over before the next');
      }
    await stopTrace(app, file);
    const page = await win.evaluate(() => (globalThis as Globals).layoutRestyle);
    if (!page) throw new Error('no page record');
    const chip = await win.locator('html').getAttribute('data-chip');

    const raw = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents?: TraceEvent[] } | TraceEvent[];
    const events = Array.isArray(raw) ? raw : (raw.traceEvents ?? []);
    const align = events.find((e) => e.name?.startsWith('layout-restyle-align-'));
    if (!align?.name || align.pid === undefined || align.ts === undefined)
      throw new Error('no clock mark in the trace');
    const pid = align.pid;
    const offset = align.ts - Number(align.name.slice('layout-restyle-align-'.length)) * 1000;
    const main = events.find(
      (e) => e.ph === 'M' && e.name === 'thread_name' && e.pid === pid && e.args?.name === 'CrRendererMain',
    )?.tid;
    expect(main, 'the operator page’s main thread is in the trace').toBeDefined();
    const onMain = events.filter(
      (e) => e.pid === pid && e.tid === main && e.ph === 'X' && e.ts !== undefined,
    );
    const tasks = onMain.filter((e) => e.name === 'ThreadControllerImpl::RunTask');
    const restyles = onMain.filter((e) => e.name === 'UpdateLayoutTree');
    const most = page.elements / 2;
    const frames = page.frames.map((t) => t * 1000 + offset);

    // Each write as the trace marked it: the page's observer marks it as the task that drew it ends.
    const marked = events
      .filter((e) => e.pid === pid && e.name?.startsWith('layout-restyle-write-') && e.ts !== undefined)
      .map((e) => e.ts ?? 0)
      .sort((a, b) => a - b);
    expect(marked, 'each change of Layout is marked in the trace').toHaveLength(page.writes.length);
    const changes = page.writes.map(([, to], index) => {
      const written = marked[index] ?? 0;
      // The task that drew the change: the longest that ran up to its mark (2 ms of rounding). Tasks of no length start
      // on the same microsecond as the mark, so the longest is taken, never the last to start.
      const task = tasks
        .filter((t) => (t.ts ?? 0) <= written && (t.ts ?? 0) + (t.dur ?? 0) >= written - 2000)
        .reduce<TraceEvent | undefined>(
          (best, t) => ((t.dur ?? 0) > (best?.dur ?? -1) ? t : best),
          undefined,
        );
      const from = task?.ts ?? written;
      const until = from + (task?.dur ?? 0);
      const whole = restyles.filter(
        (r) => (r.ts ?? 0) >= from && (r.ts ?? 0) <= until && (r.args?.elementCount ?? 0) >= most,
      );
      const near = frames.filter((f) => f >= written - 1_000_000 && f <= written + 1_000_000);
      let gap = 0;
      for (let k = 1; k < near.length; k++) gap = Math.max(gap, (near[k] ?? 0) - (near[k - 1] ?? 0));
      return {
        change: index + 1,
        to,
        sweep: sweeps[index] ?? 'none',
        taskFound: task !== undefined,
        restyles: whole.length,
        restyleMs: whole.map((r) => Math.round((r.dur ?? 0) / 1000)),
        elements: whole.map((r) => r.args?.elementCount ?? 0),
        taskMs: Math.round((task?.dur ?? 0) / 1000),
        longestFrameGapMs: Math.round(gap / 1000),
      };
    });
    for (const change of changes)
      console.log('LAYOUT_RESTYLE', JSON.stringify({ chip, pageElements: page.elements, ...change }));
    expect(changes, 'every change of Layout was heard').toHaveLength(2 * CHANGES_EACH_WAY);
    for (const change of changes) {
      expect(change.taskFound, `change ${String(change.change)}: its task is in the trace`).toBe(true);
      expect(change.restyles, `change ${String(change.change)} restyles most of the page once`).toBe(1);
    }
  } finally {
    await app.close();
  }
});
