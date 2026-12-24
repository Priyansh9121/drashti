import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { APPROVED_ARRANGEMENT_IDS } from '../shared/appearance/arrangement-registration';
import { familyOf, FOLLOW, OWN_FAMILY } from '../shared/appearance/appearances';
import { SWITCH_STOPS } from '../shared/appearance/switch-stops';
import { inWindowOrder } from '../shared/appearance/window-order';
import { APPEARANCE_FILE } from './appearance/appearance-file';
import { type AppearanceService, createConsoleAppearanceService } from './appearance/appearance-service';
import { appearanceChoices, installMenu, type MenuActions } from './menu';
import { COLOUR_GROUPS } from '../shared/appearance/colour-count.fixture';

/*
 * View › Appearance as Main builds it (alpha.29, sc-specs2's finding: the menu listed the colour sets in the
 * catalogue's raw order, so a family's heading came again each time its sets came back). Now in the Appearance
 * window's order (window-order.ts): each family headed once, its sets together, Default's ten first and one's own last.
 * appearance-window-order.test.tsx shows the window draws them in this same order. Electron's menu is stood in for.
 */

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

const nothing = () => undefined;

/** Pro Mode's menu, with these appearance choices. */
const actions = (choices: MenuActions['appearance']['choices']): MenuActions => ({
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
  appearance: { choices, chosen: FOLLOW, choose: nothing, open: nothing },
  screenSwitches: { on: { audience: true, stage: true }, toggle: nothing },
  diagnostics: null,
});

/** View › Appearance's items, of the menu last built. */
function appearanceMenu(): MenuItemConstructorOptions[] {
  const find = (list: readonly MenuItemConstructorOptions[]): MenuItemConstructorOptions | undefined => {
    for (const one of list) {
      if (one.id === 'appearance') return one;
      const inner = Array.isArray(one.submenu) ? find(one.submenu) : undefined;
      if (inner) return inner;
    }
    return undefined;
  };
  const menu = find(built.at(-1) ?? [])?.submenu;
  if (!Array.isArray(menu)) throw new Error('View › Appearance is not in the menu.');
  return menu;
}

/** A computer's appearance file in this arrangement, with one appearance of its own. */
function userData(arrangement: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-appearance-menu-'));
  writeFileSync(
    join(dir, APPEARANCE_FILE),
    JSON.stringify({
      version: 1,
      arrangement,
      choice: 'white',
      motion: 'off',
      layout: 'rekha',
      moving: false,
      own: [{ id: 'own-abc123', name: 'Evening test', base: 'dark', accent: '#5aa2ff' }],
      favourites: [],
    }),
  );
  return dir;
}

/** The menu built from this service's list, read back: its radio items' ids and its headings, each under its own. */
function checkMenu(service: AppearanceService) {
  const list = service.list();
  installMenu(actions(appearanceChoices(list)));
  const menu = appearanceMenu();
  const window = inWindowOrder(list);
  // Every set once, in the window's order, after Follow the Computer.
  expect(menu.filter((i) => i.type === 'radio').map((i) => i.id)).toEqual(
    [FOLLOW, ...window.map((a) => a.id)].map((id) => `appearance-${id}`),
  );
  expect(new Set(window.map((a) => a.id))).toEqual(new Set(list.map((a) => a.id)));
  expect(window).toHaveLength(list.length);
  // Each family headed once, in the window's order, every set under its own family's heading.
  const headings = menu.filter((i) => i.id?.startsWith('appearance-family-')).map((i) => i.label);
  expect(headings).toEqual([...new Set(window.map(familyOf))]);
  expect(new Set(headings).size).toBe(headings.length);
  expect(menu.filter((i) => i.id?.startsWith('appearance-family-')).every((i) => i.enabled === false)).toBe(
    true,
  );
  let under: string | undefined;
  for (const one of menu) {
    if (one.id?.startsWith('appearance-family-')) under = one.label;
    else if (one.type === 'radio' && one.id !== `appearance-${FOLLOW}`) {
      const a = list.find((x) => `appearance-${x.id}` === one.id);
      expect(a && familyOf(a), String(one.id)).toBe(under);
    }
  }
  return headings;
}

describe('View › Appearance lists the colour sets in the Appearance window’s order (alpha.29)', () => {
  it.each(APPROVED_ARRANGEMENT_IDS)(
    '%s: each family headed once, its sets in the window’s order, Default first and one’s own last',
    (arrangement) => {
      const service = createConsoleAppearanceService({ userData: userData(arrangement), say: nothing });
      const headings = checkMenu(service);
      expect(headings).toEqual([...COLOUR_GROUPS, OWN_FAMILY]);
    },
  );
});

describe('View › Appearance › Time of Day, the sun switch for the keyboard (the owner, 25 Dec 2026)', () => {
  /** Its four items, with this colour chosen, and what choosing one asks for. */
  function timeOfDay(chosen: string, choose: (id: string) => void = nothing) {
    const service = createConsoleAppearanceService({
      userData: userData(APPROVED_ARRANGEMENT_IDS[0] ?? ''),
      say: nothing,
    });
    const all = actions(appearanceChoices(service.list()));
    installMenu({ ...all, appearance: { ...all.appearance, chosen, choose } });
    const [first] = appearanceMenu();
    expect(first).toMatchObject({ id: 'time-of-day', label: 'Time of Day' });
    if (!Array.isArray(first?.submenu)) throw new Error('Time of Day has no items.');
    return first.submenu;
  }

  it('is first, with the day in its order, and ticks the one shown, or none in another colour', () => {
    const ticked = (chosen: string) => timeOfDay(chosen).map(({ label, checked }) => [label, checked]);
    expect(ticked('s92')).toEqual([
      ['Sunrise', false],
      ['Day', false],
      ['Dusk', true],
      ['Night', false],
    ]);
    expect(ticked('s76').some(([, checked]) => checked)).toBe(false);
    expect(ticked(FOLLOW).some(([, checked]) => checked)).toBe(false);
  });

  it('chooses the colour of its stop', () => {
    const chosen: string[] = [];
    for (const item of timeOfDay('s76', (id) => chosen.push(id)))
      item.click?.({} as never, undefined, {} as never);
    expect(chosen).toEqual([...SWITCH_STOPS]);
  });
});
