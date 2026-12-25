import { describe, expect, it } from 'vitest';
import { slideElementSchema } from '../../../../shared/slides/model-schema';
import type { EditSlide, SlideLook } from '../../../../shared/decks/slide-edit';
import { nativePathData } from '../../../../shared/slides/shape-path';
import { newSlide } from '../ops';
import { pdfMark, pdfWords } from './pdf-marks';

describe('native page marks from actual pointer samples', () => {
  it('retains a non-collinear middle point and normalized shape geometry through schema and resize', () => {
    const mark = pdfMark(
      'draw',
      [
        { x: 20, y: 20 },
        { x: 60, y: 100 },
        { x: 120, y: 30 },
      ],
      'generated-stroke',
    );
    expect(mark).toMatchObject({
      frame: { x: 20, y: 20, width: 100, height: 80 },
      shape: 'path',
      fill: null,
      outline: { color: '#1763c0', width: 3 },
      opacity: 1,
    });
    if (!mark?.path) throw new Error('Generated stroke did not contain a native path.');
    expect(mark).toMatchObject({ pdfMark: { tool: 'draw' } });
    expect(mark.path.commands).toEqual([
      { op: 'M', x: 0, y: 0 },
      { op: 'L', x: 0.4, y: 1 },
      { op: 'L', x: 1, y: 0.125 },
    ]);
    expect(slideElementSchema.parse(mark)).toEqual(mark);
    expect(nativePathData(mark.path, 200, 160)).toBe('M0 0 L80 160 L200 20');
  });

  it('keeps horizontal and vertical strokes editable without infinite normalized points', () => {
    for (const points of [
      [
        { x: 10, y: 20 },
        { x: 90, y: 20 },
      ],
      [
        { x: 10, y: 20 },
        { x: 10, y: 90 },
      ],
    ]) {
      const mark = pdfMark('draw', points, 'generated-thin-stroke');
      expect(slideElementSchema.safeParse(mark).success).toBe(true);
      expect(mark?.frame.width).toBeGreaterThan(0);
      expect(mark?.frame.height).toBeGreaterThan(0);
    }
  });

  it('uses an editable translucent highlight and a distinct opaque visual cover', () => {
    const points = [
      { x: 90, y: 80 },
      { x: 10, y: 20 },
    ];
    const highlight = pdfMark('highlight', points, 'generated-highlight');
    const cover = pdfMark('cover', points, 'generated-cover');
    expect(highlight).toMatchObject({
      shape: 'path',
      frame: { x: 10, y: 20, width: 80, height: 60 },
      opacity: 0.32,
    });
    expect(cover).toMatchObject({
      shape: 'rectangle',
      frame: { x: 10, y: 20, width: 80, height: 60 },
      fill: '#000000',
      opacity: 1,
    });
    expect(slideElementSchema.safeParse(highlight).success).toBe(true);
    expect(slideElementSchema.safeParse(cover).success).toBe(true);
  });

  it('places region underline at the bottom and strike through the middle with native lines', () => {
    const points = [
      { x: 10, y: 20 },
      { x: 90, y: 60 },
    ];
    expect(pdfMark('underline', points, 'underline')?.path?.commands).toEqual([
      { op: 'M', x: 0, y: 1 },
      { op: 'L', x: 1, y: 1 },
    ]);
    expect(pdfMark('strike', points, 'strike')?.path?.commands).toEqual([
      { op: 'M', x: 0, y: 0.5 },
      { op: 'L', x: 1, y: 0.5 },
    ]);
  });

  it('creates no object for clicks, empty regions, invalid coordinates or an unbounded path', () => {
    expect(pdfMark('draw', [{ x: 1, y: 1 }], 'click')).toBeNull();
    expect(
      pdfMark(
        'draw',
        [
          { x: 1, y: 1 },
          { x: 1, y: 1 },
        ],
        'stationary',
      ),
    ).toBeNull();
    expect(
      pdfMark(
        'highlight',
        [
          { x: 1, y: 1 },
          { x: 20, y: 1 },
        ],
        'flat-highlight',
      ),
    ).toBeNull();
    expect(
      pdfMark(
        'cover',
        [
          { x: 1, y: 1 },
          { x: 1, y: 20 },
        ],
        'flat-cover',
      ),
    ).toBeNull();
    expect(
      pdfMark(
        'draw',
        [
          { x: Number.NaN, y: 1 },
          { x: 20, y: 20 },
        ],
        'invalid',
      ),
    ).toBeNull();
    expect(
      pdfMark(
        'draw',
        Array.from({ length: 4097 }, (_, x) => ({ x, y: x % 2 })),
        'oversized',
      ),
    ).toBeNull();
  });

  it('puts a ring round what was dragged across, its corners too, as a drawn line every hall already knows', () => {
    const word = { x: 100, y: 200, right: 180, bottom: 220 };
    const ring = pdfMark(
      'circle',
      [
        { x: word.right, y: word.bottom },
        { x: word.x, y: word.y },
      ],
      'ring',
    );
    if (!ring) throw new Error('No ring.');
    expect(slideElementSchema.parse(ring)).toEqual(ring);
    expect(ring.pdfMark).toEqual({ tool: 'draw' });
    const { x, y, width, height } = ring.frame;
    // How far a corner is from the middle, where 1 is the ring itself.
    for (const [cx, cy] of [
      [word.x, word.y],
      [word.right, word.bottom],
    ] as const)
      expect(
        Math.hypot((cx - x - width / 2) / (width / 2), (cy - y - height / 2) / (height / 2)),
      ).toBeCloseTo(1);
    expect(
      pdfMark(
        'circle',
        [
          { x: 1, y: 1 },
          { x: 9, y: 1 },
        ],
        'flat',
      ),
    ).toBeNull();
  });
});

// White words with a shadow, as a theme gives slides.
const LOOK: SlideLook = {
  langs: {},
  background: null,
  frame: { x: 20, y: 20, width: 120, height: 80 },
  style: {
    fontFamily: null,
    fontSize: 90,
    fontWeight: 700,
    color: '#ffffff',
    align: 'center',
    verticalAlign: 'middle',
    lineHeight: 1.2,
    shadow: true,
  },
};

describe('words written on a page', () => {
  const page = { width: 595, height: 842 };
  const slide = (...elements: EditSlide['elements']): EditSlide => ({ ...newSlide(null), elements });
  it('are dark on white paper and white on a dark part, as big as the words there', () => {
    const paper = pdfWords(slide(), page, { x: 100, y: 100 }, LOOK);
    expect(paper.style.color).toBe('#111111');
    const cover = pdfMark(
      'cover',
      [
        { x: 0, y: 0 },
        { x: 300, y: 300 },
      ],
      'dark',
    );
    if (!cover) throw new Error('No cover.');
    expect(pdfWords(slide(cover), page, { x: 100, y: 100 }, LOOK).style.color).toBe('#ffffff');
    expect(pdfWords(slide(cover), page, { x: 400, y: 100 }, LOOK).style.color).toBe('#111111');
    const words = { ...paper, id: 'w', text: 'Generated words', style: { ...paper.style, fontSize: 12.5 } };
    expect(pdfWords(slide(words), { width: 595, height: 500 }, { x: 0, y: 0 }, LOOK).style.fontSize).toBe(
      12.5,
    );
  });
});
