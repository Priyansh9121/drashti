// eslint-disable-next-line no-restricted-imports -- only this test: what is let go of is seen once the rubbish is collected
import { setFlagsFromString } from 'node:v8';
// eslint-disable-next-line no-restricted-imports -- only this test: what is let go of is seen once the rubbish is collected
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as FocusKeeper from './focus-keeper';

/*
 * Recovery choices and timing, with a small DOM stand-in (the real Chromium keyboard, scroll and ring checks are in
 * focus-keeper.spec.ts). Removal here deliberately emits no focusout: DOM removal is not a dependable blur signal.
 */
class Element extends EventTarget {
  readonly children: Element[] = [];
  readonly attrs = new Map<string, string>();
  parentElement: Element | null = null;
  readonly dataset: Record<string, string> = {};
  constructor(readonly tagName: string) {
    super();
  }
  get isConnected(): boolean {
    return page.body.contains(this);
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
    if (name === 'data-testid') this.dataset['testid'] = value;
    page.mutate({ type: 'attributes', target: this, attributeName: name });
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name);
    page.mutate({ type: 'attributes', target: this, attributeName: name });
  }
  contains(el: Element): boolean {
    return el === this || this.children.some((child) => child.contains(el));
  }
  matches(selector: string): boolean {
    return selector.split(',').some((part) => {
      let s = part.trim();
      const excluded = [...s.matchAll(/:not\(([^)]+)\)/gu)].some((m) => this.matches(m[1] ?? ''));
      if (excluded) return false;
      s = s.replace(/:not\(([^)]+)\)/gu, '');
      if (s.includes(':disabled')) {
        if (!this.hasAttribute('disabled')) return false;
        s = s.replace(':disabled', '');
      }
      const tag = /^[a-z][a-z0-9-]*/iu.exec(s)?.[0];
      if (tag && tag.toUpperCase() !== this.tagName) return false;
      for (const [, name, value] of s.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/gu)) {
        if (name === undefined || !this.hasAttribute(name)) return false;
        if (value !== undefined && this.getAttribute(name) !== value) return false;
      }
      return true;
    });
  }
  closest(selector: string): Element | null {
    if (this.matches(selector)) return this;
    return this.parentElement?.closest(selector) ?? null;
  }
  getClientRects(): object[] {
    return this.isConnected && this.closest('[hidden]') === null ? [{}] : [];
  }
  focus(): void {
    if (
      !this.isConnected ||
      this.closest('[disabled], [hidden], [inert]') ||
      !this.matches('button, input, select, textarea, a[href], [tabindex]')
    )
      return;
    const before = page.activeElement;
    if (before === this) return;
    page.activeElement = this;
    before.dispatchEvent(new Event('blur'));
    page.emit('focusout', { target: before, relatedTarget: this });
    page.emit('focusin', { target: this });
  }
  remove(): void {
    const parent = this.parentElement;
    if (!parent) return;
    parent.children.splice(parent.children.indexOf(this), 1);
    this.parentElement = null;
    if (this.contains(page.activeElement)) page.activeElement = page.body;
    page.mutate({ type: 'childList', target: parent, removedNodes: [this] });
  }
}

