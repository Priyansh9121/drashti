import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import { oldComputer } from '../helpers/old-computer';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * What a small change in a long list draws again (alpha.33): a playlist of 2,000 rows, 20 of them presentations of 20
 * slides, in a window as large and as fine as a 21.5-inch iMac's. For each act, from the press on:
 *   task     the longest piece of the window's work (ms), and `work` all of those above 10 ms
 *   drawn    the elements that React gave anything new
 *   styled   the elements whose style was worked out again
 *   put, out the elements put into the page and taken out of it
 * One line each in A31_OUT; A33_PROFILE=1 writes where the time went, too. A31_PC slows the computer, and then the
 * times are not judged.
 */
const OUT = process.env['A31_OUT'];
const PROFILE = process.env['A33_PROFILE'] === '1';
const COMPUTER = process.env['A31_PC'];
const ONLY = process.env['A33_ONLY']?.split(',');
const [ROWS, DECKS, SLIDES, PICTURES, PRESENTATIONS] = [2000, 20, 20, 60, 300];
/** The goal: one frame's work and a little, on the Mac that runs the tests. */
const TASK_MS = 50;

interface Limits {
  drawn: number;
  styled: number;
  task?: number;
}
interface Counted {
  props: WeakMap<Element, unknown>;
  put: number;
  out: number;
  on: boolean;
}
type Watch = typeof globalThis & { a33redraw?: Counted };
interface TraceEvent {
  name: string;
  ph: string;
  pid: number;
  tid: number;
  ts: number;
  dur?: number;
  args?: { elementCount?: number; data?: Record<string, unknown> };
}
interface CpuProfile {
  nodes: {
    id: number;
    callFrame: { functionName: string; url: string; lineNumber: number };
    children?: number[];
  }[];
  samples?: number[];
  timeDeltas?: number[];
}

/** Every element's own React props as they are now; and what is put in and taken out from here on. */
const pageBegins = (win: Page) =>
  win.evaluate(() => {
    const seen: Counted = { props: new WeakMap(), put: 0, out: 0, on: true };
    (globalThis as Watch).a33redraw = seen;
    const all = document.querySelectorAll('*');
    const key = Object.keys(document.querySelector('[data-testid]') ?? {}).find((k) =>
      k.startsWith('__reactProps$'),
    );
    if (key === undefined) throw new Error('React is not to be found');
    for (const el of all) seen.props.set(el, (el as unknown as Record<string, unknown>)[key]);
    const count = (list: NodeList) => {
      let sum = 0;
      for (const node of list) if (node instanceof Element) sum += 1 + node.getElementsByTagName('*').length;
      return sum;
    };
    const changes = new MutationObserver((records) => {
      if (!seen.on) {
        changes.disconnect();
        return;
      }
      for (const { addedNodes, removedNodes } of records) {
        seen.put += count(addedNodes);
        seen.out += count(removedNodes);
      }
    });
    changes.observe(document.body, { childList: true, subtree: true });
  });
const pageEnds = (win: Page) =>
  win.evaluate(() => {
    const seen = (globalThis as Watch).a33redraw;
    if (!seen) throw new Error('nothing was watched');
    seen.on = false;
    const key = Object.keys(document.querySelector('[data-testid]') ?? {}).find((k) =>
      k.startsWith('__reactProps$'),
    );
    const where = new Map<string, number>();
    let drawn = 0;
    for (const el of document.querySelectorAll('*')) {
      if (!seen.props.has(el) || seen.props.get(el) === (el as unknown as Record<string, unknown>)[key ?? ''])
        continue;
      drawn++;
      const at = el.closest('[data-testid]')?.getAttribute('data-testid') ?? el.tagName;
      where.set(at, (where.get(at) ?? 0) + 1);
    }
    return {
      ...{ drawn, put: seen.put, out: seen.out },
      where: [...where].sort((a, b) => b[1] - a[1]).slice(0, 8),
    };
  });

/** Where the time went, by function: its own, and with all it called. */
function whereItWent(profile: CpuProfile): string {
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map(profile.nodes.flatMap((n) => (n.children ?? []).map((c) => [c, n.id] as const)));
  const own = new Map<string, number>();
  const whole = new Map<string, number>();
  const add = (to: Map<string, number>, key: string, ms: number) => to.set(key, (to.get(key) ?? 0) + ms);
  const name = (id: number) => {
    const { functionName, url, lineNumber } = nodes.get(id)?.callFrame ?? {
      ...{ functionName: '', url: '', lineNumber: 0 },
    };
    return `${functionName === '' ? '?' : functionName}@${url.split('/').at(-1) ?? ''}:${String(lineNumber + 1)}`;
  };
  (profile.samples ?? []).forEach((id, i) => {
    const ms = (profile.timeDeltas?.[i + 1] ?? 0) / 1000;
    add(own, name(id), ms);
    const had = new Set<string>();
    for (let at: number | undefined = id; at !== undefined; at = parent.get(at)) had.add(name(at));
    for (const key of had) add(whole, key, ms);
  });
  const top = (of: Map<string, number>, count: number) =>
    [...of]
      .sort((a, b) => b[1] - a[1])
      .slice(0, count)
      .map(([key, ms]) => `${ms.toFixed(1)} ${key}`)
      .join('\n');
  return `OWN\n${top(own, 30)}\nWHOLE\n${top(whole, 90)}`;
}

