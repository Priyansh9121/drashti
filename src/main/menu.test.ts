import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { KEYMAP, toAccelerator } from '../shared/keymap';
import type { ScreenSwitch } from '../shared/screen-switches';
import { installLockedMenu, installMenu, installNodeMenu, type MenuActions } from './menu';

/*
 * View › Audience and View › Stage (Session 50): Pro Mode's, ticked while on, each choosing its own switch. They
 * show Mod+1 and Mod+2 (Session 51: ⌘1 and ⌘2, Ctrl+1 and Ctrl+2), the page's keys (shared/keymap.ts), without
 * binding them, so one press is acted on once, by the page, never by the menu as well: Windows' menu leaves a key
 * it shows unbound (registerAccelerator: false), and on the Mac, whose menu acts on any key it shows that the page
 * leaves alone, the page takes every press of them. Built as on the Mac and as on Windows; Electron's menu is
 * stood in for.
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

function actions(mode: 'pro' | 'simple', on = { audience: true, stage: true }) {
  const chosen: ScreenSwitch[] = [];
  const a: MenuActions = {
    mode,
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
    appearance: { choices: [], chosen: 'follow', choose: nothing, open: nothing },
    screenSwitches: {
      on,
      toggle: (which) => {
        chosen.push(which);
      },
    },
    diagnostics: null,
  };
  return { a, chosen };
}

/** Every item of the menu last built, submenus included. */
function items(): MenuItemConstructorOptions[] {
  const all: MenuItemConstructorOptions[] = [];
  const walk = (list: MenuItemConstructorOptions[]) => {
    for (const item of list) {
      all.push(item);
      if (Array.isArray(item.submenu)) walk(item.submenu);
    }
  };
  walk(built.at(-1) ?? []);
  return all;
}

const item = (id: string) => items().find((i) => i.id === id);

const PLATFORMS = ['darwin', 'win32'] as const;

/** `run` as on `platform`: the menu asks process.platform as it is built. */
function on<T>(platform: (typeof PLATFORMS)[number], run: () => T): T {
  const was = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
  try {
    return run();
  } finally {
    if (was) Object.defineProperty(process, 'platform', was);
  }
}

describe('View › Audience and Stage (Session 50)', () => {
  it.each(PLATFORMS)(
    'are in Pro Mode’s View menu, ticked as they stand, each choosing its own switch (%s)',
    (platform) => {
      const { chosen } = on(platform, () => setUp('pro', { audience: false, stage: true }));
      const view = built.at(-1)?.find((m) => m.label === 'View')?.submenu;
      const ids = Array.isArray(view) ? view.map((i) => i.id) : [];
      expect(ids).toContain('screen-switch-audience');
      expect(ids).toContain('screen-switch-stage');
      expect(item('screen-switch-audience')).toMatchObject({
        label: 'Audience',
        type: 'checkbox',
        checked: false,
      });
      expect(item('screen-switch-stage')).toMatchObject({ label: 'Stage', type: 'checkbox', checked: true });
      const click = (id: string) => {
        const c = item(id)?.click as ((...args: unknown[]) => void) | undefined;
        c?.();
      };
      click('screen-switch-stage');
      click('screen-switch-audience');
      expect(chosen).toEqual(['stage', 'audience']);
    },
  );

  // Session 51 (S2-6): the View menu shows the keys. menu-keys.test.ts checks no other item answers them.
  it.each(PLATFORMS)(
    'show the keymap’s Mod+1 and Mod+2 (⌘1 and ⌘2, Ctrl+1 and Ctrl+2) without binding them; the page takes every press of them (%s)',
    (platform) => {
      on(platform, () => setUp('pro'));
      expect(item('screen-switch-audience')).toMatchObject({
        accelerator: 'CommandOrControl+1',
        registerAccelerator: false,
      });
      expect(item('screen-switch-stage')).toMatchObject({
        accelerator: 'CommandOrControl+2',
        registerAccelerator: false,
      });
      for (const [id, action] of [
        ['screen-switch-audience', 'toggleAudience'],
        ['screen-switch-stage', 'toggleStage'],
      ] as const) {
        const binding = KEYMAP.find((b) => b.action === action);
        // The keymap's own key, and still the page's: never left to the menu.
        expect(item(id)?.accelerator).toBe(toAccelerator(binding?.keys[0] ?? ''));
        expect(binding?.menuOnly).toBeUndefined();
        // The Mac's menu binds every key it shows, so the page takes every press of these first.
        expect(binding?.shownInMenu).toBe(true);
      }
    },
  );

  it.each(PLATFORMS)(
    'are not in Simple Mode’s menu, where they could only be turned on (its status bar does that) (%s)',
    (platform) => {
      on(platform, () => setUp('simple', { audience: false, stage: false }));
      expect(item('screen-switch-audience')).toBeUndefined();
      expect(item('screen-switch-stage')).toBeUndefined();
    },
  );
});

