import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
import { templateReadingLayout29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-reading';
import { TemplateReadingPlane29 } from './template-reading-plane';

const design = TEMPLATE_DESIGNS_29[0];
if (!design) throw new Error('Actual template fixture missing');
const saved = ['A'.repeat(120), 'ગુજરાતી શબ્દો <>&', 'Saved third line'];
const layout = templateReadingLayout29(design.scene, saved);
if (!layout) throw new Error('Native layout fixture missing');
const props = {
  layout,
  look: design.template.input.look,
  originalLook: design.template.input.look,
  canvas: { width: 1280, height: 720 },
  reference: { width: 1280, height: 720 },
};

describe('native template reading plane without an item or motion mount', () => {
  it('draws all saved words as native escaped text with own floor and no clip, truncation or SVG glyphs', () => {
    const html = renderToStaticMarkup(<TemplateReadingPlane29 {...props} />);
    expect(html).toContain(saved[0]);
    expect(html).toContain('ગુજરાતી શબ્દો &lt;&gt;&amp;');
    expect(html).toContain('Saved third line');
    expect(html.match(/data-lt29-role="words"/gu)).toHaveLength(3);
    expect(html.match(/data-lt29-role="ground"/gu)).toHaveLength(3);
    expect(html).toContain('overflow-wrap:anywhere');
    expect(html).toContain('white-space:pre-wrap');
    expect(html).toContain('lang="gu"');
    expect(html).not.toMatch(/<(svg|text|canvas|img|video)\b/u);
    expect(html).not.toContain('overflow:hidden');
    expect(html).not.toContain('text-overflow:ellipsis');
  });
  it('applies native saved font, weight, size, align, bottom and colours while leaving source unchanged', () => {
    const before = JSON.stringify(props);
    const html = renderToStaticMarkup(
      <TemplateReadingPlane29
        {...props}
        look={{
          ...props.look,
          font: 'Mukta',
          weight: 400,
          size: 9,
          align: 'right',
          bottom: 18,
          text: '#aabbcc',
          band: '#112233',
        }}
      />,
    );
    expect(html).toContain('Mukta');
    expect(html).toContain('Noto Sans Gujarati');
    expect(html).toContain('font-weight:400');
    expect(html).toContain('font-size:64px');
    expect(html).toContain('text-align:right');
    // The added native third line first lifts this source's432px name anchor; the saved10% adds72px.
    expect(html).toContain('top:360px');
    expect(html).toContain('color:#aabbcc');
    expect(html).toContain('background:#112233');
    expect(JSON.stringify(props)).toBe(before);
  });
  it('renders only the supplied user-logo element above paint and binds it to the first word/floor', () => {
    const html = renderToStaticMarkup(
      <TemplateReadingPlane29 {...props} userLogo={<img src="/user-media.png" alt="" />} />,
    );
    expect(html).toContain('data-lt29-role="logo"');
    expect(html).toContain('data-lt29-follows="words-0"');
    expect(html).toContain('data-lt29-ground="ground-0"');
    expect(html).toContain('src="/user-media.png"');
    expect(html).toContain('z-index:4');
    expect(html).not.toContain('Placeholder logo');
  });
});
