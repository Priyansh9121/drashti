import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STOPPED_REFUSAL } from '../../shared/access/access';
import type { AudioOutputStatus } from '../../shared/video-and-sound/audio';
import { IPC, type InvokeChannel } from '../../shared/bridge/ipc';
import { SIMPLE_MODE_REFUSAL } from '../../shared/controls/mode';
import { DEFAULT_PIP_PLACE } from '../../shared/pip/pip';
import type { SimpleFeature } from '../../shared/controls/simple-features';
import type { SimpleScope } from '../modes/simple-mode';
import { simpleModeBounds, simpleModeRefusals } from '../modes/simple-mode';
import { assignIpcPage } from '../security/ipc-authority';
import type { IpcPage } from '../../shared/bridge/ipc-policy';
import {
  gateChannels,
  handle,
  handleSync,
  lockChannels,
  refusedLater,
  refusedNow,
  sayUnsaved,
  setGiveWay,
  tellRequests,
} from './handle';

/*
 * Every request from a window passes through handle() (Session 54, access by Gmail): while this computer is not let
 * in, only what the gate allows runs (the lock screen's, Quit, and a self-test's own pages but the operator window),
 * and anything else is refused with plain words before its handler runs, whatever page sent it and whatever devtools
 * typed into it. Electron's ipcMain is stood in for; the page is one of Drashti's own.
 */

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;
const handlers = new Map<string, Handler>();
const syncHandlers = new Map<string, (event: IpcMainEvent) => void>();
vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: Handler) => {
      handlers.set(channel, handler);
    },
    on: (channel: string, handler: (event: IpcMainEvent) => void) => {
      syncHandlers.set(channel, handler);
    },
  },
  app: { isPackaged: false, getPath: () => '/tmp' },
}));
vi.mock('../windows/renderer', () => ({
  devServerUrl: () => undefined,
  rendererDir: () => '/app/out/renderer',
}));

const from = (page: string, id = 1): IpcMainInvokeEvent => {
  const frame = { url: `file:///app/out/renderer/${page}` };
  const sender = { id, mainFrame: frame, getURL: () => frame.url, isDestroyed: () => false };
  const event = { senderFrame: frame, sender } as unknown as IpcMainInvokeEvent;
  assignIpcPage(event.sender, page.replace('.html', '') as IpcPage, frame.url);
  return event;
};

afterEach(() => {
  gateChannels(null);
  tellRequests(null);
  sayUnsaved(null);
  setGiveWay(null);
  lockChannels(() => false, new Map());
});

