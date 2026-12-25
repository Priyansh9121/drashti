import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LOWER_THIRD_TEMPLATES } from '../../../../shared/lower-thirds/templates/lower-third-templates';
import { TemplateTile } from './TemplatePicker';

const found = LOWER_THIRD_TEMPLATES.find((t) => t.id === 'glint-plate');
if (!found) throw new Error('Glint plate is a template');
const template = found;
const draw = (reduce: boolean, active = false) =>
  renderToStaticMarkup(
    createElement(TemplateTile, {
      template,
      active,
      favourite: false,
      reduce,
      onPlay: () => undefined,
      onStop: () => undefined,
      onChoose: () => undefined,
      onFavourite: () => undefined,
    }),
  );

describe('a template tile under Reduce motion (the lead, 10 Dec 2026)', () => {
  it('shows its settled frame and a small Play preview button that plays it on demand', () => {
    const html = draw(true);
    expect(html).toContain(`aria-label="Play preview of ${template.name}"`);
    expect(html).not.toContain('data-preview-playing');
    // Played on demand (Play preview pressed), it plays as a hovered one does.
    expect(draw(true, true)).toContain('data-preview-playing="true"');
  });

  it('without Reduce motion has no Play preview button: a hover plays it, as before', () => {
    expect(draw(false)).not.toContain('Play preview');
  });
});
