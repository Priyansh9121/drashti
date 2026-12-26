/**
 * The warm-up catches every kind of Drashti's own part-way where it looks, by the length the slide layer draws it for
 * (catalogue-motion.ts drawnSlideTransition: a Phase 2 kind at most 1.5 s). A kind drawn as the 500 ms Fade
 * has ended there: the Fade is warmed part-way as `dissolve/<movement>`. As warm-up.spec.ts reads it on a screen.
 */
import { describe, expect, it } from 'vitest';
import { isDeckNativeTransition } from '../../../../shared/decks/deck-transition';
import { isHallMove } from '../../../../shared/slides/hall-moves';
import { MOVEMENTS } from '../../../../shared/controls/looks';
import { TRANSITION_KINDS } from '../../../../shared/slides/model';
import { isPhase2Transition } from '../../../../shared/decks/phase2-transition-registry';
import { isAddedTransition, WORD_MOVES31 } from '../../../../shared/slides/transition-registry';
import { drawnSlideTransition } from '../transition/catalogue-motion';
import { nextShowing } from '../slide/SlideLayerView';
import { warmScenes } from './WarmUp';

/** The warm-up's moment (`at`), and the moment on it draws every change again (WarmUp.tsx: pauseClock(at + 50)). */
const AT = 1_800_000_000_000;
const MOMENT_ON_MS = 50;
/**
 * How late a scene may render after the warm-up's moment is set and still take its transition: the clock is paused at
 * that moment only once the scenes are drawn (WarmUp.tsx), so a loaded page renders them by the clock as it runs.
 */
const RENDERED_LATE_MS = 5_000;

describe('the warm-up, part-way where it looks', () => {
  it('catches each kind part-way by its drawn length, with a chip or without; one drawn as the 500 ms Fade has ended', () => {
    const scenes = warmScenes();
    const partWay = new Set<number>();
    let capped = 0;
    for (const movement of MOVEMENTS)
      for (const kind of TRANSITION_KINDS.filter((k) => k !== 'cut')) {
        // Drawn on Calm as on Bold where it is chosen (alpha.31), and warmed once.
        if (movement === 'calm' && (WORD_MOVES31.includes(kind) || isHallMove(kind))) continue;
        const scene = scenes.find((s) => s.key === `${kind}/${movement}`);
        const layer = scene?.state(true, AT).layers.slide;
        const asked = layer?.transition;
        if (!layer || !asked || isDeckNativeTransition(asked))
          throw new Error(`${kind}/${movement}: no slide coming`);
        expect(asked.kind, `${kind}/${movement}`).toBe(kind);
        // The slide layer takes the transition however late, by the clock, it renders the scene (SlideLayerView.tsx).
        expect(
          nextShowing({ on: null, off: null, fade: null }, layer, AT + RENDERED_LATE_MS).fade?.kind,
          `${kind}/${movement}, rendered ${String(RENDERED_LATE_MS)} ms late`,
        ).toBe(kind);
        if (isPhase2Transition(kind)) capped++;
        for (const gpuAvailable of [true, false]) {
          const where = `${kind}/${movement}, ${gpuAvailable ? 'with' : 'without'} a chip`;
          // What the slide layer itself draws, so that no change of it leaves the warm-up behind (26 Dec 2026).
          const { kind: drawn, ms } = drawnSlideTransition({
            fading: true,
            requested: kind,
            requestedMs: asked.durationMs,
            native: false,
            kirtan: layer.slide.kirtan,
            policy: { movement, gpuAvailable, prefersReducedMotion: false },
          });
          const at = (moment: number) => (moment - layer.shownAt) / ms;
          if (isAddedTransition(kind) && drawn === 'dissolve') {
            expect(at(AT), `${where}: the 500 ms Fade, over`).toBeGreaterThanOrEqual(1);
            continue;
          }
          for (const moment of [AT, AT + MOMENT_ON_MS]) {
            expect(at(moment), `${where} part-way`).toBeGreaterThan(0.3);
            expect(at(moment), `${where} part-way`).toBeLessThan(0.7);
          }
          partWay.add(Math.round(at(AT) * 1e9) / 1e9);
        }
      }
    // The same share through for every kind it catches part-way, capped at 1.5 s or not.
    expect([...partWay]).toHaveLength(1);
    expect(capped).toBeGreaterThan(0);
  });
});
