import { describe, expect, it } from 'vitest';
import * as catalogue from '../designs/lower-third-designs-29';
import previous from '../../__fixtures__/lower-third-tier-templates-29.json';

const exported = (name: string): unknown => Reflect.get(catalogue, name);
const callable = (value: unknown): value is (input: unknown) => unknown => typeof value === 'function';
const guard = (name: string) => {
  const candidate = exported(name);
  expect(candidate, name).toBeTypeOf('function');
  return callable(candidate) ? (value: unknown): unknown => candidate(value) : undefined;
};

describe('the one exact200 registration projection from reviewed catalogue data', () => {
  it('exposes200 exact immutable style/animation/name bindings without a second tier table', () => {
    const bindings = exported('TEMPLATE_REGISTRATIONS_29');
    expect(Array.isArray(bindings)).toBe(true);
    if (!Array.isArray(bindings)) return;
    expect(bindings).toHaveLength(200);
    expect(Object.isFrozen(bindings)).toBe(true);
    expect(bindings).toEqual(
      catalogue.NEW_LOWER_THIRD_TEMPLATES_29.map((template) => ({
        style: template.input.look.style,
        animation: template.input.animation,
        name: template.name,
      })),
    );
    const rows: readonly unknown[] = bindings;
    for (const row of rows) {
      expect(Object.isFrozen(row)).toBe(true);
      expect(typeof row).toBe('object');
      expect(row).not.toBeNull();
      if (row !== null && typeof row === 'object') expect(Object.hasOwn(row, 'tier')).toBe(false);
    }
  });

  it('recognises every exact style and its animation, never a prefix or proposal alias', () => {
    const style = guard('isTemplateStyle29');
    const animation = guard('isTemplateAnimation29');
    const name = guard('templateStyleName29');
    if (!style || !animation || !name) return;
    for (const template of catalogue.NEW_LOWER_THIRD_TEMPLATES_29) {
      expect(style(template.input.look.style)).toBe(true);
      expect(animation(template.input.animation)).toBe(true);
      expect(name(template.input.look.style)).toBe(template.name);
    }
    for (const old of previous.previousTemplates) {
      expect(style(old.input.look.style)).toBe(false);
      const stillCanonical = catalogue.NEW_LOWER_THIRD_TEMPLATES_29.some(
        (template) => template.input.animation === old.input.animation,
      );
      expect(animation(old.input.animation)).toBe(stillCanonical);
    }
  });

  it('rejects hostile/non-string/unregistered membership without coercion or a throw', () => {
    const style = guard('isTemplateStyle29');
    const animation = guard('isTemplateAnimation29');
    const name = guard('templateStyleName29');
    if (!style || !animation || !name) return;
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const hostile = {
      toString() {
        throw new Error('never coerce a membership key');
      },
    };
    for (const unknown of [
      null,
      undefined,
      {},
      [],
      1,
      Symbol('unknown'),
      hostile,
      revoked.proxy,
      'box',
      'lt29-unregistered',
      '__proto__',
      'constructor',
      'toString',
    ]) {
      expect(style(unknown)).toBe(false);
      expect(animation(unknown)).toBe(false);
      expect(name(unknown)).toBeUndefined();
    }
  });
});
