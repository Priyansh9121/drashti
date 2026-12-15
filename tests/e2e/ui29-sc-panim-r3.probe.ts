import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chooseMenuItem,
  closeLibrary,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';

/**
 * sc-panim, round 3: two opt-in probes (tests/ui29-sc-panim.playwright.config.ts), nothing asserted on the app.
 * - PANIM_R3=strips: what every title strip ([data-strip]) is painted with (its computed background, box and zone) at
 *   rest, with the Library open and with Video inputs open in the tool slot: the first uses that make a GPU pipeline
 *   the warm-up never drew (motionpanels :453, motionpanels-warm-pipelines :129).
 * - PANIM_R3=d02: each start of D-02's band face on a Layout change from the Appearance window (sc-opmo's route), with
 *   every write of data-arrangement and data-band-sweep beside it, on the shared clock.
 * Results go to PANIM_OUT (default: the temporary folder's sc-panim).
 */
const OUT = process.env['PANIM_OUT'] ?? join(tmpdir(), 'sc-panim');
const WHICH = process.env['PANIM_R3'] ?? '';
const keep = (name: string, value: unknown) => {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, name), JSON.stringify(value, null, 2));
};

async function warmedUp(win: Page) {
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
  await expect.poll(() => win.getByTestId('panel-warm-up').count(), { timeout: 60_000 }).toBe(0);
  await expect
    .poll(() => win.locator('[data-testid="live-preview"] [data-warm-up]').count(), { timeout: 60_000 })
    .toBe(0);
}

const strips = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-strip]')].flatMap((el) => {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return [];
      const s = getComputedStyle(el);
      return [
        {
          owner: el.closest('[data-testid]')?.getAttribute('data-testid') ?? null,
          zone: el.closest<HTMLElement>('[data-zone]')?.dataset['zone'] ?? null,
          tool: el.hasAttribute('data-tool-strip'),
          image: s.backgroundImage,
          colour: s.backgroundColor,
          size: s.backgroundSize,
          repeat: s.backgroundRepeat,
          clip: s.backgroundClip,
          radius: s.borderRadius,
          box: [box.x, box.y, box.width, box.height].map((n) => Math.round(n * 100) / 100),
        },
      ];
    }),
  );

test('strips: what each title strip is painted with', async () => {
  test.skip(WHICH !== 'strips', 'PANIM_R3=strips');
  test.setTimeout(120_000);
  const appearance = process.env['PANIM_APPEARANCE'] ?? 'follow';
  const { app } = await launchApp({
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_APPEARANCE: appearance,
  });
  try {
    const win = await operatorPage(app);
    await warmedUp(win);
    const seen: Record<string, unknown> = {
      root: await win.evaluate(() => ({
        ...Object.fromEntries(Object.entries(document.documentElement.dataset)),
        strip: getComputedStyle(document.documentElement).getPropertyValue('--strip-image'),
      })),
      rest: await strips(win),
    };
    await openLibrary(win);
    seen['library'] = await strips(win);
    await closeLibrary(win);
    await win.getByTestId('tool-rail-video-inputs').click();
    await expect(win.getByTestId('group-video-inputs-toggle')).toHaveAttribute('aria-expanded', 'true');
    seen['video-inputs'] = await strips(win);
    keep(`r3-strips-${appearance}.json`, seen);
  } finally {
    await app.close();
  }
});

/** Every D-02 paint added or removed, and every write of the two attributes the binding sweeps on. */
const record = (win: Page) =>
  win.evaluate(() => {
    const log: unknown[] = [];
    const t0 = performance.now();
    const at = () => Math.round((performance.now() - t0) * 10) / 10;
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.getAttribute('data-testid') ? `[${el.getAttribute('data-testid') ?? ''}]` : ''}`;
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes' && r.target instanceof Element)
          log.push({
            t: at(),
            attr: r.attributeName,
            on: name(r.target),
            from: r.oldValue,
            to: r.target.getAttribute(r.attributeName ?? ''),
          });
        for (const n of r.addedNodes)
          if (n instanceof HTMLElement && n.dataset['operatorMotionPaint'] && n.closest('[data-band]'))
            log.push({ t: at(), paint: 'added', in: n.parentElement ? name(n.parentElement) : null });
        for (const n of r.removedNodes)
          if (n instanceof HTMLElement && n.dataset['operatorMotionPaint'] && r.target instanceof Element)
            if (r.target.closest('[data-band]')) log.push({ t: at(), paint: 'removed' });
      }
    });
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['data-arrangement', 'data-band-sweep', 'data-appearance'],
    });
    const owner = () =>
      (
        Reflect.get(document.documentElement, Symbol.for('drashti.operator-motion.observation')) as
          (() => { factoryStarts: number }) | undefined
      )?.();
    const before = owner()?.factoryStarts ?? null;
    Reflect.set(globalThis, 'panimR3', () => {
      observer.disconnect();
      return { log, factoryStarts: before === null ? null : (owner()?.factoryStarts ?? 0) - before };
    });
  });

test('d02: D-02 starts on one Layout change', async () => {
  test.skip(WHICH !== 'd02', 'PANIM_R3=d02');
  test.setTimeout(150_000);
  const motion = process.env['PANIM_MOTION'] ?? 'lively';
  const { app } = await launchApp({ DRASHTI_TEST_MOTION_AT_START: motion });
  try {
    const win = await operatorPage(app);
    await warmedUp(win);
    await changes(app, win, motion);
  } finally {
    await app.close();
  }
});

async function changes(app: ElectronApplication, win: Page, motion: string) {
  const dialog = win.getByTestId('appearance-dialog');
  await chooseMenuItem(app, 'appearance-window');
  await expect(dialog).toBeVisible();
  const ids = await dialog
    .locator('[data-arrangement-choice]')
    .evaluateAll((nodes) =>
      nodes.map((n) => [
        n.getAttribute('data-arrangement-choice') ?? '',
        n.getAttribute('aria-checked') ?? '',
      ]),
    );
  const first = ids.find(([, checked]) => checked === 'true')?.[0] ?? '';
  const second = ids.find(([, checked]) => checked !== 'true')?.[0] ?? '';
  const bandHeight = () =>
    win
      .locator('[data-band][data-testid="band"]')
      .first()
      .evaluate((el) => el.getBoundingClientRect().height);
  if ((await bandHeight()) === 0) {
    const made = await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.appearance.make({
        name: 'Placeholder panim band',
        base: 'dark',
        accent: '#0b5c7a',
      }),
    );
    expect(made).toMatchObject({ ok: true });
    await expect.poll(bandHeight).toBeGreaterThan(0);
  }
  const trials: unknown[] = [];
  for (let trial = 0; trial < 3; trial++) {
    await dialog.locator(`[data-arrangement-choice="${second}"]`).click();
    await expect(win.locator('html')).toHaveAttribute('data-arrangement', second);
    await letTimePass(
      win,
      1500,
      'the owner starts nothing within 800 ms of a show change, nor the preload its sweep',
    );
    await record(win);
    await dialog.locator(`[data-arrangement-choice="${first}"]`).click();
    await expect(win.locator('html')).toHaveAttribute('data-arrangement', first);
    await expect.poll(bandHeight).toBeGreaterThan(0);
    await letTimePass(win, 1200, 'every start of the one change, and its end, are in the log');
    trials.push(await win.evaluate(() => (Reflect.get(globalThis, 'panimR3') as () => unknown)()));
  }
  keep(`r3-d02-${motion}.json`, { pair: [first, second], trials });
}
