import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LIVE_WARM_GRADIENTS, LiveAppearanceWarmUp, nativeWarmPlacement } from './LiveAppearanceWarmUp';

describe('the live-appearance warm-up drawing', () => {
  it('counter-scales the native parent and snaps its origin to device pixels', () => {
    const placed = nativeWarmPlacement({ left: 10.3, top: 20.6, width: 288, height: 162 }, 1920, 1080, 2);
    expect(placed?.left).toBeCloseTo(4 / 3);
    expect(placed?.top).toBeCloseTo(-2 / 3);
    expect(placed?.transform).toBe(`scale(${String(20 / 3)}, ${String(20 / 3)})`);
    expect(placed?.transformOrigin).toBe('0 0');
    expect(nativeWarmPlacement({ left: 0, top: 0, width: 0, height: 162 }, 1920, 1080, 2)).toBeNull();
  });

  it('draws all three observed gradient programs in opaque/clear, whole/half-pixel, icon/plain tiles', () => {
    const html = renderToStaticMarkup(createElement(LiveAppearanceWarmUp));
    expect(Object.keys(LIVE_WARM_GRADIENTS)).toEqual(['surface', 'primary', 'header']);
    for (const name of Object.keys(LIVE_WARM_GRADIENTS))
      expect(html.match(new RegExp(`data-live-warm-gradient="${name}"`, 'gu'))).toHaveLength(8);
    expect(html.match(/data-live-warm-composite=""/gu)).toHaveLength(8);
    expect(html.match(/data-live-warm-opacity="0.5"/gu)).toHaveLength(4);
    expect(html.match(/data-live-warm-opacity="0.999"/gu)).toHaveLength(4);
    expect(html).toContain('translate3d(0.5px, 0.5px, 0)');
    expect(html).toContain('clip-path:polygon');
    expect(html).toContain('border-radius:3px');
  });
  it('is unread, unreachable, static and bounded to a small covered drawing', () => {
    const html = renderToStaticMarkup(createElement(LiveAppearanceWarmUp));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('z-index:1');
    expect(html).toContain('inert=""');
    expect(html.match(/data-live-warm-black-cover=""/gu)).toHaveLength(2);
    expect(html).toContain('width:160px;height:96px;pointer-events:none');
    expect(html).not.toMatch(/<(?:button|a|input|select|textarea|canvas|video)|tabindex|animation:|filter:/u);
  });
});
