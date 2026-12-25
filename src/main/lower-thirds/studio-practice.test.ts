import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IpcMainInvokeEvent } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import type { StudioCloseReason, StudioClosing } from '../../shared/lower-thirds/lower-thirds';
import { STUDIO_CLOSED_SIMPLE, STUDIO_KEPT_SIMPLE } from '../../shared/lower-thirds/lower-third-words';
import { handleStudio, type LowerThirdsStudio, studioLetsSimpleMode } from './studio-window';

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
 * still reached the hall from it. As the practice show begins, the operator window closes the studio; no other page
 * may. Review 10: with changes not saved, its page asks first (studio-close-for.test.ts), and the answer comes back.
 */

const operator = { sender: { id: 1 } } as unknown as IpcMainInvokeEvent;
const other = { sender: { id: 2 } } as unknown as IpcMainInvokeEvent;
const studioPage = { sender: { id: 3 } } as unknown as IpcMainInvokeEvent;
const asked: StudioCloseReason[] = [];
let answer: StudioClosing = 'closed';
let kept = 0;

beforeEach(() => {
  handlers.clear();
  asked.length = 0;
  answer = 'closed';
  kept = 0;
  handleStudio({
    studio: {
      isPage: (contents: { id: number } | null) => contents?.id === 3,
      open: () => undefined,
      closeFor: (why: StudioCloseReason) => {
        asked.push(why);
        return Promise.resolve(answer);
      },
      keptOpen: () => {
        kept += 1;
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
  it('closes when the operator window asks, for practice or Simple Mode, and says how it went', async () => {
    const run = handlers.get(IPC.lowerThirds.closeStudio);
    expect(run, 'its channel').toBeDefined();
    expect(await run?.(operator, 'practice')).toBe('closed');
    answer = 'kept';
    expect(await run?.(operator, 'simple')).toBe('kept');
    // Anything else it is given: practice (the operator window's own reason).
    expect(await run?.(operator, 'placeholder')).toBe('kept');
    expect(asked).toEqual(['practice', 'simple', 'practice']);
  });

  it('stays for any other page', async () => {
    expect(await handlers.get(IPC.lowerThirds.closeStudio)?.(other, 'practice')).toBe('none');
    expect(await handlers.get(IPC.lowerThirds.closeStudio)?.(studioPage, 'practice')).toBe('none');
    expect(asked).toEqual([]);
  });

  it('only its own page says it was kept open', async () => {
    const run = handlers.get(IPC.lowerThirds.keepOpen);
    expect(run, 'its channel').toBeDefined();
    await run?.(operator);
    await run?.(other);
    expect(kept).toBe(0);
    await run?.(studioPage);
    expect(kept).toBe(1);
  });

  it('the operator window follows the practice show for it, once, from its start', () => {
    const app = readFileSync(join(__dirname, '..', '..', 'renderer', 'src', 'operator', 'App.tsx'), 'utf8');
    expect(app).toContain('useEffect(() => closeStudioAsPracticeBegins(), []);');
  });
});

describe('the Lower Thirds studio as Simple Mode begins (review 10)', () => {
  const lets = async (closing: StudioClosing) => {
    const lines: string[] = [];
    const go = await studioLetsSimpleMode({ closeFor: () => Promise.resolve(closing) }, (text) => {
      lines.push(text);
    });
    return { go, lines };
  };

  it('closed (asked first with changes not saved): Simple Mode goes ahead, and one line says why', async () => {
    expect(await lets('closed')).toEqual({ go: true, lines: [STUDIO_CLOSED_SIMPLE] });
    expect(await lets('none')).toEqual({ go: true, lines: [] });
  });

  it('kept open (Stay in Pro Mode): Simple Mode waits, and one line says why', async () => {
    expect(await lets('kept')).toEqual({ go: false, lines: [STUDIO_KEPT_SIMPLE] });
  });

  it('the operator window’s switch and the menu’s ask it first; the access’s change closes it at once, with the line', () => {
    const index = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
    const setMode = index.slice(index.indexOf('handle(IPC.app.setMode'), index.indexOf('const switchMode'));
    expect(setMode).toContain("wanted === 'simple' && mode === 'pro' && !(await letSimpleMode())");
    const switchMode = index.slice(
      index.indexOf('const switchMode'),
      index.indexOf('const switchMode') + 600,
    );
    expect(switchMode).toContain('letSimpleMode()');
    expect(index).toContain(
      'if (closeStudio()) sendToOperator(IPC.app.notice, { text: STUDIO_CLOSED_SIMPLE });',
    );
  });
});
