import { describe, expect, it } from 'vitest';
import {
  acceleratorFor,
  actionFor,
  fKeyFirstStep,
  fKeyHint,
  KEY_GROUPS,
  keyGroups,
  keyLabel,
  KEYMAP,
  keyMatches,
  keyText,
  latinKey,
  PAGE_KEYMAP,
  shortcutText,
  SIMPLE_IDLE,
  SIMPLE_KEYMAP,
  SHOW_F_KEYS,
  SINGLE_KEYS,
  quickKey,
  quickSlotFor,
  toAccelerator,
  withoutSingleKeys,
} from './keymap';

const press = (
  key: string,
  mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {},
) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe('keymap', () => {
  it('uses each key for at most one action', () => {
    const seen = new Map<string, string>();
    for (const b of KEYMAP) {
      for (const k of b.keys) {
        expect(seen.get(k.toUpperCase()), `${k} is bound twice`).toBeUndefined();
        seen.set(k.toUpperCase(), b.action);
      }
    }
  });

  it('moves with the arrow keys, space and page keys', () => {
    for (const key of ['ArrowRight', 'ArrowDown', ' ', 'PageDown'])
      expect(actionFor(press(key), 'darwin')).toBe('next');
    for (const key of ['ArrowLeft', 'ArrowUp', 'PageUp'])
      expect(actionFor(press(key), 'win32')).toBe('previous');
  });

  it('gives only Pro Mode the approved Mod+Enter Go binding, leaving Space as Next', () => {
    expect(KEYMAP.find((b) => b.action === 'goVideoCue')).toMatchObject({
      keys: ['Mod+Enter'],
      proOnly: true,
      label: 'Go cued video',
    });
    for (const [platform, mods] of [
      ['darwin', { metaKey: true }],
      ['win32', { ctrlKey: true }],
    ] as const) {
      expect(actionFor(press('Enter', mods), platform, PAGE_KEYMAP)).toBe('goVideoCue');
      expect(actionFor(press('Enter', mods), platform, SIMPLE_KEYMAP)).toBeNull();
      expect(actionFor(press(' '), platform)).toBe('next');
    }
  });

  it('folds the playlists in Pro Mode alone, with a key that no letter typed by itself has', () => {
    for (const [platform, mods] of [
      ['darwin', { metaKey: true, shiftKey: true }],
      ['win32', { ctrlKey: true, shiftKey: true }],
    ] as const) {
      expect(actionFor(press('L', mods), platform, PAGE_KEYMAP)).toBe('foldPlaylists');
      expect(actionFor(press('L', mods), platform, SIMPLE_KEYMAP)).toBeNull();
      expect(actionFor(press('l'), platform)).toBeNull();
    }
  });

  it('opens the tools’ whole panel in Pro Mode alone, with a key that no letter typed by itself has', () => {
    for (const [platform, mods] of [
      ['darwin', { metaKey: true, shiftKey: true }],
      ['win32', { ctrlKey: true, shiftKey: true }],
    ] as const) {
      expect(actionFor(press('T', mods), platform, PAGE_KEYMAP)).toBe('allTools');
      expect(actionFor(press('T', mods), platform, SIMPLE_KEYMAP)).toBeNull();
      expect(actionFor(press('t'), platform)).toBeNull();
    }
  });

  it('jumps playlist items with Shift and an arrow key', () => {
    expect(actionFor(press('ArrowRight', { shiftKey: true }), 'darwin')).toBe('nextItem');
    expect(actionFor(press('ArrowDown', { shiftKey: true }), 'win32')).toBe('nextItem');
    expect(actionFor(press('ArrowLeft', { shiftKey: true }), 'darwin')).toBe('previousItem');
    expect(actionFor(press('ArrowUp', { shiftKey: true }), 'win32')).toBe('previousItem');
    expect(shortcutText('nextItem', 'darwin')).toBe('⇧→');
    expect(shortcutText('previousItem', 'win32')).toBe('Shift+←');
  });

  it('puts the wallpaper up and takes it off with F12, the Logo’s key; L does nothing (Session 55)', () => {
    expect(actionFor(press('F12'), 'darwin')).toBe('toggleWallpaper');
    expect(actionFor(press('F12'), 'win32')).toBe('toggleWallpaper');
    expect(actionFor(press('l'), 'darwin')).toBeNull();
    expect(actionFor(press('L', { shiftKey: true }), 'win32')).toBeNull();
  });

  it('maps the clear keys and black-out', () => {
    expect(actionFor(press('F1'), 'darwin')).toBe('clearAll');
    expect(actionFor(press('F2'), 'darwin')).toBe('clearSlide');
    expect(actionFor(press('b'), 'win32')).toBe('toggleBlackout');
    expect(actionFor(press('B', { shiftKey: true }), 'win32')).toBe('toggleBlackout');
    expect(actionFor(press('.'), 'darwin')).toBe('toggleBlackout');
  });

  // Session 50: the keys the mandir's operators already press (their Presentation and Screens menus, seen 22 Oct
  // 2026). F5 and F6, and F7 and F8, changed places from Drashti's own; Mod+1 and Mod+2 turn the Audience and
  // Stage screens off and on. Session 55: F4 (props) and F8 (masks) went with them and do nothing; F12, the logo's,
  // is the Wallpaper's. After alpha.25: F7 (the ticker) went with announcements from phones and does nothing.
  it('uses the keys the operators already press', () => {
    const at = (key: string) => actionFor(press(key), 'win32');
    expect([at('F1'), at('F2'), at('F3'), at('F4')]).toEqual([
      'clearAll',
      'clearSlide',
      'clearBackground',
      null,
    ]);
    expect(at('F5')).toBe('clearAudio');
    expect(at('F6')).toBe('clearMessages');
    expect(at('F7')).toBeNull();
    expect(at('F8')).toBeNull();
    expect(at('F12')).toBe('toggleWallpaper');
    expect(actionFor(press('1', { metaKey: true }), 'darwin')).toBe('toggleAudience');
    expect(actionFor(press('2', { metaKey: true }), 'darwin')).toBe('toggleStage');
    expect(actionFor(press('1', { ctrlKey: true }), 'win32')).toBe('toggleAudience');
    expect(actionFor(press('2', { ctrlKey: true }), 'win32')).toBe('toggleStage');
    // Not asked: Alt+← and Alt+→ and Mod+0 stay free, and a plain 1 or 2 does nothing.
    expect(actionFor(press('ArrowLeft', { altKey: true }), 'win32')).toBeNull();
    expect(actionFor(press('ArrowRight', { altKey: true }), 'darwin')).toBeNull();
    expect(actionFor(press('0', { metaKey: true }), 'darwin')).toBeNull();
    expect(actionFor(press('1'), 'darwin')).toBeNull();
    expect(shortcutText('toggleAudience', 'darwin')).toBe('⌘1');
    expect(shortcutText('toggleStage', 'win32')).toBe('Ctrl+2');
    expect(shortcutText('toggleWallpaper', 'win32')).toBe('F12');
  });

  it('respects modifiers', () => {
    expect(actionFor(press('ArrowRight', { metaKey: true }), 'darwin')).toBeNull();
    expect(actionFor(press(' ', { shiftKey: true }), 'darwin')).toBeNull();
    expect(actionFor(press('b', { ctrlKey: true }), 'win32')).toBeNull();
    expect(actionFor(press('S', { metaKey: true, shiftKey: true }), 'darwin')).toBe('openScreens');
    expect(actionFor(press('S', { ctrlKey: true, shiftKey: true }), 'win32')).toBe('openScreens');
    expect(actionFor(press('S', { ctrlKey: true, shiftKey: true }), 'darwin')).toBeNull();
    expect(keyMatches(press('x'), 'X', 'darwin')).toBe(true);
  });

  // Shift+Cmd+Z is Redo's key on the Mac, never Mod+Z (Session 51: the menu-keys test, its gaps closed, found
  // Simple Mode's page taking Edit › Redo's key as Undo, Put it back). A letter with Cmd, Ctrl or Alt matches
  // only with Shift as its binding has it; a letter alone matches with Shift or without (Caps Lock, Shift held),
  // as a digit and "?" do (some keyboards need Shift to type them).
  it('matches a letter with Cmd, Ctrl or Alt only with Shift as its binding has it', () => {
    expect(actionFor(press('z', { metaKey: true, shiftKey: true }), 'darwin', SIMPLE_KEYMAP)).toBeNull();
    expect(actionFor(press('Z', { metaKey: true, shiftKey: true }), 'darwin', SIMPLE_KEYMAP)).toBeNull();
    expect(actionFor(press('z', { metaKey: true }), 'darwin', SIMPLE_KEYMAP)).toBe('undo');
    expect(actionFor(press('F', { ctrlKey: true, shiftKey: true }), 'win32')).toBeNull();
    expect(actionFor(press('f', { ctrlKey: true }), 'win32')).toBe('findInLibrary');
    // A binding with Shift still needs it.
    expect(actionFor(press('S', { metaKey: true, shiftKey: true }), 'darwin')).toBe('openScreens');
    expect(actionFor(press('s', { metaKey: true }), 'darwin')).toBeNull();
    // A letter alone, a digit with Cmd or Ctrl, and "?" match with Shift or without, as before.
    expect(actionFor(press('B', { shiftKey: true }), 'win32')).toBe('toggleBlackout');
    expect(actionFor(press('1', { metaKey: true, shiftKey: true }), 'darwin')).toBe('toggleAudience');
    expect(actionFor(press('2', { ctrlKey: true, shiftKey: true }), 'win32')).toBe('toggleStage');
    expect(actionFor(press('?', { shiftKey: true }), 'darwin')).toBe('showKeys');
  });

  it('ignores keys that are not bound', () => {
    expect(actionFor(press('q'), 'darwin')).toBeNull();
    expect(actionFor(press('Enter'), 'darwin')).toBeNull();
  });

  it('describes shortcuts for people', () => {
    expect(shortcutText('next', 'darwin')).toBe('→');
    expect(shortcutText('clearSlide', 'win32')).toBe('F2');
    expect(shortcutText('toggleBlackout', 'darwin')).toBe('B');
    expect(shortcutText('openScreens', 'darwin')).toBe('⇧⌘S');
    expect(shortcutText('openScreens', 'win32')).toBe('Ctrl+Shift+S');
  });

  it('has an uncover shortcut that also works outside the app', () => {
    const b = KEYMAP.find((x) => x.action === 'uncoverControls');
    expect(b?.global).toBe(true);
    expect(actionFor(press('u', { metaKey: true, shiftKey: true }), 'darwin')).toBe('uncoverControls');
    expect(actionFor(press('U', { ctrlKey: true, shiftKey: true }), 'win32')).toBe('uncoverControls');
    expect(acceleratorFor('uncoverControls')).toBe('CommandOrControl+Shift+U');
  });

  it('turns bindings into Electron accelerators', () => {
    expect(toAccelerator('Mod+Shift+S')).toBe('CommandOrControl+Shift+S');
    expect(toAccelerator('F2')).toBe('F2');
    expect(acceleratorFor('next')).toBe('ArrowRight');
  });

  // The keys sheet (Help > Keyboard Shortcuts…, Session 25) is built from KEYMAP, grouped by what the
  // operator is doing: every action once, so it can never drift from the keys.
  it('puts every action in the keys sheet, once, and nothing that is not a key', () => {
    const listed = KEY_GROUPS.flatMap((g) => g.actions);
    expect([...listed].sort()).toEqual(KEYMAP.map((b) => b.action).sort());
    expect(new Set(listed).size).toBe(listed.length);
    for (const g of KEY_GROUPS) expect(g.actions.length).toBeGreaterThan(0);
  });

  // Simple Mode's keys sheet (a25 item 3, in alpha.24 by the owner's 48-item list): only the keys that act there, in the
  // same groups and order as Pro Mode's sheet. Not Screens, Search, the quick bar or a list's keys (Simple Mode changes no
  // screen setup and no library: operator/actions.ts lets them go); Audience and Stage said as Simple Mode does them.
  it('gives each mode’s keys sheet its own keys: Pro Mode every key, Simple Mode the keys that act there', () => {
    expect(keyGroups(false)).toBe(KEY_GROUPS);
    const simple = keyGroups(true);
    const listed = simple.flatMap((g) => g.actions);
    const acting = SIMPLE_KEYMAP.map((b) => b.action).filter((a) => !SIMPLE_IDLE.includes(a));
    expect([...listed].sort()).toEqual([...acting].sort());
    expect(new Set(listed).size).toBe(listed.length);
    for (const g of simple) expect(g.actions.length, g.title).toBeGreaterThan(0);
    // In Pro Mode's order, group by group.
    const proOrder = KEY_GROUPS.flatMap((g) => g.actions);
    expect(listed).toEqual(proOrder.filter((a) => listed.includes(a)));
    for (const a of [
      'next',
      'previous',
      'clearAll',
      'toggleBlackout',
      'toggleWallpaper',
      'oops',
      'undo',
      'showKeys',
    ])
      expect(listed, a).toContain(a);
    for (const a of [
      'openScreens',
      'findInLibrary',
      'quickBar',
      'removeSelected',
      'moveItemUp',
      'moveItemDown',
    ])
      expect(listed, a).not.toContain(a);
    // Simple Mode turns Audience and Stage on, never off.
    const named = (action: string, simpleMode: boolean) => {
      const binding = KEYMAP.find((b) => b.action === action);
      return binding ? keyLabel(binding, simpleMode) : '';
    };
    expect(named('toggleAudience', false)).toBe('Audience on or off');
    expect(named('toggleAudience', true)).toBe('Audience on');
    expect(named('toggleStage', true)).toBe('Stage on');
    expect(named('next', true)).toBe('Next slide');
  });

  it('writes each key as the computer shows it', () => {
    expect(keyText('Mod+F', 'darwin')).toBe('⌘F');
    expect(keyText('Mod+F', 'win32')).toBe('Ctrl+F');
    expect(keyText('Alt+ArrowUp', 'darwin')).toBe('⌥↑');
    expect(keyText('Alt+ArrowUp', 'win32')).toBe('Alt+↑');
    expect(keyText('PageDown', 'win32')).toBe('Page Down');
    expect(keyText('?', 'darwin')).toBe('?');
    expect(actionFor(press('?', { shiftKey: true }), 'darwin')).toBe('showKeys');
  });

  // The owner's "shortcuts should be adaptable to mac, mac intel, and windows" (alpha.24): a Mac writes its modifiers
  // in Apple's order, Control, Option, Shift, Command (⌃⌥⇧⌘), as its own menus draw the same keys (Window › Uncover
  // the Controls is ⇧⌘U there), on Apple silicon and Intel alike (both darwin); Windows keeps Ctrl, Alt, Shift.
  // "Ctrl" in a binding is the Control key itself on both (a Mac's menus' full screen, ⌃⌘F), never Cmd.
  it('writes a Mac’s modifiers in Apple’s order, ⌃⌥⇧⌘, and Windows’ as Ctrl, Alt, Shift', () => {
    expect(keyText('Mod+Shift+S', 'darwin')).toBe('⇧⌘S');
    expect(keyText('Mod+Shift+U', 'darwin')).toBe('⇧⌘U');
    expect(keyText('Mod+Shift+U', 'win32')).toBe('Ctrl+Shift+U');
    expect(keyText('Alt+Shift+ArrowUp', 'darwin')).toBe('⌥⇧↑');
    expect(keyText('Alt+Shift+ArrowUp', 'win32')).toBe('Alt+Shift+↑');
    expect(keyText('Mod+Alt+Shift+V', 'darwin')).toBe('⌥⇧⌘V');
    expect(keyText('Mod+Alt+Shift+V', 'win32')).toBe('Ctrl+Alt+Shift+V');
    expect(keyText('Ctrl+Mod+F', 'darwin')).toBe('⌃⌘F');
    expect(keyText('Ctrl+Y', 'win32')).toBe('Ctrl+Y');
    expect(keyText('Ctrl+Y', 'darwin')).toBe('⌃Y');
    // One key, one way on a Mac: what the menu draws for an accelerator is what the window writes.
    expect(shortcutText('uncoverControls', 'darwin')).toBe('⇧⌘U');
    expect(shortcutText('toggleAudience', 'darwin')).toBe('⌘1');
    expect(shortcutText('quickBar', 'darwin')).toBe('⌥1');
  });

  // WCAG 2.1.4 (Session 37): a key of one character with no Cmd, Ctrl or Alt acts on its own, so they can
  // be turned off. A new one must be added here on purpose: the switch names them.
  it('knows its single-letter keys: B, . and ?, and only those (L went with the Logo, Session 55)', () => {
    expect(SINGLE_KEYS).toEqual(['B', '.', '?']);
  });

  it('without its single-letter keys, B, . and ? do nothing, in Pro and Simple Mode, and every other key works', () => {
    for (const [keymap, platform] of [
      [withoutSingleKeys(PAGE_KEYMAP), 'darwin'],
      [withoutSingleKeys(SIMPLE_KEYMAP), 'win32'],
    ] as const) {
      expect(actionFor(press('b'), platform, keymap)).toBeNull();
      expect(actionFor(press('B', { shiftKey: true }), platform, keymap)).toBeNull();
      expect(actionFor(press('.'), platform, keymap)).toBeNull();
      expect(actionFor(press('l'), platform, keymap)).toBeNull();
      expect(actionFor(press('?', { shiftKey: true }), platform, keymap)).toBeNull();
      expect(actionFor(press('ArrowRight'), platform, keymap)).toBe('next');
      expect(actionFor(press('PageUp'), platform, keymap)).toBe('previous');
      expect(actionFor(press(' '), platform, keymap)).toBe('next');
      expect(actionFor(press('F1'), platform, keymap)).toBe('clearAll');
      // The Wallpaper keeps F12 (Session 55, the Logo's since Session 50): a named key, never acted on by a word said.
      expect(actionFor(press('F12'), platform, keymap)).toBe('toggleWallpaper');
      expect(actionFor(press('Escape'), platform, keymap)).toBe('stopRepeat');
    }
    // Keys with Cmd or Ctrl stay: they never act by a word said or a key brushed.
    const pro = withoutSingleKeys(PAGE_KEYMAP);
    expect(actionFor(press('f', { metaKey: true }), 'darwin', pro)).toBe('findInLibrary');
    expect(actionFor(press('U', { ctrlKey: true, shiftKey: true }), 'win32', pro)).toBe('uncoverControls');
    // What the window shows beside a button follows: no key for Black-out or the list of keys, and F12 for the
    // Wallpaper.
    const all = withoutSingleKeys(KEYMAP);
    expect(shortcutText('toggleBlackout', 'darwin', all)).toBe('');
    expect(shortcutText('toggleWallpaper', 'win32', all)).toBe('F12');
    expect(shortcutText('showKeys', 'darwin', all)).toBe('');
    expect(shortcutText('next', 'darwin', all)).toBe('→');
    expect(shortcutText('clearAll', 'win32', all)).toBe('F1');
  });

  it('leaves a keymap without single-letter keys as it was, binding for binding', () => {
    const library = KEYMAP.filter((b) => b.scope === 'library');
    expect(withoutSingleKeys(library)).toEqual(library);
    // Every binding with a key left is as it was (Session 55: the Wallpaper has F12 alone, no single-letter key).
    for (const b of withoutSingleKeys(KEYMAP)) expect(KEYMAP).toContain(b);
    expect(withoutSingleKeys(KEYMAP).map((b) => b.action)).toEqual(
      KEYMAP.filter((b) => !['toggleBlackout', 'showKeys'].includes(b.action)).map((b) => b.action),
    );
  });

  // The quick bar (Session 55, Part 8): Alt+1 to Alt+8, Option+1 to Option+8 on a Mac, matched by the key's place on the
  // keyboard, since a Mac's Option+1 types "¡" (and a French keyboard's 1 is "&").
  it('puts the quick bar’s pins up with Alt+1 to Alt+8, by the key’s place, in Pro Mode only', () => {
    for (let n = 1; n <= 8; n++) {
      const code = `Digit${String(n)}`;
      // Windows: Alt+1 types nothing, the key says 1.
      const win = { ...press(String(n), { altKey: true }), code };
      expect(actionFor(win, 'win32', PAGE_KEYMAP), code).toBe('quickBar');
      expect(quickSlotFor(win), code).toBe(n - 1);
      // A Mac: Option+1 says "¡", Option+2 "™"…; its place on the keyboard is the digit's.
      const mac = { ...press('¡', { altKey: true }), code };
      expect(actionFor(mac, 'darwin', PAGE_KEYMAP), code).toBe('quickBar');
      expect(quickSlotFor(mac), code).toBe(n - 1);
      expect(keyText(quickKey(n - 1), 'darwin')).toBe(`⌥${String(n)}`);
      expect(keyText(quickKey(n - 1), 'win32')).toBe(`Alt+${String(n)}`);
    }
    // The digits alone, with Cmd or Ctrl (Audience and Stage), and Alt+9 or Alt+0 are not the quick bar's.
    expect(actionFor({ ...press('1'), code: 'Digit1' }, 'win32', PAGE_KEYMAP)).toBeNull();
    expect(actionFor({ ...press('1', { metaKey: true }), code: 'Digit1' }, 'darwin', PAGE_KEYMAP)).toBe(
      'toggleAudience',
    );
    expect(actionFor({ ...press('9', { altKey: true }), code: 'Digit9' }, 'win32', PAGE_KEYMAP)).toBeNull();
    expect(actionFor({ ...press('º', { altKey: true }), code: 'Digit0' }, 'darwin', PAGE_KEYMAP)).toBeNull();
    // Shift with it is another key (a Mac's Shift+Option+1 is "⁄").
    expect(
      actionFor({ ...press('⁄', { altKey: true, shiftKey: true }), code: 'Digit1' }, 'darwin', PAGE_KEYMAP),
    ).toBeNull();
    // Simple Mode has no quick bar: none of its keys.
    expect(SIMPLE_KEYMAP.some((b) => b.action === 'quickBar')).toBe(false);
    expect(KEYMAP.find((b) => b.action === 'quickBar')?.keys).toEqual([
      'Alt+1',
      'Alt+2',
      'Alt+3',
      'Alt+4',
      'Alt+5',
      'Alt+6',
      'Alt+7',
      'Alt+8',
    ]);
  });
});

