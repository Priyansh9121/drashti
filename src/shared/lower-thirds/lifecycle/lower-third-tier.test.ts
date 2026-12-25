import { describe, expect, it } from 'vitest';
import original from '../../__fixtures__/lower-third-legacy-inputs-29.json';
import additions from '../../__fixtures__/lower-third-tier-templates-29.json';
import { resolveLowerThirdTier } from './lower-third-tier';

const MAX_LEGACY = new Set([
  'golden-streak',
  'glass-ribbon',
  'ember-gather',
  'light-rays',
  'diya-flame',
  'golden-lotus',
]);
const policy = (tier: string) => ({
  tier,
  loop: tier !== 'standard',
  takeover: tier === 'standard' ? 'none' : 'morph',
  gpuFallback: tier === 'max' ? 'pro' : null,
  drawing: 'tiered',
});
const legacyDrawing = {
  tier: 'standard',
  loop: false,
  takeover: 'none',
  gpuFallback: null,
  drawing: 'alpha28',
};
const saved = (animation: string, style = 'box', motion = 'none') => ({ animation, look: { style, motion } });

describe('one canonical tier resolver for saved lower thirds without a templateId', () => {
  it.each(original)(
    'resolves original $id by saved animation/look under an unrelated UUID',
    ({ id, input }) => {
      const tier = id === 'glass' ? 'standard' : MAX_LEGACY.has(id) ? 'max' : 'pro';
      const record = {
        ...input,
        id: '8cc06266-6341-449e-910c-000000000001',
        lines: ['User name', 'વપરાશકર્તાની ભૂમિકા'],
        logo: { media: '8cc06266-6341-449e-910c-000000000002', fit: 'contain' },
        look: { ...input.look, text: '#123456', font: 'Noto Sans', size: 7, bottom: 12 },
      };
      const before = JSON.stringify(record);
      expect(resolveLowerThirdTier(record)).toEqual(policy(tier));
      expect(JSON.stringify(record)).toBe(before);
    },
  );

  it.each(additions.templates)(
    'resolves new $id from stored style/animation without enabling registration',
    ({ id, tier, input }) => {
      expect(resolveLowerThirdTier({ ...input, id: 'saved-uuid-' + id })).toEqual(policy(tier));
    },
  );

  it.each(additions.reviewedAnimations)(
    'uses the effective reviewed-animation tier for $id',
    ({ id, tier }) => {
      expect(resolveLowerThirdTier(saved(id))).toEqual(policy(tier));
    },
  );

  it.each(additions.previousTemplates)(
    'preserves the previous policy API for renamed proposal $id',
    ({ id, tier, input }) => {
      expect(resolveLowerThirdTier({ ...input, id: 'previous-uuid-' + id })).toEqual(policy(tier));
    },
  );

  it('recognises whole fades as still, independent line fades as animated, and native moving looks as Pro', () => {
    for (const speed of ['quick', 'steady', 'slow'])
      expect(resolveLowerThirdTier(saved('fade-' + speed))).toEqual(policy('standard'));
    expect(resolveLowerThirdTier(saved('line-fade-band-fade-steady'))).toEqual(policy('pro'));
    expect(resolveLowerThirdTier(saved('fade-steady', 'glass', 'glow'))).toEqual(policy('pro'));
    expect(resolveLowerThirdTier({ animation: 'fade-steady', look: {} })).toEqual(policy('standard'));
  });

  it('includes the separately saved exit and Max look construction when deciding capabilities', () => {
    expect(resolveLowerThirdTier({ ...saved('fade-steady'), outAnimation: 'slide-left-steady' })).toEqual(
      policy('pro'),
    );
    expect(resolveLowerThirdTier({ ...saved('fade-steady'), outAnimation: 'lt28-golden-streak' })).toEqual(
      policy('max'),
    );
    const max = additions.templates.find((item) => item.tier === 'max');
    expect(max).toBeDefined();
    if (max) expect(resolveLowerThirdTier({ ...max.input, animation: 'fade-steady' })).toEqual(policy('max'));
  });

  it('ignores UUID/templateId/tier claims and keeps all user look and logo data untouched', () => {
    expect(
      resolveLowerThirdTier({
        ...saved('lt28-golden-streak'),
        id: 'glass',
        templateId: 'glass',
        tier: 'standard',
      }),
    ).toEqual(policy('max'));
    expect(
      resolveLowerThirdTier({
        ...saved('fade-steady'),
        id: 'golden-lotus',
        templateId: 'golden-lotus',
        tier: 'max',
        look: { style: 'box', gpu: true, three: true },
      }),
    ).toEqual(policy('standard'));
  });

  it.each([
    null,
    undefined,
    true,
    1,
    1n,
    'lt28-golden-streak',
    Symbol('input'),
    [],
    {},
    { animation: 'slide-left-steady' },
    { look: {} },
    { animation: null, look: {} },
    { animation: 'future-animation', look: { style: 'box' } },
    { animation: 'fade-unregistered', look: {} },
    { animation: 'lt29-motion-unregistered', look: {} },
    { animation: 'fade-steady', look: { style: 'unknown-3d' } },
    { animation: 'fade-steady', look: { motion: 'future-motion' } },
    { animation: 'fade-steady', look: { style: null } },
    { animation: 'fade-steady', look: { motion: [] } },
    { animation: 'fade-steady', look: null },
    { animation: 'fade-steady', look: [] },
    { animation: 'fade-steady', outAnimation: 'unknown-out', look: {} },
    { animation: 'toString', look: {} },
    { animation: 'constructor', look: { style: '__proto__' } },
  ])('keeps unknown/partial input on its alpha28 drawing without added behavior: %#', (input) => {
    expect(resolveLowerThirdTier(input)).toEqual(legacyDrawing);
  });

  it('does not invoke getters, inherit forged fields or throw on hostile/revoked proxies', () => {
    let reads = 0;
    const accessor = Object.defineProperty({}, 'animation', {
      get() {
        reads++;
        throw new Error('untrusted getter');
      },
    });
    const lookAccessor = {
      animation: 'fade-steady',
      look: Object.defineProperty({}, 'style', {
        get() {
          reads++;
          throw new Error('untrusted look getter');
        },
      }),
    };
    const throwing = new Proxy(
      {},
      {
        getOwnPropertyDescriptor() {
          throw new Error('untrusted proxy');
        },
      },
    );
    const revocable = Proxy.revocable({}, {});
    revocable.revoke();
    for (const record of [
      accessor,
      lookAccessor,
      throwing,
      revocable.proxy,
      Object.create(saved('lt28-golden-streak')),
    ]) {
      expect(() => resolveLowerThirdTier(record)).not.toThrow();
      expect(resolveLowerThirdTier(record)).toEqual(legacyDrawing);
    }
    expect(reads).toBe(0);
    const ignored = Object.defineProperty(saved('fade-steady'), 'id', {
      get() {
        reads++;
        throw new Error('ignored UUID getter');
      },
    });
    expect(resolveLowerThirdTier(ignored)).toEqual(policy('standard'));
    expect(reads).toBe(0);
  });

  it('supports frozen and null-prototype data, and returns an immutable reusable policy', () => {
    const look = Object.create(null) as Record<string, unknown>;
    look['style'] = 'glass';
    const input = Object.freeze({
      animation: 'fade-steady',
      look: Object.freeze(look),
    });
    const result = resolveLowerThirdTier(input);
    expect(result).toEqual(policy('standard'));
    expect(Object.isFrozen(result)).toBe(true);
    expect(resolveLowerThirdTier(input)).toBe(result);
  });
});
