import { expect, it } from 'vitest';
import { parseAuthoredMarkup30 } from './authored-markup-30';
it('decodes once after tokenization, retaining literal markup and Gujarati graphemes as text', () => {
  expect(
    parseAuthoredMarkup30('<div>&lt;script&gt;કિરણ &amp; &#x1f600;&lt;/script&gt; &amp;lt;</div>'),
  ).toEqual([{ tag: 'div', attributes: {}, children: ['<script>કિરણ & 😀</script> &lt;'] }]);
});
it('retains trusted SVG and quoted greater-than attributes without a DOM', () => {
  expect(
    parseAuthoredMarkup30(
      '<svg viewBox="0 0 10 10"><path d="M 1 2"/><g style="--label: a > b;"><circle r="3"/></g></svg>',
    ),
  ).toEqual([
    {
      tag: 'svg',
      attributes: { viewBox: '0 0 10 10' },
      children: [
        { tag: 'path', attributes: { d: 'M 1 2' }, children: [] },
        {
          tag: 'g',
          attributes: { style: '--label: a > b;' },
          children: [{ tag: 'circle', attributes: { r: '3' }, children: [] }],
        },
      ],
    },
  ]);
});
