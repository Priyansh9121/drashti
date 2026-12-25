import type { Locator, Page, PageScreenshotOptions } from '@playwright/test';
import { test } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { qrPath, qrPlan } from '../../../../src/shared/slides/qr-picture';
import { DEFAULT_DARK } from '../seeing/approved-appearance-axis';
import type { PageGlobals } from '../helpers';
import { importAndGetIds, letTimePass, operatorReady } from '../helpers';
import { setUpPlaceholderShow, WELCOME } from './placeholder-show';
import { makeScene } from './scenery';

/*
 * What the specs that take the guides' pictures share (screenshots.spec.ts and screenshots-pdf.spec.ts): where the
 * pictures go, how one is taken, and slides with something to see on them.
 */

// Hidden and muted windows draw as real ones do, so nothing here needs whoever is at the computer (alpha.31).
// Two switches: another folder for a try (DRASHTI_SCREENSHOTS_TO), and only the pictures named, with commas
// (DRASHTI_SCREENSHOTS_ONLY).
export const folder =
  process.env['DRASHTI_SCREENSHOTS_TO'] ?? join(__dirname, '..', '..', '..', '..', 'docs', 'screenshots');
export const only = process.env['DRASHTI_SCREENSHOTS_ONLY']?.split(',');
const notAsked = (name: string) => only !== undefined && !only.includes(name);

/** The version of the Drashti in the pictures, and the one before it (a node or a computer not yet updated). */
export const VERSION = (
  JSON.parse(readFileSync(join(process.env['DRASHTI_E2E_APP_DIR'] ?? '.', 'package.json'), 'utf8')) as {
    version: string;
  }
).version;
export const VERSION_BEFORE = VERSION.replace(/\d+$/u, (n) => String(Number(n) - 1));

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One picture: the whole page, or what `boxOf` measures with `room` round it, once everything has settled. */
async function take(
  page: Page,
  name: string,
  boxOf: () => Promise<Box | null>,
  room: number,
  how: PageScreenshotOptions = {},
) {
  if (notAsked(name)) return;
  mkdirSync(folder, { recursive: true });
  await letTimePass(page, 700, 'the docs’ picture: thumbnails and still frames settle');
  const box = await boxOf();
  if (box) {
    const [width, height] = await page.evaluate(() => [innerWidth, innerHeight] as const);
    const [x, y] = [Math.max(0, box.x - room), Math.max(0, box.y - room)];
    how.clip = {
      x,
      y,
      width: Math.min(width, box.x + box.width + room) - x,
      height: Math.min(height, box.y + box.height + room) - y,
    };
  }
  await page.screenshot({
    path: join(folder, `${name}.png`),
    scale: 'css',
    // Settled (Session 26g): anything still arriving is shown in its place.
    animations: 'disabled',
    ...how,
  });
}

/**
 * A picture of the page, or of the dialog open on it with a little of the window round it: its words are larger beside
 * the guide's own, and the file is half the size. `whole` takes all of a page that scrolls;
 * `held` takes what moves where it is now, held there by the screens' clock (a ticker's words: with its animation
 * stopped for the picture, they go back to before they came in, and the band is empty, Session 55).
 */
export async function shot(page: Page, name: string, whole = false, held = false) {
  const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog')).last();
  await take(
    page,
    name,
    async () => (!whole && (await dialog.isVisible()) ? dialog.boundingBox() : null),
    24,
    { fullPage: whole, animations: held ? 'allow' : 'disabled' },
  );
}

/** A picture of part of the page: the box around these parts (Session 25's close-ups for the guides). */
export async function part(page: Page, name: string, parts: Locator[], room = 0) {
  await take(
    page,
    name,
    async () => {
      const boxes = (await Promise.all(parts.map((p) => p.boundingBox()))).filter((b) => b !== null);
      const [x, y] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
      return {
        x,
        y,
        width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
        height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
      };
    },
    room,
  );
}

/**
 * A pairing code made up in its own boxes, 123456, and its QR code one of the word Placeholder, which opens nothing: no
 * code that ever worked is in a picture.
 */
export async function madeUp(code: Locator, qr?: Locator) {
  await code.evaluate((el) => {
    for (const [i, cell] of (el.closest('[data-code-row]') ?? el)
      .querySelectorAll('[data-code-cell]')
      .entries())
      cell.setAttribute('data-letter', String(i + 1));
  });
  const plan = qrPlan('Placeholder', false);
  if (!plan) throw new Error('No QR code of the word Placeholder');
  await qr?.evaluate(
    (svg, { across, dark }) => {
      svg.setAttribute('viewBox', `0 0 ${across} ${across}`);
      svg.querySelector('path')?.setAttribute('d', dark);
    },
    { across: String(plan.size + 2 * plan.border), dark: qrPath(plan) },
  );
}

/** A folder or a key that must not be kept, said as a mandir's own would be, and kept so if the page draws anew. */
export const says = (place: Locator, words: string) =>
  place.evaluate((el, said) => {
    if (!(el instanceof HTMLInputElement)) {
      el.textContent = said;
      return;
    }
    el.value = said;
    Object.defineProperty(el, 'value', { get: () => said, set: () => undefined });
  }, words);

