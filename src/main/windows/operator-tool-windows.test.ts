import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebContents } from 'electron';
import { messagePinChange, toolCommandAllowed } from '../../shared/tool-windows';

const fakes = vi.hoisted(() => {
  const windows: FakeWindow[] = [];
  class FakeWindow {
    destroyed = false;
    minimized = false;
    events = new Map<string, () => void>();
    webContents = { isDestroyed: () => this.destroyed, on: vi.fn(), undo: vi.fn(), redo: vi.fn() };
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
    destroy() {
      this.destroyed = true;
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
import { OperatorToolWindows } from './operator-tool-windows';

beforeEach(() => {
  fakes.windows.length = 0;
  vi.clearAllMocks();
});
const setup = () =>
  new OperatorToolWindows({
    workArea: () => ({ x: 100, y: 50, width: 1000, height: 700 }),
    background: () => '#000000',
    track: vi.fn(),
  });
const sender = (at: number) => fakes.windows[at]?.webContents as unknown as WebContents;

describe('independent operator tool windows', () => {
  it('focuses and restores an existing window and keeps each tool in its own window', () => {
    const tools = setup();
    tools.open('messages');
    tools.open('timers');
    expect(fakes.windows).toHaveLength(2);
    const first = fakes.windows[0];
    if (!first) throw new Error('No first window');
    first.minimized = true;
    tools.open('messages');
    expect(fakes.windows).toHaveLength(2);
    expect(first.restore).toHaveBeenCalledOnce();
    expect(first.focus).toHaveBeenCalledOnce();
    expect(fakes.loadPage).toHaveBeenNthCalledWith(1, first, 'tools', { tool: 'messages' });
    expect(first.options).toMatchObject({
      width: 720,
      height: 680,
      fullscreenable: false,
      webPreferences: { sandbox: true, nodeIntegration: false },
    });
  });
  it('authorizes the actual live contents object and each tool’s commands only', () => {
    const tools = setup();
    tools.open('messages');
    tools.open('timers');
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
    tools.open('messages');
    tools.open('timers');
    tools.close();
    expect(fakes.windows.every((win) => win.destroyed)).toBe(true);
    tools.open('messages');
    expect(fakes.windows).toHaveLength(3);
  });
  it('rejects unexpected command types before Main parses their complete payload', () => {
    expect(toolCommandAllowed('timers', { type: 'showTimer' })).toBe(false);
    expect(toolCommandAllowed('timers', { type: 'hideAudienceTimer' })).toBe(true);
    expect(toolCommandAllowed('messages', 'showMessage')).toBe(false);
  });
});

describe('message pin changes stay scoped to one saved message', () => {
  const media = {
    kind: 'media' as const,
    mediaId: 'clip',
    media: 'video' as const,
    label: 'Placeholder video',
  };
  const message = { id: 'notice', name: 'Placeholder notice' };
  it('adds/removes just the requested message and leaves nonmessage pins untouched', () => {
    const added = messagePinChange([media], 'notice', message, true);
    expect(added).toEqual({
      ok: true,
      pins: [media, { kind: 'message', templateId: 'notice', label: message.name }],
    });
    if (!added.ok) throw new Error('Not added');
    expect(added.pins[0]).toBe(media);
    expect(messagePinChange(added.pins, 'notice', message, false)).toEqual({ ok: true, pins: [media] });
  });
  it('refuses an absent/mismatched message and a full bar without changing it', () => {
    expect(messagePinChange([media], 'notice', null, true).ok).toBe(false);
    expect(messagePinChange([media], 'other', message, true).ok).toBe(false);
    const full = Array.from({ length: 8 }, (_, i) => ({ ...media, mediaId: `clip${String(i)}` }));
    expect(messagePinChange(full, 'notice', message, true).ok).toBe(false);
    expect(full).toHaveLength(8);
  });
});
