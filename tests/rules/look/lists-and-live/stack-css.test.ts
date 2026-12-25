import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** What the sheets of the notices' stack and of the light round an edge promise (renderer/src/motion). */
const read = (path: string) =>
  readFileSync(join(import.meta.dirname, '../../../../src/renderer/src', path), 'utf8');
const css = read('motion/notices/notice-stack.css');

describe('the sheet the cards lie by', () => {
  it('hides those behind from the eye alone, never from the keyboard or from reading out', () => {
    const from = css.indexOf('@container style(--open: 0)');
    // Up to the button that says how many wait, which is no notice.
    const to = css.indexOf('\n[data-stack-pill] {');
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    const folded = css.slice(from, to);
    expect(folded).toContain("[data-stand='behind']");
    expect(folded).not.toMatch(/display:\s*none|visibility/u);
  });

  it('opens at once for the keyboard, and moves nothing for it or where the script does not say so', () => {
    expect(css).toMatch(/:focus\)\) \{\s*--open: 1;\s*--home: 0;\s*transition: none;/u);
    const moving = css.indexOf('body:not([data-by-key]) [data-moves31] [data-stand] {');
    expect(moving).toBeGreaterThan(0);
    // Before it, only the two waits; what travels is said after.
    expect(css.slice(0, moving)).not.toMatch(/animation:|transition:[^;]*(?:translate|scale|transform)/u);
  });

  it('leaves “2 more” its whole target under the top edge of the place, which cuts what stands over it', () => {
    const px = (rule: RegExp) => Number(rule.exec(css)?.[1]);
    expect(css).toMatch(
      /\[data-stack-pill\]\) \{\s*grid-area: var\(--row, 1\) \/ 1;\s*margin-top: var\(--over\);/u,
    );
    const margin = px(/\n\[data-stack\] \{[^}]*?--over: (\d+)px;/u);
    const up = px(/\n\[data-stack-pill\] \{[^}]*?\btop: -(\d+)px;/u);
    const over = px(/\[data-targets\] > button \{\s*--compact-y-cap: (\d+)px;/u);
    // The button is 24px tall (Button.tsx, xs).
    expect(24 + 2 * over).toBeGreaterThanOrEqual(32);
    expect(margin - up).toBeGreaterThanOrEqual(over);
  });

  it('keeps a scroll bar’s room where the notices and the alerts scroll, so none slides aside as one comes (Windows)', () => {
    expect(css).toMatch(/\n\[data-testid='notice-place'\] \{\s*scrollbar-gutter: stable;\s*\}/u);
    for (const path of ['operator/layout/ArrangementNotices.tsx', 'operator/live/LiveColumn.tsx'])
      expect(read(path), path).toMatch(
        /"notice-place"[^>]*overflow-y-auto|overflow-y-auto[^>]*"notice-place"/u,
      );
    expect(read('ui/lists/scroll-edges.css')).toMatch(
      /\n\[data-arrangement-alerts\]:has\([^{]*\{[^}]*overflow: hidden auto;\s*scrollbar-gutter: stable;/u,
    );
  });

  it('has room for the line of two new screens beside a scroll bar in the smallest window: Change… without its gear', () => {
    // 293 px of place there, 304 with no scroll bar; the line is 303 px with the cards' sides, 285 with no gear.
    const [, under] =
      /@max-\[(\d+)px\]\/notices:\[&_:is\(svg,\[data-console-icon\]\)\]:hidden!/u.exec(
        read('screens/ScreensSaid.tsx'),
      ) ?? [];
    expect(Number(under)).toBeGreaterThan(293);
    expect(Number(under)).toBeLessThanOrEqual(304);
  });

  it('has what is about the hall itself last of the status cards, so the first kept in sight in Pro Mode', () => {
    expect(css).toMatch(/\n\[data-in-tool\] \[data-testid='status-cards'\] \[data-hall\] \{\s*order: 1;/u);
    // A screen computer offline or out of step, and this computer's screen mirrored onto the hall's; no other card.
    const bar = read('operator/notices/StatusBar.tsx');
    expect(bar).toMatch(/<StatusCard hall>\s*<NodeWarnings \/>/u);
    expect(bar.match(/<StatusCard hall/gu)).toHaveLength(1);
    expect(read('screens/ScreensSaid.tsx')).toContain(
      "data-hall={said.kind === 'mirroring' ? '' : undefined}",
    );
  });

  it('is never folded in a place too low for the front one with “2 more” over it, which is told alike open and folded', () => {
    // Drashti's shortest window: 44px of place. Open with no wait, and first of all by the place, no pointer needed.
    expect(css).toMatch(/&:is\(\[data-low\], :has\([^{]*:focus\)\) \{\s*--open: 1;\s*--home: 0;/u);
    const script = read('motion/notices/notice-stack.ts');
    expect(script).toContain('return wantedWhole(place) > place.clientHeight + 1;');
    expect(script).toContain("if ('inTool' in place.dataset) return !fitInTool31(place);");
    expect(script).toContain("toggleAttribute('data-low', low && area.hasAttribute('data-stack'))");
    // The room over the front card is asked by its name: its margin is another one while they are open.
    expect(read('operator/notices/notice-place.ts')).toContain("getPropertyValue('--over')");
  });

  it('lies right with no number on the front card, whose own style stays clean', () => {
    expect(css).toContain('var(--nth, 0)');
    expect(css).not.toContain('var(--nth)');
  });
});

describe('the light once round an edge', () => {
  it('is drawn as wide as it is reckoned', () => {
    const css = read('motion/cards/edge-light.css');
    const [wide = 0, glow = 0] = ['wide', 'glow'].map((name) =>
      Number(
        new RegExp(`EDGE31 = \\{[^}]*\\b${name}: (\\d+)`, 'u').exec(read('motion/cards/edge-light.ts'))?.[1],
      ),
    );
    expect(css).toContain(`border: ${String(wide)}px solid var(--edge, `);
    expect(css).toContain(`inset: -${String(glow)}px;\n    padding: ${String(glow + wide)}px;`);
  });

  it('is every search box the operator has', () => {
    expect(read('motion/answers/answers-bindings.ts')).toContain(
      `SEARCHES31 = "input[type='search'], [role='search'] input, input[data-search]";`,
    );
    for (const path of [
      'operator/layout/PresentationList.tsx',
      'shastra/ShastraPanel.tsx',
      'shastra/PassagePicker.tsx',
      'appearance/AppearanceDialog.tsx',
      'help/GuidesDialog.tsx',
      'help/ManualDialog.tsx',
      'help/ReportDialog.tsx',
      'library/import/KirtanBundleExport.tsx',
      'lower-thirds/studio/FindBox.tsx',
      'playlists/add/AddVideoDialog.tsx',
      'playlists/add/TemplateDialogs.tsx',
      'access-list/AccessListApp.tsx',
    ])
      expect(read(path), path).toContain('type="search"');
    for (const path of ['playlists/panel/PlaylistFind.tsx', 'editor/tools/FindPanel.tsx'])
      expect(read(path), path).toContain('role="search"');
    expect(read('editor/tools/MediaPicker.tsx')).toContain('data-search=""');
    // Each window that has one of them moves by the one motion of the app's windows, which has the light.
    expect(read('ui/buttons/use-console-motion.ts')).toContain('installSearchLight31(doc)');
  });
});