// Session 54 (E5): roles and PINs are gone, and their dialog with them; every other File item stays.
describe('File (Session 54, E5)', () => {
  it.each(PLATFORMS)('has no Roles and PINs…, and keeps the rest (%s)', (platform) => {
    on(platform, () => setUp('pro'));
    const file = built.at(-1)?.find((m) => m.label === 'File')?.submenu;
    const ids = Array.isArray(file) ? file.map((i) => i.id).filter(Boolean) : [];
    expect(ids).not.toContain('roles-and-pins');
    expect(items().filter((i) => /roles|PIN/iu.test(String(i.label)))).toEqual([]);
    expect(ids).toEqual(
      expect.arrayContaining([
        'import-from-link',
        'backup-library',
        'restore-library',
        'scheduled-backups',
        'drop-folder',
        'events-out',
        'use-as-node',
      ]),
    );
    // Never two separators side by side where the item was.
    const kinds = Array.isArray(file) ? file.map((i) => i.type ?? 'item') : [];
    expect(kinds.join(' ')).not.toContain('separator separator');
  });
});

describe('File › Opening… (Session 55, the opening as Drashti starts)', () => {
  it.each(PLATFORMS)(
    'is Pro Mode’s, and opens the window’s Opening; Simple Mode has none (%s)',
    (platform) => {
      const opened: boolean[] = [];
      on(platform, () => {
        const made = actions('pro');
        installMenu({ ...made.a, opening: () => opened.push(true) });
      });
      const opening = item('opening');
      expect(opening).toMatchObject({ label: 'Opening…' });
      (opening?.click as (() => void) | undefined)?.();
      expect(opened).toEqual([true]);
      on(platform, () => setUp('simple'));
      expect(item('opening')).toBeUndefined();
    },
  );
});

describe('File › Decks With Their Animations on This Computer (Session 54, C review)', () => {
  it.each(PLATFORMS)('is a tick that shows the setting and changes it (%s)', (platform) => {
    const toggled: boolean[] = [];
    on(platform, () => {
      const made = actions('pro');
      installMenu({
        ...made.a,
        deckAnimations: { on: platform === 'darwin', toggle: () => toggled.push(true) },
      });
    });
    const tick = item('deck-animations');
    expect(tick).toMatchObject({
      label: 'Decks With Their Animations on This Computer',
      type: 'checkbox',
      checked: platform === 'darwin',
    });
    (tick?.click as (() => void) | undefined)?.();
    expect(toggled).toEqual([true]);
  });
});

describe('File › Live Captions… (Session 55, Part 10)', () => {
  it.each(PLATFORMS)('opens the Live captions dialog, in Pro Mode only (%s)', (platform) => {
    const opened: string[] = [];
    on(platform, () => {
      const made = actions('pro');
      installMenu({ ...made.a, liveCaptions: () => opened.push('captions') });
    });
    const entry = item('live-captions');
    expect(entry).toMatchObject({ label: 'Live Captions…' });
    (entry?.click as (() => void) | undefined)?.();
    expect(opened).toEqual(['captions']);
    // Simple Mode has no File menu, so no Live Captions….
    on(platform, () => {
      const made = actions('simple');
      installMenu({ ...made.a, liveCaptions: () => opened.push('simple') });
    });
    expect(item('live-captions')).toBeUndefined();
  });
});

