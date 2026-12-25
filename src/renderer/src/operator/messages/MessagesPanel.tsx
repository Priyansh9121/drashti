import { openToolEditor } from '../tools/tool-windows';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CALENDAR_LANG_NAMES } from '../../../../shared/calendar/calendar';
import type { MessageItem } from '../../../../shared/engine/state';
import type { MessageTemplate } from '../../../../shared/messages-and-timers/messages';
import {
  fieldOf,
  fillMessage,
  messageItemId,
  templateFields,
} from '../../../../shared/messages-and-timers/messages';
import { placeWords } from '../../../../shared/messages-and-timers/message-look';
import { pushRemoval } from '../../library/undo/undo';
import { MORPH31, play31 } from '../../motion/answers/answers';
import { CONSOLE_MOTION30 } from '../../motion/console/console-motion';
import { ITS_PRESS_MS, useFliesUp } from '../../motion/showpieces/send-off';
import { flourish31 } from '../../motion/showpieces/showpiece';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { useEngine } from '../../engine/engine-store';
import { Badge } from '../../ui/drawing/Badge';
import { TOOL_ROW } from '../tools/tool-row';
import { cx } from '../../ui/drawing/cx';
import { Button, IconButton } from '../../ui/buttons/Button';
import { TextInput } from '../../ui/panels/Field';
import { Pin, PinIn } from '../../ui/drawing/icons';
import { pinIt, unpin, useQuickBar } from '../../quick-bar/quick-bar-store';
import { pinKey, pinnedFirst, type QuickPin } from '../../../../shared/controls/quick-bar';
import { LineFigure } from '../../ui/drawing/LineFigure';
import { EmptyState, Loading } from '../../ui/panels/States';
import { TrashButton } from '../../ui/buttons/TrashButton';
import { Truncate } from '../../ui/lists/Truncate';
import { useRowsDrawn } from '../../ui/lists/rows-drawn';
import './message-rows.css';
import { dispatch } from '../actions';
import { useOperateOnly } from '../../simple/simple-features-store';

const NO_MESSAGES: MessageItem[] = [];
const NO_TIMERS: TimerState[] = [];

function TemplateRow({
  t,
  timers,
  shown,
  onPin,
}: {
  t: MessageTemplate;
  timers: readonly TimerState[];
  shown: boolean;
  /** It is pinned or unpinned by a press: it goes over the others to its place. */
  onPin: (row: HTMLElement | null) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  // In Simple Mode (alpha.22, a tool chosen for it): Show, Update and Take off; pinning and Edit stay Pro Mode's.
  const operateOnly = useOperateOnly();
  const fliesUp = useFliesUp(shown);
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
    fliesUp();
    void dispatch({ type: 'showMessage', message: filled.message });
  };
  return (
    <li
      data-testid="message-row"
      data-shown={shown ? 'true' : undefined}
      // A tool's row (ui/lists/cards.ts): how it answers the pointer is tools/layout-tools.css's.
      data-tool-row=""
      className={cx(TOOL_ROW, 'space-y-1.5 px-2.5 py-2')}
    >
      <div data-tool-keys31="" className="flex items-center gap-2">
        <Truncate text={t.name} className="flex-1 text-sm font-medium" />
        {shown && (
          <Badge tone="live" data-lands="">
            On the screens
          </Badge>
        )}
        {!operateOnly && (
          <IconButton
            icon={pinned ? PinIn : Pin}
            size="sm"
            label={pinned ? `Unpin “${t.name}” from the quick bar` : `Pin “${t.name}” to the quick bar`}
            data-testid="message-pin"
            onClick={(event) => {
              onPin(event.currentTarget.closest('li'));
              void (pinned ? unpin(pinKey(pin)) : pinIt(pin));
            }}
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
              // Once a press: a held key would keep a message with a time of its own up for as long.
              if (e.key === 'Enter' && !e.repeat) show();
            }}
          />
        );
      })}
      {problem && (
        <p role="alert" className="text-xs text-warning-fg">
          {problem}
        </p>
      )}
      {/* Take off goes as it is pressed: a double click's second lands on the line itself, and marks no words from there. */}
      <div data-tool-use31="" data-tool-keys31="" className="flex flex-wrap gap-1 select-none">
        {/* Show controls (alpha.24): what the hall sees changes at once. They stay where they are as LIVE over the tool
            takes or gives back room (tool-accordion.ts holdOpenTool31); only a problem's words over them move them. */}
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
                      restore: () => window.drashti.messages.restore(t),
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
  // Loaded when this panel opens, and again whenever templates change (here, or arriving with an import).
  useEffect(() => {
    reload();
    return window.drashti.library.onChanged((what) => {
      if (what === 'messages' || what === 'presentations') reload();
    });
  }, []);
  const isShown = (t: MessageTemplate) => messages.some((m) => m.id === messageItemId(t.id));
  // Those on the quick bar stand first, in its order (alpha.31): no list is kept for it, the bar's own pins are.
  const pins = useQuickBar((s) => s.pins);
  const rows = pinnedFirst(templates ?? [], pins);
  const drawn = useRowsDrawn('messages', rows.length, rows.findLastIndex(isShown));
  // The others stand in their new places at once; the pressed one alone goes over them, while nothing is live.
  const pressed = useRef<{ row: HTMLElement; top: number; at: number } | null>(null);
  useLayoutEffect(() => {
    const from = pressed.current;
    pressed.current = null;
    if (!from || performance.now() - from.at > ITS_PRESS_MS || !flourish31()) return;
    const { row, top } = from;
    const move = { duration: CONSOLE_MOTION30.move, easing: MORPH31 };
    row.setAttribute('data-pin-moves', '');
    play31(
      row,
      [{ transform: `translateY(${String(top - row.offsetTop)}px)` }, { transform: 'none' }],
      move,
      () => row.removeAttribute('data-pin-moves'),
    );
    const goesIn = row.querySelector('[data-testid="message-pin"] svg[fill="currentColor"]');
    if (goesIn) play31(goesIn, [{ translate: '3px -5px', rotate: '24deg' }, {}], move);
  }, [pins]);
  return (
    <>
      {templates === null && <Loading label="Loading the messages…" />}
      <ul className="space-y-1.5">
        {rows.slice(0, drawn).map((t) => (
          <TemplateRow
            key={t.id}
            t={t}
            timers={timers}
            shown={isShown(t)}
            onPin={(row) => {
              pressed.current = row && { row, top: row.offsetTop, at: performance.now() };
            }}
          />
        ))}
      </ul>
      {templates?.length === 0 && (
        <EmptyState figure={<LineFigure name="message" />} title="No messages yet" compact first>
          {/* Its way on is New message, in the panel's own heading (welcome audit E9): never a second. */}
          {operateOnly
            ? 'Messages are made in Pro Mode.'
            : 'Messages go on the screens over everything, for example “Car 12 please move”.'}
        </EmptyState>
      )}
    </>
  );
}
