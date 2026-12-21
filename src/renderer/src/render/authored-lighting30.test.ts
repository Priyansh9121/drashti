import { expect, it } from 'vitest';
import { buildAuthored30 } from './authored-geometry-30';
const names = [
  { n: 'Placeholder One', r: 'Role', s: 'Third line', i: 'PO' },
  { n: 'Placeholder Two', r: 'Role', s: 'Third line', i: 'PT' },
];
const luminance = (colour: string) => {
  const c = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  return c.reduce((sum, value, i) => sum + value * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
};
it('royal slabs shade their underside darker than their top, for each approved material', () => {
  const l = buildAuthored30({ acc: 'own', met: 'own' }, names);
  for (const design of l.more.filter((d) => d[0].startsWith('RP-'))) {
    const pieces = l.draw(false, design[3], { ph: 'rest', cur: 0, t: 0 });
    let compared = 0;
    for (const piece of pieces) {
      const faces = piece.faces;
      const bottom = faces.find((face) => face.f.includes('rotateX(-90deg)'));
      const top = faces.find((face) => face.f.includes('rotateX(90deg)'));
      if (!bottom || !top) continue;
      const colour = (style: string) => /background:(#[0-9a-f]{6});/u.exec(style)?.[1];
      const a = colour(bottom.f),
        b = colour(top.f);
      expect(a, design[0]).toBeTruthy();
      expect(b, design[0]).toBeTruthy();
      if (a && b) expect(luminance(a), design[0]).toBeLessThan(luminance(b));
      compared++;
    }
    expect(compared, design[0]).toBeGreaterThan(0);
  }
});
it('gold-rimmed plates receive more light on their left than their right', () => {
  const l = buildAuthored30({ acc: 'own', met: 'own' }, names);
  for (const id of ['ST-03', 'ST-06', 'ST-08', 'PR-02', 'PR-06', 'MX-01', 'MX-03', 'MX-07']) {
    const pieces = Object.values(l.off)
      .flat()
      .find((d) => d[0] === id)?.[3];
    expect(pieces, id).toBeTruthy();
    const faces = pieces?.flatMap((p) => p.faces) ?? [];
    const goldRight = faces.filter(
      (f) => f.f.includes('rotateY(90deg)') && f.f.includes('background:#d4af37;'),
    );
    expect(goldRight.length, id).toBeGreaterThan(0);
    expect(
      faces.some((f) => f.f.includes('rotateY(-90deg)') && f.f.includes('background:#ddbf5f;')),
      id,
    ).toBe(true);
  }
});