describe('the gate before every request (Session 54)', () => {
  it('gives a synchronous answer its own authorized sender and still refuses foreign pages', () => {
    const answer = vi.fn((event: IpcMainEvent) => event.sender.id);
    handleSync(IPC.appearance.now, answer);
    const handler = syncHandlers.get(IPC.appearance.now);
    const own = from('index.html', 42) as unknown as IpcMainEvent;
    handler?.(own);
    expect(own.returnValue).toBe(42);
    expect(answer).toHaveBeenCalledExactlyOnceWith(own);
    const foreign = {
      senderFrame: { url: 'https://example.com/' },
      sender: { id: 43 },
    } as unknown as IpcMainEvent;
    handler?.(foreign);
    expect(foreign.returnValue).toBeNull();
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it('refuses a request the gate does not allow, before its handler runs, with plain words', async () => {
    const ran: string[] = [];
    handle(IPC.engine.command, () => {
      ran.push('command');
      return { ok: true, changed: true, rev: 1 };
    });
    handle(IPC.access.view, () => {
      ran.push('view');
      return null as never;
    });
    const letIn = { now: false };
    gateChannels((channel) => letIn.now || channel === IPC.access.view);
    const command = handlers.get(IPC.engine.command);
    const view = handlers.get(IPC.access.view);
    expect(() => command?.(from('index.html'), { type: 'toggleBlackout' })).toThrow(STOPPED_REFUSAL);
    await view?.(from('index.html'));
    expect(ran).toEqual(['view']);
    letIn.now = true;
    await command?.(from('index.html'), { type: 'toggleBlackout' });
    expect(ran).toEqual(['view', 'command']);
  });

  it('asks the gate with the request’s own channel and page', () => {
    const asked: [string, number][] = [];
    handle(IPC.engine.snapshot, () => null as never);
    gateChannels((channel, event) => {
      asked.push([channel, event.sender.id]);
      return false;
    });
    expect(() => handlers.get(IPC.engine.snapshot)?.(from('output.html', 7))).toThrow(STOPPED_REFUSAL);
    expect(asked).toEqual([[IPC.engine.snapshot, 7]]);
  });

  it('still refuses a page that is not Drashti’s own first, whatever the gate says', () => {
    handle(IPC.app.getInfo, () => null as never);
    gateChannels(() => true);
    const strange = {
      senderFrame: { url: 'https://example.com/' },
      sender: { id: 2 },
    } as unknown as IpcMainInvokeEvent;
    expect(() => handlers.get(IPC.app.getInfo)?.(strange)).toThrow(/Refused/u);
  });
});

describe('the log of every operator request (alpha.21, logs for 100+ installs (a))', () => {
  it('tells, for each channel it logs, how each request went: done, not done, refused or failed; never its arguments or answer', async () => {
    const told: string[] = [];
    const asked: string[] = [];
    tellRequests({
      logged: (channel) => {
        asked.push(channel);
        return channel !== IPC.library.listPresentations;
      },
      tell: (channel, outcome, error) => {
        told.push(`${channel} ${outcome}${error instanceof Error ? ` ${error.message}` : ''}`);
      },
    });
    handle(IPC.playlists.rename, () => Promise.resolve({ ok: true as const, ids: [] }));
    handle(IPC.playlists.remove, () => ({ ok: false, message: 'Placeholder' }) as never);
    handle(IPC.playlists.create, () => {
      throw new Error('Placeholder sync failure');
    });
    handle(IPC.playlists.duplicate, () => Promise.reject(new Error('Placeholder async failure')));
    handle(IPC.library.listPresentations, () => []);
    const page = from('index.html');
    await handlers.get(IPC.playlists.rename)?.(page, 'pl-1', 'Placeholder secret name');
    await handlers.get(IPC.playlists.remove)?.(page, 'pl-1');
    expect(() => handlers.get(IPC.playlists.create)?.(page, 'Placeholder')).toThrow(
      'Placeholder sync failure',
    );
    await expect(handlers.get(IPC.playlists.duplicate)?.(page, 'pl-1')).rejects.toThrow(
      'Placeholder async failure',
    );
    await handlers.get(IPC.library.listPresentations)?.(page);
    await handlers.get(IPC.library.listPresentations)?.(page);
    // Refused before running: not let in, or Simple Mode's.
    gateChannels((channel) => channel !== IPC.playlists.rename);
    expect(() => handlers.get(IPC.playlists.rename)?.(page, 'pl-1', 'x')).toThrow(STOPPED_REFUSAL);
    gateChannels(null);
    lockChannels(
      () => true,
      new Map([[IPC.playlists.remove, () => ({ ok: false, message: 'Placeholder' })]]),
    );
    await handlers.get(IPC.playlists.remove)?.(page, 'pl-1');
    await Promise.resolve();
    expect(told).toEqual([
      `${IPC.playlists.rename} done`,
      `${IPC.playlists.remove} not done`,
      `${IPC.playlists.create} failed Placeholder sync failure`,
      `${IPC.playlists.duplicate} failed Placeholder async failure`,
      `${IPC.playlists.rename} refused (not let in)`,
      `${IPC.playlists.remove} refused (Simple Mode)`,
    ]);
    expect(told.join('\n')).not.toContain('Placeholder secret name');
    // Each channel asked once.
    expect(asked.filter((c) => c === IPC.library.listPresentations)).toHaveLength(1);
  });

  it('without a listener, a request runs as before', async () => {
    handle(IPC.playlists.rename, () => Promise.resolve({ ok: true as const, ids: [] }));
    await expect(handlers.get(IPC.playlists.rename)?.(from('index.html'), 'pl-1', 'x')).resolves.toEqual({
      ok: true,
      ids: [],
    });
  });
});

/*
 * The library full, held by another program or read-only in the middle of a sabha (alpha.31): every save threw the
 * database's own words, which no window hears. The slide editor stood at "Saving…" for ever and nothing said why.
 */
describe('a change the library refused', () => {
  const page = from('index.html');
  const full = () => {
    throw new Error('placeholder: database or disk is full');
  };
  const ready = () => {
    const said: string[] = [];
    const logged: string[] = [];
    tellRequests({
      logged: (channel) => channel !== IPC.library.listPresentations,
      tell: (channel, outcome) => {
        logged.push(`${channel} ${outcome}`);
      },
    });
    sayUnsaved({
      words: (error) => (String(error).includes('full') ? 'Placeholder: the drive is full.' : null),
      tell: (words) => {
        said.push(words);
      },
    });
    // Pro Mode: nothing is locked, but each channel's own way to say no is known.
    lockChannels(
      () => false,
      simpleModeRefusals(() => ({}) as AudioOutputStatus),
    );
    return { said, logged };
  };

  it('is answered as not done, in words, at once or after a wait, never thrown, and told to the operator', async () => {
    const { said, logged } = ready();
    for (const later of [false, true]) {
      handle(IPC.library.saveSlides, () => (later ? Promise.resolve().then(full) : full()));
      expect(await handlers.get(IPC.library.saveSlides)?.(page, 'p-1')).toEqual({
        ok: false,
        message: 'Placeholder: the drive is full.',
        // Only for now: an Undo keeps its step for this one (library/undo/undo.ts), not for one refused for good.
        again: true,
      });
    }
    // Some never look at their answer: the operator is told whatever the page does with it.
    expect(said).toEqual(['Placeholder: the drive is full.', 'Placeholder: the drive is full.']);
    expect(logged).toEqual([`${IPC.library.saveSlides} failed`, `${IPC.library.saveSlides} failed`]);
  });

  it('is not worth another try where the library file itself is damaged, so an Undo refused by it stands before no other', async () => {
    const { said } = ready();
    for (const code of ['SQLITE_CORRUPT', 'SQLITE_CORRUPT_VTAB', 'SQLITE_NOTADB']) {
      handle(IPC.library.restoreRevision, () => {
        throw Object.assign(new Error('placeholder: damaged, not full'), { code });
      });
      expect(await handlers.get(IPC.library.restoreRevision)?.(page, 'p-1'), code).toEqual({
        ok: false,
        message: 'Placeholder: the drive is full.',
        again: false,
      });
    }
    expect(said).toHaveLength(3);
  });

  it('is told where the answer has no place for words too; reading is not', async () => {
    const { said } = ready();
    handle(IPC.flow.remove, () => full());
    expect(() => handlers.get(IPC.flow.remove)?.(page, 'f-1')).toThrow('full');
    handle(IPC.library.listPresentations, () => Promise.resolve().then(full));
    await expect(handlers.get(IPC.library.listPresentations)?.(page)).rejects.toThrow('full');
    expect(said).toEqual(['Placeholder: the drive is full.']);
  });

  it('tells the operator of one whose window closed while it waited for the library', async () => {
    const { said } = ready();
    let turn: () => void = () => undefined;
    setGiveWay(
      () =>
        new Promise((go) => {
          turn = () => {
            go(() => undefined);
          };
        }),
    );
    const ran = vi.fn(() => ({ ok: true }) as never);
    handle(IPC.library.saveSlides, ran);
    const closing = from('index.html');
    const answer = handlers.get(IPC.library.saveSlides)?.(closing, 'p-1');
    Object.assign(closing.sender, { isDestroyed: () => true });
    turn();
    await expect(answer).rejects.toThrow('Refused');
    expect(ran).not.toHaveBeenCalled();
    expect(said).toEqual([
      'A change was not saved: its window closed while the library was busy. Make it again.',
    ]);
  });

  it('leaves a fault of Drashti’s own thrown, unsaid', async () => {
    const { said } = ready();
    handle(IPC.library.saveSlides, () => Promise.reject(new TypeError('placeholder fault')));
    await expect(handlers.get(IPC.library.saveSlides)?.(page, 'p-1')).rejects.toThrow('placeholder fault');
    expect(said).toEqual([]);
  });
});

/*
 * Simple Mode Features (alpha.22): a tool chosen in Pro Mode's Edit › Simple Mode Features… lifts Simple Mode's lock for
 * exactly its operate requests, from the window, read as each request comes; a phone or Companion (no arguments,
 * refusedNow) is refused as before. Here through the one lock the main process makes at start-up, the choice changed
 * after it was made.
 */
describe('the lock and a chosen tool (alpha.22, Simple Mode Features)', () => {
  it('runs a chosen tool’s request from the window, refuses it to a phone, and refuses it at once when the tool is turned off', async () => {
    let chosen: SimpleFeature[] = ['picture-in-picture'];
    const ran: unknown[] = [];
    const nowhere: SimpleScope = {
      playlistId: null,
      playlistOf: () => null,
      holdsMedia: () => false,
      holdsPresentation: () => false,
      kindOf: () => null,
      listsMedia: () => false,
      listsPresentation: () => false,
    };
    lockChannels(
      () => true,
      simpleModeRefusals(() => ({}) as AudioOutputStatus),
      simpleModeBounds(
        () => nowhere,
        () => chosen,
      ),
    );
    const place = { ...DEFAULT_PIP_PLACE, corner: 'top-left' as const };
    handle(IPC.pip.savePlace, (_e, asked) => {
      ran.push(asked);
      return { ok: true as const, place };
    });
    const savePlace = () => Promise.resolve(handlers.get(IPC.pip.savePlace)?.(from('index.html'), place));
    // The window's request runs while the tool is chosen.
    await expect(savePlace()).resolves.toEqual({ ok: true, place });
    expect(ran).toEqual([place]);
    // A phone or Companion (no arguments) is refused, chosen or not.
    expect(refusedNow(IPC.pip.savePlace)).toBe(true);
    // Another tool's request stays refused.
    handle(IPC.videoInputs.choose, () => {
      ran.push('input');
      return { ok: false as const, message: 'ran' };
    });
    await expect(
      Promise.resolve(handlers.get(IPC.videoInputs.choose)?.(from('index.html'), 'input-1')),
    ).resolves.toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
    // Turned off in Pro Mode: the same lock refuses at once, and the handler does not run.
    chosen = [];
    await expect(savePlace()).resolves.toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
    expect(refusedNow(IPC.pip.savePlace)).toBe(true);
    expect(ran).toEqual([place]);
    // Chosen again: it runs again.
    chosen = ['picture-in-picture'];
    await expect(savePlace()).resolves.toEqual({ ok: true, place });
    expect(ran).toEqual([place, place]);
  });
});

/*
 * A request let in earlier that waits (a store's queue) before what it changes asks the gates its handler passed
 * again when its turn comes (sec27c SHOULD-1, lead review SHOULD-B1): its page's authority, the access gate, and
 * Simple Mode's lock. Each row changes one of them after the request was let in.
 */
describe('a request let in earlier, asked again when its turn comes (sec27c SHOULD-1)', () => {
  it('may still go ahead while every gate holds (a control)', () => {
    gateChannels(() => true);
    expect(refusedLater(IPC.wifiJoin.save, from('index.html'))).toBeNull();
  });

  it('is refused by the access gate once this computer has stopped', () => {
    let letIn = true;
    gateChannels(() => letIn);
    const event = from('index.html');
    letIn = false;
    expect(refusedLater(IPC.wifiJoin.save, event)).toBe('access');
  });

  it('is refused by Simple Mode’s lock once it is on', () => {
    let locked = false;
    lockChannels(
      () => locked,
      new Map<InvokeChannel, () => unknown>([[IPC.wifiJoin.save, () => ({ ok: false })]]),
    );
    const event = from('index.html');
    locked = true;
    expect(refusedLater(IPC.wifiJoin.save, event)).toBe('simple');
  });

  it('is refused for a page that may not ask on that channel', () => {
    expect(refusedLater(IPC.wifiJoin.save, from('output.html', 7))).toBe('page');
  });
});

/*
 * The give-way path (gw): a request that waits while an import gives way was let in before the wait, and asks every
 * gate again when its turn comes: its page's authority, the access gate, and Simple Mode's lock with the request's own
 * arguments. A gate that closed while it waited refuses it as that gate refuses before a wait, said in the log the
 * same way, and the import is let go on all the same.
 */
describe('a request that waited for an import to give way, asked again at its turn (gw)', () => {
  afterEach(() => {
    setGiveWay(null);
  });

  /** An import every request gives way to: each waits until release(); `done` counts the times it was let go on. */
  const importGivingWay = () => {
    const waiting: ((done: () => void) => void)[] = [];
    const held = {
      done: 0,
      release: () => {
        for (const resolve of waiting.splice(0))
          resolve(() => {
            held.done += 1;
          });
      },
    };
    setGiveWay(
      () =>
        new Promise<() => void>((resolve) => {
          waiting.push(resolve);
        }),
    );
    return held;
  };

  /** The log's lines, for every channel. */
  const logLines = () => {
    const told: string[] = [];
    tellRequests({
      logged: () => true,
      tell: (channel, outcome) => {
        told.push(`${channel} ${outcome}`);
      },
    });
    return told;
  };

  /** The rename handler: it says which playlist it ran for. */
  const renames = () => {
    const ran: unknown[] = [];
    handle(IPC.playlists.rename, (_e, id) => {
      ran.push(id);
      return Promise.resolve({ ok: true as const, ids: [] });
    });
    const rename = (event: IpcMainInvokeEvent, id: string) =>
      Promise.resolve(handlers.get(IPC.playlists.rename)?.(event, id, 'Placeholder'));
    return { ran, rename };
  };

  const REFUSED = { ok: false, message: SIMPLE_MODE_REFUSAL };

  it('is refused by the access gate when this computer stopped while it waited, and the import goes on', async () => {
    const told = logLines();
    let letIn = true;
    gateChannels(() => letIn);
    const { ran, rename } = renames();
    const held = importGivingWay();
    const answer = rename(from('index.html'), 'pl-1');
    letIn = false;
    held.release();
    await expect(answer).rejects.toThrow(STOPPED_REFUSAL);
    expect(ran).toEqual([]);
    expect(held.done).toBe(1);
    expect(told).toEqual([`${IPC.playlists.rename} refused (not let in)`]);
  });

  it('answers Simple Mode’s refusal when its lock came on while it waited, and the import goes on', async () => {
    const told = logLines();
    let locked = false;
    lockChannels(
      () => locked,
      new Map<InvokeChannel, () => unknown>([[IPC.playlists.rename, () => REFUSED]]),
    );
    const { ran, rename } = renames();
    const held = importGivingWay();
    const answer = rename(from('index.html'), 'pl-1');
    locked = true;
    held.release();
    await expect(answer).resolves.toEqual(REFUSED);
    expect(ran).toEqual([]);
    expect(held.done).toBe(1);
    expect(told).toEqual([`${IPC.playlists.rename} refused (Simple Mode)`]);
  });

  it('asks a bounded channel’s bounds with the request’s own arguments: within them it runs, outside them it is refused', async () => {
    let locked = false;
    lockChannels(
      () => locked,
      new Map<InvokeChannel, () => unknown>([[IPC.playlists.rename, () => REFUSED]]),
      new Map<InvokeChannel, (args: readonly unknown[]) => boolean>([
        [IPC.playlists.rename, (args) => args[0] === 'pl-within'],
      ]),
    );
    const { ran, rename } = renames();
    const held = importGivingWay();
    const within = rename(from('index.html'), 'pl-within');
    const outside = rename(from('index.html'), 'pl-outside');
    locked = true;
    held.release();
    await expect(within).resolves.toEqual({ ok: true, ids: [] });
    await expect(outside).resolves.toEqual(REFUSED);
    expect(ran).toEqual(['pl-within']);
    expect(held.done).toBe(2);
  });

  it('is refused for a page that changed while it waited, and the import goes on (a pin)', async () => {
    const told = logLines();
    const { ran, rename } = renames();
    const held = importGivingWay();
    const event = from('index.html');
    const answer = rename(event, 'pl-1');
    (event.senderFrame as unknown as { url: string }).url = 'file:///app/out/renderer/output.html';
    held.release();
    await expect(answer).rejects.toThrow('Refused IPC request.');
    expect(ran).toEqual([]);
    expect(held.done).toBe(1);
    expect(told).toEqual([]);
  });
});