describe('File › Speaker’s Language (alpha.22)', () => {
  it.each(PLATFORMS)(
    'sets the language captions listen for, the chosen one ticked, beside Live Captions…, in Pro Mode only (%s)',
    (platform) => {
      const chosen: string[] = [];
      on(platform, () => {
        const made = actions('pro');
        installMenu({
          ...made.a,
          liveCaptions: nothing,
          speakerLanguage: { language: 'gu', choose: (language) => chosen.push(language) },
        });
      });
      const file = built.at(-1)?.find((m) => m.label === 'File')?.submenu;
      const ids = Array.isArray(file) ? file.map((i) => i.id) : [];
      expect(ids.indexOf('speaker-language')).toBe(ids.indexOf('live-captions') + 1);
      expect(item('speaker-language')).toMatchObject({ label: 'Speaker’s Language' });
      const choices = ['auto', 'gu', 'hi', 'sa', 'en'].map((id) => item(`speaker-language-${id}`));
      expect(choices.map((c) => c?.label)).toEqual([
        'As Heard (Gujarati, Hindi, Sanskrit or English)',
        'Gujarati',
        'Hindi',
        'Sanskrit',
        'English',
      ]);
      expect(choices.map((c) => c?.type)).toEqual(['radio', 'radio', 'radio', 'radio', 'radio']);
      expect(choices.map((c) => c?.checked)).toEqual([false, true, false, false, false]);
      (item('speaker-language-hi')?.click as (() => void) | undefined)?.();
      (item('speaker-language-auto')?.click as (() => void) | undefined)?.();
      expect(chosen).toEqual(['hi', 'auto']);
      // Simple Mode has no File menu; nor is it there where there are no live captions.
      on(platform, () => {
        const made = actions('simple');
        installMenu({
          ...made.a,
          liveCaptions: nothing,
          speakerLanguage: { language: 'gu', choose: nothing },
        });
      });
      expect(item('speaker-language')).toBeUndefined();
      on(platform, () => {
        installMenu({ ...actions('pro').a, speakerLanguage: null });
      });
      expect(item('speaker-language')).toBeUndefined();
    },
  );
});

describe('File › Caption Language (alpha.24, QA24-CAPLANG-2)', () => {
  it.each(PLATFORMS)(
    'sets "Captions in" under Speaker’s Language, the chosen one ticked, translations off where not offered, Pro Mode only (%s)',
    (platform) => {
      const chosen: string[] = [];
      const install = (offered: boolean, mode: 'pro' | 'simple' = 'pro') => {
        on(platform, () => {
          const made = actions(mode);
          installMenu({
            ...made.a,
            liveCaptions: nothing,
            speakerLanguage: { language: 'gu', choose: nothing },
            captionLanguage: { target: 'hi', offered, choose: (target) => chosen.push(target) },
          });
        });
      };
      install(true);
      const file = built.at(-1)?.find((m) => m.label === 'File')?.submenu;
      const ids = Array.isArray(file) ? file.map((i) => i.id) : [];
      expect(ids.indexOf('caption-language')).toBe(ids.indexOf('speaker-language') + 1);
      expect(item('caption-language')).toMatchObject({ label: 'Caption Language' });
      const choices = ['same', 'gu', 'hi', 'en'].map((id) => item(`caption-language-${id}`));
      expect(choices.map((c) => c?.label)).toEqual([
        'Same as the speaker',
        'Gujarati (trial)',
        'Hindi (trial)',
        'English (trial)',
      ]);
      expect(choices.map((c) => c?.type)).toEqual(['radio', 'radio', 'radio', 'radio']);
      expect(choices.map((c) => c?.checked)).toEqual([false, false, true, false]);
      expect(choices.map((c) => c?.enabled ?? true)).toEqual([true, true, true, true]);
      (item('caption-language-en')?.click as (() => void) | undefined)?.();
      (item('caption-language-same')?.click as (() => void) | undefined)?.();
      expect(chosen).toEqual(['en', 'same']);
      // Not offered on this computer (2f, no pack…): only the speaker's own words can be chosen.
      install(false);
      expect(['same', 'gu', 'hi', 'en'].map((id) => item(`caption-language-${id}`)?.enabled ?? true)).toEqual(
        [true, false, false, false],
      );
      // Simple Mode has no File menu; nor is it there where there are no live captions.
      install(true, 'simple');
      expect(item('caption-language')).toBeUndefined();
      on(platform, () => {
        installMenu({ ...actions('pro').a, captionLanguage: null });
      });
      expect(item('caption-language')).toBeUndefined();
    },
  );
});

