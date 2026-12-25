import { afterEach, describe, expect, it, vi } from 'vitest';
import { revealFocusedField, TYPED_IN } from './tool-accordion';

/*
 * A field to type in that the keyboard focused in alpha.29's arranged tools' box, seen whole with its ring's room
 * (SC-HOVER2): Chromium brings a focused field only as far as its caret into view, and Chat's message box was left 15 px
 * under the box's foot at 1410 × 900 (focus-keeper.spec.ts:456). The box's numbers are the probe's from there: its view
 * from 353 to 742 px, the field at 703 to 757 px, its ring's room 6 px (app.css :focus-visible scroll-margin-block).
 */

function boxAt(top: number, height: number, scrollTop = 0) {
  return {
    clientTop: 0,
    clientHeight: height,
    scrollTop,
    getBoundingClientRect: () => ({ top }),
  } as unknown as HTMLElement & { scrollTop: number };
}

function fieldAt(top: number, height: number, typedIn = true) {
  return {
    matches: (selector: string) => selector === TYPED_IN && typedIn,
    getBoundingClientRect: () => ({ top, bottom: top + height }),
  } as unknown as Element;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a typed-in field the keyboard focused in the arranged tools’ box (revealFocusedField)', () => {
  it('scrolls only that box, the least that shows the field whole with its ring’s room', () => {
    vi.stubGlobal('getComputedStyle', () => ({ scrollMarginTop: '6px', scrollMarginBottom: '6px' }));
    // Chat's message box 15 px under the foot: 15 and its 6 px room.
    const box = boxAt(353, 389);
    revealFocusedField(box, fieldAt(703, 54));
    expect(box.scrollTop).toBe(21);
    // Above the top, by 10 px: up by 10 and the room.
    const scrolled = boxAt(353, 389, 100);
    revealFocusedField(scrolled, fieldAt(343, 54));
    expect(scrolled.scrollTop).toBe(84);
    // Taller than the box: its top, with its room, at the box's top.
    const tall = boxAt(353, 100);
    revealFocusedField(tall, fieldAt(403, 200));
    expect(tall.scrollTop).toBe(44);
  });

  it('moves nothing for a field seen whole with its room, or for anything not typed in', () => {
    vi.stubGlobal('getComputedStyle', () => ({ scrollMarginTop: '6px', scrollMarginBottom: '6px' }));
    const box = boxAt(353, 389);
    revealFocusedField(box, fieldAt(600, 54));
    expect(box.scrollTop).toBe(0);
    // A button: Chromium brings it whole into view itself.
    revealFocusedField(box, fieldAt(703, 54, false));
    expect(box.scrollTop).toBe(0);
  });

  it('counts no room where none is given', () => {
    vi.stubGlobal('getComputedStyle', () => ({ scrollMarginTop: '', scrollMarginBottom: '0px' }));
    const box = boxAt(353, 389);
    revealFocusedField(box, fieldAt(703, 54));
    expect(box.scrollTop).toBe(15);
  });
});
