import { phase2Maximum30 } from '../../../shared/big-moments30';
import { describe, expect, it } from 'vitest';
import { catalogueFrame, paintCatalogueLayers } from './catalogue-paint';
import { resolveTransitionDuration, resolveTransitionKind } from './catalogue-motion';
import { PHASE2_TRANSITIONS, phase2TransitionPace } from '../../../shared/phase2-transition-registry';
import { ADDED_TRANSITION_KINDS, HELD_FADES31 } from '../../../shared/transition-registry';

const size = { width: 1920, height: 1080 };
function element() {
  return { style: {}, querySelectorAll: () => [] } as unknown as HTMLDivElement;
}

describe('approved phase-2 routing through the existing shared painter', () => {
  it('falls back only the failed rework and leaves CPU Pro effects available after a Max GPU loss', () => {
    const cpu = { movement: 'bold' as const, gpuAvailable: true, failedKinds: ['dip-white'] as const };
    expect(resolveTransitionKind('dip-white', cpu)).toBe('dissolve');
    expect(resolveTransitionKind('soft-cut', cpu)).toBe('soft-cut');
    const lost = { movement: 'bold' as const, gpuAvailable: false, failedKinds: ['barn-doors-v'] as const };
    expect(resolveTransitionKind('barn-doors-v', lost)).toBe('dissolve');
    expect(resolveTransitionKind('zoom-through', lost)).toBe('dissolve');
    expect(resolveTransitionKind('dip-white', lost)).toBe('dip-white');
    expect(resolveTransitionKind('pull-out', lost)).toBe('pull-out');
  });
  it('uses500ms for approved Fade fallbacks, bounds new effects and preserves every legacy saved length', () => {
    expect(resolveTransitionDuration('crane-up', 'dissolve', 960)).toBe(500);
    expect(resolveTransitionDuration('gl-page', 'dissolve', 1100)).toBe(500);
    expect(resolveTransitionDuration('clock-wipe', 'clock-wipe', 900)).toBe(900);
    expect(resolveTransitionDuration('clock-wipe', 'clock-wipe', 9000)).toBe(1500);
    expect(resolveTransitionDuration('clock-wipe', 'clock-wipe', 100)).toBe(300);
    expect(resolveTransitionDuration('impact-cut', 'impact-cut', 2400)).toBe(2400);
    expect(resolveTransitionDuration('dissolve', 'dissolve', 3000)).toBe(3000);
  });
  it.each(ADDED_TRANSITION_KINDS)(
    'plays kept Pro effect %s in Calm as in Bold, but for one that flashes',
    (kind) => {
      for (const kirtan of [true, false])
        expect(resolveTransitionKind(kind, { movement: 'calm', kirtan, sharedRefrain: true })).toBe(
          HELD_FADES31.includes(kind)
            ? 'dissolve'
            : resolveTransitionKind(kind, { movement: 'bold', kirtan, sharedRefrain: true }),
        );
      expect(resolveTransitionKind(kind, { movement: 'bold', kirtan: false, sharedRefrain: true })).not.toBe(
        'dissolve',
      );
    },
  );
  it('routes the approved reveal rather than silently drawing the legacy Fade', () => {
    expect(catalogueFrame('clock-wipe', 0.2, size).words.in.clip).toMatch(/^polygon\(/u);
  });

  it('paints masks and resets them before another kind or settled frame', () => {
    const layers = {
      in: element(),
      out: element(),
      wordsIn: element(),
      wordsOut: element(),
      ornamentsIn: element(),
      ornamentsOut: element(),
    };
    paintCatalogueLayers(layers, 'blinds', 0.2, size);
    expect(layers.wordsIn.style.mask).toMatch(/^repeating-linear-gradient\(/u);
    expect(layers.in.style.mask).toBe('');
    paintCatalogueLayers(layers, 'soft-cut', 1, size);
    expect(layers.wordsIn.style.mask).toBe('');
    expect(layers.wordsIn.style.transform).toBe('');
    expect(layers.wordsIn.style.opacity).toBe('1');
  });

  it('gives the approved Side zipper ordinary word ordering, with its teeth in the separate decoration surface', () => {
    const layers = {
      in: element(),
      out: element(),
      wordsIn: element(),
      wordsOut: element(),
      ornamentsIn: element(),
      ornamentsOut: element(),
    };
    paintCatalogueLayers(layers, 'uncover-left', 0.2, size);
    expect(layers.wordsOut.style.zIndex).toBe('1');
    expect(layers.wordsIn.style.zIndex).toBe('2');
    expect(catalogueFrame('uncover-left', 0.2, size).rework?.commands).toHaveLength(16);
    paintCatalogueLayers(layers, 'clock-wipe', 0.2, size);
    expect(layers.wordsOut.style.zIndex).toBe('1');
    expect(layers.wordsIn.style.zIndex).toBe('2');
  });

  it('keeps every effect in Calm but one that flashes, and keeps operator comfort out of the output policy', () => {
    for (const item of PHASE2_TRANSITIONS) {
      for (const interfaceMotion of ['lively', 'calm', 'off']) {
        const extra = { interfaceMotion };
        expect(resolveTransitionKind(item.kind, { movement: 'bold', ...extra })).toBe(item.kind);
        expect(resolveTransitionKind(item.kind, { movement: 'calm', ...extra })).toBe(
          HELD_FADES31.includes(item.kind) ? 'dissolve' : item.kind,
        );
      }
      expect(resolveTransitionKind(item.kind, { movement: 'bold', prefersReducedMotion: true })).toBe(
        'dissolve',
      );
    }
  });

  it('keeps kirtans from word or grapheme choreography while preserving line choreography', () => {
    for (const kind of ['words-drift', 'letters-rise', 'typewriter'] as const)
      expect(resolveTransitionKind(kind, { movement: 'bold', kirtan: true })).toBe('lines-settle');
    expect(resolveTransitionKind('verse-by-verse', { movement: 'bold', kirtan: true })).toBe(
      'verse-by-verse',
    );
  });

  it('restores the original ordering when an interrupted phase-2 uncover becomes a legacy catalogue move', () => {
    const layers = {
      in: element(),
      out: element(),
      wordsIn: element(),
      wordsOut: element(),
      ornamentsIn: element(),
      ornamentsOut: element(),
    };
    paintCatalogueLayers(layers, 'uncover-left', 0.2, size);
    paintCatalogueLayers(layers, 'pull-out', 0.2, size);
    for (const element of [layers.wordsIn, layers.wordsOut, layers.ornamentsIn, layers.ornamentsOut])
      expect(element.style.zIndex).toBe('');
  });

  it('uses Fade when a WebGL transition has no output GPU, ahead of text or tier choreography', () => {
    for (const kind of [
      'gl-ripple',
      'gl-noise',
      'gl-curtain',
      'gl-page',
      'gl-particles',
      'gl-swirl',
      'gl-pixel',
    ] as const) {
      const missing = { movement: 'bold' as const, gpuAvailable: false };
      const present = { movement: 'bold' as const, gpuAvailable: true };
      expect(resolveTransitionKind(kind, missing)).toBe('dissolve');
      expect(resolveTransitionKind(kind, present)).toBe(kind);
    }
  });

  it('gives every new kind Quick, Steady and Slow without exceeding the output deadline', () => {
    for (const item of PHASE2_TRANSITIONS) {
      const paces = (['quick', 'steady', 'slow'] as const).map((speed) =>
        phase2TransitionPace(item.kind, speed),
      );
      expect(paces).toEqual([...paces].sort((a, b) => a - b));
      expect(paces.every((ms) => Number.isInteger(ms) && ms >= 300 && ms <= phase2Maximum30(item.kind))).toBe(
        true,
      );
      if (item.kind === 'soft-cut') expect(paces).toEqual([540, 900, 1440]);
    }
  });

  it('preserves complete Gujarati grapheme clusters and all original characters', async () => {
    const reveal = (await import('./reveal')) as unknown as {
      graphemeUnits?: (text: string, locale?: string) => string[];
    };
    expect(reveal.graphemeUnits, 'grapheme effects need native cluster segmentation').toBeTypeOf('function');
    if (!reveal.graphemeUnits) return;
    const text = 'શ્રી સ્વામિનારાયણ · Grace';
    const units = reveal.graphemeUnits(text, 'gu');
    expect(units.join('')).toBe(text);
    expect(units).toContain('શ્રી');
    expect(units.length).toBeLessThan(Array.from(text).length);
  });
});