describe('Help › Caption and Translation Models… (alpha.22, cap-pack)', () => {
  it.each(PLATFORMS)(
    'opens the models dialog, just above Check for Updates…, in Pro Mode only (%s)',
    (platform) => {
      const opened: string[] = [];
      on(platform, () => {
        const made = actions('pro');
        installMenu({ ...made.a, modelPacks: () => opened.push('models') });
      });
      const help = built.at(-1)?.find((m) => m.role === 'help')?.submenu;
      const ids = Array.isArray(help) ? help.map((i) => i.id) : [];
      expect(ids.indexOf('model-packs')).toBeGreaterThan(-1);
      expect(ids.indexOf('model-packs')).toBe(ids.indexOf('check-for-updates') - 1);
      const entry = item('model-packs');
      expect(entry).toMatchObject({ label: 'Caption and Translation Models…' });
      (entry?.click as (() => void) | undefined)?.();
      expect(opened).toEqual(['models']);
      // Simple Mode has none.
      on(platform, () => {
        const made = actions('simple');
        installMenu({ ...made.a, modelPacks: () => opened.push('simple') });
      });
      expect(item('model-packs')).toBeUndefined();
    },
  );
});

describe('the menu while not let in (Session 54, access by Gmail)', () => {
  it.each(PLATFORMS)(
    'has Quit and the editing keys only: no show, no library, no devtools (%s)',
    (platform) => {
      on(platform, () => {
        installLockedMenu();
      });
      const roles = items()
        .map((i) => i.role ?? i.label)
        .filter(Boolean);
      expect(roles).toEqual(platform === 'darwin' ? ['appMenu', 'editMenu'] : ['File', 'quit', 'editMenu']);
      expect(items().some((i) => i.click !== undefined)).toBe(false);
    },
  );
});

// Session 54 (E4): the owner's window onto the access list, on the owner's computer only.
describe('View › Access List… (Session 54, E4)', () => {
  it.each(PLATFORMS)(
    'is in Pro Mode’s View menu on the owner’s computer, and opens the Access List (%s)',
    (platform) => {
      let opened = 0;
      on(platform, () => {
        const made = actions('pro');
        installMenu({
          ...made.a,
          accessList: () => {
            opened++;
          },
        });
      });
      const view = built.at(-1)?.find((m) => m.label === 'View')?.submenu;
      const list = Array.isArray(view) ? view : [];
      expect(item('access-list')).toMatchObject({ label: 'Access List…' });
      const click = item('access-list')?.click as (() => void) | undefined;
      click?.();
      expect(opened).toBe(1);
      // After Appearance, with a separator between, never two side by side.
      const ids = list.map((i) => i.id ?? i.type ?? '');
      expect(ids.indexOf('access-list')).toBe(ids.indexOf('appearance') + 2);
      expect(list.map((i) => i.type ?? 'item').join(' ')).not.toContain('separator separator');
    },
  );

  it.each(PLATFORMS)('is nowhere on any other computer, nor in Simple Mode (%s)', (platform) => {
    on(platform, () => setUp('pro'));
    expect(item('access-list')).toBeUndefined();
    on(platform, () => {
      installMenu({ ...actions('pro').a, accessList: null });
    });
    expect(item('access-list')).toBeUndefined();
    on(platform, () => {
      installMenu({ ...actions('simple').a, accessList: () => undefined });
    });
    expect(item('access-list')).toBeUndefined();
  });
});

