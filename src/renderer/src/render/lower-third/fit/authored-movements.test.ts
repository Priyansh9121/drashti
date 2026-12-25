import { describe, expect, it } from 'vitest';
import { LOWER_THIRD_DESIGNS_30 } from '../../../../../shared/lower-thirds/lifecycle/lower-third-clock';
import { buildAuthored30, type Piece30 } from './authored-geometry-30';
import { growAuthoredPlates30 } from './lower-third-plate-growth';

const person = (n: string) => ({ n, r: 'Placeholder role', s: '', i: 'P' });
const libraryFor = (letters: number) =>
  buildAuthored30({ acc: 'own', met: 'own', now: 0, nameSlots: letters }, [
    person('Placeholder '.repeat(20).slice(0, letters)),
    person('Another placeholder '.repeat(20).slice(0, letters)),
  ]);
type Library = ReturnType<typeof libraryFor>;
const drawn = (lib: Library, id: string, ph: string): Piece30[] | undefined => {
  for (const [list, draw] of [
    [lib.more, lib.draw],
    [lib.fresh, lib.draw3],
    [lib.odd, lib.draw3],
  ] as const) {
    const spec = list.find(([its]) => its === id);
    if (spec) return draw(true, spec[3], { ph, cur: 0, t: 0 });
  }
  return undefined;
};

describe('the movements of the drawn lower thirds', () => {
  it.each([1, 9, 17, 40, 120])(
    'end within the time the show clock gives them, for a name of %i letters',
    (letters) => {
      const lib = libraryFor(letters);
      const late: string[] = [];
      let judged = 0;
      for (const { id, inMs, nextMs, outMs } of LOWER_THIRD_DESIGNS_30)
        for (const [ph, ms] of [
          ['in', inMs],
          ['next', nextMs],
          ['out', outMs],
        ] as const) {
          const pieces = ms && drawn(lib, id, ph);
          if (!pieces) continue;
          judged++;
          const css = JSON.stringify(pieces);
          for (const [, name, seconds, delay, times] of css.matchAll(
            /animation:([\w-]+) ([\d.]+)s (?:cubic-bezier\([^)]*\)|[\w-]+) ([\d.]+)s (\w+)/g,
          ))
            if (times !== 'infinite' && Number(seconds) * Number(times) + Number(delay) > ms / 1000 + 0.001)
              late.push(`${id} ${ph}: ${String(name)} ${String(seconds)} s after ${String(delay)} s`);
        }
      expect(judged).toBe(174);
      expect(late).toEqual([]);
    },
  );

  it('begin and end where the lower third rests, so that nothing jumps in the next picture', () => {
    const lib = libraryFor(17);
    const away = (pose: string | undefined) =>
      [...(pose ?? '').matchAll(/translate\w*\(([^)]*)\)/g)].some(([, values]) =>
        (values ?? '').split(',').some((value) => parseFloat(value) !== 0),
      );
    const jumps: string[] = [];
    let judged = 0;
    for (const [id] of [...lib.fresh, ...lib.odd])
      for (const [ph, pose] of [
        ['next', '--end'],
        ['out', '--from'],
      ] as const)
        for (const [i, { o, r }] of (drawn(lib, id, ph) ?? []).entries()) {
          // The piece of the old name that leaves for good goes out of sight.
          if (ph === 'next' && o.includes('opacity:0')) continue;
          judged++;
          if (away(new RegExp(`${pose}:([^;]*)`).exec(r)?.[1])) jumps.push(`${id} ${ph} ${String(i)}`);
        }
    expect(judged).toBeGreaterThan(200);
    // The old name's sun, which sets behind the plate.
    expect(jumps).toEqual(['OB-15 next 2']);
  });

  it('turn a round seal about its own middle, also where a long name has widened the plate', () => {
    const seals = ['MX-06', 'RP-08', 'NW-13', 'OB-13'].map((id) => {
      const lib = libraryFor(40);
      const pieces =
        drawn(lib, id, 'next') ??
        Object.values(lib.on)
          .flat()
          .find(([its]) => its === id)?.[3] ??
        [];
      const seal = pieces.findIndex(({ faces }) => faces.every(({ f }) => f.includes('border-radius:50%')));
      const [before, after] = [pieces, growAuthoredPlates30(pieces, 1.2)].map((scene) =>
        /width:([\d.]+)cqw;height:([\d.]+)cqw/.exec(scene[seal]?.r ?? '')?.slice(1),
      );
      expect(after, id).toEqual(before);
      return before?.[0] === before?.[1];
    });
    expect(seals).toEqual([true, true, true, true]);
  });
});
