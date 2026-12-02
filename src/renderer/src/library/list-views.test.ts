import { describe, expect, it } from 'vitest';
import type { LibraryFilters } from './KirtanFilters';
import { mediaView, presentationsView } from './list-views';

const NONE: LibraryFilters = { category: null, kavi: null, raag: null, occasion: null };

describe('a filter is a view of its own for the lists’ structural motion (review S4 of s60-motion)', () => {
  // useListMotion slides and fades rows whose membership changed within one view, and starts a fresh snapshot when the
  // view changes: the rows a filter lets in or out appear and go at once, as a tab's or a search's do, never as if
  // they had been added to or taken out of the library.
  it('setting, changing or clearing a kirtan filter is another view', () => {
    const views = [
      NONE,
      { ...NONE, raag: 'Raag A' },
      { ...NONE, raag: 'Raag B' },
      { ...NONE, raag: 'Raag B', kavi: 'Kavi A' },
      { ...NONE, occasion: 'Occasion A' },
    ].map((f) => presentationsView('presentations', false, f));
    expect(new Set(views).size).toBe(views.length);
  });

  it('keeps one filter’s value apart from another field’s', () => {
    expect(presentationsView('presentations', false, { ...NONE, category: 'A' })).not.toBe(
      presentationsView('presentations', false, { ...NONE, kavi: 'A' }),
    );
  });

  it('is the same view for the same tab, search and filters, so a membership change within it still moves', () => {
    const f = { ...NONE, raag: 'Raag A' };
    expect(presentationsView('presentations', false, f)).toBe(
      presentationsView('presentations', false, { ...f }),
    );
    expect(presentationsView('presentations', true, NONE)).not.toBe(
      presentationsView('presentations', false, NONE),
    );
    expect(presentationsView('books', false, NONE)).not.toBe(presentationsView('presentations', false, NONE));
  });

  it('makes Media’s From the drop folder filter another view', () => {
    expect(mediaView(true)).not.toBe(mediaView(false));
    expect(mediaView(false)).toBe(mediaView(false));
  });
});
