import { useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Words31 } from '../ui/movement/Answers31';
import {
  ACCESS_NAME_MAX,
  ACCESS_NOTE_MAX,
  endsCell,
  maySignInAgain,
  LENGTH_CHOICES,
  LENGTH_MAX_DAYS,
  MODE_CHOICES,
  modeCell,
  REVOKE_QUESTION,
  typedDays,
} from '../../../shared/access/access-list';
import {
  ACCESS_UNLIMITED,
  gmailKey,
  gmailShaped,
  type AccessLength,
  type AccessMode,
} from '../../../shared/access/access-protocol';
import { Button } from '../ui/buttons/Button';
import { ConfirmDialog, Dialog } from '../ui/dialogs/Dialog';
import { Field, NumberInput, Select, Textarea, TextInput } from '../ui/panels/Field';
import { Notice } from '../ui/dialogs/Notice';
import { Checkbox } from '../ui/buttons/Toggle';
import { plural } from '../../../shared/words/text';
import {
  addGmail,
  askAgain,
  closeDialog,
  edit,
  giveLength,
  giveMode,
  saveNote,
  useAccessList,
  type LengthEdit,
} from './access-list-store';

/*
 * The Access List's dialogs (Session 54, E4): Add a Gmail (its request sent, and approved at once if the owner
 * ticks it: the person's token goes by email), a Gmail's note (only the owner sees it), and Revoke, which asks
 * first, Cancel focused, in the owner's words: their Drashti stops at once, screens and stream included. Approve,
 * Give access again and Change the length ask how long access lasts (the owner's decision of 28 Oct 2026), as Add
 * does: Unlimited chosen at first, so nobody is cut off by a slip; a length counts from when it is given.
 */

/** A dialog that asks the list for one thing: Cancel and its key, that it is asking, and why it was not done. */
function AskDialog({
  title,
  name,
  words,
  ready = true,
  onSave,
  children,
}: {
  title: string;
  name: string;
  words: string;
  /** Whether there is anything to send yet. */
  ready?: boolean;
  onSave: () => void;
  children: ReactNode;
}) {
  const busy = useAccessList((s) => s.busy);
  const problem = useAccessList((s) => s.dialogProblem);
  return (
    <Dialog
      title={title}
      size="sm"
      onClose={busy ? null : closeDialog}
      testId={`${name}-dialog`}
      bodyClassName="space-y-3"
      footer={
        <>
          <Button onClick={closeDialog} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={onSave}
            busy={busy}
            disabled={!ready}
            data-testid={`${name}-save`}
          >
            {words}
          </Button>
        </>
      }
    >
      {children}
      {busy && (
        <p role="status" className="text-xs text-muted">
          <Words31>Asking the access list…</Words31>
        </p>
      )}
      {problem && <Notice tone="danger">{problem}</Notice>}
    </Dialog>
  );
}

/** The length chosen in a dialog: one of LENGTH_CHOICES (by its value as text), or days typed. */
function useLengthChoice(initial: AccessLength) {
  const preset = LENGTH_CHOICES.some((c) => c.length === initial);
  const [choice, setChoice] = useState(preset ? String(initial) : 'typed');
  const [typed, setTyped] = useState(preset ? '' : String(initial));
  const length: AccessLength | null =
    choice === 'typed' ? typedDays(typed) : choice === ACCESS_UNLIMITED ? ACCESS_UNLIMITED : Number(choice);
  return { choice, setChoice, typed, setTyped, length };
}

