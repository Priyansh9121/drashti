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

  it('never show the sun and the moon of the sunrise together: the moon comes and goes while the sun is behind the edge', () => {
    const numbers = (text: string) => text.split(',').map((value) => parseFloat(value));
    /** How far a movement of CSS has come at a moment, by its own seconds, delay and curve. */
    const progress = (css: string, at: number) => {
      const [, seconds, curve = '', delay] =
        /animation:\w+ ([\d.]+)s (cubic-bezier\([^)]*\)|linear) ([\d.]+)s/.exec(css) ?? [];
      const x = Math.min(1, Math.max(0, (at - Number(delay)) / Number(seconds)));
      if (!curve.startsWith('cubic')) return x;
      const [x1 = 0, y1 = 0, x2 = 1, y2 = 1] = numbers(curve.slice(13));
      const along = (a: number, b: number, m: number) =>
        3 * (1 - m) ** 2 * m * a + 3 * (1 - m) * m * m * b + m ** 3;
      let [low, high] = [0, 1];
      for (let i = 0; i < 40; i++) {
        const middle = (low + high) / 2;
        if (along(x1, x2, middle) < x) low = middle;
        else high = middle;
      }
      return along(y1, y2, low);
    };
    const pieces = drawn(libraryFor(17), 'OB-15', 'next') ?? [];
    const has = (mark: string) => (piece: Piece30) => piece.faces.some(({ t }) => t.includes(mark));
    const suns = pieces.filter(has('viewBox="-100'));
    const moon = pieces.findIndex(has('#c3c8d6'));
    const dayAgain = pieces[moon + 1];
    const plate = pieces.at(-1)?.r ?? '';
    const cqw = (css: string, property: string) =>
      Number(new RegExp(`(?:^|;)${property}:([-\\d.]+)cqw`).exec(css)?.[1]);
    const edge = cqw(plate, 'bottom') + cqw(plate, 'height');
    expect([suns.length, moon, edge]).toEqual([2, 3, 13.4]);
    /** How far the longest ray of a sun stands above the plate's edge. */
    const above = ({ r }: Piece30, at: number) => {
      const pose = (name: string) => {
        const css = new RegExp(`--${name}:([^;]*)`).exec(r)?.[1] ?? '';
        return [
          numbers(css.slice(12))[1] ?? 0,
          numbers(css.slice(css.indexOf('scale(') + 6))[0] ?? 1,
        ] as const;
      };
      const [from, end, come] = [pose('from'), pose('end'), progress(r, at)];
      const [down, size] = [0, 1].map((i) => (from[i] ?? 0) + ((end[i] ?? 0) - (from[i] ?? 0)) * come);
      return cqw(r, 'bottom') + cqw(r, 'height') / 2 - (down ?? 0) + 7.2 * (size ?? 1) - edge;
    };
    let [withMoon, withSun] = [0, 0];
    for (let frame = 0; frame <= 1.35 * 240; frame++) {
      const at = frame / 240;
      const moonSeen = progress(pieces[moon]?.o ?? '', at) > 0 && progress(dayAgain?.o ?? '', at) < 1;
      const sunSeen = suns.some((sun) => above(sun, at) > 0);
      expect(moonSeen && sunSeen, `${at.toFixed(3)} s`).toBe(false);
      if (moonSeen) withMoon++;
      if (sunSeen) withSun++;
    }
    expect(withMoon).toBeGreaterThan(48);
    expect(withSun).toBeGreaterThan(48);
    for (const ph of ['in', 'rest', 'out'])
      expect((drawn(libraryFor(17), 'OB-15', ph) ?? []).some(has('#c3c8d6')), ph).toBe(false);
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
