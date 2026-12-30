import { expect, test } from '@playwright/test';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '../../../src/shared/bridge/ipc';
import { TIMER_SHOWS } from '../../../src/shared/messages-and-timers/timer-look';
import { letTimePass, type PageGlobals } from '../helpers/helpers';
import {
  Child,
  CONTROLS,
  type Fault,
  type Found,
  NEVER,
  plain,
  pressable,
  PUTS,
  say,
  shorten,
  type Start,
  type Step,
  type Target,
} from './hard-monkey';
import { openToolPanel } from '../helpers/seeing/tool-window';
import { setTransition } from '../helpers/shows/placeholder-slides';

/*
 * alpha.31, the hard testing: a child at the keyboard. A walk by chance over the real window, in Pro and in Simple, at
 * four widths, with everything the hall can show: any control, any key, twenty presses in a second, drags let go of and
 * thrown away, words of eight scripts, files dropped, the mode and the colour changed in the middle, the window loaded
 * again. hard-monkey.ts holds what must be true after every step. What goes wrong is made short by itself, in new
 * Drashtis, and written down as a test (in A31_OUT, else .scratch/a31-hard-monkey: *.found.ts, for hard-found.strict.ts).
 *   A31_SEED=1  A31_MINUTES=3 (the walk)  A31_MODE=pro|simple (both)  A31_SHORTEN=6 (minutes a find may take)
 *   A31_TOTAL=60 (minutes for the walk and all of that together)  A31_WINDOWS=1 (the small windows open all the time)
 *   node_modules/.bin/playwright test -c tests/settings/strict.playwright.config.ts hard-monkey
 * What the walk presses follows from what the window shows, so a busy computer can lead one seed another way: the steps
 * themselves are what is kept. To look into a find: A31_AGAIN=<its .json> A31_LAST=16 A31_TIMES=3 does its last steps
 * again, says every fault of each, and stops at none.
 */
const AGAIN = process.env['A31_AGAIN'];
const SEED = Number(process.env['A31_SEED'] ?? '1');
const MINUTES = Number(process.env['A31_MINUTES'] ?? '3');
const SHORTEN = Number(process.env['A31_SHORTEN'] ?? '6');
/** The walk and everything made short after it, together: a turn others wait behind. */
/** The Lower Thirds, new message and new timer windows open beside it all the time. */
const WINDOWS = process.env['A31_WINDOWS'] === '1';
const TOTAL = Number(process.env['A31_TOTAL'] ?? String(MINUTES + 8 * SHORTEN));
const MODES = (['pro', 'simple'] as const).filter((m) => (process.env['A31_MODE'] ?? m) === m);
const SIZES = [
  [1024, 645],
  [1280, 720],
  [1440, 831],
  [1920, 1080],
] as const;
const COLOURS = ['s76', 's78', 's79', 's80', 's81', 's75', 's58', 's01', 's02', 's20', 's40'];
/** Steps between two rests, at which everything is put away and what is left is counted. */
const STRETCH = 120;

