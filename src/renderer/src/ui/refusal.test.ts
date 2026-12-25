import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { refusalInSight31 } from './refusal';

/* In the app itself: tests/e2e/hard/people/hard-everyone-refused.strict.ts. */
interface Said {
  id: string;
  textContent: string;
  scrollIntoView: ReturnType<typeof vi.fn>;
}
let said: Said[];
let drawn: () => void;
let typed: () => void;
const field = { focus: vi.fn() };
const body = {
  querySelectorAll: () => said,
  querySelector: () => field,
  addEventListener: (_: string, does: () => void) => (typed = does),
} as unknown as HTMLElement;
const words = (textContent: string, id = ''): Said => ({ id, textContent, scrollIntoView: vi.fn() });

beforeEach(() => {
  said = [];
  vi.stubGlobal('CSS', { escape: (text: string) => text });
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(does: () => void) {
        drawn = does;
      }
      observe = () => undefined;
      disconnect = () => (drawn = () => undefined);
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('what stood there already is let be; what is said of the press comes into sight, once', () => {
  const old = words('Said before');
  said = [old];
  refusalInSight31(body);
  drawn();
  const why = words('The end is before the start.');
  said = [old, why];
  drawn();
  drawn();
  expect(old.scrollIntoView).not.toHaveBeenCalled();
  expect(why.scrollIntoView).toHaveBeenCalledOnce();
  expect(field.focus).not.toHaveBeenCalled();
});
it('the same line with new words is news', () => {
  const line = words('No room on the drive.');
  said = [line];
  refusalInSight31(body);
  line.textContent = 'The name is taken.';
  drawn();
  expect(line.scrollIntoView).toHaveBeenCalledOnce();
});
it('a field to blame has the keyboard', () => {
  refusalInSight31(body);
  said = [words('Give the item a number.', 'a-error')];
  drawn();
  expect(field.focus).toHaveBeenCalledOnce();
});
it('once something is typed nothing moves', () => {
  refusalInSight31(body);
  typed();
  said = [words('Not a time.', 'a-error')];
  drawn();
  expect(field.focus).not.toHaveBeenCalled();
  expect(said[0]?.scrollIntoView).not.toHaveBeenCalled();
});
