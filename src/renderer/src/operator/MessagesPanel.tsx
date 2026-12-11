import { openToolEditor } from './tool-windows';
import { useEffect, useState } from 'react';
import { CALENDAR_LANG_NAMES } from '../../../shared/calendar';
import type { MessageItem } from '../../../shared/engine/state';
import type { MessageTemplate } from '../../../shared/messages';
import { fieldOf, fillMessage, messageItemId, templateFields } from '../../../shared/messages';
import { placeWords } from '../../../shared/message-look';
import { pushRemoval } from '../library/undo';
import type { TimerState } from '../../../shared/timers';
import { useEngine } from '../engine/engine-store';
import { Badge } from '../ui/Badge';
import { Button, IconButton } from '../ui/Button';
import { TextInput } from '../ui/Field';
import { MessageSquare, Pin, PinOff, Plus } from '../ui/icons';
import { pinIt, unpin, useQuickBar } from '../quick-bar/quick-bar-store';
import { pinKey, type QuickPin } from '../../../shared/quick-bar';
import { LIVE_SECTION, Panel } from '../ui/Panel';
import { EmptyState, Loading } from '../ui/States';
import { TrashButton } from '../ui/TrashButton';
import { Truncate } from '../ui/Truncate';
import { dispatch } from './actions';
import { useOperateOnly } from '../simple/simple-features-store';

const NO_MESSAGES: MessageItem[] = [];
const NO_TIMERS: TimerState[] = [];

