import { useState } from 'react';
import { Field, NumberInput } from '../ui/panels/Field';

/**
 * A number to type: in the stage layout editor a box's place and size, its words' size, how many items it lists, its
 * line's width; in Edit Video a crop, a fade, a share of the picture. What is typed shows while the field has the
 * keyboard, and `onChange` has it at once, to keep within what it allows; leaving the field shows what was taken.
 * Session 53 made it for the place and size (each figure was taken as it came, so a size begun below the smallest was
 * made the smallest before its next figure); Session 54 for the Text size (G4: "4" became 8) and, in Part A's review,
 * a line's width and how many items (Backspace then 8 gave 38, the figure before put back between the two).
 */
export function TypedNumber({
  value,
  testId,
  onChange,
  ...input
}: TypedNumberProps & {
  /** Its own name, where it stands in a field beside another control (its number spoken with the field's name). */
  id?: string;
  'aria-label'?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <NumberInput
      {...input}
      value={draft ?? String(value)}
      data-testid={testId}
      onFocus={() => {
        setDraft(String(value));
      }}
      onBlur={() => {
        setDraft(null);
      }}
      onChange={(e) => {
        setDraft(e.target.value);
        const v = e.target.valueAsNumber;
        if (Number.isFinite(v)) onChange(v);
      }}
    />
  );
}

/** The same under its name. */
export function TypedNumberField({ label, ...number }: TypedNumberProps & { label: string }) {
  return (
    <Field label={label}>
      <TypedNumber {...number} />
    </Field>
  );
}

interface TypedNumberProps {
  value: number;
  /** The smallest it takes: its arrows stop there. */
  min?: number;
  /** The largest it takes: its arrows stop there. */
  max?: number;
  /** How far its arrows step (1 unless given: 0.5 for a line's width). */
  step?: number;
  /** Written after it ("px"), or nothing. */
  unit?: string;
  testId?: string;
  onChange: (value: number) => void;
}
