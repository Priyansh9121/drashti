import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NodeScreen } from '../../shared/nodes/nodes';
import { keptPairing, type NodeFile, PairingSaver } from './node-state';

/*
 * A node's pairing (node.json) holds its token to Main, so each write of it waits for the disk (X08 (b): flush), on
 * the node's Main thread. While a picture is adjusted in Main's Screens, Main sends every node its screens up to ten
 * times a second (AdjustPicture's 100 ms), and each node wrote node.json every time (motion's review, SHOULD-1). Now:
 * screens unchanged from what is kept are never written (every node but the one adjusted; the grid going on or off);
 * a change of screens is written at most once a second, the last one; a pairing, Main's new name or a display's key
 * at once; at quit what waits; and once unpaired, nothing that waited (it would bring the token back).
 */

/** A node's screen, as Main sends it; `width` stands for whatever an adjustment changes. */
const screen = (width: number, grid?: true): NodeScreen => ({
  screenId: 'placeholder-screen',
  name: 'Placeholder screen',
  groupId: 'placeholder-group',
  groupName: 'Placeholder group',
  role: 'audience',
  feed: null,
  canvasWidth: width,
  canvasHeight: 1080,
  scaling: 'fit',
  enabled: true,
  displayKey: {
    id: 1,
    label: 'Placeholder display',
    pixelWidth: 1920,
    pixelHeight: 1080,
    x: 0,
    y: 0,
    internal: false,
  },
  ...(grid ? { grid } : {}),
});

/** A pairing with these screens: placeholder words only. */
const pairing = (...screens: NodeScreen[]): NodeFile => ({
  main: {
    id: 'placeholder-main',
    name: 'Placeholder Mac',
    certPem: 'placeholder certificate',
    fingerprint: 'f'.repeat(64),
    addresses: ['192.0.2.10'],
    port: 4000,
  },
  token: ['placeholder', 'node', 'pairing', 'words'].join('-'),
  node: { id: 'placeholder-node', name: 'Placeholder node' },
  screens,
  pairedAt: '2026-12-03T00:00:00.000Z',
});

let written: string[] = [];
let forgotten = 0;
let warned: string[] = [];
/** A failed write's one log line: the file that was not written, with its error's code (never Main's screens alone). */
const WRITE_FAILED = 'Node: node.json could not be written (EIO)';
const saver = (kept: NodeFile | null) =>
  new PairingSaver({
    store: {
      write: (state) => {
        written.push(keptPairing(state));
      },
      forget: () => {
        forgotten++;
      },
    },
    kept,
    warn: (line) => warned.push(line),
  });

