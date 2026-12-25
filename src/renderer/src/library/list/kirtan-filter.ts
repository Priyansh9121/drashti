import { create } from 'zustand';
import type { PresentationSummary } from '../../../../shared/library/library';

/*
 * Filtering the library by kirtan details: category, kavi, raag and
 * occasion. While any is set, the list shows only the kirtans that have
 * every one of them.
 */

export interface LibraryFilters {
  category: string | null;
  kavi: string | null;
  raag: string | null;
  occasion: string | null;
}

export const NO_FILTERS: LibraryFilters = { category: null, kavi: null, raag: null, occasion: null };

export const useFilters = create<{ open: boolean; f: LibraryFilters }>(() => ({
  open: false,
  f: NO_FILTERS,
}));

export const filtering = (f: LibraryFilters): boolean => Object.values(f).some((v) => v !== null);

/** The presentations these filters let through (all of them when none is set). */
export function applyFilters(list: readonly PresentationSummary[], f: LibraryFilters): PresentationSummary[] {
  if (!filtering(f)) return [...list];
  return list.filter((p) => {
    const k = p.kirtan;
    if (!k) return false;
    return (
      (f.category === null || k.category === f.category) &&
      (f.kavi === null || k.kavi === f.kavi) &&
      (f.raag === null || k.raag === f.raag) &&
      (f.occasion === null || k.occasions.includes(f.occasion))
    );
  });
}
