import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebContents } from 'electron';
import { IPC } from '../../shared/bridge/ipc';
import { isToolWindowKind, toolCommandAllowed, toolWindowPage } from '../../shared/controls/tool-windows';

const fakes = vi.hoisted(() => {
  const windows: FakeWindow[] = [];
  class FakeWindow {
    destroyed = false;
    minimized = false;
    crashed = false;
    events = new Map<string, () => void>();
    webContents = {
      isDestroyed: () => this.destroyed,
      isCrashed: () => this.crashed,
      on: vi.fn<(name: string, listener: (...said: unknown[]) => void) => void>(),
      reload: vi.fn(),
      forcefullyCrashRenderer: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn(),
      send: vi.fn(),
    };
    show = vi.fn();
    focus = vi.fn();
    restore = vi.fn();
    constructor(readonly options: Record<string, unknown>) {
      windows.push(this);
    }
    isDestroyed() {
      return this.destroyed;
    }
    isMinimized() {
      return this.minimized;
    }
    once(name: string, callback: () => void) {
      this.events.set(name, callback);
    }
    on(name: string, callback: () => void) {
      this.events.set(name, callback);
    }
    /** What Electron says of its page. */
    pageSays(name: string, ...said: unknown[]) {
      for (const [to, listener] of this.webContents.on.mock.calls) if (to === name) listener({}, ...said);
    }
    destroy() {
      this.destroyed = true;
      this.pageSays('destroyed');
      this.events.get('closed')?.();
    }
  }
  return { windows, FakeWindow, loadPage: vi.fn() };
});
vi.mock('electron', () => ({ BrowserWindow: fakes.FakeWindow }));
vi.mock('./renderer', () => ({ loadPage: fakes.loadPage }));
vi.mock('./app-icon', () => ({ windowIcon: () => ({}) }));
vi.mock('./web-preferences', () => ({
  secureWebPreferences: () => ({ sandbox: true, nodeIntegration: false }),
}));
vi.mock('../access/access-list-window', () => ({ ownWindowKey: () => null }));
import { RendererWatchdog } from '../app/selftest/watchdog';
import { OperatorToolWindows } from './operator-tool-windows';

beforeEach(() => {
  fakes.windows.length = 0;
  vi.clearAllMocks();
});
const setup = (watchdog = new RendererWatchdog()) =>
  new OperatorToolWindows({
    workArea: () => ({ x: 100, y: 50, width: 1000, height: 700 }),
    background: () => '#000000',
    track: vi.fn(),
    watchdog,
  });
const sender = (at: number) => fakes.windows[at]?.webContents as unknown as WebContents;

