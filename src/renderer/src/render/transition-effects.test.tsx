import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

async function sweep() {
  const load = import.meta.glob('./transition-effects.tsx')['./transition-effects.tsx'];
  expect(load, 'Light sweep shares its exact gradient with the covered warm-up').toBeDefined();
  if (!load) throw new Error('The shared light sweep is absent.');
  return (await load()) as { TransitionSweep: ComponentType<{ width: number; warm?: boolean }> };
}

describe('the Light sweep drawing and warm-up', () => {
  it('starts invisible on air and draws the same static gradient visibly under the warm-up cover', async () => {
    const { TransitionSweep } = await sweep();
    const live = renderToStaticMarkup(createElement(TransitionSweep, { width: 1920 }));
    const warm = renderToStaticMarkup(createElement(TransitionSweep, { width: 1920, warm: true }));
    expect(live).toContain('opacity:0;');
    expect(warm).toContain('opacity:0.32;');
    expect(warm).toContain('data-warm-transition-sweep');
    for (const html of [live, warm]) {
      expect(html).toContain('linear-gradient(90deg, transparent, var(--color-fg, white), transparent)');
      expect(html).toContain('width:345.59999999999997px;');
      expect(html).not.toMatch(/filter:|mask:|border-radius:/u);
    }
  });

  it('warms that gradient even when the page starts with local reduced motion', async () => {
    const { TransitionSweep } = await sweep();
    const normal = renderToStaticMarkup(createElement(TransitionSweep, { width: 1280, warm: true }));
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    expect(renderToStaticMarkup(createElement(TransitionSweep, { width: 1280, warm: true }))).toBe(normal);
    expect(normal).toContain('opacity:0.32;');
  });
});