// A Gujarati or Hindi keyboard layout (alpha.24, keyplat R6): its letters type Gujarati or Devanagari, so the B key says
// "વ", not "B". The keymap's letters, digits and "." then answer the key's place on the keyboard (`code`), as the quick
// bar's digits always have: only for a letter of another script, so every Latin layout (QWERTY, AZERTY, QWERTZ,
// Dvorak) is as it was, letter for letter, and Option on a Mac still types its own letters without acting.
describe('the keys with a keyboard layout of another script (Gujarati, Hindi)', () => {
  const at = (key: string, code: string, mods: Parameters<typeof press>[1] = {}) => ({
    ...press(key, mods),
    code,
  });

  it('answers the key’s place: B is Black-out, and Cmd or Ctrl with F, 1 and 2, on a Mac and on Windows', () => {
    for (const platform of ['darwin', 'win32'] as const) {
      const mod = platform === 'darwin' ? { metaKey: true } : { ctrlKey: true };
      // Gujarati and Devanagari letters on the B key, Shift or not (Caps Lock), and "." as the full stop key's.
      expect(actionFor(at('વ', 'KeyB'), platform), platform).toBe('toggleBlackout');
      expect(actionFor(at('ब', 'KeyB', { shiftKey: true }), platform), platform).toBe('toggleBlackout');
      expect(actionFor(at('।', 'Period'), platform), platform).toBe('toggleBlackout');
      expect(actionFor(at('િ', 'KeyF', mod), platform), platform).toBe('findInLibrary');
      expect(actionFor(at('૧', 'Digit1', mod), platform), platform).toBe('toggleAudience');
      expect(actionFor(at('२', 'Digit2', mod), platform), platform).toBe('toggleStage');
      expect(actionFor(at('મ', 'KeyS', { ...mod, shiftKey: true }), platform), platform).toBe('openScreens');
      expect(actionFor(at('ુ', 'KeyZ', mod), platform, SIMPLE_KEYMAP), platform).toBe('undo');
    }
  });

  it('acts only where the Latin key acts: the same modifiers, and a letter the keymap has', () => {
    // A key with no binding of its own stays unbound.
    expect(actionFor(at('ૌ', 'KeyQ'), 'win32')).toBeNull();
    expect(actionFor(at('ृ', 'BracketLeft'), 'win32')).toBeNull();
    // Shift as the binding has it: Cmd+Shift+F is not Cmd+F, Cmd+M (no Shift) is not Screens.
    expect(actionFor(at('િ', 'KeyF', { metaKey: true, shiftKey: true }), 'darwin')).toBeNull();
    expect(actionFor(at('મ', 'KeyS', { metaKey: true }), 'darwin')).toBeNull();
    // Black-out's B with Cmd or Ctrl is not Black-out; Cmd+1 on Windows is not Ctrl+1.
    expect(actionFor(at('વ', 'KeyB', { ctrlKey: true }), 'win32')).toBeNull();
    expect(actionFor(at('૧', 'Digit1', { metaKey: true }), 'win32')).toBeNull();
    // A digit alone is not Audience, and a press without its place (the main process's) is as before.
    expect(actionFor(at('૧', 'Digit1'), 'win32')).toBeNull();
    expect(actionFor(press('વ'), 'win32')).toBeNull();
  });

  it('leaves every Latin layout and a Mac’s Option letters as they were', () => {
    // Dvorak: the key in B's place types X, and X is nothing; its own B is Black-out wherever it is.
    expect(actionFor(at('x', 'KeyB'), 'win32')).toBeNull();
    expect(actionFor(at('b', 'KeyN'), 'win32')).toBe('toggleBlackout');
    // AZERTY: Ctrl with the key that types "é" (the 2's place) stays nothing; QWERTZ's Z (Y's place) is still Z.
    expect(actionFor(at('é', 'Digit2', { ctrlKey: true }), 'win32')).toBeNull();
    expect(actionFor(at('z', 'KeyY', { ctrlKey: true }), 'win32', SIMPLE_KEYMAP)).toBe('undo');
    // A Mac's Option+B types "∫" and Option+F "ƒ": never Black-out or Search.
    expect(actionFor(at('∫', 'KeyB', { altKey: true }), 'darwin')).toBeNull();
    expect(actionFor(at('ƒ', 'KeyF', { altKey: true, metaKey: true }), 'darwin')).toBeNull();
  });
});

