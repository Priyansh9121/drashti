import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The top bar's, the layer bar's and the status bar's CSS in the alpha.28 UI pass (P1): every Layout's bars
 * (operator/layout-topbar.css) and the status bar's rooms (audit topbar S1; since alpha.28.1, when the bar went, the
 * fixed 24 px rooms of its parts in their homes, in their sources). Read from the files here, as a renderer test is
 * handed no CSS (Vite gives it an empty string); the sources' half is operator/bars-answer.test.ts, the pictures the
 * e2e specs' (top-bar-still, status-bar-review, bar-looks, menus).
 */

const operator = join(__dirname, '../renderer/src/operator');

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
      const name = head.trim().replace(/\s+/gu, ' ');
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

const topbar = rules(readFileSync(join(operator, 'layout-topbar.css'), 'utf8'));
const body = (s: string) => topbar.find((r) => r.selector === s)?.body ?? '';

describe('the bars in each Layout (layout-topbar.css)', () => {
  it('is read whole: its answers and all three Layouts’ rules, so no check below passes on nothing', () => {
    expect(topbar.length).toBeGreaterThanOrEqual(20);
    for (const layout of ['saral', 'ek', 'rekha'])
      expect(topbar.some((r) => r.selector.includes(`[data-layout='${layout}']`))).toBe(true);
    expect(topbar.filter((r) => r.selector.includes('data-bar-answer')).length).toBeGreaterThanOrEqual(10);
  });

  it('draws only with the look’s own colours and P0’s mixes of them: no literal colour', () => {
    for (const { selector, body: b } of topbar) {
      expect(b, selector).not.toMatch(
        /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch|lab)a?\(|\b(?:white|black|red|gold)\b/iu,
      );
    }
  });

  it('times every change with Sutra’s tokens, once the window has opened, and never moves anything', () => {
    const timed = topbar.filter((r) => r.body.includes('transition-duration'));
    expect(timed.length).toBe(2);
    for (const { selector, body: b } of timed) {
      expect(b, selector).toMatch(/transition-duration:\s*var\(--dur-hover(?:-out)?\b/u);
      for (const part of selector.split(/,(?![^(]*\))/u))
        expect(part.trim(), selector).toMatch(/^:root\[data-opened\]/u);
    }
    for (const { selector, body: b } of topbar) {
      expect(b, selector).not.toMatch(
        /transition-property:[^;]*\b(?:transform|translate|scale|top|left|height|width)\b/u,
      );
      expect(b, selector).not.toMatch(/(?:^|[;\s])(?:translate|transform|scale|animation)\s*:/u);
      expect(b, selector).not.toMatch(/\bblur\(|will-change/u);
    }
  });

  it('answers the pointer only where a pointer can hover, and a press at once', () => {
    const hovers = topbar.filter((r) => /:hover\b/u.test(r.selector));
    const presses = topbar.filter((r) => /:active\b/u.test(r.selector));
    expect(hovers.length).toBeGreaterThanOrEqual(6);
    expect(presses.length).toBe(5);
    for (const { within, selector } of hovers) expect(within, selector).toContain('@media (hover: hover)');
    for (const { selector, body: b } of presses) expect(b, selector).toMatch(/transition:\s*none/u);
    for (const { within, selector } of topbar.filter((r) => r.selector.includes('data-bar-answer')))
      expect(within[0], selector).toBe('@media not (forced-colors: active)');
  });

  it('keys every Layout rule on the root (never a bare [data-layout], which program, stage and the phones use), its decoration never in the system’s contrast colours', () => {
    for (const { within, selector, body: b } of topbar) {
      for (const part of selector.split(/,(?![^(]*\))/u)) {
        if (part.includes('data-layout'))
          expect(part.trim(), selector).toMatch(/^:root\[data-layout='(?:saral|ek|rekha)'\]/u);
      }
      if (selector.includes('data-layout') && /color|shadow|background/u.test(b))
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
    // Rekha: line-strong, 3 px, then next; the layer bar's the same, mirrored.
    expect(body(":root[data-layout='rekha'] [data-header]")).toMatch(
      /border-bottom-color:\s*var\(--color-line-strong\)/u,
    );
    const rule = body(":root[data-layout='rekha'] [data-header]::after");
    expect(rule).toMatch(/bottom:\s*3px/u);
    expect(rule).toMatch(/height:\s*1px/u);
    expect(rule).toMatch(/background-color:\s*var\(--color-next\)/u);
    expect(body(":root[data-layout='rekha'] [data-zone='bar']")).toMatch(
      /inset 0 3px 0 var\(--color-panel\),\s*inset 0 4px 0 var\(--color-next\)/u,
    );
    // No Layout changes a border's width: the bars keep their heights.
    for (const { selector, body: b } of topbar)
      expect(b, selector).not.toMatch(/border(?:-bottom|-top)?(?:-width)?:\s*\d/u);
  });

  it('draws Ek’s bar buttons as pills, with the top bar’s group and Picture in Picture’s room, and Rekha’s square-cut', () => {
    const ek = topbar.find((r) => r.selector.includes("[data-layout='ek']") && r.body.includes('9999px'));
    expect(ek?.selector).toContain('[data-variant]');
    expect(ek?.selector).toContain('[data-top-group]');
    expect(ek?.selector).toContain('[data-top-pip]');
    const rekha = topbar.find(
      (r) => r.selector.includes("[data-layout='rekha']") && r.body.includes('--radius-sm'),
    );
    expect(rekha?.selector).toContain('[data-variant]');
    const group = topbar.find(
      (r) => r.selector.includes("[data-layout='rekha']") && r.body.includes('--radius-md'),
    );
    expect(group?.selector).toContain('[data-top-group]');
  });
});

describe('the bars’ own controls answer the pointer and a press (audit topbar S4, S5, T5, T6)', () => {
  it('with the Layout’s own pointed-at and pressed fills (White’s panels are one colour), never panel-2 alone', () => {
    const quiet = topbar.filter((r) => r.selector.includes("[data-bar-answer='quiet']"));
    expect(quiet.some((r) => /background-color:\s*var\(--d-hover\b/u.test(r.body))).toBe(true);
    expect(quiet.some((r) => /background-color:\s*var\(--d-press\b/u.test(r.body))).toBe(true);
  });
});

describe('the rooms of what was the status bar’s (audit topbar S1; its homes since alpha.28.1)', () => {
  const source = (path: string) => readFileSync(join(operator, '..', path), 'utf8');
  const between = (text: string, from: string, to: string) => {
    const start = text.indexOf(from);
    const end = text.indexOf(to, start + from.length);
    expect(start, from).toBeGreaterThanOrEqual(0);
    expect(end, to).toBeGreaterThan(start);
    return text.slice(start, end);
  };
  it('S1: the screens’ count and Sound each a room of one size at every width (the bar’s compact rooms below 1344 px went with it); the calendar’s 24 px room as before', () => {
    const summary = between(source('operator/StatusLine.tsx'), 'export function ScreensSummary', '\n}\n');
    // Console reserves the plural count in Simple too, so 0/1/2 screens never move the button.
    expect(summary).toContain("'inline-flex h-8'");
    expect(summary).toContain("simple ? 'min-w-20' : 'min-w-6'");
    expect(summary).toContain("'shrink-0 items-center justify-center rounded-md'");
    expect(summary).toContain('inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full');
    const sound = between(source('sound/SoundLevels.tsx'), 'export function SoundStatus', '\n}\n');
    expect(sound).toContain('inline-flex h-6 w-6 shrink-0');
    expect(sound).toContain('<span aria-hidden="true" className="h-6 w-6 shrink-0" />');
    const calendar = between(source('operator/StatusBar.tsx'), 'export function TodayCalendar', '\n}\n');
    expect(calendar).toContain('className="h-6 w-6 shrink-0" data-testid="today-calendar-room"');
    expect(calendar).toContain("'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm'");
    // No width-dependent rooms in any of them.
    for (const part of [summary, sound, calendar]) expect(part).not.toMatch(/(?:max|min)-\[\d+px\]:/u);
    // And no status bar's CSS left to give them one: nothing imports it.
    for (const file of ['operator/App.tsx', 'operator/StatusBar.tsx', 'simple/SimpleApp.tsx'])
      expect(source(file)).not.toContain('status-bar.css');
  });
});