/** How long access lasts: the choices, and the days typed when that is chosen (said wrong once tried). */
function LengthField({
  state,
  tried,
  disabled,
  hint,
}: {
  state: ReturnType<typeof useLengthChoice>;
  tried: boolean;
  disabled: boolean;
  hint: string;
}) {
  const wrong = tried && state.length === null;
  return (
    <div className="space-y-2">
      <Field label="How long may they use Drashti?" hint={hint}>
        <Select
          value={state.choice}
          disabled={disabled}
          data-testid="access-length-choice"
          onChange={(e) => {
            state.setChoice(e.target.value);
          }}
        >
          {LENGTH_CHOICES.map((c) => (
            <option key={String(c.length)} value={String(c.length)}>
              {c.label}
            </option>
          ))}
          <option value="typed">A number of days…</option>
        </Select>
      </Field>
      {state.choice === 'typed' && (
        <Field
          label="Number of days"
          error={wrong ? `A whole number of days from 1 to ${String(LENGTH_MAX_DAYS)}.` : null}
        >
          <NumberInput
            autoFocus
            min={1}
            max={LENGTH_MAX_DAYS}
            step={1}
            unit="days"
            value={state.typed}
            disabled={disabled}
            data-testid="access-length-days"
            onChange={(e) => {
              state.setTyped(e.target.value);
            }}
          />
        </Field>
      )}
    </div>
  );
}

/**
 * What they may use (Session 55, the owner's decision of 29 Oct 2026): Simple Mode only (offered first), or Pro Mode and
 * Simple Mode.
 */
