import { expect, it } from 'vitest';
import type { Rect, SlideElement, TextElement } from './model';
import { groundUnder } from './page-ground';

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

it('cuts a shape that reaches only partly under the words, straight and round', () => {
  const own = words('own', {});
  const [paper, half] = groundUnder(
    own,
    [box('half', { x: 0, y: 0, width: 200, height: 800 }, '#123456'), own],
    '#ffffff',
  ) as SlideElement[];
  expect(paper).toMatchObject({ fill: '#ffffff' });
  expect(half).toMatchObject({ fill: '#123456', frame: { x: 97, width: 103 } });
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