function setUp(mode: 'pro' | 'simple', on = { audience: true, stage: true }) {
  const made = actions(mode, on);
  installMenu(made.a);
  return made;
}

describe('View › Switch to Pro Mode with Simple access (Session 55, Part 19)', () => {
  it.each(PLATFORMS)(
    'is there in Simple Mode with Pro access, and gone with Simple access (%s)',
    (platform) => {
      on(platform, () => {
        installMenu(actions('simple').a);
      });
      // No "…": it asks nothing since Session 55, Part 18 (nothing typed: the owner's answer to question 12).
      expect(item('switch-mode')?.label).toBe('Switch to Pro Mode');
      on(platform, () => {
        installMenu({ ...actions('simple').a, simpleOnly: true });
      });
      expect(item('switch-mode')).toBeUndefined();
      expect(items().filter((i) => String(i.label).includes('Pro Mode'))).toEqual([]);
      // Pro Mode's own item (to Simple Mode) is never taken away.
      on(platform, () => {
        installMenu({ ...actions('pro').a, simpleOnly: true });
      });
      expect(item('switch-mode')?.label).toBe('Switch to Simple Mode');
    },
  );
});

// alpha.15 (the owner's words, 3 Nov 2026): Shastra is called Books wherever a person sees it, the menus too.
describe('Books (alpha.15): no menu says Shastra', () => {
  it.each(PLATFORMS)(
    'View › Show Books, Templates and Kirtan Details; no item of Pro Mode’s, Simple Mode’s, a node’s or the locked menu names Shastra (%s)',
    (platform) => {
      const words: string[] = [];
      const said = () =>
        items().flatMap((i) =>
          [i.label, i.sublabel, i.toolTip].filter((w): w is string => typeof w === 'string'),
        );
      on(platform, () => setUp('pro'));
      expect(item('show-extras')).toMatchObject({
        label: 'Show Books, Templates and Kirtan Details',
        type: 'checkbox',
      });
      words.push(...said());
      on(platform, () => setUp('simple'));
      words.push(...said());
      on(platform, () => {
        installNodeMenu({
          priority: null,
          saveDiagnostics: nothing,
          reportProblem: nothing,
          diagnostics: { runSelfTest: nothing, crashWindow: nothing, crashOutputs: nothing },
        });
      });
      words.push(...said());
      on(platform, () => {
        installLockedMenu();
      });
      words.push(...said());
      expect(words.length).toBeGreaterThan(30);
      expect(words.filter((w) => /shastra/iu.test(w))).toEqual([]);
    },
  );
});

describe('Tools (Session 60, x36: the owner’s "A, More tools + menu")', () => {
  it.each(PLATFORMS)(
    'is Pro Mode’s, between View and Window: the setup tools (Show a Stream Link… gone after alpha.25), a line, then Lower Thirds, MIDI and OSC, each opening its window, and after a line Ready? (alpha.27, its top-bar button gone); Simple Mode has none (%s)',
    (platform) => {
      const opened: string[] = [];
      on(platform, () => {
        const made = actions('pro');
        installMenu({ ...made.a, tools: (tool) => opened.push(tool) });
      });
      const bar = (built.at(-1) ?? []).map((m) => m.label ?? m.role ?? '');
      expect(bar.indexOf('Tools')).toBe(bar.indexOf('View') + 1);
      expect(bar[bar.indexOf('Tools') + 1]).toBe('Window');
      const tools = item('tools');
      const list = Array.isArray(tools?.submenu) ? tools.submenu : [];
      expect(list.map((i) => (i.type === 'separator' ? '—' : `${i.id ?? ''} ${i.label ?? ''}`))).toEqual([
        'tools-add-video-input Add a Video Input…',
        'tools-picture-in-picture Picture in Picture…',
        'tools-qr-code QR code…',
        '—',
        'tools-lower-thirds-studio Lower Thirds Studio…',
        'tools-midi MIDI Controller…',
        'tools-osc OSC Control…',
        '—',
        'tools-ready Ready? Check Before the Sabha…',
      ]);
      for (const entry of list) (entry.click as (() => void) | undefined)?.();
      expect(opened).toEqual([
        'add-video-input',
        'picture-in-picture',
        'qr-code',
        'lower-thirds-studio',
        'midi',
        'osc',
        'ready',
      ]);
      on(platform, () => {
        const made = actions('simple');
        installMenu({ ...made.a, tools: (tool) => opened.push(tool) });
      });
      expect(item('tools')).toBeUndefined();
      expect((built.at(-1) ?? []).some((m) => m.label === 'Tools')).toBe(false);
    },
  );
});

