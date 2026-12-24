import { type SyntheticEvent, useId, useState } from 'react';
import type { SabhaFlow, SabhaFlowEdit, SabhaFlowItem } from '../../../shared/sabha-flow';
import { SABHA_FLOW_LIMITS, sameItem } from '../../../shared/sabha-flow';
import { cellHeader } from '../../../shared/sabha-flow-lines';
import { pulsePressed31 } from '../motion/pulse31';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field, TextInput } from '../ui/Field';
import { editFlow, numberFor } from './flow-store';

/*
 * Edit… and Add item… in the Sabha flow's read list (alpha.27, flowedit10; Pro Mode's): an item's number and each of
 * its parts, one field for each of the PDF's columns, named by the PDF's own headers ("Program", "Details", …; "Item"
 * for a numbered list). The PDF and its page never change: only the list, kept by Main with the flow (flow-store.ts
 * editFlow, one Undo). An added item starts with the number after the one above it ("4", or "3a": numberFor).
 */

/** What the dialog is for: the item at `at` edited, or a new one added at `at`. */
export type FlowItemTarget = { kind: 'edit'; at: number } | { kind: 'add'; at: number };

/** The list's columns, after the number: as many as its widest item has (the PDF's headers' when it has none left). */
export function itemColumns(flow: SabhaFlow): string[] {
  const widest = Math.max(0, ...flow.items.map((i) => i.cells.length));
  const count = Math.min(
    SABHA_FLOW_LIMITS.maxColumns,
    Math.max(1, widest > 0 ? widest : flow.headers.length - 1),
  );
  return Array.from({ length: count }, (_, c) => {
    const header = cellHeader(flow, c)?.trim();
    if (header !== undefined && header !== '') return header;
    return count === 1 ? 'Item' : `Part ${String(c + 1)}`;
  });
}

/** Said when an item is kept with no number. */
export const NEEDS_NUMBER = 'Give the item a number.';

/**
 * The change the dialog's words ask for: null when an edit changes nothing; NEEDS_NUMBER without a number. The words
 * are trimmed; an edited item keeps as many parts as it had (at least the list's columns).
 */
export function itemChange(
  flow: SabhaFlow,
  target: FlowItemTarget,
  no: string,
  cells: readonly string[],
): SabhaFlowEdit | null | typeof NEEDS_NUMBER {
  const number = no.trim();
  if (number === '') return NEEDS_NUMBER;
  const item: SabhaFlowItem = { no: number, cells: cells.map((c) => c.trim()) };
  if (target.kind === 'add') return { kind: 'add', at: target.at, item };
  const was = flow.items[target.at];
  if (was === undefined) return null;
  const length = Math.max(was.cells.length, item.cells.length);
  const edited: SabhaFlowItem = {
    no: number,
    cells: Array.from({ length }, (_, i) => item.cells[i] ?? was.cells[i] ?? ''),
  };
  // Trailing parts left empty that the item never had stay out.
  while (edited.cells.length > was.cells.length && edited.cells.at(-1) === '') edited.cells.pop();
  return sameItem(edited, was) ? null : { kind: 'edit', at: target.at, was, item: edited };
}

export function FlowItemDialog({
  flow,
  target,
  onClose,
}: {
  flow: SabhaFlow;
  target: FlowItemTarget;
  onClose: () => void;
}) {
  const columns = itemColumns(flow);
  const was = target.kind === 'edit' ? flow.items[target.at] : undefined;
  const [no, setNo] = useState(() => was?.no ?? numberFor(flow.items, target.at));
  const [cells, setCells] = useState<string[]>(() => columns.map((_, i) => was?.cells[i] ?? ''));
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formId = useId();
  const adding = target.kind === 'add';

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (saving) return;
    const change = itemChange(flow, target, no, cells);
    if (change === NEEDS_NUMBER) {
      setProblem(NEEDS_NUMBER);
      return;
    }
    if (change === null) {
      onClose();
      return;
    }
    setSaving(true);
    const refused = await editFlow(change);
    setSaving(false);
    if (refused === null) {
      pulsePressed31({ mine: true });
      onClose();
    } else setProblem(refused);
  };

  return (
    <Dialog
      title={adding ? 'Add an item to the Sabha flow' : `Edit item ${was?.no ?? ''}`}
      subtitle="Only Drashti’s list changes: the PDF stays as it is."
      size="sm"
      onClose={onClose}
      testId="flow-item-dialog"
      footer={
        <>
          <Button onClick={onClose} data-testid="flow-item-cancel">
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form={formId}
            disabled={saving}
            data-testid="flow-item-save"
          >
            {adding ? 'Add' : 'Save'}
          </Button>
        </>
      }
    >
      <form id={formId} className="flex flex-col gap-3" onSubmit={(e) => void submit(e)} noValidate>
        <Field label="Number" error={problem === NEEDS_NUMBER ? problem : null}>
          <TextInput
            value={no}
            maxLength={16}
            autoFocus
            className="w-24"
            data-testid="flow-item-no"
            onChange={(e) => {
              setNo(e.target.value);
              if (problem === NEEDS_NUMBER) setProblem(null);
            }}
          />
        </Field>
        {columns.map((label, i) => (
          <Field key={i} label={label}>
            <TextInput
              value={cells[i] ?? ''}
              maxLength={SABHA_FLOW_LIMITS.maxText}
              data-testid="flow-item-cell"
              lang={flow.lang === 'mixed' ? undefined : flow.lang}
              onChange={(e) => {
                const value = e.target.value;
                setCells((all) => all.map((c, j) => (j === i ? value : c)));
              }}
            />
          </Field>
        ))}
        {problem !== null && problem !== NEEDS_NUMBER && (
          <p className="text-xs text-danger-fg" role="alert" data-testid="flow-item-problem">
            {problem}
          </p>
        )}
      </form>
    </Dialog>
  );
}
