import { describe, expect, it } from 'vitest';
import { buildAuthored30 } from './authored-geometry-30';

describe('runtime approved geometry', () => {
  it('generates every design from supplied names without fixed sample people', () => {
    const lib = buildAuthored30({ acc: 'own', met: 'own' }, [
      { n: 'કિરણ પટેલ', r: 'Long role &amp; title', s: 'Third line', i: 'કિ' },
      { n: '&lt;Name&gt;', r: 'Next role', s: 'Next line', i: 'N' },
    ]);
    const ids = [
      ...Object.values(lib.on)
        .flat()
        .map((d) => d[0]),
      ...lib.more.map((d) => d[0]),
      ...lib.fresh.map((d) => d[0]),
      ...lib.odd.map((d) => d[0]),
    ];
    expect(ids).toHaveLength(94);
    for (const tier of ['std', 'pro', 'max']) {
      expect(JSON.stringify(lib.on[tier])).not.toMatch(/Nikhil Patel|Jay Desai/);
      expect(JSON.stringify(lib.off[tier])).not.toMatch(/Nikhil Patel|Jay Desai/);
    }
    for (const [list, draw] of [
      [lib.more, lib.draw],
      [lib.fresh, lib.draw3],
      [lib.odd, lib.draw3],
    ] as const) {
      for (const spec of list)
        for (const ph of ['in', 'rest', 'next', 'out']) {
          const output = JSON.stringify(draw(true, spec[3], { ph, cur: 0, t: 0 }));
          expect(output).not.toMatch(/Nikhil Patel|Jay Desai/);
          if (ph !== 'next') expect(output).not.toContain('&lt;Name&gt;');
        }
    }
  });
});
