import {
  isPhase2Transition,
  PHASE2_PACES,
  phase2PaceOf,
  withPhase2Pace,
  type Phase2Pace,
} from '../../../shared/phase2-transition-registry';
import { Field, Select } from '../ui/Field';

/*
 * A transition's pace (alpha.29, DIRECTION §5, "every transition offers Quick, Steady and Slow"): a preset over its
 * length, beside the seconds it takes. Choosing one sets those seconds (phase2TransitionPace); typing other seconds
 * shows "Other". What is saved is the length, so the pace goes and comes back with the deck, the presentation or the
 * Repeat playlist. Its words are readable by 600 ms at every pace. Each of alpha.29's new kinds offers it; Cut and the
 * 27 kept from alpha.28 keep their seconds only.
 */

/** A pace's words, in English and in Gujarati. */
export const PACE_WORDS: Record<Phase2Pace | 'other', { en: string; gu: string }> = {
  quick: { en: 'Quick', gu: 'ઝડપી' },
  steady: { en: 'Steady', gu: 'મધ્યમ' },
  slow: { en: 'Slow', gu: 'ધીમી' },
  other: { en: 'Other', gu: 'અન્ય' },
};

/** The control's name, in English and in Gujarati. */
export const PACE_NAME = { en: 'Pace', gu: 'ગતિ' } as const;

/** A choice as it reads in the list: "Quick (ઝડપી)", as "Doors (Dwaar)" names its kind. */
export const paceChoiceWords = (pace: Phase2Pace | 'other'): string =>
  `${PACE_WORDS[pace].en} (${PACE_WORDS[pace].gu})`;

/** Whether a transition offers a pace. */
export const offersPace = (transition: { kind: string } | null | undefined): boolean =>
  transition !== null && transition !== undefined && isPhase2Transition(transition.kind);

/** The pace as a list: Quick, Steady or Slow, and Other while its seconds are none of them. */
export function PaceSelect<T extends { kind: string; durationMs: number }>({
  transition,
  onChange,
  testId,
  className,
}: {
  transition: T;
  onChange: (transition: T) => void;
  testId: string;
  className?: string;
}) {
  const pace = phase2PaceOf(transition);
  return (
    <Select
      className={className}
      data-testid={testId}
      value={pace ?? 'other'}
      onChange={(e) => {
        const chosen = PHASE2_PACES.find((p) => p === e.target.value);
        if (chosen) onChange(withPhase2Pace(transition, chosen));
      }}
    >
      {PHASE2_PACES.map((p) => (
        <option key={p} value={p}>
          {paceChoiceWords(p)}
        </option>
      ))}
      {pace === null && (
        <option value="other" disabled>
          {paceChoiceWords('other')}
        </option>
      )}
    </Select>
  );
}

/** The pace with its name, laid out as the seconds' "Taking" beside it is; nothing for a transition without paces. */
export function PaceField<T extends { kind: string; durationMs: number }>({
  transition,
  onChange,
  testId,
  className,
  layout = 'inline',
}: {
  transition: T;
  onChange: (transition: T) => void;
  testId: string;
  className?: string;
  layout?: 'stack' | 'inline';
}) {
  if (!offersPace(transition)) return null;
  return (
    <Field
      layout={layout}
      className={className}
      label={
        <>
          {PACE_NAME.en} <span lang="gu">({PACE_NAME.gu})</span>
        </>
      }
    >
      <PaceSelect
        className={layout === 'inline' ? 'flex-1' : 'w-full'}
        transition={transition}
        onChange={onChange}
        testId={testId}
      />
    </Field>
  );
}
