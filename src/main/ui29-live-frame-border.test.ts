import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * LIVE's frame line drawn above the picture (GA28b, the owner's approved look; operator/live-corners.css,
 * warm-up.spec :491, a28-sig4.spec.ts): the corners' box draws the line on its ::before, and the frame's own 2 px
 * border, under the picture, paints nothing, in every arrangement and colour set. In alpha.29 Pro's LIVE
 * (arrangement-live.css) coloured that border again (the zone's edge, rgb(200, 204, 211) in White), over GA28b's
 * transparent, and the picture's rounded clip covered its inner curve's antialiased pixels one way in one frame and
 * another in the next. Forced colours keep the frame's own border, as before. a28-sig4.spec.ts measures it in the
 * window; this pins the rules it rests on in every style sheet of the window (source only).
 */

const ROOT = new URL('../renderer/src/', import.meta.url);
const FRAME = "[data-testid='live-preview']";

interface Rule {
  file: string;
  media: string[];
  selectors: string[];
  body: string;
}

/** Every style sheet of the window, by its path under src/renderer/src. */
const sheets = (readdirSync(ROOT, { recursive: true }) as string[])
  .filter((path) => path.endsWith('.css'))
  .map((path) => ({ file: path, css: readFileSync(new URL(path, ROOT), 'utf8') }));

/** A selector list split at its own commas (not those inside :is(), :has(), :not() or an attribute). */
function selectorsOf(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at < list.length; at += 1) {
    const ch = list[at];
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    else if (ch === ',' && depth === 0) {
      out.push(list.slice(from, at).trim());
      from = at + 1;
    }
  }
  out.push(list.slice(from).trim());
  return out;
}

/** A nested rule's selectors under its parent's (CSS nesting: `&` is the parent, else the parent and a space). */
const nest = (parent: string[], child: string): string[] =>
  parent.length === 0
    ? selectorsOf(child)
    : parent.flatMap((p) =>
        selectorsOf(child).map((c) => (c.includes('&') ? c.replaceAll('&', p) : `${p} ${c}`)),
      );

/** One open block: a style rule (its selectors), or an at-rule (none, and the style rule it is in, if any). */
interface Level {
  prelude: string;
  selectors: string[];
  owner: string[];
  declarations: string[];
}

/** Every style rule of a sheet, its selectors resolved through nesting, with the at-rules it is in (comments out). */
function rulesOf(file: string, css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//gu, '');
  const out: Rule[] = [];
  const stack: Level[] = [];
  let from = 0;
  const words = (at: number) => text.slice(from, at).replace(/\s+/gu, ' ').trim();
  for (let at = 0; at < text.length; at += 1) {
    const ch = text[at];
    if (ch === '{') {
      const prelude = words(at);
      const parent = [...stack].reverse().find((l) => l.selectors.length > 0)?.selectors ?? [];
      const atRule = prelude.startsWith('@');
      stack.push({
        prelude,
        selectors: atRule ? [] : nest(parent, prelude),
        owner: parent,
        declarations: [],
      });
      from = at + 1;
    } else if (ch === ';' || ch === '}') {
      const last = words(at);
      if (last !== '') stack.at(-1)?.declarations.push(last);
      from = at + 1;
      if (ch === '}') {
        const level = stack.pop();
        // A conditional rule nested in a style rule (`.a { @media ... { color: red } }`) styles that rule's subject.
        const nested = /^@(media|supports|container)\b/u.test(level?.prelude ?? '')
          ? (level?.owner ?? [])
          : [];
        const selectors = level?.prelude.startsWith('@') === true ? nested : (level?.selectors ?? []);
        if (level && selectors.length > 0 && level.declarations.length > 0)
          out.push({
            file,
            media: [...stack.map((l) => l.prelude), level.prelude].filter((p) => p.startsWith('@')),
            selectors,
            body: level.declarations.map((d) => `${d};`).join(' '),
          });
      }
    }
  }
  return out;
}

/** The selector's subject (its last compound) is LIVE's frame itself: not something in it, not a pseudo-element. */
function subjectIsFrame(selector: string): boolean {
  let depth = 0;
  let last = 0;
  for (let at = 0; at < selector.length; at += 1) {
    const ch = selector[at];
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    else if (depth === 0 && (ch === ' ' || ch === '>' || ch === '+' || ch === '~')) last = at + 1;
  }
  const subject = selector.slice(last);
  return /\[data-testid=(['"])live-preview\1\]/u.test(subject) && !subject.includes('::');
}

/** In forced colours only: the frame keeps its own border there, as before GA28b. */
const forcedOnly = (media: string[]) =>
  media.some((m) => /^@media\s*\(\s*forced-colors\s*:\s*active\s*\)$/u.test(m));

/** The border colours a rule's declarations give (border-color, border-top-color, ... and the border shorthands). */
function borderColours(body: string): { property: string; value: string }[] {
  return body
    .split(';')
    .map((d) => d.trim())
    .filter((d) => d !== '')
    .map((d) => {
      const [property = '', ...value] = d.split(':');
      return { property: property.trim(), value: value.join(':').trim() };
    })
    .filter(({ property }) =>
      /^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?$/u.test(property),
    );
}

const all = sheets.flatMap(({ file, css }) => rulesOf(file, css));

describe('LIVE’s frame’s own border paints nothing under the picture (GA28b), in every arrangement', () => {
  it('reads the window’s style sheets, live-corners.css and arrangement-live.css among them', () => {
    const files = sheets.map((s) => s.file);
    expect(files).toContain('operator/live-corners.css');
    expect(files).toContain('operator/arrangement-live.css');
    expect(all.length).toBeGreaterThan(100);
  });

  it('draws the frame’s line on the corners’ box, above the picture, and leaves the frame’s border transparent', () => {
    const corners = all.filter((r) => r.file === 'operator/live-corners.css');
    const frame = corners.find((r) => r.selectors.join(', ') === FRAME);
    expect(frame?.media).toEqual(['@media not (forced-colors: active)']);
    expect(frame?.body).toBe('border-color: transparent;');
    const line = corners.find((r) => r.selectors.join(', ') === "[data-testid='live-corners']::before");
    expect(line?.media).toEqual(['@media not (forced-colors: active)']);
    expect(line?.body).toContain('border: 2px solid');
  });

  it('gives LIVE’s frame no other border colour outside forced colours, in any sheet (Pro’s LIVE among them)', () => {
    const coloured = all
      .filter((r) => !forcedOnly(r.media) && r.selectors.some(subjectIsFrame))
      .flatMap((r) =>
        borderColours(r.body)
          .filter(({ value }) => value !== 'transparent')
          .map(({ property, value }) => `${r.file}: ${r.selectors.join(', ')} { ${property}: ${value} }`),
      );
    expect(coloured).toEqual([]);
  });
});
