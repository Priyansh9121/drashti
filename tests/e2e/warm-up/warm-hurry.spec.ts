import { cpus } from 'node:os';
import { expect, type ElectronApplication, type Page, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, outputPage, setUpScreen } from '../helpers/helpers';
import { logLines } from '../helpers/log-lines';
import { ciVirtualMacProcessor } from '../helpers/ci-virtual-mac';

/*
 * A warm-up's cap never ends it unpainted (sc-warm; render/warm-up/WarmUp.tsx finish). The LIVE picture's scenes go in, and turn
 * part-way, a few at a time at its window's idle moments (E188), unpainted meanwhile; on a loaded computer its cap came
 * first, and the GPU made what it never drew on air instead, at the first Take of each kind (sc-takeover's hall chain:
 * frames of up to 3 s with no script). Now, come before its frames part-way, the rest goes in and turns at once, and its
 * frames are drawn once each; only their wait to come on time is cut short. A hall screen's and the stream page's scenes
 * go in and turn all at once (the lead's call: a few at a time, a hall screen's ended at its cap on GitHub's Mac), so
 * theirs never wait on an idle moment; one whose pictures load only after its cap is hurried the same way.
 * Here its idle moments never come: its page never answers the warm-up's own idle requests (those that wait at most
 * WARM_UP_SLICE_WAIT_MS, 100 ms; no other idle request of the app waits 100 ms). Main is told there is a chip (as CI's
 * Mac says), so every warm-up runs. Main's log says when a hall screen's was hurried, on a line of its own after its end.
 */

const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };
const OUTPUT = '[data-testid="output-root"]';
const STREAM = '[data-testid="program-root"]';
const LIVE = '[data-testid="live-preview"]';
/** render/warm-up/WarmUp.tsx's CAP_MS and two seconds: its placeholder pictures decoded only after its cap. */
const PICTURES_LATE_MS = 10_000;

interface Seen {
  /** Its warm-up's steps, in order, as its element said them. */
  steps: string[];
  /** Whether it said the rest of it was drawn at once, at its cap. */
  atOnce: boolean;
  /** Frames drawn while it drew part-way ('during'). */
  partWay: number;
}

/** Every page made from now on: its warm-up's idle moments never come, and what its warm-up did is kept. */
async function idleMomentsNeverCome(app: ElectronApplication): Promise<void> {
  await app.context().addInitScript(() => {
    const HOSTS = [
      '[data-testid="output-root"] [data-warm-up]',
      '[data-testid="program-root"] [data-warm-up]',
      '[data-testid="live-preview"] [data-warm-up]',
    ].join(', ');
    const own = window.requestIdleCallback.bind(window);
    // The warm-up's own (WARM_UP_SLICE_WAIT_MS): never answered.
    window.requestIdleCallback = (callback, options) =>
      options?.timeout === 100 ? 0 : own(callback, options);
    const seen = { steps: [] as string[], atOnce: false, partWay: 0 };
    (globalThis as { warmSeen?: typeof seen }).warmSeen = seen;
    const add = (step: string | null) => {
      if (step && seen.steps[seen.steps.length - 1] !== step) seen.steps.push(step);
    };
    let counting = false;
    const count = () => {
      if (document.querySelector(HOSTS)?.getAttribute('data-warm-up') !== 'during') {
        counting = false;
        return;
      }
      seen.partWay += 1;
      requestAnimationFrame(count);
    };
    new MutationObserver((records) => {
      for (const r of records) {
        if (
          r.type === 'attributes' &&
          r.attributeName === 'data-warm-up' &&
          (r.target as Element).matches(HOSTS)
        )
          add(r.oldValue);
        if (r.type === 'childList')
          for (const node of r.addedNodes) {
            if (!(node instanceof Element)) continue;
            const host = node.matches(HOSTS) ? node : node.querySelector(HOSTS);
            if (host) add(host.getAttribute('data-warm-up'));
          }
      }
      const host = document.querySelector(HOSTS);
      if (!host) return;
      add(host.getAttribute('data-warm-up'));
      if (host.getAttribute('data-warm-up-rest') === 'at-once') seen.atOnce = true;
      if (host.getAttribute('data-warm-up') === 'during' && !counting) {
        counting = true;
        requestAnimationFrame(count);
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['data-warm-up', 'data-warm-up-rest'],
    });
  });
}

/** Every hall screen's page made from now on: its warm-up's placeholder pictures (data: URLs) decoded only after its cap. */
async function hallPicturesLate(app: ElectronApplication): Promise<void> {
  await app.context().addInitScript((lateMs: number) => {
    if (!location.pathname.endsWith('/output.html')) return;
    const own = Reflect.get(HTMLImageElement.prototype, 'decode');
    HTMLImageElement.prototype.decode = function decode(this: HTMLImageElement) {
      const decoded = own.call(this);
      if (!this.src.startsWith('data:')) return decoded;
      return decoded.then(
        () =>
          new Promise<void>((ready) => {
            window.setTimeout(ready, lateMs);
          }),
      );
    };
  }, PICTURES_LATE_MS);
}

/**
 * The untimed first start before a measured one (the lead's ruling of 17 Dec 2026, option A; as L11 for G1). A page's
 * warm-up draws every scene, and each paint mix's first draw makes a GPU pipeline on the GPU process's main thread
 * (G1, traced: 0.6 s for one mix here). macOS keeps those in its Metal cache for this app, from one start to the next.
 * A new CI Mac starts with that cache empty: its first warm-up makes all of them, and its frames come late past its
 * cap (warm-hurry :148 cold on pc4m 49810345034: "stopped at its longest, 8.8 s"; the next start drew everything),
 * as stream-warm.spec.ts:64 says of its first hall screen. So the app starts once first, its warm-up ends however it
 * ends, nothing judged, and it closes; the measured start then draws with those pipelines made, as any computer's
 * start after its first does, and every check of it is as before.
 */
async function startedOnceBefore(
  env: Record<string, string>,
  open: (app: ElectronApplication, win: Page) => Promise<{ page: Page; root: string }>,
): Promise<void> {
  const from = Date.now();
  const { app, userData } = await launchApp(env);
  let warmUp: string | null | undefined;
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const { page, root } = await open(app, win);
    // Its warm-up over, however it ended (drawn, at its cap, or none): only so the next start finds the pipelines made.
    await expect(page.locator(root), 'the first start: its warm-up over').toHaveAttribute(
      'data-warm-up',
      /^(?:done|not-needed|skipped)$/u,
      { timeout: 60_000 },
    );
    warmUp = await page.locator(root).getAttribute('data-warm-up');
  } finally {
    await app.close().catch(() => undefined);
  }
  // How that first start ended, from its own log (a hall screen's end line): at its cap here and drawn everything in
  // the measured start says the cache was made and kept; at its cap in both says it was not (sc-run3-2's review).
  const ends = hallEnds(userData, /(?:drew everything in|stopped at its longest,) \d+\.\d s/u).map((line) =>
    line.replace(/^.*Warm-up of /u, ''),
  );
  console.info(`WARM-HURRY-FIRST-START ${JSON.stringify({ ms: Date.now() - from, warmUp, ends })}`);
}

