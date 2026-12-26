import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tellShow31 } from '../../motion/showpieces/show-asked';
import { LIT31 } from '../../motion/cards/stage';
import { BESIDE_GAP31, besideShow31, type Edges31, keepBeside31, standBeside31 } from './beside-show';
import dialog from '../dialogs/Dialog.tsx?raw';
import dim from '../drawing/Dim.tsx?raw';
import manual from '../../help/ManualDialog.tsx?raw';

const box = (left: number, top: number, right: number, bottom: number): Edges31 => ({
  left,
  top,
  right,
  bottom,
});
const meet = (a: Edges31, b: Edges31) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/** Where a dialog can lie in a window of this size with these edges kept free. */
const room = (width: number, height: number, edges: Edges31) =>
  box(edges.left, edges.top, width - edges.right, height - edges.bottom);

afterEach(() => vi.unstubAllGlobals());

describe('a long read beside the show', () => {
  // Pro Mode's usual window, its smallest (960 × 480), and Simple Mode's; LIVE's column on the right, then on the left.
  it.each([
    [1440, 831, box(0, 0, 1440, 48), box(0, 779, 1440, 831), box(1019, 48, 1440, 779)],
    [960, 480, box(0, 0, 960, 44), box(0, 432, 960, 480), box(640, 44, 912, 432)],
    [1280, 720, box(0, 0, 1280, 48), box(0, 664, 1280, 720), box(0, 48, 380, 664)],
  ])('in %i × %i never meets the top bar, the show controls or LIVE’s column', (w, h, header, bar, live) => {
    const place = room(w, h, besideShow31(w, h, { header, bar, live }));
    for (const part of [header, bar, live]) expect(meet(place, part)).toBe(false);
    // And has all the rest, but for its own gap.
    expect(place.right - place.left).toBe(
      w - (live.left > w / 2 ? w - live.left : live.right) - 2 * BESIDE_GAP31,
    );
    expect(place.bottom - place.top).toBe(bar.top - header.bottom - 2 * BESIDE_GAP31);
  });

  it('leaves free what stands past LIVE’s column too: Pro Mode’s rail of tools', () => {
    const edges = besideShow31(1440, 900, { live: box(1000, 48, 1390, 840) });
    expect(edges.right).toBe(440 + BESIDE_GAP31);
    expect(edges.left).toBe(BESIDE_GAP31);
  });

  it('has a dialog’s own place where none of them is, or none is drawn', () => {
    const own = { left: 16, top: 16, right: 16, bottom: 16 };
    expect(besideShow31(1280, 720, {})).toEqual(own);
    expect(besideShow31(1280, 720, { header: null, bar: box(0, 0, 0, 0), live: box(0, 0, 0, 0) })).toEqual(
      own,
    );
  });

  it('rounds away from them, so a column on part of a pixel is never touched', () => {
    expect(besideShow31(1280, 720, { live: box(900.4, 48, 1280, 660) }).right).toBe(380 + BESIDE_GAP31);
  });

  it('follows LIVE’s column as it is dragged wider, and the window; and stays where it was as it goes', () => {
    let left = 1000;
    let told: () => void = () => undefined;
    const seen: unknown[] = [];
    const gone = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(tell: () => void) {
          told = tell;
        }
        observe = (node: unknown) => seen.push(node);
        disconnect = gone;
      },
    );
    const live = { getBoundingClientRect: () => box(left, 48, 1280, 660) };
    const win = {
      innerWidth: 1280,
      innerHeight: 720,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    const node = {
      style: { padding: '' },
      ownerDocument: {
        defaultView: win,
        querySelector: (what: string) => (what.includes('live-column') ? live : null),
        querySelectorAll: () => [live],
      },
    };
    const over = keepBeside31(node as never);
    expect(node.style.padding).toBe('16px 296px 16px 16px');
    expect(seen).toEqual([live]);
    left = 900;
    told();
    expect(node.style.padding).toBe('16px 396px 16px 16px');
    const resized = win.addEventListener.mock.calls[0] as [string, () => void];
    expect(resized[0]).toBe('resize');
    win.innerWidth = 1300;
    resized[1]();
    expect(node.style.padding).toBe('16px 416px 16px 16px');
    // Too little left to read in (a window at 400 %): over the show, in the place of its own.
    win.innerWidth = 1040;
    resized[1]();
    expect(node.style.padding).toBe('');
    win.innerWidth = 1300;
    resized[1]();
    over();
    expect(gone).toHaveBeenCalledOnce();
    expect(win.removeEventListener).toHaveBeenCalledWith('resize', resized[1]);
    expect(node.style.padding).toBe('16px 416px 16px 16px');
  });

  describe('every dialog while the show is on', () => {
    let on = false;
    let changed: () => void = () => undefined;
    /** A dialog `wide` px wide opened in a window of 1440 × 900 with LIVE's column at its right. */
    const open = (wide: number, place: 'fits' | 'always' | null) => {
      const live = { getBoundingClientRect: () => box(984, 48, 1440, 848) };
      const bar = { getBoundingClientRect: () => box(0, 848, 1440, 900) };
      const heard = new Map<string, (event: unknown) => void>();
      const room = {
        style: { padding: '' },
        toggleAttribute: vi.fn(),
        ownerDocument: {
          defaultView: {
            innerWidth: 1440,
            innerHeight: 900,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
          },
          querySelector: (what: string) =>
            what.includes('live-column') ? live : what.includes('layer-bar') ? bar : null,
          querySelectorAll: () => [],
          addEventListener: (type: string, hear: (event: unknown) => void) => heard.set(type, hear),
          removeEventListener: (type: string) => heard.delete(type),
        },
      };
      const close = standBeside31(room as never, { offsetWidth: wide } as never, place);
      return { room, heard, close, answers: () => room.toggleAttribute.mock.lastCall };
    };
    beforeEach(() => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe = () => undefined;
          disconnect = () => undefined;
        },
      );
      on = false;
      tellShow31(
        () => on,
        (told) => {
          changed = told;
        },
      );
    });

    it('stands beside LIVE at its own width where there is room as it opens, else where it always does', () => {
      const early = open(896, 'fits');
      const read = open(1024, 'always');
      expect([early.room.style.padding, read.room.style.padding]).toEqual(['', '']);
      on = true;
      changed();
      // Under its reader's hand: it does not move. The Manual does.
      expect(early.room.style.padding).toBe('');
      expect(read.room.style.padding).toBe('16px 472px 68px 16px');
      // Report a Problem (896 px) has room, as high as ever; Set Up Screens (1024 px) has not; a sheet has its own edge.
      expect(open(896, 'fits').room.style.padding).toBe('16px 472px 16px 16px');
      expect(open(1024, 'fits').room.style.padding).toBe('');
      expect(open(896, null).room.style.padding).toBe('');
    });

    it('leaves what is lit to be pressed, whatever stands open and wherever, for as long as the show is on', () => {
      const all = [open(448, 'fits'), open(1024, 'fits'), open(1024, 'always'), open(896, null)];
      for (const one of all) expect(one.answers()).toEqual(['data-beside-show', false]);
      on = true;
      changed();
      for (const one of all) expect(one.answers()).toEqual(['data-beside-show', true]);
      on = false;
      changed();
      for (const one of all) expect(one.answers()).toEqual(['data-beside-show', false]);
    });

    it('keeps the keyboard at such a press: Enter and Space are the dialog’s', () => {
      class Part {
        constructor(readonly lit: boolean) {}
        closest = (what: string) => (this.lit && what === LIT31 ? this : null);
      }
      vi.stubGlobal('Element', Part);
      const { heard, close } = open(448, 'fits');
      const press = (target: unknown) => {
        const event = { target, preventDefault: vi.fn() };
        heard.get('mousedown')?.(event);
        return event.preventDefault.mock.calls.length;
      };
      expect([press(new Part(true)), press(new Part(false)), press(null)]).toEqual([1, 0, 0]);
      close();
      expect(heard.size).toBe(0);
    });
  });

  it('is the Manual’s whatever its width, and the hall’s controls can be pressed through what the dim leaves lit', () => {
    expect(manual).toContain('besideShow\n');
    // The place over the window takes no press; the dim, cut open over the hall's controls, and the paper do.
    expect(dialog).toContain(
      'data-[beside-show]:pointer-events-none data-[beside-show]:*:pointer-events-auto',
    );
    expect(dialog).toContain("right ? null : besideShow ? 'always' : 'fits'");
    expect(dim).toContain('keepClear31(ref.current, [], opened(ref.current))');
  });
});
