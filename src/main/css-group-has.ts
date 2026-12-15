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
