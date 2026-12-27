import { describe, expect, it } from 'vitest';
import fixture from '../../__fixtures__/transition-reworks-approved-r3.json';
import { PHASE2_TRANSITIONS } from '../../../../../shared/decks/phase2-transition-registry';
import { TRANSITION_KINDS } from '../../../../../shared/slides/model';
import { HALL_DEPTHS } from '../../../../../shared/slides/hall-moves';
import {
  isTransitionRework,
  TRANSITION_REWORK_SOURCE_SHA256,
  TRANSITION_REWORKS,
} from '../../../../../shared/slides/transition-reworks';
import { transitionReworkFrame, transitionReworkSnapshot } from './transition-reworks';
import { catalogueFrame } from '../catalogue-paint';
import { resolveTransitionKind } from '../catalogue-motion';
import { phase2UnitFrame } from '../transitions-phase2';

describe('the reviewed R3 structures and owner-directed word timing preserve the same eighteen slots', () => {
  it('releases every native word mask at the600ms deadline even for saved millisecond paces between presets', () => {
    for (const item of TRANSITION_REWORKS)
      for (let durationMs = 1201; durationMs <= 1500; durationMs++) {
        const words = transitionReworkFrame(
          item.kind,
          600 / durationMs,
          { width: 1920, height: 1080 },
          durationMs,
        )?.words;
        expect(words?.in, `${item.kind} ${durationMs}ms`).toMatchObject({
          opacity: 1,
          transform: '',
          clip: '',
        });
        expect(words?.out.opacity, `${item.kind} ${durationMs}ms`).toBe(0);
      }
  });
  it.each(TRANSITION_REWORKS)(
    'routes the actual catalogue to the replacement structure for $kind',
    (item) => {
      expect(catalogueFrame(item.kind, 0.3, { width: 1280, height: 720 })).toHaveProperty(
        'rework.kind',
        item.kind,
      );
    },
  );
  it.each(HALL_DEPTHS)(
    'draws $kind, the other two, as whole slides on the graphics chip, and as the existing Fade without one',
    ({ kind }) => {
      for (const movement of ['bold', 'calm'] as const) {
        expect(resolveTransitionKind(kind, { movement })).toBe(kind);
        expect(resolveTransitionKind(kind, { movement, gpuAvailable: false })).toBe('dissolve');
      }
      const frame = catalogueFrame(kind, 0.3, { width: 1280, height: 720 });
      expect(frame).not.toHaveProperty('rework');
      expect(frame.gpu).toBe(kind);
      expect(transitionReworkSnapshot(kind, 0.3)).toBeUndefined();
    },
  );
  it('does not leave the old per-unit translation running under stationary native-word entry', () => {
    for (const kind of ['lines-settle', 'words-drift', 'slide-up'])
      expect(phase2UnitFrame(kind, 'in', 0.2, 0, 10, { width: 1920, height: 1080 })).toMatchObject({
        opacity: 1,
        transform: '',
        clip: '',
      });
  });
  it('pins the approved source and retains all40 new IDs and the27 original slots', () => {
    expect(fixture.sourceSha256).toBe(TRANSITION_REWORK_SOURCE_SHA256);
    expect(fixture.items.map((item) => item.id).filter((kind) => !isTransitionRework(kind))).toEqual(
      HALL_DEPTHS.map((item) => item.kind),
    );
    expect(PHASE2_TRANSITIONS).toHaveLength(54);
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
  });
  it.each(fixture.items)('publishes the approved name/tier/pace for $id', (item) => {
    expect(PHASE2_TRANSITIONS.find((row) => row.kind === item.id)).toMatchObject({
      name: item.name,
      tier: item.tier,
      durationMs: item.defaultMs,
    });
  });
  it.each(fixture.items.filter((item) => isTransitionRework(item.id)))(
    'ports the approved abstract geometry and native word poses for $id',
    (item) => {
      for (const sample of item.sampleFrames)
        expect(transitionReworkSnapshot(item.id, sample.p)).toEqual(sample);
    },
  );
  it.each(TRANSITION_REWORKS)(
    'seeks $kind deterministically, keeps pictures untransformed, and restores words',
    (item) => {
      const size = { width: 1920, height: 1080 };
      const frame = transitionReworkFrame(item.kind, 0.3, size);
      expect(frame).toBeDefined();
      if (!frame) return;
      expect(frame).toEqual(transitionReworkFrame(item.kind, 0.3, size));
      expect(Object.keys(frame.pictures).sort()).toEqual(['in', 'out']);
      expect(frame.pictures.in + frame.pictures.out).toBeCloseTo(1, 10);
      expect(frame.flash).toBe(0);
      expect(frame.rework.commands.length).toBeGreaterThan(0);
      const settled = transitionReworkFrame(item.kind, 0.5, size);
      expect(settled?.words.in).toMatchObject({ opacity: 1, transform: '', clip: '' });
      expect(settled?.words.out.opacity).toBe(0);
      expect(transitionReworkSnapshot(item.kind, 1)?.decoration.every((node) => node.opacity === 0)).toBe(
        true,
      );
    },
  );
});
