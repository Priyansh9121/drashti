import { afterEach, expect, it, vi } from 'vitest';
import { besideLive31 } from './beside-live';

const page = (live: { left: number; right: number } | null, question = false) => {
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('document', {
    querySelector: (what: string) =>
      what.includes('aria-modal') ? (question ? {} : null) : live && { getBoundingClientRect: () => live },
  });
};
afterEach(() => {
  vi.unstubAllGlobals();
});
const lists = { left: 320, right: 780 };

it('what flies beside LIVE ends at its edge, on the side it stands', () => {
  page({ left: 836, right: 1264 });
  expect(besideLive31(lists)).toEqual({ left: 0, right: 836 });
  page({ left: 16, right: 300 });
  expect(besideLive31(lists)).toEqual({ left: 300, right: 1280 });
});

it('has the whole window with no LIVE there, in LIVE’s own column, and in a question over it', () => {
  page(null);
  expect(besideLive31(lists)).toEqual({ left: 0, right: 1280 });
  page({ left: 836, right: 1264 });
  expect(besideLive31({ left: 900, right: 960 })).toEqual({ left: 0, right: 1280 });
  page({ left: 836, right: 1264 }, true);
  expect(besideLive31(lists)).toEqual({ left: 0, right: 1280 });
});
