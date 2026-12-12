import { useId } from 'react';
import type { Layout } from '../../../shared/appearance/appearances';
import { ChosenMark, choiceCard } from '../ui/choice';
import { DialogSectionTitle } from '../ui/DialogSectionTitle';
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
 * Drashti works; the screens in the hall, the stream and the phones never change with it. Its cards are the window's
 * one choice card (P6, ui/choice.ts: chosen by a ring in the look's second colour and a tick, never bold), under the
 * window's section title, first among the short settings (AppearanceDialog's top block).
 */
export function LayoutChoice({ layout }: { layout: Layout }) {
  const titleId = useId();
  const ids = LAYOUT_CHOICES.map((l) => l.id);
  const choose = (id: Layout) => {
    if (id !== layout) void chooseLayout(id);
  };
  return (
    <section aria-labelledby={titleId} className="space-y-2" data-testid="appearance-layout">
      <DialogSectionTitle id={titleId}>Layout</DialogSectionTitle>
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
              {...choiceCard(checked, 'flex flex-col gap-1 p-2')}
            >
              <LayoutPreview layout={l.id} />
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 font-bold text-fg">{l.name}</span>
                <ChosenMark chosen={checked} />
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