const WORDS = [
  'Placeholder',
  'નમૂના કીર્તન',
  'नमूना भजन क्षत्रिय',
  'மாதிரி சொல்',
  'نص تجريبي',
  'テスト用の言葉',
  '👨\u{200d}👩\u{200d}👧\u{200d}👦🪔',
  'e\u0301\u0323\u0308\u200d\u202Ex',
  '<b>x</b>{plate}{{',
  '-1',
  '99999999999999999999',
  '1:99:99',
  '   ',
  'Placeholder '.repeat(60),
];
const KEYS = [
  ...[
    'Space',
    'Space',
    'ArrowRight',
    'ArrowLeft',
    'ArrowDown',
    'ArrowUp',
    'Enter',
    'Enter',
    'Escape',
    'Escape',
  ],
  ...[
    'Tab',
    'Tab',
    'Shift+Tab',
    'F1',
    'F2',
    'F3',
    'F4',
    'F5',
    'F6',
    'F7',
    'F8',
    'F9',
    'F9',
    'F10',
    'F11',
    'F12',
  ],
  ...['b', 'B', '.', '?', 'a', '3', '9', '0', 'Home', 'End', 'PageDown', 'PageUp', 'Delete', 'Backspace'],
  ...['Shift+ArrowRight', 'Shift+ArrowLeft', 'Alt+ArrowUp', 'Alt+ArrowDown', 'Alt+1', 'Alt+2', 'Alt+8'],
  ...['ControlOrMeta+Enter', 'ControlOrMeta+f', 'ControlOrMeta+Shift+S', 'ControlOrMeta+Shift+U'],
  ...['ControlOrMeta+2', 'ControlOrMeta+a', 'ContextMenu', 'Insert', 'CapsLock'],
];
const MENUS = [
  ...['tools-picture-in-picture', 'tools-qr-code', 'tools-lower-thirds-studio', 'tools-midi', 'tools-osc'],
  ...[
    'tools-ready',
    'tools-add-video-input',
    'manual',
    'guides',
    'help-switch',
    'keyboard-shortcuts',
    'about',
  ],
  ...['simple-features', 'set-up-screens', 'show-extras', 'show-safe-areas', 'switch-mode', 'undo', 'redo'],
  ...['scheduled-backups', 'events-out', 'sign-in-page-doors', 'zoom-window', 'uncover-controls'],
];

