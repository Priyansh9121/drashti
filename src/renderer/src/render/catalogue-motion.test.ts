import { describe, expect, it } from 'vitest';
import type { Movement } from '../../../shared/looks';
import type { TransitionKind } from '../../../shared/model';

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
  it('uses the existing group Movement and ignores an unrelated operator comfort choice', async () => {
    const { resolveTransitionKind } = await selection();
    const kind = 'whip-pan';
    for (const interfaceMotion of ['lively', 'calm', 'off']) {
      const bold = { movement: 'bold' as const, interfaceMotion };
      const calm = { movement: 'calm' as const, interfaceMotion };
      expect(resolveTransitionKind(kind, bold)).toBe(kind);
      expect(resolveTransitionKind(kind, calm)).toBe('dissolve');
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

  it('makes every approved kept Pro effect a Fade in Calm, including the earlier seven catalogue choices', async () => {
    const { resolveTransitionKind } = await selection();
    for (const kind of ['iris', 'line-cascade', 'word-rise', 'refrain-hold'] as const)
      expect(resolveTransitionKind(kind, { movement: 'calm', kirtan: true })).toBe('dissolve');
  });

  it("makes a kirtan's word by word a Fade in Calm, as its Line cascade is", async () => {
    const { resolveTransitionKind } = await selection();
    for (const kind of ['word-rise', 'words', 'crash-zoom', 'line-cascade'] as const)
      expect(resolveTransitionKind(kind, { movement: 'calm', kirtan: true }), kind).toBe('dissolve');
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