const seenOf = (page: Page) =>
  page.evaluate(
    () => (globalThis as { warmSeen?: Seen }).warmSeen ?? { steps: [], atOnce: false, partWay: 0 },
  );

/**
 * Drawn whole, then part-way, for frames, before it let go: painted before the show was drawn. `sliced`: its scenes
 * went in a few at a time first (the LIVE picture's); else all at once, with its first step drawn. `atOnce`: at its
 * cap, the rest of it drawn at once ('either': it may or may not have been).
 */
function paintedEverything(
  what: string,
  seen: Seen,
  { sliced, atOnce }: { sliced: boolean; atOnce: boolean | 'either' },
): void {
  const steps = seen.steps.join(' → ');
  const at = (step: string) => seen.steps.indexOf(step);
  if (sliced) expect(at('mounting'), `${what}: its scenes went in (${steps})`).toBeGreaterThanOrEqual(0);
  else expect(at('mounting'), `${what}: its scenes went in all at once (${steps})`).toBe(-1);
  expect(at('before'), `${what}: drawn whole once they were in (${steps})`).toBeGreaterThan(at('mounting'));
  expect(at('during'), `${what}: drawn part-way, all of it turned (${steps})`).toBeGreaterThan(at('before'));
  expect(at('settle'), `${what}: let go after that (${steps})`).toBeGreaterThan(at('during'));
  expect(seen.partWay, `${what}: frames drawn part-way`).toBeGreaterThanOrEqual(2);
  if (atOnce !== 'either')
    expect(seen.atOnce, `${what}: the rest of it drawn at once, at its cap`).toBe(atOnce);
}

/**
 * A hall screen's warm-up stopped at its longest on CI's virtual Mac, and nowhere else (the lead's ruling of 17 Dec
 * 2026, C, a CI-VM-only fact): GitHub's macOS runner is a virtual machine, its processor "Apple M1 (Virtual)" and its
 * one display "Apple Virtual", and its GPU drew a never-idle hall screen's warm-up past its cap on every start
 * (whA 49825457825: 8.1-8.7 s, four starts, each after an untimed one, so not an empty pipeline cache). The warm-up
 * draws the same scenes as at 180b052f12 (there CI's Mac drew everything, job 153225336127), each a little heavier since:
 * this Mac draws it whole in 2.7-3.0 s against 2.3-2.6 s then, far inside the 8 s cap. Both are asked: a real Mac's processor never says (Virtual),
 * and its displays have names of their own ("Built-in Retina Display").
 */
