import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contrastRatio } from '../../../../shared/words/contrast';
import { installAnswers31, saidOfThis31 } from './answers-bindings';
import { answering31, moving31, swapWords31 } from './answers';
import { installConsolePointer30 } from '../console/console-pointer-bindings';
import { cameWithItsPlace31, settlePlace31 } from '../notices/notice';
import { groundsUnder31, lightWords31 } from './work-light';

/*
 * What the small answers do to a page (alpha.31), on parts that stand in for it: only what is read and written here is
 * there. The app itself is driven in tests/e2e/top-bar-and-tools/small-answers.spec.ts.
 */

type Styles = Record<string, string>;
const nothing = () => undefined;
interface Page {
  hidden: boolean;
  body: { keyed: boolean; hasAttribute: (name: string) => boolean };
  documentElement: { dataset: Styles };
  createElement: (name: string) => unknown;
}
class Part {
  parentElement: Part | null = null;
  children: Part[] = [];
  dataset: Record<string, string> = {};
  id = '';
  isConnected = true;
  offsetLeft = 0;
  offsetTop = 0;
  offsetWidth = 60;
  offsetHeight = 16;
  clientWidth = 60;
  playing: Playing[] = [];
  style: Styles & { setProperty: (name: string, value: string) => void; removeProperty: (n: string) => void };
  constructor(
    readonly is: string[] = [],
    public seen: () => Styles = () => ({}),
  ) {
    const own: Styles = { transition: '', background: '', borderColor: '', boxShadow: '', isolation: '' };
    this.style = Object.assign<Styles, Pick<Part['style'], 'setProperty' | 'removeProperty'>>(own, {
      setProperty: (name: string, value: string) => void (own[name] = value),
      removeProperty: (name: string) => void (own[name] = ''),
    });
  }
  ownerDocument: Page = page;
  get offsetParent() {
    return this.parentElement;
  }
  setAttribute(name: string) {
    this.is.push(`[${name}]`);
  }
  removeAttribute(name: string) {
    this.is.splice(this.is.indexOf(`[${name}]`), 1);
  }
  hasAttribute(name: string) {
    return this.is.includes(`[${name}]`);
  }
  append(...parts: Part[]) {
    for (const part of parts) part.parentElement = this;
    this.children.push(...parts);
  }
  prepend(part: Part) {
    part.parentElement = this;
    this.children.unshift(part);
  }
  getBoundingClientRect = () => ({ left: 0, top: 0, width: this.offsetWidth, height: this.offsetHeight });
  remove() {
    const at = this.parentElement?.children ?? [];
    at.splice(at.indexOf(this), 1);
    this.isConnected = false;
  }
  matches(selector: string) {
    return this.is.some((one) => selector.includes(one));
  }
  closest(selector: string): Part | null {
    return this.matches(selector) ? this : (this.parentElement?.closest(selector) ?? null);
  }
  querySelector(selector: string): Part | null {
    const own = selector.startsWith(':scope > [data-answer-face31]') ? 'answerFace31' : null;
    return this.children.find((part) => own !== null && own in part.dataset) ?? null;
  }
  animate() {
    const animation = new Playing();
    this.playing.push(animation);
    return animation;
  }
}
class Playing {
  ends: (() => void)[] = [];
  addEventListener(_: string, done: () => void) {
    this.ends.push(done);
  }
  cancel = nothing;
  finish() {
    for (const done of this.ends) done();
  }
}
/** A canvas of one point, for hex colours and the empty one. */
const canvas = () => {
  const pen = {
    fillStyle: '',
    clearRect: nothing,
    fillRect: nothing,
    getImageData: () => ({
      data: /^#[\da-f]{6}$/u.test(pen.fillStyle)
        ? [...[1, 3, 5].map((at) => parseInt(pen.fillStyle.slice(at, at + 2), 16)), 255]
        : [0, 0, 0, 0],
    }),
  };
  return { getContext: () => pen };
};
const page: Page = {
  hidden: false,
  body: { keyed: false, hasAttribute: (name: string) => name === 'data-by-key' && page.body.keyed },
  documentElement: { dataset: { consoleMotion30: 'on' } },
  createElement: (name: string) => (name === 'canvas' ? canvas() : new Part()),
};
const doc = page as unknown as Document;
const node = (part: Part) => part as unknown as HTMLElement;
let rootStyles: Styles = {};

