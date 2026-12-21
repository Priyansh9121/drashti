import { expect, it, vi } from 'vitest';
import { phoneViewport30, installPhoneViewport30 } from './phone-viewport30';
it('uses the visible area rather than the unchanged layout height and leaves pinch zoom alone', () => {
  expect(phoneViewport30({ height: 330, offsetTop: 80, scale: 1 }, 812)).toEqual({ height: 330, top: 80 });
  expect(phoneViewport30(null, 812)).toEqual({ height: 812, top: 0 });
  expect(phoneViewport30({ height: 330, offsetTop: 0, scale: 2 }, 812)).toBeNull();
});
it('tracks viewport changes without reloading and detaches every listener on disposal', () => {
  const values = new Map<string, string>(),
    style = {
      setProperty: (k: string, v: string) => values.set(k, v),
      getPropertyValue: (k: string) => values.get(k) ?? '',
      removeProperty: (k: string) => values.delete(k),
    };
  const viewport = Object.assign(new EventTarget(), { height: 812, offsetTop: 0, scale: 1 });
  const win = Object.assign(new EventTarget(), {
    visualViewport: viewport,
    innerHeight: 812,
    innerWidth: 375,
  });
  const root = { scrollTop: 0 },
    html = { style, setAttribute: vi.fn(), toggleAttribute: vi.fn(), removeAttribute: vi.fn() };
  const doc = Object.assign(new EventTarget(), {
    defaultView: win,
    activeElement: null,
    documentElement: html,
    getElementById: () => root,
  }) as unknown as Document;
  const stop = installPhoneViewport30(doc);
  expect(values.get('--phone-height30')).toBe('812px');
  viewport.height = 330;
  viewport.dispatchEvent(new Event('resize'));
  expect(values.get('--phone-height30')).toBe('330px');
  doc.dispatchEvent(new Event('keydown'));
  expect(html.setAttribute).toHaveBeenCalledWith('data-phone-input30', 'keyboard');
  stop();
  html.setAttribute.mockClear();
  doc.dispatchEvent(new Event('keydown'));
  expect(html.setAttribute).not.toHaveBeenCalled();
  viewport.height = 700;
  viewport.dispatchEvent(new Event('resize'));
  expect(values.has('--phone-height30')).toBe(false);
});
