import { expect, it } from 'vitest';
import { buildAuthored30 } from './authored-geometry-30';
const make = (fitWidths: Record<string, number> = {}, third = '') =>
  buildAuthored30({ acc: 'own', met: 'own', fitWidths }, [
    { n: 'Full supplied name', r: 'Supplied role', s: third, i: 'FS' },
    { n: 'Next person', r: 'Next role', s: third, i: 'NP' },
  ]);
const pieces = (id: string, fitWidths: Record<string, number> = {}, third = '') => {
  const entry = make(fitWidths, third).off['pro']?.find((design) => design[0] === id);
  if (!entry) throw new Error(`Missing ${id}`);
  return entry[3];
};
it('grows the narrow PR fronts before fitting, with coordinated surfaces and safe bounds', () => {
  for (const [id, base, maximum] of [
    ['PR-01', 30, 81.6],
    ['PR-02', 30, 81],
    ['PR-03', 30, 85.6],
    ['PR-05', 34, 90],
    ['PR-09', 30, 80.4],
  ] as const) {
    expect(pieces(id)[0]?.r).toContain(`width:${base}cqw`);
    const grown = pieces(id, { [`${id}-main`]: 70 });
    expect(grown[0]).toMatchObject({ fit: { key: `${id}-main`, width: 70, max: maximum } });
    expect(grown[0]?.r).toContain('width:70cqw');
    expect(grown[0]?.faces.find((face) => face.t === 'Full supplied name')?.f).toMatch(
      /width:70(?:\.000)?cqw/u,
    );
    expect(pieces(id, { [`${id}-main`]: 1000 })[0]?.r).toContain(`width:${maximum}cqw`);
    if (id === 'PR-01') expect(grown[1]?.r).toContain('width:70cqw');
  }
});
it('keeps PR05 third words on the visible resting reverse and reserves their own viewport', () => {
  const third = 'Exact supplied third';
  const faces = pieces('PR-05', { 'PR-05-main': 70 }, third)[0]?.faces ?? [];
  const reverseThird = faces.find((face) => face.t === third && face.f.includes('rotateY(180deg)'));
  expect(reverseThird?.f).toContain('width:70cqw;height:2cqw');
  expect(reverseThird?.f).toContain('top:7cqw');
  const name = faces.find((face) => face.t === 'Full supplied name');
  expect(name?.f).toContain('padding:0 2.8cqw 2.4cqw');
  expect(pieces('PR-05')[0]?.faces.some((face) => face.t === third)).toBe(false);
});

it('keeps PR02 name and role on the grown swinging face while its cube retains its authored size', () => {
  const grown = pieces('PR-02', { 'PR-02-main': 70 });
  expect(grown[0]?.r).toContain('left:14cqw');
  expect(grown[0]?.r).toContain('width:70cqw');
  const face = grown[0]?.faces.find((face) => face.t === 'Full supplied name');
  expect(face?.t2).toBe('Supplied role');
  expect(face?.f).toContain('padding-left:5cqw');
  expect(grown[1]?.r).toContain('left:5cqw');
  expect(grown[1]?.r).toContain('width:9cqw');
});
