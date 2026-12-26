import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installAnswers31, refusingPlace31 } from './answers-bindings';
import * as answers from './answers';

/*
 * What the window's listeners do with a press (alpha.31), on parts that stand in for its buttons and fields: which
 * press is answered, by what, and that a show control never is. What an answer then draws is answers31's own
 * (answers.test.ts, answers-dom.test.ts).
 */
vi.mock('./answers', async (real) => ({
  ...(await real<typeof answers>()),
  answering31: vi.fn(() => true),
  shake31: vi.fn(() => true),
  tickBox31: vi.fn(),
  dissolveWords31: vi.fn(),
  notePress31: vi.fn(),
  stopAnswers31: vi.fn(),
}));
vi.mock('./press', () => ({ keyed31: vi.fn(), rememberPress31: vi.fn() }));

/** A part of the page: the selectors it answers to, and what is in it. */
class Part {
  parentElement: Part | null = null;
  textContent = '';
  isConnected = true;
  ownerDocument = { body: null as Part | null };
  constructor(
    readonly is: string[] = [],
    readonly inside: Part[] = [],
  ) {
    for (const part of inside) part.parentElement = this;
  }
  matches(selector: string) {
    return this.is.some((one) => selector.split(', ').includes(one));
  }
  closest(selector: string): Part | null {
    return this.matches(selector) ? this : (this.parentElement?.closest(selector) ?? null);
  }
  querySelector(selector: string): Part | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  querySelectorAll(selector: string): Part[] {
    return this.inside.flatMap((part) => [
      ...(part.matches(selector) ? [part] : []),
      ...part.querySelectorAll(selector),
    ]);
  }
  contains(other: Part | null): boolean {
    return other === this || this.inside.some((part) => part.contains(other));
  }
  getAttribute(): string | null {
    return null;
  }
}
class Field extends Part {
  type = 'text';
  name = '';
  form = null;
  value = '';
  scrollLeft = 0;
  checked = false;
}
const PRIMARY = "button[data-variant='primary']";
const WRONG = "[aria-invalid='true']";
const button = (...is: string[]) => new Part(['button', PRIMARY, ...is]);

let page: Part;
let heard: Map<string, (event: unknown) => void>;
let how: unknown[];
let frames: (() => void)[];
let stop: () => void;

/** The page with these parts in it, listened to as the window is. */
function listen(...parts: Part[]): void {
  page = new Part([], parts);
  heard = new Map();
  how = [];
  frames = [];
  const listens = {
    addEventListener: (name: string, does: (event: unknown) => void, options: unknown) => {
      heard.set(name, does);
      how.push(options);
    },
    removeEventListener: (name: string) => void heard.delete(name),
  };
  const win = {
    ...listens,
    Element: Part,
    HTMLElement: Part,
    HTMLInputElement: Field,
    performance: { now: () => Date.now() },
    setTimeout: (does: () => void, ms: number) => setTimeout(does, ms),
    clearTimeout: (timer: ReturnType<typeof setTimeout>) => {
      clearTimeout(timer);
    },
    requestAnimationFrame: (does: () => void) => frames.push(does),
  };
  stop = installAnswers31({
    ...listens,
    defaultView: win,
    activeElement: null,
    querySelectorAll: (selector: string) => page.querySelectorAll(selector),
  } as never);
}
/** The mouse down on a part, and its click. */
const press = (target: Part) => {
  heard.get('pointerdown')?.({ target, button: 0 });
  heard.get('click')?.({ target });
};
const frame = () => {
  for (const does of frames.splice(0)) does();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe = () => undefined;
      disconnect = () => undefined;
    },
  );
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('what a window listens for', () => {
  it('cannot hold up, stop or change a press or a key: every listener only looks', () => {
    listen();
    expect(how).toHaveLength(6);
    for (const options of how) expect(options).toEqual({ capture: true, passive: true });
  });
});

describe('a press that is refused', () => {
  it('shakes the field to blame, still wrong once the press is over', () => {
    const wrong = new Field(['input', WRONG]);
    const save = button();
    listen(new Part(['form'], [wrong, save]));
    press(save);
    expect(answers.shake31).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(vi.mocked(answers.shake31).mock.calls).toEqual([[wrong]]);
  });
  it('is never one of a show control’s: nothing beside Next, Back, Oops, Black-out or Clear all shakes for it', () => {
    const search = new Field(["input[type='search']"]);
    search.value = 'Placeholder';
    const clearAll = button('[data-show-control]');
    clearAll.textContent = 'Clear all';
    listen(new Part(['form'], [new Field(['input', WRONG]), search, clearAll]));
    press(clearAll);
    search.value = '';
    vi.advanceTimersByTime(20_000);
    frame();
    expect(answers.shake31).not.toHaveBeenCalled();
    expect(answers.dissolveWords31).not.toHaveBeenCalled();
    expect(answers.tickBox31).not.toHaveBeenCalled();
  });
  it('is said in its dialog or form, or by the fields near it, and nowhere else', () => {
    listen();
    const save = button();
    const form = new Part(['form'], [new Part([], [save])]);
    expect(refusingPlace31(save as never)).toBe(form);
    const add = button();
    const row = new Part([], [new Field(['input']), new Part([], [add])]);
    expect(refusingPlace31(add as never)).toBe(row);
    const alone = button();
    expect(refusingPlace31(new Part([], [alone]).inside[0] as never)).toBeNull();
  });
});

describe('a tick box', () => {
  const box = () => Object.assign(new Field(['input']), { type: 'checkbox' });
  it('answers as it changes', () => {
    const field = box();
    listen(field);
    heard.get('pointerdown')?.({ target: field, button: 0 });
    field.checked = true;
    heard.get('change')?.({ target: field });
    expect(vi.mocked(answers.tickBox31).mock.calls).toEqual([[field]]);
  });
  it('that waits for Drashti to save it answers only once it is saved', () => {
    const field = box();
    listen(field);
    heard.get('pointerdown')?.({ target: field, button: 0 });
    heard.get('change')?.({ target: field });
    frame();
    expect(answers.tickBox31).not.toHaveBeenCalled();
    field.checked = true;
    frame();
    expect(vi.mocked(answers.tickBox31).mock.calls).toEqual([[field]]);
    frame();
    expect(answers.tickBox31).toHaveBeenCalledTimes(1);
  });
  it('pressed and not changed is forgotten with the next press, on anything', () => {
    const field = box();
    listen(field);
    heard.get('pointerdown')?.({ target: field, button: 0 });
    heard.get('pointerdown')?.({ target: new Part([]), button: 0 });
    // As it was at that press: held still, it would be waited for as one not saved yet.
    heard.get('change')?.({ target: field });
    expect(vi.mocked(answers.tickBox31).mock.calls).toEqual([[field]]);
  });
});

describe('a search box', () => {
  it('has its words come apart when a press of Clear has emptied it, not when it has not', () => {
    const search = new Field(["input[type='search']"]);
    const clear = new Part(['button']);
    clear.textContent = 'Clear';
    listen(search, clear);
    search.value = 'Placeholder words';
    press(clear);
    frame();
    expect(answers.dissolveWords31).not.toHaveBeenCalled();
    press(clear);
    search.value = '';
    frame();
    expect(vi.mocked(answers.dissolveWords31).mock.calls).toEqual([[search, 'Placeholder words', 0]]);
  });
});
