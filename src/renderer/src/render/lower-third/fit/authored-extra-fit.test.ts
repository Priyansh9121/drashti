import { expect, it } from 'vitest';
import { buildAuthored30, type Piece30 } from './authored-geometry-30';
function draw(id: string, fitWidths: Record<string, number> = {}, ph = 'rest') {
  const lib = buildAuthored30({ acc: 'own', met: 'own', fitWidths }, [
    { n: 'Long name-second', r: 'Role', s: 'Third', i: 'L' },
    { n: 'સ્વાગત', r: 'Next role', s: 'Next third', i: 'સ્વા' },
  ]);
  for (const [list, render] of [
    [lib.more, lib.draw],
    [lib.fresh, lib.draw3],
    [lib.odd, lib.draw3],
  ] as const) {
    const entry = list.find((x) => x[0] === id);
    if (entry) return render(true, entry[3], { ph, cur: 0, t: 0 });
  }
  throw new Error(id);
}
function plate(pieces: Piece30[], key: string) {
  const piece = pieces.find((p) => p.fit?.key === key);
  if (!piece) throw new Error(`No fitplate ${key}`);
  return piece;
}
it.each(['NW-21', 'NW-24', 'OB-03', 'OB-05', 'OB-06', 'OB-17', 'OB-18'])(
  '%s grows its real word geometry before shrinking punctuation',
  (id) => {
    const old = plate(draw(id), id),
      grown = plate(draw(id, { [id]: 60 }), id);
    expect(old.fit?.width).toBeLessThan(60);
    expect(grown.fit?.width).toBe(60);
    expect(JSON.stringify(old.faces)).not.toBe(JSON.stringify(grown.faces));
  },
);
it('NW24 retains its original cube height while widening only the three word leaves', () => {
  const grown = plate(draw('NW-24', { 'NW-24': 60 }), 'NW-24');
  expect(grown.r).toContain('height:8.9cqw');
  expect(grown.r).toContain('width:68.9cqw');
  const art = JSON.stringify(grown);
  expect(art).toContain('width:20.000cqw');
});
it('OB05 lifts its entire pop-up page so the role stays above the bottom edge', () => {
  expect(plate(draw('OB-05'), 'OB-05').r).toContain('bottom:11.4cqw');
});
it('OB09 rests without rear glyphs and restores them for the next-name turn', () => {
  const back = (pieces: Piece30[]) =>
    pieces.flatMap((p) => p.faces).filter((f) => f.f.includes('rotateY(180deg)'));
  expect(back(draw('OB-09')).every((f) => !f.t)).toBe(true);
  expect(back(draw('OB-09', {}, 'next')).some((f) => f.t.includes('Next role'))).toBe(true);
});
