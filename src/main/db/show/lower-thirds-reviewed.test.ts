import { describe, expect, it } from 'vitest';
import { LOWER_THIRD_29_IDS } from '../../../shared/lower-thirds/lower-third';
import type { LowerThirdInput } from '../../../shared/lower-thirds/lower-thirds';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../../../shared/lower-thirds/lower-thirds';
import { openDatabase } from '../base/database';
import { LowerThirdRepo } from './lower-thirds';

/*
 * sc-picker (15 Dec 2026): a lower third saved with one of the 48 reviewed alpha.29 animations keeps its id, coming in
 * and going out, through what the studio's Save sends (lowerThirdInputSchema, main/index.ts) and the library's rows.
 */

const input = (id: string, out?: string): LowerThirdInput => ({
  lines: ['Placeholder name', 'નમૂના ભૂમિકા', ''],
  look: { ...DEFAULT_LOWER_THIRD_LOOK, accent: '#c8a24a' },
  where: 'both',
  animation: id,
  ...(out === undefined ? {} : { outAnimation: out }),
});

describe('a lower third with one of the 48 reviewed animations, saved and read again', () => {
  it.each([...LOWER_THIRD_29_IDS])('%s: kept coming in and going out, as made and when changed', (id) => {
    for (const made of [input(id), input(id, id), input('slide-left-steady', id)])
      expect(lowerThirdInputSchema.parse(JSON.parse(JSON.stringify(made)))).toEqual(made);
    const db = openDatabase(':memory:');
    const repo = new LowerThirdRepo(db);
    const own = repo.create(input(id));
    const both = repo.create(input(id, id));
    const changed = repo.create(input('fade-steady'));
    expect(repo.update(changed, input('slide-left-steady', id))).toBe(true);
    // Read again by a new repository over the same library, as the next start does.
    const again = new LowerThirdRepo(db);
    expect(again.get(own)).toEqual({ id: own, ...input(id) });
    expect(again.get(both)).toEqual({ id: both, ...input(id, id) });
    expect(again.get(changed)).toEqual({ id: changed, ...input('slide-left-steady', id) });
    expect(again.list().map((l) => [l.animation, l.outAnimation])).toEqual([
      [id, undefined],
      [id, id],
      ['slide-left-steady', id],
    ]);
  });
});
