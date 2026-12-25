import { expect, it } from 'vitest';
import { buildAuthored30 } from './authored-geometry-30';
function draw(id: string, fitWidths: Record<string, number> = {}) {
  const lib = buildAuthored30({ acc: 'own', met: 'own', fitWidths }, [
    { n: 'Long name-second', r: 'Role', s: 'Third', i: 'L' },
    { n: 'Next name', r: 'Next role', s: 'Next third', i: 'N' },
  ]);
  for (const [list, render] of [
    [lib.fresh, lib.draw3],
    [lib.odd, lib.draw3],
  ] as const) {
    const entry = list.find((x) => x[0] === id);
    if (entry) return render(true, entry[3], { ph: 'rest', cur: 0, t: 0 });
  }
  throw new Error(id);
}
it('NW13 grows its real name face before shrinking while its medallion stays authored size', () => {
  const base = draw('NW-13'),
    grown = draw('NW-13', { 'NW-13': 70 });
  expect(base.some((p) => p.r.includes('width:33cqw'))).toBe(true);
  expect(
    grown.some((p) => p.fit?.width === 70 && p.faces.some((f) => /width:70(?:\.000)?cqw/u.test(f.f))),
  ).toBe(true);
  expect(grown.some((p) => p.r.includes('width:11.4cqw'))).toBe(true);
});
it('OB01 widens the gate with its words, moving its right pillar and extending its unstretched roof', () => {
  const base = draw('OB-01'),
    grown = draw('OB-01', { 'OB-01': 70 });
  expect(base.some((p) => p.r.includes('left:42.8cqw'))).toBe(true);
  expect(
    grown.some((p) => p.fit?.width === 70 && p.faces.some((f) => /width:70(?:\.000)?cqw/u.test(f.f))),
  ).toBe(true);
  expect(grown.some((p) => p.r.includes('left:78.8cqw'))).toBe(true);
  const roof = grown.find((p) => p.r.includes('width:80cqw'));
  expect(roof).toBeDefined();
  expect(JSON.stringify(roof)).toContain('translate(180 0)');
  expect(JSON.stringify(roof)).toContain('M110,56V48H136V40H160V32H180');
});