function TemplateRow({
  t,
  timers,
  shown,
}: {
  t: MessageTemplate;
  timers: readonly TimerState[];
  shown: boolean;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  // In Simple Mode (alpha.22, a tool chosen for it): Show, Update and Take off; pinning and Edit stay Pro Mode's.
  const operateOnly = useOperateOnly();
  const names = templateFields(t.template);
  // On the quick bar (Session 55, Part 8): one press shows it, as Show does.
  const pin: QuickPin = { kind: 'message', templateId: t.id, label: t.name };
  const pinned = useQuickBar((s) => s.pins.some((p) => p.kind === 'message' && p.templateId === t.id));
  const show = () => {
    const filled = fillMessage(t, values, (id) => timers.find((x) => x.id === id)?.name ?? 'timer');
    if (!filled.message) {
      setProblem(`Fill in ${filled.missing.map((n) => `{${n}}`).join(', ')} first.`);
      return;
    }
    setProblem(null);
    void dispatch({ type: 'showMessage', message: filled.message });
  };
  return (
    <li
      data-testid="message-row"
      data-shown={shown ? 'true' : undefined}
      className="space-y-1.5 rounded-md border border-line bg-panel-2 px-2.5 py-2"
    >
      <div className="flex items-center gap-2">
        <Truncate text={t.name} className="flex-1 text-sm font-medium" />
        {shown && <Badge tone="live">On the screens</Badge>}
        {!operateOnly && (
          <IconButton
            icon={pinned ? PinOff : Pin}
            size="sm"
            label={pinned ? `Unpin “${t.name}” from the quick bar` : `Pin “${t.name}” to the quick bar`}
            data-testid="message-pin"
            onClick={() => void (pinned ? unpin(pinKey(pin)) : pinIt(pin))}
          />
        )}
      </div>
      <Truncate text={t.template} className="text-xs text-muted" />
      {/* Where its own look puts it, and how long it stays up (Session 55). */}
      {(t.look !== undefined || t.seconds !== undefined) && (
        <p className="text-xs text-faint" data-testid="message-row-look">
          {[
            t.look ? placeWords(t.look.place) : null,
            t.seconds === undefined ? null : `up ${String(t.seconds)} s`,
          ]
            .filter((w): w is string => w !== null)
            .join(' · ')}
        </p>
      )}
      {names.map((n) => {
        const f = fieldOf(t, n);
        return f.kind === 'timer' ? (
          <p key={n} className="text-xs text-muted">
            {`{${n}}`}: timer “{timers.find((x) => x.id === f.timerId)?.name ?? 'removed'}”
          </p>
        ) : f.kind === 'samvat' ? (
          <p key={n} className="text-xs text-muted">
            {`{${n}}`}: today’s Samvat date ({CALENDAR_LANG_NAMES[f.lang]})
          </p>
        ) : (
          <TextInput
            key={n}
            aria-label={n}
            placeholder={n}
            className="w-full"
            value={values[n] ?? ''}
            maxLength={120}
            onChange={(e) => setValues((v) => ({ ...v, [n]: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') show();
            }}
          />
        );
      })}
      {problem && (
        <p role="alert" className="text-xs text-warning-fg">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-1">
        {/* Show controls (alpha.24): what the hall sees changes at once, and they never move. */}
        <Button variant="secondary" size="sm" instant onClick={show}>
          {shown ? 'Update' : 'Show'}
        </Button>
        {shown && (
          <Button
            size="sm"
            instant
            onClick={() => void dispatch({ type: 'hideMessage', messageId: messageItemId(t.id) })}
          >
            Take off
          </Button>
        )}
        {!operateOnly && (
          <>
            {/* Edit opens its own small window (alpha.28, P11), as a lower third's opens the studio. */}
            <Button variant="ghost" size="sm" onClick={() => void openToolEditor('messages', t.id)}>
              Edit
            </Button>
            <span className="ml-auto">
              <TrashButton
                label={`Delete “${t.name}”`}
                testId="message-delete"
                onPress={() => {
                  void window.drashti.messages.remove(t.id).then((r) => {
                    if (!r.ok) {
                      setProblem(r.message);
                      return;
                    }
                    // Undo brings it back as it was, its look too (Session 55).
                    pushRemoval({
                      text: `Deleted the message “${t.name}”`,
                      restore: async () => {
                        await window.drashti.messages.restore(t);
                      },
                    });
                  });
                }}
              />
            </span>
          </>
        )}
      </div>
    </li>
  );
}

/** Message templates with fields: fill in, show on the audience screens (several at once), take off. */
export function MessagesPanel() {
  const [templates, setTemplates] = useState<MessageTemplate[] | null>(null);
  // Simple Mode's (alpha.22): the messages shown and taken off; making one stays Pro Mode's.
  const operateOnly = useOperateOnly();
  const messages = useEngine((s) => s.state?.layers.messages) ?? NO_MESSAGES;
  const timers = useEngine((s) => s.state?.timers) ?? NO_TIMERS;
  const reload = () => {
    void window.drashti.messages.list().then(setTemplates);
  };
  // Loaded as the window opens, and again whenever templates change (here, or arriving with an import).
  useEffect(() => {
    reload();
    return window.drashti.library.onChanged((what) => {
      if (what === 'messages' || what === 'presentations') reload();
    });
  }, []);
  return (
    <Panel
      help="messages"
      title="Messages"
      icon={MessageSquare}
      {...LIVE_SECTION}
      remember="messages"
      data-testid="messages"
      bodyClassName="space-y-2 px-3 pb-3"
      actions={
        operateOnly ? undefined : (
          <Button variant="ghost" size="sm" icon={Plus} onClick={() => void openToolEditor('messages', null)}>
            New message
          </Button>
        )
      }
    >
      {templates === null && <Loading label="Loading the messages…" />}
      <ul className="space-y-1.5">
        {(templates ?? []).map((t) => (
          <TemplateRow
            key={t.id}
            t={t}
            timers={timers}
            shown={messages.some((m) => m.id === messageItemId(t.id))}
          />
        ))}
      </ul>
      {templates?.length === 0 && (
        <EmptyState icon={MessageSquare} title="No messages yet" compact>
          {operateOnly ? 'Messages are made in Pro Mode.' : <>For example: Car {'{plate}'} please move.</>}
        </EmptyState>
      )}
    </Panel>
  );
}
