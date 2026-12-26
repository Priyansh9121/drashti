import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The tool rail's keyboard ring (D209). The tools stand in a rail of their own, in the top zone but outside the header.
 * The ring there was the window's accent on the top zone's ground, under 3:1 in many colours, and drawn 2 px out of
 * chips as wide as their scroller, which cut it. It is the top zone's own ring, as the top bar draws it ([data-header]'s
 * header-ring), 2 px inside the chip all round: the rail's ground on both its sides. The chips paint nothing of their
 * own, and their 4 px ends keep the ring off the icon and the caption. tests/e2e/top-bar-and-tools/rail-ring.spec.ts
 * measures it as the window draws it.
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
      ".placed-tools[data-tool-placement='rail'] .placed-tool-trigger { padding: var(--room-tool-padding, 4px 2px); gap: var(--room-tool-gap, 2px); justify-content: center; min-height: var(--room-tool-min, 0px); } .placed-tools[data-tool-placement='rail'] .placed-tool-trigger:focus-visible { outline-color: var(--console-rail-ring, var(--color-header-ring)); outline-offset: -4px; }",
    );
    expect(rail).toMatch(
      /^\.placed-tools \{[^}]*\} \.placed-tools \[role='toolbar'\] \{[^}]*\} \.placed-tools \.placed-tool-trigger \{[^}]*background: transparent;[^}]*box-shadow: none;/u,
    );
    // The rail is the top zone's slot, painted in its surface (ArrangementGrid.tsx, arrangement-grid.css).
    expect(source('operator/layout/ArrangementGrid.tsx')).toMatch(
      /data-arrangement-slot="rail"\s+data-zone="top"/u,
    );
    expect(flat(source('operator/layout/arrangement-grid.css'))).toContain(
      ".arrangement-slot[data-zone='top'] { color: var(--zone-top-text); background: var(--zone-top-surface); }",
    );
  });
});
