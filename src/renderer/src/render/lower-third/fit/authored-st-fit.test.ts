import { expect, it } from 'vitest';
import { buildAuthored30, type Piece30 } from './authored-geometry-30';
function pieces(id: string, fitWidths: Record<string, number> = {}) {
  const lib = buildAuthored30({ acc: 'own', met: 'own', fitWidths }, [
    { n: 'Placeholder long name', r: 'Role', s: 'Third', i: 'P' },
  ]);
  const found = lib.on['std']?.find((entry) => entry[0] === id);
  if (!found) throw new Error(id);
  return found[3];
}
const width = (piece: Piece30 | undefined) => {
  if (!piece) throw new Error('Missingplate');
  return Number(/width:([\d.]+)cqw/.exec(piece.r)?.[1]);
};
it.each([
  ['ST-02', 36],
  ['ST-08', 34],
  ['ST-12', 38],
] as const)('%s grows whole geometry before reducing its authored name size', (id, base) => {
  expect(width(pieces(id)[0])).toBe(base);
  const grown = pieces(id, { [`${id}-main`]: 80 });
  expect(width(grown[0])).toBe(80);
  expect(grown[0]?.fit?.width).toBe(80);
});
it('ST12 keeps the cube beyond the grown word plate with the authored gap', () => {
  const plate = pieces('ST-12', { 'ST-12-main': 80 })[0];
  if (!plate) throw new Error('Missingcard');
  const faces = plate.faces;
  expect(faces.some((face) => face.f.includes('width:73cqw'))).toBe(true);
  expect(faces.some((face) => Number(/left:([\d.]+)cqw/.exec(face.f)?.[1]) === 73.8)).toBe(true);
});
it.each(['ST-09', 'ST-11'])('%s budgets a bounded red name block and the remaining role area', (id) => {
  const art = JSON.stringify(pieces(id));
  expect(art).toContain('max-width:65%');
  expect(art).toContain('flex-shrink:0');
  expect(art).toContain('flex:1;min-width:0');
  expect(art).toContain('data-lt-fit-viewport');
});
