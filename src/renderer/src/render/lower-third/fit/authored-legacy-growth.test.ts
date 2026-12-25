import { expect, it } from 'vitest';
import {
  parseAuthoredMarkup30,
  type AuthoredMarkup30,
} from '../../../../../shared/lower-thirds/authored-markup';
import { buildAuthored30 } from './authored-geometry-30';

const make = (fitWidths: Readonly<Record<string, number>> = {}, role = 'Supplied role', third = '') =>
  buildAuthored30({ acc: 'own', met: 'own', fitWidths }, [
    { n: 'Width Person', r: role, s: third, i: 'WP' },
    { n: 'Next Person', r: role, s: third, i: 'NP' },
  ]);
const pieces = (lib: ReturnType<typeof make>, id: string) => {
  const entry = Object.values(lib.off)
    .flat()
    .find((design) => design[0] === id);
  if (!entry) throw new Error(`Missing authored ${id}`);
  return entry[3];
};
const textNodes = (markup: string): string[] => {
  const texts: string[] = [];
  const visit = (node: AuthoredMarkup30) => {
    if (typeof node === 'string') texts.push(node);
    else node.children.forEach(visit);
  };
  parseAuthoredMarkup30(markup).forEach(visit);
  return texts;
};
const hasName = (face: { t: string; words: { t: string }[] }) =>
  textNodes(face.t).includes('Width Person') || face.words.map((word) => word.t).join('') === 'Width Person';
const main = (lib: ReturnType<typeof make>, id: string) => {
  const piece = pieces(lib, id).find((part) => part.faces.some(hasName));
  if (!piece) throw new Error(`Missing native name plate ${id}`);
  return piece;
};

it('grows legacy native fronts and their complete backing before font fitting, within the safe edge', () => {
  for (const [id, base, maximum] of [
    ['ST-07', 40, 90],
    ['ST-11', 42, 90],
    ['PR-06', 36, 90],
    ['PR-12', 46, 90],
    ['MX-03', 36, 90],
    ['MX-06', 34, 83],
    ['MX-08', 42, 70],
    ['MX-11', 28, 73.6],
  ] as const) {
    const key = `${id}-main`;
    const original = main(make(), id);
    expect(original.r, id).toContain(`width:${base}cqw`);
    const grown = main(make({ [key]: 70 }), id);
    expect(grown.r, id).toContain('width:70cqw');
    expect(grown, id).toMatchObject({ fit: { key, width: 70, max: maximum } });
    const face = grown.faces.find(hasName);
    expect(face?.f, id).toMatch(/width:70(?:\.000)?cqw/u);
    expect(main(make({ [key]: 1000 }), id).r, id).toContain(`width:${maximum}cqw`);
  }
});

it('moves companion clock, doors and quote with the grown native drawing', () => {
  const clock = pieces(make({ 'MX-08-main': 70 }), 'MX-08').find((piece) =>
    piece.faces.some((face) => /^\d{1,2}:\d{2}$/u.test(face.t)),
  );
  expect(clock?.r).toContain('left:75cqw');
  const doors = pieces(make({ 'MX-03-main': 70 }), 'MX-03');
  expect(doors.some((piece) => piece.r.includes('left:5cqw') && piece.r.includes('width:35cqw'))).toBe(true);
  expect(doors.some((piece) => piece.r.includes('left:40cqw') && piece.r.includes('width:35cqw'))).toBe(true);
  const quote = pieces(make({ 'PR-12-main': 70 }), 'PR-12').find((piece) =>
    piece.faces.some((face) => face.t === '“'),
  );
  expect(main(make({ 'PR-12-main': 70 }), 'PR-12').r).toContain('left:15cqw');
  expect(quote?.r).toContain('left:12.2cqw');
});

