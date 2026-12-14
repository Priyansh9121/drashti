import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MotionChoice } from './AppearanceDialog';

describe('the Motion setting', () => {
  it('offers Bold, Calm and Reduced in that order, independently of colour combinations', () => {
    const html = renderToStaticMarkup(createElement(MotionChoice, { motion: 'calm' }));
    expect(html).toContain('>Motion<');
    expect(html).toMatch(/>Bold<[\s\S]*>Calm<[\s\S]*>Reduced</u);
    expect(html).not.toMatch(/>Lively<|>Off<|data-appearance|data-choice=/u);
    expect(html.match(/role="radio"/gu)).toHaveLength(3);
  });

  it('preserves every saved setting as the sole checked radio and keyboard tab stop', () => {
    for (const motion of ['lively', 'calm', 'off'] as const) {
      const html = renderToStaticMarkup(createElement(MotionChoice, { motion }));
      const selected = [...html.matchAll(/<button\b([^>]*)>/gu)].filter((match) =>
        match[1]?.includes('aria-checked="true"'),
      );
      expect(selected).toHaveLength(1);
      expect(selected[0]?.[1]).toContain(`data-motion-choice="${motion}"`);
      expect(selected[0]?.[1]).toContain('tabindex="0"');
      expect(html.match(/tabindex="-1"/gu)).toHaveLength(2);
    }
  });
});
