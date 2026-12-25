import { EventEmitter } from 'node:events';
import { BrowserWindow } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import type { StudioClosing } from '../../shared/lower-thirds/lower-thirds';
import { STUDIO_CLOSED_SIMPLE } from '../../shared/lower-thirds/lower-third-words';
import { LowerThirdsStudio, studioLetsSimpleMode } from './studio-window';

vi.mock('electron', () => ({ BrowserWindow: vi.fn() }));
vi.mock('../windows/app-icon', () => ({ windowIcon: () => ({}) }));
vi.mock('../windows/renderer', () => ({ loadPage: () => Promise.resolve() }));
vi.mock('../windows/web-preferences', () => ({ secureWebPreferences: () => ({}) }));
const sent: [string, unknown][] = [];
vi.mock('../windows/send', () => ({
  pageAlive: (win: { isDestroyed(): boolean } | null) => win !== null && !win.isDestroyed(),
  stillOpen: (win: { isDestroyed(): boolean } | null) => win !== null && !win.isDestroyed(),
  sendToPage: (win: { isDestroyed(): boolean } | null, channel: string, payload: unknown) => {
    if (win === null || win.isDestroyed()) return false;
    sent.push([channel, payload]);
    return true;
  },
}));

/*
 * The studio closed for the practice show or Simple Mode (review 10, on 59501e227): before, it was destroyed at once,
 * and a lower third typed and not saved went without a word. Now, with nothing unsaved, it closes at once; with
 * changes not saved, its page asks first (Save changes, Throw them away, or keep it: Stop practising, or Stay in Pro
 * Mode), and the answer says which: 'closed', 'kept', or 'none' when it was not open.
 */

interface FakeWindow extends EventEmitter {
  webContents: EventEmitter & { id: number };
  destroyed: boolean;
  focused: number;
  isDestroyed(): boolean;
  isMinimized(): boolean;
  restore(): void;
  focus(): void;
  show(): void;
  close(): void;
  destroy(): void;
}

function fakeWindow(): FakeWindow {
  const win = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), { id: 7 }),
    destroyed: false,
    focused: 0,
    isDestroyed: () => win.destroyed,
    isMinimized: () => false,
    restore: () => undefined,
    focus: () => {
      win.focused += 1;
    },
    show: () => undefined,
    // As Electron: 'close' may be held (preventDefault); otherwise it goes, and 'closed' comes a moment later.
    close: () => {
      if (win.destroyed) return;
      const event: { held: boolean; preventDefault(): void } = {
        held: false,
        preventDefault: () => {
          event.held = true;
        },
      };
      win.emit('close', event);
      if (event.held) return;
      win.destroyed = true;
      setImmediate(() => win.emit('closed'));
    },
    destroy: () => {
      if (win.destroyed) return;
      win.destroyed = true;
      win.emit('closed');
    },
  });
  return win;
}

const turn = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

let win: FakeWindow;
let studio: LowerThirdsStudio;
const lost = vi.fn();

beforeEach(() => {
  sent.length = 0;
  lost.mockClear();
  win = fakeWindow();
  vi.mocked(BrowserWindow).mockImplementation(function made() {
    return win as unknown as BrowserWindow;
  });
  studio = new LowerThirdsStudio({
    workArea: () => ({ x: 0, y: 0, width: 1280, height: 800 }),
    background: () => '#000000',
    track: () => undefined,
    log: () => undefined,
    lost,
  });
});

function watched(p: Promise<StudioClosing>): () => StudioClosing | 'waiting' {
  let answer: StudioClosing | 'waiting' = 'waiting';
  void p.then((a) => {
    answer = a;
  });
  return () => answer;
}

describe('the Lower Thirds studio closed for practice or Simple Mode', () => {
  it('not open: nothing to close', async () => {
    await expect(studio.closeFor('practice')).resolves.toBe('none');
  });

  it('with nothing unsaved: closed at once, without a question', async () => {
    studio.open(null);
    await expect(studio.closeFor('practice')).resolves.toBe('closed');
    expect(win.destroyed).toBe(true);
    expect(sent).toEqual([]);
  });

  it('with changes not saved: its page asks first, saying why; kept open, the answer is kept', async () => {
    studio.open(null);
    studio.setDirty(true);
    const answer = watched(studio.closeFor('practice'));
    await turn();
    expect(answer(), 'waits for its page').toBe('waiting');
    expect(win.destroyed).toBe(false);
    expect(win.focused, 'brought forward to ask').toBe(1);
    expect(sent).toEqual([[IPC.lowerThirds.askClose, 'practice']]);
    // Asked again (practice started twice): the same question, not a second one.
    const again = watched(studio.closeFor('practice'));
    expect(sent).toHaveLength(1);
    studio.keptOpen();
    await turn();
    expect([answer(), again()]).toEqual(['kept', 'kept']);
    expect(win.destroyed).toBe(false);
    // Its own close later asks as before (no reason).
    win.close();
    expect(sent.at(-1)).toEqual([IPC.lowerThirds.askClose, null]);
  });

  it('answered Save changes or Throw them away (its page closes it): closed', async () => {
    studio.open(null);
    studio.setDirty(true);
    const answer = watched(studio.closeFor('simple'));
    await turn();
    expect(sent).toEqual([[IPC.lowerThirds.askClose, 'simple']]);
    studio.closeAsked();
    for (let i = 0; i < 3; i += 1) await turn();
    expect(answer()).toBe('closed');
    expect(win.destroyed).toBe(true);
  });

  it('closed at once while it asks (quitting, Simple Mode by the access): none to answer for, that close says so itself', async () => {
    studio.open(null);
    studio.setDirty(true);
    const answer = watched(studio.closeFor('practice'));
    expect(studio.close(), 'one was open').toBe(true);
    await turn();
    expect(answer()).toBe('none');
    expect(win.destroyed).toBe(true);
    expect(studio.close(), 'none open now').toBe(false);
  });

  it('review 11, L1: Simple Mode by the access while the studio asks for the operator’s switch: the line shows once', async () => {
    studio.open(null);
    studio.setDirty(true);
    const lines: string[] = [];
    const notice = (text: string) => {
      lines.push(text);
    };
    // The operator window's switch: the studio asks.
    const going = studioLetsSimpleMode(studio, notice);
    await turn();
    expect(sent).toEqual([[IPC.lowerThirds.askClose, 'simple']]);
    // Meanwhile the access puts this computer in Simple Mode: closed at once, with its line (index.ts's mode change).
    if (studio.close()) notice(STUDIO_CLOSED_SIMPLE);
    await expect(going, 'the switch may go on (Simple Mode already)').resolves.toBe(true);
    expect(lines).toEqual([STUDIO_CLOSED_SIMPLE]);
  });

  it('its page gone while it asks: closed (nothing left to save)', async () => {
    studio.open(null);
    studio.setDirty(true);
    const answer = watched(studio.closeFor('practice'));
    win.webContents.emit('render-process-gone', {}, { reason: 'crashed' });
    await turn();
    expect(answer()).toBe('closed');
    expect(win.destroyed).toBe(true);
    expect(lost, 'said as closed, never as opening again').toHaveBeenCalledExactlyOnceWith(true);
  });

  it('its page gone with changes not saved: said once, as opening again', () => {
    studio.open(null);
    studio.setDirty(true);
    win.webContents.emit('render-process-gone', {}, { reason: 'crashed' });
    win.webContents.emit('render-process-gone', {}, { reason: 'crashed' });
    expect(win.destroyed).toBe(false);
    expect(lost).toHaveBeenCalledExactlyOnceWith(false);
  });
});