function ModeField({
  value,
  onChange,
  disabled,
  hint,
  testId,
}: {
  value: AccessMode;
  onChange: (mode: AccessMode) => void;
  disabled: boolean;
  hint: string;
  testId: string;
}) {
  return (
    <Field label="What may they use?" hint={hint}>
      <Select
        value={value}
        disabled={disabled}
        data-testid={testId}
        onChange={(e) => {
          onChange(e.target.value === 'pro' ? 'pro' : 'simple');
        }}
      >
        {MODE_CHOICES.map((c) => (
          <option key={c.mode} value={c.mode}>
            {c.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

const MODE_HINT =
  'Simple Mode runs a sabha from a playlist and changes nothing else; Pro Mode is for whoever looks after Drashti.';

const LENGTH_WORDS: Record<LengthEdit, { title: (gmail: string) => string; button: string; about: string }> =
  {
    approve: {
      title: (gmail) => `Approve ${gmail}`,
      button: 'Approve',
      about: 'Their one-time token goes to them by email.',
    },
    regrant: {
      title: (gmail) => `Give ${gmail} access again`,
      button: 'Give access again',
      about:
        'A new one-time token goes to them by email; a token sent before and not used stops working. Their computers already in stay in, for this length.',
    },
    length: {
      title: (gmail) => `Change the length for ${gmail}`,
      button: 'Change the length',
      about: 'Their Drashti hears it at its next check, within 15 seconds.',
    },
  };

/** Approve, Give access again or Change the length: how long access lasts, counted from now. */
export function LengthDialog({ kind, gmail }: { kind: LengthEdit; gmail: string }) {
  const busy = useAccessList((s) => s.busy);
  const view = useAccessList((s) => s.view);
  const person = view?.people?.find((p) => gmailKey(p.gmail) === gmailKey(gmail)) ?? null;
  // Unlimited at first; approving a Gmail the owner added, the length chosen then.
  const state = useLengthChoice(
    kind === 'approve' && person?.length !== null && person?.length !== undefined
      ? person.length
      : ACCESS_UNLIMITED,
  );
  const [tried, setTried] = useState(false);
  // Approve and Give access again ask what they may use too (Session 55, and its review): the row's own at first (a
  // request's: Simple, unless the owner chose Pro adding it).
  const [mode, setMode] = useState<AccessMode>(person?.mode ?? 'simple');
  const words = LENGTH_WORDS[kind];
  const now = person && kind === 'length' ? endsCell(person, view?.listTime ?? null) : null;
  const save = () => {
    setTried(true);
    if (state.length !== null) void giveLength(kind, gmail, state.length, mode);
  };
  return (
    <AskDialog title={words.title(gmail)} name="access-length" words={words.button} onSave={save}>
      <p className="text-sm">{words.about}</p>
      {now && (
        <p className="text-sm text-muted" data-testid="access-length-now">
          {`Now: ${now.text}${now.detail ? ` (${now.detail})` : ''}`}
        </p>
      )}
      <LengthField
        state={state}
        tried={tried}
        disabled={busy}
        hint="Counted from now. Unlimited lasts until you revoke it. When a length ends, their Drashti stops until you give more time."
      />
      {(kind === 'approve' || kind === 'regrant') && (
        <ModeField
          value={mode}
          onChange={setMode}
          disabled={busy}
          hint={MODE_HINT}
          testId="access-mode-choice"
        />
      )}
    </AskDialog>
  );
}

/** Change the mode… (Session 55): Pro or Simple, their Drashti hearing it at its next check, within 15 seconds. */
export function ModeDialog({ gmail }: { gmail: string }) {
  const busy = useAccessList((s) => s.busy);
  const view = useAccessList((s) => s.view);
  const person = view?.people?.find((p) => gmailKey(p.gmail) === gmailKey(gmail)) ?? null;
  const [mode, setMode] = useState<AccessMode>(person?.mode ?? 'simple');
  return (
    <AskDialog
      title={`Change the mode for ${gmail}`}
      name="access-mode"
      words="Change the mode"
      onSave={() => void giveMode(gmail, mode)}
    >
      <p className="text-sm">
        Their Drashti hears it at its next check, within 15 seconds. With Simple Mode only, it goes to Simple
        Mode and has no way to Pro Mode.
      </p>
      {person && (
        <p className="text-sm text-muted" data-testid="access-mode-now">
          {`Now: ${modeCell(person).text}`}
        </p>
      )}
      <ModeField
        value={mode}
        onChange={setMode}
        disabled={busy}
        hint={MODE_HINT}
        testId="access-mode-choice"
      />
    </AskDialog>
  );
}

/** Ask to sign in again… (alpha.32): who, one by one or everybody; the Gmail chosen in the list ticked at first. */
export function AgainDialog() {
  const busy = useAccessList((s) => s.busy);
  const people = useAccessList((s) => s.view?.people ?? null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(
    () => new Set([useAccessList.getState().chosen].filter((key) => key !== null)),
  );
  const may = (people ?? []).filter(maySignInAgain);
  const asked = may.filter((p) => ticked.has(gmailKey(p.gmail)));
  const tick = (key: string, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(key);
    else next.delete(key);
    setTicked(next);
  };
  return (
    <AskDialog
      title="Ask to sign in again"
      name="access-again"
      words={asked.length === 0 ? 'Ask' : `Ask ${plural(asked.length, 'person', 'people')}`}
      ready={asked.length > 0}
      onSave={() => void askAgain(asked.map((p) => p.gmail))}
    >
      <p className="text-sm">
        The next time Drashti starts, it asks for their Gmail and emails them a new token. You approve
        nothing, and nobody is stopped now: they can also choose Not Now.
      </p>
      <p className="text-sm text-muted">A computer with Drashti before alpha.32 asks once it is updated.</p>
      {may.length === 0 ? (
        <p className="text-sm" data-testid="access-again-nobody">
          Nobody but you has a computer let in.
        </p>
      ) : (
        <>
          <Checkbox
            data-autofocus=""
            label={<span className="font-bold">{`Select all (${String(may.length)})`}</span>}
            checked={asked.length === may.length}
            disabled={busy}
            data-testid="access-again-all"
            onChange={(e) => {
              setTicked(new Set(e.target.checked ? may.map((p) => gmailKey(p.gmail)) : []));
            }}
          />
          <ul
            className="max-h-60 space-y-1.5 overflow-y-auto rounded-md border border-line p-2"
            data-testid="access-again-people"
          >
            {may.map((p) => {
              const key = gmailKey(p.gmail);
              return (
                <li key={key}>
                  <Checkbox
                    className="w-full"
                    label={
                      <span className="wrap-anywhere">
                        {p.gmail}
                        {p.name && <span className="text-muted">{` · ${p.name}`}</span>}
                      </span>
                    }
                    checked={ticked.has(key)}
                    disabled={busy}
                    onChange={(e) => {
                      tick(key, e.target.checked);
                    }}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </AskDialog>
  );
}

export function AddGmailDialog() {
  const busy = useAccessList((s) => s.busy);
  const [gmail, setGmail] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [approve, setApprove] = useState(true);
  const [tried, setTried] = useState(false);
  const length = useLengthChoice(ACCESS_UNLIMITED);
  // Simple Mode only, at first (Session 55), as the Approve page offers it.
  const [mode, setMode] = useState<AccessMode>('simple');
  const shaped = gmailShaped(gmail);
  const add = () => {
    setTried(true);
    if (shaped && length.length !== null)
      void addGmail({ gmail: gmail.trim(), name, note, approve, length: length.length, mode });
  };
  const onEnter = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    add();
  };
  return (
    <AskDialog title="Add a Gmail" name="access-add" words={approve ? 'Add and approve' : 'Add'} onSave={add}>
      <Field
        label="Gmail"
        error={tried && !shaped ? 'That does not look like an email address: check it.' : null}
      >
        {/* Taken by the dialog once it has heard where the keyboard came from (ui/dialogs/Dialog.tsx), not by autoFocus before
            it: autoFocus left it nothing to give the keyboard back to but itself, gone with it (alpha.27, a-settings). */}
        <TextInput
          data-autofocus=""
          value={gmail}
          inputMode="email"
          autoComplete="off"
          spellCheck={false}
          maxLength={254}
          placeholder="Their Gmail address"
          data-testid="access-add-gmail"
          onChange={(e) => {
            setGmail(e.target.value);
          }}
          onKeyDown={onEnter}
        />
      </Field>
      <Field label="Name" hint="As you know them; they may give one when they ask.">
        <TextInput
          value={name}
          maxLength={ACCESS_NAME_MAX}
          data-testid="access-add-name"
          onChange={(e) => {
            setName(e.target.value);
          }}
          onKeyDown={onEnter}
        />
      </Field>
      <Field label="Note" hint="Only you see it: here, and in the Sheet.">
        <Textarea
          rows={2}
          value={note}
          maxLength={ACCESS_NOTE_MAX}
          data-testid="access-add-note"
          onChange={(e) => {
            setNote(e.target.value);
          }}
        />
      </Field>
      <Checkbox
        label="Approve it now: their token goes to them by email"
        checked={approve}
        data-testid="access-add-approve"
        onChange={(e) => {
          setApprove(e.target.checked);
        }}
      />
      <LengthField
        state={length}
        tried={tried}
        disabled={busy}
        hint="Counted from when it is approved. Unlimited lasts until you revoke it."
      />
      <ModeField value={mode} onChange={setMode} disabled={busy} hint={MODE_HINT} testId="access-add-mode" />
    </AskDialog>
  );
}

export function NoteDialog({ gmail }: { gmail: string }) {
  const people = useAccessList((s) => s.view?.people ?? null);
  const [text, setText] = useState(
    () => people?.find((p) => gmailKey(p.gmail) === gmailKey(gmail))?.note ?? '',
  );
  return (
    <AskDialog
      title={`Note for ${gmail}`}
      name="access-note"
      words="Save note"
      onSave={() => void saveNote(gmail, text)}
    >
      <Field label="Note" hint="Only you see it: here, and in the Sheet. Leave it empty to clear it.">
        {/* Taken by the dialog, as Add a Gmail…'s field is: the keyboard then goes back to where it came from. */}
        <Textarea
          data-autofocus=""
          rows={4}
          value={text}
          maxLength={ACCESS_NOTE_MAX}
          className="w-full"
          data-testid="access-note-text"
          onChange={(e) => {
            setText(e.target.value);
          }}
        />
      </Field>
    </AskDialog>
  );
}

/** Revoke, asked first: Cancel has the focus, so Enter or Esc never revokes. */
export function RevokeDialog({ gmail, done }: { gmail: string; done: () => void }) {
  return (
    <ConfirmDialog
      title={REVOKE_QUESTION.title(gmail)}
      confirmLabel={REVOKE_QUESTION.confirm}
      testId="access-revoke-question"
      onCancel={closeDialog}
      onConfirm={() => {
        closeDialog();
        void edit('revoke', gmail).then(done);
      }}
    >
      <p className="font-medium text-fg">{REVOKE_QUESTION.body}</p>
      <p>{REVOKE_QUESTION.more}</p>
    </ConfirmDialog>
  );
}
