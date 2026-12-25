import '../../ui/buttons/hit-areas';
import { useState } from 'react';
import {
  hasQuickWord,
  type QuickWord,
  toggleQuickWord,
} from '../../../../shared/lower-thirds/templates/lower-third-search';
import { choiceCard } from '../../ui/buttons/choice';
import { cx } from '../../ui/drawing/cx';

/**
 * Quick words under a search box (Session 58): one press puts its word in the box (taking the place of another of
 * its group: Slow that of Quick), pressed again takes it out; pressed while the box has it. One Tab stop, the arrows
 * move along them, as a toolbar's.
 */
export function QuickWords({
  words,
  query,
  onQuery,
  testId,
}: {
  words: readonly QuickWord[];
  query: string;
  onQuery: (query: string) => void;
  testId: string;
}) {
  const [stop, setStop] = useState(0);
  return (
    <div
      role="toolbar"
      aria-label="Quick words"
      data-testid={testId}
      data-targets31=""
      className="flex flex-wrap gap-1"
      onKeyDown={(e) => {
        const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
        const i = buttons.findIndex((b) => b === document.activeElement);
        const next =
          e.key === 'ArrowRight'
            ? i + 1
            : e.key === 'ArrowLeft'
              ? i - 1
              : e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? buttons.length - 1
                  : null;
        const button = next === null ? undefined : buttons[(next + buttons.length) % buttons.length];
        if (!button) return;
        e.preventDefault();
        button.focus();
      }}
    >
      {words.map((w, i) => {
        const on = hasQuickWord(query, w);
        return (
          <button
            key={w.word}
            type="button"
            aria-pressed={on}
            tabIndex={i === Math.min(stop, words.length - 1) ? 0 : -1}
            data-word={w.word}
            {...choiceCard(
              on,
              cx('min-h-7 px-2 py-0.5 text-xs', on ? 'text-fg' : 'text-muted hover:text-fg'),
              'chip',
            )}
            onFocus={() => {
              setStop(i);
            }}
            onClick={() => {
              onQuery(toggleQuickWord(query, w, words));
            }}
          >
            {w.name}
          </button>
        );
      })}
    </div>
  );
}