/** A small generator of its own (mulberry32), so a run can be done again. */
function chance(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Chance = ReturnType<typeof chance>;
const pickOf =
  (next: Chance) =>
  <T>(list: readonly T[]): T =>
    list[Math.floor(next() * list.length)] as T;

const deletes = (f: Target) => /delete|remove|trash/iu.test(`${f.id} ${f.name}`);

/** The next step, from what this Drashti shows now. */
async function choose(child: Child, next: Chance, since: number): Promise<Step> {
  const pick = pickOf(next);
  // Most steps follow at once, in the middle of whatever moves; some are looked at.
  const p = next();
  const then = p < 0.55 ? undefined : p < 0.75 ? 40 + Math.round(next() * 160) : p < 0.92 ? 350 : 900;
  const looked = then === undefined ? {} : { then };
  if (since >= 14) return { do: 'agree' };
  const others = child.others();
  const where = others.length > 0 && next() < (others.length > 2 ? 0.6 : 0.35) ? pick(others) : undefined;
  const at = where ? { in: where } : {};
  const act = next();
  if (act < 0.6 && !(where === undefined && act < 0.1)) {
    const page = child.page(where);
    const all = page
      ? (await pressable(page).catch((): Found[] => [])).filter(
          (f) => !NEVER.test(`${f.name} ${f.id}`) && f.type !== 'file' && f.type !== 'color',
        )
      : [];
    // One kind of control first, then one of that kind: fifty colours are one kind.
    const kinds = [...new Set(all.map((f) => f.id))];
    // What deletes, more often than chance would have it, and half of the times by a double click.
    const trash = [...new Set(all.filter(deletes).map((f) => f.id))];
    const kind = trash.length > 0 && next() < 0.15 ? pick(trash) : pick(kinds);
    const f = pick(all.filter((x) => x.id === kind)) as Found | undefined;
    if (!f) return { do: 'key', key: 'Escape', ...at };
    const on: Target = { id: f.id, name: f.name, nth: f.nth };
    if (f.tag === 'SELECT') return { do: 'choose', on, at: Math.floor(next() * 20), ...at, ...looked };
    const how = next();
    if (f.draggable || f.id.includes('divider') || how < 0.07) {
      const target = pick(all);
      if (next() < 0.6)
        return {
          do: 'drag',
          on,
          to: next() < 0.7 ? { id: target.id, name: target.name, nth: target.nth } : { x: next(), y: next() },
          end: pick(['drop', 'drop', 'escape', 'there and back'] as const),
          ...at,
          ...looked,
        };
    }
    if (deletes(f) && next() < 0.5) return { do: 'press', on, how: 'double', ...at, ...looked };
    if (how > 0.97) return { do: 'hold', on, ms: 700, ...at, ...looked };
    return {
      do: 'press',
      on,
      how: how < 0.8 ? 'click' : how < 0.89 ? 'double' : 'right',
      ...(next() < 0.06 ? { times: 20 } : {}),
      ...at,
      ...looked,
    };
  }
  if (act < 0.1) {
    // The show's own controls more often than chance would have them.
    const which = pick(CONTROLS);
    return next() < 0.5
      ? { do: 'answers', which }
      : {
          do: 'key',
          key: pick(['Space', 'ArrowLeft', 'F9', 'b', 'F1']),
          times: pick([1, 1, 2, 20]),
          ...looked,
        };
  }
  if (act < 0.72)
    return { do: 'key', key: pick(KEYS), ...(next() < 0.12 ? { times: 20 } : {}), ...at, ...looked };
  if (act < 0.77) return { do: 'type', text: pick(WORDS), ...at, ...looked };
  if (act < 0.8)
    return { do: 'scroll', x: next(), y: next(), dy: Math.round((next() - 0.4) * 1200), ...at, ...looked };
  if (act < 0.815) return { do: 'empty', x: next(), y: next(), ...looked };
  if (act < 0.875) return { do: 'put', what: pick(PUTS), ...looked };
  if (act < 0.905)
    return {
      do: 'timer',
      show: pick([...TIMER_SHOWS, 'dots', 'letters'] as const),
      seconds: pick([2, 4, 12, 70]),
      place: pick(['full', 'full', 'bottom-right'] as const),
      atZero: pick(['stay', 'message', 'gone'] as const),
      ...looked,
    };
  if (act < 0.925) return { do: 'menu', id: pick(MENUS), ...looked };
  if (act < 0.945) return { do: 'mode', ...looked };
  if (act < 0.955) {
    const [width, height] = pick(SIZES);
    return { do: 'size', width, height, ...looked };
  }
  if (act < 0.96) return { do: 'colour', id: pick(COLOURS), ...looked };
  if (act < 0.968) return { do: 'files', kind: pick(['words', 'picture', 'broken'] as const), ...looked };
  if (act < 0.971) return { do: 'reload' };
  if (act < 0.982) return { do: 'put back' };
  return { do: 'close all' };
}

/** Kept from run to run (Playwright empties its own test-results at each); never committed. */
const OUT = process.env['A31_OUT'] ?? join('.scratch', 'a31-hard-monkey');
interface Find extends Fault {
  start: Start;
  steps: Step[];
  times: number;
}
const slug = (kind: string) =>
  plain(kind)
    .toLowerCase()
    .replace(/[^a-z]+/gu, '-')
    .replace(/^-|-$/gu, '')
    .slice(0, 60);

if (AGAIN)
  for (let n = 1; n <= Number(process.env['A31_TIMES'] ?? '3'); n++)
    test(`the steps of a find again, ${String(n)}`, async () => {
      test.setTimeout(600_000);
      const { start, steps } = JSON.parse(readFileSync(AGAIN, 'utf8')) as { start: Start; steps: Step[] };
      const child = await Child.start(start);
      let brought: string[];
      try {
        for (const s of steps.slice(-Number(process.env['A31_LAST'] ?? '60'))) {
          const now = await child.step(s);
          const { live, layers, canOops, canPutBack } = await child.engine();
          const up = Object.entries(layers).filter(([, l]) => (Array.isArray(l) ? l.length > 0 : l != null));
          console.log(
            `      up: ${up.map(([name]) => name).join(', ') || 'nothing'}; at ${JSON.stringify(live)}; Oops ${String(canOops)}, Put it back ${String(canPutBack)}; keyboard on ${child.last?.focus ?? 'nothing'}; ${child.last?.modal ?? 'no dialog'}`,
          );
          console.log(`${say(s)}${now.map((f) => `\n   !! ${f.kind}: ${f.said}`).join('')}`);
        }
        const told = child.faults.length;
        await letTimePass(child.win, 700, 'what the last step brought is said');
        for (const f of child.faults.slice(told)) console.log(`after the last step !! ${f.kind}: ${f.said}`);
        brought = child.faults.map((f) => f.kind);
      } finally {
        // As it quits, the operator window's policy refuses a request for a library file (connect-src). By whom is not
        // known: neither of the app's own two fetches does it there, by their code, and no call of Playwright's shows
        // in its log. Said here, never counted as brought back by the steps.
        const told = child.faults.length;
        await child.close();
        for (const f of child.faults.slice(told)) console.log(`as it quit !! ${f.kind}: ${f.said}`);
      }
      expect(brought).toEqual([]);
    });

for (const mode of AGAIN ? [] : MODES)
  test(`a child at the keyboard, ${mode}, seed ${String(SEED)}, ${String(MINUTES)} min: the show, the window and the hall stay whole`, async () => {
    // The walk, then each find made short, then a last word.
    test.setTimeout((TOTAL + 5) * 60_000);
    const end = Date.now() + TOTAL * 60_000;
    mkdirSync(OUT, { recursive: true });
    const name = `${mode}-seed-${String(SEED)}`;
    const journal = join(OUT, `${name}.txt`);
    writeFileSync(journal, '');
    const tell = (line: string) => {
      console.log(line);
      appendFileSync(journal, `${line}\n`);
    };
    const next = chance(SEED * 2 + (mode === 'simple' ? 1 : 0));
    const pick = pickOf(next);
    const finds = new Map<string, Find>();
    /** One list for each Drashti the walk had: what one holds says nothing of the next. */
    const rests: Record<string, number>[][] = [];
    let total = 0;
    let missed = 0;
    let underMenu = 0;
    let tabbedBack = 0;
    let otherJob = 0;
    let givenBack = 0;
    let slowest = 0;
    let until = Date.now() + MINUTES * 60_000;
    // Its Drashti lives as long as the walk does; one that cannot go on is taken away and another started.
    while (Date.now() < until) {
      const [width, height] = pick(SIZES);
      const start: Start = {
        mode,
        width,
        height,
        colour: pick(COLOURS),
        ...(WINDOWS ? { windows: true } : {}),
      };
      const child = await Child.start(start);
      const steps: Step[] = [];
      // Kept among the steps: it clears the screens and chooses a wallpaper, and a find done again needs that too.
      const its: Record<string, number>[] = [];
      rests.push(its);
      const rest = async () => {
        steps.push({ do: 'rest' });
        const waited = child.waited;
        its.push(await child.rest());
        until += child.waited - waited;
      };
      let modalFor = 0;
      let since = 0;
      try {
        await rest();
        let alive = true;
        while (alive && Date.now() < until) {
          let s: Step = await choose(child, next, since);
          if (child.tookAway && next() < 0.7) s = { do: 'undo', ...(next() < 0.4 ? { twice: true } : {}) };
          else if (modalFor > 25) s = { do: 'close all' };
          since = s.do === 'agree' ? 0 : since + 1;
          steps.push(s);
          const began = Date.now();
          const brought = await child.step(s);
          modalFor = child.under ? modalFor + 1 : 0;
          appendFileSync(
            journal,
            `${String(total + steps.length)} ${say(s)} [${String(Date.now() - began)} ms]\n`,
          );
          for (const f of brought) {
            const known = finds.get(f.kind);
            if (known) known.times += 1;
            else {
              finds.set(f.kind, { ...f, start, steps: [...steps], times: 1 });
              // Written down at once, before it is made short: a walk ended early loses none.
              writeFileSync(
                join(OUT, `${name}-${slug(f.kind)}.json`),
                JSON.stringify({ what: f.said, kind: f.kind, start, steps, again: false }, null, 1),
              );
              tell(
                `FIND at step ${String(total + steps.length)}: ${f.said}   <- ${steps.slice(-4).map(say).join(' | ')}`,
              );
              await child.win
                .screenshot({ path: join(OUT, `${name}-${slug(f.kind)}.png`) })
                .catch(() => undefined);
              if (f.kind.startsWith('pixels') && child.pictures) {
                writeFileSync(join(OUT, `${name}-${slug(f.kind)}-live.png`), child.pictures.live);
                writeFileSync(join(OUT, `${name}-${slug(f.kind)}-hall.png`), child.pictures.hall);
              }
            }
          }
          alive = !brought.some((f) =>
            /^(could not go on|crashed|error screen|cannot be closed|the window is empty)/u.test(f.kind),
          );
          if (alive && steps.length % STRETCH === 0) await rest();
        }
        if (alive) await rest();
      } catch (error) {
        tell(
          `the walk's own fault: ${String(error).slice(0, 400)}   <- ${steps.slice(-4).map(say).join(' | ')}`,
        );
        const kind = `the walk stopped: ${plain(String(error))}`;
        if (!finds.has(kind))
          finds.set(kind, { kind, said: String(error).slice(0, 800), start, steps: [...steps], times: 1 });
      }
      total += steps.length;
      missed += child.missed;
      underMenu += child.underMenu;
      tabbedBack += child.tabbedBack;
      otherJob += child.otherJob;
      givenBack += child.givenBack;
      slowest = Math.max(slowest, child.slowest);
      await child.close().catch((error: unknown) => {
        finds.set('does not quit', {
          kind: 'does not quit',
          said: String(error),
          start,
          steps: [...steps],
          times: 1,
        });
      });
    }
    tell(
      `${String(total)} steps, ${String(missed)} with nothing to press, the slowest ${String(slowest)} ms`,
    );
    tell(`a menu lay over a show control at ${String(underMenu)} looks`);
    tell(`the keyboard nowhere beside an open dialog, one Tab from it: ${String(tabbedBack)}`);
    tell(
      `the hall’s screen had another job at ${String(otherJob)} looks, given back at ${String(givenBack)} of them`,
    );
    for (const r of rests.flat()) tell(`at rest: ${JSON.stringify(r)}`);
    for (const f of rests.flatMap(leftBehind))
      finds.set(f.kind, {
        ...f,
        start: { mode, width: 1280, height: 720, colour: 's76' },
        steps: [],
        times: 1,
      });

    for (const f of finds.values()) {
      if (f.steps.length === 0) continue;
      tell(`shortening: ${f.kind}`);
      const by = Math.min(end, Date.now() + SHORTEN * 60_000);
      // One Drashti more takes a minute on a busy computer.
      const tried = by - Date.now() >= 90_000;
      const short = tried ? await shorten(f.start, f.steps, f.kind, by, tell) : null;
      tell(
        short
          ? `SHORT (${String(short.length)}): ${short.map(say).join(' | ')}`
          : `${tried ? 'not brought back' : 'NOT TRIED again, no time left'}: ${f.kind}`,
      );
      writeFileSync(
        join(OUT, `${name}-${slug(f.kind)}.json`),
        JSON.stringify(
          {
            what: f.said,
            kind: f.kind,
            times: f.times,
            start: f.start,
            steps: short ?? f.steps,
            again: short !== null,
          },
          null,
          1,
        ),
      );
      if (short)
        writeFileSync(
          join(OUT, `${name}-${slug(f.kind)}.found.ts`),
          `// ${f.said.replace(/\s+/gu, ' ')}\nfound(${JSON.stringify(f.kind)}, ${JSON.stringify(f.start)}, ${JSON.stringify(short, null, 2)});\n`,
        );
    }
    const said = [...finds.values()].map(
      (f) => `${String(f.times)} × ${f.kind}\n      ${f.said.slice(0, 700)}`,
    );
    expect(said, `what went wrong in ${String(total)} steps`).toEqual([]);
  });

/** What grew from rest to rest of one Drashti and never came back: the last rests against the first, warm, ones. */
function leftBehind(rests: Record<string, number>[]): Fault[] {
  const middle = (list: number[]) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
  return [...new Set(rests.flatMap((r) => Object.keys(r)))].flatMap((k) => {
    // The first is cold: what opens for the first time stays loaded. A rest with no hall has no count of it, not none.
    const seen = rests.slice(1).flatMap((r) => r[k] ?? []);
    if (seen.length < 5) return [];
    const from = middle(seen.slice(0, 3));
    const to = middle(seen.slice(-3));
    // Room for what the walk itself made (a playlist, a picture): a few rows, never a page.
    const room = /elements|nodes/u.test(k)
      ? 1.5
      : /MB|frames/u.test(k)
        ? 2
        : k.includes('listeners')
          ? 1.4
          : 1;
    const least = k.includes('elements')
      ? 600
      : k.includes('nodes')
        ? 4_000
        : k.includes('listeners')
          ? 400
          : k.includes('MB')
            ? 60
            : k.includes('frames')
              ? 15
              : k.includes('gone')
                ? 800
                : 3;
    return to > from * room && to - from > least
      ? [{ kind: `left behind: ${k}`, said: `${k} at rest went from ${String(from)} to ${String(to)}` }]
      : [];
  });
}

/** A walk that finds nothing proves nothing unless its rules can see: each fault here is made on purpose. */
test('the rules see a fault made on purpose', async () => {
  test.setTimeout(400_000);
  const child = await Child.start({ mode: 'pro', width: 1280, height: 720, colour: 's76' });
  const { app, win } = child;
  const seen = async (what: RegExp, s: Step, make: () => Promise<unknown>, mend?: () => Promise<unknown>) => {
    await make();
    const brought = await child.step(s);
    await mend?.();
    expect
      .soft(brought.map((f) => f.kind).join(' | '), `${say(s)} after ${String(what)} was made`)
      .toMatch(what);
  };
  const wait: Step = { do: 'scroll', x: 0.5, y: 0.5, dy: 0 };
  const style = (css: string) => () =>
    win.evaluate((text) => {
      const s = document.createElement('style');
      s.id = 'made-on-purpose';
      s.textContent = text;
      document.head.append(s);
    }, css);
  const unstyle = () => win.evaluate(() => document.getElementById('made-on-purpose')?.remove());
  try {
    expect(await child.step(wait), 'nothing wrong to begin with').toEqual([]);
    await child.step({ do: 'put', what: 'slide', then: 900 });
    expect(await child.step({ do: 'agree' }), 'LIVE, the hall and the engine agree').toEqual([]);
    // The hall's unseen warm-up over first, which goes on beside the show since alpha.33: until then a big change is made
    // on air, and stays a Fade.
    await expect(child.hall()?.getByTestId('output-root') ?? win.locator('nothing')).toHaveAttribute(
      'data-warm-up',
      'done',
      { timeout: 120_000 },
    );

    await seen(
      /moved: next/u,
      wait,
      style(
        '[data-testid="show-next"] { position: relative !important; left: 3px !important; transition: none !important; }',
      ),
      unstyle,
    );
    await child.step(wait);
    await seen(
      /covered: black-out/u,
      wait,
      () =>
        win.evaluate(() => {
          const el = document.createElement('div');
          el.id = 'made-on-purpose';
          el.textContent = 'Placeholder cover';
          el.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:60px;z-index:2147483647';
          document.body.append(el);
        }),
      unstyle,
    );
    await seen(
      /gone: oops/u,
      wait,
      style('[data-testid="show-oops"] { display: none !important; }'),
      unstyle,
    );
    // Oops puts a swapped box back, which is an answer; pressed and not heard, it is none.
    await child.step({ do: 'put', what: 'box of slides', then: 900 });
    await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'swapPip' }));
    await child.step({ ...wait, then: 900 });
    expect(await child.step({ do: 'answers', which: 'oops' }), 'Oops answers a swap').toEqual([]);
    expect((await child.engine()).layers.pip?.swapped, 'the box is as it was').toBe(false);
    await seen(/does not answer: oops/u, { do: 'answers', which: 'oops' }, () =>
      win.evaluate(() => {
        addEventListener('click', (e) => e.stopImmediatePropagation(), { capture: true, once: true });
      }),
    );
    await seen(/scrolls sideways/u, wait, style('body { min-width: 1400px; }'), unstyle);
    await child.step(wait);
    await seen(/said an error|threw/u, { ...wait, then: 400 }, () =>
      win.evaluate(() => {
        queueMicrotask(() => {
          throw new Error('Placeholder fault');
        });
      }),
    );
    await seen(/Main: .*rejection/iu, { ...wait, then: 600 }, () =>
      app.evaluate(() => {
        void Promise.reject(new Error('Placeholder fault in Main'));
      }),
    );
    await win.getByTestId('show-next').focus();
    await seen(/keyboard lost/u, { do: 'key', key: 'F8' }, () =>
      win.evaluate(() => {
        addEventListener(
          'keydown',
          () => {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          },
          { once: true },
        );
      }),
    );
    const hall = child.hall();
    expect(hall, 'a hall').not.toBeNull();
    const words = '[data-testid="output-root"] [data-layer="slide"]';
    await seen(
      /LIVE, hall and engine/u,
      { do: 'agree' },
      () => hall?.locator(words).evaluate((el) => el.append('Placeholder more')) ?? Promise.resolve(),
      () => hall?.reload() ?? Promise.resolve(),
    );
    // Another job for the hall's screen, as the walk can choose one: no fault of the hall's, and only until the next look.
    for (const job of ['keyfill', 'stage'] as const) {
      await win.evaluate(async (job) => {
        const { screens } = (globalThis as PageGlobals).drashti;
        for (const g of (await screens.get()).groups)
          if (g.screens.length > 0) await screens.setGroupRole(g.id, job);
      }, job);
      await expect
        .poll(() => hall?.getByTestId('output-root').getAttribute('data-role'), 'the hall has the other job')
        .toBe(job);
      await child.step({ do: 'put', what: 'picture', then: 1500 });
      expect(
        await child.step({ do: 'agree' }),
        `the hall was ${job}, and is held against LIVE again`,
      ).toEqual([]);
      expect(child.compared, 'all of LIVE').toBe(24 * 14);
    }
    // A big change from the wallpaper hides the slide under its canvas for nearly 3 s: the hall is not blank then.
    const [language] = await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.library.listPresentations(),
    );
    await setTransition(win, language?.id ?? '', { kind: 'universes', durationMs: 2800 }, 3);
    await child.step({ do: 'answers', which: 'clear all', then: 1500 });
    await win.evaluate(
      (presentationId) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId,
          slideIndex: 1,
        }),
      language?.id ?? '',
    );
    await expect(
      hall?.locator('canvas[data-transition-shader]') ?? win.locator('nothing'),
      'the change is drawn on its canvas',
    ).toBeVisible();
    await letTimePass(win, 3500, 'the whole change');
    expect(await child.step({ do: 'agree' }), 'a big change').toEqual([]);
    // A hall that really stays behind: told of each change without what changed, it says it has drawn it, so that Drashti's
    // own watchdog leaves it (one that says nothing it starts again after 5 s, and readLog tells). The find says what it
    // was told last.
    await child.step({ do: 'put', what: 'long slide', then: 1500 });
    expect(await child.step({ do: 'agree' }), 'the hall hears the show').toEqual([]);
    await app.evaluate(
      ({ webContents }, { url, shows }) => {
        const page = webContents.getAllWebContents().find((c) => c.getURL() === url);
        if (!page) throw new Error('no page of the hall’s');
        const send = page.send.bind(page);
        page.send = (channel: string, ...args: unknown[]) => {
          send(channel, ...(channel === shows ? args.map((m) => ({ ...(m as object), ops: [] })) : args));
        };
      },
      { url: hall?.url(), shows: IPC.engine.message },
    );
    await child.step({ do: 'put', what: 'slide' });
    const behind = await child.step({ do: 'agree' });
    expect(behind.map((f) => f.said).join(' | '), 'a hall that stays behind').toMatch(
      /LIVE and the hall differ in slide.*told of \d+, \d+ ms ago; drew \d+.*Main is at \d+/u,
    );
    await app.evaluate(({ webContents }, url) => {
      const page = webContents.getAllWebContents().find((c) => c.getURL() === url);
      if (page) Reflect.deleteProperty(page, 'send');
    }, hall?.url());
    await hall?.reload();
    // A message deleted, and Main no longer putting one back.
    await openToolPanel(win, 'messages');
    await child.step({
      do: 'press',
      on: { id: 'message-delete', name: '', nth: 0 },
      how: 'double',
      then: 300,
    });
    expect(child.tookAway, 'the walk saw it go').toBe(true);
    await seen(/Undo: messages not as before/u, { do: 'undo' }, () =>
      app.evaluate(({ ipcMain }) => {
        ipcMain.removeHandler('messages:restore');
        ipcMain.handle('messages:restore', () => ({ ok: true }));
      }),
    );
    await child.step({ do: 'put', what: 'long slide', then: 1500 });
    await child.step({ do: 'agree' });
    expect(child.compared, 'all of LIVE held against the hall').toBe(24 * 14);
    // Over LIVE's corner: a question there is no part of its picture, and the rest is still looked at; a tip never is there.
    const cover = (role: string) =>
      win.evaluate((role) => {
        const live = document.querySelector('[data-testid="live-preview"]')?.getBoundingClientRect();
        const el = document.createElement('div');
        el.id = 'made-on-purpose';
        el.role = role;
        if (role === 'dialog') el.ariaModal = 'true';
        el.textContent = `Placeholder ${role}`;
        el.style.cssText = `position:fixed;left:${String(live?.x)}px;top:${String(live?.y)}px;width:100px;height:60px;z-index:60;background:#fff;pointer-events:none`;
        document.body.append(el);
      }, role);
    await cover('dialog');
    expect(await child.step({ do: 'agree' }), 'a question over LIVE is no part of its picture').toEqual([]);
    expect(child.compared, 'all but what is under the question').toBeGreaterThan(200);
    expect(child.compared, 'what is under the question is left out').toBeLessThan(24 * 14);
    await unstyle();
    await seen(/something lies over LIVE/u, { do: 'agree' }, () => cover('tooltip'), unstyle);
    await seen(
      /pixels|blank/u,
      { do: 'agree' },
      () =>
        hall?.addStyleTag({ content: `${words} { filter: brightness(40); background: #fff; }` }) ??
        Promise.resolve(),
      () => hall?.reload() ?? Promise.resolve(),
    );
    await unstyle();
    await seen(
      /cannot be closed/u,
      { do: 'close all' },
      () =>
        win.evaluate(() => {
          const el = document.createElement('div');
          el.id = 'made-on-purpose';
          el.setAttribute('aria-modal', 'true');
          el.textContent = 'Placeholder';
          el.style.cssText = 'position:fixed;left:0;top:0;width:40px;height:20px';
          document.body.append(el);
        }),
      unstyle,
    );
  } finally {
    await child.close();
  }
});

test('a clock that changes between the two pictures is no fault, and a clock that is not the hall’s is one', async () => {
  test.setTimeout(240_000);
  const child = await Child.start({ mode: 'pro', width: 1280, height: 720, colour: 's76' });
  try {
    await child.step({
      do: 'timer',
      show: 'crystal',
      seconds: 70,
      place: 'full',
      atZero: 'stay',
      then: 1500,
    });
    // At every moment of its second.
    for (let n = 0; n < 12; n++) {
      expect(await child.step({ do: 'agree' }), `look ${String(n)} at a clock that runs`).toEqual([]);
      expect(child.compared, 'all of LIVE').toBe(24 * 14);
      await letTimePass(child.win, 170, 'another moment of its second');
    }
    // Its figures gone from the hall alone, all else as it was: the frame round them and the curtains stand still.
    const hall = child.hall();
    await hall?.addStyleTag({
      content:
        '[data-testid="output-root"] [data-testid="scene"]::after { content: ""; position: absolute; inset: 30% 22%; background: #15161a; z-index: 99; }',
    });
    const said = await child.step({ do: 'agree' });
    expect(said.map((f) => f.kind).join(' | '), 'a clock without its figures').toMatch(/pixels/u);
  } finally {
    await child.close();
  }
});
