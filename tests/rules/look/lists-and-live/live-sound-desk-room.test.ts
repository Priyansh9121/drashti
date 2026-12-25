import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * FIT-SOUND-STRIP (alpha.29 full run, shard 3: operator-fit.spec.ts:276 at 1280 × 720): with LIVE made as wide as it
 * goes (620 px), its 569 px and the Sound desk's 116 px were more than LIVE's 624 px column, and the desk was pushed
 * 61 px past the column's foot: its sliders cut off by the column and its mutes under the bar of clears. The desk keeps
 * its room and LIVE gives way, its own rows under Back and Next scrolling in what is left, so its picture, Back, Next
 * and Oops never move. The real layout is that spec; this pins the rules it rests on (source only).
 */

const css = readFileSync(
  new URL('../../../../src/renderer/src/operator/layout/arrangement-grid.css', import.meta.url),
  'utf8',
);
const sound = readFileSync(
  new URL('../../../../src/renderer/src/sound/sound-desk.css', import.meta.url),
  'utf8',
);
const look = readFileSync(new URL('../../../../src/renderer/src/styles/look.css', import.meta.url), 'utf8');

/** Every rule's declarations by its selector, written on one line (comments out). */
const rules = new Map(
  [...css.replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/([^{}]+)\{([^}]*)\}/gu)].map((m) => [
    (m[1] ?? '').replace(/\s+/gu, ' ').trim(),
    (m[2] ?? '').replace(/\s+/gu, ' ').trim(),
  ]),
);
const rule = (selector: string) => {
  const body = rules.get(selector);
  expect(body, selector).toBeDefined();
  return body ?? '';
};

const SLOT =
  ".arrangement-grid:not([data-arrangement-side='true']) > .arrangement-right > .arrangement-slot[data-arrangement-slot='live']";

describe('the Sound desk whole at the foot of LIVE’s column (FIT-SOUND-STRIP)', () => {
  it('keeps the desk 116 px tall, never shrunk, and its column’s side part never shorter than it', () => {
    // alpha.31: each level has a row of its own in the same 116 px; 28 px more in a window of 860 px and over, by it alone. What
    // plays has the same room of it everywhere, and lends the list all of it while nothing plays (look.css).
    expect(css.match(/--sound-desk-tall: \d+px;/gu)).toEqual([
      '--sound-desk-tall: 116px;',
      '--sound-desk-tall: 144px;',
    ]);
    expect(css).toMatch(
      /@media \(height >= 860px\) \{\s*--sound-desk-playing: 68px;\s*--sound-desk-tall: 144px;/u,
    );
    expect(css.match(/--sound-desk-playing: \d+px;/gu)).toHaveLength(2);
    expect(look).toContain('margin-block-start: calc(-1 * var(--sound-desk-playing));');
    const desk = rule(".arrangement-slot[data-arrangement-slot='desk']");
    expect(desk).toContain('flex-basis: var(--sound-desk-tall);');
    expect(desk).toContain('height: var(--sound-desk-tall);');
    expect(
      rule(
        ".arrangement-slot[data-arrangement-slot='live'], .arrangement-slot[data-arrangement-slot='desk']",
      ),
    ).toContain('flex-shrink: 0;');
    expect(rule(".arrangement-side:has(> .arrangement-slot[data-arrangement-slot='desk'])")).toContain(
      'min-height: var(--sound-desk-tall);',
    );
  });

  it('fills its slot, what plays over the levels, 250 px wide at the least', () => {
    const desk = /\.sound-desk \{([^}]*)\}/u.exec(sound)?.[1] ?? '';
    expect(desk).toContain('height: 100%;');
    expect(desk).toContain('grid-template-rows: var(--sound-desk-playing) minmax(0, 1fr);');
    expect(desk).toContain('min-width: 250px;');
  });

  it('lets LIVE give way in its own column: its slot shrinks, and only LIVE’s rows under Back and Next scroll', () => {
    expect(rule(SLOT)).toContain('flex-shrink: 1;');
    // Not the slot: scrolled, it would carry the picture, Back and Next up under the header.
    expect(rule(SLOT)).not.toMatch(/overflow/u);
    const live = rule(`${SLOT} > .arrangement-live`);
    for (const d of ['display: flex;', 'min-height: 0;', 'flex: 0 1 auto;', 'flex-direction: column;'])
      expect(live).toContain(d);
    expect(rule(`${SLOT} > .arrangement-live > *`)).toContain('flex-shrink: 0;');
    const rows = rule(`${SLOT} > .arrangement-live > [data-testid='arrangement-live-details']`);
    for (const d of [
      'min-height: 0;',
      'flex-shrink: 1;',
      'overflow-y: auto;',
      'overscroll-behavior: contain;',
    ])
      expect(rows).toContain(d);
  });

  it('leaves the arrangements whose desk is not under LIVE as they were', () => {
    expect(rule(".arrangement-grid[data-arrangement-side='true'] > .arrangement-right")).toContain(
      'display: contents;',
    );
    for (const [selector] of rules)
      if (selector.includes("[data-arrangement-slot='live'] > .arrangement-live"))
        expect(selector.startsWith(".arrangement-grid:not([data-arrangement-side='true'])"), selector).toBe(
          true,
        );
  });
});