describe('independent operator tool windows', () => {
  // alpha.28 (P11): Messages and Timers are on the side, as Lower Thirds is; only New and Edit open a small window,
  // on that one message or timer. Before, the tool itself opened in a window of 720 (600) × 680.
  it('opens a small window to make a new one, or on the one being edited', () => {
    const tools = setup();
    expect(tools.open('messages', null)).toEqual({ ok: true });
    expect(tools.open('timers', 'clock')).toEqual({ ok: true });
    expect(fakes.windows).toHaveLength(2);
    expect(fakes.loadPage).toHaveBeenNthCalledWith(1, fakes.windows[0], 'tools', { tool: 'messages' });
    expect(fakes.loadPage).toHaveBeenNthCalledWith(2, fakes.windows[1], 'tools', {
      tool: 'timers',
      edit: 'clock',
    });
    expect(fakes.windows[0]?.options).toMatchObject({
      title: 'New message',
      width: 600,
      height: 700,
      fullscreenable: false,
      webPreferences: { sandbox: true, nodeIntegration: false },
    });
    expect(fakes.windows[1]?.options).toMatchObject({ title: 'Edit timer', width: 440, height: 400 });
    tools.close();
    tools.open('messages', 'notice');
    tools.open('timers', null);
    expect(fakes.windows[2]?.options).toMatchObject({ title: 'Edit message' });
    expect(fakes.loadPage).toHaveBeenNthCalledWith(3, fakes.windows[2], 'tools', {
      tool: 'messages',
      edit: 'notice',
    });
    expect(fakes.windows[3]?.options).toMatchObject({ title: 'New timer' });
  });
  it('one whose page went, and is not back, is opened anew at once by its button, for the one asked for (alpha.31)', () => {
    const tools = setup();
    tools.open('messages', null);
    Object.assign(fakes.windows[0] ?? {}, { crashed: true });
    expect(tools.open('messages', 'notice')).toEqual({ ok: true });
    expect(fakes.windows.map((w) => w.destroyed)).toEqual([true, false]);
    expect(fakes.loadPage).toHaveBeenLastCalledWith(fakes.windows[1], 'tools', {
      tool: 'messages',
      edit: 'notice',
    });
    expect(tools.open('messages', 'notice'), 'then brought forward, as ever').toEqual({ ok: true });
    expect(fakes.windows).toHaveLength(2);
  });
  it('never opens larger than the work area', () => {
    const tools = new OperatorToolWindows({
      workArea: () => ({ x: 0, y: 0, width: 500, height: 380 }),
      background: () => '#000000',
      track: vi.fn(),
      watchdog: new RendererWatchdog(),
    });
    tools.open('messages', null);
    expect(fakes.windows[0]?.options).toMatchObject({ x: 0, y: 0, width: 500, height: 380 });
  });
  it('brings an open one forward, and keeps what is being written there: another one waits for it', () => {
    const tools = setup();
    tools.open('messages', 'notice');
    const first = fakes.windows[0];
    if (!first) throw new Error('No first window');
    first.minimized = true;
    expect(tools.open('messages', 'notice')).toEqual({ ok: true });
    expect(first.restore).toHaveBeenCalledOnce();
    expect(first.focus).toHaveBeenCalledOnce();
    first.minimized = false;
    for (const other of [null, 'other'])
      expect(tools.open('messages', other)).toEqual({
        ok: false,
        message: 'Finish the message open in its window first: save it or cancel it.',
      });
    expect(first.focus).toHaveBeenCalledTimes(3);
    expect(fakes.windows).toHaveLength(1);
    tools.open('timers', null);
    expect(tools.open('timers', 'clock')).toEqual({
      ok: false,
      message: 'Finish the timer open in its window first: save it or cancel it.',
    });
    // Closed, the next opens on its own one.
    first.destroy();
    expect(tools.open('messages', 'other')).toEqual({ ok: true });
    expect(fakes.windows).toHaveLength(3);
  });
  it('authorizes the actual live contents object and each tool’s commands only', () => {
    const tools = setup();
    tools.open('messages', null);
    tools.open('timers', null);
    expect(tools.isPage(sender(0), 'messages')).toBe(true);
    expect(tools.isPage(sender(0), 'timers')).toBe(false);
    expect(tools.isPage(Object.create(sender(0)) as WebContents)).toBe(false);
    expect(tools.allows(sender(0), { type: 'showMessage' })).toBe(true);
    expect(tools.allows(sender(0), { type: 'startTimer' })).toBe(false);
    expect(tools.allows(sender(1), { type: 'startTimer' })).toBe(true);
    expect(tools.allows(sender(1), { type: 'showMessage' })).toBe(false);
    for (const command of [null, {}, { type: 'next' }, { type: 'clearAll' }, { type: 'showSlide' }])
      expect(tools.allows(sender(1), command)).toBe(false);
    tools.close();
    expect(tools.isPage(sender(0))).toBe(false);
  });
  it('closes only its own windows and can reopen a closed tool', () => {
    const tools = setup();
    tools.open('messages', null);
    tools.open('timers', null);
    tools.close();
    expect(fakes.windows.every((win) => win.destroyed)).toBe(true);
    tools.open('messages', null);
    expect(fakes.windows).toHaveLength(3);
  });
  it('rejects unexpected command types before Main parses their complete payload', () => {
    expect(toolCommandAllowed('timers', { type: 'showTimer' })).toBe(false);
    expect(toolCommandAllowed('timers', { type: 'hideAudienceTimer' })).toBe(true);
    expect(toolCommandAllowed('messages', 'showMessage')).toBe(false);
  });
});

