import type { Selector, SelectorComponent } from 'lightningcss';
import { createHash } from 'node:crypto';
import { transform } from 'lightningcss';

/**
 * sc-panim (alpha.29): Tailwind writes each `group-has-[…]:` utility as `.x:is(:where(.group):has(…) *)`. Chromium
 * keeps one :has() invalidation for the whole page, and a `*` after a :has(), even inside :is(), makes it "every element
 * under the :has() element": with these in the stylesheet, each element added inside an open sheet restyled the whole
 * sheet (about 330 elements, two or three times as it opened), and pointing in or out of a playlist item restyled the
 * whole item (about 180). `:where(.group):has(…) .x` is the same selector: the same elements (those with the class under
 * a group that has it) and the same specificity (the class and the :has() argument's). The built stylesheet takes it in
 * the other's place, so each rule keeps its place, its layer and its declarations.
 */
const GROUP_HAS =
  /(?<=(?:^|[{},])\s*)(\.(?:\\.|[\w-])+):is\((:where\(\.(?:\\.|[\w-])+\):has\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))\s+\*\)(?=\s*[,{])/gu;

/** The stylesheet with each whole `.x:is(:where(.group):has(…) *)` selector written `:where(.group):has(…) .x`. */
export function groupHasAsSubject(css: string): { css: string; rewritten: number } {
  let rewritten = 0;
  const out = css.replace(GROUP_HAS, (_whole, cls: string, group: string) => {
    rewritten += 1;
    return `${group} ${cls}`;
  });
  return { css: out, rewritten };
}

/**
 * A key that waits for its own answer (`busy`, src/renderer/src/ui/buttons/Button.tsx) is not `disabled`, which takes the
 * keyboard from it, but looks it: every rule of the built stylesheets for the one, Tailwind's too, is for the other as
 * well. `:is()` weighs what `:disabled` does, so nothing else is drawn otherwise. Class names keep theirs (`\:disabled`).
 */
export const busyAsDisabled = (css: string): string =>
  css.replace(/(?<!\\):disabled(?![\w-])/gu, ':is(:disabled,[data-busy])');

/*
 * Chromium keeps each rule under one class, attribute, tag or id its last part names, and tries on an element only the
 * rules kept under what that element has. A last part that is a list, `… :is([a], .b)`, names none: such a rule is tried
 * on every element there is. By alpha.31 there were some 390 of them, and they were half of what styling a long playlist
 * took. In the built stylesheets each such rule has its list taken apart, `… :where([a]), … :where(.b)`: the same
 * elements, each part with a `:not()` that is always true and weighs what the list did, so no rule wins another way.
 */
type Weight = readonly [ids: number, classes: number, types: number];

const NONE: Weight = [0, 0, 0];
const plus = (a: Weight, b: Weight): Weight => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const heaviest = (all: readonly Weight[]): Weight =>
  all.reduce((a, b) => ((a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) >= 0 ? a : b), NONE);

/** What a selector weighs; null where it has a part this does not know. */
function weightOf(selector: Selector): Weight | null {
  let sum = NONE;
  for (const part of selector) {
    const one = weightOfPart(part);
    if (!one) return null;
    sum = plus(sum, one);
  }
  return sum;
}

function weightOfPart(part: SelectorComponent): Weight | null {
  switch (part.type) {
    case 'combinator':
    case 'universal':
      return NONE;
    case 'id':
      return [1, 0, 0];
    case 'class':
    case 'attribute':
      return [0, 1, 0];
    case 'type':
      return [0, 0, 1];
    case 'pseudo-class': {
      if (part.kind === 'where') return NONE;
      if (part.kind === 'is' || part.kind === 'not' || part.kind === 'has') {
        const all = part.selectors.map(weightOf);
        return all.every((w) => w !== null) ? heaviest(all) : null;
      }
      return 'selectors' in part || ('of' in part && part.of) ? null : [0, 1, 0];
    }
    default:
      return null;
  }
}

/** Where a selector's last part begins: after its last step to a child, a descendant or a sibling. */
const lastPart = (selector: Selector): number =>
  selector.findLastIndex((part) => part.type === 'combinator' && part.value !== 'pseudo-element') + 1;

const NAMED = new Set(['id', 'class', 'attribute', 'type']);

/** Whether the browser can keep a rule with this selector under a name. */
function isNamed(selector: Selector): boolean {
  return selector
    .slice(lastPart(selector))
    .some(
      (part) =>
        NAMED.has(part.type) ||
        (part.type === 'pseudo-class' &&
          (part.kind === 'is' || part.kind === 'where') &&
          part.selectors.length === 1 &&
          part.selectors.every(isNamed)),
    );
}

/** Always true, for nothing in Drashti has such a name, and as heavy as this. */
const heavyAs = ([ids, classes, types]: Weight): SelectorComponent => ({
  type: 'pseudo-class',
  kind: 'not',
  selectors: [
    [
      ...(types > 0 ? [{ type: 'type' as const, name: '_' }] : []),
      ...Array.from({ length: ids }, () => ({ type: 'id' as const, name: '_' })),
      ...Array.from({ length: classes }, () => ({ type: 'class' as const, name: '_' })),
    ],
  ],
});

/** The selector with its last part's list taken apart; null where there is nothing to take apart, or no sure way to. */
function listApart(selector: Selector): Selector[] | null {
  if (isNamed(selector)) return null;
  const from = lastPart(selector);
  for (let at = from; at < selector.length; at += 1) {
    const part = selector[at];
    if (part?.type !== 'pseudo-class' || (part.kind !== 'is' && part.kind !== 'where')) continue;
    // What stands in it may end in a list of its own.
    const each = part.selectors.flatMap((one) => listApart(one) ?? [one]);
    if (!each.every(isNamed)) continue;
    const weight = weightOfPart(part);
    if (!weight || weight[2] > 1) continue;
    return each.map((one) => [
      ...selector.slice(0, at),
      { type: 'pseudo-class', kind: 'where', selectors: [one] },
      ...(weight.some((n) => n > 0) ? [heavyAs(weight)] : []),
      ...selector.slice(at + 1),
    ]);
  }
  return null;
}

/** The stylesheet with each such list taken apart. */
export function listsApart(css: string): { css: string; taken: number } {
  let taken = 0;
  const { code } = transform({
    filename: 'built.css',
    code: Buffer.from(css),
    minify: true,
    visitor: {
      Selector(selector) {
        const apart = listApart(selector);
        if (!apart) return;
        taken += 1;
        return apart;
      },
    },
  });
  return { css: code.toString(), taken };
}

/*
 * What a stylesheet says once for the whole page: its fonts and its registered properties. Where one of a sheet's
 * questions about the window's size (`@media (width < 1440px)`) gets another answer, Chromium takes the whole sheet as
 * changed, and with these in it the whole page: each element styled and laid out anew, 18,900 of them with a playlist
 * open, in the middle of a zoom (alpha.33: an iMac's window stood with the small page in its corner meanwhile). So the
 * built pages have them in a sheet of their own, which asks nothing.
 */
const ONCE = /@(?:property\s+--[\w-]+|font-face)\s*\{[^{}]*\}/gu;
const LINK = /<link rel="stylesheet"[^>]*? href="\.\/(?<file>assets\/[^"]+\.css)">/gu;