/** What had the styles worked out again, by the browser's own account: how often each reason. */
function whyStyled(events: TraceEvent[]): string {
  const why = new Map<string, number>();
  for (const e of events) {
    if (!e.name.includes('nvalidat')) continue;
    const said = Object.entries(e.args?.data ?? {})
      .filter(([key]) => !/^(?:frame|nodeId|stackTrace|styleSheet)/u.test(key))
      .map(([, value]) => (typeof value === 'string' ? value : JSON.stringify(value)).slice(0, 200));
    const key = `${e.name.replace('InvalidationTracking', '')} | ${said.join(' | ')}`.slice(0, 420);
    why.set(key, (why.get(key) ?? 0) + 1);
  }
  return [...why]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 60)
    .map(([key, n]) => `${String(n)}x ${key}`)
    .join('\n');
}

test('a small change in a list of 2,000 rows draws that change and nothing else', async () => {
  test.setTimeout(900_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-redraw-'));
  const made = spawnSync(testFfmpeg() ?? 'ffmpeg', [
    ...['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30'],
    ...['-frames:v', String(PICTURES), join(dir, 'Placeholder picture %03d.png')],
  ]);
  if (made.status !== 0) throw new Error(made.stderr.toString());
  const old = COMPUTER === undefined ? null : oldComputer(COMPUTER);
  const { app } = await launchApp(
    {
      ...old?.env,
      DRASHTI_TEST_MOTION_AT_START: 'lively',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
      DRASHTI_TEST_BRISK: '1',
      DRASHTI_TEST_NO_TEST_SLIDES: '1',
      DRASHTI_TEST_NO_CONVERTER: '1',
    },
    undefined,
    {},
    [...(old?.args ?? []), '--force-device-scale-factor=2'],
  );
  const wrong: string[] = [];
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    const pid = await app.evaluate(({ BrowserWindow }) => {
      const all = BrowserWindow.getAllWindows();
      const page = all.find((w) => w.webContents.getURL().includes('index.html')) ?? all[0];
      page?.setContentSize(2048, 1152);
      return page?.webContents.getOSProcessId() ?? 0;
    });
    const media = await importAndGetIds(
      win,
      Array.from({ length: PICTURES }, (_, i) =>
        join(dir, `Placeholder picture ${String(i + 1).padStart(3, '0')}.png`),
      ),
    );
    expect(media.filter((id) => id === '')).toEqual([]);
    await win.evaluate(
      async ({ media, ROWS, DECKS, SLIDES, PRESENTATIONS }) => {
        const d = (globalThis as PageGlobals).drashti;
        const decks: string[] = [];
        for (let i = 1; i <= PRESENTATIONS; i++) {
          const deck = await d.library.newFromWords(
            `Placeholder deck ${String(i).padStart(3, '0')}`,
            Array.from(
              { length: i <= DECKS + 2 ? SLIDES : 2 },
              (_, k) => `Placeholder ${String(i)} ${String(k + 1)}`,
            ).join('\n\n'),
          );
          if (!deck.ok) throw new Error(deck.message);
          decks.push(deck.id);
        }
        const list = async (name: string, items: Parameters<typeof d.playlists.addItems>[2]) => {
          const list = await d.playlists.create(name, null, false);
          if (!list.ok) throw new Error(list.message);
          for (let from = 0; from < items.length; from += 500) {
            const added = await d.playlists.addItems(list.ids[0] ?? '', null, items.slice(from, from + 500));
            if (!added.ok) throw new Error(added.message);
          }
        };
        const every = ROWS / DECKS;
        await list(
          'Placeholder long',
          Array.from({ length: ROWS }, (_, i) =>
            i % every === 8
              ? { kind: 'presentation' as const, presentationId: decks[(i - 8) / every] ?? '' }
              : { kind: 'media' as const, mediaId: media[i % media.length] ?? '' },
          ),
        );
        await list(
          'Placeholder short',
          decks
            .slice(DECKS, DECKS + 2)
            .map((presentationId) => ({ kind: 'presentation' as const, presentationId })),
        );
      },
      { media, ROWS, DECKS, SLIDES, PRESENTATIONS },
    );
    const nodes = win.getByTestId('playlist-node');
    const long = nodes.filter({ hasText: 'Placeholder long' });
    const short = nodes.filter({ hasText: 'Placeholder short' });
    const rows = win.getByTestId('open-playlist').getByTestId('playlist-item');
    const holds = (count: number) =>
      expect(win.locator(`[data-testid="playlist-items"][data-count="${String(count)}"]`)).toHaveCount(1);
    await long.click();
    await holds(ROWS);
    await expect(rows).toHaveCount(ROWS, { timeout: 60_000 });
    await letTimePass(win, 8000, 'the start and what was brought in are over');
    // The warm-up draws by itself between two presses: none of it is what an act below cost.
    await win
      .waitForFunction(() => !document.querySelector('[data-warm-up]'), null, { timeout: 90_000 })
      .catch(() => {
        console.log('the warm-up was not over after 90 s');
      });
    await old?.slow(app);

    const act = async (
      what: string,
      limits: Limits,
      by: Locator | (() => Promise<unknown>),
      done: () => Promise<unknown>,
    ) => {
      // The test's own searches through 2,000 rows would count as the window's work: where to press is found before, and
      // what came of it is looked at once all is measured.
      if (typeof by !== 'function') await by.scrollIntoViewIfNeeded();
      const box = typeof by === 'function' ? null : await by.boundingBox();
      const go = () =>
        typeof by === 'function'
          ? by()
          : win.mouse.click((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2);
      if (ONLY && !ONLY.some((part) => what.includes(part))) {
        await go();
        await done();
        return;
      }
      await letTimePass(win, 1200, 'a hand between two things');
      await pageBegins(win);
      const cdp = PROFILE ? await win.context().newCDPSession(win) : null;
      if (cdp) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
      }
      await tracing(app);
      await cdp?.send('Profiler.start');
      await go();
      await letTimePass(win, 1800, 'it, and what follows it');
      const profile = await cdp?.send('Profiler.stop');
      await cdp?.detach();
      const file = join(dir, `trace-${String(Date.now())}.json`);
      await app.evaluate(({ contentTracing }, file) => contentTracing.stopRecording(file), file);
      const seen = await pageEnds(win);
      await done();
      const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: TraceEvent[] };
      const mine = traceEvents.filter((e) => e.pid === pid);
      const all = mine.filter((e) => e.ph === 'X');
      const main = all.find((e) => e.name === 'UpdateLayoutTree')?.tid;
      const tasks = all.filter((e) => e.name === 'RunTask' && e.tid === main && (e.dur ?? 0) > 10_000);
      const styles = all.filter((e) => e.name === 'UpdateLayoutTree' && e.tid === main);
      const ms = (list: TraceEvent[]) => Math.round(list.reduce((sum, e) => sum + (e.dur ?? 0), 0) / 1000);
      const longest = tasks.reduce<TraceEvent | undefined>(
        (most, e) => ((e.dur ?? 0) > (most?.dur ?? 0) ? e : most),
        undefined,
      );
      const inside = (name: string) =>
        ms(
          all.filter(
            (e) =>
              longest !== undefined &&
              e.name === name &&
              e.tid === main &&
              e.ts >= longest.ts &&
              e.ts <= longest.ts + (longest.dur ?? 0),
          ),
        );
      const task = ms(longest ? [longest] : []);
      const styled = styles.reduce((sum, e) => sum + (e.args?.elementCount ?? 0), 0);
      const line = {
        build: process.env['A31_BUILD'] ?? 'this',
        ...{ what, task, work: ms(tasks), tasks: tasks.map((e) => ms([e])).join(' ') },
        ...{ style: inside('UpdateLayoutTree'), layout: inside('Layout'), prePaint: inside('PrePaint') },
        ...{ drawn: seen.drawn, styled, put: seen.put, out: seen.out },
        where: seen.where.map(([at, n]) => `${String(n)} ${at}`).join(', '),
      };
      console.log(JSON.stringify(line));
      if (OUT) appendFileSync(join(OUT, 'redraw.jsonl'), `${JSON.stringify(line)}\n`);
      if (OUT && profile)
        appendFileSync(
          join(OUT, 'profile.txt'),
          `\n==== ${what}\n${whereItWent(profile.profile)}\nSTYLED\n${styles
            .filter((e) => (e.args?.elementCount ?? 0) > 200)
            .map((e) => `${String(e.args?.elementCount)} in ${String(ms([e]))} ms`)
            .join(', ')}\n${whyStyled(mine)}\n`,
        );
      if (seen.drawn > limits.drawn) wrong.push(`${what}: ${String(seen.drawn)} elements drawn again`);
      if (styled > limits.styled) wrong.push(`${what}: ${String(styled)} elements styled`);
      if (!old && !PROFILE && task > (limits.task ?? TASK_MS))
        wrong.push(`${what}: a task of ${String(task)} ms`);
    };
    const undo = win.getByTestId('undo-removal').getByRole('button', { name: 'Undo' });
    const small: Limits = { drawn: 900, styled: 1500 };

    for (const at of [3, 1000]) {
      await rows.nth(at).focus();
      await act(
        `row ${String(at)} of 2,000 taken out`,
        small,
        () => win.keyboard.press('Delete'),
        () => holds(ROWS - 1),
      );
      await act(`Undo of row ${String(at)} taken out`, small, undo, () => holds(ROWS));
    }
    await act(
      'Alt held and let go of',
      small,
      () => win.keyboard.press('Alt'),
      () => holds(ROWS),
    );
    const list = win.getByTestId('playlist-items');
    for (const top of [60, 0])
      await act(
        `the list scrolled to ${String(top)}`,
        small,
        () => list.evaluate((ul, top) => ul.scrollTo({ top, behavior: 'instant' }), top),
        () => holds(ROWS),
      );
    const second = (await rows.nth(1).getAttribute('data-item-id')) ?? '';
    const stands = (at: number) => expect(rows.nth(at)).toHaveAttribute('data-item-id', second);
    await rows.nth(1).focus();
    await act(
      'a row moved a place down',
      small,
      () => win.keyboard.press('Alt+ArrowDown'),
      () => stands(2),
    );
    await act('Undo of a row moved', small, undo, () => stands(1));
    const fifth = (await rows.nth(5).boundingBox()) ?? { x: 0, y: 0 };
    await win.keyboard.down('ControlOrMeta');
    await act(
      'a row chosen',
      small,
      () => win.mouse.click(fifth.x + 200, fifth.y + 20),
      () => expect(rows.nth(5)).toHaveAttribute('data-marked', 'true'),
    );
    await win.keyboard.up('ControlOrMeta');
    await long.click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Rename…' }).click();
    await win.getByTestId('rename-field').fill('Placeholder longer');
    await act(
      'a playlist renamed',
      small,
      () => win.keyboard.press('Enter'),
      () => expect(win.getByTestId('playlist-title')).toContainText('Placeholder longer'),
    );
    await openLibrary(win);
    await win.getByTestId('library-tab-media').click();
    const tab = win.getByTestId('library-tab-presentations');
    await act('a tab changed', { drawn: 1500, styled: 6000 }, tab, () =>
      expect(win.getByTestId('presentation-row').first()).toBeVisible(),
    );
    // By its name: the list draws those near sight alone, and the first of them is another once it has moved.
    const called =
      /Placeholder deck \d{3}/u.exec(
        (await win.getByTestId('presentation-row').allTextContents()).join(' '),
      )?.[0] ?? '';
    const deck = win.getByTestId('presentation-row').filter({ hasText: called });
    await act('a presentation opened', { drawn: 1500, styled: 6000 }, deck, () =>
      expect(deck).toHaveAttribute('aria-current', 'true'),
    );
    await act(
      'a presentation added to the playlist',
      { drawn: 1500, styled: 6000 },
      deck.locator('..').getByTestId('add-to-playlist'),
      () => holds(ROWS + 1),
    );
    await closeLibrary(win);
    await act('Undo of a presentation added', small, undo, () => holds(ROWS));
    await act('another playlist opened', { drawn: 1500, styled: 12_000 }, short, () => holds(2));
    await act('the long playlist opened', { drawn: 1500, styled: 200_000, task: 100 }, long, () =>
      holds(ROWS),
    );
    await expect(rows).toHaveCount(ROWS, { timeout: 60_000 });
    expect(wrong).toEqual([]);
  } catch (error) {
    // What the window showed then, with the test's own output.
    if (OUT) {
      const win = await operatorPage(app);
      await win.screenshot({ path: join(OUT, 'failed.png') });
      const rows = win.getByTestId('open-playlist').getByTestId('playlist-item');
      console.log(JSON.stringify((await rows.allTextContents()).slice(0, 8)));
    }
    throw error;
  } finally {
    await app.close();
    await old?.end();
  }
});

const tracing = (app: ElectronApplication) =>
  app.evaluate(
    ({ contentTracing }, included_categories) => contentTracing.startRecording({ included_categories }),
    [
      ...['devtools.timeline', 'disabled-by-default-devtools.timeline'],
      ...(PROFILE ? ['disabled-by-default-devtools.timeline.invalidationTracking'] : []),
    ],
  );
