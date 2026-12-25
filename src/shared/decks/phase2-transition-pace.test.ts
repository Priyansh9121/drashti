import { isBigMoment30 } from '../wallpapers/big-moments';
import { describe, expect, it } from 'vitest';
import { transitionSchema } from '../slides/model-schema';
import { repeatSettingsSchema } from '../playlists/repeat';
import { TRANSITION_KINDS } from '../slides/transition-registry';
import {
  isPhase2Transition,
  PHASE2_PACES,
  PHASE2_TRANSITIONS,
  phase2PaceOf,
  phase2TransitionPace,
  withPhase2Pace,
} from './phase2-transition-registry';

/*
 * Quick, Steady and Slow (alpha.29, DIRECTION §5; scope row 6): presets over a transition's length, through
 * phase2TransitionPace. The pace is read back from the saved length, so each kind's three must be told apart.
 */

describe('a transition’s pace, a preset over its length', () => {
  it.each(PHASE2_TRANSITIONS.map((item) => item.kind))(
    'gives %s three distinct lengths, Steady its reviewed one',
    (kind) => {
      const [quick, steady, slow] = PHASE2_PACES.map((pace) => phase2TransitionPace(kind, pace));
      expect(quick).toBeLessThan(steady ?? 0);
      expect(steady).toBeLessThan(slow ?? 0);
      expect(steady).toBe(PHASE2_TRANSITIONS.find((item) => item.kind === kind)?.durationMs);
      for (const pace of PHASE2_PACES) {
        const at = withPhase2Pace({ kind, durationMs: 800 }, pace);
        expect(at).toEqual({ kind, durationMs: phase2TransitionPace(kind, pace) });
        expect(phase2PaceOf(at)).toBe(pace);
      }
    },
  );

  it('reads Steady from a kind’s reviewed length, and no pace from a length typed between them', () => {
    expect(phase2PaceOf({ kind: 'soft-cut', durationMs: 900 })).toBe('steady');
    expect(phase2PaceOf({ kind: 'soft-cut', durationMs: 540 })).toBe('quick');
    expect(phase2PaceOf({ kind: 'soft-cut', durationMs: 1440 })).toBe('slow');
    expect(phase2PaceOf({ kind: 'soft-cut', durationMs: 1000 })).toBeNull();
    expect(phase2PaceOf({ kind: 'gl-particles', durationMs: 1500 })).toBe('slow');
    expect(phase2PaceOf(null)).toBeNull();
    expect(phase2PaceOf(undefined)).toBeNull();
  });

  it('offers no pace on Cut or the 27 kept from alpha.28, and leaves them as they are', () => {
    const kept = TRANSITION_KINDS.filter((kind) => !isPhase2Transition(kind));
    expect(kept).toHaveLength(27);
    for (const kind of kept) {
      const transition = { kind, durationMs: 500 };
      expect(phase2PaceOf(transition)).toBeNull();
      for (const pace of PHASE2_PACES) expect(withPhase2Pace(transition, pace)).toBe(transition);
    }
  });

  it('keeps what else the transition carries', () => {
    const slow = withPhase2Pace({ kind: 'clock-wipe' as const, durationMs: 900, spanMs: 4000 }, 'slow');
    expect(slow).toEqual({ kind: 'clock-wipe', durationMs: 1440, spanMs: 4000 });
  });

  it('saves as a length any Drashti reads, and comes back at the same pace', () => {
    for (const item of PHASE2_TRANSITIONS)
      for (const pace of PHASE2_PACES) {
        const saved = JSON.stringify(withPhase2Pace({ kind: item.kind, durationMs: item.durationMs }, pace));
        const read = transitionSchema.parse(JSON.parse(saved));
        expect(Object.keys(read).sort()).toEqual(['durationMs', 'kind']);
        expect(phase2PaceOf(read)).toBe(pace);
      }
  });

  it('fits a Repeat playlist’s rules at every pace when the seconds allow it', () => {
    for (const item of PHASE2_TRANSITIONS)
      for (const pace of PHASE2_PACES) {
        const transition = withPhase2Pace({ kind: item.kind, durationMs: item.durationMs }, pace);
        const secondsEach = isBigMoment30(item.kind)
          ? Math.max(3, Math.ceil(transition.durationMs / 500))
          : 3;
        expect(repeatSettingsSchema.safeParse({ secondsEach, transition }).success).toBe(true);
        if (transition.durationMs > 1500)
          expect(repeatSettingsSchema.safeParse({ secondsEach: 3, transition }).success).toBe(false);
      }
  });
});
