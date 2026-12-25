import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { BrowserWindow } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DIAGNOSTICS_ON, diagnosticsMarked, keepTitleMarked, markedTitle } from './diagnostics-mark';

interface Settings {
  packaged: boolean;
  diagnostics: string | undefined;
  said: string[];
}
const settings = vi.hoisted((): Settings => ({ packaged: true, diagnostics: '1', said: [] }));
vi.mock('../app/switches', () => ({
  packaged: () => settings.packaged,
  sw: (name: string) => (name === 'DRASHTI_DIAGNOSTICS' ? settings.diagnostics : undefined),
}));
vi.mock('../logs/log', () => ({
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

  it('every title Drashti sets itself goes through markedTitle (the node’s own, when paired or forgotten, too)', () => {
    const sources = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return sources(path);
        return name.endsWith('.ts') && !/\.test(-helper)?\.ts$/u.test(name) ? [path] : [];
      });
    const root = join(__dirname, '..');
    const unmarked: string[] = [];
    const files = new Set<string>();
    for (const path of sources(root)) {
      const rel = relative(root, path).split(sep).join('/');
      if (rel === 'windows/diagnostics-mark.ts') continue;
      for (const call of readFileSync(path, 'utf8').matchAll(/\.setTitle\(\s*([^\n]*)/gu)) {
        files.add(rel);
        if (!(call[1] ?? '').startsWith('markedTitle(')) unmarked.push(`${rel}: ${call[0]}`);
      }
    }
    expect(unmarked).toEqual([]);
    // The ones there are: the stream's marks on the operator window, and the node's own two.
    expect([...files].sort()).toEqual(['index.ts', 'node-mode/node-app.ts']);
  });

  it('the stream’s title marks on the operator window keep it too', () => {
    expect(main('index.ts')).toContain(
      "operatorWindow.setTitle(markedTitle(marks ? `Drashti — ${marks}` : 'Drashti', diagnosticsMarked()));",
    );
  });
});
