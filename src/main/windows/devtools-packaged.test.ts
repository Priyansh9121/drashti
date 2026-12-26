import type { MenuItemConstructorOptions } from 'electron';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installMenu, installNodeMenu, type MenuActions, type NodeMenuActions } from '../menu/menu';
import { secureWebPreferences } from './web-preferences';

/*
 * No Developer Tools in a packaged Drashti (the owner's item 9, ELEC1-A; the security audit's ELEC-1): the Diagnostics
 * menu, Main's and a node's (only with the diagnostics switch), leaves out Toggle Developer Tools, and every window's
 * page is made with devTools off, so nothing else opens them either. Main's leaves out the parts' gallery with them
 * (alpha.31). The watchdog check and the crash buttons stay: they are what the guides use. A development run
 * (Electron's own executable, the tests') keeps them all.
 */

let packagedNow = false;
vi.mock('../app/switches', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  packaged: () => packagedNow,
}));

const built: MenuItemConstructorOptions[][] = [];
vi.mock('electron', () => ({
  Menu: {
    buildFromTemplate: (template: MenuItemConstructorOptions[]) => {
      built.push(template);
      return {};
    },
    setApplicationMenu: () => undefined,
  },
}));

afterEach(() => {
  packagedNow = false;
});

const nothing = () => undefined;

const mainActions: MenuActions = {
  mode: 'pro',
  switchMode: nothing,
  setUpScreens: nothing,
  zoomWindow: nothing,
  reloadOperator: nothing,
  undo: { accelerator: 'CommandOrControl+Z', run: nothing },
  redo: { run: nothing },
  uncoverControls: { accelerator: 'CommandOrControl+Shift+U', run: nothing },
  saveDiagnostics: nothing,
  reportProblem: nothing,
  importFromLink: nothing,
  backUpLibrary: nothing,
  restoreLibrary: nothing,
  useAsNode: nothing,
  anotherGmail: nothing,
  scheduledBackups: nothing,
  eventsOut: nothing,
  dropFolder: nothing,
  opening: nothing,
  checkForUpdates: nothing,
  keyboardShortcuts: nothing,
  manual: nothing,
  guides: nothing,
  priority: null,
  extras: { shown: false, toggle: nothing },
  safeAreas: { shown: false, toggle: nothing },
  appearance: { choices: [], chosen: 'follow', choose: nothing, open: nothing },
  screenSwitches: { on: { audience: true, stage: true }, toggle: nothing },
  diagnostics: { crashOperator: nothing, crashOutputs: nothing, runSelfTest: nothing, openGallery: nothing },
};

const nodeActions: NodeMenuActions = {
  priority: null,
  saveDiagnostics: nothing,
  reportProblem: nothing,
  diagnostics: { runSelfTest: nothing, crashWindow: nothing, crashOutputs: nothing },
};

/** The Diagnostics submenu of the menu last built: each item's role, id or label ('-' a separator). */
function diagnosticsMenu(): string[] {
  const menu = (built.at(-1) ?? []).find((m) => m.label === 'Diagnostics');
  expect(menu, 'a Diagnostics menu').toBeDefined();
  const items = Array.isArray(menu?.submenu) ? menu.submenu : [];
  return items.map((m) => (m.type === 'separator' ? '-' : (m.role ?? m.label ?? m.id ?? '?')));
}

describe('Toggle Developer Tools in the Diagnostics menu (ELEC1-A)', () => {
  it.each([
    ['Main’s', () => installMenu(mainActions)],
    ['a node’s', () => installNodeMenu(nodeActions)],
  ] as const)('is left out of %s when packaged, and the rest stays as it was', (_menu, install) => {
    install();
    const developed = diagnosticsMenu();
    expect(developed.at(-1)).toBe('toggleDevTools');
    packagedNow = true;
    install();
    const shipped = diagnosticsMenu();
    expect(shipped).not.toContain('toggleDevTools');
    // Only what is for whoever builds Drashti, with the separator it would have left at the end: the watchdog check
    // and the crash buttons stay.
    expect(shipped).not.toContain('Component Gallery');
    const gone = developed.findLastIndex((item) => item === '-');
    expect(developed.slice(gone + 1).filter((item) => item !== 'Component Gallery')).toEqual([
      'toggleDevTools',
    ]);
    expect(shipped).toEqual(developed.slice(0, gone));
    expect(shipped).toContain('Run Watchdog Self-Test');
  });
});

describe('every window’s page: devTools off when packaged (ELEC1-A’s guard)', () => {
  it('secureWebPreferences says devTools false packaged, and leaves them on in a development run', () => {
    expect(secureWebPreferences().devTools).toBe(true);
    packagedNow = true;
    expect(secureWebPreferences().devTools).toBe(false);
  });

  /** Every source file of the main process (no tests). */
  const MAIN = join(__dirname, '..');
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const path = join(dir, e.name);
      if (e.isDirectory()) return sources(path);
      return e.name.endsWith('.ts') && !e.name.endsWith('.test.ts') ? [path] : [];
    });
  const files = sources(MAIN).map((path) => ({
    name: relative(MAIN, path).split(sep).join('/'),
    text: readFileSync(path, 'utf8'),
  }));

  /** Each webPreferences given in `text` (as a property, or a variable with its type): the expression's start. */
  function preferencesIn(text: string): string[] {
    const found: string[] = [];
    for (const m of text.matchAll(/\bwebPreferences(?:\s*:\s*Electron\.WebPreferences\s*=|\s*[:=])\s*/gu)) {
      const start = m.index + m[0].length;
      if (text[start] !== '{') {
        found.push(text.slice(start, start + 40));
        continue;
      }
      // The object literal, to its closing brace.
      let depth = 0;
      let end = start;
      for (; end < text.length; end++) {
        if (text[end] === '{') depth++;
        else if (text[end] === '}' && --depth === 0) break;
      }
      found.push(text.slice(start, end + 1));
    }
    return found;
  }

  it('every window and view is made with webPreferences: secureWebPreferences(), or its own saying devTools: !packaged()', () => {
    const makers = files.filter((f) => /new (?:BrowserWindow|WebContentsView|BrowserView)\(/u.test(f.text));
    // Not vacuous: the operator window, the outputs, Program, the manual's print window, a node's window…
    expect(makers.length).toBeGreaterThanOrEqual(15);
    for (const f of makers) {
      const own = preferencesIn(f.text).length > 0;
      // Live's copy's window takes its options from live-copy.ts, read below with every other file.
      expect(own || f.text.includes('new BrowserWindow(liveCopyOptions())'), f.name).toBe(true);
    }
    const all = files.flatMap((f) => preferencesIn(f.text).map((p) => ({ name: f.name, p })));
    expect(all.map((x) => x.name)).toContain('guides/manual-print.ts');
    for (const { name, p } of all) {
      const secure =
        p.startsWith('secureWebPreferences()') || /^\{\s*\.\.\.secureWebPreferences\(\)/u.test(p);
      const own = /\bdevTools:\s*!packaged\(\)/u.test(p);
      // Never turned on again after secureWebPreferences: only its own rule says devTools.
      const sets = /\bdevTools\s*:/u.test(p);
      expect(name === 'windows/web-preferences.ts' || (secure && !sets) || own, `${name}: ${p}`).toBe(true);
    }
  });
});