describe('Help › Drashti Manual… (x37, Session 60: the owner’s "A, new Manual")', () => {
  it.each(PLATFORMS)(
    'is the first item under Help in Pro Mode and in Simple Mode, before Guides…, and opens the manual (%s)',
    (platform) => {
      for (const mode of ['pro', 'simple'] as const) {
        let opened = 0;
        on(platform, () => {
          const made = actions(mode);
          installMenu({
            ...made.a,
            manual: () => {
              opened++;
            },
          });
        });
        const help = (built.at(-1) ?? []).find((m) => m.role === 'help')?.submenu;
        const list = Array.isArray(help) ? help : [];
        expect(list[0], `${mode}: the first under Help`).toMatchObject({
          id: 'manual',
          label: 'Drashti Manual…',
        });
        expect(list[1]?.id).toBe('guides');
        (item('manual')?.click as (() => void) | undefined)?.();
        expect(opened).toBe(1);
      }
    },
  );
});

describe('Help › Show Help (alpha.24, helpmenu: the status bar’s Help switch in the menu bar)', () => {
  it.each(PLATFORMS)(
    'is under Guides… in Pro Mode and in Simple Mode, ticked while Help is on, and chosen turns the switch (%s)',
    (platform) => {
      for (const mode of ['pro', 'simple'] as const)
        for (const shown of [false, true]) {
          let chosen = 0;
          on(platform, () => {
            installMenu({
              ...actions(mode).a,
              help: {
                on: shown,
                toggle: () => {
                  chosen++;
                },
              },
            });
          });
          const where = `${mode}, Help ${shown ? 'on' : 'off'}`;
          const help = (built.at(-1) ?? []).find((m) => m.role === 'help')?.submenu;
          const list = Array.isArray(help) ? help : [];
          expect(
            list.slice(0, 4).map((m) => m.id ?? m.type),
            where,
          ).toEqual(['manual', 'guides', 'help-switch', 'separator']);
          // No key of its own: the switch has none (Alt, Option on a Mac, only shows the keys while it is held).
          expect(item('help-switch'), where).toEqual({
            id: 'help-switch',
            label: 'Show Help',
            type: 'checkbox',
            checked: shown,
            click: expect.any(Function) as unknown,
          });
          (item('help-switch')?.click as (() => void) | undefined)?.();
          expect(chosen, where).toBe(1);
        }
    },
  );

  it('is left out where there is no switch to keep in step (left out of the actions, as on a node)', () => {
    on('darwin', () => setUp('pro'));
    expect(item('help-switch')).toBeUndefined();
    const help = (built.at(-1) ?? []).find((m) => m.role === 'help')?.submenu;
    const list = Array.isArray(help) ? help : [];
    expect(list.slice(0, 3).map((m) => m.id ?? m.type)).toEqual(['manual', 'guides', 'separator']);
  });
});