/** A saver whose writes fail while `fails(attempt)` says so (a full or failing disk; attempts count from 1). */
const failing = (kept: NodeFile | null, fails: (attempt: number) => boolean) => {
  let attempt = 0;
  return new PairingSaver({
    store: {
      write: (state) => {
        attempt++;
        if (fails(attempt))
          throw Object.assign(new Error('placeholder words of a failed write'), { code: 'EIO' });
        written.push(keptPairing(state));
      },
      forget: () => {
        forgotten++;
      },
    },
    kept,
    warn: (line) => warned.push(line),
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  written = [];
  forgotten = 0;
  warned = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a node keeps its pairing on disk: Main’s screens only when changed, at most once a second (X08, SHOULD-1)', () => {
  it('screens sent again unchanged (every node, while another node’s picture is adjusted) are never written', () => {
    const s = saver(pairing(screen(1920)));
    for (let i = 0; i < 10; i++) {
      s.screens(pairing(screen(1920)));
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(5000);
    expect(written).toEqual([]);
  });

  it('screens sent again as they were last written (a second later, or by now()) are not written again', () => {
    // n4's review (m8, m9): each write is remembered as what is kept, so the same screens sent to every node after
    // it are no change; without that, every node would write and sync node.json once a second again.
    const s = saver(pairing(screen(1920)));
    s.screens(pairing(screen(1921)));
    vi.advanceTimersByTime(1000);
    for (let i = 0; i < 10; i++) {
      s.screens(pairing(screen(1921)));
      vi.advanceTimersByTime(1000);
    }
    s.now(pairing(screen(1922)));
    for (let i = 0; i < 10; i++) {
      s.screens(pairing(screen(1922)));
      vi.advanceTimersByTime(1000);
    }
    expect(written).toEqual([keptPairing(pairing(screen(1921))), keptPairing(pairing(screen(1922)))]);
  });

  it('the adjusting grid going on or off is no change: node.json never keeps it', () => {
    const s = saver(pairing(screen(1920)));
    s.screens(pairing(screen(1920, true)));
    vi.advanceTimersByTime(5000);
    s.screens(pairing(screen(1920)));
    vi.advanceTimersByTime(5000);
    expect(written).toEqual([]);
  });

  it('ten changes in a second, as a picture is adjusted: one write, a second after the first change, the last', () => {
    const s = saver(pairing(screen(1920)));
    for (let i = 1; i <= 10; i++) {
      s.screens(pairing(screen(1920 + i)));
      vi.advanceTimersByTime(99);
    }
    expect(written).toEqual([]);
    vi.advanceTimersByTime(10);
    expect(written).toEqual([keptPairing(pairing(screen(1930)))]);
    vi.advanceTimersByTime(5000);
    expect(written).toHaveLength(1);
  });

  it('three seconds of changes: three writes, a second apart, and the last change always lands', () => {
    const s = saver(pairing(screen(1920)));
    for (let i = 1; i <= 30; i++) {
      s.screens(pairing(screen(1920 + i)));
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(5000);
    expect(written).toHaveLength(3);
    expect(written.at(-1)).toBe(keptPairing(pairing(screen(1950))));
  });

  it('a change and its undoing within the second is no write', () => {
    const s = saver(pairing(screen(1920)));
    s.screens(pairing(screen(1921)));
    vi.advanceTimersByTime(500);
    s.screens(pairing(screen(1920)));
    vi.advanceTimersByTime(5000);
    expect(written).toEqual([]);
  });

  it('a pairing, Main’s new name or a display’s key is written at once, and takes the screens waiting with it', () => {
    const s = saver(pairing(screen(1920)));
    s.screens(pairing(screen(1921)));
    s.now(pairing(screen(1922)));
    expect(written).toEqual([keptPairing(pairing(screen(1922)))]);
    vi.advanceTimersByTime(5000);
    expect(written).toHaveLength(1);
  });

  it('a first pairing (nothing kept before) is written at once', () => {
    const s = saver(null);
    s.now(pairing());
    expect(written).toEqual([keptPairing(pairing())]);
  });

  it('at quit, the screens waiting are written', () => {
    const s = saver(pairing(screen(1920)));
    s.screens(pairing(screen(1921)));
    s.flush();
    expect(written).toEqual([keptPairing(pairing(screen(1921)))]);
    vi.advanceTimersByTime(5000);
    expect(written).toHaveLength(1);
  });

  it('unpaired: the screens waiting are never written (they would bring the token back), and the file goes', () => {
    const s = saver(pairing(screen(1920)));
    s.screens(pairing(screen(1921)));
    s.forget();
    vi.advanceTimersByTime(5000);
    s.flush();
    expect(written).toEqual([]);
    expect(forgotten).toBe(1);
  });

  it('a write a second later that fails says so once in the log, and never throws', () => {
    const s = new PairingSaver({
      store: {
        write: () => {
          throw Object.assign(new Error('placeholder words of a failed write'), { code: 'EIO' });
        },
        forget: () => undefined,
      },
      kept: null,
      warn: (line) => warned.push(line),
    });
    s.screens(pairing(screen(1921)));
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
    expect(warned).toEqual([WRITE_FAILED]);
  });

  it('one written at once that fails still throws, and waits: tried again a second later, or at quit (F12)', () => {
    const s = failing(pairing(screen(1920)), (attempt) => attempt === 1);
    s.screens(pairing(screen(1921)));
    expect(() => {
      s.now(pairing(screen(1922)));
    }).toThrow('placeholder words of a failed write');
    expect(written).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(written).toEqual([keptPairing(pairing(screen(1922)))]);
    vi.advanceTimersByTime(5000);
    s.flush();
    expect(written).toHaveLength(1);

    // Quit before the second is up: written then.
    written = [];
    const q = failing(pairing(screen(1920)), (attempt) => attempt === 1);
    expect(() => {
      q.now(pairing(screen(1923)));
    }).toThrow('placeholder words of a failed write');
    q.flush();
    expect(written).toEqual([keptPairing(pairing(screen(1923)))]);
  });

  it('a pairing written at once whose retry fails too is said once, as node.json not written, never as Main’s screens (saver-n1)', () => {
    // The caller hears the first failure (now() throws); the retry a second later fails too: the log says what failed.
    const s = failing(pairing(screen(1920)), (attempt) => attempt <= 3);
    expect(() => {
      s.now(pairing(screen(1922)));
    }).toThrow('placeholder words of a failed write');
    expect(warned).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(warned).toEqual([WRITE_FAILED]);
    // Once until a write lands (F13): the quit's try fails too, and is not said again.
    s.flush();
    expect(warned).toEqual([WRITE_FAILED]);
    expect(written).toEqual([]);
  });

  it('Main’s name and addresses as they are on disk (each connection, mostly unchanged) are not written again (F14)', () => {
    const s = saver(pairing(screen(1920)));
    s.now(pairing(screen(1920)));
    expect(written).toEqual([]);
    s.now(pairing(screen(1921)));
    s.now(pairing(screen(1921)));
    expect(written).toEqual([keptPairing(pairing(screen(1921)))]);
    // What waited is older than the state now() is given, which is as on disk: dropped, never written after it.
    s.screens(pairing(screen(1922)));
    s.now(pairing(screen(1921)));
    vi.advanceTimersByTime(5000);
    s.flush();
    expect(written).toHaveLength(1);
  });

  it('a write a second later that fails waits: tried again at quit, never after unpairing (F16)', () => {
    const s = failing(pairing(screen(1920)), (attempt) => attempt === 1);
    s.screens(pairing(screen(1921)));
    vi.advanceTimersByTime(1000);
    expect(written).toEqual([]);
    expect(warned).toEqual([WRITE_FAILED]);
    s.flush();
    expect(written).toEqual([keptPairing(pairing(screen(1921)))]);

    written = [];
    const u = failing(pairing(screen(1920)), (attempt) => attempt === 1);
    u.screens(pairing(screen(1921)));
    vi.advanceTimersByTime(1000);
    u.forget();
    u.flush();
    expect(written).toEqual([]);
  });

  it('a failing disk during a drag is said once, not once a second; once a write lands, the next failure is said (F13)', () => {
    const s = failing(pairing(screen(1920)), (attempt) => attempt !== 4);
    for (let i = 1; i <= 30; i++) {
      s.screens(pairing(screen(1920 + i)));
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(5000);
    expect(warned).toEqual([WRITE_FAILED]);
    s.screens(pairing(screen(1960)));
    vi.advanceTimersByTime(1000);
    expect(written).toEqual([keptPairing(pairing(screen(1960)))]);
    s.screens(pairing(screen(1961)));
    vi.advanceTimersByTime(1000);
    expect(warned).toHaveLength(2);
  });

  it('a pairing written at once that lands also ends the failing run: the next failure is said (F13)', () => {
    const s = failing(pairing(screen(1920)), (attempt) => attempt !== 2);
    s.screens(pairing(screen(1921)));
    vi.advanceTimersByTime(1000);
    s.now(pairing(screen(1922)));
    s.screens(pairing(screen(1923)));
    vi.advanceTimersByTime(1000);
    expect(written).toEqual([keptPairing(pairing(screen(1922)))]);
    expect(warned).toHaveLength(2);
  });
});

describe('the node keeps its pairing through it', () => {
  it('Main’s screens through screens(), its other changes through now(), unpairing through forget(), and at quit', () => {
    const app = readFileSync(join(__dirname, 'node-app.ts'), 'utf8');
    expect(app).not.toMatch(/\bstore\.write\(/u);
    expect(app).not.toMatch(/\bstore\.forget\(/u);
    const screensCase = app.slice(app.indexOf("case 'screens': {"), app.indexOf("case 'media': {"));
    expect(screensCase).toContain('pairingSaver.screens(paired);');
    expect(app.match(/pairingSaver\.now\(paired\);/gu)).toHaveLength(3);
    expect(app).toContain('pairingSaver.forget();');
    expect(app).toMatch(/atQuit\('the pairing on disk', \(\) => \{\s*pairingSaver\.flush\(\);/u);
  });
});