// The windows' own keys outside the keymap (alpha.24, hunt S3-3: the slide editor's Save, Find, Undo and Redo, the
// Access List's Find) read a press through the same key: another script's letter, digit or stop as the Latin one in its
// place on the keyboard, and nothing else changed.
describe('latinKey: the key a press names, as the keymap reads it', () => {
  it('names another script’s letter, mark, digit or stop by its place on the keyboard', () => {
    expect(latinKey({ key: 'સ', code: 'KeyS' })).toBe('S');
    expect(latinKey({ key: 'ફ', code: 'KeyF' })).toBe('F');
    expect(latinKey({ key: 'ॆ', code: 'KeyZ' })).toBe('Z');
    expect(latinKey({ key: 'य', code: 'KeyY' })).toBe('Y');
    expect(latinKey({ key: '૦', code: 'Digit0' })).toBe('0');
    expect(latinKey({ key: '।', code: 'Period' })).toBe('.');
  });

  it('leaves a Latin letter (accented or not), a symbol, a named key, a key with no letter’s place and a press without its place as they are', () => {
    for (const [key, code] of [
      ['s', 'KeyS'],
      ['S', 'KeyS'],
      ['z', 'KeyY'],
      ['é', 'Digit2'],
      ['ß', 'Minus'],
      ['ẞ', 'Minus'],
      ['∫', 'KeyB'],
      ['ƒ', 'KeyF'],
      ['Enter', 'Enter'],
      ['ृ', 'BracketLeft'],
    ] as const)
      expect(latinKey({ key, code }), `${key} at ${code}`).toBe(key);
    expect(latinKey({ key: 'સ' })).toBe('સ');
  });
});

