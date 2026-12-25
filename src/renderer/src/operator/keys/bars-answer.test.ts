import { describe, expect, it } from 'vitest';
import { MENU_DANGER, MENU_ENTRY, MENU_OPEN, MENU_SEPARATOR, menuBelow } from '../../ui/dialogs/Menu';
import { SWITCH_SIZE, SWITCH_STILL } from '../top-bar/ScreenSwitches';
import { BADGE_IN_ROOM } from '../notices/StatusLine';

/*
 * The top bar, the status bar and the menus in the alpha.28 UI pass (P1): the sources' half of the area audit's defects
 * (the status bar's parts in their own homes since alpha.28.1: the owner's "also remove this line from bottom")
 * (reports/ui29/audit/topbar.md). Read as written: unit tests run without a page. The CSS (every Layout's bars,
 * operator/top-bar/layout-topbar.css, and the status bar's rooms) is tests/rules/look/top-bar-and-tools/layout-topbar.test.ts's, as a renderer test is
 * handed no CSS; the pictures are the e2e specs' (top-bar-still, status-bar-review, bar-looks, menus).
 */

const raw = import.meta.glob<string>(
  [
    '../notices/StatusBar.tsx',
    '../notices/StatusLine.tsx',
    '../top-bar/Header.tsx',
    '../../help/HelpSwitch.tsx',
    '../../sound/SoundLevels.tsx',
    '../../access/AccessOfflineNotice.tsx',
    '../../osc/OscControl.tsx',
    '../../network/NetworkBadge.tsx',
    '../../simple/SimpleApp.tsx',
    '../../ui/dialogs/Menu.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
);
const file = (name: string): string => {
  const hit = Object.entries(raw).find(([path]) => path.endsWith(name));
  if (!hit) throw new Error(`not read: ${name}`);
  return hit[1];
};

describe('the bars’ own controls answer the pointer and a press (audit topbar S4, S5, T5, T6)', () => {
  it('every raw control the status bar had, in its home since alpha.28.1, and the header’s OSC and Simple Mode network badges, carry the hook', () => {
    const bar = file('StatusBar.tsx');
    // The calendar (the left column's and the Sabha flow's) and a node's warning (with the notices).
    for (const id of ['today-calendar', 'node-warning']) expect(bar, id).toContain(id);
    expect(bar.match(/data-bar-answer=/gu)?.length).toBe(2);
    // Sound, on LIVE's Audio row.
    const sound = file('SoundLevels.tsx');
    expect(sound).toContain("data-testid={missing ? 'sound-warning' : 'sound-status'}");
    expect(sound.match(/data-bar-answer=/gu)?.length).toBe(1);
    expect(sound).toContain("data-bar-answer={missing ? 'warning' : 'quiet'}");
    expect(file('StatusLine.tsx')).toMatch(/data-bar-answer=\{tone === 'muted' \? 'quiet' : tone\}/u);
    expect(file('HelpSwitch.tsx')).toMatch(/data-bar-answer="quiet"/u);
    expect(file('OscControl.tsx')).toMatch(/data-bar-answer=\{listening \? 'badge' : 'badge-warning'\}/u);
    expect(file('NetworkBadge.tsx')).toMatch(/data-bar-answer=\{failed \? 'badge-warning' : 'badge'\}/u);
    // Picture in Picture's room carries the hook header-arrangement.css and top-bar-fold.ts key on.
    expect(file('Header.tsx')).toMatch(/data-top-pip=""/u);
  });
});

describe('the area audit’s defects (reports/ui29/audit/topbar.md)', () => {
  it('T1: Audience and Stage say their words at the group’s 14 px; T2: LIVE and Off as tall as the states beside them', () => {
    expect(SWITCH_SIZE.split(' ')).toContain('text-sm!');
    expect(BADGE_IN_ROOM.split(' ')).toContain('leading-5!');
  });

  it('item 1: no press shade reaches Audience or Stage (a box-shadow, which SWITCH_STILL did not block)', () => {
    expect(SWITCH_STILL.split(' ')).toContain('active:shadow-none!');
  });

  it('S3: no system tooltip (title) in the status bar or on the header’s states: the window’s own Tooltip says it', () => {
    for (const name of [
      'StatusBar.tsx',
      'StatusLine.tsx',
      'NetworkBadge.tsx',
      'HelpSwitch.tsx',
      'SoundLevels.tsx',
      'AccessOfflineNotice.tsx',
    ])
      expect(file(name), name).not.toMatch(/\stitle=/u);
    const simple = file('SimpleApp.tsx');
    const access = simple.indexOf('data-testid="simple-access"');
    expect(simple.slice(access - 400, access + 200)).not.toMatch(/^\s*title=/mu);
  });

  it('S3: the screens’ warning, cut with “…” in a narrow bar, whole in its tooltip; what it opens still its description', () => {
    const bar = file('StatusBar.tsx');
    const warning = bar.slice(bar.indexOf('function NodeWarnings'), bar.indexOf('function StatusCards('));
    expect(warning.length).toBeGreaterThan(0);
    expect(warning).toContain('<Tooltip content={`${words} · Open the screens dashboard`} describes={false}');
    expect(warning).toContain('aria-description="Open the screens dashboard"');
    expect(warning).toContain('<span className="truncate">{words}</span>');
  });

  it('S2 and S8: the bar’s ? room inside Help’s own wrapper, 4 px on; the ? on the type scale', () => {
    const help = file('HelpSwitch.tsx');
    expect(help).toMatch(/<span className="flex shrink-0 items-center gap-1">\s*<Tooltip/u);
    expect(help).not.toContain('text-[10px]');
    expect(help).toMatch(/text-2xs leading-none/u);
  });

  it('T1’s cost, the art director’s condition: only દૃષ્ટિ goes where the bar is short; "Drashti", the way back to Today, stays at every width', () => {
    for (const name of ['Header.tsx', 'SimpleApp.tsx']) {
      const source = file(name);
      expect(source, name).toMatch(/<GujaratiName className=\{wordmarkClass\((?:crowded|false)\)\} \/>/u);
      expect(source.match(/wordmarkClass\(/gu)?.length, name).toBe(1);
      const h1 = /<h1 className="([^"]*)"/u.exec(source)?.[1] ?? '';
      expect(h1, name).toBe('shrink-0 font-display text-base font-bold tracking-wide');
    }
  });

  it('T7 and T8: Simple Mode’s access line in the header’s measured muted words, and its name with the Gujarati one', () => {
    const simple = file('SimpleApp.tsx');
    expect(simple).toMatch(/text-on-header-muted" data-testid="simple-access"/u);
    expect(simple).not.toContain('text-on-header/80');
    expect(simple).toMatch(/<GujaratiName className=\{wordmarkClass\(false\)\} \/>/u);
  });
});

const MENU_SOURCE = file('Menu.tsx');

describe('every right-click, Shift+F10 and button menu (ui/dialogs/Menu.tsx; audit topbar M2–M6)', () => {
  it('M2: lights only an entry that can be chosen; M4: a danger entry in the danger pair; both in the Layout’s fills', () => {
    const entry = MENU_ENTRY.split(' ');
    expect(entry.some((c) => c.startsWith('hover:'))).toBe(false);
    expect(entry.some((c) => c.startsWith('enabled:hover:bg-'))).toBe(true);
    expect(MENU_ENTRY).toContain('--d-hover-strong');
    expect(MENU_DANGER.split(' ')).toEqual(
      expect.arrayContaining([
        'enabled:hover:bg-danger-bg',
        'enabled:hover:text-danger-fg',
        'focus-visible:bg-danger-bg',
      ]),
    );
    // A danger entry in its own pair alone, never a Layout's fill: danger words on --d-hover fall under 4.5:1 (P0's
    // layout-contrast: Dev Diwali 4.28, Teak 4.41), so the two never stack.
    expect(MENU_DANGER).not.toContain('--d-');
    expect(MENU_DANGER).not.toContain('panel');
    expect(MENU_SOURCE).toContain('entry.danger ? MENU_DANGER : MENU_ENTRY');
    expect(MENU_SEPARATOR.split(' ')).toContain('bg-line');
  });

  it('M5: the opener drawn as open while its menu is', () => {
    expect(MENU_OPEN).toMatch(/^aria-expanded:bg-/u);
  });

  it('M6: a menu from the keyboard sits 4 px below its row, as a button’s does', () => {
    const el = { getBoundingClientRect: () => ({ left: 10, bottom: 100 }) } as unknown as Element;
    expect(menuBelow(el)).toEqual({ x: 18, y: 104 });
  });
});
