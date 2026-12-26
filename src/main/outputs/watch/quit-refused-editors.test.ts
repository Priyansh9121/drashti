import { BrowserWindow } from 'electron';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SlideEditorWindow } from '../../library/slides/slide-editor-window';
import { LowerThirdsStudio } from '../../lower-thirds/studio-window';

/*
 * After a refused quit (bughunt S3-2): the slide editor and the Lower Thirds studio were told the quit had begun, so
 * their windows would close without their page's "Save changes?". The quit did not go ahead (a source that would not
 * stop in time), so each is told it is off: a window with changes not saved asks again before it closes, as before
 * the quit. A stand-in for Electron's windows (a close asks its 'close' listeners, then goes unless one prevented it).
 */

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events');
  class Window extends EventEmitter {
    static all: Window[] = [];
    destroyed = false;
    hangs = false;
    crashed = false;
    asked: string[] = [];
    webContents = Object.assign(new EventEmitter(), {
      id: 200 + Window.all.length,
      isDestroyed: () => this.destroyed,
      isCrashed: () => this.crashed,
      executeJavaScript: () => (this.hangs ? new Promise(() => undefined) : Promise.resolve(0)),
      send: (channel: string) => {
        this.asked.push(channel);
      },
    });
    constructor(readonly options: unknown) {
      super();
      Window.all.push(this);
    }
    static getAllWindows() {
      return Window.all.filter((win) => !win.destroyed);
    }
    isDestroyed() {
      return this.destroyed;
    }
    isMinimized() {
      return false;
    }
    restore() {
      this.emit('restore');
    }
    focus() {
      this.emit('focus');
    }
    show() {
      this.emit('show');
    }
    close() {
      let prevented = false;
      const isPrevented = (): boolean => prevented;
      this.emit('close', {
        preventDefault: () => {
          prevented = true;
        },
      });
      if (!isPrevented()) this.destroy();
    }
    destroy() {
      if (!this.destroyed) {
        this.destroyed = true;
        this.emit('closed');
      }
    }
  }
  return { BrowserWindow: Window };
});
vi.mock('../../ipc/handle', () => ({ handle: () => undefined }));
vi.mock('../../windows/app-icon', () => ({ windowIcon: () => ({}) }));
vi.mock('../../windows/renderer', () => ({ loadPage: () => Promise.resolve() }));
vi.mock('../../windows/web-preferences', () => ({ secureWebPreferences: () => ({}) }));
afterEach(() => {
  vi.useRealTimers();
  for (const win of BrowserWindow.getAllWindows()) win.destroy();
});

const DESKTOP = { x: 0, y: 0, width: 1280, height: 720 };
let desktop = DESKTOP;
const quits = vi.fn();
const lost = vi.fn();
const deps = () => ({
  quitAgain: quits,
  lost,
  workArea: () => desktop,
  background: () => '#202020',
  track: () => undefined,
  log: () => undefined,
});

/** The newest window made. */
function newest(): BrowserWindow {
  const win = BrowserWindow.getAllWindows().at(-1);
  if (!win) throw new Error('No window was made.');
  return win;
}

const editors = [
  {
    name: 'the slide editor',
    make: () => {
      const editor = new SlideEditorWindow(deps());
      editor.open({ presentationId: 'Placeholder presentation', slideId: null });
      return editor;
    },
  },
  {
    name: 'the Lower Thirds studio',
    make: () => {
      const studio = new LowerThirdsStudio(deps());
      studio.open(null);
      return studio;
    },
  },
];

describe('the least each may be made', () => {
  afterEach(() => {
    desktop = DESKTOP;
  });
  it.each(editors)('$name: 900 × 560, and never more than the desktop has (alpha.31)', ({ make }) => {
    make();
    expect(newest()).toMatchObject({ options: { minWidth: 900, minHeight: 560 } });
    // 1366 × 768 at 175 %, the taskbar off: whole on it, its foot above the taskbar.
    desktop = { x: 0, y: 0, width: 780, height: 391 };
    make();
    expect(newest()).toMatchObject({ options: { ...desktop, minWidth: 780, minHeight: 391 } });
  });
});

