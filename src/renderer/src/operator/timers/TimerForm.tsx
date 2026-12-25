import { useState } from 'react';
import type { TimerFields, TimerKind, TimerState } from '../../../../shared/messages-and-timers/timers';
import {
  parseDuration,
  TIMER_KIND_NAMES,
  TIMER_KINDS,
  timerDuration,
} from '../../../../shared/messages-and-timers/timers';
import { Button } from '../../ui/buttons/Button';
import { Field, Select, TextInput } from '../../ui/panels/Field';
import { TimeInput } from '../../ui/numbers/TimeInput';
import { Checkbox } from '../../ui/buttons/Toggle';

/**
 * A timer made or changed: inline in the stage screen's layouts and the slide editor, or (windowed) as the whole of
 * its own small window, opened by the Timers panel's New timer and Edit (alpha.28, P11): labelled fields, and
 * Cancel, Delete and Save along its foot.
 */
export function TimerForm({
  initial,
  onDone,
  onCreated,
  windowed = false,
}: {
  initial: TimerState | null;
  onDone: () => void;
  onCreated?: (id: string) => void;
  windowed?: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? 'Countdown');
  const [kind, setKind] = useState<TimerKind>(initial?.kind ?? 'countdown');
  const [length, setLength] = useState(timerDuration(initial?.durationMs ?? 300_000, false));
  const [at, setAt] = useState(initial?.targetTime ?? '19:30');
  const [overrun, setOverrun] = useState(initial?.allowsOverrun ?? false);
  const [problem, setProblem] = useState<string | null>(null);
  const save = async () => {
    const durationMs = kind === 'countdown' ? parseDuration(length) : 0;
    if (durationMs === null) {
      setProblem('Write the length as minutes and seconds, for example 5:00.');
      return;
    }
    const fields: TimerFields = {
      name,
      kind,
      durationMs,
      targetTime: kind === 'countdown_to_time' ? at : null,
      allowsOverrun: overrun,
    };
    const result = initial
      ? await window.drashti.timers.update(initial.id, fields)
      : await window.drashti.timers.create(fields);
    if (result.ok) {
      if (!initial && 'id' in result && typeof result.id === 'string') onCreated?.(result.id);
      onDone();
    } else setProblem(result.message);
  };
  const nameInput = (
    <TextInput
      autoFocus
      aria-label="Timer name"
      className="w-full"
      value={name}
      maxLength={80}
      onChange={(e) => setName(e.target.value)}
    />
  );
  const kindSelect = (
    <Select aria-label="Kind of timer" value={kind} onChange={(e) => setKind(e.target.value as TimerKind)}>
      {TIMER_KINDS.map((k) => (
        <option key={k} value={k}>
          {TIMER_KIND_NAMES[k]}
        </option>
      ))}
    </Select>
  );
  const lengthInput = (
    <TextInput
      aria-label="Length"
      className="w-24"
      value={length}
      onChange={(e) => setLength(e.target.value)}
      placeholder="5:00"
    />
  );
  const timeInput = <TimeInput aria-label="Time of day" value={at} onChange={setAt} />;
  const counts = kind === 'countdown' || kind === 'countdown_to_time';
  const overrunBox = (
    <Checkbox
      label="Keep counting below zero"
      className="text-xs"
      checked={overrun}
      onChange={(e) => setOverrun(e.target.checked)}
    />
  );
  const problemLine = problem && (
    <p role="alert" className="text-xs text-warning-fg">
      {problem}
    </p>
  );
  const remove = () => {
    if (!initial) return;
    void window.drashti.timers.remove(initial.id).then((r) => {
      if (r.ok) onDone();
      else setProblem(r.message);
    });
  };
  if (windowed)
    return (
      <form
        data-testid="timer-form"
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
          <Field label="Name">{nameInput}</Field>
          <Field label="Kind">{kindSelect}</Field>
          {kind === 'countdown' && (
            <Field label="Length" hint="Minutes and seconds, for example 5:00.">
              {lengthInput}
            </Field>
          )}
          {kind === 'countdown_to_time' && <Field label="Time of day">{timeInput}</Field>}
          {counts && overrunBox}
          {problemLine}
        </div>
        <div className="flex flex-none items-center gap-2 border-t border-line px-4 py-3">
          <Button size="sm" onClick={onDone}>
            Cancel
          </Button>
          <span className="flex-1" />
          {initial && (
            <Button variant="danger" size="sm" onClick={remove}>
              Delete
            </Button>
          )}
          <Button type="submit" variant="primary" size="sm">
            Save
          </Button>
        </div>
      </form>
    );
  return (
    <form
      data-testid="timer-form"
      className="space-y-2 rounded-lg border border-accent bg-panel-2 p-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {nameInput}
      <div className="flex flex-wrap items-center gap-2">
        {kindSelect}
        {kind === 'countdown' && lengthInput}
        {kind === 'countdown_to_time' && timeInput}
      </div>
      {counts && overrunBox}
      {problemLine}
      <div className="flex gap-2">
        <Button type="submit" variant="secondary" size="sm">
          Save
        </Button>
        <Button size="sm" onClick={onDone}>
          Cancel
        </Button>
        {initial && (
          <Button variant="danger" size="sm" className="ml-auto" onClick={remove}>
            Delete
          </Button>
        )}
      </div>
    </form>
  );
}
