import { captureKirtanFilter30 } from './filter-motion';
import { useId, useMemo } from 'react';
import { Button } from '../../ui/buttons/Button';
import { Select } from '../../ui/panels/Field';
import { plural } from '../../ui/drawing/text';
import { applyFilters, filtering, type LibraryFilters, NO_FILTERS, useFilters } from './kirtan-filter';
import { shownPresentations, useLibrary } from './library-store';

export function toggleFilters(): void {
  useFilters.setState((s) => ({ open: !s.open || filtering(s.f) }));
}

export function clearFilters(): void {
  useFilters.setState({ f: NO_FILTERS });
}

/** One of the filters set: what the list no longer shows is marked no more, so Delete never takes it out of sight. */
export function setFilter(key: keyof LibraryFilters, value: string | null): void {
  useFilters.setState((s) => ({ f: { ...s.f, [key]: value } }));
  const shown = new Set(shownPresentations().map((p) => p.id));
  useLibrary.setState((s) => ({
    marked: s.marked.filter((id) => shown.has(id)),
    anchorId: s.anchorId !== null && shown.has(s.anchorId) ? s.anchorId : null,
  }));
}

const FIELDS = [
  ['category', 'Category'],
  ['kavi', 'Kavi'],
  ['raag', 'Raag'],
  ['occasion', 'Occasion'],
] as const;

/** The filters, each with the values the library's kirtans have. */
export function KirtanFilters() {
  const open = useFilters((s) => s.open);
  const f = useFilters((s) => s.f);
  const presentations = useLibrary((s) => s.presentations);
  const id = useId();
  const values = useMemo(() => {
    const sets = {
      category: new Set<string>(),
      kavi: new Set<string>(),
      raag: new Set<string>(),
      occasion: new Set<string>(),
    };
    for (const p of presentations) {
      const k = p.kirtan;
      if (!k) continue;
      if (k.category) sets.category.add(k.category);
      if (k.kavi) sets.kavi.add(k.kavi);
      if (k.raag) sets.raag.add(k.raag);
      for (const o of k.occasions) sets.occasion.add(o);
    }
    const sorted = (s: Set<string>) =>
      [...s].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
    return {
      category: sorted(sets.category),
      kavi: sorted(sets.kavi),
      raag: sorted(sets.raag),
      occasion: sorted(sets.occasion),
    };
  }, [presentations]);
  const count = useMemo(() => applyFilters(presentations, f).length, [presentations, f]);
  if (!open && !filtering(f)) return null;
  return (
    <div
      className="space-y-1.5 px-2 pb-2"
      data-testid="kirtan-filters"
      role="group"
      aria-label="Filter the kirtans"
    >
      <div className="grid grid-cols-2 gap-1.5">
        {FIELDS.map(([key, label]) => (
          <label
            key={key}
            className="flex min-w-0 flex-col gap-0.5 text-2xs font-medium text-muted"
            htmlFor={`${id}-${key}`}
          >
            {label}
            <Select
              id={`${id}-${key}`}
              data-testid={`filter-${key}`}
              className="h-7 min-w-0 text-xs"
              value={f[key] ?? ''}
              onChange={(e) => {
                captureKirtanFilter30(e.currentTarget.ownerDocument);
                setFilter(key, e.target.value === '' ? null : e.target.value);
              }}
            >
              <option value="">Any</option>
              {values[key].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </label>
        ))}
      </div>
      {filtering(f) && (
        <p className="flex items-center gap-2 text-xs text-muted" role="status" data-testid="filter-count">
          <span className="flex-1">{plural(count, 'kirtan')} with these details</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={(e) => {
              captureKirtanFilter30(e.currentTarget.ownerDocument);
              clearFilters();
            }}
          >
            Clear filters
          </Button>
        </p>
      )}
    </div>
  );
}
