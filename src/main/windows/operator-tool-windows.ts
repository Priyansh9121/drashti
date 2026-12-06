import { BrowserWindow, type Rectangle, type WebContents } from 'electron';
import type { EventChannel, EventContract } from '../../shared/ipc';
import { windowIcon } from './app-icon';
import { loadPage } from './renderer';
import { pageAlive, sendToPage } from './send';
import { secureWebPreferences } from './web-preferences';
import { ownWindowKey } from '../access/access-list-window';
import { toolCommandAllowed, type ToolWindowKind } from '../../shared/tool-windows';

/** One independent control window per tool; closing it never stops its messages or timers. */
export class OperatorToolWindows {
  private readonly windows = new Map<ToolWindowKind, BrowserWindow>();
  constructor(
    private readonly deps: {
      workArea(): Rectangle;
      background(): string;
      track(win: BrowserWindow): void;
    },
  ) {}

  open(kind: ToolWindowKind): void {
    const existing = this.windows.get(kind);
    if (pageAlive(existing)) {
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      return;
    }
    const area = this.deps.workArea();
    const width = Math.min(kind === 'timers' ? 600 : 720, area.width);
    const height = Math.min(680, area.height);
    const win = new BrowserWindow({
      x: area.x + Math.round((area.width - width) / 2),
      y: area.y + Math.round((area.height - height) / 2),
      width,
      height,
      minWidth: Math.min(400, width),
      minHeight: Math.min(360, height),
      show: false,
      title: kind === 'messages' ? 'Drashti Messages' : 'Drashti Timers',
      backgroundColor: this.deps.background(),
      fullscreenable: false,
      autoHideMenuBar: true,
      ...windowIcon(),
      webPreferences: secureWebPreferences(),
    });
    this.windows.set(kind, win);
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
    void loadPage(win, 'tools', { tool: kind });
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
