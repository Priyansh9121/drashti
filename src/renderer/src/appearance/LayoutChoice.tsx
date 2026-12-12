import { useId } from 'react';
import type { Layout } from '../../../shared/appearance/appearances';
import { Badge } from '../ui/Badge';
import { cx } from '../ui/cx';
import { radioKeys, radioTabIndex } from '../ui/radio';
import { chooseLayout } from './appearance-store';
import { LayoutPreview } from './LayoutPreview';

const LAYOUT_CHOICES: readonly { id: Layout; name: string; words: string }[] = [
  {
    id: 'saral',
    name: 'Saral',
    words: 'Calm and warm: soft corners, a warm light on what you point at, and titles in a book’s serif.',
  },
  {
    id: 'ek',
    name: 'Ek',
    words: 'Open and friendly: rounded panels resting on a warm ground, and round, bold titles.',
  },
  {
    id: 'rekha',
    name: 'Rekha',
    words: 'Ruled and precise: near-square corners, fine lines between things, and crisp titles.',
  },
];

/**
 * The Layout (alpha.28 UI pass, the owner's "we put layout selection as well"): how Drashti's own windows are drawn,
 * in whichever appearance. Saral is the first choice. It changes at once, never moving, and changes no part of how
 * Drashti works; the screens in the hall, the stream and the phones never change with it.
 */
export function LayoutChoice({ layout }: { layout: Layout }) {
  const titleId = useId();
  const ids = LAYOUT_CHOICES.map((l) => l.id);
  const choose = (id: Layout) => {
    if (id !== layout) void chooseLayout(id);
  };
  return (
    <section aria-labelledby={titleId} className="space-y-2" data-testid="appearance-layout">
      <h3
        id={titleId}
        data-section-title=""
        className="text-2xs font-bold tracking-wider text-heading uppercase"
      >
        Layout
      </h3>
      <div
        role="radiogroup"
        aria-labelledby={titleId}
        className="grid gap-2 sm:grid-cols-3"
        onKeyDown={radioKeys(ids, layout, choose)}
      >
        {LAYOUT_CHOICES.map((l, i) => {
          const checked = l.id === layout;
          return (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={radioTabIndex(checked, i, true)}
              data-testid={`layout-choice-${l.id}`}
              data-layout-choice={l.id}
              onClick={() => {
                choose(l.id);
              }}
              className={cx(
                'flex flex-col gap-1 rounded-lg border-2 bg-panel-2 p-2 text-left transition-colors',
                checked ? 'border-accent' : 'border-line hover:border-field',
              )}
            >
              <LayoutPreview layout={l.id} />
              <span className="flex items-center gap-2">
                <span className="font-bold text-fg">{l.name}</span>
                {checked && <Badge tone="info">Chosen</Badge>}
              </span>
              <span className="text-xs text-muted">{l.words}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted">
        Every layout works with every appearance. Only how Drashti’s own windows are drawn changes: nothing
        works differently, and the screens in the hall and the phones stay as they are.
      </p>
    </section>
  );
}
