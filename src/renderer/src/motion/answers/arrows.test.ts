import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { arrowGoes, arrowLeads, arrowRests, arrowSteps } from './arrows';
import { showAsked31 } from '../showpieces/show-asked';

/*
 * Which arrow goes, and when (motion/answers/arrows.ts), on parts that stand in for a button and its icon. What it looks like is
 * ui/movement/arrows.test.ts, and the app itself is driven in tests/e2e/buttons-and-movement/arrows.spec.ts.
 */
vi.mock('../showpieces/show-asked', () => ({ showAsked31: vi.fn(() => false) }));

type Frames = Record<string, unknown>[];
class Playing {
  ends: (() => void)[] = [];
  constructor(readonly frames: Frames) {}
  addEventListener(_: string, end: () => void) {
    this.ends.push(end);
  }
  cancel() {
    this.end();
  }
  end() {
    for (const end of this.ends.splice(0)) end();
  }
}
const page = { createElementNS: () => new Part('g') };
class Part {
  dataset: Record<string, string> = {};
  children: Part[] = [];
  parent: Part | null = null;
  played: Playing[] = [];
  ownerDocument = page;
  constructor(readonly is: string) {}
  append(...parts: Part[]) {
    for (const part of parts) part.parent = this;
    this.children.push(...parts);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((part) => part !== this);
  }
  cloneNode() {
    return new Part(this.is);
  }
  matches(selector: string) {
    return (selector.match(/\.lucide-[a-z\d-]+|\[data-[a-z\d-]+\]|\[aria-haspopup\]/gu) ?? []).some((one) =>
      this.is.split(' ').includes(one),
    );
  }
  closest(selector: string): Part | null {
    return this.matches(selector) ? this : (this.parent?.closest(selector) ?? null);
  }
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  querySelectorAll(selector: string): Part[] {
    if (selector === '[data-arrow-leans]')
      return this.children.filter((part) => 'arrowLeans' in part.dataset);
    return this.children.filter((part) => part.matches(selector));
  }
  removeAttribute() {
    delete this.dataset['arrowLeans'];
  }
  animate(frames: Frames) {
    const playing = new Playing(frames);
    this.played.push(playing);
    return playing;
  }
}
/** A button with one icon of two lines in it. */
function button(icon: string, is = 'button') {
  const arrow = new Part(icon);
  arrow.append(new Part('path'), new Part('path'));
  const on = new Part(is);
  on.append(arrow);
  return { arrow, on: on as unknown as Element };
}
const copies = (arrow: Part) => arrow.children.filter((part) => 'next' in part.dataset);

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
});
afterEach(() => {
  vi.mocked(showAsked31).mockReturnValue(false);
  vi.unstubAllGlobals();
});

it('one that leads on goes as the mouse comes, with the next behind it, and leaves nothing', () => {
  const { arrow, on } = button('.lucide-chevron-right');
  arrowLeads(on);
  expect(arrow.dataset).toEqual({ arrow: '', arrowLeans: '' });
  expect(copies(arrow).map((copy) => copy.children.length)).toEqual([2]);
  expect(arrow.played[0]?.frames).toEqual([{ '--arrow-run': 0 }, { '--arrow-run': 1 }]);
  arrow.played[0]?.end();
  arrowRests(on);
  expect(arrow.dataset).toEqual({});
  expect(arrow.children).toHaveLength(2);
});

it('one that goes back draws back first', () => {
  const { arrow, on } = button('.lucide-arrow-left');
  arrowGoes(on);
  expect(arrow.played[0]?.frames.map((frame) => frame['--arrow-run'])).toEqual([0, -0.45, 1]);
});

it('pressed again before it is there, one new arrow comes and no more', () => {
  const { arrow, on } = button('.lucide-arrow-up');
  arrowLeads(on);
  expect(arrow.played, 'Up says nothing until it is pressed').toHaveLength(0);
  for (let i = 0; i < 5; i++) arrowGoes(on);
  expect(arrow.played).toHaveLength(5);
  expect(copies(arrow)).toHaveLength(1);
  arrow.played[4]?.end();
  expect(copies(arrow)).toHaveLength(0);
  expect(arrow.dataset).toEqual({});
});

it('a round one turns itself: no second one', () => {
  const { arrow, on } = button('.lucide-rotate-cw');
  arrowGoes(on);
  expect(arrow.played).toHaveLength(1);
  expect(copies(arrow)).toHaveLength(0);
});

it.each([
  ['a show control', '.lucide-chevron-right', '[data-show-control]'],
  ['the Sabha flow’s Next', '.lucide-chevron-right', '[data-arrow-still31]'],
  ['a playlist row’s Up', '.lucide-arrow-up', '[data-move]'],
  ['a menu’s arrow', '.lucide-chevron-down', '[aria-haspopup]'],
  ['a fold’s arrow', '.lucide-chevron-right [data-fold-chevron]', 'button'],
  ['an icon that is no arrow', '.lucide-trash-2', 'button'],
])('%s stands still', (_, icon, is) => {
  const { arrow, on } = button(icon, is);
  arrowLeads(on);
  arrowGoes(on);
  expect(arrow.played).toEqual([]);
});

it('while anything is live none goes for the mouse alone, and the pressed one still does', () => {
  vi.mocked(showAsked31).mockReturnValue(true);
  const { arrow, on } = button('.lucide-arrow-up-right');
  arrowLeads(on);
  expect(arrow.dataset).toEqual({});
  arrowGoes(on);
  expect(arrow.played).toHaveLength(1);
});

it('on a phone the page comes in from the side the arrow points to; a key and reduced motion move nothing', () => {
  const { arrow, on } = button('.lucide-chevron-left');
  const surface = new Part('picture');
  const step = (detail: number) => {
    arrowSteps({ currentTarget: on, detail }, surface as unknown as Element, -1);
  };
  step(0);
  expect(arrow.played).toEqual([]);
  step(1);
  expect(arrow.played).toHaveLength(1);
  expect(surface.played[0]?.frames[0]).toEqual({ translate: '-24px 0' });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  step(1);
  expect(surface.played).toHaveLength(1);
});
