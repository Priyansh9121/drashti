import { expect, it } from 'vitest';
import { buildAuthored30 } from './authored-geometry-30';
function draw(id: string, fitWidths: Record<string, number> = {}) {
  const lib = buildAuthored30({ acc: 'own', met: 'own', fitWidths }, [
    { n: 'Long name-second', r: 'Long role', s: 'Third', i: 'L' },
    { n: 'Next name', r: 'Next role', s: 'Third', i: 'N' },
  ]);
  const entry = lib.fresh.find((e) => e[0] === id);
  if (!entry) throw new Error(id);
  return lib.draw3(true, entry[3], { ph: 'rest', cur: 0, t: 0 });
}
it('NW14 grows the real name face and moves its unchanged cube beyond the new edge', () => {
  const grown = draw('NW-14', { 'NW-14': 60 });
  expect(
    grown.some(
      (p) => p.fit?.width === 60 && p.faces.some((f) => Number(/width:([\d.]+)cqw/.exec(f.f)?.[1]) === 60),
    ),
  ).toBe(true);
  expect(JSON.stringify(grown)).toContain('left:30cqw;top:3.8cqw');
  expect(draw('NW-14').some((p) => p.r.includes('width:33cqw'))).toBe(true);
});
it('NW18 grows both arms together while retaining the initials column', () => {
  const grown = draw('NW-18', { 'NW-18': 60 });
  expect(grown.filter((p) => p.fit?.width === 60)).toHaveLength(2);
  expect(
    grown.some(
      (p) =>
        p.r.includes('width:60cqw') && p.faces.some((f) => Number(/width:([\d.]+)cqw/.exec(f.f)?.[1]) === 60),
    ),
  ).toBe(true);
  expect(
    grown.some(
      (p) =>
        p.r.includes('width:53cqw') && p.faces.some((f) => Number(/width:([\d.]+)cqw/.exec(f.f)?.[1]) === 53),
    ),
  ).toBe(true);
  expect(grown.some((p) => p.r.includes('width:8cqw') && p.r.includes('height:13cqw'))).toBe(true);
});
it('NW22 grows its scroll face and moves the right rod with it', () => {
  const grown = draw('NW-22', { 'NW-22': 60 });
  expect(
    grown.some(
      (p) => p.fit?.width === 60 && p.faces.some((f) => Number(/width:([\d.]+)cqw/.exec(f.f)?.[1]) === 60),
    ),
  ).toBe(true);
  const rods = grown.filter((p) => p.r.includes('width:1.8cqw'));
  expect(rods).toHaveLength(2);
  expect(Number(/left:([\d.]+)cqw/.exec(rods[1]?.r ?? '')?.[1])).toBeCloseTo(64.7);
});

it('NW04 grows both full drum faces before fitting tiny role punctuation', () => {
  const grown = draw('NW-04', { 'NW-04-name': 70, 'NW-04-role': 66 });
  for (const [key, width] of [
    ['NW-04-name', 70],
    ['NW-04-role', 66],
  ] as const) {
    const drum = grown.find((piece) => piece.fit?.key === key);
    expect(drum?.fit).toEqual({ key, width, max: 90 });
    const widths = drum?.faces.slice(1).map((face) => Number(/width:([\d.]+)cqw/.exec(face.f)?.[1]));
    expect(widths).toEqual(Array.from({ length: 6 }, () => width));
  }
  const original = draw('NW-04');
  expect(original[0]?.r).toContain('width:37cqw');
  expect(original[1]?.r).toContain('width:30cqw');
});
