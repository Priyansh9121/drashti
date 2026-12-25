import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IpcMainInvokeEvent } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import { handleToolWindowsClose } from './tool-windows-close';

const handlers = new Map<string, (...args: unknown[]) => unknown>();
vi.mock('electron', () => ({ BrowserWindow: vi.fn() }));
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => handlers.set(channel, run),
}));
vi.mock('./renderer', () => ({ loadPage: () => Promise.resolve() }));
vi.mock('./app-icon', () => ({ windowIcon: () => ({}) }));
vi.mock('./web-preferences', () => ({ secureWebPreferences: () => ({}) }));
vi.mock('../access/access-list-window', () => ({ ownWindowKey: () => null }));

/*
 * The Messages and Timers windows and the practice show (review 10, after rc4 review 9's Lower Thirds studio): popped
 * out of the tool dock, they show messages and start, stop and show timers on the hall's real screens (tools.command),
 * and they never hear of the practice show, which lives in the operator window alone; the operator window's own
 * Messages and Timers are not drawn while it practises. So as the practice show begins, the operator window has them
 * closed (at once, as quitting does); no other page may.
 */

const operator = { sender: { id: 1 } } as unknown as IpcMainInvokeEvent;
const other = { sender: { id: 2 } } as unknown as IpcMainInvokeEvent;
let closed = 0;

beforeEach(() => {
  handlers.clear();
  closed = 0;
  handleToolWindowsClose({
    fromOperator: (e) => e === operator,
    windows: () => ({
      close: () => {
        closed += 1;
      },
    }),
  });
});

const src = join(__dirname, '..', '..');

describe('the Messages and Timers windows as the practice show begins', () => {
  it('close when the operator window asks', async () => {
    const run = handlers.get(IPC.tools.close);
    expect(run, 'its channel').toBeDefined();
    await run?.(operator);
    expect(closed).toBe(1);
  });

  it('stay for any other page', async () => {
    await handlers.get(IPC.tools.close)?.(other);
    expect(closed).toBe(0);
  });

  it('main answers the channel, and the operator window follows the practice show for it, once, from its start', () => {
    expect(readFileSync(join(src, 'main', 'index.ts'), 'utf8')).toContain('handleToolWindowsClose({');
    expect(readFileSync(join(src, 'renderer', 'src', 'operator', 'App.tsx'), 'utf8')).toContain(
      'useEffect(() => closeToolWindowsAsPracticeBegins(), []);',
    );
  });
});
