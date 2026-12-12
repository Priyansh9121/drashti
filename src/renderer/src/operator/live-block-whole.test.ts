import { describe, expect, it } from 'vitest';

/*
 * LIVE's block ends on a whole pixel (rehearsal 2's Windows red, motion.spec:1133: the legacy live tools' Video inputs
 * section 0.9975 in view). Its 16:9 picture is as wide as the column's controls, so at most widths it is a fraction of
 * a pixel tall (9 × width / 16: CI Windows' 10 px scrollbars leave a width whose picture ends on half a pixel). The rest
 * under the block (live-rest) then starts on that fraction, so its height is one too, and Windows scrolls by whole pixels
 * only: a section scrolled into view at the rest's end stayed that fraction under its edge. The block rounds its own
 * height up to a whole pixel (calc-size), the picture still 16:9 at the controls' full width; what follows it starts on
 * a whole pixel. The column's code as text (as tools-ui29.test.ts reads it: no Node in a renderer's test).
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

describe('LIVE’s block ends on a whole pixel', () => {
  it('the block (live-still) rounds its own height up to a whole pixel, whatever its picture’s fraction', () => {
    const code = sources['./LiveColumn.tsx'] ?? '';
    expect(code, 'LiveColumn.tsx read').not.toBe('');
    const block = openingTag(code, 'data-testid="live-still"');
    expect(block).toContain('data-live-block');
    expect(block).toContain('h-[calc-size(auto,round(up,size,1px))]');
  });
});
