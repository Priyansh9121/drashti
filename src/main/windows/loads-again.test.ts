import type { BrowserWindow } from 'electron';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadsAgain, stoppedWords } from './loads-again';

/* A window of the operator's own whose process dies (alpha.31): loaded again, closed when it keeps dying. */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setImmediate', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const made = () => {
  const did: string[] = [];
  const contents = Object.assign(new EventEmitter(), { reload: () => did.push('loaded again') });
  let destroyed = false;
  const win = {
    webContents: contents,
    isDestroyed: () => destroyed,
    destroy: () => {
      destroyed = true;
      did.push('closed');
    },
  };
  loadsAgain(win as unknown as BrowserWindow, (closes) => did.push(closes ? 'told: closes' : 'told'));
  const goes = (reason = 'crashed') => {
    contents.emit('render-process-gone', {}, { reason });
    vi.advanceTimersByTime(1);
  };
  return { did, goes };
};

it('loads it again each time, a minute or more apart', () => {
  const { did, goes } = made();
  goes();
  vi.advanceTimersByTime(60_000);
  goes('oom');
  expect(did).toEqual(['told', 'loaded again', 'told', 'loaded again']);
});

it('closes it when it goes again within the minute, and then does nothing more', () => {
  const { did, goes } = made();
  goes();
  goes();
  goes();
  expect(did).toEqual(['told', 'loaded again', 'told: closes', 'closed']);
});

it('leaves a page that ended on purpose alone', () => {
  const { did, goes } = made();
  goes('clean-exit');
  expect(did).toEqual([]);
});

it('says in plain words what happened, and what is lost only when something was', () => {
  expect(stoppedWords('The slide editor', true, false)).toBe(
    'The slide editor stopped by itself and was started again. What was not saved in it is gone.',
  );
  expect(stoppedWords('The slide editor', false, true)).toBe(
    'The slide editor stopped again, so it was closed: open it again to go on.',
  );
});
