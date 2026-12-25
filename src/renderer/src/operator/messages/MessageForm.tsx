import { useState } from 'react';
import { CALENDAR_LANG_NAMES, CALENDAR_LANGS } from '../../../../shared/calendar/calendar';
import type {
  MessageField,
  MessageTemplate,
  MessageTemplateFields,
} from '../../../../shared/messages-and-timers/messages';
import { fieldOf, fillMessage, templateFields } from '../../../../shared/messages-and-timers/messages';
import {
  DEFAULT_MESSAGE_LOOK,
  keptLook,
  type MessageLook,
} from '../../../../shared/messages-and-timers/message-look';
import { cutText } from '../../../../shared/words/text';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { Button } from '../../ui/buttons/Button';
import { Field, Select, TextInput } from '../../ui/panels/Field';
import { dispatch, useNotice } from '../actions';
import { MessageLookFields } from './MessageLook';

/** A field's choice in its select: "" typed in, a timer's id, or "samvat:gu" / "samvat:en". */
function fieldChoice(f: MessageField): string {
  if (f.kind === 'timer') return f.timerId;
  if (f.kind === 'samvat') return `samvat:${f.lang}`;
  return '';
}

function fieldFromChoice(choice: string): MessageField {
  if (choice === '') return { kind: 'text' };
  if (choice === 'samvat:gu' || choice === 'samvat:en')
    return { kind: 'samvat', lang: choice === 'samvat:gu' ? 'gu' : 'en' };
  return { kind: 'timer', timerId: choice };
}

/**
 * A message written or changed in its own small window (alpha.28, P11; the Messages panel's form before): its name,
 * its words with {blanks}, how each blank is filled, its look and how long it stays up. Cancel, Save, and Save and
 * show (offered when nothing in it is typed in as it is shown) close the window. Its Undo is the operator window's:
 * the main process tells it what the message was (tools.onMessageChanged). Deleting stays in the Messages panel.
 */
export function MessageForm({
  initial,
  timers,
  onClose,
}: {
  initial: MessageTemplate | null;
  timers: readonly TimerState[];
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [template, setTemplate] = useState(initial?.template ?? '');
  const [fields, setFields] = useState<Record<string, MessageField>>(initial?.fields ?? {});
  // Its look and how long it stays up (Session 55, Part 15): the standard look, until taken off, to begin with.
  const [look, setLook] = useState<MessageLook>(initial?.look ?? DEFAULT_MESSAGE_LOOK);
  const [seconds, setSeconds] = useState<number | null>(initial?.seconds ?? null);
  const [problem, setProblem] = useState<string | null>(null);
  // Saved once already here (its showing refused): saved again, it is changed, never made twice.
  const [savedId, setSavedId] = useState<string | null>(initial?.id ?? null);
  const names = templateFields(template);
  // Shown at once only when nothing in it is typed in as it is shown: the Messages panel's row has those boxes.
  const showable = names.every((n) => fieldOf({ fields }, n).kind !== 'text');
  const save = async (show: boolean) => {
    // Keep only the fields the template still has.
    const kept = Object.fromEntries(names.flatMap((n) => (fields[n] ? [[n, fields[n]]] : [])));
    // The standard look is kept as none: the message shows in the band along the bottom, as every message did.
    const own = keptLook(look);
    const body: MessageTemplateFields = {
      name: name.trim() === '' ? cutText(template, 40) : name,
      template,
      fields: kept,
      ...(own ? { look: own } : {}),
      ...(seconds === null ? {} : { seconds }),
    };
    const result =
      savedId === null
        ? await window.drashti.messages.create(body)
        : await window.drashti.messages.update(savedId, body);
    if (!result.ok) {
      setProblem(result.message);
      return;
    }
    setSavedId(result.id);
    if (show) {
      const filled = fillMessage(
        { id: result.id, ...body },
        {},
        (id) => timers.find((x) => x.id === id)?.name ?? 'timer',
      );
      if (filled.message) {
        await dispatch({ type: 'showMessage', message: filled.message });
        // Refused (dispatch says why in the window's notice): saved, and the window stays to say so.
        if (useNotice.getState().text !== null) return;
      }
    }
    onClose();
  };
  return (
    <form
      data-testid="message-form"
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        void save(false);
      }}
    >
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
        <Field label="Name" hint="Only you see the name, in the Messages list.">
          <TextInput
            aria-label="Message name"
            placeholder="For example Car parking"
            className="w-full"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field
          label="Words"
          hint={<>What stands in braces, such as {'{plate}'}, is typed in when you show it.</>}
        >
          <TextInput
            aria-label="Message words"
            placeholder="Car {plate} please move"
            className="w-full"
            value={template}
            maxLength={300}
            onChange={(e) => setTemplate(e.target.value)}
          />
        </Field>
        {names.map((n) => (
          <Field key={n} label={`How {${n}} is filled`}>
            <Select
              aria-label={`How {${n}} is filled`}
              value={fieldChoice(fieldOf({ fields }, n))}
              onChange={(e) => {
                const choice = e.target.value;
                setFields((f) => ({ ...f, [n]: fieldFromChoice(choice) }));
              }}
            >
              <option value="">Typed in</option>
              {timers.map((t) => (
                <option key={t.id} value={t.id}>
                  Timer: {t.name}
                </option>
              ))}
              {CALENDAR_LANGS.map((lang) => (
                <option key={lang} value={`samvat:${lang}`}>
                  {`Today’s Samvat date (${CALENDAR_LANG_NAMES[lang]})`}
                </option>
              ))}
            </Select>
          </Field>
        ))}
        <MessageLookFields
          words={template}
          look={look}
          seconds={seconds}
          onLook={setLook}
          onSeconds={setSeconds}
        />
        {problem && (
          <p role="alert" className="text-xs text-warning-fg">
            {problem}
          </p>
        )}
      </div>
      <div className="flex flex-none items-center gap-2 border-t border-line px-4 py-3">
        <Button size="sm" onClick={onClose}>
          Cancel
        </Button>
        <span className="min-w-0 flex-1 text-right text-xs text-muted">
          {template.trim() === '' && 'Type the words to save it.'}
        </span>
        {/* As in the Lower Thirds studio: Save is the main one and stands last, never the one that shows (alpha.31). */}
        {showable && (
          <Button size="sm" disabled={template.trim() === ''} onClick={() => void save(true)}>
            Save and show
          </Button>
        )}
        <Button type="submit" variant="primary" size="sm" disabled={template.trim() === ''}>
          Save
        </Button>
      </div>
    </form>
  );
}
