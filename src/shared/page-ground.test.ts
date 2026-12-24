import { expect, it } from 'vitest';
import type { Rect, SlideElement, TextElement } from './model';
import { groundUnder } from './page-ground';
import { changedBefore } from './page-picture';
import { groundSchema } from './slide-edit';

const words = (id: string, frame: Partial<Rect>, fontFamily = 'Noto Sans'): TextElement => ({
  id,
  kind: 'text',
  text: 'Placeholder words',
  lang: 'en',
  frame: { x: 100, y: 100, width: 200, height: 24, ...frame },
  style: {
    fontFamily,
    fontSize: 20,
    fontWeight: 400,
    color: '#000000',
    align: 'left',
    verticalAlign: 'top',
    lineHeight: 1,
    shadow: false,
  },
  ofPage: 'object',
});
const box = (id: string, frame: Rect, fill: string, more: Partial<SlideElement> = {}) =>
  ({
    id,
    kind: 'shape',
    shape: 'path',
    frame,
    fill,
    cornerRadius: 0,
    opacity: 1,
    path: {
      commands: [
        { op: 'M', x: 0, y: 0 },
        { op: 'L', x: 1, y: 0 },
        { op: 'L', x: 1, y: 1 },
        { op: 'L', x: 0, y: 1 },
        { op: 'L', x: 0, y: 0 },
        { op: 'Z' },
      ],
      fillRule: 'nonzero',
      lineCap: 'butt',
      lineJoin: 'miter',
    },
    ofPage: 'object',
    ...more,
  }) as SlideElement;
const place = (pieces: SlideElement[] | null) => pieces?.map(({ id, frame }) => ({ id, frame }));

it('is a piece of the paper under words that lie on it alone, as far as their ink can reach', () => {
  const own = words('own', {});
  const patch = groundUnder(own, [own], '#ffffff');
  expect(patch).toMatchObject([{ kind: 'shape', fill: '#ffffff', ofPage: 'patch' }]);
  const { frame } = patch?.[0] ?? own;
  expect(frame.x).toBeLessThan(100);
  expect(frame.x + frame.width).toBeGreaterThan(300);
  expect(frame.y).toBeLessThan(100 + 20 * 0.1);
  expect(frame.y + frame.height).toBeGreaterThan(100 + 20 * 1.2);
});

it('leaves the lines above and below their own letters', () => {
  const own = words('own', {});
  const patch = groundUnder(
    own,
    [words('above', { y: 76 }), own, words('below', { y: 124 }), words('beside', { x: 306 })],
    '#ffffff',
  );
  const { frame } = patch?.[0] ?? own;
  // The line above ends its long letters at 97.8, the one below begins its capitals at 127.
  expect(frame.y).toBeGreaterThan(97.8);
  expect(frame.y + frame.height).toBeLessThan(127);
  expect(frame.x + frame.width).toBeCloseTo(303, 1);
});

it('takes the box the words stand in, and nothing under it', () => {
  const own = words('own', {});
  const page = [
    box('page', { x: 0, y: 0, width: 600, height: 800 }, '#fff3d6'),
    box('band', { x: 50, y: 50, width: 400, height: 200 }, '#123456'),
    own,
  ];
  expect(groundUnder(own, page, '#ffffff')).toMatchObject([{ fill: '#123456' }]);
});

it('has no light line where stripes meet: what is under them is of their colour, not of the paper', () => {
  const own = words('own', {});
  const stripe = (id: string, x: number, width: number, fill: string) =>
    box(id, { x, y: 0, width, height: 800 }, fill);
  const page = box('page', { x: 0, y: 0, width: 600, height: 800 }, '#ffffff');
  const stripes = [
    stripe('a', 0, 140.3, '#301c40'),
    stripe('b', 140.3, 90, '#123b4f'),
    stripe('c', 230.3, 90, '#301c40'),
  ];
  const fills = (elements: SlideElement[]) =>
    groundUnder(own, [...elements, own], '#ffffff')?.map((each) => each.kind === 'shape' && each.fill);
  expect(fills(stripes)).toEqual(['#123b4f', '#301c40', '#123b4f', '#301c40']);
  expect(fills([page, ...stripes])).toEqual(['#123b4f', '#301c40', '#123b4f', '#301c40']);
  // With a gap between them the paper is seen there.
  expect(fills([page, ...stripes.slice(0, 2)])?.[0]).toBe('#ffffff');
});

it('cuts a shape that reaches only partly under the words, straight and round', () => {
  const own = words('own', {});
  const [paper, half] = groundUnder(
    own,
    [box('half', { x: 0, y: 0, width: 200, height: 800 }, '#123456'), own],
    '#ffffff',
  ) as SlideElement[];
  expect(paper).toMatchObject({ fill: '#ffffff' });
  expect(half).toMatchObject({ fill: '#123456', frame: { x: 95.4, width: 104.6 } });
  const round = box('round', { x: 0, y: 0, width: 200, height: 800 }, '#123456');
  if (round.kind !== 'shape' || !round.path) throw new Error('no path');
  round.path.commands = [
    { op: 'M', x: 0, y: 0 },
    { op: 'C', x1: 1, y1: 0, x2: 1, y2: 1, x: 0, y: 1 },
    { op: 'Z' },
  ];
  const bent = groundUnder(own, [round, own], '#ffffff')?.[1];
  // The curve reaches three quarters across, near the middle of its height; at the words it is less.
  expect((bent?.frame.x ?? 0) + (bent?.frame.width ?? 0)).toBeLessThan(150);
  expect((bent?.frame.x ?? 0) + (bent?.frame.width ?? 0)).toBeGreaterThan(97);
});