/** The stylesheet without them, and them. */
export function setApart(css: string): { css: string; once: string } {
  const once = css.match(ONCE) ?? [];
  return { css: css.replace(ONCE, ''), once: once.join('') };
}

interface Asset {
  type: 'asset';
  source: string | Uint8Array;
}
interface Chunk {
  type: 'chunk';
  isEntry: boolean;
  facadeModuleId: string | null;
  imports: string[];
  dynamicImports: string[];
  viteMetadata?: { importedCss: Set<string> };
}
type Built = Record<string, Asset | Chunk>;

/** Every stylesheet a page may come to load, by any of its scripts. */
function sheetsOf(bundle: Built, page: string): Set<string> {
  const sheets = new Set<string>();
  const met = new Set<string>();
  const go = (name: string) => {
    const chunk = bundle[name];
    if (chunk?.type !== 'chunk' || met.has(name)) return;
    met.add(name);
    for (const css of chunk.viteMetadata?.importedCss ?? []) sheets.add(css);
    for (const next of [...chunk.imports, ...chunk.dynamicImports]) go(next);
  };
  for (const [name, file] of Object.entries(bundle))
    if (
      file.type === 'chunk' &&
      file.isEntry &&
      file.facadeModuleId?.replaceAll('\\', '/').endsWith(`/${page}`)
    )
      go(name);
  return sheets;
}

/** Has every page that links a sheet, or may load it later, link its once-said rules before all others. */
export function linkSetApart(bundle: Built, emit: (fileName: string, source: string) => void): void {
  const pages = Object.entries(bundle).flatMap(([name, file]) =>
    file.type === 'asset' && name.endsWith('.html') ? [{ name, file, html: String(file.source) }] : [],
  );
  const linked = (html: string) => [...html.matchAll(LINK)].map((link) => link.groups?.['file'] ?? '');
  const apart = new Map<string, string>();
  for (const sheet of new Set(pages.flatMap(({ html }) => linked(html)))) {
    const file = bundle[sheet];
    if (file?.type !== 'asset') continue;
    const { css, once } = setApart(String(file.source));
    if (once === '') continue;
    file.source = css;
    apart.set(sheet, once);
  }
  for (const { name, file, html } of pages) {
    const said = new Set([...linked(html), ...sheetsOf(bundle, name)]);
    const once = [...apart].flatMap(([sheet, rules]) => (said.has(sheet) ? [rules] : [])).join('');
    if (once === '') continue;
    const hash = createHash('shake256', { outputLength: 5 }).update(once).digest('hex');
    const fileName = `assets/once-${hash}.css`;
    if (!html.includes('</title>')) throw new Error(`${name}: no <title> to put its fonts after`);
    if (!bundle[fileName]) emit(fileName, once);
    file.source = html.replace('</title>', `</title>\n    <link rel="stylesheet" href="./${fileName}">`);
  }
}
