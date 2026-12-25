import { describe, expect, it } from 'vitest';
import type { TemplatePaintPose29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-frame';
import {
  prepareTemplatePaint29,
  paintTemplateParts29,
  type TemplatePaintStyle29,
  type TemplatePaintTarget29,
  type TemplatePaintBinding29,
} from './template-paint';

const clock = { alpha: 1, loopMode: null, loopScale: 0, loopProgress: null } as const;
const style = (): TemplatePaintStyle29 => ({
  opacity: '',
  transform: '',
  clipPath: '',
  strokeDashoffset: '',
  strokeDasharray: '',
  transformBox: '',
  transformOrigin: '',
});
const pose = (change: Partial<TemplatePaintPose29> = {}): TemplatePaintPose29 => ({
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  rotateZ: 0,
  opacity: 1,
  strokeProgress: 1,
  aperture: 1,
  lightProgress: 0,
  ...change,
});
function scene() {
  const attributes = new Map<string, string>();
  const shape = {
    style: style(),
    setAttribute: (key: string, value: string) => {
      attributes.set(key, value);
    },
  };
  const light = {
    style: style(),
    setAttribute: (key: string, value: string) => {
      attributes.set('light.' + key, value);
    },
  };
  const part = (
    id: string,
    role: TemplatePaintTarget29['role'],
    ground: string | null = null,
    follows: string | null = null,
  ): TemplatePaintTarget29 => ({ id, role, style: style(), ground, follows, shape: null, light: null });
  const rail = { ...part('rail', 'paint'), shape, light };
  const floor = part('floor', 'ground');
  floor.style.transform = 'translateX(4px)';
  const name = part('name', 'words', 'floor');
  const logo = part('user-picture', 'logo', 'floor', 'name');
  const root = { style: style(), isConnected: true };
  const ornaments = { style: style() };
  return {
    root,
    ornaments,
    rail,
    floor,
    name,
    logo,
    shape,
    light,
    attributes,
    targets: [rail, floor, name, logo],
  };
}
function bind(s: ReturnType<typeof scene>): TemplatePaintBinding29 {
  const result = prepareTemplatePaint29(s.root, s.targets, s.ornaments);
  expect(result).not.toBeNull();
  if (!result) throw new Error('Existing style targets must bind');
  return result;
}

describe('typed paint styles, not a simulated browser or pixel verdict', () => {
  it('caches existing target identity and normalizes path units without a layout interface', () => {
    const s = scene(),
      b = bind(s);
    expect(b.targets.size).toBe(4);
    expect(b.targets.get('name')).toBe(s.name);
    expect(s.attributes.get('pathLength')).toBe('1');
    expect(s.attributes.get('light.pathLength')).toBe('1');
  });
  it('moves only paint and bounds words and their own-logo opacity by the reading ground', () => {
    const s = scene(),
      b = bind(s);
    expect(
      paintTemplateParts29(
        b,
        new Map([
          [
            'rail',
            pose({
              x: 12,
              rotateZ: 10,
              scaleX: 0.8,
              aperture: 0.4,
              strokeProgress: 0.25,
              lightProgress: 0.5,
            }),
          ],
          ['floor', pose({ opacity: 0.4, x: 99, scaleX: 0.1 })],
          ['name', pose({ opacity: 0.8, x: 200, scaleX: 3, aperture: 0 })],
        ]),
        clock,
      ),
    ).toBe(true);
    expect(s.rail.style.transform).toContain('12px');
    expect(s.rail.style.clipPath).not.toBe('');
    expect(s.floor.style.transform).toBe('translateX(4px)');
    expect(s.name.style.transform).toBe('');
    expect(s.name.style.clipPath).toBe('');
    expect(s.name.style.opacity).toBe('0.4');
    expect(s.logo.style.opacity).toBe('0.4');
    expect(s.shape.style.strokeDashoffset).toBe('0.75');
  });
  it('clears ended phase paint without changing native static floor placement', () => {
    const s = scene(),
      b = bind(s);
    paintTemplateParts29(b, new Map([['rail', pose({ x: 30, aperture: 0.1, lightProgress: 0.5 })]]), clock);
    expect(paintTemplateParts29(b, new Map(), clock)).toBe(true);
    expect(s.rail.style.transform).toBe('');
    expect(s.rail.style.clipPath).toBe('');
    expect(s.light.style.opacity).toBe('0');
    expect(s.floor.style.transform).toBe('translateX(4px)');
  });
  it('holds all word/logo/ground poses during Bold loops and uses only opacity in Calm', () => {
    const s = scene(),
      b = bind(s);
    const badWordLoop = new Map([
      ['rail', pose({ x: 10 })],
      ['name', pose({ opacity: 0, x: 99 })],
      ['floor', pose({ opacity: 0 })],
    ]);
    expect(
      paintTemplateParts29(b, badWordLoop, { ...clock, loopMode: 'paint', loopScale: 1, loopProgress: 0.5 }),
    ).toBe(true);
    expect(s.name.style.opacity).toBe('1');
    expect(s.logo.style.opacity).toBe('1');
    expect(
      paintTemplateParts29(b, badWordLoop, {
        ...clock,
        loopMode: 'opacity',
        loopScale: 0.03,
        loopProgress: 0.5,
      }),
    ).toBe(true);
    expect(s.rail.style.transform).toBe('');
    expect(s.ornaments.style.opacity).toBe('0.97');
    expect(s.name.style.transform).toBe('');
  });
  it('rejects broken target relations and nonfinite frames before any style is changed', () => {
    const s = scene();
    expect(prepareTemplatePaint29(s.root, [{ ...s.name, ground: 'missing' }], s.ornaments)).toBeNull();
    expect(prepareTemplatePaint29(s.root, [...s.targets, s.rail], s.ornaments)).toBeNull();
    const b = bind(s);
    expect(paintTemplateParts29(b, new Map([['rail', pose({ x: Number.NaN })]]), clock)).toBe(false);
    expect(s.rail.style.transform).toBe('');
  });
});