describe('Help › Keyboard Shortcuts… (Session 25; Simple Mode’s too, a25 item 3)', () => {
  it.each(PLATFORMS)(
    'opens the keys sheet in Pro Mode and in Simple Mode, after the manual and the guides, with no key of its own (%s)',
    (platform) => {
      for (const mode of ['pro', 'simple'] as const) {
        let opened = 0;
        on(platform, () => {
          installMenu({
            ...actions(mode).a,
            keyboardShortcuts: () => {
              opened++;
            },
          });
        });
        const help = (built.at(-1) ?? []).find((m) => m.role === 'help')?.submenu;
        const ids = (Array.isArray(help) ? help : []).map((m) => m.id ?? m.type);
        expect(ids.indexOf('keyboard-shortcuts'), mode).toBe(ids.indexOf('separator') + 1);
        // No accelerator: ? is the page's key, so the guards for fields and dialogs hold.
        expect(item('keyboard-shortcuts'), mode).toEqual({
          id: 'keyboard-shortcuts',
          label: 'Keyboard Shortcuts…',
          click: expect.any(Function) as unknown,
        });
        (item('keyboard-shortcuts')?.click as (() => void) | undefined)?.();
        expect(opened, mode).toBe(1);
      }
    },
  );
});

describe('Help › About Drashti (alpha.28, ui29 P13: its picture drawn in Blender)', () => {
  it.each(PLATFORMS)(
    'is last under Help in Pro Mode and in Simple Mode, after a line, and opens the About dialog (%s)',
    (platform) => {
      for (const mode of ['pro', 'simple'] as const) {
        let opened = 0;
        on(platform, () => {
          installMenu({
            ...actions(mode).a,
            about: () => {
              opened++;
            },
          });
        });
        const help = (built.at(-1) ?? []).find((m) => m.role === 'help')?.submenu;
        const list = Array.isArray(help) ? help : [];
        expect(
          list.slice(-2).map((m) => m.id ?? m.type),
          mode,
        ).toEqual(['separator', 'about']);
        expect(item('about'), mode).toEqual({
          id: 'about',
          label: 'About Drashti',
          click: expect.any(Function) as unknown,
        });
        (item('about')?.click as (() => void) | undefined)?.();
        expect(opened, mode).toBe(1);
      }
    },
  );

  it('is left out where there is no About dialog (left out of the actions)', () => {
    on('win32', () => {
      installMenu(actions('pro').a);
    });
    expect(item('about')).toBeUndefined();
  });

  it('on a Mac, the app menu’s About Drashti opens the same dialog, not Electron’s own panel, in both modes; the rest of the app menu is Electron’s (owner, 11 Dec 2026)', () => {
    for (const mode of ['pro', 'simple'] as const) {
      let opened = 0;
      on('darwin', () => {
        installMenu({
          ...actions(mode).a,
          about: () => {
            opened++;
          },
        });
      });
      const appMenu = (built.at(-1) ?? [])[0];
      expect(appMenu?.role, mode).toBe('appMenu');
      const list = Array.isArray(appMenu?.submenu) ? appMenu.submenu : [];
      // Electron's own app menu in its own order, its About taken by Drashti's.
      expect(
        list.map((m) => m.role ?? m.id ?? m.type),
        mode,
      ).toEqual([
        'app-about',
        'separator',
        'services',
        'separator',
        'hide',
        'hideOthers',
        'unhide',
        'separator',
        'quit',
      ]);
      expect(list[0], mode).toEqual({
        id: 'app-about',
        label: 'About Drashti',
        click: expect.any(Function) as unknown,
      });
      (list[0]?.click as (() => void) | undefined)?.();
      expect(opened, mode).toBe(1);
    }
  });

  it('on a Mac with no About dialog, the app menu is Electron’s own, as it was', () => {
    on('darwin', () => {
      installMenu(actions('pro').a);
    });
    expect((built.at(-1) ?? [])[0]).toEqual({ role: 'appMenu' });
  });

  it('on Windows there is no app menu, so no second About', () => {
    on('win32', () => {
      installMenu({ ...actions('pro').a, about: nothing });
    });
    expect(item('app-about')).toBeUndefined();
    expect(items().filter((i) => i.label === 'About Drashti')).toHaveLength(1);
  });
});

