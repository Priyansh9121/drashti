import { describe, expect, it } from 'vitest';
import { MENU_DANGER, MENU_ENTRY, MENU_OPEN, MENU_SEPARATOR, menuBelow } from '../ui/Menu';
import { SWITCH_SIZE, SWITCH_STILL } from './ScreenSwitches';
import { BADGE_IN_ROOM } from './StatusLine';

/*
 * The top bar, the status bar and the menus in the alpha.28 UI pass (P1): every Layout's bars (operator/layout-topbar.css)
 * and the area audit's defects (reports/ui29/audit/topbar.md). Read as written: unit tests run without a page, and the
 * pictures are the e2e specs' (top-bar-still, status-bar-review, bar-looks, menus).
 */

const raw = import.meta.glob<string>(
  [
    './layout-topbar.css',
    './status-bar.css',
    './StatusBar.tsx',
    './StatusLine.tsx',
    './Header.tsx',
    '../help/HelpSwitch.tsx',
    '../osc/OscControl.tsx',
    '../network/NetworkBadge.tsx',
    '../simple/SimpleApp.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
);
const file = (name: string): string => {
  const hit = Object.entries(raw).find(([path]) => path.endsWith(name));
  if (!hit) throw new Error(`not read: ${name}`);
  return hit[1];
};

/** A CSS file's rules, each with the at-rules it sits in (outermost first), its selector and its declarations. */
function rules(css: string): { within: string[]; selector: string; body: string }[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//gu, '');
  const out: { within: string[]; selector: string; body: string }[] = [];
  const stack: string[] = [];
  let head = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i] ?? '';
    if (c === '{') {
      const name = head.trim();
      head = '';
      if (name.startsWith('@')) {
        stack.push(name);
        i++;
        continue;
      }
      const end = text.indexOf('}', i);
      out.push({ within: [...stack], selector: name, body: text.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (c === '}') {
      stack.pop();
      head = '';
    } else head += c;
    i++;
  }
  return out;
}

const topbar = rules(file('layout-topbar.css'));

describe('the bars in each Layout (layout-topbar.css)', () => {
  it('draws only with the look’s own colours and P0’s mixes of them: no literal colour', () => {
    for (const { selector, body } of topbar) {
      expect(body, selector).not.toMatch(
        /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch|lab)a?\(|\b(?:white|black|red|gold)\b/iu,
      );
    }
  });

  it('times every change with Sutra’s tokens, once the window has opened, and never moves anything', () => {
    for (const { selector, body } of topbar) {
      if (/transition-duration/u.test(body)) {
        expect(body, selector).toMatch(/transition-duration:\s*var\(--dur-hover(?:-out)?\b/u);
        expect(selector, selector).toMatch(/^:root\[data-opened\]/mu);
      }
      if (/transition-property/u.test(body))
        expect(body, selector).not.toMatch(
          /transition-property:[^;]*\b(?:transform|translate|scale|top|left|height|width)\b/u,
        );
      expect(body, selector).not.toMatch(/\b(?:translate|transform|scale|animation)\s*:/u);
      expect(body, selector).not.toMatch(/\bblur\(|will-change/u);
    }
  });

  it('answers the pointer only where a pointer can hover, and a press at once', () => {
    for (const { within, selector, body } of topbar) {
      if (/:hover\b/u.test(selector)) expect(within, selector).toContain('@media (hover: hover)');
      if (/:active\b/u.test(selector)) expect(body, selector).toMatch(/transition:\s*none/u);
      if (/data-bar-answer/u.test(selector))
        expect(within[0], selector).toBe('@media not (forced-colors: active)');
    }
  });

  it('keys every Layout rule on the root (never a bare [data-layout], which program, stage and the phones use), its decoration never in the system’s contrast colours', () => {
    for (const { within, selector, body } of topbar) {
      for (const part of selector.split(/,(?![^(]*\))/u)) {
        if (part.includes('data-layout'))
          expect(part.trim(), selector).toMatch(/^:root\[data-layout='(?:saral|ek|rekha)'\]/u);
      }
      if (/data-layout/u.test(selector) && /color|shadow|background/u.test(body))
        expect(within, selector).toContain('@media not (forced-colors: active)');
    }
  });

  it('never names a show control or the screens’ switches: Audience and Stage keep SWITCH_STILL', () => {
    for (const { selector } of topbar) {
      expect(selector).not.toContain('data-show-control');
      expect(selector).not.toContain('switch');
    }
  });

  it('gives each Layout its header edge in place of the border, never a second line beside it, and the layer bar’s', () => {
    const body = (s: string) => topbar.find((r) => r.selector === s)?.body ?? '';
    // Saral: the border's pixel lit, and one more inside it (2 px), the bar's height unchanged.
    expect(body(":root[data-layout='saral'] [data-header]")).toMatch(
      /border-bottom-color:\s*var\(--d-lit\)/u,
    );
    expect(body(":root[data-layout='saral'] [data-header]")).toMatch(
      /box-shadow:\s*inset 0 -1px 0 var\(--d-lit\)/u,
    );
    expect(body(":root[data-layout='saral'] [data-zone='bar']")).toMatch(
      /border-top-color:\s*var\(--d-lit\)/u,
    );
    // Ek: on the ground, the header's words taking the window's own measured colours.
    const ek = body(":root[data-layout='ek'] [data-header]");
    expect(ek).toMatch(/background-color:\s*var\(--d-ground\)/u);
    expect(ek).toMatch(/--color-on-header:\s*var\(--color-fg\)/u);
    expect(ek).toMatch(/--color-on-header-muted:\s*var\(--color-muted\)/u);
    expect(body(":root[data-layout='ek'] [data-zone='bar']")).toMatch(
      /background-color:\s*var\(--d-ground\)/u,
    );
    // Rekha: line-strong, 3 px, then next.
    expect(body(":root[data-layout='rekha'] [data-header]")).toMatch(
      /border-bottom-color:\s*var\(--color-line-strong\)/u,
    );
    expect(body(":root[data-layout='rekha'] [data-header]::after")).toMatch(/bottom:\s*3px/u);
    // No Layout changes a border's width: the bars keep their heights.
    for (const { selector, body: b } of topbar)
      expect(b, selector).not.toMatch(/border(?:-bottom|-top)?(?:-width)?:\s*\d/u);
  });

  it('draws Ek’s bar buttons as pills, with the top bar’s group and Picture in Picture’s room, and Rekha’s square-cut', () => {
    const ek = topbar.find((r) => r.selector.includes("[data-layout='ek']") && r.body.includes('9999px'));
    expect(ek?.selector).toContain('[data-variant]');
    expect(ek?.selector).toContain('[data-top-group]');
    expect(ek?.selector).toContain('[data-top-pip]');
    expect(file('Header.tsx')).toMatch(/data-top-pip=""/u);
    const rekha = topbar.find(
      (r) => r.selector.includes("[data-layout='rekha']") && r.body.includes('--radius-sm'),
    );
    expect(rekha?.selector).toContain('[data-variant]');
  });
});

describe('the bars’ own controls answer the pointer and a press (audit topbar S4, S5, T5, T6)', () => {
  it('every raw control in the status bar, and the header’s OSC and Simple Mode network badges, carry the hook', () => {
    const bar = file('StatusBar.tsx');
    for (const id of ['sound-warning', 'today-calendar', 'node-warning']) expect(bar, id).toContain(id);
    expect(bar.match(/data-bar-answer=/gu)?.length).toBe(3);
    expect(file('StatusLine.tsx')).toMatch(/data-bar-answer=\{tone === 'muted' \? 'quiet' : tone\}/u);
    expect(file('HelpSwitch.tsx')).toMatch(/data-bar-answer="quiet"/u);
    expect(file('OscControl.tsx')).toMatch(/data-bar-answer=\{listening \? 'badge' : 'badge-warning'\}/u);
    expect(file('NetworkBadge.tsx')).toMatch(/data-bar-answer=\{failed \? 'badge-warning' : 'badge'\}/u);
  });

  it('with the Layout’s own pointed-at and pressed fills (White’s panels are one colour), never panel-2 alone', () => {
    const quiet = topbar.filter((r) => r.selector.includes("[data-bar-answer='quiet']"));
    expect(quiet.some((r) => /background-color:\s*var\(--d-hover\b/u.test(r.body))).toBe(true);
    expect(quiet.some((r) => /background-color:\s*var\(--d-press\b/u.test(r.body))).toBe(true);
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

  it('S1: the screens’ summary and Sound in their compact rooms only below 1280 px; the calendar’s room as before', () => {
    const status = rules(file('status-bar.css'));
    const compact = status.filter(
      (r) => /\.status-(?:summary|sound)$/u.test(r.selector) && /width:\s*(?:36|72)px/u.test(r.body),
    );
    expect(compact.length).toBe(2);
    for (const r of compact) expect(r.within).toEqual(['@media (width < 1280px)']);
    const calendar = status.find(
      (r) => r.selector.endsWith('.status-calendar-slot') && /width:\s*24px/u.test(r.body),
    );
    expect(calendar?.within).toEqual(['@media (width < 1536px)']);
  });

  it('S3: no system tooltip (title) in the status bar or on the header’s states: the window’s own Tooltip says it', () => {
    for (const name of ['StatusBar.tsx', 'StatusLine.tsx', 'NetworkBadge.tsx', 'HelpSwitch.tsx'])
      expect(file(name), name).not.toMatch(/\stitle=/u);
    const simple = file('SimpleApp.tsx');
    const access = simple.indexOf('data-testid="simple-access"');
    expect(simple.slice(access - 400, access + 200)).not.toMatch(/^\s*title=/mu);
  });

  it('S2 and S8: the bar’s ? room inside Help’s own wrapper, 4 px on; the ? on the type scale', () => {
    const help = file('HelpSwitch.tsx');
    expect(help).toMatch(/<span className="flex shrink-0 items-center gap-1">\s*<Tooltip/u);
    expect(help).not.toContain('text-[10px]');
    expect(help).toMatch(/text-2xs leading-none/u);
  });

  it('T7 and T8: Simple Mode’s access line in the header’s measured muted words, and its name with the Gujarati one', () => {
    const simple = file('SimpleApp.tsx');
    expect(simple).toMatch(/text-on-header-muted" data-testid="simple-access"/u);
    expect(simple).not.toContain('text-on-header/80');
    expect(simple).toMatch(/<GujaratiName className=\{wordmarkClass\(false\)\} \/>/u);
  });
});

describe('every right-click, Shift+F10 and button menu (ui/Menu.tsx; audit topbar M2–M6)', () => {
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
    expect(MENU_SEPARATOR.split(' ')).toContain('rekha:bg-line-strong');
  });

  it('M5: the opener drawn as open while its menu is', () => {
    expect(MENU_OPEN).toMatch(/^aria-expanded:bg-/u);
  });

  it('M6: a menu from the keyboard sits 4 px below its row, as a button’s does', () => {
    const el = { getBoundingClientRect: () => ({ left: 10, bottom: 100 }) } as unknown as Element;
    expect(menuBelow(el)).toEqual({ x: 18, y: 104 });
  });
});