describe('a quit with nothing on the screens, where "Quit Drashti?" is not asked (alpha.31)', () => {
  for (const { name, make } of editors) {
    it(`${name}: with changes not saved its page asks and the quit waits; else, or with its page gone or hung, never`, () => {
      const editor = make();
      const win = newest() as BrowserWindow & { asked: string[] };
      expect(editor.asksBeforeQuit(), 'nothing changed: nothing to ask').toBe(false);
      editor.setDirty(true);
      const front: string[] = [];
      win.on('show', () => front.push('shown')).on('focus', () => front.push('in front'));
      expect(editor.asksBeforeQuit()).toBe(true);
      expect([win.asked.length, ...front], 'asked once, where it is seen').toEqual([1, 'shown', 'in front']);
      win.emit('unresponsive');
      expect(editor.asksBeforeQuit(), 'a page that hangs').toBe(false);
      win.emit('responsive');
      expect(editor.asksBeforeQuit(), 'the quit asked again: the question still stands').toBe(true);
      editor.closeAsked();
      expect(win.isDestroyed(), 'answered').toBe(true);
      expect(editor.asksBeforeQuit(), 'nothing holds the next quit').toBe(false);
    });
    it(`${name}: its page hangs, and nothing has said so: the next quit, 5 s later, goes ahead`, async () => {
      vi.useFakeTimers();
      const editor = make();
      editor.setDirty(true);
      Object.assign(newest(), { hangs: true });
      editor.asksBeforeQuit();
      await vi.advanceTimersByTimeAsync(5000);
      expect(editor.asksBeforeQuit(), 'no answer for 5 s').toBe(false);
    });
    it(`${name}: a page that answers holds the next quit too`, async () => {
      vi.useFakeTimers();
      const editor = make();
      editor.setDirty(true);
      editor.asksBeforeQuit();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(editor.asksBeforeQuit()).toBe(true);
    });
    it(`${name}: the quit that asked goes on once its window closes, and only then`, () => {
      quits.mockClear();
      const editor = make();
      editor.setDirty(true);
      editor.asksBeforeQuit();
      expect(quits).not.toHaveBeenCalled();
      editor.setDirty(false);
      editor.closeAsked();
      expect(quits).toHaveBeenCalledOnce();
    });
    const goesOn: [string, (editor: ReturnType<typeof make>, win: BrowserWindow) => void][] = [
      ['kept open', (editor) => editor.setDirty(true)],
      ['closed by its own button', (_editor, win) => win.close()],
      [
        'its page gone',
        (_editor, win) => win.webContents.emit('render-process-gone', {}, { reason: 'crashed' }),
      ],
      [
        'told to open something else',
        (editor) => editor.open({ id: 'x', presentationId: 'x', slideId: null }),
      ],
      ['a quit gone ahead', (editor) => editor.quitting()],
    ];
    for (const [what, happens] of goesOn)
      it(`${name}, ${what} after a quit asked: that quit is over, and closing it later quits nothing`, () => {
        quits.mockClear();
        const editor = make();
        const win = newest();
        editor.setDirty(true);
        editor.asksBeforeQuit();
        happens(editor, win);
        editor.closeAsked();
        expect(win.isDestroyed()).toBe(true);
        expect(quits).not.toHaveBeenCalled();
      });
    it(`${name}: its page crashed with changes not saved: the quit goes ahead`, () => {
      const editor = make();
      editor.setDirty(true);
      Object.assign(newest().webContents, { isCrashed: () => true });
      expect(editor.asksBeforeQuit()).toBe(false);
    });
  }
});

describe('after a refused quit, an editor with changes not saved asks again before it closes (bughunt S3-2)', () => {
  for (const { name, make } of editors) {
    it(`${name}: as the quit goes ahead it closes without asking; told it is off, it asks again`, () => {
      const going = make();
      const goingWin = newest();
      going.setDirty(true);
      going.quitting();
      goingWin.close();
      expect(goingWin.isDestroyed(), 'a quit going ahead closes it without its question').toBe(true);

      const editor = make();
      const win = newest();
      editor.setDirty(true);
      editor.quitting();
      editor.cancelQuitting();
      win.close();
      expect(win.isDestroyed(), 'a refused quit leaves its changes not saved asked about').toBe(false);
      expect((win as unknown as { asked: string[] }).asked).toHaveLength(1);
      // Its page answered (saved, or Don't save): it closes then.
      editor.closeAsked();
      expect(win.isDestroyed()).toBe(true);
    });
  }
});

describe('an editor whose page went and is not back yet (alpha.31)', () => {
  for (const { name, make } of editors) {
    it(`${name}: its button opens it anew at once, instead of the empty window`, () => {
      const editor = make();
      const empty = newest();
      Object.assign(empty, { crashed: true });
      editor.open({ id: 'Placeholder', presentationId: 'Placeholder', slideId: null });
      expect(empty.isDestroyed()).toBe(true);
      expect(newest().isDestroyed()).toBe(false);
    });
  }
});

it('a studio closed for the access while its question holds a quit: that quit does not go on', () => {
  quits.mockClear();
  const studio = new LowerThirdsStudio(deps());
  studio.open(null);
  studio.setDirty(true);
  expect(studio.asksBeforeQuit()).toBe(true);
  expect(studio.close()).toBe(true);
  expect(quits).not.toHaveBeenCalled();
});

describe('an editor whose page went as it closed, its window still there (alpha.31)', () => {
  for (const { name, make } of editors) {
    it(`${name}: its next changes not saved are asked about before it closes`, () => {
      const editor = make();
      const win = newest();
      win.once('close', (event) => {
        event.preventDefault();
      });
      editor.setDirty(true);
      editor.closeAsked();
      win.webContents.emit('render-process-gone', {}, { reason: 'crashed' });
      expect(lost, 'thrown away on purpose: nothing to say').not.toHaveBeenCalled();
      editor.setDirty(true);
      win.close();
      expect(win.isDestroyed()).toBe(false);
      editor.closeAsked();
      expect(win.isDestroyed()).toBe(true);
    });
  }
});
