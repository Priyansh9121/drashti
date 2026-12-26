import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { busyAsDisabled, groupHasAsSubject } from '../../../src/main/styles-build/css-group-has';

// What Tailwind built for each group-has utility the renderer uses (alpha.29, out/renderer/assets/index-*.css).
const BUILT = [
  String.raw`.group-has-\[\:focus-visible\]\:mr-\[calc\(3\.75rem_-_1px\)\]:is(:where(.group):has(:focus-visible) *){margin-right:calc(3.75rem - 1px)}`,
  String.raw`.group-has-\[\[data-live-under\]\:not\(\:empty\)\]\/playing-bars\:block:is(:where(.group\/playing-bars):has([data-live-under]:not(:empty)) *){display:block}`,
  String.raw`.group-has-\[\>\[data-testid\=playlist-item\]\:hover\]\:visible:is(:where(.group):has(>[data-testid=playlist-item]:hover) *),.group-has-\[\>span\:hover\]\:visible:is(:where(.group):has(>span:hover) *){visibility:visible}`,
  String.raw`@media (forced-colors:active){.forced-colors\:group-has-\[\:focus-visible\]\:mr-0:is(:where(.group):has(:focus-visible) *){margin-right:0}}`,
].join('');

describe('group-has utilities with the class as the subject (sc-panim)', () => {
  it('writes each whole selector as the same selector with the class last, in its own place', () => {
    const { css, rewritten } = groupHasAsSubject(BUILT);
    expect(rewritten).toBe(5);
    expect(css).toBe(
      [
        String.raw`:where(.group):has(:focus-visible) .group-has-\[\:focus-visible\]\:mr-\[calc\(3\.75rem_-_1px\)\]{margin-right:calc(3.75rem - 1px)}`,
        String.raw`:where(.group\/playing-bars):has([data-live-under]:not(:empty)) .group-has-\[\[data-live-under\]\:not\(\:empty\)\]\/playing-bars\:block{display:block}`,
        String.raw`:where(.group):has(>[data-testid=playlist-item]:hover) .group-has-\[\>\[data-testid\=playlist-item\]\:hover\]\:visible,:where(.group):has(>span:hover) .group-has-\[\>span\:hover\]\:visible{visibility:visible}`,
        String.raw`@media (forced-colors:active){:where(.group):has(:focus-visible) .forced-colors\:group-has-\[\:focus-visible\]\:mr-0{margin-right:0}}`,
      ].join(''),
    );
    // Nothing else moved: the same declarations in the same order.
    const declarations = (text: string) => [...text.matchAll(/\{([^{}]*)\}/gu)].map((m) => m[1]);
    expect(declarations(css)).toEqual(declarations(BUILT));
  });

  it('leaves every other form as it is', () => {
    const others = [
      // A group's hover, focus or active: no :has(), so not the page's :has() invalidation.
      String.raw`.group-hover\:visible:is(:where(.group):hover *){visibility:visible}`,
      // Inside a longer selector, where moving the group would change what it means.
      String.raw`.dark .x:is(:where(.group):has(.a) *){opacity:1}`,
      // A peer's (a sibling, not an ancestor).
      String.raw`.x:is(:where(.peer):has(.a) ~ *){opacity:1}`,
      // With more after it in its compound.
      String.raw`.x:is(:where(.group):has(.a) *):hover{opacity:1}`,
      String.raw`.x:is(:where(.group):has(.a) *)::before{opacity:1}`,
    ].join('\n');
    expect(groupHasAsSubject(others)).toEqual({ css: others, rewritten: 0 });
  });

  it('is applied to the renderer build only, after its CSS is made', () => {
    const config = readFileSync(join(__dirname, '..', '..', '..', 'electron.vite.config.ts'), 'utf8');
    expect(config).toContain(
      "import { busyAsDisabled, groupHasAsSubject, listsApart } from './src/main/styles-build/css-group-has';",
    );
    expect(config).toMatch(/plugins: \[react\(\), tailwindcss\(\), [^\]]*groupHasSubject\(\)\]/u);
  });
});

it('draws a busy key by every rule for a disabled one, and changes nothing else', () => {
  expect(
    busyAsDisabled(
      String.raw`.disabled\:opacity-40:disabled{opacity:.4}[data-variant]:not(:disabled,[aria-disabled=true]):active{top:1px}.group-disabled\:x:is(:where(.group):disabled *){top:0}`,
    ),
  ).toBe(
    String.raw`.disabled\:opacity-40:is(:disabled,[data-busy]){opacity:.4}[data-variant]:not(:is(:disabled,[data-busy]),[aria-disabled=true]):active{top:1px}.group-disabled\:x:is(:where(.group):is(:disabled,[data-busy]) *){top:0}`,
  );
  const config = readFileSync(join(__dirname, '..', '..', '..', 'electron.vite.config.ts'), 'utf8');
  expect(config).toContain(
    'file.source = listsApart(busyAsDisabled(groupHasAsSubject(file.source).css)).css;',
  );
});
