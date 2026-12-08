import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IpcMainInvokeEvent } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/ipc';
import { handleStudio, type LowerThirdsStudio } from './studio-window';

const handlers = new Map<string, (...args: unknown[]) => unknown>();
vi.mock('electron', () => ({ BrowserWindow: vi.fn() }));
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => handlers.set(channel, run),
}));
vi.mock('../windows/app-icon', () => ({ windowIcon: () => ({}) }));
vi.mock('../windows/renderer', () => ({ loadPage: () => Promise.resolve() }));
vi.mock('../windows/web-preferences', () => ({ secureWebPreferences: () => ({}) }));

/*
 * The Lower Thirds studio and the practice show (rc4 review 9, finding 1's last part): the studio's Show and Hide work
 * the hall's real screens, and the studio never hears of the practice show, so a studio opened before practice began
 * still reached the hall from it. As the practice show begins, the operator window closes the studio (as Simple Mode
 * does, at once); no other page may.
 */

const operator = { sender: { id: 1 } } as unknown as IpcMainInvokeEvent;
const other = { sender: { id: 2 } } as unknown as IpcMainInvokeEvent;
let closed = 0;

beforeEach(() => {
  handlers.clear();
  closed = 0;
  handleStudio({
    studio: {
      isPage: () => false,
      open: () => undefined,
      close: () => {
        closed += 1;
      },
    } as unknown as LowerThirdsStudio,
    fromOperator: (e) => e === operator,
    get: () => null,
    engine: { current: {} as never, dispatch: () => ({ ok: true }) as never },
    live: { watch: () => undefined },
    log: () => undefined,
  });
});

describe('the Lower Thirds studio as the practice show begins', () => {
  it('closes when the operator window asks', async () => {
    const run = handlers.get(IPC.lowerThirds.closeStudio);
    expect(run, 'its channel').toBeDefined();
    await run?.(operator);
    expect(closed).toBe(1);
  });

  it('stays for any other page', async () => {
    await handlers.get(IPC.lowerThirds.closeStudio)?.(other);
    expect(closed).toBe(0);
  });

  it('the operator window follows the practice show for it, once, from its start', () => {
    const app = readFileSync(join(__dirname, '..', '..', 'renderer', 'src', 'operator', 'App.tsx'), 'utf8');
    expect(app).toContain('useEffect(() => closeStudioAsPracticeBegins(), []);');
  });
});
