import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LIVE_WARM_GRADIENTS, LiveAppearanceWarmUp } from './LiveAppearanceWarmUp';

describe('the live-appearance warm-up drawing', () => {
  it('draws all three observed gradient programs in opaque/clear, whole/half-pixel, icon/plain tiles', () => {
    const html = renderToStaticMarkup(createElement(LiveAppearanceWarmUp));
    expect(Object.keys(LIVE_WARM_GRADIENTS)).toEqual(['surface', 'primary', 'header']);
    for (const name of Object.keys(LIVE_WARM_GRADIENTS))
      expect(html.match(new RegExp(`data-live-warm-gradient="${name}"`, 'gu'))).toHaveLength(8);
    expect(html.match(/data-live-warm-composite=""/gu)).toHaveLength(8);
    expect(html).toContain('translate3d(0.5px, 0.5px, 0)');
    expect(html).toContain('clip-path:polygon');
    expect(html).toContain('border-radius:3px');
  });
  it('is unread, unreachable, static and bounded to a small covered drawing', () => {
    const html = renderToStaticMarkup(createElement(LiveAppearanceWarmUp));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('z-index:1');
    expect(html).toContain('inert=""');
    expect(html).toContain('width:160px;height:96px;pointer-events:none');
    expect(html).not.toMatch(/<(?:button|a|input|select|textarea|canvas|video)|tabindex|animation:|filter:/u);
  });
});