/*
 * Picture in Picture's own window (alpha.28 P8, the owner: "a button in the top bar only, opening a simple window to
 * go live or off"): a tool window of its own kind, on a page of its own (pip.html: its own narrow bridge), that may send
 * the box's four engine commands and nothing else, and none of them from the Messages or Timers window.
 */
describe('the Picture in Picture window', () => {
  it('is a tool window of its own kind, on its own page, never the Messages and Timers page', () => {
    expect(isToolWindowKind('pip')).toBe(true);
    expect(toolWindowPage('pip')).toBe('pip');
    expect(toolWindowPage('messages')).toBe('tools');
    expect(toolWindowPage('timers')).toBe('tools');
    for (const kind of ['picture-in-picture', 'PIP', 'pip ', 'lower-thirds', '', null, 1])
      expect(isToolWindowKind(kind), String(kind)).toBe(false);
  });

  it('opens Picture in Picture’s window on the kind last put in, told in its page’s address; nothing put in yet: none', () => {
    let last: 'input' | 'media' | 'slides' | null = null;
    const tools = new OperatorToolWindows({
      workArea: () => ({ x: 100, y: 50, width: 1000, height: 700 }),
      background: () => '#000000',
      track: vi.fn(),
      watchdog: new RendererWatchdog(),
      pipLast: () => last,
    });
    tools.open('pip');
    expect(fakes.loadPage).toHaveBeenLastCalledWith(fakes.windows[0], 'pip');
    fakes.windows[0]?.destroy();
    for (const kind of ['slides', 'media', 'input'] as const) {
      last = kind;
      tools.open('pip');
      const win = fakes.windows.at(-1);
      expect(fakes.loadPage, kind).toHaveBeenLastCalledWith(win, 'pip', { last: kind });
      win?.destroy();
    }
    // Asked for with the keyboard (alpha.31), its page is told: it puts the keyboard on the chosen kind.
    tools.open('pip', null, true);
    expect(fakes.loadPage).toHaveBeenLastCalledWith(fakes.windows.at(-1), 'pip', {
      last: 'input',
      by: 'keyboard',
    });
    fakes.windows.at(-1)?.destroy();
    last = null;
    tools.open('pip', null, true);
    expect(fakes.loadPage).toHaveBeenLastCalledWith(fakes.windows.at(-1), 'pip', { by: 'keyboard' });
    // Open already: told before it comes forward, so that no key there is the show's first. By the mouse: not told.
    const open = fakes.windows.at(-1);
    open?.show.mockClear();
    tools.open('pip');
    expect(open?.webContents.send).not.toHaveBeenCalled();
    tools.open('pip', null, true);
    expect(open?.webContents.send).toHaveBeenCalledExactlyOnceWith(IPC.tools.byKeyboard, null);
    const [told, shown] = [open?.webContents.send, open?.show].map((f) => f?.mock.invocationCallOrder.at(-1));
    expect(told).toBeLessThan(shown ?? 0);
  });

  it('opens about 600 × 640 in the middle of the work area, named, sandboxed, with nothing but its page', () => {
    const tools = setup();
    tools.open('pip');
    const win = fakes.windows[0];
    if (!win) throw new Error('No window');
    expect(fakes.loadPage).toHaveBeenCalledOnce();
    expect(fakes.loadPage).toHaveBeenCalledWith(win, 'pip');
    expect(win.options).toMatchObject({
      x: 300,
      y: 80,
      width: 600,
      height: 640,
      minWidth: 480,
      minHeight: 520,
      show: false,
      title: 'Drashti Picture in Picture',
      fullscreenable: false,
      autoHideMenuBar: true,
      webPreferences: { sandbox: true, nodeIntegration: false },
    });
    // Opened again: the same window, brought forward.
    tools.open('pip');
    expect(fakes.windows).toHaveLength(1);
    expect(win.focus).toHaveBeenCalledOnce();
  });

  it('fits a small work area', () => {
    const tools = new OperatorToolWindows({
      workArea: () => ({ x: 0, y: 0, width: 500, height: 480 }),
      background: () => '#000000',
      track: vi.fn(),
      watchdog: new RendererWatchdog(),
    });
    tools.open('pip');
    expect(fakes.windows[0]?.options).toMatchObject({
      x: 0,
      y: 0,
      width: 500,
      height: 480,
      minWidth: 480,
      minHeight: 480,
    });
  });

  it('may send only showPip, hidePip, swapPip and placePip; Messages and Timers may send none of them', () => {
    const tools = setup();
    tools.open('pip');
    tools.open('messages');
    tools.open('timers');
    expect(tools.isPage(sender(0), 'pip')).toBe(true);
    expect(tools.isPage(sender(0), 'messages')).toBe(false);
    expect(tools.isPage(sender(1), 'pip')).toBe(false);
    for (const type of ['showPip', 'hidePip', 'swapPip', 'placePip']) {
      expect(tools.allows(sender(0), { type }), type).toBe(true);
      expect(tools.allows(sender(1), { type }), `messages: ${type}`).toBe(false);
      expect(tools.allows(sender(2), { type }), `timers: ${type}`).toBe(false);
    }
    for (const command of [
      null,
      {},
      'showPip',
      { type: 'clearLayer', layer: 'pip' },
      { type: 'clearAll' },
      { type: 'next' },
      { type: 'showSlide' },
      { type: 'showMessage' },
      { type: 'startTimer' },
      { type: 'toggleBlackout' },
      { type: 'showPipLayout' },
      // A layout changes through pip.chooseLayout (main remembers it and moves the box up), never a bare command.
      { type: 'setPipLayout', layoutId: 'side-by-side' },
      { type: ['showPip'] },
    ])
      expect(tools.allows(sender(0), command), JSON.stringify(command)).toBe(false);
    expect(tools.allows(Object.create(sender(0)) as WebContents, { type: 'showPip' })).toBe(false);
    tools.close();
    expect(tools.allows(sender(0), { type: 'showPip' })).toBe(false);
  });

  it('hears what only it needs: a message for one kind of window reaches that window alone', () => {
    const tools = setup();
    tools.open('pip');
    tools.open('messages');
    tools.sendTo('pip', IPC.videoInputs.changed, { inputs: [] });
    expect(fakes.windows[0]?.webContents.send).toHaveBeenCalledWith(IPC.videoInputs.changed, { inputs: [] });
    expect(fakes.windows[1]?.webContents.send).not.toHaveBeenCalled();
    tools.sendTo('timers', IPC.videoInputs.changed, { inputs: [] });
    expect(fakes.windows[0]?.webContents.send).toHaveBeenCalledOnce();
  });
});

