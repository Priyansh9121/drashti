import { afterEach, expect, it, vi } from 'vitest';
import { holedCut31, keepClear31 } from './stage31';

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
    ownerDocument: { defaultView: win, querySelectorAll: () => [live, notices] },
  };
  keepClear31(dim as never)();
  const seen = { left: 700, top: 541, width: 324, height: 44 };
  expect(dim.style.clipPath).toBe(holedCut31(1024, 645, [live.getBoundingClientRect(), seen]));
  // The window itself, LIVE and the notices.
  expect(dim.style.clipPath.match(/M/gu)).toHaveLength(3);
});
