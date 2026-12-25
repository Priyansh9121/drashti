import { describe, expect, it } from 'vitest';
import { overlapsVisibleRect } from '../../e2e/helpers/seeing/visible-overlap';
import type { Bounds, ClipBounds } from '../../e2e/helpers/seeing/visible-overlap';

/*
 * The access notice's safety guard (access-stop.spec.ts): a control scrolled below Audio still has its full DOM
 * rectangle, but that clipped part cannot cover the footer. Visible overlaps, including a partially clipped
 * control's visible part, must still fail the guard. Numeric placeholder rectangles only; no app or browser needed.
 */
describe('the access notice and the part of a control in sight', () => {
  const notice: Bounds = { left: 0, top: 90, right: 100, bottom: 110 };
  const button: Bounds = { left: 10, top: 95, right: 90, bottom: 115 };
  const viewport: ClipBounds = {
    left: 0,
    top: 0,
    right: 100,
    bottom: 120,
    clipX: true,
    clipY: true,
  };

  it('still finds an unclipped control under the notice', () => {
    expect(overlapsVisibleRect(notice, button, [])).toBe(true);
  });

  it('does not count a control below its Audio scroller even when its raw rectangle crosses the footer', () => {
    expect(overlapsVisibleRect(notice, button, [{ ...viewport, bottom: 80 }])).toBe(false);
  });

  it('still finds a partially clipped control when its visible part is under the notice', () => {
    expect(overlapsVisibleRect(notice, button, [{ ...viewport, bottom: 100 }])).toBe(true);
  });

  it('does not count an overlap confined to the clipped part of a partially visible control', () => {
    const crossing = { ...button, top: 70, bottom: 100 };
    expect(overlapsVisibleRect(notice, crossing, [{ ...viewport, bottom: 90 }])).toBe(false);
  });

  it('respects a horizontal scroller too', () => {
    const sideNotice = { left: 90, top: 0, right: 110, bottom: 100 };
    const sideButton = { left: 95, top: 10, right: 115, bottom: 90 };
    expect(overlapsVisibleRect(sideNotice, sideButton, [{ ...viewport, right: 80 }])).toBe(false);
  });

  it('clips only the scrolling axis: a vertical clip leaves horizontal overflow visible', () => {
    expect(overlapsVisibleRect(notice, button, [{ ...viewport, left: 0, right: 5, clipX: false }])).toBe(
      true,
    );
  });

  it('clips only the scrolling axis: a horizontal clip leaves vertical overflow visible', () => {
    expect(overlapsVisibleRect(notice, button, [{ ...viewport, bottom: 80, clipY: false }])).toBe(true);
  });

  it('honours every clipping ancestor, whatever their order', () => {
    const inner = { ...viewport, bottom: 105 };
    const outer = { ...viewport, bottom: 80 };
    expect(overlapsVisibleRect(notice, button, [inner, outer])).toBe(false);
    expect(overlapsVisibleRect(notice, button, [outer, inner])).toBe(false);
  });

  it('does not count rectangles that merely touch or have no area', () => {
    expect(overlapsVisibleRect(notice, { ...button, top: 110 }, [])).toBe(false);
    expect(overlapsVisibleRect(notice, { ...button, right: button.left }, [])).toBe(false);
    expect(overlapsVisibleRect(notice, { ...button, bottom: button.top }, [])).toBe(false);
    expect(overlapsVisibleRect({ ...notice, bottom: notice.top }, button, [])).toBe(false);
  });
});
