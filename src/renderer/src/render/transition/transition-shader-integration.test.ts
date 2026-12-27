import { describe, expect, it } from 'vitest';
import source from '../slide/SlideLayerView.tsx?raw';
import painter from './catalogue-paint.ts?raw';
import { TRANSITION_KINDS, TRANSITION_NAMES } from '../../../../shared/slides/transition-registry';
import {
  PHASE2_TRANSITIONS,
  phase2TransitionPace,
} from '../../../../shared/decks/phase2-transition-registry';
import { HALL_DEPTHS } from '../../../../shared/slides/hall-moves';
import { TRANSITION_REWORKS } from '../../../../shared/slides/transition-reworks';
import { resolveTransitionDuration } from './catalogue-motion';
import { transitionReworkFrame } from './rework/transition-reworks';

describe('all72 production transition routes', () => {
  it('registers all18 reviewed structures in their existing slots instead of the old variant names', () => {
    expect(TRANSITION_KINDS).toHaveLength(81);
    expect(new Set(TRANSITION_KINDS).size).toBe(81);
    expect(TRANSITION_KINDS.slice(67)).toEqual([
      'gold-dust',
      'photo-tunnel',
      'letter-portal',
      'line-drawing',
      'whirlwind',
      'universes',
      'curved-reveal',
      'liquid',
      'fluted-glass',
      'ink-in-water',
      'lens',
      'silk-curtain',
      'dawn',
      'mandir-doors',
    ]);
    for (const item of TRANSITION_REWORKS) {
      expect(TRANSITION_NAMES[item.kind]).toBe(item.name);
      expect(PHASE2_TRANSITIONS.find((row) => row.kind === item.kind)).toEqual(item);
      expect(transitionReworkFrame(item.kind, 0.3, { width: 1280, height: 720 })?.rework.kind).toBe(
        item.kind,
      );
    }
    expect(TRANSITION_REWORKS).toHaveLength(16);
    for (const item of HALL_DEPTHS) {
      expect(TRANSITION_NAMES[item.kind]).toBe(item.name);
      expect(PHASE2_TRANSITIONS.find((row) => row.kind === item.kind)).toEqual(item);
    }
    expect(TRANSITION_NAMES['dip-white']).toBe('Prism ignition');
    expect(TRANSITION_NAMES['soft-cut']).toBe('Negative-space bridge');
  });
  it('keeps reviewedTXR03 at900ms and the original new-transition300ms floor', () => {
    expect(PHASE2_TRANSITIONS.find((item) => item.kind === 'soft-cut')?.durationMs).toBe(900);
    expect(phase2TransitionPace('soft-cut', 'steady')).toBe(900);
    expect(resolveTransitionDuration('soft-cut', 'soft-cut', 900)).toBe(900);
    expect(resolveTransitionDuration('soft-cut', 'soft-cut', 160)).toBe(300);
    expect(resolveTransitionDuration('soft-cut', 'dissolve', 900)).toBe(500);
    expect(resolveTransitionDuration('clock-wipe', 'clock-wipe', 100)).toBe(300);
    expect(resolveTransitionDuration('dissolve', 'dissolve', 160)).toBe(160);
  });
  it('mounts the actual shader component beside native word/ornament parts and feeds it from the production clock', () => {
    expect(source).toContain('<TransitionShaderEffects');
    expect(source).toContain('incomingOrnaments={ornamentsInRef}');
    expect(source).toContain('outgoingOrnaments={ornamentsOutRef}');
    expect(painter).toContain('paintBoundTransitionShader(');
    expect(painter).toContain('frame.gpuProgress');
  });
});
