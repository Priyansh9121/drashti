import type { BrowserWindow } from 'electron';
import { beforeEach, expect, it, vi } from 'vitest';
import { loadPage, type RendererPage } from './renderer';

/*
 * The first-mount A/B's row switch (alpha.27, tests/e2e/playlists/row-mount-ab.spec.ts; renderer playlists/rows/row-path-test.ts):
 * only the operator window is loaded for it, only under DRASHTI_TEST_ROW_PATH, and never when Drashti is packaged.
 * Beside the Undo line's test clock, each is its own.
 */

const settings = vi.hoisted(() => ({ packaged: false, asked: new Set<string>() }));
vi.mock('electron', () => ({ app: { runningUnderARM64Translation: false } }));
vi.mock('../app/switches', () => ({
  packaged: () => settings.packaged,
  sw: (name: string) => (settings.asked.has(name) ? '1' : undefined),
}));

beforeEach(() => {
  vi.stubEnv('ELECTRON_RENDERER_URL', '');
});

const ROW = 'DRASHTI_TEST_ROW_PATH';
const UNDO = 'DRASHTI_TEST_UNDO_LINE';

it.each([
  ['index', false, [ROW], { rowPathTest: '1' }],
  ['index', false, [], {}],
  ['index', true, [ROW], {}],
  ['index', false, [ROW, UNDO], { undoLineTest: '1', rowPathTest: '1' }],
  ['index', false, [UNDO], { undoLineTest: '1' }],
  ['slide-editor', false, [ROW], {}],
  ['output', false, [ROW], {}],
  ['stream', false, [ROW], {}],
] as const)(
  'row path test gate: page=%s packaged=%s asked=%j query=%j',
  async (page: RendererPage, packaged, asked, query) => {
    settings.packaged = packaged;
    settings.asked = new Set(asked);
    const loadFile = vi.fn(() => Promise.resolve());
    const win = { loadFile, webContents: {} } as unknown as BrowserWindow;
    await loadPage(win, page);
    expect(loadFile).toHaveBeenCalledWith(expect.any(String), { query });
  },
);
