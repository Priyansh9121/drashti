import { describe, expect, it } from 'vitest';
import type { Movement } from '../../../../shared/controls/looks';
import type { TransitionKind } from '../../../../shared/slides/model';

interface Policy {
  movement: Movement;
  prefersReducedMotion?: boolean;
  kirtan?: boolean;
  sharedRefrain?: boolean;
}

async function selection() {
  const modules = import.meta.glob('./catalogue-motion.ts');
  const load = modules['./catalogue-motion.ts'];
  expect(load, 'the catalogue adapts the shared motion policy for every drawing surface').toBeDefined();
  if (!load) throw new Error('the catalogue motion selector is absent');
  return (await load()) as {
    resolveTransitionKind: (kind: TransitionKind, policy: Policy) => TransitionKind;
  };
}

describe('catalogue slide motion selection', () => {
  it('plays a chosen change on both Movements and ignores an unrelated operator comfort choice', async () => {
    const { resolveTransitionKind } = await selection();
    const kind = 'whip-pan';
    for (const interfaceMotion of ['lively', 'calm', 'off']) {
      const bold = { movement: 'bold' as const, interfaceMotion };
      const calm = { movement: 'calm' as const, interfaceMotion };
      expect(resolveTransitionKind(kind, bold)).toBe(kind);
      expect(resolveTransitionKind(kind, calm)).toBe(kind);
    }
  });

  it('makes the local reduced-motion preference a Fade ahead of group Movement and kirtan fallbacks', async () => {
    const { resolveTransitionKind } = await selection();
    for (const movement of ['bold', 'calm'] as const)
      expect(
        resolveTransitionKind('crash-zoom', {
          movement,
          prefersReducedMotion: true,
          kirtan: true,
        }),
      ).toBe('dissolve');
  });

  it('plays every approved kept Pro effect in Calm where it is chosen, with a kirtan’s own fallbacks (alpha.31)', async () => {
    const { resolveTransitionKind } = await selection();
    const calm = { movement: 'calm', kirtan: true } as const;
    for (const kind of ['iris', 'line-cascade'] as const)
      expect(resolveTransitionKind(kind, calm)).toBe(kind);
    for (const kind of ['word-rise', 'words'] as const)
      expect(resolveTransitionKind(kind, calm), kind).toBe('line-cascade');
    expect(resolveTransitionKind('refrain-hold', calm)).toBe('focus-pull');
    expect(resolveTransitionKind('refrain-hold', { ...calm, sharedRefrain: true })).toBe('refrain-hold');
  });

  it('plays Crash zoom, Impact cut and Soft flare in Calm too, now that none of them is a flash (alpha.31, 25 Dec)', async () => {
    const { resolveTransitionKind } = await selection();
    for (const kind of ['crash-zoom', 'impact-cut', 'soft-flare'] as const)
      for (const kirtan of [true, false])
        expect(resolveTransitionKind(kind, { movement: 'calm', kirtan }), kind).toBe(
          kirtan && kind === 'crash-zoom' ? 'line-cascade' : kind,
        );
  });

  it('maps both word-by-word kinds and Crash zoom on a kirtan to the new Line cascade', async () => {
    const { resolveTransitionKind } = await selection();
    for (const kind of ['word-rise', 'words', 'crash-zoom'] as const) {
      expect(resolveTransitionKind(kind, { movement: 'bold', kirtan: true })).toBe('line-cascade');
      expect(resolveTransitionKind(kind, { movement: 'bold', kirtan: false })).toBe(kind);
    }
  });

  it('holds a refrain only when both kirtan slides share one, otherwise using Focus pull', async () => {
    const { resolveTransitionKind } = await selection();
    const kind = 'refrain-hold';
    for (const policy of [
      { movement: 'bold', kirtan: false, sharedRefrain: true },
      { movement: 'bold', kirtan: true, sharedRefrain: false },
      { movement: 'bold', kirtan: true },
    ] satisfies Policy[])
      expect(resolveTransitionKind(kind, policy)).toBe('focus-pull');
    expect(resolveTransitionKind(kind, { movement: 'bold', kirtan: true, sharedRefrain: true })).toBe(kind);
  });
});
