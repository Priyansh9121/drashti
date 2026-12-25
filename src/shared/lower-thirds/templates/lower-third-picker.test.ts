import { describe, expect, it } from 'vitest';
import { animationById } from '../designs/lower-third-animations';
import { LOWER_THIRD_29_IDS, reviewedLowerThird } from '../lower-third';
import {
  findReviewedPicks29,
  REVIEWED_PICKS_29,
  REWORK_NAMES_29,
  reviewedPickName29,
  reviewedPickNote29,
  studioAnimationName,
} from './lower-third-picker';
import { REVIEWED_LOWER_THIRD_TIERS_29 } from '../lifecycle/lower-third-tier-data';
import { LT_REWORK_DATA_29_RW1 } from '../rework/lt-rework-data-rw1';
import { ltMotion29, ltMotionIds29 } from '../motion/kit';
import type { LtMotion29 } from '../motion/kit/contract';

/*
 * sc-picker (15 Dec 2026): an operator can choose each of the 48 reviewed lower thirds in the Studio, by a readable
 * name, with how it plays said plainly. The 48 are LOWER_THIRD_29_IDS, every one an LtMotion29 (lower-thirds/motion/kit/index.ts).
 */

const IDS = [...LOWER_THIRD_29_IDS];
const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`${id}: no LtMotion29`);
  return motion;
};

describe('the 48 in the Studio: each can be chosen', () => {
  it('lists every one of the 48 once, and nothing else, every one an LtMotion29', () => {
    expect(ltMotionIds29()).toEqual([...IDS].sort());
    expect(REVIEWED_PICKS_29.map((p) => p.animation.id).sort()).toEqual([...IDS].sort());
    expect(findReviewedPicks29('')).toBe(REVIEWED_PICKS_29);
    expect(findReviewedPicks29('   ')).toBe(REVIEWED_PICKS_29);
  });

  it('lists each heading once, all its designs together, in the reviewed order of their first', () => {
    const heads = REVIEWED_PICKS_29.map((p) => p.group).filter((g, i, all) => i === 0 || all[i - 1] !== g);
    expect(new Set(heads).size).toBe(heads.length);
    expect(heads[0]).toBe('Hairline');
    // One family, one heading, whatever a chip draws of its designs (the owner, 25 Dec 2026: no Pro or Max on a screen).
    expect(REVIEWED_PICKS_29.filter((p) => p.group === 'Ribbon').map((p) => p.tier)).toEqual([
      'pro',
      'pro',
      'max',
    ]);
    for (const pick of REVIEWED_PICKS_29) expect(pick.group, pick.animation.id).toMatch(/^[A-Z][a-z ]+$/u);
  });

  it.each(IDS)(
    '%s: found by its own name, by the name its id had before, by its family and by its tier',
    (id) => {
      const item = reviewedLowerThird(id);
      if (!item) throw new Error(id);
      const name = reviewedPickName29(id) ?? '';
      const has = (query: string) => findReviewedPicks29(query).some((p) => p.animation.id === id);
      expect(has(name), name).toBe(true);
      expect(has(item.name), item.name).toBe(true);
      expect(has(item.family), item.family).toBe(true);
      expect(has(item.tier), item.tier).toBe(true);
      expect(has('zzzqqq')).toBe(false);
    },
  );
});

describe('the 48 in the Studio: each by a readable name, never its id', () => {
  it.each(IDS)(
    '%s: a name in plain words; a rework by its own reviewed name, a lifecycle by its entry’s',
    (id) => {
      const motion = motionOf(id);
      const name = reviewedPickName29(id);
      expect(name).not.toBeNull();
      expect(name).not.toBe(id);
      expect(name).toMatch(/^[A-Z][^\n]*[a-z]$/u);
      // Nothing that reads as an id: no hyphenated word (an id is lower case words joined by hyphens).
      expect(name).not.toMatch(/[a-z]+-[a-z]+/u);
      expect(studioAnimationName(id)).toBe(name);
      if (motion.kind === 'rework') expect(name).toBe(REWORK_NAMES_29[id]);
      else expect(name).toBe(reviewedLowerThird(id)?.name);
    },
  );

  it('names exactly the 25 reworks by their own names, and the 23 lifecycles by their entries', () => {
    const reworks = IDS.filter((id) => motionOf(id).kind === 'rework');
    expect(reworks).toHaveLength(25);
    expect(Object.keys(REWORK_NAMES_29).sort()).toEqual([...reworks].sort());
    expect(IDS.filter((id) => motionOf(id).kind === 'lifecycle')).toHaveLength(23);
    // The same names the generated rework data carries (rw1: the five it has).
    for (const [id, item] of Object.entries(LT_REWORK_DATA_29_RW1))
      expect(REWORK_NAMES_29[id as keyof typeof REWORK_NAMES_29], id).toBe(item.name);
    const names = IDS.map((id) => reviewedPickName29(id));
    expect(new Set(names).size).toBe(48);
  });

  it('names every other animation as the library does, and an unknown id as the library’s default', () => {
    expect(reviewedPickName29('slide-left-steady')).toBeNull();
    expect(studioAnimationName('slide-left-steady')).toBe('Slide in from left');
    expect(studioAnimationName('no-such-animation')).toBe(animationById('no-such-animation').name);
  });
});

describe('the 48 in the Studio: how each plays said plainly', () => {
  it.each(IDS)('%s: how it plays said plainly, and why the preview shows less, where it does', (id) => {
    const tier = REVIEWED_LOWER_THIRD_TIERS_29[id];
    const lively = reviewedPickNote29(id, { motion: 'lively', chip: 'yes', reduced: false });
    expect(lively).toHaveLength(1);
    expect(lively?.[0]).toBe(
      tier === 'max'
        ? 'Drawn in 3D where the computer has a graphics chip; without one it plays flat.'
        : 'It has its own way in, its own life while up, and its own way out.',
    );
    // The preview's reason, in the Appearance window's words (Motion: Bold, Calm or Reduced; the lead's ruling, 16 Dec
    // 2026), each said exactly and alone after how it plays.
    const reason = (motion: string | undefined, chip: string, reduced: boolean) => {
      const note = reviewedPickNote29(id, { motion, chip, reduced });
      expect(note).toHaveLength(2);
      expect(note?.[0]).toBe(lively?.[0]);
      return note?.[1];
    };
    expect(reason('calm', 'yes', false)).toBe(
      'This preview shows only its calm fade: Motion is Calm. Choose Bold in Appearance to see it play.',
    );
    expect(reason(undefined, 'yes', false)).toBe(
      'This preview shows only its calm fade: Motion is Calm. Choose Bold in Appearance to see it play.',
    );
    expect(reason('lively', 'no', false)).toBe(
      'This preview shows only its calm fade: this computer draws without a graphics chip.',
    );
    expect(reason('off', 'yes', false)).toBe('This preview holds it still: Motion is Reduced in Appearance.');
    expect(reason('lively', 'yes', true)).toBe(
      'This preview holds it still: this computer is set to reduce motion.',
    );
  });

  it('says nothing for an animation that is not one of the 48', () => {
    const facts = { motion: 'calm', chip: 'yes', reduced: false };
    expect(reviewedPickNote29('slide-left-steady', facts)).toBeNull();
    expect(reviewedPickNote29('fade-steady', facts)).toBeNull();
  });
});