describe('Alt in them, on Windows, where Alt alone opens the menu bar', () => {
  it.each(['messages', 'timers', 'pip'] as const)(
    '%s: let go after another key came with it, before that key or after it: taken; Alt alone is let by, before and after',
    (kind) => {
      setup().open(kind);
      /** The keys pressed (+) and let go (-), in turn: those kept from its page and the menu. */
      const taken = (...keys: string[]) => {
        const kept: string[] = [];
        let alt = false;
        for (const said of keys) {
          const [down, key] = [said.startsWith('+'), said.slice(1)];
          if (key === 'Alt') alt = down;
          const event = { preventDefault: () => kept.push(said) };
          for (const [name, listener] of fakes.windows[0]?.webContents.on.mock.calls ?? [])
            if (name === 'before-input-event')
              listener(event, { type: down ? 'keyDown' : 'keyUp', key, alt });
        }
        return kept;
      };
      expect(taken('+Alt', '-Alt')).toEqual([]);
      expect(taken('+Alt', '+ArrowDown', '-Alt', '-ArrowDown')).toEqual(['-Alt']);
      expect(taken('+Alt', '+ArrowDown', '-ArrowDown', '-Alt')).toEqual(['-Alt']);
      expect(taken('+Alt', '-Alt')).toEqual([]);
    },
  );
});

