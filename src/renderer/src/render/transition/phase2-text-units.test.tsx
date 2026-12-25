import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Phase2TextUnits } from './phase2-text-units';

describe('the approved text-unit output markup', () => {
  it('keeps new rework words inline and preserves native whitespace/Indic words without forced nowrap', () => {
    const html = renderToStaticMarkup(
      <Phase2TextUnits text="  Name · નામ ભૂમિકા  " locale="gu" unit="word" paintOnly />,
    );
    expect(html).toContain('data-rework-word=""');
    expect(html).toContain('display:inline');
    expect(html).not.toMatch(
      /display:inline-block|white-space:nowrap|transform:|overflow:hidden|line-height:/u,
    );
    expect(html.replace(/<[^>]*>/gu, '')).toBe('  Name · નામ ભૂમિકા  ');
  });
  it('gives whole Gujarati graphemes their own paint face without splitting their marks', () => {
    const html = renderToStaticMarkup(
      <Phase2TextUnits text="શ્રી સ્વામિનારાયણ" locale="gu" unit="grapheme" />,
    );
    expect(html).toContain('data-reveal-grapheme=""');
    expect(html).toMatch(/data-reveal-grapheme=""[^>]*>શ્રી<\/span>/u);
    expect(html).toContain('white-space:nowrap');
    expect(html).not.toMatch(/overflow:hidden|line-height:|height:/u);
  });
  it('keeps word spaces outside the movable face and preserves all punctuation and visible text', () => {
    const html = renderToStaticMarkup(<Phase2TextUnits text="Grace, then peace." locale="en" unit="word" />);
    expect(html).toMatch(/data-reveal-word=""[^>]*>Grace,<\/span> /u);
    expect(html.replace(/<[^>]*>/gu, '')).toBe('Grace, then peace.');
    expect(html).toContain('display:inline-block');
  });
  it('preserves leading indentation outside the moving word face', () => {
    const html = renderToStaticMarkup(
      <Phase2TextUnits text="  Grace,   then peace.  " locale="en" unit="word" />,
    );
    expect(html).toMatch(/^ {2}<span[^>]*data-reveal-word=""[^>]*>Grace,<\/span> {3}/u);
    expect(html.replace(/<[^>]*>/gu, '')).toBe('  Grace,   then peace.  ');
  });
  it('leaves Hebrew and Arabic words in the line, whole, so they stand from the right with their letters joined', () => {
    for (const unit of ['word', 'grapheme'] as const) {
      const html = renderToStaticMarkup(<Phase2TextUnits text="كلمات تجريبية فقط!" unit={unit} />);
      expect(html).not.toMatch(/inline-block/u);
      expect(html.match(/<span/gu)).toHaveLength(3);
      expect(html.split(`data-reveal-${unit}=""`)).toHaveLength(4);
      expect(html.replace(/<[^>]*>/gu, '')).toBe('كلمات تجريبية فقط!');
    }
  });
});
