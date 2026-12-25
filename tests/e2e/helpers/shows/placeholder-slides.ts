import { type ElectronApplication, expect, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import type { Movement } from '../../../../src/shared/controls/looks';
import type { SlideElement, Transition } from '../../../../src/shared/slides/model';
import type { PageGlobals } from '../helpers';

/*
 * Placeholder slides for the audience screens' motion checks (Session 27): a presentation made through
 * the bridge, each slide with its own picture (the whole canvas), white or coloured shapes and words, and
 * the transition asked for. Generated pictures and placeholder words only.
 */

export interface PlaceholderSlide {
  /** A picture's media id, drawn over the whole canvas. */
  picture?: string;
  /** Rectangles, in canvas pixels, under the words. */
  shapes?: { x: number; y: number; width: number; height: number; fill: string }[];
  /** Placeholder words, in a box across the middle (left out: none). */
  words?: string;
  /** Their colour ("#rrggbb"), drawn flat: no shadow or outline (left out: the theme's look). */
  wordsColor?: string;
  /** The slide's own colour behind everything. */
  background?: string | null;
  /** A picture's media id it puts up as the background (behind the slide), as a background cue does. */
  backgroundCue?: string;
  /** Elements of its own, over the rest (what a prop put up in a test until Session 55 took props out). */
  elements?: SlideElement[];
}

/** A rectangle of a picture, in fractions of its size, and its colour ("r,g,b"). */
export interface Patch {
  x: number;
  y: number;
  width: number;
  height: number;
  rgb: string;
}

/** A picture of coloured rectangles, drawn in the page; the PNG lands in `file`. */
export async function drawPicture(
  page: Page,
  file: string,
  patches: Patch[],
  size = { width: 640, height: 360 },
): Promise<string> {
  const base64 = await page.evaluate(
    ({ patches, size }) => {
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no 2d context');
      for (const p of patches) {
        ctx.fillStyle = `rgb(${p.rgb})`;
        ctx.fillRect(p.x * size.width, p.y * size.height, p.width * size.width, p.height * size.height);
      }
      return canvas.toDataURL('image/png').split(',')[1] ?? '';
    },
    { patches, size },
  );
  writeFileSync(file, Buffer.from(base64, 'base64'));
  return file;
}

/** Two colours side by side. */
export const halves = (left: string, right: string): Patch[] => [
  { x: 0, y: 0, width: 0.5, height: 1, rgb: left },
  { x: 0.5, y: 0, width: 0.5, height: 1, rgb: right },
];

/** One colour all over. */
export const plain = (rgb: string): Patch[] => [{ x: 0, y: 0, width: 1, height: 1, rgb }];

/** A presentation of these slides, with `transition` for every slide; its id. */
export async function makeSlides(
  win: Page,
  name: string,
  slides: PlaceholderSlide[],
  transition: Transition,
): Promise<string> {
  return win.evaluate(
    async ({ name, slides, transition }) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.library.newFromWords(
        name,
        slides.map((_, i) => `Placeholder ${String(i + 1)}`).join('\n\n'),
      );
      if (!made.ok) throw new Error(made.message);
      const opened = await d.library.slidesForEdit(made.id);
      if (!opened.ok) throw new Error(opened.message);
      const { doc } = opened;
      const all = doc.groups.flatMap((g) => g.slides);
      if (all.length !== slides.length)
        throw new Error(`${String(all.length)} slides made, not ${String(slides.length)}`);
      const full = { x: 0, y: 0, width: doc.width, height: doc.height };
      all.forEach((slide, i) => {
        const want = slides[i] ?? {};
        const text = slide.elements.find((e) => e.kind === 'text');
        slide.background = want.background ?? null;
        if (want.backgroundCue)
          slide.cues = [
            {
              id: `placeholder-bg-${String(i)}`,
              kind: 'background',
              label: '',
              mediaId: want.backgroundCue,
              props: JSON.stringify({ media: 'image', fit: 'fill', loop: false }),
            },
          ];
        slide.elements = [
          ...(want.picture
            ? [
                {
                  id: `placeholder-picture-${String(i)}`,
                  kind: 'image' as const,
                  mediaId: want.picture,
                  frame: full,
                  fit: 'fill' as const,
                },
              ]
            : []),
          ...(want.shapes ?? []).map((s, j) => ({
            id: `placeholder-shape-${String(i)}-${String(j)}`,
            kind: 'shape' as const,
            shape: 'rectangle' as const,
            frame: { x: s.x, y: s.y, width: s.width, height: s.height },
            fill: s.fill,
            cornerRadius: 0,
            opacity: 1,
          })),
          ...(want.words !== undefined && text?.kind === 'text'
            ? [
                {
                  ...text,
                  text: want.words,
                  style: want.wordsColor
                    ? { ...text.style, color: want.wordsColor, shadow: false, outline: null }
                    : text.style,
                  runs: text.runs?.slice(0, 1).map((r) => ({
                    ...r,
                    text: want.words ?? '',
                    ...(want.wordsColor ? { color: want.wordsColor, shadow: false, outline: null } : {}),
                  })),
                },
              ]
            : []),
          ...(want.elements ?? []),
        ];
      });
      doc.transition = transition;
      const saved = await d.library.saveSlides(made.id, doc, opened.stamp);
      if (!saved.ok) throw new Error(saved.message);
      return made.id;
    },
    { name, slides, transition },
  );
}

