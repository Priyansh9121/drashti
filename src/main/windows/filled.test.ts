import { EventEmitter } from 'node:events';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserWindow } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepFilled, readFilled, sizeAtOnce } from './filled';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-filled-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const closed = (is: { filled?: boolean; full?: boolean; docked?: boolean }, to = dir, by = 'close') => {
  const win = Object.assign(new EventEmitter(), {
    isMaximized: () => is.filled === true,
    isFullScreen: () => is.full === true,
    isMinimized: () => is.docked === true,
  });
  const failed = vi.fn();
  keepFilled(win as unknown as BrowserWindow, to, failed);
  win.emit(by);
  return failed;
};

describe('whether the controls filled their display when Drashti was closed', () => {
  it('is not so at the first start, nor where the file cannot be read', () => {
    expect(readFilled(dir)).toBe(false);
    writeFileSync(join(dir, 'controls-window.json'), '{"fil');
    expect(readFilled(dir)).toBe(false);
  });

  it('is kept as they close, filled or full screen; one closed in the Dock stays as it was kept', () => {
    closed({});
    expect(readdirSync(dir)).toEqual([]);
    closed({ filled: true });
    expect(readFilled(dir)).toBe(true);
    closed({ docked: true });
    expect(readFilled(dir)).toBe(true);
    closed({});
    expect(readFilled(dir)).toBe(false);
    closed({ full: true });
    expect(readFilled(dir)).toBe(true);
    expect(readdirSync(dir)).toEqual(['controls-window.json']);
  });

  it('is kept as Windows shuts down with Drashti open: no window is closed then', () => {
    closed({ filled: true }, dir, 'session-end');
    expect(readFilled(dir)).toBe(true);
  });

  it('never holds a quit up where the disk takes nothing', () => {
    expect(closed({ filled: true }, join(dir, 'gone'))).toHaveBeenCalledTimes(1);
  });
});

it('an Intel Mac is told to size windows at once, for this run alone', () => {
  const registerDefaults = vi.fn();
  sizeAtOnce({ registerDefaults });
  expect(registerDefaults).toHaveBeenCalledExactlyOnceWith({ NSWindowResizeTime: 0.001 });
});
