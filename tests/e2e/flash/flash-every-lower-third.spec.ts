import type { ElectronApplication, JSHandle, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import {
  LOWER_THIRD_DESIGNS_30,
  lowerThirdFrame30,
  type LowerThirdDesign30,
} from '../../../src/shared/lower-thirds/lifecycle/lower-third-clock';
import { TEMPLATE_DESIGNS_29 } from '../../../src/shared/lower-thirds/templates/lower-third-template-data';
import {
  LEGACY_LOWER_THIRD_TEMPLATES,
  LOWER_THIRD_TEMPLATES,
} from '../../../src/shared/lower-thirds/templates/lower-third-templates';
import {
  type LightGrid,
  lightGrid,
  ninths,
  redSwings,
  redWatch,
  swings,
} from '../../../src/shared/stream/flash';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { dispatch } from '../helpers/seeing/hall-looks';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { decodePng } from '../helpers/seeing/png-decode';
import { engineState, goLive, holdClock, makeSlides, setMovement } from '../helpers/shows/placeholder-slides';
import { chosen, lightIn } from './flash';

/*
 * No drawn lower third flashes on the hall (WCAG 2.3.1): every one of LOWER_THIRD_DESIGNS_30, those with a story of
 * their own (group 'film') among them, as the gallery has it: coming, at rest, giving way to another name, going; over
 * black and over a bright slide. The hall's clock is held and one picture taken for each thirtieth of a second, so a
 * busy computer misses nothing.
 *
 *   - The frame, each quarter, and saturated red over the frame: at most 3 swings in any second (flash.ts).
 *   - Any ninth of the screen, its red too: at most 3 flashes in any second, WCAG's own limit. A flash is two swings.
 *
 * The list is the registry, in parts of its own: a design added there is judged here. UI29_FLASH_IDS and
 * UI29_FLASH_SLICE judge some of them. Each says its figures (FLASH ...).
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const FPS = 30;
const PART = 5;
/** One that moves on at rest is judged for the longest of its rounds, up to this long (ms). */
const REST_MS = 10_000;
const BEHIND = { black: '#000000', bright: '#ebebd7' } as const;
type Behind = keyof typeof BEHIND;

const designs = chosen(LOWER_THIRD_DESIGNS_30, (d) => d.id);
const parts = Array.from({ length: Math.ceil(designs.length / PART) }, (_, i) =>
  designs.slice(i * PART, (i + 1) * PART),
);

let app: ElectronApplication;
let win: Page;
let hall: Page;
let hallWindow: JSHandle<BrowserWindow>;
let slides: string;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  ({ app } = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_TEST_CLOCK_HOLD: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    },
    undefined,
    {},
    PLAIN_COLOURS,
  ));
  win = await operatorPage(app);
  await operatorReady(win);
  slides = await makeSlides(
    win,
    'Placeholder behind',
    Object.values(BEHIND).map((colour) => ({ background: colour, words: '.', wordsColor: colour })),
    { kind: 'cut', durationMs: 0 },
  );
  await setUpScreen(win, 'Main Hall', 0);
  hall = await outputPage(app);
  await outputReady(hall);
  await hall.emulateMedia({ reducedMotion: 'no-preference' });
  await setMovement(app, 'bold');
  await expect(hall.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
  // A hall of 960 x 540, drawn with every second pixel, as flash.ts reads it.
  hallWindow = (await app.browserWindow(hall)) as JSHandle<BrowserWindow>;
  await hallWindow.evaluate(async ({ webContents: { debugger: camera } }) => {
    camera.attach('1.3');
    await camera.sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 960,
      height: 540,
      deviceScaleFactor: 0.5,
      mobile: false,
    });
  });
  await hall.evaluate(() => {
    let held = NaN;
    (globalThis as PageGlobals).drashti.output.onTestClock((at) => (held = at ?? NaN));
    (globalThis as { drawnAt?: (moment: number) => Promise<void> }).drawnAt = (moment) =>
      new Promise((done) => {
        const look = () => {
          if (held !== moment) requestAnimationFrame(look);
          else requestAnimationFrame(() => requestAnimationFrame(() => done()));
        };
        look();
      });
  });
});
test.afterAll(async () => {
  await holdClock(app, null);
  await app.close();
});

/**
 * The hall's clock held at each of these moments, and its picture there. The app goes from one to the next by itself: on
 * a busy computer most of the time goes into the trips between it and the test.
 */
const picturesAt = (moments: readonly number[]): Promise<string[]> =>
  hallWindow.evaluate(async ({ webContents }, moments) => {
    const pictures: string[] = [];
    for (const moment of moments) {
      (globalThis as { drashtiTestHoldClock?: (at: number) => number }).drashtiTestHoldClock?.(moment);
      await webContents.executeJavaScript(`drawnAt(${String(moment)})`);
      const taken = (await webContents.debugger.sendCommand('Page.captureScreenshot', {
        format: 'png',
        optimizeForSpeed: true,
      })) as { data: string };
      pictures.push(taken.data);
    }
    return pictures;
  }, moments);

