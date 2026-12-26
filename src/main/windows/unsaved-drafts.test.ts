import type { BrowserWindow } from 'electron';
import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { isDraftWindow } from '../../shared/bridge/drafts';
import { UnsavedDrafts } from './unsaved-drafts';

/*
 * A quit with nothing on the screens, and changes not saved in the operator window's own dialogs (alpha.31): each is
 * asked about in turn, and no quit waits for a page that is gone. A stand-in for the operator window.
 */
function operator() {
  const asked: unknown[] = [];
  const webContents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    isCrashed: () => false,
    executeJavaScript: () => Promise.resolve(0),
    send: (...args: unknown[]) => asked.push(args),
  });
  const win = Object.assign(new EventEmitter(), {
    webContents,
    isDestroyed: () => false,
    isMinimized: () => false,
    show: () => undefined,
    focus: () => undefined,
  }) as unknown as BrowserWindow;
  const quits = vi.fn();
  const drafts = new UnsavedDrafts(quits);
  drafts.opened(win);
  return { asked, webContents, win, quits, drafts };
}

it('asks about one dialog at a time, by its name, and goes on once each is saved or thrown away', () => {
  const { asked, win, quits, drafts } = operator();
  expect(drafts.asksBeforeQuit(), 'nothing changed: nothing to ask').toBe(false);
  drafts.setDirty('stageLayout', true);
  drafts.setDirty('pipLayout', true);
  expect(drafts.unsaved()).toEqual([
    { name: 'Stage layouts window', win },
    { name: 'Picture in Picture layouts window', win },
  ]);
  expect(drafts.asksBeforeQuit()).toBe(true);
  expect(quits).not.toHaveBeenCalled();
  drafts.setDirty('stageLayout', false);
  expect(quits).toHaveBeenCalledTimes(1);
  expect(drafts.asksBeforeQuit()).toBe(true);
  drafts.setDirty('pipLayout', false);
  expect(quits).toHaveBeenCalledTimes(2);
  expect(asked).toEqual([
    ['drafts:ask-close', 'stageLayout'],
    ['drafts:ask-close', 'pipLayout'],
  ]);
  expect(drafts.asksBeforeQuit()).toBe(false);
});

it('kept: that quit is over, and saving them later quits nothing', () => {
  const { quits, drafts } = operator();
  drafts.setDirty('markers', true);
  drafts.asksBeforeQuit();
  drafts.setDirty('markers', true);
  drafts.setDirty('markers', false);
  expect(quits).not.toHaveBeenCalled();
});

it.each(['render-process-gone', 'did-navigate'])('its page gone (%s): no quit waits for it', (gone) => {
  const { webContents, quits, drafts } = operator();
  drafts.setDirty('trim', true);
  drafts.asksBeforeQuit();
  webContents.emit(gone, {}, {});
  expect(drafts.unsaved()).toEqual([]);
  expect(drafts.asksBeforeQuit()).toBe(false);
  drafts.setDirty('trim', false);
  expect(quits).not.toHaveBeenCalled();
});

it('takes only the names of its own dialogs', () => {
  expect(['words', 'stageLayout', 'pipLayout', 'markers', 'trim'].every(isDraftWindow)).toBe(true);
  expect(['toString', '__proto__', '', 1, null, undefined, {}, ['words']].some(isDraftWindow)).toBe(false);
});
