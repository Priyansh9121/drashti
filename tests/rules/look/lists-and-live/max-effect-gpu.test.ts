import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../src/shared/screens/capability-profile';

/*
 * sc-plow, B011: the capability probe (render/warm-up/capability.ts) reads the GPU the Max effects will draw on only if it
 * asks Chromium the same power preference they ask. On a dual-GPU Intel Mac 'low-power' (and 'default') is the
 * Intel GPU, 'high-performance' the AMD one: a probe asking other than the effects would tier the wrong GPU.
 * Here, beside the other tests that read the renderer's source (shared code reads no files).
 */

describe('the GPU the Max effects draw on (B011)', () => {
  it('the probe asks the power preference every Max effect asks, so it is made on the GPU they draw on', () => {
    expect(MAX_EFFECT_POWER_PREFERENCE).toBe('low-power');
    const render = join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src');
    const asked: string[] = [];
    for (const file of readdirSync(render, { recursive: true, encoding: 'utf8' })) {
      if (!/\.tsx?$/u.test(file) || /\.test\.tsx?$/u.test(file)) continue;
      const text = readFileSync(join(render, file), 'utf8');
      for (const m of text.matchAll(/powerPreference:\s*([^,;\n}]+)/gu))
        asked.push(`${file}: ${(m[1] ?? '').trim()}`);
    }
    // The Max effect backends, and the probe itself (by name).
    for (const backend of ['max-ornament-backend.ts', 'output-effect-three.ts'])
      expect(
        asked.some((a) => a.endsWith(`${backend}: '${MAX_EFFECT_POWER_PREFERENCE}'`)),
        backend,
      ).toBe(true);
    for (const named of ['capability.ts', 'hall-moves.ts'])
      expect(
        asked.some((a) => a.endsWith(`${named}: MAX_EFFECT_POWER_PREFERENCE`)),
        named,
      ).toBe(true);
    // None asks another GPU.
    expect(
      asked.filter(
        (a) => !a.endsWith(`'${MAX_EFFECT_POWER_PREFERENCE}'`) && !a.endsWith('MAX_EFFECT_POWER_PREFERENCE'),
      ),
    ).toEqual([]);
  });
});
