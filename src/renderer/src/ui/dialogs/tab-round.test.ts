import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { focusables } from './Dialog';

/*
 * A dialog's first and last stop of Tab (Dialog.tsx), with a fold in it: its heading is one, and what is in it only while
 * it is open. A shut fold's things still have a place in the page (offsetParent), so the last of them was taken for the
 * dialog's last stop, and Tab went on from the heading into the window behind. In the app itself:
 * tests/e2e/hard/people/hard-everyone.strict.ts.
 */
class El {
  readonly offsetParent = {};
  readonly tabIndex = 0;
  constructor(
    readonly localName: string,
    readonly parentElement: El | null = null,
    readonly open = false,
  ) {}
  /** The two selectors that are asked. */
  closest(selector: 'summary' | 'details:not([open])'): El | null {
    const is =
      selector === 'summary' ? this.localName === 'summary' : this.localName === 'details' && !this.open;
    return is ? this : (this.parentElement?.closest(selector) ?? null);
  }
}

beforeEach(() => {
  vi.stubGlobal(
    'HTMLInputElement',
    class {
      readonly type = '';
    },
  );
  vi.stubGlobal('document', { activeElement: null });
});
afterEach(() => vi.unstubAllGlobals());

const stops = (...all: El[]) =>
  focusables({
    querySelectorAll: (asked: string) => all.filter((el) => asked.includes(el.localName)),
  } as unknown as HTMLElement);

it('a shut fold is one stop, its heading; an open one is that and what is in it', () => {
  const key = new El('button');
  for (const open of [false, true]) {
    const fold = new El('details', null, open);
    const heading = new El('summary', fold);
    const field = new El('input', fold);
    expect(stops(key, heading, field)).toEqual(open ? [key, heading, field] : [key, heading]);
  }
});

it('a fold in a shut fold is no stop at all, nor is what is in one there', () => {
  const outer = new El('details');
  const inner = new El('details', outer, true);
  const shut = new El('details', outer);
  expect(stops(new El('summary', inner), new El('summary', shut), new El('button', shut))).toEqual([]);
});