function cappedOnCiVirtualMac(end: string, processor: string): boolean {
  return (
    processor.endsWith('(Virtual)') &&
    /Warm-up of output "Apple Virtual": stopped at its longest, \d+\.\d s$/u.test(end)
  );
}

/** Main's log lines that say how a hall screen's warm-up ended (Session 58, WU-2), and that it was hurried. */
const hallEnds = (userData: string, how: RegExp) =>
  logLines(userData).filter((line) => new RegExp(`Warm-up of output ".+": ${how.source}$`, 'u').test(line));
const hurriedLines = (userData: string) =>
  logLines(userData).filter((line) =>
    /At its longest, output ".+" drew the rest of its warm-up at once, then its frames, before the show$/u.test(
      line,
    ),
  );

test('the hall screen’s allowance at its cap is CI’s virtual Mac’s alone: its display and its processor, never a real Mac’s', () => {
  const at = '2026-12-16T15:26:21.642Z [info] Warm-up of output ';
  const vm = `${at}"Apple Virtual": stopped at its longest, 8.7 s`;
  expect(cappedOnCiVirtualMac(vm, 'Apple M1 (Virtual)'), 'CI’s virtual Mac, at its cap').toBe(true);
  expect(cappedOnCiVirtualMac(vm, 'Apple M5'), 'a real Mac’s processor').toBe(false);
  expect(cappedOnCiVirtualMac(vm, 'Intel(R) Core(TM) i7-9750H CPU @ 2.60GHz'), 'an Intel Mac').toBe(false);
  const real = `${at}"Built-in Retina Display": stopped at its longest, 8.7 s`;
  expect(cappedOnCiVirtualMac(real, 'Apple M1 (Virtual)'), 'a real display’s name').toBe(false);
  const near = `${at}"Apple Virtual Display 2": stopped at its longest, 8.7 s`;
  expect(cappedOnCiVirtualMac(near, 'Apple M1 (Virtual)'), 'another name that begins the same').toBe(false);
  const drew = `${at}"Apple Virtual": drew everything in 4.7 s`;
  expect(cappedOnCiVirtualMac(drew, 'Apple M1 (Virtual)'), 'drawn everything is no allowance').toBe(false);
});