/** Give every slide of a presentation another transition; or, with `slide`, that one alone. */
export async function setTransition(
  win: Page,
  id: string,
  transition: Transition,
  slide?: number,
): Promise<void> {
  await win.evaluate(
    async ({ id, transition, slide }) => {
      const d = (globalThis as PageGlobals).drashti;
      const opened = await d.library.slidesForEdit(id);
      if (!opened.ok) throw new Error(opened.message);
      const only = slide === undefined ? undefined : opened.doc.groups.flatMap((g) => g.slides)[slide];
      (only ?? opened.doc).transition = transition;
      const saved = await d.library.saveSlides(id, opened.doc, opened.stamp);
      if (!saved.ok) throw new Error(saved.message);
    },
    { id, transition, slide },
  );
}

/** Put a presentation's slide up, as Next would. */
export const goLive = (win: Page, presentationId: string, slideIndex: number) =>
  win.evaluate(
    ({ presentationId, slideIndex }) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'goLive', presentationId, slideIndex }),
    { presentationId, slideIndex },
  );

/** The engine's state now. */
export const engineState = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

/**
 * Waits until the change that is on is over by the engine's own clock. A held clock (holdClock) is the screens' alone,
 * so a press that follows at once is, to the engine, one in the middle of another, and some changes are then a Fade
 * (shared/slides/transition-registry.ts asPressed).
 */
export async function changeOver(win: Page): Promise<void> {
  const on = (await engineState(win)).layers.slide;
  const end = (on?.shownAt ?? 0) + (on?.transition?.durationMs ?? 0);
  await expect.poll(() => Date.now() > end, { intervals: [50] }).toBe(true);
}

/**
 * Tests only: every screen group moves Calm or Bold (Session 55: Movement went with Looks, every group is Calm; the
 * performance check's Bold transitions, and the specs that draw them, ask through this). Wait for an output's
 * data-movement before drawing.
 */
export const setMovement = (app: ElectronApplication, movement: Movement) =>
  app.evaluate((_e, movement) => {
    (globalThis as { drashtiTestMovement?: (movement: Movement) => void }).drashtiTestMovement?.(movement);
  }, movement);

/** Tests only (DRASHTI_TEST_CLOCK_HOLD=1): every output's clock, and the stream's, held at `at`, or let go (null). */
export const holdClock = (app: ElectronApplication, at: number | null) =>
  app.evaluate(
    (_e, at) =>
      (globalThis as { drashtiTestHoldClock?: (at: number | null) => number }).drashtiTestHoldClock?.(at) ??
      0,
    at,
  );
