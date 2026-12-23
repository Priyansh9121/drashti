import { useId } from 'react';
import type { ArrangementChoiceProps } from '../../../shared/appearance/arrangements';
import { arrangementChoices } from '../operator/arrangement-grid';
import { ChosenMark, choiceCard } from '../ui/choice';
import { DialogSectionTitle } from '../ui/DialogSectionTitle';
import { radioKeys, radioTabIndex } from '../ui/radio';

/** Controlled independently of the existing Saral/Ek/Rekha Layout and the operator Motion choice. */
export function ArrangementChoice({ arrangement, onChoose }: ArrangementChoiceProps) {
  const titleId = useId();
  const choices = arrangementChoices().filter((choice) => choice.id === 'console');
  const choose = (id: ArrangementChoiceProps['arrangement']) => {
    if (id !== arrangement) void onChoose(id);
  };
  return (
    <section
      id="arrangement"
      aria-labelledby={titleId}
      className="space-y-2"
      data-testid="appearance-arrangement"
    >
      <DialogSectionTitle id={titleId}>Arrangement</DialogSectionTitle>
      <div
        role="radiogroup"
        aria-labelledby={titleId}
        className="grid gap-2 sm:grid-cols-2"
        onKeyDown={radioKeys(
          choices.map((choice) => choice.id),
          arrangement,
          choose,
        )}
      >
        {choices.map((choice, index) => {
          const checked = choice.id === arrangement;
          return (
            <button
              key={choice.id}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={radioTabIndex(checked, index, true)}
              data-testid={`arrangement-choice-${choice.id}`}
              data-tilt31=""
              data-arrangement-choice={choice.id}
              onClick={() => choose(choice.id)}
              {...choiceCard(checked, 'flex flex-col gap-1 p-2')}
            >
              <span className="flex items-center gap-2">
                <span className="text-xs text-muted" aria-hidden="true">
                  {choice.letter}
                </span>
                <span className="min-w-0 flex-1 font-bold text-fg">{choice.name}</span>
                <ChosenMark chosen={checked} />
              </span>
              <span className="text-xs text-muted">{choice.words}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