class Page {
  readonly body = new Element('BODY');
  activeElement = this.body;
  readonly listeners = new Map<string, ((e: object) => void)[]>();
  readonly frames: FrameRequestCallback[] = [];
  readonly mutations: object[] = [];
  observer: { callback: (records: object[]) => void; options: MutationObserverInit } | null = null;
  node(tag: string, attrs: Record<string, string> = {}, parent = this.body): Element {
    const el = new Element(tag.toUpperCase());
    parent.children.push(el);
    el.parentElement = parent;
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    return el;
  }
  querySelectorAll(selector: string): Element[] {
    const descend = (el: Element): Element[] => el.children.flatMap((child) => [child, ...descend(child)]);
    return descend(this.body).filter((el) => el.matches(selector));
  }
  addEventListener(type: string, callback: (e: object) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), callback]);
  }
  emit(type: string, event: object): void {
    for (const callback of this.listeners.get(type) ?? []) callback(event);
  }
  mutate(record: { type: string; attributeName?: string; target: Element; removedNodes?: Element[] }): void {
    const observer = this.observer;
    if (!observer) return;
    if (record.type === 'childList' && observer.options.childList !== true) return;
    if (
      record.type === 'attributes' &&
      !observer.options.attributeFilter?.includes(record.attributeName ?? '')
    )
      return;
    this.mutations.push(record);
  }
  flushMutations(): void {
    const records = this.mutations.splice(0);
    if (records.length > 0) this.observer?.callback(records);
  }
  frame(): void {
    this.flushMutations();
    const callbacks = this.frames.splice(0);
    for (const callback of callbacks) callback(0);
  }
  settle(): void {
    this.frame();
    this.frame();
  }
}

let page: Page;
let keeper: typeof FocusKeeper;
const html = (el: Element) => el as unknown as HTMLElement;

beforeEach(async () => {
  vi.resetModules();
  page = new Page();
  vi.stubGlobal('HTMLElement', Element);
  vi.stubGlobal('document', page);
  vi.stubGlobal('CSS', { escape: (value: string) => value });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => page.frames.push(callback));
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(readonly callback: (records: object[]) => void) {}
      observe(_target: unknown, options: MutationObserverInit): void {
        page.observer = { callback: this.callback, options };
      }
    },
  );
  keeper = await import('./focus-keeper');
});

afterEach(() => vi.unstubAllGlobals());

