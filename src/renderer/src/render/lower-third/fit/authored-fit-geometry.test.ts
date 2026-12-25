import { expect, it } from 'vitest';
import {
  parseAuthoredMarkup30,
  type AuthoredMarkup30,
} from '../../../../../shared/lower-thirds/authored-markup';
import { buildAuthored30, type Piece30 } from './authored-geometry-30';
const names = [
  { n: 'Wide mww name', r: 'Role\nThird line', s: 'Third line', i: 'W' },
  { n: 'સ્વાગત પ્રવચન', r: 'Second role\nNext third', s: 'Next third', i: 'સ્વા' },
];
function draw(
  id: string,
  fitWidths: Record<string, number> = {},
  ph = 'rest',
  tileWidths?: readonly number[],
) {
  const lib = buildAuthored30({ acc: 'own', met: 'own', fitWidths, tileWidths }, names);
  for (const [list, render] of [
    [lib.more, lib.draw],
    [lib.fresh, lib.draw3],
    [lib.odd, lib.draw3],
  ] as const) {
    const found = list.find((e) => e[0] === id);
    if (found) return render(true, found[3], { ph, cur: 0, t: 0 });
  }
  throw new Error(`Missing${id}`);
}
function width(piece: Piece30) {
  return Number(/width:([\d.]+)cqw/.exec(piece.r)?.[1]);
}
it.each(['NW-19', 'NW-20', 'OB-07', 'RP-05'])(
  '%s rebuilds complete linked geometry when its plate grows',
  (id) => {
    const normal = draw(id),
      grown = draw(id, { [id]: 70 });
    expect(normal.some((p) => width(p) === 34 || width(p) === 37)).toBe(true);
    expect(grown.some((p) => width(p) === 70)).toBe(true);
    expect(
      grown.some((p) => p.faces.some((face) => Number(/width:([\d.]+)cqw/.exec(face.f)?.[1]) === 70)),
    ).toBe(true);
    const linked = grown.filter((piece) => piece.fit?.key === id);
    expect(linked.length).toBeGreaterThan(0);
    expect(linked.every((piece) => piece.fit?.width === 70)).toBe(true);
    expect(JSON.stringify(draw(id, {}))).toBe(JSON.stringify(normal));
    expect(JSON.stringify(grown)).not.toBe(JSON.stringify(normal));
  },
);
it.each([
  ['RP-01', 34],
  ['RP-02', 34],
  ['RP-03', 34],
  ['RP-04', 34],
  ['RP-05', 34],
  ['RP-06', 34],
  ['RP-07', 34],
  ['RP-08', 34],
  ['OB-02', 33],
  ['OB-04', 35],
  ['OB-15', 46],
])('%s widens its plate for a long name and leaves what stands beside it in its place', (id, drawnWidth) => {
  const left = (piece: Piece30) => Number(/left:([-\d.]+)cqw/.exec(piece.r)?.[1]);
  for (const ph of ['in', 'rest', 'next', 'out']) {
    const normal = draw(id, {}, ph),
      grown = draw(id, { [id]: 70 }, ph);
    expect(grown).toHaveLength(normal.length);
    const plates = normal.flatMap((piece, i) => {
      const long = grown[i];
      return long ? [[piece, long] as const] : [];
    });
    expect(plates.some(([a, b]) => width(a) === drawnWidth && width(b) === 70)).toBe(true);
    // the plate begins where it did, joined to its coin or its lamp; round things keep their size
    for (const [a, b] of plates)
      if (a.fit) expect(left(b)).toBe(left(a));
      else expect(width(b)).toBe(width(a));
  }
});
it('NW-02 keeps its five cubes cubes for a long name, their fronts in the plane they had', () => {
  const order = (piece: Piece30) => Number(/z-index:(\d+)/.exec(piece.o)?.[1]);
  expect(draw('NW-02', {}, 'next').map(order)).toEqual([0, 1, 2, 3, 4]);
  // Of two neighbours the one nearer the middle of the screen is in front: no side stands over a letter.
  expect(draw('NW-02', { 'NW-02': 70 }, 'next').map(order)).toEqual([0, 1, 2, 6, 5]);
  // The side that turns into the front has the front's gold lines all the way.
  const lined = (ph: string) =>
    draw('NW-02', {}, ph).map(({ faces }) =>
      faces.some(({ f }) => f.includes('rotateY(90deg)') && f.includes('box-shadow')),
    );
  expect(lined('next')).toEqual(Array(5).fill(true));
  expect(lined('rest')).toEqual(Array(5).fill(false));
  const [cube] = draw('NW-02', { 'NW-02': 70 }, 'next');
  const face = (turn: string) => cube?.faces.find(({ f }) => f.includes(turn))?.f ?? '';
  expect(cube && width(cube)).toBe(14);
  for (const turn of ['rotateY(90deg)', 'rotateY(-90deg)']) expect(face(turn)).toMatch(/width:14(\.0+)?cqw/);
  const [back = 0, front = 0] = [
    ...(cube?.faces.at(-1)?.f ?? '').matchAll(/translateZ\(([-\d.]+)cqw\)/g),
  ].map((m) => Number(m[1]));
  expect(back + front).toBeCloseTo(3.6);
  expect(cube?.r).toContain(`transform-origin:50% 50% ${String(back)}cqw`);
});
it('NW03 fits all shaped glyphs in one common current/next group with an inset viewport', () => {
  const art = JSON.stringify(draw('NW-03'));
  expect(art).toContain('data-lt-fit-group=');
  expect(art).toContain('NW-03-glyphs');
  expect(art).toContain('data-lt-fit-viewport');
  expect(art).toContain('padding:0 .04cqw');
  expect(art).toContain('data-lt-fit-tile=');
});
it('NW17 full-width slices retain one whole-word layout before cutting', () => {
  const art = JSON.stringify(draw('NW-17'));
  expect(art).toContain('width:calc(65% - .35cqw)');
  expect(art).toContain('width:calc(35% - .35cqw)');
});

