import { expect, test, type CDPSession, type ElectronApplication, type Page } from '@playwright/test';
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
  slidesOf,
} from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { sizeOperatorWindow } from './window-size';

/*
 * sc-panim (alpha.29): the operator window's own motion traced in the built app, as a slow computer would draw it.
 * Opt-in only (tests/ui29-sc-panim.playwright.config.ts); never part of the default run, and it asserts nothing about
 * timing: it writes Chromium traces (CDP Tracing on the operator window); the reading scripts are kept with the report
 * (s59-notes reports/ui29/build/sc-panim/scripts, panim-trace.mjs first).
 * Each scenario is bracketed by performance.mark('panim:<scenario>:<rep>:start' / ':end') so one trace holds them all.
 * Conditions: a graphics chip with Lively or Calm, and software compositing (Chromium's own switch, with the test's
 * status so the app knows), each with the operator window's main thread slowed 4x (CPU throttling).
 * Environment: PANIM_OUT (folder), PANIM_LABEL (this build's name), PANIM_CONDITIONS, PANIM_REPS, PANIM_CPU,
 * PANIM_SCENARIOS (comma list), PANIM_STARTUP=1 (the opening as Drashti starts instead of the interactions),
 * PANIM_CATEGORIES (more trace categories, comma list: for example invalidation tracking), PANIM_SHOW=1 (the
 * placeholder show's playlist open before tracing, so slide rows with group colours are on screen),
 * PANIM_FINGERPRINT=1 (no tracing: each scenario once, then every open surface's computed animation and transition, and
 * a few made-up surfaces with and without a show control, and what the group-has utilities set on their elements as a
 * card, its trash or a row has the mouse or the keyboard's focus, written down so two builds can be compared for sameness).
 */

const OUT = process.env['PANIM_OUT'] ?? join(tmpdir(), 'sc-panim');
const LABEL = process.env['PANIM_LABEL'] ?? 'build';
const REPS = Number(process.env['PANIM_REPS'] ?? '3');
const CPU = Number(process.env['PANIM_CPU'] ?? '4');
const WINDOW = { width: 1440, height: 900 } as const;
const CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
  'blink.user_timing',
  'toplevel',
  'v8.execute',
  'disabled-by-default-v8.cpu_profiler',
  'disabled-by-default-devtools.timeline.stack',
  'benchmark',
  'cc',
  'gpu',
  'viz',
  ...(process.env['PANIM_CATEGORIES'] ?? '').split(',').filter((c) => c !== ''),
];

