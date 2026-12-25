import { describe, expect, it } from 'vitest';
import { DEFAULT_PIP_PLACE } from './pip';
import {
  allPipLayouts,
  BUILT_IN_PIP_LAYOUTS,
  builtInPipLayout,
  DEFAULT_PIP_LAYOUT_ID,
  duplicatePipLayout,
  findPipLayout,
  freshPipLayoutName,
  isBuiltInPipLayout,
  newPipLayout,
  PIP_SIDE_BY_SIDE,
  PIP_SLIDES_BIG,
  PIP_SPEAKER_BIG,
  pipBoxFromCanvas,
  pipBoxOnCanvas,
  pipBoxPixels,
  pipLayoutBoxes,
  pipLayoutIdOf,
  pipLayoutOfPlace,
  pipLayoutSchema,
  pipLayoutWithBox,
  pipLayoutWithFront,
  type PipLayout,
} from './pip-layouts';

/*
 * P10 (alpha.28): Picture in Picture's layouts. The owner: three built in (slides big + speaker small, side by side,
 * speaker big + slides small), plus "Edit layouts…" for his own, editable like the stage screen's layouts.
 */

const SCREEN = { width: 1920, height: 1080 };
const kinds = (l: PipLayout) => l.boxes.map((b) => b.kind);
const box = (l: PipLayout, kind: 'slides' | 'speaker') => {
  const b = l.boxes.find((x) => x.kind === kind);
  if (!b) throw new Error(`no ${kind} box`);
  return b;
};

describe('the built-in layouts', () => {
  it('are the three the owner named, in his order, Slides big first and chosen until he chooses another', () => {
    expect(BUILT_IN_PIP_LAYOUTS.map((l) => [l.id, l.name])).toEqual([
      [PIP_SLIDES_BIG, 'Slides big, speaker small'],
      [PIP_SIDE_BY_SIDE, 'Side by side'],
      [PIP_SPEAKER_BIG, 'Speaker big, slides small'],
    ]);
    expect(DEFAULT_PIP_LAYOUT_ID).toBe(PIP_SLIDES_BIG);
    for (const l of BUILT_IN_PIP_LAYOUTS) {
      expect(isBuiltInPipLayout(l.id)).toBe(true);
      expect(pipLayoutSchema.safeParse(l).success).toBe(true);
    }
    expect(isBuiltInPipLayout('mine')).toBe(false);
  });

  it('Slides big has the slides whole and the speaker over them where a new box goes', () => {
    const l = builtInPipLayout('slides-big');
    expect(kinds(l)).toEqual(['slides', 'speaker']);
    expect(box(l, 'slides')).toMatchObject({ x: 0, y: 0, width: 1, height: 1 });
    expect(l).toEqual(pipLayoutOfPlace(DEFAULT_PIP_PLACE));
    // Bottom right, Medium: a third of the width at 16:9, its margin 4% of the height each side.
    expect(pipBoxPixels(box(l, 'speaker'), SCREEN)).toEqual({ x: 1237, y: 677, width: 640, height: 360 });
  });

  it('Side by side has the slides at 16:9 on the left and the speaker on the right, apart and on the screen', () => {
    const l = builtInPipLayout('side-by-side');
    const s = pipBoxPixels(box(l, 'slides'), SCREEN);
    const p = pipBoxPixels(box(l, 'speaker'), SCREEN);
    expect(s.width / s.height).toBeCloseTo(16 / 9, 2);
    expect(s.x + s.width).toBeLessThan(p.x);
    expect(p.x + p.width).toBeLessThanOrEqual(SCREEN.width);
    expect(s.width).toBeGreaterThan(p.width);
  });

  it('Speaker big has the speaker whole, the slides small over it at 16:9 in the top right', () => {
    const l = builtInPipLayout('speaker-big');
    expect(kinds(l)).toEqual(['speaker', 'slides']);
    expect(box(l, 'speaker')).toMatchObject({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      border: false,
      rounded: false,
    });
    const s = pipBoxPixels(box(l, 'slides'), SCREEN);
    expect(s.width / s.height).toBeCloseTo(16 / 9, 2);
    expect(s.x + s.width).toBeGreaterThan(SCREEN.width * 0.95);
    expect(s.y).toBeLessThan(SCREEN.height * 0.05);
  });
});