// These markers must survive the trusted-markup parser to constrain real DOM fitting.
it.each(['NW-03', 'NW-17', 'NW-19', 'NW-20', 'OB-07'])(
  '%s preserves explicit fitting viewports through markup parsing',
  (id) => {
    const nodes = draw(id).flatMap((piece) => piece.faces.flatMap((face) => parseAuthoredMarkup30(face.t)));
    let viewports = 0;
    const visit = (node: AuthoredMarkup30) => {
      if (typeof node === 'string') return;
      if (Object.hasOwn(node.attributes, 'data-lt-fit-viewport')) viewports++;
      node.children.forEach(visit);
    };
    nodes.forEach(visit);
    expect(viewports).toBeGreaterThan(0);
  },
);
it('NW03 rests with only its real front glyphs while retaining the rear plate and animated rear glyphs', () => {
  const rear = (pieces: Piece30[]) =>
    pieces.flatMap((p) => p.faces).filter((face) => face.f.includes('rotateX(180deg)'));
  const resting = rear(draw('NW-03'));
  expect(resting.length).toBeGreaterThan(0);
  expect(resting.every((face) => !face.t && !face.t2 && !face.words.length)).toBe(true);
  expect(resting.every((face) => face.f.includes('background:'))).toBe(true);
  for (const phase of ['in', 'next', 'out']) {
    const animated = rear(draw('NW-03', {}, phase));
    expect(
      animated.some((face) => face.t.includes('NW-03-glyphs')),
      phase,
    ).toBe(true);
  }
});

it.each(['NW-02', 'NW-05'])('%s keeps turned-away rest surfaces without their unused words', (id) => {
  const turn = id === 'NW-02' ? 'rotateY(90deg)' : 'rotateY(180deg)';
  const resting = draw(id)
    .flatMap((piece) => piece.faces)
    .filter((face) => face.f.includes(turn));
  expect(resting.length).toBeGreaterThan(0);
  expect(resting.every((face) => !face.t && !face.t2)).toBe(true);
  expect(
    draw(id, {}, 'next')
      .flatMap((piece) => piece.faces)
      .some((face) => face.f.includes(turn) && face.t),
  ).toBe(true);
});

it('NW03 gives wide native clusters their measured tiles rather than shrinking every glyph to one tile', () => {
  const pieces = draw('NW-03', {}, 'rest', [5, 2, 8]);
  expect(pieces[1]?.r).toContain('width:4.94cqw');
  expect(pieces[2]?.r).toContain('left:10cqw');
  expect(pieces[2]?.r).toContain('width:1.94cqw');
  expect(pieces[3]?.r).toContain('left:12cqw');
  expect(pieces[3]?.r).toContain('width:7.94cqw');
});

it('NW-17 takes a side’s gold lines away with the name on it, so the top it turns into is plain, as at rest', () => {
  const lined = (ph: string) =>
    draw('NW-17', {}, ph).map(({ faces }) =>
      faces.map(({ f, t }) => f.includes('box-shadow') || t.includes('box-shadow')),
    );
  const [bottom, left, right, top, back, front] = [true, false, false, false, true, true];
  for (const ph of ['in', 'rest', 'next', 'out'])
    expect(lined(ph), ph).toEqual(Array(10).fill([bottom, left, right, top, back, front]));
  for (const { faces } of draw('NW-17', {}, 'next')) {
    expect(faces.at(-1)?.f).not.toContain('box-shadow');
    expect(faces.at(-1)?.t).toMatch(/^<div style="[^"]*opacity:0;animation:fadeOut [^"]*">.*box-shadow/s);
  }
});
