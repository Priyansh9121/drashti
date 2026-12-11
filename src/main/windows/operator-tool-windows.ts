import { BrowserWindow, type Rectangle, type WebContents } from 'electron';
import type { EventChannel, EventContract } from '../../shared/ipc';
import { windowIcon } from './app-icon';
import { loadPage } from './renderer';
import { pageAlive, sendToPage } from './send';
import { secureWebPreferences } from './web-preferences';
import { ownWindowKey } from '../access/access-list-window';
import { toolCommandAllowed, type ToolWindowKind, toolWindowPage } from '../../shared/tool-windows';

/** Each window's title and size (Picture in Picture's, alpha.28 P8: about the mockup's 600 × 640). */
const LOOKS: Readonly<
  Record<ToolWindowKind, { title: string; width: number; height: number; min: [number, number] }>
> = {
  messages: { title: 'Drashti Messages', width: 720, height: 680, min: [400, 360] },
  timers: { title: 'Drashti Timers', width: 600, height: 680, min: [400, 360] },
  pip: { title: 'Drashti Picture in Picture', width: 600, height: 640, min: [480, 520] },
};

/**
 * One independent control window per tool; closing it never stops its messages, timers or the box on the screens.
 * Picture in Picture's (alpha.28 P8) loads a page of its own (toolWindowPage), the others the Tools page.
 */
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
    const look = LOOKS[kind];
    const width = Math.min(look.width, area.width);
    const height = Math.min(look.height, area.height);
    const win = new BrowserWindow({
      x: area.x + Math.round((area.width - width) / 2),
      y: area.y + Math.round((area.height - height) / 2),
      width,
      height,
      minWidth: Math.min(look.min[0], width),
      minHeight: Math.min(look.min[1], height),
      show: false,
      title: look.title,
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
    const page = toolWindowPage(kind);
    // Picture in Picture's page is its own: no query to read. Messages and Timers share the Tools page, told which.
    void (page === 'tools' ? loadPage(win, page, { tool: kind }) : loadPage(win, page));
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

  /** To one kind's window alone (the cameras' list to Picture in Picture's, which no other tool window reads). */
  sendTo<C extends EventChannel>(kind: ToolWindowKind, channel: C, payload: EventContract[C]): void {
    sendToPage(this.windows.get(kind), channel, payload);
  }

  close(): void {
    for (const win of this.windows.values()) if (!win.isDestroyed()) win.destroy();
    this.windows.clear();
  }
}
