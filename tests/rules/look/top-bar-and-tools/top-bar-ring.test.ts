import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { combinationAppearance } from '../../../../src/shared/appearance/combinations/combination-appearance.fixture';
import { parseDraftCatalogue } from '../../../../src/shared/appearance/combinations/draft-combination-schema';
import { contrastRatio } from '../../../../src/shared/words/contrast';

/*
 * The top bar's tool chips' keyboard ring (the lead's follow-up to D209). The chips are 50 px tall, centred in the
 * 54 px top bar, and the top slot's 2 px line (--zone-top-line) lies over the bar's last 2 px. The ring was 2 px
 * inside the chip (24164d7618), so its bottom side lay right on that line: the top zone's ring (header-ring) is under
 * 3:1 against the line in 813 of the 900 top-bar sets, 1.00:1 at worst. Now it is 2 px further in, as the rail's is
 * (D209): the top bar's ground on both its sides, the line 2 px below it. The chips keep their 60 × 50 box. To make
 * room, their content (a 30 px icon over a 12 px caption) has 4 px ends instead of 2 px, with no gap between them:
 * 4 + 30 + 12 + 4 = 50. tests/e2e/top-bar-and-tools/topbar-ring.spec.ts measures it as the window draws it.
 */
const source = (file: string) =>
  readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', file), 'utf8');
const flat = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
const px = (text: string, pattern: RegExp): number => {
  const found = pattern.exec(text);
  if (!found?.[1]) throw new Error(`no ${pattern.source}`);
  return Number(found[1]);
};

describe("the top bar's tool chips' keyboard ring", () => {
  it('stands 2 px clear of the top bar line, inside a chip that keeps its box', () => {
    const css = flat(source('operator/tools/tool-rail-placement.css'));
    expect(css).toContain(
      ".placed-tools[data-tool-placement='topbar'] :is(.placed-tool-trigger, .placed-tool-more) { gap: 0; padding-block: 4px; } .placed-tools[data-tool-placement='topbar'] :is(.placed-tool-trigger, .placed-tool-more):focus-visible { outline-offset: -4px; }",
    );
    // The chip's box and the top bar it is centred in (header-arrangement.css), with the line over the bar's foot
    // (arrangement-grid.css).
    const chip =
      /\.placed-tools \.placed-tool-trigger, \.placed-tools \.placed-tool-more \{([^}]*)\}/u.exec(css)?.[1] ??
      '';
    const chipHeight = px(chip, /(?:^|;) ?height: (\d+)px/u);
    expect(chipHeight).toBe(50);
    const header = flat(source('operator/top-bar/header-arrangement.css'));
    const barHeight = px(
      header,
      /\[data-header-arranged\] \{[^}]*?(?:^|;| ) ?height: var\(--room-header, (\d+)px\)/u,
    );
    expect(header).toMatch(/\.arrangement-header-tools \{[^}]*align-items: center;/u);
    const grid = flat(source('operator/layout/arrangement-grid.css'));
    expect(grid).toMatch(/\.arrangement-boundary \{[^}]*height: 2px;/u);
    expect(grid).toContain(
      ".arrangement-boundary[data-arrangement-boundary='top'] { bottom: 0; background: var(--zone-top-line); }",
    );
    const lineHeight = 2;
    // The ring's outer edge is 4 - 2 = 2 px inside the chip; the chip's foot is (54 - 50) / 2 = 2 px above the bar's.
    const ringOffset = 4;
    const ringWidth = 2;
    const clear = (barHeight - chipHeight) / 2 + (ringOffset - ringWidth) - lineHeight;
    expect(clear, 'the top bar ground between the ring and the line, px').toBe(2);
    // The content fits inside the ring: a 30 px icon (ToolRail.tsx) over a 12 px caption, between 4 px ends.
    expect(source('operator/tools/ToolRail.tsx')).toContain(
      "size={folded ? 26 : placement === 'grid' ? 26 : 30}",
    );
    expect(css).toMatch(
      /\.placed-tools \.placed-tool-trigger, \.placed-tools \.placed-tool-more \{[^}]*line-height: 12px;/u,
    );
    expect(ringOffset + 30 + 0 + 12 + ringOffset).toBe(chipHeight);
  });

  it("stands at least 3:1 on the top bar's ground, both its sides now, in every set of all twenty catalogues", () => {
    const dir = join(__dirname, '..', '..', '..', '..', 'src', 'shared', 'appearance', 'catalogues');
    const under: string[] = [];
    let sets = 0;
    for (const name of readdirSync(dir).filter((file) => file.endsWith('.json')))
      for (const entry of parseDraftCatalogue(JSON.parse(readFileSync(join(dir, name), 'utf8')) as unknown)
        .combinations) {
        const ring = combinationAppearance(entry).decoration['header-ring'];
        const ground = entry.tokens['--zone-top-surface'] ?? '';
        const ratio = contrastRatio(ring, ground);
        sets++;
        if (ratio < 3) under.push(`${name}/${entry.name}: ${ring} on ${ground} ${ratio.toFixed(2)}:1`);
      }
    expect(under).toEqual([]);
    expect(sets).toBe(2000);
  });
});