test('a hall screen whose page is never idle still draws its warm-up whole, all of it in at once, before it draws the show', async () => {
  test.setTimeout(240_000);
  await startedOnceBefore({ ...WITH_A_CHIP, DRASHTI_WINDOWED_OUTPUTS: '1' }, async (app, win) => {
    await setUpScreen(win);
    return { page: await outputPage(app), root: OUTPUT };
  });
  const { app, userData } = await launchApp({ ...WITH_A_CHIP, DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    await idleMomentsNeverCome(app);
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await expect(out.locator(OUTPUT)).toHaveAttribute('data-warm-up', 'done', { timeout: 90_000 });
    paintedEverything('a hall screen', await seenOf(out), { sliced: false, atOnce: false });
    // Main's log: one end, not hurried. Drawn everything (the end the stream's page counts) where the computer has a
    // graphics chip of its own, as CI's Mac does; a computer pretending to have one (CI's Windows draws in software) may
    // end it at its longest (8.1 s on GitHub's Windows, wmw 49734631817), as stream-warm.spec.ts:72's rule allows (the
    // lead's ruling, 16 Dec 18:54, option A).
    const ends = () => hallEnds(userData, /(?:drew everything in|stopped at its longest,) \d+\.\d s/u);
    await expect.poll(ends, { timeout: 15_000 }).toHaveLength(1);
    // On every real Mac, drawn everything. CI's virtual Mac alone may end it at its longest (cappedOnCiVirtualMac; the
    // lead's ruling of 17 Dec 2026, C): this line came on 16 Dec (1a0f0631d2), alpha.28 never had it, and without F1 it
    // was green on CI's Mac in 1 try of 6; there the cap's own way (everything painted, as just checked, then settle,
    // then the show) is what the app is made to do. Said in the log when it is so.
    const [end = ''] = ends();
    const processor = cpus()[0]?.model ?? '';
    if (process.platform === 'darwin' && cappedOnCiVirtualMac(end, processor))
      console.info(
        `WARM-HURRY-VM-CAP ${JSON.stringify({ end: end.replace(/^.*Warm-up of /u, ''), processor })}`,
      );
    else if (process.platform === 'darwin')
      expect(hallEnds(userData, /drew everything in \d+\.\d s/u), ends().join('\n')).toHaveLength(1);
    expect(hurriedLines(userData), 'Main’s log: not hurried').toHaveLength(0);
  } finally {
    await app.close().catch(() => undefined);
  }
});

test('a hall screen whose warm-up’s pictures load late still paints every scene part-way beside the show, and Main’s log says so', async () => {
  test.setTimeout(240_000);
  const { app, userData } = await launchApp({ ...WITH_A_CHIP, DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    await idleMomentsNeverCome(app);
    await hallPicturesLate(app);
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await expect(out.locator(OUTPUT)).toHaveAttribute('data-warm-up', 'done', { timeout: 90_000 });
    // Since alpha.33 it comes beside the show, in small lots, each waiting for its own pictures: no cap hurries it.
    paintedEverything('a hall screen', await seenOf(out), { sliced: false, atOnce: false });
    // Main's log: its end, whole.
    await expect
      .poll(() => hallEnds(userData, /drew everything in \d+\.\d s/u), { timeout: 15_000 })
      .toHaveLength(1);
    expect(hurriedLines(userData), 'Main’s log: not hurried').toHaveLength(0);
    // Every scene drawn, so the stream's page opened now draws at once: its own would hold the hall's picture.
    await win.getByTestId('open-stream').click();
    const isStream = (p: Page) => p.url().includes('stream.html');
    const program =
      app.windows().find(isStream) ?? (await app.waitForEvent('window', { predicate: isStream }));
    await expect(program.locator(STREAM)).toHaveAttribute('data-warm-up', 'not-needed', { timeout: 60_000 });
  } finally {
    await app.close().catch(() => undefined);
  }
});

test('the stream page whose page is never idle still draws its warm-up whole, all of it in at once, before it draws the show', async () => {
  test.setTimeout(240_000);
  await startedOnceBefore({ ...WITH_A_CHIP, DRASHTI_TEST_FAKE_DEVICES: '1' }, async (app, win) => {
    await win.getByTestId('open-stream').click();
    const isStream = (p: Page) => p.url().includes('stream.html');
    return {
      page: app.windows().find(isStream) ?? (await app.waitForEvent('window', { predicate: isStream })),
      root: STREAM,
    };
  });
  const { app } = await launchApp({ ...WITH_A_CHIP, DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    await idleMomentsNeverCome(app);
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.getByTestId('open-stream').click();
    const isStream = (p: Page) => p.url().includes('stream.html');
    const program =
      app.windows().find(isStream) ?? (await app.waitForEvent('window', { predicate: isStream }));
    await expect(program.locator(STREAM)).toHaveAttribute('data-warm-up', 'done', { timeout: 60_000 });
    // Drawn everything, never the rest at once at its cap, where the computer has a graphics chip of its own, as CI's
    // Mac does; a computer pretending to have one (CI's Windows draws in software) may come to its cap first and draw
    // the rest at once (whw 49760516332), as stream-warm.spec.ts:72's rule and :147 allow (the lead's rulings, 16 Dec
    // 18:54, option A, and 20:55 for this test). Its steps and part-way frames as ever.
    // O88 (the lead's ruling of 18 Dec 2026): CI's virtual Mac alone may end it at its cap too, as ruling C lets a hall
    // screen's (above): GA29s's Mac part 9 (job 154494530039) drew the stream page's rest at once at its cap, both tries.
    // Its steps and part-way frames still as ever; said in a WARM-HURRY-VM-CAP line. Every real Mac: drawn everything.
    const vm = ciVirtualMacProcessor();
    const seen = await seenOf(program);
    paintedEverything('the stream page', seen, {
      sliced: false,
      atOnce: process.platform === 'darwin' && !vm ? false : 'either',
    });
    if (vm && seen.atOnce)
      console.info(
        `WARM-HURRY-VM-CAP ${JSON.stringify({ end: 'the stream page: the rest at once, at its cap', processor: cpus()[0]?.model ?? '' })}`,
      );
  } finally {
    await app.close().catch(() => undefined);
  }
});

test('the LIVE picture whose warm-up’s idle moments never come still paints every scene part-way, beside the show', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp(WITH_A_CHIP);
  try {
    await idleMomentsNeverCome(app);
    const win = await operatorPage(app);
    // Its warm-up begins with the window: the script is in before this document's.
    await win.reload();
    await operatorReady(win);
    // Its warm-up seen, then over (one that never drew anything has no last step: it lets go at once).
    await expect.poll(async () => (await seenOf(win)).steps.length, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect(win.locator(`${LIVE} [data-warm-up]`)).toHaveCount(0, { timeout: 120_000 });
    paintedEverything('the LIVE picture', await seenOf(win), { sliced: false, atOnce: false });
  } finally {
    await app.close().catch(() => undefined);
  }
});
