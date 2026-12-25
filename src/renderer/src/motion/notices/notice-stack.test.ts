import { afterEach, describe, expect, it, vi } from 'vitest';
import { noticesMaxHeight } from '../../operator/live/LiveColumn';
import { useNoticePlace, wantedWhole } from '../../operator/notices/notice-place';
import { comeInOrder31, moreWords31, stackNotices31 } from './notice-stack';

/** The deciding parts of the notices' stack. Its sheet: tests/rules/look/lists-and-live/stack-css.test.ts; the app: tests/e2e/top-bar-and-tools/stack.spec.ts. */
describe('which notice stands in front', () => {
  it('is the newest: what came together is drawn newest first, and goes in oldest first', () => {
    expect(comeInOrder31(['c', 'b', 'a'], () => false)).toEqual(['a', 'b', 'c']);
  });

  it('is one that waits for the operator, of several that came together', () => {
    expect(comeInOrder31(['told 2', 'try again', 'told 1'], (one) => one === 'try again')).toEqual([
      'told 1',
      'told 2',
      'try again',
    ]);
    expect(comeInOrder31(['again 2', 'told', 'again 1'], (one) => one !== 'told')).toEqual([
      'told',
      'again 1',
      'again 2',
    ]);
  });

  it('says in plain words how many wait', () => {
    expect(moreWords31(1)).toBe('1 more');
    expect(moreWords31(2)).toBe('2 more');
    expect(moreWords31(1204)).toBe('1,204 more');
  });
});

describe('a place too low for the front one and "2 more"', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useNoticePlace.setState({ place: null });
  });

  /** A notice of 60 px stood there; one of 100 comes over it, with 120 px of status cards. What the stack was marked. */
  const comes = async (column: number, block: number): Promise<{ ever: boolean; low: boolean }> => {
    const nothing = vi.fn(function (this: object) {
      Object.assign(this, { observe: vi.fn(), disconnect: vi.fn() });
    });
    vi.stubGlobal('MutationObserver', nothing);
    vi.stubGlobal('ResizeObserver', nothing);
    vi.stubGlobal('getComputedStyle', () => ({
      paddingTop: '8px',
      paddingBottom: '8px',
      getPropertyValue: () => '28px',
    }));
    const marks = new Set<string>();
    let ever = false;
    let most = noticesMaxHeight(column, block, 60 + 120 + 16);
    // The live column's own observer hears which is in front, and gives the place its height for that (LiveColumn.tsx).
    const heard = {
      set: (data: Record<string, string>, name: string, value: string) => {
        data[name] = value;
        queueMicrotask(() => {
          most = noticesMaxHeight(column, block, wantedWhole(place));
        });
        return true;
      },
    };
    const card = (offsetHeight: number) => ({
      offsetHeight,
      offsetTop: 0,
      dataset: new Proxy<Record<string, string>>({ testid: 'operator-notice' }, heard),
      style: { setProperty: vi.fn(), removeProperty: vi.fn() },
      previousElementSibling: null,
      getAttribute: () => 'operator-notice',
    });
    const cards = [card(100), card(60)];
    const front = () => cards.find((one) => one.dataset['stand31'] === 'front') ?? null;
    const place: HTMLElement = {
      dataset: {},
      get clientHeight() {
        return Math.min(marks.has('data-low31') ? Infinity : wantedWhole(place), most);
      },
      querySelector: (what: string) => (what.includes('status-cards') ? { offsetHeight: 120 } : front()),
      querySelectorAll: () => cards,
      addEventListener: vi.fn(),
      get firstElementChild() {
        return area;
      },
    } as unknown as HTMLElement;
    const area: HTMLElement = {
      parentElement: place,
      querySelector: (what: string) => (what.includes('front') ? front() : null),
      querySelectorAll: (what: string) => (what.includes('behind') ? cards.slice(1) : cards),
      hasAttribute: (name: string) => marks.has(name),
      toggleAttribute: (name: string, on: boolean) => {
        marks[on ? 'add' : 'delete'](name);
        ever ||= marks.has('data-low31');
      },
      addEventListener: vi.fn(),
    } as unknown as HTMLElement;
    useNoticePlace.setState({ place });
    stackNotices31(area, () => undefined);
    await Promise.resolve();
    return { ever, low: marks.has('data-low31') };
  };

  it('is asked at the height the live column gives it for these, not at the last one’s', async () => {
    // 240 px for the last, 264 wanted now and 300 free under LIVE: folded from its first frame.
    expect(await comes(600, 300)).toEqual({ ever: false, low: false });
    expect((await comes(600, 400)).low, '200 free: never folded').toBe(true);
  });
});
