import { describe, expect, it } from 'vitest';
import { nativeTemplateFitBox29 } from './template-native-fit';
import { fitTogether } from '../../letters/shrink-to-fit';
describe('native template measured typography fitting', () => {
  it('uses the existing batched fitter with real measure callbacks, then reports design-space height', () => {
    const style = { fontSize: '', lineHeight: '' };
    const results: unknown[] = [];
    const box = nativeTemplateFitBox29(
      {
        id: 'native-name',
        heightLimit: 120,
        sourceHeightScale: 0.5,
        sourceFontSize: 40,
        sourceLineHeight: 60,
        style,
        width: () => 100,
        scrollWidth: () => Number.parseFloat(style.fontSize) * 5,
        scrollHeight: () => Number.parseFloat(style.lineHeight) * 2,
        connected: () => true,
      },
      (...value) => results.push(value),
    );
    expect(box).not.toBeNull();
    if (box) fitTogether([box]);
    expect(Number.parseFloat(style.fontSize)).toBeLessThanOrEqual(20);
    expect(Number.parseFloat(style.fontSize)).toBeGreaterThan(19.9);
    expect(results).toHaveLength(1);
    expect(results[0]).toEqual(['native-name', Number.parseFloat(style.lineHeight) * 4, false]);
  });
  it('refuses invalid dimensions and does not report an unmounted word', () => {
    const base = {
      id: 'name',
      heightLimit: 120,
      sourceHeightScale: 1,
      sourceFontSize: 20,
      sourceLineHeight: 30,
      style: { fontSize: '', lineHeight: '' },
      width: () => 200,
      scrollWidth: () => 20,
      scrollHeight: () => 30,
      connected: () => false,
    };
    expect(nativeTemplateFitBox29({ ...base, sourceHeightScale: 0 }, () => undefined)).toBeNull();
    let called = false;
    const box = nativeTemplateFitBox29(base, () => {
      called = true;
    });
    if (box) fitTogether([box]);
    expect(called).toBe(false);
  });
  it('does not emit a nonfinite native height into the authored floor layout', () => {
    let called = false;
    const box = nativeTemplateFitBox29(
      {
        id: 'bad-layout',
        heightLimit: 120,
        sourceHeightScale: 1,
        sourceFontSize: 20,
        sourceLineHeight: 30,
        style: { fontSize: '', lineHeight: '' },
        width: () => 200,
        scrollWidth: () => 20,
        scrollHeight: () => NaN,
        connected: () => true,
      },
      () => {
        called = true;
      },
    );
    box?.settle(1, false);
    expect(called).toBe(false);
  });
});