/** Each frame of one lower third's whole time on the hall: coming, at rest, giving way, going. */
async function framesOf(design: LowerThirdDesign30, behind: Behind): Promise<Record<string, LightGrid[]>> {
  const template = LOWER_THIRD_TEMPLATES.find(({ id }) => id === `lt30-${design.id}`);
  if (!template) throw new Error(`${design.id} is not in the gallery`);
  await holdClock(app, null);
  await goLive(win, slides, Object.keys(BEHIND).indexOf(behind));
  await expect(hall.locator('[data-layer="slide"] [data-slide]')).toHaveCount(1);
  await expect(hall.getByTestId('lower-third-layer')).toHaveCount(0);

  const watch = redWatch();
  const lightOf = (picture: string) => {
    const { width, height, rgba } = decodePng(Buffer.from(picture, 'base64'));
    expect([width, height]).toEqual([480, 270]);
    return lightGrid(rgba, width, height, undefined, undefined, watch);
  };
  const take = async (from: number, ms: number) => {
    const moments = Array.from({ length: Math.ceil((ms * FPS) / 1000) + 1 }, (_, i) =>
      Math.round(from + (i * 1000) / FPS),
    );
    const frames: LightGrid[] = [];
    // A second of them is read while the next is taken.
    for (let next = picturesAt(moments.splice(0, FPS)); ;) {
      const pictures = await next;
      if (pictures.length === 0) return frames;
      next = picturesAt(moments.splice(0, FPS));
      frames.push(...pictures.map(lightOf));
    }
  };
  const show = async (lines: string[]) => {
    const lowerThird = { ...template.input, lines, id: `placeholder-${design.id}-${lines.join(' ')}` };
    expect(await dispatch(win, { type: 'showLowerThird', lowerThird }), design.id).toMatchObject({
      ok: true,
    });
    const shownAt = (await engineState(win)).layers.lowerThird?.shownAt ?? 0;
    await picturesAt([shownAt]);
    return shownAt;
  };
  const its = hall.locator(`[data-lt30="${design.id}"]`);
  /** One made ready first by the graphics chip shows nothing until it is; without a chip it is a plain card. */
  const ready = async () => {
    await expect(its).toHaveCount(1);
    await expect(its).not.toHaveAttribute('data-film', 'waiting');
  };

  const before = (await picturesAt([Date.now()])).map(lightOf);
  const shownAt = await show(['Placeholder name', 'Placeholder role', '']);
  await ready();
  const coming = [...before, ...(await take(shownAt, design.inMs))];
  const round = await hall.evaluate(() =>
    Math.max(
      0,
      ...document.getAnimations().map(({ effect }) => {
        const { iterations, duration } = effect?.getComputedTiming() ?? {};
        return iterations === Infinity ? Number(duration) : 0;
      }),
    ),
  );
  const resting = await take(shownAt + design.inMs, round > 0 ? Math.min(round, REST_MS) : 200);
  const next = await show(['Placeholder other', 'Placeholder next', '']);
  await ready();
  await expect(its).toHaveAttribute('data-lt-template-phase', 'takeover');
  const changing = await take(next, lowerThirdFrame30(design, 'next', 0).durationMs + 200);
  await dispatch(win, { type: 'hideLowerThird' });
  const going = await take(
    (await engineState(win)).lowerThirdOff?.at ?? 0,
    lowerThirdFrame30(design, 'out', 0).durationMs,
  );
  await expect(hall.getByTestId('lower-third-layer')).toHaveCount(0);
  return { coming, resting, changing, going };
}

test('every lower third of the gallery is in the list of a flash check', () => {
  expect(LOWER_THIRD_TEMPLATES.map(({ id }) => id)).toEqual([
    ...LEGACY_LOWER_THIRD_TEMPLATES.map(({ id }) => id),
    ...TEMPLATE_DESIGNS_29.map(({ id }) => id),
    ...LOWER_THIRD_DESIGNS_30.map(({ id }) => `lt30-${id}`),
  ]);
});

for (const [i, part] of parts.entries())
  test(`drawn lower thirds, part ${String(i + 1)} of ${String(parts.length)} (${part[0]?.id ?? ''} to ${part.at(-1)?.id ?? ''}): none flashes, coming, at rest, giving way or going, over black and over a bright slide`, async () => {
    test.setTimeout(900_000);
    const all = [0, 1] as const;
    const halves = [
      [0, 0.5],
      [0.5, 1],
    ] as const;
    let judged = 0;
    const failures: string[] = [];
    for (const design of part)
      for (const behind of ['black', 'bright'] as const) {
        const phases = await framesOf(design, behind);
        const frames = Object.values(phases).flat();
        const light = lightIn(frames, 'light', all, all);
        const whole = swings(light, FPS).worst;
        const quarters = halves.flatMap((rows) =>
          halves.map((columns) => swings(lightIn(frames, 'light', columns, rows), FPS).worst),
        );
        const reds = lightIn(frames, 'red', all, all);
        const redsW3c = lightIn(frames, 'redW3c', all, all);
        const red = redSwings(
          reds.map((red, k) => ({ red, redW3c: redsW3c[k] ?? 0 })),
          FPS,
        );
        const ninth = ninths(frames, FPS);
        const line = `${design.id}, ${behind}, ${String(frames.length)} frames: swings a second: frame ${String(whole)}, quarters ${quarters.join(' ')}, red ${String(red)}, worst ninth ${String(ninth.light.worst)}, its red ${String(ninth.red.worst)}`;
        console.log(`FLASH ${line}`);
        expect(Math.max(...light) - Math.min(...light), `${line}: it was seen`).toBeGreaterThan(0.001);
        if (Math.max(whole, red, ...quarters) > 3 || Math.max(ninth.light.worst, ninth.red.worst) > 6)
          failures.push(
            `${line}; alone: ${Object.entries(phases)
              .map(([phase, its]) => `${phase} ${String(ninths(its, FPS).light.worst)}`)
              .join(', ')}`,
          );
        judged++;
      }
    expect(judged).toBe(part.length * 2);
    expect(failures).toEqual([]);
  });
