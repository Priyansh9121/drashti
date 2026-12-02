import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrowserWindow } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DIAGNOSTICS_ON, diagnosticsMarked, keepTitleMarked, markedTitle } from './diagnostics-mark';

interface Settings {
  packaged: boolean;
  diagnostics: string | undefined;
  said: string[];
}
const settings = vi.hoisted((): Settings => ({ packaged: true, diagnostics: '1', said: [] }));
vi.mock('../switches', () => ({
  packaged: () => settings.packaged,
  sw: (name: string) => (name === 'DRASHTI_DIAGNOSTICS' ? settings.diagnostics : undefined),
}));
vi.mock('../log', () => ({
  log: { info: () => undefined, warn: (line: string) => settings.said.push(line), error: () => undefined },
}));

/** A window as keepTitleMarked sees it: its title, and its page's title changes. */
function fakeWindow(title: string) {
  const state = {
    title,
    listeners: [] as ((event: { preventDefault: () => void }, title: string) => void)[],
  };
  const win = {
    getTitle: () => state.title,
    setTitle: (next: string) => {
      state.title = next;
    },
    on: (event: string, listener: (typeof state.listeners)[number]) => {
      if (event === 'page-title-updated') state.listeners.push(listener);
      return win;
    },
  };
  /** The page sets its title: Electron sets it unless a listener prevents that. */
  const pageSays = (next: string) => {
    const page = { prevented: false };
    for (const listener of state.listeners) listener({ preventDefault: () => (page.prevented = true) }, next);
    if (!page.prevented) state.title = next;
  };
  return { win: win as unknown as Pick<BrowserWindow, 'getTitle' | 'setTitle' | 'on'>, state, pageSays };
}

beforeEach(() => {
  settings.packaged = true;
  settings.diagnostics = '1';
  settings.said = [];
});

describe('ELEC-1 C: a packaged Drashti with diagnostics on says so in its titles', () => {
  it('marks a title once, and only when marked', () => {
    expect(DIAGNOSTICS_ON).toBe('Diagnostics on');
    expect(markedTitle('Drashti', true)).toBe('Drashti — Diagnostics on');
    expect(markedTitle('Drashti — Diagnostics on', true)).toBe('Drashti — Diagnostics on');
    expect(markedTitle('Drashti — ● LIVE', true)).toBe('Drashti — ● LIVE — Diagnostics on');
    expect(markedTitle('Drashti', false)).toBe('Drashti');
  });

  it('is marked only when packaged with DRASHTI_DIAGNOSTICS=1', () => {
    expect(diagnosticsMarked()).toBe(true);
    settings.diagnostics = undefined;
    expect(diagnosticsMarked()).toBe(false);
    settings.diagnostics = '0';
    expect(diagnosticsMarked()).toBe(false);
    settings.diagnostics = '1';
    settings.packaged = false;
    expect(diagnosticsMarked()).toBe(false);
  });

  it('keeps the window marked whatever its page sets, and logs it once', () => {
    const { win, state, pageSays } = fakeWindow('Drashti Node');
    keepTitleMarked(win, true, 'node window');
    expect(state.title).toBe('Drashti Node — Diagnostics on');
    pageSays('Drashti Node');
    expect(state.title).toBe('Drashti Node — Diagnostics on');
    pageSays('Drashti');
    expect(state.title).toBe('Drashti — Diagnostics on');
    expect(settings.said).toEqual([
      'Diagnostics on (DRASHTI_DIAGNOSTICS=1): the node window shows the Diagnostics menu; its title says so',
    ]);
  });

  it('leaves an unmarked window as it is, and logs nothing', () => {
    const { win, state, pageSays } = fakeWindow('Drashti');
    keepTitleMarked(win, false, 'operator window');
    pageSays('Drashti');
    expect(state.title).toBe('Drashti');
    expect(state.listeners).toEqual([]);
    expect(settings.said).toEqual([]);
  });
});

describe('ELEC-1 C: where the mark is kept', () => {
  const main = (file: string) => readFileSync(join(__dirname, '..', file), 'utf8');

  it('the operator window and the node window keep their titles marked', () => {
    expect(main('windows/operator-window.ts')).toContain(
      "keepTitleMarked(win, diagnosticsMarked(), 'operator window');",
    );
    expect(main('node-mode/node-app.ts')).toContain(
      "keepTitleMarked(nodeWindow, diagnosticsMarked(), 'node window');",
    );
  });

  it('the stream’s title marks on the operator window keep it too', () => {
    expect(main('index.ts')).toContain(
      "operatorWindow.setTitle(markedTitle(marks ? `Drashti — ${marks}` : 'Drashti', diagnosticsMarked()));",
    );
  });
});