describe('the operator focus keeper', () => {
  it('installs once without drawing, scheduling or taking the keyboard', () => {
    keeper.installFocusKeeper();
    keeper.installFocusKeeper();
    expect(page.listeners.get('focusin')).toHaveLength(1);
    expect(page.frames).toHaveLength(0);
    expect(page.activeElement).toBe(page.body);
  });

  it('recovers a removed control without a focusout, in its group, after giving local recovery two frames', () => {
    const group = page.node('div', { role: 'group', 'aria-label': 'Clear one layer' });
    const clear = page.node('button', {}, group);
    const otherShowControl = page.node('button', {}, group);
    keeper.installFocusKeeper();
    clear.focus();
    clear.remove();
    page.frame();
    expect(page.activeElement).toBe(page.body);
    page.frame();
    expect(page.activeElement).toBe(group);
    expect(group.getAttribute('tabindex')).toBe('-1');
    expect(group.hasAttribute('data-focus-kept')).toBe(true);
    otherShowControl.focus();
    expect(group.hasAttribute('tabindex')).toBe(false);
    expect(group.hasAttribute('data-focus-kept')).toBe(false);
  });

  it('recovers a disabled control even if Chromium still calls it the active element', () => {
    const foot = page.node('footer', { 'aria-label': 'Show controls' });
    const clear = page.node('button', {}, foot);
    keeper.installFocusKeeper();
    clear.focus();
    clear.setAttribute('disabled', '');
    page.settle();
    expect(page.activeElement).toBe(foot);
  });

  it('recovers a still-active disabled clear at the mutation checkpoint without waiting for a frame', () => {
    const group = page.node('div', { role: 'group', 'aria-label': 'Clear one layer' });
    const clear = page.node('button', { 'data-show-control': '' }, group);
    keeper.installFocusKeeper();
    clear.focus();
    clear.setAttribute('disabled', '');
    // On the Mac the disabled button can still be active. No animation frame has run yet.
    expect(page.activeElement).toBe(clear);
    page.flushMutations();
    expect(page.activeElement).toBe(group);
    expect(group.hasAttribute('data-focus-kept')).toBe(true);
    expect(page.activeElement.hasAttribute('data-show-control')).toBe(false);
  });

  it('leaves usable local focus alone when a disabled control is observed after the handler finishes', () => {
    const region = page.node('main');
    const action = page.node('button', {}, region);
    const row = page.node('button', {}, region);
    keeper.installFocusKeeper();
    action.focus();
    action.setAttribute('disabled', '');
    row.focus();
    page.flushMutations();
    page.settle();
    expect(page.activeElement).toBe(row);
    expect(region.hasAttribute('data-focus-kept')).toBe(false);
  });

  it('does not recover a control re-enabled before the mutation checkpoint', () => {
    const group = page.node('div', { role: 'group', 'aria-label': 'Clear one layer' });
    const clear = page.node('button', { 'data-show-control': '' }, group);
    keeper.installFocusKeeper();
    clear.focus();
    clear.setAttribute('disabled', '');
    clear.removeAttribute('disabled');
    page.flushMutations();
    page.settle();
    expect(page.activeElement).toBe(clear);
    expect(group.hasAttribute('data-focus-kept')).toBe(false);
  });

  it('leaves a component or an operator the focus they chose during the two frames', () => {
    const main = page.node('main');
    const removed = page.node('button', {}, main);
    const chosen = page.node('button', {}, main);
    keeper.installFocusKeeper();
    removed.focus();
    removed.remove();
    page.frame();
    chosen.focus();
    page.frame();
    expect(page.activeElement).toBe(chosen);
    expect(main.hasAttribute('tabindex')).toBe(false);
  });

  it('leaves a list’s usable recovery alone, and recovers its region if the whole list goes', () => {
    const main = page.node('main');
    const list = page.node('ul', { tabindex: '-1' }, main);
    const row = page.node('button', {}, list);
    keeper.installFocusKeeper();
    row.focus();
    row.setAttribute('disabled', '');
    page.frame();
    // A local handler makes the moved row usable and focuses it before the keeper's grace period ends.
    row.removeAttribute('disabled');
    row.focus();
    page.frame();
    expect(page.activeElement).toBe(row);
    list.remove();
    page.settle();
    expect(page.activeElement).toBe(main);
  });

  it('recovers a removed rename field in its region while its focusable list remains', () => {
    const region = page.node('section', { 'aria-label': 'Playlists' });
    const list = page.node('ul', { tabindex: '-1' }, region);
    const field = page.node('input', { 'data-testid': 'rename-field' }, list);
    keeper.installFocusKeeper();
    field.focus();
    field.remove();
    page.frame();
    expect(page.activeElement).toBe(page.body);
    page.frame();
    expect(list.isConnected).toBe(true);
    expect(page.activeElement).toBe(region);
    expect(region.hasAttribute('data-focus-kept')).toBe(true);
  });

  it('goes to the row that came in the place of the one deleted, never to one of its keys', () => {
    const region = page.node('section', { 'aria-label': 'Lower thirds' });
    const list = page.node('ul', { tabindex: '-1' }, region);
    const rows = ['one', 'two', 'three'].map((name) => {
      const row = page.node('li', { 'data-select-id': name }, list);
      return { row, trash: page.node('button', { 'data-testid': 'placeholder-delete' }, row) };
    });
    // Under the rows, no row: “Add a video…”.
    page.node('button', {}, page.node('li', {}, list));
    const [one, two, three] = rows;
    if (!one || !two || !three) throw new Error('no rows');
    keeper.installFocusKeeper();
    // The next one, the one before when the last went, and with one of two left still not its Delete.
    two.trash.focus();
    two.row.remove();
    page.settle();
    expect(page.activeElement).toBe(three.row);
    expect(three.row.hasAttribute('data-focus-kept')).toBe(true);
    three.trash.focus();
    expect(three.row.hasAttribute('tabindex')).toBe(false);
    three.row.remove();
    page.settle();
    expect(page.activeElement).toBe(one.row);
    // A list whose chosen row alone has a Delete: the next one is chosen as this one goes.
    one.trash.focus();
    const chosenNext = page.node('li', { 'data-select-id': 'next' }, list);
    one.row.remove();
    page
      .node('button', { 'data-testid': 'placeholder-delete' }, chosenNext)
      .setAttribute('aria-label', 'next');
    page.settle();
    expect(page.activeElement).toBe(chosenNext);
    // The last of all: its part of the window.
    chosenNext.remove();
    page.settle();
    expect(page.activeElement).toBe(region);
  });

  it('goes to the row in the place of a whole deck deleted from one of its slides', () => {
    const list = page.node('ul', {}, page.node('section', { 'aria-label': 'Playlist: Placeholder' }));
    const deck = page.node('li', {}, list);
    const slide = page.node('button', {}, page.node('li', {}, page.node('ul', {}, deck)));
    const next = page.node('li', {}, list);
    keeper.installFocusKeeper();
    slide.focus();
    deck.remove();
    page.settle();
    expect(page.activeElement).toBe(next);
  });

  it('never takes the same key of something else for the one that went, in no list too', () => {
    const main = page.node('main');
    const gone = page.node('button', { 'data-testid': 'placeholder-delete' }, main);
    const other = page.node('button', { 'data-testid': 'placeholder-delete' }, main);
    keeper.installFocusKeeper();
    gone.focus();
    gone.remove();
    page.settle();
    expect(other.isConnected).toBe(true);
    expect(page.activeElement).toBe(main);
  });

  it('leaves a moved item the usable focus its list restores during the grace period', () => {
    const region = page.node('main');
    const list = page.node('ul', { tabindex: '-1' }, region);
    const old = page.node('button', {}, list);
    keeper.installFocusKeeper();
    old.focus();
    old.remove();
    page.frame();
    const moved = page.node('button', {}, list);
    moved.focus();
    page.frame();
    expect(page.activeElement).toBe(moved);
    expect(region.hasAttribute('data-focus-kept')).toBe(false);
  });

  it('keeps focus in the new header when the old mode and its header go together', () => {
    const mode = page.node('div');
    const header = page.node('header', {}, mode);
    const button = page.node('button', {}, header);
    keeper.installFocusKeeper();
    button.focus();
    mode.remove();
    const next = page.node('header');
    page.settle();
    expect(page.activeElement).toBe(next);
  });

  it('keeps focus on the mode’s own switch in the other mode, never round the whole header', () => {
    const modeSwitch = (mode: string, header: ReturnType<typeof page.node>) =>
      page.node(
        'span',
        { role: 'group', 'aria-label': `Interface mode: ${mode}`, 'data-console-mode': mode },
        header,
      );
    const old = page.node('header');
    const button = page.node('button', {}, modeSwitch('Pro', old));
    keeper.installFocusKeeper();
    button.focus();
    old.remove();
    const next = page.node('header');
    page.node('span', { role: 'group', 'aria-label': 'Placeholder other group' }, next);
    const group = modeSwitch('Simple', next);
    page.settle();
    expect(page.activeElement).toBe(group);
    expect(group.hasAttribute('data-focus-kept')).toBe(true);
    expect(next.hasAttribute('data-focus-kept')).toBe(false);
  });

  it('prefers the same control made again, but never guesses between duplicate test ids', () => {
    const main = page.node('main');
    const old = page.node('button', { 'data-testid': 'placeholder-action' }, main);
    keeper.installFocusKeeper();
    old.focus();
    old.remove();
    const replacement = page.node('button', { 'data-testid': 'placeholder-action' }, main);
    page.settle();
    expect(page.activeElement).toBe(replacement);
    replacement.remove();
    page.node('button', { 'data-testid': 'placeholder-action' }, main);
    page.node('button', { 'data-testid': 'placeholder-action' }, main);
    page.settle();
    expect(page.activeElement).toBe(main);
  });

  it('records a vanished dialog opener and returns to its region when the dialog closes', () => {
    const status = page.node('footer', { 'aria-label': 'Status' });
    const opener = page.node('button', {}, status);
    keeper.installFocusKeeper();
    opener.focus();
    opener.remove();
    expect(keeper.focusOrigin()).toBe(opener);
    const dialog = page.node('div', { role: 'dialog', 'aria-modal': 'true' });
    const close = page.node('button', {}, dialog);
    close.focus();
    page.settle();
    expect(page.activeElement).toBe(close);
    dialog.remove();
    keeper.giveFocusBack(html(opener));
    expect(page.activeElement).toBe(status);
  });

  it('remembers the outside opener when autofocus ran before the dialog trap effect', () => {
    const header = page.node('header');
    const opener = page.node('button', {}, header);
    keeper.installFocusKeeper();
    opener.focus();
    const dialog = page.node('div', { role: 'dialog', 'aria-modal': 'true' });
    const field = page.node('input', {}, dialog);
    field.focus();
    const before = keeper.focusOrigin(html(dialog));
    expect(before).toBe(opener);
    dialog.remove();
    if (before) keeper.giveFocusBack(before);
    expect(page.activeElement).toBe(opener);
  });

  it('a nested autofocus dialog returns to its opener in the outer dialog', () => {
    const header = page.node('header');
    const opener = page.node('button', {}, header);
    keeper.installFocusKeeper();
    opener.focus();
    const outer = page.node('div', { role: 'dialog', 'aria-modal': 'true' });
    const nestedOpener = page.node('button', {}, outer);
    nestedOpener.focus();
    const inner = page.node('div', { role: 'dialog', 'aria-modal': 'true' });
    // Before the new dialog takes focus, the current control is the nested opener.
    expect(keeper.focusOrigin(html(inner))).toBe(nestedOpener);
    page.node('input', {}, inner).focus();
    const before = keeper.focusOrigin(html(inner));
    expect(before).toBe(nestedOpener);
    inner.remove();
    if (before) keeper.giveFocusBack(before);
    expect(page.activeElement).toBe(nestedOpener);
  });

  it('keeps the opener’s region through several controls in a portal without its own landmark', () => {
    const main = page.node('main');
    const opener = page.node('button', {}, main);
    keeper.installFocusKeeper();
    opener.focus();
    const card = page.node('div', { role: 'note' });
    const manual = page.node('button', {}, card);
    const gotIt = page.node('button', {}, card);
    manual.focus();
    gotIt.focus();
    card.remove();
    page.settle();
    expect(page.activeElement).toBe(main);
  });

  it('a question that went with the old mode and is asked again in the new one gives the keyboard to the new middle', () => {
    for (const [was, is] of [
      [{}, { 'aria-label': 'Playlist' }],
      [{ 'aria-label': 'Playlist' }, {}],
    ] as Record<string, string>[][]) {
      const mode = page.node('div');
      const opener = page.node('button', {}, page.node('main', was, mode));
      keeper.installFocusKeeper();
      opener.focus();
      const question = () => {
        const dialog = page.node('div', { role: 'dialog', 'aria-modal': 'true' });
        const before = keeper.focusOrigin(html(dialog));
        page.node('button', {}, dialog).focus();
        return { dialog, before };
      };
      question().dialog.remove();
      mode.remove();
      const middle = page.node('main', is);
      const { dialog, before } = question();
      page.settle();
      dialog.remove();
      if (before) keeper.giveFocusBack(before);
      expect(page.activeElement).toBe(middle);
      middle.remove();
      page.settle();
    }
  });

  it('gives the keyboard to the middle when the part it was in has none like it in the other mode, folded away there', () => {
    const mode = page.node('div');
    const opener = page.node('button', {}, page.node('section', { 'aria-label': 'Playlists' }, mode));
    keeper.installFocusKeeper();
    opener.focus();
    const dialog = page.node('div', { role: 'dialog', 'aria-modal': 'true' });
    const before = keeper.focusOrigin(html(dialog));
    page.node('button', {}, dialog).focus();
    mode.remove();
    page.node('section', { 'aria-label': 'Playlists', hidden: '' });
    const middle = page.node('main');
    page.settle();
    dialog.remove();
    if (before) keeper.giveFocusBack(before);
    expect(page.activeElement).toBe(middle);
  });

  it('never recovers to the page behind an open modal', () => {
    const main = page.node('main');
    const opener = page.node('button', {}, main);
    keeper.installFocusKeeper();
    opener.focus();
    opener.remove();
    page.node('div', { role: 'dialog', 'aria-modal': 'true' });
    page.settle();
    expect(page.activeElement).toBe(page.body);
    expect(main.hasAttribute('tabindex')).toBe(false);
  });

  it('asks for the open dialogs once a search, however many rows are like the one that went, and anew in the next', () => {
    const region = page.node('section', { 'aria-label': 'Playlist: Placeholder' });
    const rows = Array.from({ length: 200 }, () =>
      page.node('button', { 'data-testid': 'placeholder-row' }, region),
    );
    const asked = vi.spyOn(page, 'querySelectorAll');
    const dialogs = () => asked.mock.calls.filter(([selector]) => selector.includes('aria-modal')).length;
    keeper.installFocusKeeper();
    rows[2]?.focus();
    rows[2]?.remove();
    page.settle();
    expect(page.activeElement).toBe(region);
    expect(dialogs()).toBe(1);
    // A dialog opened since then is seen by the next search: nothing is remembered from one to the other.
    rows[5]?.focus();
    page.node('div', { role: 'dialog', 'aria-modal': 'true' });
    rows[5]?.remove();
    page.settle();
    expect(page.activeElement).toBe(page.body);
    expect(dialogs()).toBe(2);
  });

  it('marks an existing focusable region while kept, then preserves its original tabindex on blur', () => {
    const group = page.node('div', { role: 'group', 'aria-label': 'Placeholder group', tabindex: '0' });
    const control = page.node('button', {}, group);
    const next = page.node('button');
    keeper.installFocusKeeper();
    control.focus();
    control.setAttribute('disabled', '');
    page.settle();
    expect(page.activeElement).toBe(group);
    expect(group.hasAttribute('data-focus-kept')).toBe(true);
    next.focus();
    expect(group.getAttribute('tabindex')).toBe('0');
    expect(group.hasAttribute('data-focus-kept')).toBe(false);
  });

  // 26 Dec: LIVE's block is kept as Pro and Simple Mode change. Having had the keyboard once, it held the whole window of
  // the mode before, with its listeners.
  it('holds nothing of a window that went, by a part of it that stays and once had the keyboard', async () => {
    setFlagsFromString('--expose-gc');
    const collect = runInNewContext('gc') as () => void;
    keeper.installFocusKeeper();
    const live = page.node('section', { 'aria-label': 'LIVE', tabindex: '-1' });
    const moveTo = (parent: Element) => {
      live.remove();
      parent.children.push(live);
      live.parentElement = parent;
    };
    const before = (() => {
      const aside = page.node('aside');
      moveTo(page.node('li', {}, page.node('ul', {}, aside)));
      live.focus();
      page.node('button').focus();
      moveTo(page.body);
      aside.remove();
      page.settle();
      return new WeakRef(aside);
    })();
    // What a WeakRef has just named is kept until this turn is over.
    await new Promise((next) => setImmediate(next));
    collect();
    expect(before.deref()).toBeUndefined();
  });

  it('does not add operator recovery in another window, but returns to a connected dialog opener there', () => {
    const main = page.node('main');
    const opener = page.node('button', {}, main);
    keeper.rememberPlace(html(opener));
    keeper.giveFocusBack(html(opener));
    expect(page.activeElement).toBe(opener);
    opener.remove();
    keeper.giveFocusBack(html(opener));
    expect(page.activeElement).toBe(page.body);
    expect(keeper.focusOrigin()).toBeNull();
  });
});
