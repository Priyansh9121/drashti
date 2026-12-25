import type { OpeningPlan } from '../../../shared/wallpapers/opening';

/*
 * Which way the opening plays (alpha.28, the owner's pick of 10 Dec 2026: the default photo's 2.5D push-in, kept to
 * its two seconds). The push-in is a clip made from Drashti's default photo alone (shared/wallpapers/opening.ts, `motion`), its
 * first frame the photo exactly. It plays in the photo's place only with motion on and the clip ready to play. With
 * reduced motion, or Interface motion Off, as it prepares, the clip is never asked for: today's still photo. A clip
 * that cannot load or decode in time is today's still photo too. The mandir's own photo zooms as before; with no photo,
 * the lamp lights.
 */

/** The push-in clip: never asked for, loading, ready to play, or unable to load or decode. */
export type OpeningClip = 'off' | 'loading' | 'ready' | 'failed';
/** The push-in clip, today's gentle zoom, the still photo (a plain fade), or the lamp. */
export type OpeningPath = 'motion' | 'zoom' | 'still' | 'lamp';

/** Whether to ask for the clip at all: there is a photo with one, and motion is on as it prepares. */
export function wantsMotion(plan: Pick<OpeningPlan, 'photo' | 'motion'>, still: boolean): boolean {
  return plan.photo !== null && plan.motion !== undefined && !still;
}

/** The way it plays, from its plan, whether it is still now, and how its clip came out. */
export function openingPath(
  plan: Pick<OpeningPlan, 'photo' | 'motion'>,
  still: boolean,
  clip: OpeningClip,
): OpeningPath {
  if (plan.photo === null) return 'lamp';
  if (still) return 'still';
  if (plan.motion === undefined) return 'zoom';
  return clip === 'ready' ? 'motion' : 'still';
}
