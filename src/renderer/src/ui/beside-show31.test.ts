import { afterEach, describe, expect, it, vi } from 'vitest';
import { tellShow31 } from '../motion/show-asked31';
import { BESIDE_GAP31, besideShow31, type Edges31, keepBeside31, standBeside31 } from './beside-show31';
import dialog from './Dialog.tsx?raw';
import dim from './Dim31.tsx?raw';
import manual from '../help/ManualDialog.tsx?raw';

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
      toggleAttribute: vi.fn(),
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
    over();
    expect(gone).toHaveBeenCalledOnce();
    expect(win.removeEventListener).toHaveBeenCalledWith('resize', resized[1]);
    expect(node.style.padding).toBe('16px 416px 16px 16px');
  });

  it('is every dialog’s in the middle: one with room stands beside LIVE at its own width, one without stays as it was', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = () => undefined;
        disconnect = () => undefined;
      },
    );
    let on = false;
    let changed: () => void = () => undefined;
    tellShow31(
      () => on,
      (told) => {
        changed = told;
      },
    );
    const stand = (width: number, wide: number, always = false) => {
      const live = { getBoundingClientRect: () => box(984, 48, 1440, 848) };
      const bar = { getBoundingClientRect: () => box(0, 848, 1440, 900) };
      const room = {
        style: { padding: '' },
        toggleAttribute: vi.fn(),
        ownerDocument: {
          defaultView: {
            innerWidth: width,
            innerHeight: 900,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
          },
          querySelector: (what: string) =>
            what.includes('live-column') ? live : what.includes('layer-bar') ? bar : null,
          querySelectorAll: () => [],
        },
      };
      const end = standBeside31(room as never, { offsetWidth: wide } as never, always);
      return { room, end };
    };
    // Nothing on the screens: every dialog in the middle, also when the show starts under its reader's hand; the Manual
    // goes beside the show then.
    const early = stand(1440, 896);
    const read = stand(1440, 1024, true);
    expect(early.room.style.padding).toBe('');
    expect(read.room.style.padding).toBe('');
    on = true;
    changed();
    expect(early.room.style.padding).toBe('');
    expect(read.room.style.padding).toBe('16px 472px 68px 16px');
    // Report a Problem (896 px) fits left of LIVE, as high as ever; Set Up Screens (1024 px) does not, and is no narrower.
    const [report, wizard] = [stand(1440, 896), stand(1440, 1024)];
    expect(report.room.style.padding).toBe('16px 472px 16px 16px');
    expect(report.room.toggleAttribute).toHaveBeenLastCalledWith('data-beside-show31', true);
    expect(wizard.room.style.padding).toBe('');
    expect(wizard.room.toggleAttribute).toHaveBeenLastCalledWith('data-beside-show31', false);
    for (const one of [early, read, report, wizard]) one.end();
  });

  it('is the Manual’s whatever its width, and the hall’s controls can be pressed through what the dim leaves lit', () => {
    expect(manual).toContain('besideShow\n');
    // The place over the window takes no press; the dim, cut open over the hall's controls, and the paper do.
    expect(dialog).toContain(
      'data-[beside-show31]:pointer-events-none data-[beside-show31]:*:pointer-events-auto',
    );
    expect(dialog).toContain('standBeside31(backdrop.current, panel.current, besideShow)');
    expect(dim).toContain('keepClear31(ref.current, [], opened(ref.current))');
  });
});
