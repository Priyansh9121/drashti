import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerUndo, ownUndo, refuseElsewhere } from './edit-undo';

/*
 * Undo and Redo belong to where the keyboard is (alpha.31). The page here says what Chromium was seen to say: whose
 * typing is the last on its one list (`typed`), told at that field before it is taken back. The real windows:
 * tests/e2e/hard/hard-undo-key.strict.ts.
 */

class El {
  isContentEditable = false;
  value = '';
  constructor(readonly tagName: string) {}
}

let on: El;
let typed: El[];
let own: string[];
const heard = new Map<string, (e: unknown) => void>();
const menu = new Map<string, () => void>();

/** Chromium takes back what was typed last, unless the page refuses it. */
function chromium(): void {
  const last = typed.at(-1);
  if (!last) return;
  let refused = false as boolean;
  heard.get('beforeinput')?.({
    inputType: 'historyUndo',
    target: last,
    preventDefault: () => (refused = true),
  });
  if (refused) return;
  typed.pop();
  last.value = '';
}

beforeEach(() => {
  own = [];
  typed = [];
  heard.clear();
  menu.clear();
  const listen = (how: string) => (listener: () => void) => {
    menu.set(how, listener);
    return () => menu.delete(how);
  };
  vi.stubGlobal('HTMLElement', El);
  vi.stubGlobal('document', {
    get activeElement() {
      return on;
    },
    queryCommandEnabled: (how: string) => how === 'undo' && typed.length > 0,
    addEventListener: (type: string, listener: (e: unknown) => void) => heard.set(type, listener),
    removeEventListener: (type: string) => heard.delete(type),
  });
  vi.stubGlobal('window', {
    drashti: { app: { onUndo: listen('undo'), onRedo: listen('redo'), undoTyping: chromium } },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const field = (value: string) => {
  const el = new El('INPUT');
  el.value = value;
  if (value) typed.push(el);
  return el;
};

describe('Undo belongs to where the keyboard is', () => {
  const ways = { 'the menu': () => menu.get('undo')?.(), 'Windows’ own key': chromium };
  for (const [way, press] of Object.entries(ways))
    it(`${way}: the field with typing of its own, else the window’s last change; never both, never another field`, () => {
      const stop = answerUndo({ undo: () => own.push('undo') });
      const search = field('word');
      for (on of [new El('BODY'), new El('BUTTON'), new El('SECTION'), new El('INPUT'), new El('SELECT')]) {
        press();
        expect(own.splice(0), on.tagName).toEqual(['undo']);
        expect(search.value).toBe('word');
      }
      on = search;
      press();
      expect(search.value).toBe('');
      expect(own).toEqual([]);
      stop();
      expect([...heard.keys(), ...menu.keys()]).toEqual([]);
    });

  it('a key held down in a field takes back its typing and stops there; pressed again, or held elsewhere, it goes on', () => {
    answerUndo({ undo: () => own.push('undo') });
    const press = (repeat: boolean) => {
      // Heard late, as by a page busy for a moment: its time is long past.
      heard.get('keydown')?.({ repeat, timeStamp: performance.now() - 2000 });
      menu.get('undo')?.();
    };
    const search = field('word');
    on = search;
    press(false);
    for (let n = 0; n < 9; n++) press(true);
    expect(search.value).toBe('');
    expect(own, 'nothing of the window’s own by a held key').toEqual([]);
    press(false);
    expect(own.splice(0), 'pressed again').toEqual(['undo']);
    on = new El('BODY');
    press(false);
    press(true);
    expect(own.splice(0), 'held with the keyboard in no field').toEqual(['undo', 'undo']);
    on = field('');
    press(true);
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 1000);
    menu.get('undo')?.();
    expect(own, 'and the Edit menu by the mouse, a second later').toEqual(['undo']);
  });

  it('a slide’s text box has steps of its own: the window takes them back, not Chromium', () => {
    answerUndo({ undo: () => own.push('undo') });
    on = field('line');
    on.isContentEditable = true;
    menu.get('undo')?.();
    chromium();
    expect(own).toEqual(['undo', 'undo']);
    expect(on.value).toBe('line');
  });

  it('a field with nothing typed on the page passes it on; Redo, with nothing of the window’s own, does nothing', () => {
    answerUndo({ undo: () => own.push('undo') });
    on = field('');
    menu.get('undo')?.();
    expect(own).toEqual(['undo']);
    menu.get('redo')?.();
    expect(own).toEqual(['undo']);
  });

  it('what is open over the window with steps of its own has both to itself, and what is behind it neither', () => {
    answerUndo({ undo: () => own.push('behind'), redo: () => own.push('behind') });
    on = new El('BUTTON');
    const press = () => {
      menu.get('undo')?.();
      menu.get('redo')?.();
      return own.splice(0);
    };
    const closeLayouts = ownUndo({ undo: () => own.push('layouts') });
    expect(press(), 'no Redo there: nothing').toEqual(['layouts']);
    const closePicture = ownUndo({ undo: () => own.push('picture'), redo: () => own.push('picture again') });
    expect(press(), 'the one opened last').toEqual(['picture', 'picture again']);
    closeLayouts();
    expect(press()).toEqual(['picture', 'picture again']);
    closePicture();
    expect(press()).toEqual(['behind', 'behind']);
  });

  it('a window with no change of its own takes no letter from a field nobody is in, and its own field’s as before', () => {
    const stop = refuseElsewhere();
    const name = field('word');
    for (on of [new El('BUTTON'), new El('INPUT')]) chromium();
    expect(name.value).toBe('word');
    on = name;
    chromium();
    expect(name.value).toBe('');
    stop();
    expect([...heard.keys()]).toEqual([]);
  });
});