// The show's F-keys on this computer's keyboard (alpha.24, keyplat R4): a Mac's top row, Apple silicon or Intel, is the
// brightness and the sound unless fn is held, and a Touch Bar has no F-keys; a Windows laptop may need Fn or Fn Lock.
// The keys sheet says it in this computer's words; Simple Mode, which has no keys sheet, says it once, on a Mac.
describe('what the F-keys need on this computer', () => {
  it('says on a Mac: fn, the standard function keys setting, and the Touch Bar’s Function Keys', () => {
    const mac = fKeyHint('darwin');
    for (const words of [
      'fn',
      'Use F1, F2, etc. keys as standard function keys',
      'Function Keys',
      'Touch Bar',
    ])
      expect(mac, words).toContain(words);
    expect(mac).not.toMatch(/Ctrl|Fn Lock|Windows/u);
  });

  it('says on Windows: Fn, or Fn Lock, and nothing of a Mac’s', () => {
    const win = fKeyHint('win32');
    expect(win).toContain('Fn Lock');
    expect(win).not.toMatch(/⌘|Touch Bar|System Settings|\bfn\b/u);
  });

  it('gives Simple Mode’s first steps a sentence for a Mac only', () => {
    expect(fKeyFirstStep('darwin')).toMatch(/\bfn\b/u);
    expect(fKeyFirstStep('darwin')).toContain('F1');
    expect(fKeyFirstStep('win32')).toBeNull();
  });
});

describe('the show’s F-keys from the slide editor’s window (Session 55, Part 17a)', () => {
  it('are the clears, Oops and the Wallpaper: keys that never type a letter', () => {
    expect([...SHOW_F_KEYS].sort()).toEqual(['F1', 'F12', 'F2', 'F3', 'F5', 'F6', 'F9']);
    for (const key of SHOW_F_KEYS) {
      const action = actionFor(press(key), 'darwin', KEYMAP);
      expect(action, key).not.toBeNull();
      expect([
        'clearAll',
        'clearSlide',
        'clearBackground',
        'clearAudio',
        'clearMessages',
        'oops',
        'toggleWallpaper',
      ]).toContain(action);
    }
  });
});