beforeEach(() => {
  page.body.keyed = false;
  rootStyles = {};
  vi.stubGlobal('HTMLElement', Part);
  vi.stubGlobal('getComputedStyle', (of: unknown) => {
    if (!(of instanceof Part)) return { getPropertyValue: (name: string) => rootStyles[name] ?? '' };
    const seen: Styles = {
      fontSize: '14px',
      paddingLeft: '0',
      paddingRight: '0',
      // Laid over the button, as ui/movement/answers31.css has it: it takes no room in it.
      position: 'answerOld31' in of.dataset ? 'absolute' : '',
      ...of.seen(),
    };
    return {
      backgroundColor: '',
      backgroundImage: 'none',
      background: '',
      ...seen,
      getPropertyValue: (name: string) => seen[name] ?? '',
    };
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('for a press made on the keyboard', () => {
  it('no answer plays, and the page still counts as one that moves', () => {
    expect(answering31(doc)).toBe(true);
    page.body.keyed = true;
    expect(answering31(doc)).toBe(false);
    expect(moving31(doc)).toBe(true);
  });
  it('no key has an answer of its own to look for, and no press or key has the window searched', () => {
    const heard = new Map<string, (event: unknown) => void>();
    const listens = {
      addEventListener: (name: string, does: (event: unknown) => void) => void heard.set(name, does),
      removeEventListener: (name: string) => void heard.delete(name),
    };
    const searched = vi.fn(() => []);
    const win = {
      ...listens,
      Element: Part,
      HTMLElement: Part,
      HTMLInputElement: Playing,
      performance: { now: () => 0 },
    };
    const stop = installAnswers31({
      ...page,
      ...listens,
      defaultView: win,
      querySelectorAll: searched,
    } as never);
    // A key, and a drag, are heard for one thing only: that the last thing done was no press (press.ts).
    const names = ['change', 'click', 'dragstart', 'invalid', 'keydown', 'pointerdown'];
    expect([...heard.keys()].sort()).toEqual(names);
    heard.get('pointerdown')?.({ target: new Part() });
    heard.get('keydown')?.({ target: new Part() });
    heard.get('dragstart')?.({ target: new Part() });
    expect(searched).not.toHaveBeenCalled();
    stop();
    expect(heard.size).toBe(0);
  });
});

describe('words that say work is running', () => {
  it('are measured in the colours their button is going to, as it turns itself off', () => {
    // On: dark words on gold. Off: pale words on black, which they ease to.
    const button: Part = new Part(['button'], () =>
      button.style['transition'] === 'none' ? { backgroundColor: '#1b1b1e' } : { backgroundColor: '#f0c45c' },
    );
    button.style['transition'] = 'color 1s';
    const words = new Part([], () => ({
      color: button.style['transition'] === 'none' ? '#c4c3c6' : '#17120a',
    }));
    button.append(words);
    lightWords31(node(words));
    for (const name of ['--work-base31', '--work-band31'])
      expect(contrastRatio(words.style[name] ?? '', '#1b1b1e'), name).toBeGreaterThanOrEqual(7);
    expect(button.style['transition']).toBe('color 1s');
  });
  it('are measured against the moving light at its strongest, where it is behind them', () => {
    const ground = new Part(['[data-light-ground31]'], () => ({ backgroundColor: '#050506' }));
    const words = new Part();
    ground.append(words);
    expect(groundsUnder31(node(words))).toEqual([[5, 5, 6]]);
    rootStyles = { '--console-wbg': '#6a4025' };
    expect(groundsUnder31(node(words))).toEqual([
      [5, 5, 6],
      [106, 64, 37],
    ]);
    // On a box of its own, the light is not seen through it.
    const box = new Part([], () => ({ backgroundColor: '#17171a' }));
    ground.append(box);
    const inBox = new Part();
    box.append(inBox);
    expect(groundsUnder31(node(inBox))).toEqual([[23, 23, 26]]);
  });
});

describe('words that change twice', () => {
  it('leave their button’s second face alone when the first change’s time is up', () => {
    const button = new Part(['[data-console-button30]'], () => ({ borderTopWidth: '1px' }));
    const label = new Part();
    button.append(label);
    button.style['background'] = 'gold';
    label.offsetWidth = button.clientWidth = 90;
    swapWords31(node(label), 'Save');
    const first = button.children.find((part) => 'answerOld31' in part.dataset)?.playing[0];
    expect(button.style['background']).toBe('transparent');
    swapWords31(node(label), 'Saving…');
    expect(button.style['background']).toBe('transparent');
    // The browser says the first is over only now.
    first?.finish();
    expect(button.style['background']).toBe('transparent');
    const second = button.children.find((part) => 'answerOld31' in part.dataset)?.playing[0];
    expect(second).not.toBe(first);
    second?.finish();
    expect(button.style['background']).toBe('gold');
    expect(button.children).toEqual([label]);
  });
});

describe('words that change in a button held as wide as it was', () => {
  it('leave its face alone: it has not grown or shrunk', () => {
    const button = new Part(['[data-console-button30]'], () => ({ borderTopWidth: '1px' }));
    const label = new Part();
    button.append(label);
    button.style['background'] = 'gold';
    button.clientWidth = 90;
    label.offsetWidth = 85;
    swapWords31(node(label), 'Send');
    expect(button.children.some((part) => 'answerOld31' in part.dataset)).toBe(true);
    expect(button.children.some((part) => 'answerFace31' in part.dataset)).toBe(false);
    expect(button.style['background']).toBe('gold');
  });
});

describe('a main button that is drawn aside by the pointer and has new words', () => {
  /** The button, and the page's own pointer over it (console-pointer-bindings.ts). */
  const pointedAt = () => {
    const heard = new Map<string, (event: unknown) => void>();
    const listens = {
      addEventListener: (name: string, does: (event: unknown) => void) => void heard.set(name, does),
      removeEventListener: nothing,
    };
    let changed: (records: unknown[]) => void = nothing;
    installConsolePointer30({
      ...page,
      ...listens,
      body: { matches: (selector: string) => selector.includes('.operator') },
      documentElement: {
        dataset: { consoleMotion30: 'on', consolePointer30: 'yes', arrangement: 'console' },
      },
      defaultView: {
        addEventListener: nothing,
        cancelAnimationFrame: nothing,
        getComputedStyle,
        Element: Part,
        HTMLElement: Part,
        MutationObserver: class {
          constructor(does: typeof changed) {
            changed = does;
          }
          observe = nothing;
        },
      },
    } as never);
    const button = new Part(['[data-console-button30]', '[data-console-magnetic30]'], () => ({
      borderTopWidth: '1px',
    }));
    const label = new Part();
    button.append(label);
    button.style['background'] = 'gold';
    label.offsetWidth = button.clientWidth = 90;
    return {
      ground: () => button.style['background'],
      move: () =>
        heard.get('pointermove')?.({ target: button, pointerType: 'mouse', clientX: 9, clientY: 9 }),
      key: () => heard.get('keydown')?.({}),
      turnsOff: () => {
        button.is.push(':disabled');
        changed([]);
      },
      says: () => {
        swapWords31(node(label), 'Save');
        const old = button.children.find((part) => 'answerOld31' in part.dataset);
        return () => old?.playing[0]?.finish();
      },
    };
  };
  it('has its own ground again after both, where the pointer had it first and it turns itself off', () => {
    const { ground, move, says, turnsOff } = pointedAt();
    move();
    expect(ground()).toBe('transparent');
    const over = says();
    turnsOff();
    expect(ground()).toBe('gold');
    over();
    expect(ground()).toBe('gold');
  });
  it('and where its words had it first and the pointer moves on it', () => {
    const { ground, move, says, key } = pointedAt();
    const over = says();
    expect(ground()).toBe('transparent');
    move();
    over();
    expect(ground()).toBe('gold');
    move();
    expect(ground()).toBe('transparent');
    key();
    expect(ground()).toBe('gold');
  });
});

describe('a notice that stood there already', () => {
  it('comes with its tab each time the tab is chosen, and is news only once the tab is in sight', () => {
    const tab = new Part(["[role='tabpanel']"]);
    const notice = new Part();
    tab.append(notice);
    tab.id = 'songs';
    expect(cameWithItsPlace31(node(notice))).toBe(true);
    settlePlace31(node(tab));
    expect(cameWithItsPlace31(node(notice))).toBe(false);
    tab.id = 'words';
    expect(cameWithItsPlace31(node(notice))).toBe(true);
  });
});

describe('an error still standing after a press', () => {
  const place = (busy: Part | null) => {
    const inside = new Part();
    const part = new Part();
    part.append(inside);
    return {
      inside,
      part: Object.assign(part, {
        querySelector: () => busy,
        contains: (one: Part) => one === part || part.children.includes(one),
      }) as unknown as Element,
    };
  };
  const at = (part: unknown) => part as Element;
  it('answers it where the press opened nothing else', () => {
    const { part, inside } = place(null);
    expect(saidOfThis31(part, at(inside))).toBe(true);
    expect(saidOfThis31(part, null)).toBe(true);
    expect(saidOfThis31(part, at({ ownerDocument: { body: null } }))).toBe(false);
  });
  it('is no answer while it is being asked', () => {
    const { part, inside } = place(new Part());
    expect(saidOfThis31(part, at(inside))).toBe(false);
  });
});
