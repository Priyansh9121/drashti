import { afterEach, expect, it, vi } from 'vitest';
import { besideLive31 } from './beside-live';

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
const page = (live: ReturnType<typeof box> | null, question = false) => {
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 720);
  vi.stubGlobal('document', {
    querySelector: (what: string) =>
      what.includes('aria-modal') ? (question ? {} : null) : live && { getBoundingClientRect: () => live },
  });
};
afterEach(() => {
  vi.unstubAllGlobals();
});
const lists = box(320, 80, 780, 640);
const whole = box(0, 0, 1280, 720);

it('what flies beside LIVE, under it or over it ends at its edge', () => {
  page(box(836, 60, 1264, 300));
  expect(besideLive31(lists)).toEqual({ ...whole, right: 836 });
  // The lists of the column LIVE heads: gold dust rises from their rows.
  expect(besideLive31(box(850, 340, 1250, 380))).toEqual({ ...whole, top: 300 });
  page(box(16, 60, 300, 300));
  expect(besideLive31(lists)).toEqual({ ...whole, left: 300 });
  page(box(836, 400, 1264, 640));
  expect(besideLive31(box(850, 340, 1250, 380))).toEqual({ ...whole, bottom: 400 });
});

it('has the whole window with no LIVE there, in LIVE’s own box, and in a question over it', () => {
  page(null);
  expect(besideLive31(lists)).toEqual(whole);
  page(box(836, 60, 1264, 300));
  expect(besideLive31(box(900, 80, 960, 120))).toEqual(whole);
  page(box(836, 60, 1264, 300), true);
  expect(besideLive31(lists)).toEqual(whole);
});