describe('his own layouts beside them', () => {
  const mine: PipLayout = { ...newPipLayout('m1', 'Katha') };

  it('come after the built-ins, and are found by id', () => {
    expect(allPipLayouts([mine]).map((l) => l.id)).toEqual([
      PIP_SLIDES_BIG,
      PIP_SIDE_BY_SIDE,
      PIP_SPEAKER_BIG,
      'm1',
    ]);
    expect(findPipLayout('m1', [mine])).toEqual(mine);
    expect(findPipLayout(PIP_SPEAKER_BIG, [])?.name).toBe('Speaker big, slides small');
    expect(findPipLayout('gone', [mine])).toBeNull();
  });

  it('a new one starts as Side by side, under its own name and id', () => {
    const side = builtInPipLayout('side-by-side');
    expect(mine).toEqual({ ...side, id: 'm1', name: 'Katha' });
  });

  it('a duplicate takes a free name: "… copy", then "… copy 2"', () => {
    const side = builtInPipLayout('side-by-side');
    const one = duplicatePipLayout(side, 'd1', []);
    expect(one).toEqual({ ...side, id: 'd1', name: 'Side by side copy' });
    expect(duplicatePipLayout(side, 'd2', [one]).name).toBe('Side by side copy 2');
    expect(freshPipLayoutName('Katha', [mine])).toBe('Katha 2');
    expect(freshPipLayoutName('New layout', [mine])).toBe('New layout');
  });
});

describe('what a layout keeps (read whole and in bounds, never trusted)', () => {
  const good = newPipLayout('m1', 'Katha');
  const parse = (l: unknown) => pipLayoutSchema.safeParse(l).success;

  it('takes one slides box and one speaker box, no more and no fewer', () => {
    expect(parse(good)).toBe(true);
    expect(parse({ ...good, boxes: [good.boxes[0]] })).toBe(false);
    expect(parse({ ...good, boxes: [good.boxes[0], good.boxes[0]] })).toBe(false);
    expect(parse({ ...good, boxes: [...good.boxes, good.boxes[1]] })).toBe(false);
  });

  it('keeps every box wholly on the screen and no smaller than a twentieth of it each way', () => {
    const at = (b: object) => ({ ...good, boxes: [{ ...good.boxes[0], ...b }, good.boxes[1]] });
    expect(parse(at({ x: 0.5, width: 0.5 }))).toBe(true);
    expect(parse(at({ x: 0.6, width: 0.5 }))).toBe(false);
    expect(parse(at({ y: -0.1 }))).toBe(false);
    expect(parse(at({ width: 0.04 }))).toBe(false);
    expect(parse(at({ height: Number.NaN }))).toBe(false);
  });

  it('takes a #rrggbb background and a cleaned name of up to 60 letters', () => {
    expect(parse({ ...good, background: 'red' })).toBe(false);
    expect(parse({ ...good, name: '' })).toBe(false);
    expect(parse({ ...good, name: 'x'.repeat(61) })).toBe(false);
    expect(pipLayoutSchema.parse({ ...good, name: '  Katha  ' }).name).toBe('Katha');
  });
});

describe('the box up and its layout (the engine’s layoutId)', () => {
  it('is Slides big with none up, or with a box that carries no layout (the box as it always was)', () => {
    expect(pipLayoutIdOf(null)).toBe(PIP_SLIDES_BIG);
    expect(pipLayoutIdOf({})).toBe(PIP_SLIDES_BIG);
    expect(pipLayoutIdOf({ layout: builtInPipLayout('speaker-big') })).toBe(PIP_SPEAKER_BIG);
  });

  it('a swap gives each box the other’s place, border and corners, and puts the other in front', () => {
    const big = builtInPipLayout('speaker-big');
    const now = pipLayoutBoxes(big, false);
    const swapped = pipLayoutBoxes(big, true);
    expect(now.front).toBe('slides');
    expect(swapped.front).toBe('speaker');
    const place = ({ x, y, width, height, border, rounded }: typeof now.slides) => ({
      x,
      y,
      width,
      height,
      border,
      rounded,
    });
    expect(place(swapped.slides)).toEqual(place(now.speaker));
    expect(place(swapped.speaker)).toEqual(place(now.slides));
  });
});

describe('the editor’s changes', () => {
  const l = newPipLayout('m1', 'Katha');

  it('works on a 1920 × 1080 canvas and keeps fractions to four places', () => {
    const s = box(l, 'slides');
    expect(pipBoxFromCanvas(pipBoxOnCanvas(s))).toEqual({
      x: s.x,
      y: s.y,
      width: s.width,
      height: s.height,
    });
    expect(pipBoxFromCanvas({ x: 640, y: 360, width: 960, height: 540 })).toEqual({
      x: 0.3333,
      y: 0.3333,
      width: 0.5,
      height: 0.5,
    });
  });

  it('a moved or resized box stays wholly on the screen, no smaller than its smallest', () => {
    const moved = pipLayoutWithBox(l, 'speaker', { x: 0.9, y: -0.2, width: 0.3, height: 0.01 });
    expect(box(moved, 'speaker')).toMatchObject({ x: 0.7, y: 0, width: 0.3, height: 0.05 });
    expect(pipLayoutSchema.safeParse(moved).success).toBe(true);
    expect(box(moved, 'slides')).toEqual(box(l, 'slides'));
  });

  it('Bring to front puts a box over the other', () => {
    expect(kinds(pipLayoutWithFront(l, 'slides'))).toEqual(['speaker', 'slides']);
    expect(kinds(pipLayoutWithFront(l, 'speaker'))).toEqual(['slides', 'speaker']);
  });
});