it('keeps full-width designs bounded and reserves the actual ornament-free text viewport', () => {
  for (const id of ['ST-09', 'PR-11', 'MX-10', 'MX-12'])
    expect(main(make({ [`${id}-main`]: 1000 }), id), id).toMatchObject({
      fit: { key: `${id}-main`, width: 100, max: 100 },
    });
  expect(main(make(), 'MX-06').faces.some((face) => face.f.includes('padding-left:8cqw'))).toBe(true);
  expect(
    main(make(), 'MX-10').faces.some((face) => face.f.includes('padding:.65cqw 5cqw .65cqw 21cqw')),
  ).toBe(true);
  expect(
    main(make({}, 'Supplied role', 'Third label'), 'PR-06').faces.some((face) =>
      face.f.includes('padding:4cqw 2.8cqw 1.6cqw'),
    ),
  ).toBe(true);
});

it('gives supplied multi-line roles a real height without appending invented words', () => {
  const role = 'Supplied role\nSupplied third';
  const duet = main(make({}, role), 'MX-11');
  expect(duet.r).toContain('height:8.2cqw');
  const roleStrip = pieces(make({}, role), 'MX-02')[0];
  expect(roleStrip?.r).toContain('height:4cqw');
  const floatingRole = pieces(make({}, role), 'MX-12').find((piece) =>
    piece.faces.some((face) => face.t === role),
  );
  expect(floatingRole?.r).toContain('height:4cqw');
  expect(JSON.stringify(duet)).toContain('Supplied third');
});

it('grows a third-line label cube and reserves its complete width before the adjacent name', () => {
  for (const [id, origin, gap] of [
    ['PR-11', 5, 3],
    ['MX-10', 4, 2.5],
  ] as const) {
    const lib = make({ [`${id}-label`]: 25 }, 'Supplied role', 'Exact third');
    const cube = pieces(lib, id).find((piece) => piece.faces.some((face) => face.t === 'Exact third'));
    expect(cube).toMatchObject({ fit: { key: `${id}-label`, width: 25, max: 30 } });
    expect(cube?.r).toContain('width:25cqw');
    expect(
      main(lib, id).faces.some((face) =>
        face.f.includes(
          `padding:${id === 'MX-10' ? '.65cqw' : '0'} 5cqw ${id === 'MX-10' ? '.65cqw' : '0'} ${origin + 25 + gap}cqw`,
        ),
      ),
    ).toBe(true);
  }
});

it('keeps the MX02 supplied third in a distinct readable strip row at rest', () => {
  const faces = pieces(make({}, 'Exact second', 'Exact third'), 'MX-02').flatMap((piece) => piece.faces);
  const strip = faces.find((face) => face.t === 'Exact second' && face.t2 === 'Exact third');
  expect(strip).toBeDefined();
  expect(strip?.f).not.toMatch(/rotate[XY]\(/u);
  expect(faces.filter((face) => face.t === 'Exact third')).toHaveLength(0);
  expect(pieces(make({}, 'Exact second', 'Exact third'), 'MX-02')[0]?.r).toContain('height:4.4cqw');
});

it('keeps MX01 cube and MX05 deck aligned as their real name plates grow', () => {
  const royal = pieces(make({ 'MX-01-main': 70 }), 'MX-01');
  expect(main(make({ 'MX-01-main': 70 }), 'MX-01')).toMatchObject({
    fit: { key: 'MX-01-main', width: 70, max: 74.6 },
  });
  expect(royal.some((piece) => piece.r.includes('width:66cqw'))).toBe(true);
  expect(royal.some((piece) => piece.r.includes('left:85.6cqw') && piece.r.includes('width:4.8cqw'))).toBe(
    true,
  );
  const deck = pieces(make({ 'MX-05-main': 70 }), 'MX-05');
  expect(deck.filter((piece) => piece.r.includes('width:70cqw'))).toHaveLength(3);
  expect(main(make({ 'MX-05-main': 1000 }), 'MX-05')).toMatchObject({ fit: { width: 87, max: 87 } });
});
