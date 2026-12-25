import '../../ui/buttons/hit-areas';
import { choiceCard } from '../../ui/buttons/choice';
import { cx } from '../../ui/drawing/cx';
import { radioKeys, radioTabIndex } from '../../ui/buttons/radio';

/* A row of small choices as one radio group (one Tab stop; the arrows move the choice): the studio's (Part 16). */

/** One radio group of small choices. */
export function Choices<T extends string>({
  label,
  choices,
  value,
  names,
  onChoose,
  testId,
  className,
}: {
  label: string;
  choices: readonly T[];
  value: T | null;
  names: Record<T, string>;
  onChoose: (choice: T) => void;
  testId: string;
  className?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="d-label" id={`${testId}-label`}>
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={`${testId}-label`}
        className={cx('flex flex-wrap gap-1', className)}
        data-testid={testId}
        onKeyDown={value === null ? undefined : radioKeys(choices, value, onChoose)}
      >
        {choices.map((c, i) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={c === value}
            tabIndex={radioTabIndex(c === value, i, value !== null)}
            data-choice={c}
            // One choice card (X4): its fill and edge answer the pointer, not only its words' colour.
            {...choiceCard(
              c === value,
              cx('min-h-8 px-2.5 py-1 text-sm', c === value ? 'text-fg' : 'text-muted hover:text-fg'),
              'chip',
            )}
            onClick={() => {
              onChoose(c);
            }}
          >
            {names[c]}
          </button>
        ))}
      </div>
    </div>
  );
}
