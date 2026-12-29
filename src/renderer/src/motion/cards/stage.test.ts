import { afterEach, expect, it, vi } from 'vitest';
import { holedCut31 } from './holed-cut';
import { dimIn31, keepClear31 } from './stage';

afterEach(() => vi.unstubAllGlobals());

it('notices taller than their low place keep their light under a dialog: only what is in sight of them is cut out', () => {
  const body = {};
  const part = (
    left: number,
    top: number,
    width: number,
    height: number,
    inside: object,
    overflowY = 'visible',
  ) => ({
    parentElement: inside,
    overflowY,
    closest: () => null,
    getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }),
  });
  const column = part(700, 60, 324, 525, body, 'hidden');
  const live = part(700, 60, 324, 440, column);
  // Drashti's shortest window: two notices, always open there, scroll in 44 px at the column's foot.
  const place = part(700, 541, 324, 44, column, 'auto');
  const notices = part(700, 455, 324, 130, place);
  vi.stubGlobal('document', { body });
  vi.stubGlobal('getComputedStyle', (of: { overflowY: string }) => of);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = () => undefined;
      disconnect = () => undefined;
    },
  );
  const win = { innerWidth: 1024, innerHeight: 645, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  const dim = {
    style: { clipPath: '' },
    ownerDocument: {
      defaultView: win,
      querySelectorAll: (which: string) => (which === '.all-tools-key' ? [] : [live, notices]),
    },
  };
  keepClear31(dim as never)();
  const seen = { left: 700, top: 541, width: 324, height: 44 };
  expect(dim.style.clipPath).toBe(holedCut31(1024, 645, [live.getBoundingClientRect(), seen]));
  // The window itself, LIVE and the notices.
  expect(dim.style.clipPath.match(/M/gu)).toHaveLength(3);
});

it('a dialog over another dims all of the one under it: no slab of it stays lit where LIVE is behind it', () => {
  const live = { left: 825, top: 57, width: 371, height: 610 };
  const bar = { left: 0, top: 667, width: 1280, height: 53 };
  const cuts = (lids: readonly (typeof live)[]) =>
    holedCut31(1280, 720, [live, bar], 10, lids).match(/M[^M]*/gu) ?? [];
  // Nothing under it: the window, LIVE and the bar.
  expect(cuts([])).toHaveLength(3);
  // A sheet over LIVE and the end of the bar: LIVE is out of sight, and the bar is lit as far as the sheet.
  const sheet = { left: 385, top: 0, width: 895, height: 720 };
  // Its corner is the bar's own there, as round: a square one left a speck of light past the bar's.
  const round = 'a10 10 0 0 1';
  expect(cuts([sheet]).slice(2)).toEqual([`M385 667h885${round} 10 10v33${round} -10 10h-885v-53z")`]);
  // A dialog on that sheet lies inside it: nothing more to cut.
  expect(cuts([sheet, { left: 320, top: 16, width: 640, height: 688 }])).toHaveLength(3);
});

it('the tools’ round key, half on LIVE’s edge, is dimmed whole: its half on LIVE as a half circle, no corner of it', () => {
  const live = { left: 700, top: 60, width: 324, height: 440 };
  const key = { left: 1012, top: 70, width: 24, height: 24, round: 12 };
  const cuts = holedCut31(1080, 645, [live], 10, [key]).match(/M[^M]*/gu) ?? [];
  expect(cuts.slice(2)).toEqual(['M1024 70h0v24h0a12 12 0 0 1 -12 -12v0a12 12 0 0 1 12 -12z")']);
});

it('what fades a dim has neither its holes nor its dark itself, only a part in it that has both (alpha.33)', () => {
  const parts: { className: string; style: { clipPath: string } }[] = [];
  const fades = {
    style: { clipPath: '' },
    ownerDocument: { createElement: () => ({ className: '', style: { clipPath: '' } }) },
    append: (part: (typeof parts)[number]) => parts.push(part),
  };
  const holes = holedCut31(1280, 720, [{ left: 825, top: 57, width: 371, height: 610 }]);
  dimIn31(fades as never, { className: 'dark', style: { clipPath: holes } } as never);
  expect(fades.style.clipPath).toBe('');
  expect(parts).toEqual([{ className: 'dark', style: { clipPath: holes } }]);
});
