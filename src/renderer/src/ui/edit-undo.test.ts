import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerUndo } from './edit-undo';

/*
 * Undo and Redo belong to where the keyboard is (alpha.31). The page here says what Chromium was seen to say: whose
 * typing is the last on its one list (`typed`), told at that field before it is taken back. The real windows:
 * tests/e2e/a31-hard-undo-key.strict.ts.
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
  let refused = false;
  heard.get('beforeinput')?.({
    inputType: 'historyUndo',
    target: last,
    preventDefault: () => (refused = true),
  });
  if (!refused) (typed.pop() as El).value = '';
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
afterEach(() => vi.unstubAllGlobals());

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
});
