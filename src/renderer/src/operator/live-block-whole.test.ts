import { describe, expect, it } from 'vitest';

/*
 * A section scrolled into view under LIVE is wholly in view on Windows (rehearsal 2's Windows red, motion.spec:1133: the
 * legacy live tools' Video inputs section 0.9975 in view). LIVE's 16:9 picture is as wide as the column's controls, so at
 * most widths it is a fraction of a pixel tall (9 × width / 16), and the rest under the block (live-rest) starts on that
 * fraction (CI Windows' 10 px scrollbars: .375 px). Windows scrolls by whole pixels only, so a section brought into view
 * at the rest's end (block: 'nearest') stayed that fraction under its edge. Both scrollers keep a pixel of scroll
 * padding: whatever brings a section into view stops a pixel inside the edge, and the whole pixel the scroll lands on
 * can only bring it further in. The block's own height is untouched: what it gives of its spacing is measured to the
 * fraction of a pixel (remainderGive; a28-ui-live-size's 28.5 px at 1400 × 700). The column's code as text (as
 * tools-ui29.test.ts reads it: no Node in a renderer's test).
 */

const sources = import.meta.glob<string>('./LiveColumn.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The opening tag (from its `<` to its `>`) of the JSX element whose attributes hold `marker`. */
function openingTag(code: string, marker: string): string {
  const at = code.indexOf(marker);
  if (at < 0) return '';
  return code.slice(code.lastIndexOf('<', at), code.indexOf('>', at) + 1);
}

describe('a section scrolled into view under LIVE is wholly in view where scrolling lands on whole pixels', () => {
  const code = sources['./LiveColumn.tsx'] ?? '';

  it('both scrollers (the whole column and the rest under LIVE) keep a pixel of scroll padding at each edge', () => {
    expect(code, 'LiveColumn.tsx read').not.toBe('');
    expect(openingTag(code, 'data-testid="live-scroll"')).toContain('scroll-py-px');
    expect(openingTag(code, 'data-testid="live-rest"')).toContain('scroll-py-px');
  });

  it('LIVE’s block keeps its own height, measured to the fraction of a pixel by what it gives', () => {
    const block = openingTag(code, 'data-testid="live-still"');
    expect(block).toContain('data-live-block');
    expect(block).not.toContain('calc-size');
    expect(block).not.toMatch(/\bh-\[/u);
  });
});
