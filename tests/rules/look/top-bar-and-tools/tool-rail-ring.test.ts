import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { combinationAppearance } from '../../../../src/shared/appearance/combinations/combination-appearance.fixture';
import { parseDraftCatalogue } from '../../../../src/shared/appearance/combinations/draft-combination-schema';
import { contrastRatio } from '../../../../src/shared/words/contrast';

/*
 * The 'rail' tool placement's keyboard ring (D209). In the nine rail arrangements the tools stand in a 58 px rail of
 * their own, in the top zone but outside the header. The ring there was the window's accent (a set's left zone's
 * selected edge) on the top zone's ground: under 3:1 in 366 of the 900 rail sets, 1.00:1 at worst. It was also drawn
 * 2 px out of 58 px chips in their 58 px scroller, which cut it. It is now the top zone's own ring, as the top bar's
 * chips draw it ([data-header]'s header-ring), 2 px inside the chip all round. A chip is as wide as the rail, and where
 * the playlists' line meets the rail (inner-spine, paired-bays) that line is the rail's first pixel; 2 px in, the ring
 * has the rail's ground on both sides. The chips paint nothing of their own, and their 4 px ends keep the ring off
 * the icon and the caption. tests/e2e/top-bar-and-tools/rail-ring.spec.ts measures it as the window draws it.
 */
const source = (file: string) =>
  readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', file), 'utf8');
const flat = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/\s+/gu, ' ')
    .trim();

describe("the tool rail's keyboard ring", () => {
  it("is the top zone's own ring, 2 px inside each chip, clear of its icon, on chips that paint nothing", () => {
    const rail = flat(source('operator/tools/tool-rail-placement.css'));
    expect(rail).toContain(
      ".placed-tools[data-tool-placement='rail'] :is(.placed-tool-trigger, .placed-tool-more) { padding: var(--room-tool-padding, 4px 2px); gap: var(--room-tool-gap, 2px); justify-content: center; min-height: var(--room-tool-min, 0px); } .placed-tools[data-tool-placement='rail'] :is(.placed-tool-trigger, .placed-tool-more):focus-visible { outline-color: var(--console-rail-ring, var(--color-header-ring)); outline-offset: -4px; }",
    );
    expect(rail).toMatch(
      /^\.placed-tools \{[^}]*\} \.placed-tools \[role='toolbar'\] \{[^}]*\} \.placed-tools \.placed-tool-trigger, \.placed-tools \.placed-tool-more \{[^}]*background: transparent;[^}]*box-shadow: none;/u,
    );
    // The rail is the top zone's slot, painted in its surface (ArrangementGrid.tsx, arrangement-grid.css).
    expect(source('operator/layout/ArrangementGrid.tsx')).toMatch(
      /data-arrangement-slot="rail"\s+data-zone="top"/u,
    );
    expect(flat(source('operator/layout/arrangement-grid.css'))).toContain(
      ".arrangement-slot[data-zone='top'] { color: var(--zone-top-text); background: var(--zone-top-surface); }",
    );
  });

  it("stands at least 3:1 on the top zone's ground, the rail's, in every set of all twenty catalogues", () => {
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
