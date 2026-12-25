import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The top bar's, the layer bar's and the status bar's CSS in the alpha.28 UI pass (P1): the bars
 * (operator/top-bar/layout-topbar.css) and the status bar's rooms (audit topbar S1; since alpha.28.1, when the bar went, the
 * fixed 24 px rooms of its parts in their homes, in their sources). Read from the files here, as a renderer test is
 * handed no CSS (Vite gives it an empty string); the sources' half is operator/keys/bars-answer.test.ts, the pictures the
 * e2e specs' (top-bar-still, status-bar-review, bar-looks, menus).
 */

const operator = join(__dirname, '../../../../src/renderer/src/operator');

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

const topbar = rules(readFileSync(join(operator, 'top-bar/layout-topbar.css'), 'utf8'));
const body = (s: string) => topbar.find((r) => r.selector === s)?.body ?? '';

describe('the bars (layout-topbar.css)', () => {
  it('is read whole: its answers and the bars’ own rules, so no check below passes on nothing', () => {
    expect(topbar.length).toBeGreaterThanOrEqual(15);
    expect(topbar.filter((r) => r.selector.includes("[data-layout='saral']")).length).toBeGreaterThanOrEqual(
      2,
    );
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
          expect(part.trim(), selector).toMatch(/^:root\[data-layout='saral'\]/u);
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

  it('gives the header its edge in place of the border, never a second line beside it, and the layer bar’s', () => {
    // The border's pixel lit, and one more inside it (2 px), the bar's height unchanged.
    expect(body(":root[data-layout='saral'] [data-header]")).toMatch(
      /border-bottom-color:\s*var\(--d-lit\)/u,
    );
    expect(body(":root[data-layout='saral'] [data-header]")).toMatch(
      /box-shadow:\s*inset 0 -1px 0 var\(--d-lit\)/u,
    );
    expect(body(":root[data-layout='saral'] [data-zone='bar']")).toMatch(
      /border-top-color:\s*var\(--d-lit\)/u,
    );
    // Nothing here changes a border's width: the bars keep their heights.
    for (const { selector, body: b } of topbar)
      expect(b, selector).not.toMatch(/border(?:-bottom|-top)?(?:-width)?:\s*\d/u);
  });
});

describe('the bars’ own controls answer the pointer and a press (audit topbar S4, S5, T5, T6)', () => {
  it('with the window’s own pointed-at and pressed fills (White’s panels are one colour), never panel-2 alone', () => {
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
    const summary = between(
      source('operator/notices/StatusLine.tsx'),
      'export function ScreensSummary',
      '\n}\n',
    );
    // Console reserves the plural count in Simple too, so 0/1/2 screens never move the button.
    expect(summary).toContain("'inline-flex h-8'");
    expect(summary).toContain("simple ? 'min-w-20' : 'min-w-6'");
    expect(summary).toContain("'shrink-0 items-center justify-center rounded-md'");
    expect(summary).toContain('inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full');
    const sound = between(source('sound/SoundLevels.tsx'), 'export function SoundStatus', '\n}\n');
    expect(sound).toContain('inline-flex h-6 w-6 shrink-0');
    expect(sound).toContain('<span aria-hidden="true" className="h-6 w-6 shrink-0" />');
    const calendar = between(
      source('operator/notices/StatusBar.tsx'),
      'export function TodayCalendar',
      '\n}\n',
    );
    expect(calendar).toContain('className="h-6 w-6 shrink-0" data-testid="today-calendar-room"');
    expect(calendar).toContain("'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm'");
    // No width-dependent rooms in any of them.
    for (const part of [summary, sound, calendar]) expect(part).not.toMatch(/(?:max|min)-\[\d+px\]:/u);
    // And no status bar's CSS left to give them one: nothing imports it.
    for (const file of ['operator/App.tsx', 'operator/notices/StatusBar.tsx', 'simple/SimpleApp.tsx'])
      expect(source(file)).not.toContain('status-bar.css');
  });
});
