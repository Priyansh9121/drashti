import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * The six signs of waiting (alpha.31, ui/numbers/waiting.css) at the pace the owner's older computers bear: 30 steps a second at
 * most, whatever the screen does, by place, size, turn and light alone, and only while ui/numbers/Waiting.tsx says so.
 */
const read = (file: string) =>
  readFileSync(new URL(`../../../../src/renderer/src/${file}`, import.meta.url), 'utf8');
const css = read('ui/numbers/waiting.css')
  .replace(/\/\*[\s\S]*?\*\//gu, '')
  .replace('var(--dur-spin)', /--dur-spin: (\w+);/u.exec(read('styles/app.css'))?.[1] ?? '');
const seconds = (words: string) => {
  const [, count = '0', unit] = /([\d.]+)(ms|s)\b/u.exec(words) ?? [];
  return unit === 'ms' ? Number(count) / 1000 : Number(count);
};
const steps = (words: string) => Number(/steps\((\d+)\)/u.exec(words)?.[1] ?? 0);

/** Each movement's stops: where in it (0 to 1), what it says there, and the steps from there on, where it says its own. */
const stops = (name: string) => {
  const body = new RegExp(`@keyframes ${name} \\{((?:[^{}]*\\{[^{}]*\\})+)`, 'u').exec(css)?.[1] ?? '';
  const said = [...body.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].flatMap(([, at = '', says = '']) =>
    at.split(',').map((one) => ({
      at: one.trim() === 'to' ? 1 : parseFloat(one) / 100,
      says: says.replace(/animation-timing-function[^;]*;/u, '').trim(),
      steps: steps(says),
    })),
  );
  return said.sort((a, b) => a.at - b.at);
};
const played = [...css.matchAll(/animation: (wait-[a-z]+) ([^;]+);/gu)].map(([, name = '', how = '']) => ({
  name,
  how,
}));

describe('the signs of waiting', () => {
  it('take 30 steps a second at most', () => {
    expect(played.length).toBeGreaterThan(8);
    for (const { name, how } of played) {
      const all = stops(name);
      expect(all.length, name).toBeGreaterThan(0);
      const from = all[0]?.at === 0 ? all : [{ at: 0, says: '', steps: 0 }, ...all];
      from.slice(1).forEach((to, i) => {
        const was = from[i];
        if (!was || was.says === to.says) return;
        const pace = (was.steps || steps(how)) / ((to.at - was.at) * seconds(how));
        expect(pace, `${name} up to ${String(to.at)}`).toBeGreaterThan(0);
        expect(pace, `${name} up to ${String(to.at)}`).toBeLessThanOrEqual(30.01);
      });
    }
  });

  it('move only while they are said to, and by nothing that has the page laid out or painted anew', () => {
    for (const [, selectors = '', body = ''] of css
      .replace(/@keyframes [^{]+\{(?:[^{}]*\{[^{}]*\})+\s*\}/gu, '')
      .matchAll(/([^{}]+)\{([^{}]*)\}/gu))
      if (body.includes('animation: wait')) expect(selectors.trim()).toContain('[data-going]');
    for (const { name } of played)
      for (const { says } of stops(name))
        expect(says).toMatch(/^(?:rotate|translate|scale|opacity): [^;]+;$/u);
  });

  it('are drawn in the colour of the words beside them', () => {
    expect(css).toContain('stroke: currentColor;');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|oklch|rgb/iu);
  });
});
