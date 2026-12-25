import { reportRenderError } from '../ui/panels/render-errors';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../render/letters/fonts.css';
import '../styles/app.css';
import '../styles/windows.css';
import type { MessageTemplate } from '../../../shared/messages-and-timers/messages';
import type { TimerState } from '../../../shared/messages-and-timers/timers';
import { connectEngine, useEngine } from '../engine/engine-store';
import { tellShowUp31 } from '../engine/show-up';
import { connectMode, useMode } from '../operator/top-bar/mode-store';
import { MessageForm } from '../operator/messages/MessageForm';
import { TimerForm } from '../operator/timers/TimerForm';
import { handShowFKeys31 } from '../operator/keys/handed-keys';
import { setToolCommandSender, useNotice } from '../operator/actions';
import { followCapability } from '../render/warm-up/capability';
import { Button } from '../ui/buttons/Button';
import { Loading } from '../ui/panels/States';
import { WindowBoundary } from '../ui/dialogs/WindowBoundary';
import { refuseElsewhere } from '../ui/panels/edit-undo';
import { installHeldPress } from '../ui/buttons/held-press';
import { installWindowEscape } from '../ui/dialogs/window-escape';
import { isToolWindowKind } from '../../../shared/controls/tool-windows';

/*
 * The small window a message or a timer is written in (alpha.28, P11): Messages and Timers are on the side, as Lower
 * Thirds is, and only New message and Edit (New timer and Edit) open this, on that one: ?tool=messages|timers, and
 * &edit=<id> for the one being changed (none for a new one). Saved, cancelled or deleted, it closes. Its commands
 * (Save and show's showMessage) go through the tools' own scoped channel, never the operator's engine authority.
 */

setToolCommandSender((command) => window.drashti.tools.command(command));
installWindowEscape(window);
installHeldPress(window);
handShowFKeys31(window);
refuseElsewhere();
tellShowUp31();
// How much this computer can draw, read once it is idle: a slow one leaves this window's big movements out too.
followCapability();

const query = new URLSearchParams(window.location.search);
const kind = query.get('tool');
if (!isToolWindowKind(kind)) throw new Error('Unknown tool window');
const edit = query.get('edit');
const thing = kind === 'messages' ? 'message' : 'timer';
const title = `${edit === null ? 'New' : 'Edit'} ${thing}`;
document.title = title;
const root = document.getElementById('root');
if (!root) throw new Error('Missing tool window root');

const NO_TIMERS: TimerState[] = [];
const close = () => {
  window.close();
};

/** Said in place of the form, with Close: the message or timer gone, or Simple Mode (where they are not made). */
function Said({ text }: { text: string }) {
  return (
    <div className="flex flex-1 flex-col items-start gap-3 px-4 py-4">
      <p className="text-sm text-muted">{text}</p>
      <Button size="sm" onClick={close}>
        Close
      </Button>
    </div>
  );
}

function MessageEditor() {
  const timers = useEngine((s) => s.state?.timers) ?? NO_TIMERS;
  // The message being changed, as saved; undefined while it is read, null if it is gone.
  const [initial, setInitial] = useState<MessageTemplate | null | undefined>(
    edit === null ? null : undefined,
  );
  useEffect(() => {
    if (edit === null) return;
    void window.drashti.messages.list().then((all) => {
      setInitial(all.find((t) => t.id === edit) ?? null);
    });
  }, []);
  if (initial === undefined) return <Loading label="Loading the message…" />;
  if (edit !== null && initial === null) return <Said text="That message no longer exists." />;
  return <MessageForm initial={initial} timers={timers} onClose={close} />;
}

function TimerEditor() {
  const ready = useEngine((s) => s.state !== null);
  const initial = useEngine((s) =>
    edit === null ? null : (s.state?.timers.find((t) => t.id === edit) ?? null),
  );
  if (!ready) return <Loading label="Loading the timer…" />;
  if (edit !== null && initial === null) return <Said text="That timer no longer exists." />;
  return <TimerForm windowed initial={initial} onDone={close} />;
}

function ToolWindow() {
  const simple = useMode((state) => state.mode === 'simple');
  const problem = useNotice((state) => state.text);
  useEffect(() => {
    connectEngine();
    connectMode();
  }, []);
  return (
    <main className="flex h-screen flex-col bg-panel" aria-label={title}>
      <h1 className="sr-only">{title}</h1>
      {simple ? (
        <Said text={`${kind === 'messages' ? 'Messages' : 'Timers'} are made in Pro Mode.`} />
      ) : kind === 'messages' ? (
        <MessageEditor />
      ) : (
        <TimerEditor />
      )}
      {problem && (
        <p role="alert" className="flex-none px-4 pb-3 text-sm text-warning-fg">
          {problem}
        </p>
      )}
    </main>
  );
}
const report = (error: Parameters<typeof window.drashti.app.renderError>[0]) =>
  window.drashti.app.renderError(error);
createRoot(root, {
  onUncaughtError: reportRenderError(title, 'uncaught', report),
  onCaughtError: reportRenderError(title, 'caught', report),
}).render(
  <StrictMode>
    <WindowBoundary reloadLabel="Reload this window">
      <ToolWindow />
    </WindowBoundary>
  </StrictMode>,
);
