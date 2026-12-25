import { describe, expect, it } from 'vitest';
import {
  OPENING_DEFAULT_MOTION_URL,
  OPENING_DEFAULT_PHOTO_URL,
  type OpeningPlan,
} from '../../../shared/wallpapers/opening';
import { openingPath, wantsMotion } from './opening-path';

/*
 * Which way the opening plays (alpha.28, the owner's pick of 10 Dec 2026: the default photo's 2.5D push-in, kept to
 * two seconds). The push-in is a clip made for Drashti's default photo alone; it plays only with motion on and the
 * clip ready. Reduced motion, or Interface motion Off, is today's still photo, and the clip is never asked for. A clip
 * that cannot load or decode is today's still photo too. The mandir's own photo zooms as before; no photo, the lamp.
 */

const withClip: OpeningPlan = {
  photo: OPENING_DEFAULT_PHOTO_URL,
  defaultPhoto: true,
  motion: OPENING_DEFAULT_MOTION_URL,
};
const noClip: OpeningPlan = { photo: OPENING_DEFAULT_PHOTO_URL, defaultPhoto: true };
const mandir: OpeningPlan = { photo: 'drashti-media://opening/0123456789abcdef0123456789abcdef' };
const lamp: OpeningPlan = { photo: null };

describe('which way the opening plays', () => {
  it('the default photo with its clip, motion on and the clip ready: the push-in', () => {
    expect(wantsMotion(withClip, false)).toBe(true);
    expect(openingPath(withClip, false, 'ready')).toBe('motion');
  });

  it('reduced motion or Interface motion Off: today’s still photo, and the clip is never asked for', () => {
    expect(wantsMotion(withClip, true)).toBe(false);
    expect(openingPath(withClip, true, 'off')).toBe('still');
    // Motion turned off once the clip is ready: still all the same.
    expect(openingPath(withClip, true, 'ready')).toBe('still');
    // Motion on only after its start: the clip was never asked for, so still.
    expect(openingPath(withClip, false, 'off')).toBe('still');
  });

  it('the clip unable to load or decode: today’s still photo takes over', () => {
    expect(openingPath(withClip, false, 'failed')).toBe('still');
  });

  it('no clip (the mandir’s own photo, or the default photo without one): today’s zoom, still when motion is off', () => {
    for (const plan of [mandir, noClip]) {
      expect(wantsMotion(plan, false)).toBe(false);
      expect(openingPath(plan, false, 'off')).toBe('zoom');
      expect(openingPath(plan, true, 'off')).toBe('still');
    }
  });

  it('no photo: the lamp, never a clip', () => {
    expect(wantsMotion(lamp, false)).toBe(false);
    expect(openingPath(lamp, false, 'off')).toBe('lamp');
    expect(openingPath(lamp, true, 'off')).toBe('lamp');
  });
});