describe('closing them', () => {
  it('one kind alone, as Simple Mode comes without Picture in Picture: the others stay; then every one', () => {
    const tools = setup();
    tools.open('messages');
    tools.open('pip');
    tools.close('pip');
    expect(fakes.windows[1]?.isDestroyed()).toBe(true);
    expect(tools.allows(sender(1), { type: 'showPip' })).toBe(false);
    expect(fakes.windows[0]?.isDestroyed()).toBe(false);
    expect(tools.isPage(sender(0), 'messages')).toBe(true);
    // None of that kind open: nothing to do. Opened again after: a new window.
    tools.close('pip');
    tools.open('pip');
    expect(fakes.windows).toHaveLength(3);
    tools.close();
    expect(fakes.windows.every((win) => win.isDestroyed())).toBe(true);
  });
});

/*
 * alpha.31: until then a tool window whose process died stood there blank, for good: New brought the blank one forward,
 * and Edit was refused ("Finish the message open in its window first"), until it was closed by hand.
 */
describe('one whose process dies', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const dies = (at: number) =>
    fakes.windows[at]?.pageSays('render-process-gone', { reason: 'killed', exitCode: 9 });
  const reloads = () => fakes.windows.map((win) => win.webContents.reload.mock.calls.length);

  it.each(['messages', 'timers', 'pip'] as const)(
    '%s: is loaded again in its window, and no other is',
    (kind) => {
      const tools = setup();
      tools.open(kind, kind === 'pip' ? null : 'one');
      tools.open(kind === 'timers' ? 'messages' : 'timers');
      dies(0);
      vi.advanceTimersByTime(200);
      expect(reloads()).toEqual([1, 0]);
      expect(tools.open(kind, kind === 'pip' ? null : 'one')).toEqual({ ok: true });
      expect(fakes.windows).toHaveLength(2);
    },
  );

  it('stays closed when it is closed before it is loaded again', () => {
    const tools = setup();
    tools.open('messages');
    dies(0);
    fakes.windows[0]?.destroy();
    vi.advanceTimersByTime(60 * 60_000);
    expect(reloads()).toEqual([0]);
    expect(fakes.windows).toHaveLength(1);
    expect(fakes.loadPage).toHaveBeenCalledOnce();
  });

  it('that dies again and again is given up on for a while, as every window of Drashti’s is', () => {
    const tools = setup();
    tools.open('timers');
    for (let i = 0; i < 6; i++) {
      dies(0);
      vi.advanceTimersByTime(6000);
    }
    expect(reloads()).toEqual([5]);
    vi.advanceTimersByTime(60_000);
    expect(reloads()).toEqual([5]);
  });

  it('only hangs: it is not ended, whose crash file Main would write while every slide change waits', () => {
    const said: string[] = [];
    const tools = setup(new RendererWatchdog((e) => said.push(`${e.window} ${e.kind}`)));
    tools.open('messages');
    fakes.windows[0]?.pageSays('unresponsive');
    vi.advanceTimersByTime(60_000);
    expect(fakes.windows[0]?.webContents.forcefullyCrashRenderer).not.toHaveBeenCalled();
    // The log says that it came back, as it said that it hung.
    fakes.windows[0]?.pageSays('responsive');
    expect(said).toEqual(['Messages window unresponsive', 'Messages window responsive']);
    // Its process dies after all: loaded again.
    dies(0);
    vi.advanceTimersByTime(200);
    expect(reloads()).toEqual([1]);
  });
});
