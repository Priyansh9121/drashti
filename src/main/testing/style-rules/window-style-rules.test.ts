import type * as Fs from 'node:fs';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { windowStyleSheets } from './window-style-rules';

vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof Fs>()),
  readdirSync: vi.fn(),
  readFileSync: vi.fn(),
}));

describe('the window’s style sheets, as a unit test reads them', () => {
  it('names each by its path with `/` on every system: Windows’ readdirSync gives `\\` (reh2)', () => {
    // As Windows lists src/renderer/src: ui29-live-frame-border looked for operator/live/live-corners.css and found none.
    vi.mocked(readdirSync).mockReturnValue([
      'operator\\live\\live-corners.css',
      'operator\\LiveCorners.tsx',
      'editor\\editor-looks.css',
      'index.css',
    ] as never);
    vi.mocked(readFileSync).mockReturnValue('a { color: red; }');
    const sheets = windowStyleSheets();
    expect(sheets.map((sheet) => sheet.file)).toEqual([
      'operator/live/live-corners.css',
      'editor/editor-looks.css',
      'index.css',
    ]);
    // Each read by that same path under src/renderer/src.
    expect(vi.mocked(readFileSync).mock.calls.map(([url]) => String(url).split('/renderer/src/')[1])).toEqual(
      ['operator/live/live-corners.css', 'editor/editor-looks.css', 'index.css'],
    );
  });
});
