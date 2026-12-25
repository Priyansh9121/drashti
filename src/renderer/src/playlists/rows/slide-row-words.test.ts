import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { OrderedSlide } from '../../../../shared/playlists/order';
import { SlideRow, type SlideRowProps } from './SlideRow';

/*
 * What a slide's card says first (alpha.31): every card said the presentation's name, cut to "Placeholder Ki…", over the
 * slide's own words in small grey ones, and a volunteer picks a slide by its words. Placeholder content only.
 */

const at: OrderedSlide = {
  position: 1,
  occurrence: 0,
  group: { id: 'placeholder-group', name: 'Verse 1', color: '#aa5500' },
  slide: {
    id: 'placeholder-slide',
    index: 1,
    label: '',
    notes: '',
    slide: { id: 'placeholder-slide', width: 1920, height: 1080, background: null, elements: [] },
    cues: [],
    transition: null,
    autoAdvanceMs: null,
    macroId: null,
  },
};
const drawn = (props: Partial<SlideRowProps> = {}) =>
  renderToStaticMarkup(
    createElement(SlideRow, {
      number: 2,
      label: 'Placeholder Kirtan_2',
      line: 'Placeholder first verse',
      at,
      firstOfRun: true,
      live: false,
      onClick: vi.fn(),
      ...props,
    }),
  );
/** A part's classes. */
const classes = (html: string, part: string): string[] =>
  (
    new RegExp(`<span(?=[^>]*data-testid="${part}")[^>]*class="([^"]*)"`, 'u').exec(html)?.[1] ?? `no ${part}`
  ).split(' ');
const STRONG = ['text-sm', 'font-medium'];

describe('a slide’s card says the slide’s own words first', () => {
  it('alone in the library, where the name stands above the slides', () => {
    const html = drawn();
    expect(classes(html, 'slide-line')).toEqual(expect.arrayContaining(['order-first', ...STRONG]));
    expect(classes(html, 'slide-label')).toContain('hidden');
    expect(html).toContain('data-testid="slide-group"');
  });

  it('with its name under them, quiet, in a playlist, where several presentations stand together', () => {
    const html = drawn({ itemId: 'placeholder-item' });
    expect(classes(html, 'slide-line')).toEqual(expect.arrayContaining(['order-first', ...STRONG]));
    expect(classes(html, 'slide-label')).toContain('text-muted');
    expect(classes(html, 'slide-label')).not.toContain('hidden');
    expect(classes(html, 'slide-label')).not.toContain('font-medium');
    // Its quiet words fell to 5.6:1 on LIVE's plate in some colours.
    expect(classes(drawn({ itemId: 'placeholder-item', live: true }), 'slide-label')).not.toContain(
      'text-muted',
    );
  });

  it('but a slide without words, a picture’s or a PDF’s page, keeps its name as the strong line', () => {
    for (const itemId of [undefined, 'placeholder-item']) {
      const html = drawn({ line: '', itemId });
      expect(classes(html, 'slide-label')).toEqual(['truncate', ...STRONG]);
      expect(html).not.toContain('data-testid="slide-line"');
    }
  });

  it('and leaves the filmstrip’s small card, which hides the name by itself, as it was', () => {
    const html = drawn({ compact: true });
    expect(classes(html, 'slide-line')).toEqual(['block', 'truncate', 'py-px', 'text-xs', 'text-muted']);
    expect(classes(html, 'slide-label')).toEqual(['truncate', ...STRONG]);
  });

  it('while a screen reader hears the name, the words and the section as before', () => {
    expect(drawn()).toContain('aria-label="Placeholder Kirtan_2: Placeholder first verse, Verse 1"');
  });
});
