import { describe, expect, it } from 'vitest';
import {
  PHASE2_TRANSITIONS,
  phase2TransitionPace,
} from '../../../../../shared/decks/phase2-transition-registry';
import { TRANSITION_REWORK_SOURCE_SHA256 } from '../../../../../shared/slides/transition-reworks';
import { repeatSettingsSchema } from '../../../../../shared/playlists/repeat';
import { catalogueFrame } from '../catalogue-paint';
import { resolveTransitionDuration } from '../catalogue-motion';
import poseSource from './transition-rework-poses.ts?raw';
import maskTypes from './transition-rework-types.ts?raw';

describe('latest reviewedR3 reconciliation', () => {
  it('keeps reviewedTXR03 at900ms and restores the original300ms Repeat minimum', () => {
    expect(TRANSITION_REWORK_SOURCE_SHA256).toBe(
      'f2e4a883129a6f6d813624648898a54e7608aaef24422e0cc4a3c0f68fd38540',
    );
    expect(PHASE2_TRANSITIONS.find((item) => item.kind === 'soft-cut')).toMatchObject({
      name: 'Negative-space bridge',
      durationMs: 900,
    });
    expect(phase2TransitionPace('soft-cut', 'steady')).toBe(900);
    expect(resolveTransitionDuration('soft-cut', 'soft-cut', 160)).toBe(300);
    expect(
      repeatSettingsSchema.safeParse({ secondsEach: 3, transition: { kind: 'soft-cut', durationMs: 160 } })
        .success,
    ).toBe(false);
  });
  it('uses reviewed1300ms particles while native words still land by600ms', () => {
    expect(PHASE2_TRANSITIONS.find((item) => item.kind === 'gl-particles')?.durationMs).toBe(1300);
    expect(phase2TransitionPace('gl-particles', 'steady')).toBe(1300);
    const frame = catalogueFrame('gl-particles', 600 / 1300, { width: 1280, height: 720 }, 1300);
    expect(frame.gpuProgress).toBe(1);
    expect(frame.pictures.in).toBeLessThan(1);
    expect(frame.words.in.opacity).toBe(1);
  });
  it('admits only polygon/inset native masks, including at the compiler/type boundary', () => {
    const compiler = poseSource.slice(
      poseSource.indexOf('export function reworkMaskClip'),
      poseSource.indexOf('export function approvedReworkFrame'),
    );
    expect(compiler).not.toMatch(/primitive === 'path'|path\(evenodd|mask\.outer|mask\.inner/u);
    const mask = maskTypes.slice(
      maskTypes.indexOf('export type ReworkMask'),
      maskTypes.indexOf('export interface ReworkSnapshot'),
    );
    expect(mask).not.toMatch(/primitive: 'path'|difference-ellipses/u);
    for (const item of PHASE2_TRANSITIONS.slice(0, 33))
      if (!('shader' in item))
        for (const p of [0, 0.08, 0.21, 0.45, 0.5, 1]) {
          if (['clock-wipe', 'blinds', 'dots-open', 'diamond', 'corner-wipe'].includes(item.kind)) continue;
          const frame = catalogueFrame(item.kind, p, { width: 1280, height: 720 });
          if (frame.rework) expect(frame.words.in.clip).toMatch(/^(?:$|polygon\(|inset\()/u);
        }
  });
  it('keeps the160ms lead-message history under an explicit superseded filename', () => {
    const files = import.meta.glob('../../__fixtures__/soft-cut-lead-160-superseded.json');
    expect(files['../../__fixtures__/soft-cut-lead-160-superseded.json']).toBeDefined();
  });
});