// The guides' pictures are in the first dark colour, Pearl Night, whatever the computer taking them is set to: every
// Drashti these files start begins in it (a test switch, ignored when packaged). Its outputs are windows of their own
// (Session 45): no picture is taken while an output covers a display, as a full-screen one would on the computer
// taking them (the operator window's display, or a real second one). Set only while a file's tests run:
// loading the file to list its tests, as every run does, must change nothing, and the worker goes on to the
// other files (where it would hide the appearance a test chose).
//
// Two more, for what the pictures show (Session 55): a new library has the sample kirtan without the tests' Language
// test slides, which Part 1 took out of Drashti (DRASHTI_TEST_NO_TEST_SLIDES); and the Phones panel shows this computer
// at a placeholder address and name, http://192.168.1.20:<port> and http://placeholder-mac.local:<port>, never the
// real ones of the computer taking them (DRASHTI_TEST_NETWORK_SHOWN).
const PICTURES_ENV: Record<string, string> = {
  DRASHTI_TEST_APPEARANCE: DEFAULT_DARK.id,
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_TEST_NO_TEST_SLIDES: '1',
  DRASHTI_TEST_NETWORK_SHOWN: '192.168.1.20 placeholder-mac',
};
/** Called at the top of a file of pictures: taken on request only, in the pictures' own colour and size. */
export function takesPictures(): void {
  test.skip(!process.env['DRASHTI_SCREENSHOTS'], 'set DRASHTI_SCREENSHOTS=1 to take the screenshots');
  const before = Object.fromEntries(Object.keys(PICTURES_ENV).map((k) => [k, process.env[k]]));
  test.beforeAll(() => {
    Object.assign(process.env, PICTURES_ENV);
  });
  test.afterAll(() => {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) Reflect.deleteProperty(process.env, k);
      else process.env[k] = v;
    }
  });
}

/**
 * The library's slides of words as a hall would have them (alpha.31): a drawn picture behind, the words half as large
 * again so that they read in a thumbnail, in Gujarati and English alone. Before, black slides with small words said
 * nothing in a guide's picture. `plain` leaves the ground empty, for a camera to show behind the words.
 */
export async function dressed(win: Page, plain = false): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-scenes-'));
  const [welcome = '', other = '', sample = ''] = await importAndGetIds(win, [
    makeScene(join(dir, 'Placeholder sunrise.png'), 'sunrise'),
    makeScene(join(dir, 'Placeholder evening.png'), 'evening'),
    makeScene(join(dir, 'Placeholder lamps.png'), 'lamps'),
  ]);
  const behind: Record<string, string> = { [WELCOME]: welcome, '': other, Sample: sample };
  await win.evaluate(
    async ({ behind, larger, plain }) => {
      const { library } = (globalThis as PageGlobals).drashti;
      for (const { id, name } of await library.listPresentations()) {
        const opened = await library.slidesForEdit(id);
        if (!opened.ok) throw new Error(opened.message);
        const slides = opened.doc.groups.flatMap((g) => g.slides);
        if (slides.some((s) => s.deck !== undefined || s.elements.some((e) => e.kind !== 'text' || e.ofPage)))
          continue;
        const mediaId = behind[name] ?? behind[name.startsWith('Sample') ? 'Sample' : ''] ?? '';
        for (const slide of slides) {
          if (!plain) slide.design = { ...slide.design, backdrop: { kind: 'picture', mediaId, fit: 'fill' } };
          for (const e of slide.elements) {
            if (e.kind !== 'text') continue;
            e.runs = (e.runs ?? [{ text: e.text, lang: e.lang }])
              .filter((r) => r.lang !== 'hi' || !name.startsWith('Sample'))
              .map((r) => ({
                ...r,
                ...(r.lang === 'hi' ? { text: 'નમૂના પહેલી કડી', lang: 'gu' as const } : {}),
                ...(r.size ? { size: Math.round(r.size * larger) } : {}),
              }));
            e.text = e.runs.map((r) => r.text).join('');
            e.style = { ...e.style, fontSize: Math.round(e.style.fontSize * larger) };
            e.frame = { x: 80, y: 80, width: opened.doc.width - 160, height: opened.doc.height - 160 };
          }
        }
        const saved = await library.saveSlides(id, opened.doc, opened.stamp);
        if (!saved.ok) throw new Error(saved.message);
      }
    },
    { behind, larger: 1.5, plain },
  );
  // The window starts anew: no line at the left column's foot offers to undo what was dressed here.
  await win.reload();
  await operatorReady(win);
}

/** The placeholder sabha (placeholder-show.ts) with drawn pictures and its slides dressed. */
export async function placeholderShow(win: Page, options: { video?: boolean; plain?: boolean } = {}) {
  const show = await setUpPlaceholderShow(win, { ...options, scenes: true });
  await dressed(win, options.plain);
  return show;
}
