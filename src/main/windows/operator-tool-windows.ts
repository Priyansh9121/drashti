import { BrowserWindow, type Rectangle, type WebContents } from 'electron';
import type { EventChannel, EventContract } from '../../shared/ipc';
import { windowIcon } from './app-icon';
import { loadPage } from './renderer';
import { pageAlive, sendToPage } from './send';
import { secureWebPreferences } from './web-preferences';
import { ownWindowKey } from '../access/access-list-window';
import { toolCommandAllowed, type ToolWindowKind } from '../../shared/tool-windows';

/**
 * One independent control window per tool; closing it never stops its messages or timers. Since alpha.28 (P11)
 * Messages and Timers are on the side, as Lower Thirds is, and their window is a small one to write a message or make
 * a timer in: a new one (edit null), or the one being edited (its id).
 */
export class OperatorToolWindows {
  private readonly windows = new Map<ToolWindowKind, BrowserWindow>();
  /** What each open window is writing: the id it edits, or null for a new one. */
  private readonly editing = new Map<ToolWindowKind, string | null>();
  constructor(
    private readonly deps: {
      workArea(): Rectangle;
      background(): string;
      track(win: BrowserWindow): void;
    },
  ) {}

  /** Open, or bring forward; another one while it is open waits for it, so nothing written there is lost. */
  open(kind: ToolWindowKind, edit: string | null = null): { ok: true } | { ok: false; message: string } {
    const existing = this.windows.get(kind);
    if (pageAlive(existing)) {
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      if (this.editing.get(kind) === edit) return { ok: true };
      return {
        ok: false,
        message: `Finish the ${kind === 'messages' ? 'message' : 'timer'} open in its window first: save it or cancel it.`,
      };
    }
    const area = this.deps.workArea();
    const width = Math.min(kind === 'timers' ? 440 : 600, area.width);
    const height = Math.min(kind === 'timers' ? 400 : 700, area.height);
    const win = new BrowserWindow({
      x: area.x + Math.round((area.width - width) / 2),
      y: area.y + Math.round((area.height - height) / 2),
      width,
      height,
      minWidth: Math.min(400, width),
      minHeight: Math.min(360, height),
      show: false,
      title: `${edit === null ? 'New' : 'Edit'} ${kind === 'messages' ? 'message' : 'timer'}`,
      backgroundColor: this.deps.background(),
      fullscreenable: false,
      autoHideMenuBar: true,
      ...windowIcon(),
      webPreferences: secureWebPreferences(),
    });
    this.windows.set(kind, win);
    this.editing.set(kind, edit);
    this.deps.track(win);
    win.once('ready-to-show', () => win.show());
    win.on('closed', () => {
      if (this.windows.get(kind) === win) this.windows.delete(kind);
    });
    win.webContents.on('before-input-event', (event, input) => {
      const key = ownWindowKey(input, process.platform);
      if (key === null) return;
      event.preventDefault();
      if (key === 'close') win.close();
      else if (key === 'undo') win.webContents.undo();
      else if (key === 'redo') win.webContents.redo();
    });
    void loadPage(win, 'tools', edit === null ? { tool: kind } : { tool: kind, edit });
    return { ok: true };
  }

  isPage(sender: WebContents | null, kind?: ToolWindowKind): boolean {
    return (
      sender !== null &&
      [...this.windows].some(
        ([id, win]) => (kind === undefined || kind === id) && pageAlive(win) && win.webContents === sender,
      )
    );
  }

  allows(sender: WebContents, command: unknown): boolean {
    return [...this.windows].some(
      ([kind, win]) => pageAlive(win) && win.webContents === sender && toolCommandAllowed(kind, command),
    );
  }

  send<C extends EventChannel>(channel: C, payload: EventContract[C]): void {
    for (const win of this.windows.values()) sendToPage(win, channel, payload);
  }

  close(): void {
    for (const win of this.windows.values()) if (!win.isDestroyed()) win.destroy();
    this.windows.clear();
  }
}
