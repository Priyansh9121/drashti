import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * A panel's own heading in the appearance's heading colour (alpha.28 UI pass P5; GA28: tests/e2e/appearance/appearance-decoration.spec.ts
 * pins it for dhaja, tiranga, Black and White). The panels' headings carry data-section-title for each Layout's letters
 * (ui29 audit X3, art direction R8) and data-panel-heading of their own (ui/panels/Panel.tsx); Saral, the default Layout, draws
 * section titles in its warm mix (--d-heading), but a panel's heading in --color-heading. Read here, where a stylesheet
 * can be read (a renderer's test gets a stylesheet as nothing).
 */
const css = (path: string): string =>
  readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', path), 'utf8');

describe('a panel’s heading in Saral', () => {
  it('is drawn in the appearance’s heading colour, never the section titles’ mix', () => {
    expect(css('tools/layout-tools.css')).toMatch(
      /:root\[data-layout='saral'\] \[data-panel-heading\]\[data-section-title\] \{\s*color: var\(--color-heading\);\s*\}/u,
    );
  });
  it('wins over Saral’s section-title colour by more attributes, not by where it comes', () => {
    // The section titles' rule (three attribute selectors) and this one (four): this wins wherever it is loaded.
    expect(css('styles/layouts.css')).toMatch(
      /:root\[data-layout='saral'\] \[data-section-title\] \{\s*color: var\(--d-heading\);/u,
    );
  });
});
