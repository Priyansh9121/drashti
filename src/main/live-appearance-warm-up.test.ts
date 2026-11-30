import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('the first-live pipeline warm-up', () => {
  it('mounts only in the existing operator LIVE warm-up drawing', () => {
    const code = readFileSync(join(__dirname, '../renderer/src/render/WarmUp.tsx'), 'utf8');
    expect(code).toMatch(/page === 'live' && <LiveAppearanceWarmUp \/>/u);
    expect(code.indexOf('<LiveAppearanceWarmUp')).toBeGreaterThan(code.indexOf('data-warm-drawing'));
    expect(code.indexOf('<LiveAppearanceWarmUp')).toBeLessThan(code.indexOf('data-warm-cover'));
  });
});