describe('Help › Save Diagnostics (alpha.21, logs for 100+ installs (c): the log of a chosen period)', () => {
  it.each(PLATFORMS)(
    'is a submenu in Pro Mode, Simple Mode and on a node: Today… (save-diagnostics, its old id), Yesterday…, The Last 7 Days…, then One Day with each earlier day kept, newest first, each saving its period (%s)',
    (platform) => {
      vi.useFakeTimers({ now: new Date(2026, 10, 23, 10), toFake: ['Date'] });
      try {
        const days = ['2026-11-23', '2026-11-22', '2026-11-20', '2026-11-19'];
        for (const where of ['pro', 'simple', 'node'] as const) {
          const saved: string[] = [];
          const save = (p: string) => {
            saved.push(p);
          };
          on(platform, () => {
            if (where === 'node')
              installNodeMenu({
                priority: null,
                saveDiagnostics: save,
                reportProblem: nothing,
                diagnostics: null,
                logDays: () => days,
              });
            else installMenu({ ...actions(where).a, saveDiagnostics: save, logDays: () => days });
          });
          const menu = item('save-diagnostics-menu');
          expect(menu, where).toMatchObject({ label: 'Save Diagnostics' });
          const list = Array.isArray(menu?.submenu) ? menu.submenu : [];
          expect(
            list.map((m) => `${m.id ?? ''} ${m.label ?? ''}`),
            where,
          ).toEqual([
            'save-diagnostics Today…',
            'save-diagnostics-yesterday Yesterday…',
            'save-diagnostics-last-7-days The Last 7 Days…',
            'save-diagnostics-day One Day',
          ]);
          const oneDay = item('save-diagnostics-day');
          const earlier = Array.isArray(oneDay?.submenu) ? oneDay.submenu : [];
          expect(earlier.map((m) => `${m.id ?? ''} ${m.label ?? ''}`)).toEqual([
            'save-diagnostics-2026-11-20 Fri 20 Nov…',
            'save-diagnostics-2026-11-19 Thu 19 Nov…',
          ]);
          for (const id of [
            'save-diagnostics',
            'save-diagnostics-yesterday',
            'save-diagnostics-last-7-days',
            'save-diagnostics-2026-11-19',
          ])
            (item(id)?.click as (() => void) | undefined)?.();
          expect(saved, where).toEqual(['today', 'yesterday', 'last-7-days', '2026-11-19']);
          // Just above it, as before: Report a Problem….
          const help = (built.at(-1) ?? []).find((m) => m.role === 'help')?.submenu;
          const helpList = Array.isArray(help) ? help : [];
          const at = helpList.findIndex((m) => m.id === 'save-diagnostics-menu');
          expect(helpList[at - 1]?.id, where).toBe('report-problem');
        }
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('with no earlier day kept, has no One Day', () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 23, 10), toFake: ['Date'] });
    try {
      on('darwin', () => {
        installMenu({ ...actions('pro').a, logDays: () => ['2026-11-23'] });
      });
      expect(item('save-diagnostics-day')).toBeUndefined();
      expect(item('save-diagnostics')).toMatchObject({ label: 'Today…' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Edit › Simple Mode Features… (alpha.22: the owner’s "in edit, saying that the features can be brought to simple mode")', () => {
  it.each(PLATFORMS)(
    'is Pro Mode’s, last in Edit, and opens the window’s Simple Mode Features; Simple Mode has none (%s)',
    (platform) => {
      const opened: boolean[] = [];
      on(platform, () => {
        installMenu({ ...actions('pro').a, simpleFeatures: () => opened.push(true) });
      });
      const edit = built.at(-1)?.find((m) => m.label === 'Edit')?.submenu;
      const ids = Array.isArray(edit) ? edit.map((i) => i.id ?? i.role ?? i.type) : [];
      expect(ids.slice(-2)).toEqual(['separator', 'simple-features']);
      const features = item('simple-features');
      expect(features).toMatchObject({ label: 'Simple Mode Features…' });
      (features?.click as (() => void) | undefined)?.();
      expect(opened).toEqual([true]);
      on(platform, () => {
        installMenu({ ...actions('simple').a, simpleFeatures: () => opened.push(true) });
      });
      expect(item('simple-features')).toBeUndefined();
      // Left out (a node, the lock screen): none.
      on(platform, () => setUp('pro'));
      expect(item('simple-features')).toBeUndefined();
    },
  );
});