it('takes the same part of a picture, also of one turned with its page', () => {
  const own = words('own', {});
  const picture = {
    id: 'photo',
    kind: 'image',
    mediaId: 'placeholder',
    fit: 'stretch',
    frame: { x: 0, y: 0, width: 400, height: 200 },
    ofPage: 'object',
  } as SlideElement;
  const [, piece] = groundUnder(own, [picture, own], '#ffffff') ?? [];
  if (piece?.kind !== 'image' || !piece.crop) throw new Error('no piece');
  const paper = groundUnder(own, [own], '#ffffff')?.[0]?.frame ?? own.frame;
  expect(piece.frame).toEqual(paper);
  // Two over each other, as Chrome prints a white page under a dark band: each ends within the one over it, for
  // its edge would be a light frame there.
  const [under, white, band] = groundUnder(own, [picture, { ...picture, id: 'band' }, own], '#ffffff') ?? [];
  expect(band?.frame).toEqual(piece.frame);
  expect(white?.frame.x).toBeCloseTo(paper.x + 1.6, 3);
  expect(white?.frame.height).toBeCloseTo(paper.height - 3.2, 3);
  expect(under?.frame.x).toBeCloseTo(paper.x + 3.2, 3);
  expect(under?.frame.width).toBeCloseTo(paper.width - 6.4, 3);
  // Not one that is seen through: it would be darker there.
  const thin = groundUnder(own, [{ ...picture, opacity: 0.5 } as SlideElement, own], '#ffffff') ?? [];
  expect(thin.map(({ frame }) => frame)).toEqual([paper, paper]);
  expect(piece.crop.x * 400).toBeCloseTo(piece.frame.x, 6);
  expect(piece.crop.y * 200).toBeCloseTo(piece.frame.y, 6);
  expect(piece.crop.width * 400).toBeCloseTo(piece.frame.width, 6);
  const turned = groundUnder(own, [{ ...picture, rotation: 180 }, own], '#ffffff')?.[1];
  if (turned?.kind !== 'image' || !turned.crop) throw new Error('no piece');
  expect(turned.rotation).toBe(180);
  expect(place([turned])?.[0]?.frame).toEqual(piece.frame);
  expect(turned.crop.x * 400).toBeCloseTo(400 - piece.frame.x - piece.frame.width, 6);
});

it('is not told where other words lie over these, where something lies askew, or on no paper', () => {
  const own = words('own', {});
  expect(groundUnder(own, [own, words('twice', { x: 101 })], '#ffffff')).toBeNull();
  expect(groundUnder(own, [own, { ...words('askew', { y: 400 }), rotation: 12 }], '#ffffff')).toBeNull();
  expect(groundUnder(own, [own], null)).toBeNull();
});

const picture = {
  id: '00000000-0000-4000-8000-000000000001',
  kind: 'image',
  mediaId: '00000000-0000-4000-8000-000000000002',
  fit: 'stretch',
  frame: { x: 0, y: 0, width: 600, height: 800 },
  ofPage: 'picture',
} as SlideElement;
const faults = (pieces: SlideElement[] | null) =>
  groundSchema.safeParse([picture, ...(pieces ?? [])]).error?.issues ?? [];

/** A round ornament of many curves, as behind many a title. */
const ornament = (curves: number) => {
  const round = box('ornament', { x: 180, y: 90, width: 90, height: 60 }, '#ddccaa');
  if (round.kind !== 'shape' || !round.path) throw new Error('no path');
  const on = (at: number, far: number) => {
    const angle = (at / curves) * 2 * Math.PI;
    return { x: 0.5 + far * Math.cos(angle), y: 0.5 + far * Math.sin(angle) };
  };
  round.path.commands = [
    { op: 'M', x: 1, y: 0.5 },
    ...Array.from({ length: curves }, (_, i) => {
      const [bend, end] = [on(i + 0.5, 0.5), on(i + 1, i % 2 ? 0.5 : 0.35)];
      return { op: 'C' as const, x1: bend.x, y1: bend.y, x2: end.x, y2: end.y, ...end };
    }),
    { op: 'Z' },
  ];
  return round;
};

it.each([100, 300, 1000])('is one that can be saved over an ornament of %i curves', (curves) => {
  const own = words('own', {});
  const pieces = groundUnder(own, [ornament(curves), own], '#ffffff');
  expect(pieces).toHaveLength(2);
  expect(faults(pieces)).toEqual([]);
});

it('is one that can be saved where the words touch the edge of a picture, or its place is rounded', () => {
  const own = words('own', {});
  const photo = (frame: Rect) => ({ ...picture, frame, ofPage: 'object' }) as SlideElement;
  for (const frame of [
    { x: 0, y: 0, width: 97.4, height: 900 },
    { x: 97.0000006, y: 98.0000004, width: 206.0000003, height: 25.0000002 },
    { x: 96.99999, y: 0, width: 206.00001, height: 101.3 },
  ]) {
    const pieces = groundUnder(own, [photo(frame), own], '#ffffff');
    expect(pieces).toHaveLength(2);
    expect(faults(pieces)).toEqual([]);
  }
});

it('tells the words that were changed before from the band they stood on', () => {
  const band = box('band', { x: 0, y: 60, width: 420, height: 110 }, '#1a3380');
  const [heading, number] = [words('heading', {}), words('number', { x: 340, width: 16 })];
  const patch = groundUnder(heading, [band, heading, number], '#ffffff');
  expect(patch).toMatchObject([{ fill: '#1a3380' }]);
  const read = [band, heading, number];
  expect([...changedBefore(read, patch ?? [])]).toEqual([heading]);
  // So the next words changed on it have the band behind them, not the paper.
  expect(groundUnder(number, [band, number], '#ffffff')).toMatchObject([{ fill: '#1a3380' }]);
});
