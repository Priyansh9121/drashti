import type { Selector, SelectorComponent } from 'lightningcss';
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
