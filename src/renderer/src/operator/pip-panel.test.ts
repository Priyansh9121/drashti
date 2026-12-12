import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip';
import {
  BARS_KEPT_WHILE_STANDING,
  boxLine,
  gutterWhileScrolling,
  keyboardOnly,
  letGoAfterPointer,
  PANEL_KINDS,
  panelAction,
  PRACTICE_LINE,
  startKind,
  thinBarWidth,
} from './pip-panel';

/*
 * Picture in Picture's panel beside LIVE (alpha.27, pipux10; the owner, 9 Dec: "it was hard for users to figure out how
 * to use it, even with the guide"): what it starts on, its one button's words and when it can be pressed, the line
 * under it, and the "On the screens now" line.
 */

const facts = {
  up: false,
  same: false,
  practising: false,
  kind: 'input' as const,
  inputs: 1,
  media: 3,
};

describe('what the panel starts on', () => {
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

  it('shows each tile by one short word, a part of its full name (alpha.27 A, the owner’s yes)', () => {
    expect(PANEL_KINDS.map((k) => k.short)).toEqual(['Camera', 'Picture', 'Slides']);
    // The word seen is in the name heard (WCAG 2.5.3, label in name).
    for (const kind of PANEL_KINDS) expect(kind.label.toLowerCase()).toContain(kind.short.toLowerCase());
  });
});

describe('the one button and the line under it', () => {
  it('nothing up: Show on the screens, saying nothing reaches the hall before it', () => {
    expect(panelAction(facts)).toEqual({
      button: 'Show on the screens',
      enabled: true,
      line: 'Not on the screens yet: nothing reaches the hall until you press Show on the screens.',
    });
  });

  it('a box up with this in it: no button and no line (On the screens now says it; alpha.27 A)', () => {
    expect(panelAction({ ...facts, up: true, same: true })).toEqual({
      button: null,
      enabled: false,
      line: null,
    });
  });

  it('a box up and another thing chosen: Put this in instead, the box staying until then', () => {
    expect(panelAction({ ...facts, up: true })).toEqual({
      button: 'Put this in instead',
      enabled: true,
      line: 'What is on the screens stays until you press Put this in instead.',
    });
  });

  it('says why it cannot be pressed: nothing chosen, none there, still looking', () => {
    expect(panelAction({ ...facts, kind: null })).toMatchObject({
      button: 'Show on the screens',
      enabled: false,
      line: 'Choose what to show small first.',
    });
    expect(panelAction({ ...facts, inputs: 0 })).toMatchObject({
      enabled: false,
      line: 'No camera yet: add one, or choose a picture or video.',
    });
    expect(panelAction({ ...facts, inputs: null })).toMatchObject({
      enabled: false,
      line: 'Looking for cameras…',
    });
    expect(panelAction({ ...facts, kind: 'media', media: 0 })).toMatchObject({
      enabled: false,
      line: 'No pictures or videos yet: import some in the Library first.',
    });
    expect(panelAction({ ...facts, kind: 'media', media: null })).toMatchObject({
      enabled: false,
      line: 'Looking for pictures and videos…',
    });
    // The slides are always there to show.
    expect(panelAction({ ...facts, kind: 'slides', inputs: 0, media: 0 }).enabled).toBe(true);
  });

  it('practising: nothing that reaches the hall can be pressed, one line saying why (rc4 review 9)', () => {
    expect(panelAction({ ...facts, practising: true })).toEqual({
      button: 'Show on the screens',
      enabled: false,
      line: PRACTICE_LINE,
    });
    expect(panelAction({ ...facts, practising: true, up: true, same: true }).line).toBe(PRACTICE_LINE);
    expect(PRACTICE_LINE).toBe(
      'Practice is on: Picture in Picture works the hall’s screens. Stop practising first.',
    );
  });
});

describe('the "On the screens now" line', () => {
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

describe('the show’s keys beside the panel (review of pipux10’s panel: a click on a corner, then →)', () => {
  const tabbed = { id: 'tabbed' };
  const clicked = { id: 'clicked' };
  const byKeyboard = (el: unknown) => el === tabbed;

  it('a row of choices the keyboard reached takes the arrows (they move the choice)', () => {
    const keys = vi.fn();
    keyboardOnly(byKeyboard, keys)({ target: tabbed });
    expect(keys).toHaveBeenCalledTimes(1);
  });

  it('one the mouse chose leaves the arrows alone, so they stay Next and Back', () => {
    const keys = vi.fn();
    keyboardOnly(byKeyboard, keys)({ target: clicked });
    expect(keys).not.toHaveBeenCalled();
  });

  it('a drop-down the mouse chose from lets the focus go; one the keyboard chose from keeps it', () => {
    const mouse = { blur: vi.fn() };
    const keyboard = { blur: vi.fn() };
    letGoAfterPointer(mouse, () => false);
    letGoAfterPointer(keyboard, (el) => el === keyboard);
    expect(mouse.blur).toHaveBeenCalledTimes(1);
    expect(keyboard.blur).not.toHaveBeenCalled();
  });
});

describe('the panel’s width, the same whether LIVE stands or the whole column scrolls (Windows’ thin scrollbars)', () => {
  it('keeps the drawer’s scrollbar’s room free only while LIVE does not stand in a short window', () => {
    expect(gutterWhileScrolling(true, true, 11)).toBe(0);
    // Both bars LIVE keeps while it stands: its room's and the drawer's (GA28b, CI's Mac VM: 11 px short with one).
    expect(BARS_KEPT_WHILE_STANDING).toBe(2);
    expect(gutterWhileScrolling(false, true, 11)).toBe(22);
    // A Mac's floating scrollbars take nothing: nothing kept.
    expect(gutterWhileScrolling(false, true, 0)).toBe(0);
  });

  it('keeps nothing in a tall window, where LIVE gives way only for another reason (review12 E1)', () => {
    // Not short, LIVE's verdict is never judged by the panel (live-stand.ts wholeFitsUnderLive): the notices taking the
    // room under it, the room kept was only empty.
    expect(gutterWhileScrolling(false, false, 11)).toBe(0);
    expect(gutterWhileScrolling(true, false, 11)).toBe(0);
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