interface Condition {
  name: string;
  env: Record<string, string>;
  chromium: string[];
  motion: 'lively' | 'calm';
}
const ALL: Condition[] = [
  { name: 'gpu-lively', env: { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' }, chromium: [], motion: 'lively' },
  { name: 'gpu-calm', env: { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' }, chromium: [], motion: 'calm' },
  {
    name: 'soft',
    env: { DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software' },
    chromium: ['--disable-gpu-compositing'],
    motion: 'lively',
  },
];
const wanted = (process.env['PANIM_CONDITIONS'] ?? 'gpu-lively,gpu-calm,soft').split(',');
const CONDITIONS = ALL.filter((c) => wanted.includes(c.name));

async function startTrace(cdp: CDPSession): Promise<void> {
  await cdp.send('Tracing.start', {
    transferMode: 'ReturnAsStream',
    traceConfig: { includedCategories: CATEGORIES, recordMode: 'recordAsMuchAsPossible' },
  });
}

async function stopTrace(cdp: CDPSession, file: string): Promise<void> {
  const complete = new Promise<string>((resolve) => {
    cdp.once('Tracing.tracingComplete', (event) => {
      resolve(event.stream ?? '');
    });
  });
  await cdp.send('Tracing.end');
  const stream = await complete;
  const out = createWriteStream(file);
  for (;;) {
    const chunk = await cdp.send('IO.read', { handle: stream, size: 1 << 20 });
    out.write(chunk.base64Encoded === true ? Buffer.from(chunk.data, 'base64') : chunk.data);
    if (chunk.eof) break;
  }
  await cdp.send('IO.close', { handle: stream });
  await new Promise<void>((resolve) => out.end(resolve));
}

const mark = (win: Page, name: string) =>
  win.evaluate((n) => {
    performance.mark(n);
  }, name);

async function slow(app: ElectronApplication, win: Page): Promise<CDPSession> {
  const cdp = await app.context().newCDPSession(win);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  return cdp;
}

async function settled(win: Page, motion: Condition['motion']): Promise<void> {
  expect(
    await win.evaluate((m) => (globalThis as PageGlobals).drashti.appearance.setMotion(m), motion),
  ).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-interface-motion', motion);
  await expect(win.locator('html')).toHaveAttribute('data-opened', '');
  await letTimePass(win, 1500, 'the motion setting settles before anything is traced');
}

/** Every element of every open surface: its computed animation and transition (a build's look of motion, to compare). */
const surfaces = (win: Page) =>
  win.evaluate(() => {
    const out: string[] = [];
    const roots = document.querySelectorAll(
      '[data-motion], [data-leaving], .motionui-chat-pop, .motionui-tooltip',
    );
    roots.forEach((root, r) => {
      const held = root.matches(':has([data-show-control])') ? ' held' : '';
      [root, ...root.querySelectorAll('*')].forEach((el, i) => {
        const st = getComputedStyle(el);
        out.push(
          `${String(r)}${held} ${String(i)} ${el.localName}: ${st.animationName} ${st.animationDuration} / ${st.transitionProperty} ${st.transitionDuration}`,
        );
      });
    });
    return out;
  });

/** Made-up surfaces, held by a show control or not, nested, leaving, with SVG inside: what each element is left with. */
const madeUp = (win: Page) =>
  win.evaluate(() => {
    const moving = 'transition: opacity 1s; animation: fade-in 1s';
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;width:40px;height:40px;overflow:hidden';
    host.innerHTML = [
      `<div data-motion="pop" id="held"><button data-show-control>a</button><span style="${moving}"><svg viewBox="0 0 4 4" style="${moving}"><path d="M0 0h4" style="${moving}"></path></svg></span><div data-motion="pop" id="nested"><i style="${moving}"></i></div></div>`,
      `<div data-motion="sheet" id="free"><span style="${moving}"><svg viewBox="0 0 4 4" style="${moving}"></svg></span><div data-motion="pop" id="inner-free"><i style="${moving}"></i></div></div>`,
      `<div data-motion="sheet" id="outer-held"><div data-motion="pop" id="inner-held"><b data-show-control style="${moving}"></b><i style="${moving}"></i></div><span style="${moving}"></span></div>`,
      `<div data-leaving="pop" id="leaving-held"><button data-show-control>b</button><span style="${moving}"><svg viewBox="0 0 4 4" style="${moving}"></svg></span></div>`,
      `<div data-leaving="pop" id="leaving-free"><span style="${moving}"></span></div>`,
      `<div data-show-control id="in-control"><div data-leaving="pop"><span style="${moving}"></span></div></div>`,
    ].join('');
    document.body.append(host);
    const out = [...host.querySelectorAll('*')].map((el, i) => {
      const st = getComputedStyle(el);
      return `${String(i)} ${el.localName} in #${el.closest('[id]')?.id ?? ''}: ${st.animationName} ${st.animationDuration} / ${st.transitionProperty} ${st.transitionDuration}`;
    });
    host.remove();
    return out;
  });

/** Every element a group-has utility styles, with what those utilities set, in one state of the window. */
const groupHasLook = (win: Page, state: string) =>
  win.evaluate(
    (state) =>
      [...document.querySelectorAll('[class*="group-has-"]')].map((el, i) => {
        const st = getComputedStyle(el);
        const near = el.closest('[data-testid]')?.getAttribute('data-testid') ?? '';
        return `${state} ${String(i)} ${el.localName} in ${near}: ${st.visibility} ${st.opacity} ${st.display} mr ${st.marginRight} w ${st.width} ${st.overflowX} pr ${st.paddingRight}`;
      }),
    state,
  );

/**
 * The states the group-has utilities answer (round 2, where the build writes their selectors with the class last): a
 * deck's card and its trash under the mouse, the keyboard's focus in the chosen playlist's row and after it, and those
 * in a contrast theme (forced colours).
 */
const groupHasStates = async (win: Page) => {
  const out = await groupHasLook(win, 'rest');
  const cards = win.getByTestId('playlist-item');
  const n = Math.min(3, await cards.count());
  for (let i = 0; i < n; i++) {
    await cards.nth(i).hover();
    out.push(...(await groupHasLook(win, `card ${String(i)}`)));
  }
  const trash = await win
    .getByRole('button', { name: /^Remove “/u })
    .first()
    .boundingBox();
  if (trash) {
    await win.mouse.move(trash.x + trash.width / 2, trash.y + trash.height / 2, { steps: 4 });
    out.push(...(await groupHasLook(win, 'trash')));
  }
  await win.mouse.move(PARK.x, PARK.y);
  const row = win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).first();
  await row.focus();
  await win.keyboard.press('Tab');
  out.push(...(await groupHasLook(win, 'focus after row')));
  await win.keyboard.press('Shift+Tab');
  out.push(...(await groupHasLook(win, 'focus on row')));
  await win.emulateMedia({ forcedColors: 'active' });
  out.push(...(await groupHasLook(win, 'forced focus on row')));
  await row.hover();
  out.push(...(await groupHasLook(win, 'forced hover row')));
  await win.emulateMedia({ forcedColors: 'none' });
  await win.mouse.move(PARK.x, PARK.y);
  return out;
};

type Scenario = (win: Page) => Promise<void>;
const centre = async (win: Page, testId: string) => {
  const box = await win.getByTestId(testId).first().boundingBox();
  if (!box) throw new Error(`No ${testId}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const press = async (win: Page, at: { x: number; y: number }) => {
  await win.mouse.move(at.x, at.y, { steps: 4 });
  await win.mouse.down();
  await letTimePass(win, 90, 'a press is held as a hand holds it');
  await win.mouse.up();
};
const PARK = { x: 720, y: 880 };
/** Each scenario starts with the pointer parked and nothing open, and leaves things that way. */
const SCENARIOS: Record<string, { run: Scenario; after?: Scenario }> = {
  'library-open': {
    run: async (win) => {
      await press(win, await centre(win, 'library-button'));
      await expect(win.getByTestId('library-sheet')).toBeVisible();
      await letTimePass(win, 700, "the Library's arrival and its row cascade play out in the trace");
    },
  },
  'row-hover': {
    run: async (win) => {
      const rows = win.getByTestId('presentation-row');
      const n = Math.min(await rows.count(), 8);
      for (let i = 0; i < n; i++) {
        const box = await rows.nth(i).boundingBox();
        if (box) await win.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2, { steps: 6 });
        const right = box ? { x: box.x + box.width * 0.7, y: box.y + box.height / 2 } : null;
        if (right) await win.mouse.move(right.x, right.y, { steps: 6 });
      }
      await letTimePass(win, 500, "the last row's hover plays out");
    },
    after: async (win) => {
      await win.mouse.move(PARK.x, PARK.y);
    },
  },
  'slide-hover': {
    run: async (win) => {
      // Slide rows whose group colour bar is drawn (a saved colour): each redraws its bar as it is pointed at.
      const rows = win.locator('[data-testid="slide-thumb"]:has([data-group-colour-bar])');
      const n = Math.min(await rows.count(), 8);
      for (let i = 0; i < n; i++) {
        const box = await rows.nth(i).boundingBox();
        if (box) await win.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2, { steps: 6 });
        const right = box ? { x: box.x + box.width * 0.7, y: box.y + box.height / 2 } : null;
        if (right) await win.mouse.move(right.x, right.y, { steps: 6 });
      }
      await letTimePass(win, 500, "the last slide row's hover plays out");
    },
    after: async (win) => {
      await win.mouse.move(PARK.x, PARK.y);
    },
  },
  menu: {
    run: async (win) => {
      const row = win.getByTestId('presentation-row').first();
      const box = await row.boundingBox();
      if (!box) throw new Error('No presentation row');
      await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
      await win.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
      await expect(win.getByRole('menu')).toBeVisible();
      await letTimePass(win, 600, "the menu's arrival plays out");
    },
    after: async (win) => {
      await win.keyboard.press('Escape');
      await expect(win.getByRole('menu')).toHaveCount(0);
      await win.mouse.move(PARK.x, PARK.y);
    },
  },
  'library-close': {
    run: async (win) => {
      await press(win, await centre(win, 'library-close'));
      await expect(win.getByTestId('library-sheet')).toHaveCount(0);
      await letTimePass(win, 600, "the Library's leaving plays out");
    },
    after: async (win) => {
      await win.mouse.move(PARK.x, PARK.y);
    },
  },
  tooltip: {
    run: async (win) => {
      const screens = win.getByRole('button', { name: 'Screens', exact: true });
      const box = await screens.boundingBox();
      if (!box) throw new Error('No Screens button');
      await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
      await expect(win.locator('[role="tooltip"]').first()).toBeVisible();
      await letTimePass(win, 500, "the tooltip's arrival plays out");
    },
    after: async (win) => {
      await win.mouse.move(PARK.x, PARK.y);
      await expect(win.locator('[role="tooltip"]')).toHaveCount(0);
    },
  },
  sheet: {
    run: async (win) => {
      const screens = win.getByRole('button', { name: 'Screens', exact: true });
      const box = await screens.boundingBox();
      if (!box) throw new Error('No Screens button');
      await press(win, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      await expect(win.locator('[data-motion="sheet"], [role="dialog"]').first()).toBeVisible();
      await letTimePass(win, 700, "the Screens sheet's arrival plays out");
    },
    after: async (win) => {
      await win.keyboard.press('Escape');
      await win.mouse.move(PARK.x, PARK.y);
      await letTimePass(win, 400, "the sheet's leaving ends before the next scenario");
    },
  },
  drawer: {
    run: async (win) => {
      await press(win, await centre(win, 'tool-rail-chat'));
      await letTimePass(win, 700, 'the chat drawer opens fully');
      await press(win, await centre(win, 'tool-rail-chat'));
      await letTimePass(win, 600, 'the chat drawer closes fully');
    },
    after: async (win) => {
      await win.mouse.move(PARK.x, PARK.y);
    },
  },
  idle: {
    run: async (win) => {
      await letTimePass(win, 1500, 'nothing is done, so the trace shows what idling costs');
    },
  },
};
const ORDER = (
  process.env['PANIM_SCENARIOS'] ?? 'idle,library-open,row-hover,menu,library-close,tooltip,sheet,drawer'
).split(',');

if (process.env['PANIM_STARTUP'] === '1')
  for (const condition of CONDITIONS)
    test(`startup ${condition.name} (${LABEL})`, async () => {
      test.setTimeout(240_000);
      mkdirSync(OUT, { recursive: true });
      for (let rep = 0; rep < REPS; rep++) {
        const { app } = await launchApp(
          { ...condition.env, DRASHTI_TEST_OPENING: '1' },
          undefined,
          {},
          condition.chromium,
        );
        try {
          const win = await operatorPage(app);
          const cdp = await slow(app, win);
          await startTrace(cdp);
          await mark(win, `panim:startup:${String(rep)}:start`);
          await operatorReady(win);
          await expect(win.locator('html')).toHaveAttribute('data-opened', '', { timeout: 60_000 });
          await letTimePass(win, 5000, 'the five seconds after the window opens are traced');
          await mark(win, `panim:startup:${String(rep)}:end`);
          await stopTrace(cdp, join(OUT, `${LABEL}--${condition.name}--startup--${String(rep)}.json`));
        } finally {
          await app.close();
        }
      }
    });
else
  for (const condition of CONDITIONS)
    test(`interactions ${condition.name} (${LABEL})`, async () => {
      test.setTimeout(300_000);
      mkdirSync(OUT, { recursive: true });
      const { app } = await launchApp(condition.env, undefined, {}, condition.chromium);
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await sizeOperatorWindow(app, win, WINDOW);
        await settled(win, condition.motion);
        await expect(win.locator('html')).toHaveAttribute(
          'data-chip',
          condition.name === 'soft' ? 'no' : 'yes',
        );
        if (process.env['PANIM_SHOW'] === '1') {
          await setUpPlaceholderShow(win);
          await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
          await expect(slidesOf(win, KIRTAN).first()).toBeVisible();
        }
        // How many slide rows draw a group colour bar (the slide-hover scenario's rows), kept with the traces.
        const bars = await win.evaluate(() => ({
          rows: document.querySelectorAll('[data-testid="slide-thumb"]:has([data-group-colour-bar])').length,
          drawn: [...document.querySelectorAll<HTMLElement>('[data-group-colour-bar]')].filter(
            (bar) => bar.style.getPropertyValue('--identity-group-display') !== '',
          ).length,
        }));
        writeFileSync(join(OUT, `${LABEL}--${condition.name}--bars.json`), `${JSON.stringify(bars)}\n`);
        // The rows the hover and menu scenarios point at: the Library opened once, untraced, then closed.
        await openLibrary(win);
        await win.getByTestId('library-close').click();
        await win.mouse.move(PARK.x, PARK.y);
        await letTimePass(win, 800, 'the untraced Library visit settles');
        if (process.env['PANIM_FINGERPRINT'] === '1') {
          const seen: Record<string, string[]> = { 'made-up': await madeUp(win) };
          for (const name of ORDER) {
            const scenario = SCENARIOS[name];
            if (!scenario) throw new Error(`Unknown scenario ${name}`);
            await scenario.run(win);
            seen[name] = await surfaces(win);
            await scenario.after?.(win);
            await letTimePass(win, 250, 'a quiet gap between scenarios');
          }
          seen['group-has'] = await groupHasStates(win);
          writeFileSync(
            join(OUT, `${LABEL}--${condition.name}--fingerprint.json`),
            `${JSON.stringify(seen, null, 1)}\n`,
          );
          return;
        }
        const cdp = await slow(app, win);
        for (let rep = 0; rep < REPS; rep++) {
          await startTrace(cdp);
          await letTimePass(win, 300, 'the trace starts quiet');
          for (const name of ORDER) {
            const scenario = SCENARIOS[name];
            if (!scenario) throw new Error(`Unknown scenario ${name}`);
            await mark(win, `panim:${name}:${String(rep)}:start`);
            await scenario.run(win);
            await mark(win, `panim:${name}:${String(rep)}:end`);
            await scenario.after?.(win);
            await letTimePass(win, 250, 'a quiet gap between scenarios');
          }
          await stopTrace(cdp, join(OUT, `${LABEL}--${condition.name}--interactions--${String(rep)}.json`));
          await letTimePass(win, 500, 'the trace is written before the next rep');
        }
        if (process.env['PANIM_LIVE'] !== '0') {
          // A show live, then nothing touched: in Lively the LIVE aura breathes (M1-11) for as long as it is lit.
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
          if (process.env['PANIM_SHOW'] !== '1') await setUpPlaceholderShow(win);
          await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
          const slide = slidesOf(win, KIRTAN).nth(1);
          const box = await slide.boundingBox();
          if (!box) throw new Error('No slide to put up');
          await press(win, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
          await expect(slide).toHaveAttribute('aria-current', 'true');
          await letTimePass(win, 1500, 'the LIVE aura starts once the show is live');
          const ambient = await win.evaluate(() => {
            const read: unknown = Reflect.get(
              document.documentElement,
              Symbol.for('drashti.operator-motion.observation'),
            );
            return typeof read === 'function'
              ? (read as () => { activeAmbient: number })().activeAmbient
              : -1;
          });
          writeFileSync(join(OUT, `${LABEL}--${condition.name}--live-aura.txt`), `${String(ambient)}\n`);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
          for (let rep = 0; rep < REPS; rep++) {
            await startTrace(cdp);
            await mark(win, `panim:live-idle:${String(rep)}:start`);
            await letTimePass(win, 3000, 'a live show is left alone for three seconds');
            await mark(win, `panim:live-idle:${String(rep)}:end`);
            await stopTrace(cdp, join(OUT, `${LABEL}--${condition.name}--live--${String(rep)}.json`));
          }
        }
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      } finally {
        await app.close();
      }
    });
