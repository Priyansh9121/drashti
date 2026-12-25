import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PIP_PLACE } from '../../../../shared/pip/pip';
import { boxLine, gutterWhileScrolling, PANEL_KINDS, startKind, thinBarWidth } from './pip-panel';

/*
 * What Picture in Picture's window and the practice show's dialog share: what they start on, and the line saying what is
 * up; and the room the tools' drawer keeps for its scrollbar.
 */

describe('what the window and the dialog start on', () => {
  it('the last thing put in the box this run, while there is one of it', () => {
    expect(startKind({ last: 'slides', inputs: 2, media: 4 })).toBe('slides');
    expect(startKind({ last: 'media', inputs: 2, media: 4 })).toBe('media');
    expect(startKind({ last: 'input', inputs: 2, media: 4 })).toBe('input');
  });

  it('else a camera, else a picture or video: never the slides by itself', () => {
    expect(startKind({ last: null, inputs: 1, media: 4 })).toBe('input');
    expect(startKind({ last: null, inputs: 0, media: 4 })).toBe('media');
    expect(startKind({ last: null, inputs: null, media: 4 })).toBe('media');
    expect(startKind({ last: null, inputs: 0, media: 0 })).toBeNull();
    expect(startKind({ last: null, inputs: null, media: null })).toBeNull();
    // A camera taken out since: the next there is, not a camera that is not there.
    expect(startKind({ last: 'input', inputs: 0, media: 4 })).toBe('media');
    expect(startKind({ last: 'media', inputs: 1, media: 0 })).toBe('input');
  });

  it('names the three in plain words, the camera first', () => {
    expect(PANEL_KINDS.map((k) => k.label)).toEqual(['Camera', 'Picture or video', 'The slides']);
    for (const kind of PANEL_KINDS) expect(kind.line).toMatch(/^[A-Z].*\.$/u);
  });
});

describe('the line saying what is up', () => {
  it('names what is in the box, its corner and its size', () => {
    expect(boxLine('Stage camera', DEFAULT_PIP_PLACE, false)).toBe('Stage camera · bottom right, Medium');
    expect(boxLine('Aarti', { ...DEFAULT_PIP_PLACE, corner: 'top-left', size: 'large' }, false)).toBe(
      'Aarti · top left, Large',
    );
    expect(boxLine('Aarti', { ...DEFAULT_PIP_PLACE, corner: null, x: 0.4, y: 0.2 }, false)).toBe(
      'Aarti · where it was dragged, Medium',
    );
    // What the box holds as the window names it ("the slides"), as the line's start.
    expect(boxLine('the slides', DEFAULT_PIP_PLACE, false)).toBe('The slides · bottom right, Medium');
  });

  it('swapped: says it is big and the background small', () => {
    expect(boxLine('Stage camera', DEFAULT_PIP_PLACE, true)).toBe(
      'Stage camera, swapped: it is big, the background is small · bottom right, Medium',
    );
  });
});

describe('the panel’s width, the same whether LIVE stands or the whole column scrolls (Windows’ thin scrollbars)', () => {
  it('keeps the drawer’s scrollbar’s room free only while LIVE does not stand in a short window', () => {
    expect(gutterWhileScrolling(false, true, () => 11)).toBe(11);
    // A Mac's floating scrollbars take nothing: nothing kept.
    expect(gutterWhileScrolling(false, true, () => 0)).toBe(0);
    // And while it keeps none, nothing is measured: that lays the whole window out as Chat opens.
    const bar = vi.fn(() => 11);
    expect(gutterWhileScrolling(true, true, bar)).toBe(0);
    expect(bar).not.toHaveBeenCalled();
  });

  it('keeps nothing in a tall window, where LIVE gives way only for another reason (review12 E1)', () => {
    // Not short, LIVE's verdict is never judged by the panel (live-stand.ts wholeFitsUnderLive): the notices taking the
    // room under it, the room kept was only empty.
    const bar = vi.fn(() => 11);
    expect(gutterWhileScrolling(false, false, bar)).toBe(0);
    expect(gutterWhileScrolling(true, false, bar)).toBe(0);
    expect(bar).not.toHaveBeenCalled();
  });

  it('measures a thin scrollbar once, on a hidden probe that always scrolls, and takes the probe away', () => {
    const made: { cssText: string; removed: boolean }[] = [];
    const doc = (offsetWidth: number, clientWidth: number) => ({
      createElement: () => {
        const probe = {
          style: { cssText: '' },
          offsetWidth,
          clientWidth,
          removed: false,
          remove() {
            probe.removed = true;
          },
        };
        made.push({
          get cssText() {
            return probe.style.cssText;
          },
          get removed() {
            return probe.removed;
          },
        });
        return probe;
      },
      body: { appendChild: (node: unknown) => node },
    });
    expect(thinBarWidth(doc(100, 89))).toBe(11);
    expect(made).toHaveLength(1);
    expect(made[0]?.cssText).toMatch(/overflow-y:scroll;scrollbar-width:thin;visibility:hidden/u);
    expect(made[0]?.removed).toBe(true);
    // Once: a later panel reads the same width without a probe.
    expect(thinBarWidth(doc(100, 100))).toBe(11);
    expect(made).toHaveLength(1);
  });
});
