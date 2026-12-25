import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** Windows as Chromium's source has them (secread6.md, Reading 69): a page whose process died takes the keyboard as it is loaded again. */
const stand = vi.hoisted(() => ({ all: [] as object[], front: null as object | null, takes: true }));
vi.mock('electron', () => ({
  BrowserWindow: { getFocusedWindow: () => stand.front, getAllWindows: () => stand.all },
}));
import { RendererWatchdog } from '../app/selftest/watchdog';
import { keyboardStays } from './keyboard-stays';

class Page extends EventEmitter {
  mainFrame = null;
  private dead = false;
  constructor(private readonly win: Window) {
    super();
  }
  isDestroyed = () => false;
  forcefullyCrashRenderer = () => undefined;
  dies = () => {
    this.dead = true;
    this.emit('render-process-gone', {}, { reason: 'killed', exitCode: 9 });
  };
  reload = () => {
    if (this.dead && stand.takes) this.win.focus();
    this.dead = false;
    setTimeout(() => this.emit('did-finish-load'), 50);
  };
}
class Window extends EventEmitter {
  webContents = new Page(this);
  constructor() {
    super();
    stand.all.push(this);
  }
  isDestroyed = () => !stand.all.includes(this);
  focus = () => {
    if (stand.front === this) return;
    stand.front = this;
    this.emit('focus');
  };
}

const sabha = (platform: NodeJS.Platform = 'win32') => {
  const dog = new RendererWatchdog(undefined, undefined, false, platform, (page) => {
    keyboardStays(page, platform);
  });
  const [operator, timers] = [new Window(), new Window()];
  dog.watch(timers.webContents, 'Timers window', { hangMs: null });
  operator.focus();
  return { dog, operator, timers };
};
beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(stand, { all: [], front: null, takes: true });
});
afterEach(() => vi.useRealTimers());

it('a window behind whose page is loaded again leaves the keyboard where it was: Space is still Next', async () => {
  const { operator, timers } = sabha();
  const came = vi.fn();
  timers.on('focus', came);
  timers.webContents.dies();
  await vi.advanceTimersByTimeAsync(500);
  expect(came, 'Windows puts it in front').toHaveBeenCalledOnce();
  expect(stand.front).toBe(operator);
  // Its page there, a click on it is the person's.
  timers.focus();
  await vi.advanceTimersByTimeAsync(500);
  expect(stand.front).toBe(timers);
});

it('given up on and tried again: the same', async () => {
  const { dog, operator, timers } = sabha();
  for (let n = 0; n < 6; n++) timers.webContents.dies();
  expect(dog.events.at(-1)?.kind).toBe('gave-up');
  dog.retryNow(timers.webContents);
  await vi.advanceTimersByTimeAsync(500);
  expect(stand.front).toBe(operator);
});

it('the one that has the keyboard by then keeps it: another clicked on meanwhile, or the one that died', async () => {
  const { timers } = sabha();
  const other = new Window();
  timers.webContents.dies();
  other.focus();
  await vi.advanceTimersByTimeAsync(500);
  expect(stand.front).toBe(other);
  timers.focus();
  timers.webContents.dies();
  await vi.advanceTimersByTimeAsync(500);
  expect(stand.front).toBe(timers);
});

it('on a Mac no window comes in front by itself, and nothing is done', async () => {
  const { operator, timers } = sabha('darwin');
  stand.takes = false;
  timers.webContents.dies();
  await vi.advanceTimersByTimeAsync(100);
  expect(timers.listenerCount('focus')).toBe(0);
  expect(stand.front).toBe(operator);
});

it('Drashti’s one watchdog asks for it, so every window it loads again does', () => {
  const index = readFileSync(join(import.meta.dirname, '../index.ts'), 'utf8');
  expect(index).toMatch(/new RendererWatchdog\([\s\S]*?\n {2}keyboardStays,\n\);/u);
});
