import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { holdSessionEnd, StopList, stopTimes } from './lifecycle';

describe('the stop list (Session 23)', () => {
  it('stops services in reverse order of creation, then the last steps in their own order', () => {
    const order: string[] = [];
    const list = new StopList(() => undefined);
    list.addLast('later writes', () => {
      order.push('later writes');
    });
    list.add('outputs', () => {
      order.push('outputs');
    });
    list.add('stream', () => {
      order.push('stream');
    });
    list.addLast('library', () => {
      order.push('library');
    });
    list.add('updates', () => {
      order.push('updates');
    });
    list.addLast('clean-quit mark', () => {
      order.push('clean-quit mark');
    });
    expect(list.run()).toEqual([]);
    expect(order).toEqual(['updates', 'stream', 'outputs', 'later writes', 'library', 'clean-quit mark']);
  });

  it('one failing stop is logged and does not skip the others', () => {
    const order: string[] = [];
    const errors: string[] = [];
    const list = new StopList((name, error) => errors.push(`${name}: ${String(error)}`));
    list.add('network', () => {
      order.push('network');
    });
    list.add('stream', () => {
      throw new Error('The database connection is not open');
    });
    list.add('updates', () => {
      order.push('updates');
    });
    list.addLast('library', () => {
      throw new Error('busy');
    });
    list.addLast('clean-quit mark', () => {
      order.push('clean-quit mark');
    });
    expect(list.run()).toEqual(['stream', 'library']);
    expect(order).toEqual(['updates', 'network', 'clean-quit mark']);
    expect(errors).toEqual(['stream: Error: The database connection is not open', 'library: Error: busy']);
  });

  it('runs once, and logs an asynchronous stop that fails later', async () => {
    let runs = 0;
    const errors: string[] = [];
    const list = new StopList((name) => errors.push(name));
    list.add('network', () => {
      runs++;
      return Promise.reject(new Error('gone'));
    });
    expect(list.done).toBe(false);
    list.run();
    list.run();
    expect(list.done).toBe(true);
    expect(runs).toBe(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(errors).toEqual(['network']);
  });

  it('times each stop on its own, in the order they ran: one that fails too, without the logging of its failure (12 Nov 2026)', () => {
    let clock = 1000;
    const errors: string[] = [];
    const list = new StopList(
      (name) => {
        // Logging a failure takes time of its own (a slow disk): never counted as the stop’s.
        clock += 300;
        errors.push(name);
      },
      () => clock,
    );
    list.addLast('library', () => {
      clock += 2104;
    });
    list.add('network', () => {
      clock += 5;
      return Promise.resolve();
    });
    list.add('events out', () => {
      clock += 1;
      throw new Error('gone');
    });
    expect(list.times).toEqual([]);
    expect(list.run()).toEqual(['events out']);
    expect(list.times).toEqual([
      { name: 'events out', ms: 1 },
      { name: 'network', ms: 5 },
      { name: 'library', ms: 2104 },
    ]);
    expect(errors).toEqual(['events out']);
    // Run once: a second run times nothing more.
    list.run();
    expect(list.times).toHaveLength(3);
  });

  it('says each stop’s time as the log does: in the order they ran, in whole ms', () => {
    expect(
      stopTimes([
        { name: 'events out', ms: 0.4 },
        { name: 'updates (an install at quit)', ms: 0 },
        { name: 'library', ms: 2104.5 },
      ]),
    ).toBe('events out 0, updates (an install at quit) 0, library 2105');
    expect(stopTimes([])).toBe('');
  });
});

/** alpha.31: with changes not saved in the slide editor or the studio, a shutdown threw them away without a word. */
describe('Windows asks before it ends the session', () => {
  /** Whether Windows is asked to wait, for these reasons. */
  function held(unsaved: boolean, reasons: string[]) {
    const operatorWindow = new EventEmitter();
    let shown = 0;
    holdSessionEnd(operatorWindow, () => {
      if (unsaved) shown++;
      return unsaved;
    });
    let waits = false;
    operatorWindow.emit('query-session-end', {
      reasons,
      preventDefault: () => {
        waits = true;
      },
    });
    return { waits, shown };
  }

  it('waits with changes not saved, their window brought forward, and goes on with none', () => {
    for (const reasons of [['shutdown'], ['logoff'], ['close-app', 'shutdown'], []]) {
      expect(held(true, reasons), reasons.join()).toEqual({ waits: true, shown: 1 });
      expect(held(false, reasons), reasons.join()).toEqual({ waits: false, shown: 0 });
    }
  });

  it('an installer that only asks Drashti to close is never asked to wait: the show and the editor stay', () => {
    expect(held(true, ['close-app'])).toEqual({ waits: false, shown: 0 });
  });

  it('Main has every operator window ask it, never while the show is live', () => {
    const main = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
    const start = main.indexOf('const watchOperatorWindow = (win: BrowserWindow) => {');
    expect(main.slice(start, main.indexOf('\n  };', start))).toContain(
      'holdSessionEnd(win, () => !printingLive() && unsavedFirst());',
    );
  });
});

describe('Drashti pressed again while the one before is still quitting (alpha.31)', () => {
  it('starts once that one has gone: never over a window still there, a restart or an update to install', () => {
    const main = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
    const show = main.slice(main.indexOf('function start('));
    const pressed = show.slice(show.indexOf("app.on('second-instance'"));
    const handler = pressed.slice(0, pressed.indexOf('\n  });'));
    expect(handler).toContain(
      'if (!quitStarted || window || restarting || updates.view().installOnQuit) return;',
    );
    // As every restart: only once nothing can refuse the quit any more, and forgotten where something does.
    expect(handler).toMatch(/restarting = \{\s+sure: \(\) => \{\s+if \(!noRelaunch\) app\.relaunch\(\);/u);
  });
});
