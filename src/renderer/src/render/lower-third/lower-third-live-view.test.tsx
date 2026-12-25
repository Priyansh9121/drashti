import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import reference from '../../../../shared/__fixtures__/ui29-lower-third-tier-reference.json';
import { LOWER_THIRD_TEMPLATES } from '../../../../shared/lower-thirds/templates/lower-third-templates';
import { LowerThirdView } from './LowerThirdView';

vi.mock('./max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

describe('every saved alpha28 template in the final output tier lifecycle', () => {
  it.each(reference.rows)('$id: paints saved content under the canonical $tier policy', (row) => {
    const template = LOWER_THIRD_TEMPLATES.find((t) => t.id === row.id);
    if (!template) throw new Error('Every original template remains available');
    const input = {
      ...template.input,
      lines: ['Saved user words', 'શ્રી સ્વામિનારાયણ'],
      logo: { media: 'user-logo' },
    };
    const before = JSON.stringify(input);
    const html = renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer: { id: 'saved-copy', ...input, shownAt: 0 },
        off: null,
        canvas: { width: 1920, height: 1080 },
        place: 'hall',
        frozenAt: 20000,
      }),
    );
    expect(html).toContain(`data-lt-live-tier="${row.tier}"`);
    expect(html.includes('data-lt-live-ornament=')).toBe(row.tier !== 'standard');
    expect(html.replace(/<[^>]*>/gu, '')).toContain('Saved user words');
    expect(html.replace(/<[^>]*>/gu, '')).toContain('શ્રી સ્વામિનારાયણ');
    expect(html.match(/data-lt-logo=/gu)).toHaveLength(1);
    expect(html).toContain('drashti-media://media/user-logo');
    expect(JSON.stringify(input)).toBe(before);
  });
});
