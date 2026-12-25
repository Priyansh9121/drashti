import { readdirSync, readFileSync } from 'node:fs';

/*
 * The operator window's style sheets read as rules, for unit tests that pin what every sheet may or may not do to one
 * element (source only; the e2e specs measure the window). Every `.css` file under src/renderer/src, its comments out,
 * its nesting resolved (`&` is the parent, else the parent and a space), each rule with the at-rules it is in.
 */

export interface StyleRule {
  /** Its sheet, by its path under src/renderer/src. */
  file: string;
  /** The at-rules it is in, outermost first (`@media not (forced-colors: active)`, `@layer components`, ...). */
  media: string[];
  /** Its selectors, one by one, through nesting. */
  selectors: string[];
  /** Its declarations, each ending in `;`, on one line. */
  body: string;
}

const ROOT = new URL('../../../renderer/src/', import.meta.url);

/** Every style sheet of the window, by its path under src/renderer/src, with `/` on every system. */
export const windowStyleSheets = (): { file: string; css: string }[] =>
  (readdirSync(ROOT, { recursive: true }) as string[])
    // Windows' readdirSync names them with `\` (reh2: ui29-live-frame-border found no operator/live/live-corners.css there).
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => path.endsWith('.css'))
    .map((path) => ({ file: path, css: readFileSync(new URL(path, ROOT), 'utf8') }));

/** A selector list split at its own commas (not those inside :is(), :has(), :not() or an attribute). */
export function selectorsOf(list: string): string[] {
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
export function styleRulesOf(file: string, css: string): StyleRule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//gu, '');
  const out: StyleRule[] = [];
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

/** Every style rule of the window's sheets. */
export const windowStyleRules = (): StyleRule[] =>
  windowStyleSheets().flatMap(({ file, css }) => styleRulesOf(file, css));

/** The selector's subject (its last compound) matches `element`, and is that element, not a pseudo-element of it. */
export function subjectMatches(selector: string, element: RegExp): boolean {
  let depth = 0;
  let last = 0;
  for (let at = 0; at < selector.length; at += 1) {
    const ch = selector[at];
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    else if (depth === 0 && (ch === ' ' || ch === '>' || ch === '+' || ch === '~')) last = at + 1;
  }
  const subject = selector.slice(last);
  return element.test(subject) && !subject.includes('::');
}

/** In forced colours only (`@media (forced-colors: active)`). */
export const forcedColoursOnly = (media: string[]): boolean =>
  media.some((m) => /^@media\s*\(\s*forced-colors\s*:\s*active\s*\)$/u.test(m));

/** A rule's declarations as property and value. */
export function declarationsOf(body: string): { property: string; value: string }[] {
  return body
    .split(';')
    .map((d) => d.trim())
    .filter((d) => d !== '')
    .map((d) => {
      const [property = '', ...value] = d.split(':');
      return { property: property.trim(), value: value.join(':').trim() };
    });
}
