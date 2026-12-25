import { useUnreadArrival30, useUnreadSource30 } from '../../ui/drawing/UnreadBadge';
import { RollNumber30 } from '../../ui/numbers/RollNumber';
import { useRef, useState } from 'react';
import type { EngineState } from '../../../../shared/engine/state';
import { playingOf } from '../../../../shared/engine/playing';
import { REPORT_PRIVATE_ATTR } from '../../../../shared/help/report-private';
import { useChat, useChatUnread } from '../../chat/chat-store';
import { Envelope, useUnreadMark } from '../../chat/UnreadEnvelope';
import { useEngine } from '../../engine/engine-store';
import { useMidi } from '../../midi/midi-store';
import { useOsc } from '../../osc/osc-store';
import { cx } from '../../ui/drawing/cx';
import { AlertTriangle, Clock, Pause, Play } from '../../ui/drawing/icons';
import { useVideoInputs } from '../../video-inputs/video-inputs-store';
import { TOOL_IDS, type ToolId } from './tool-dock-state';
import type {
  ToolDockStatus as ToolStatus,
  ToolDockStatusTone,
  ToolDockStatusFacts,
} from './tool-dock-status';
import { projectToolStatuses, statusWords } from './tool-dock-status';
import { toolStatusSaid, type ToolStatusReading, type ToolStatusSaid } from './tool-status-said';

const TONE_ICON = { running: Play, paused: Pause, pending: Clock, attention: AlertTriangle };
/**
 * A status's tone, drawn by its icon in the tool's button (alpha.28, ui29 P4c): running lit as LIVE's dots are,
 * attention in the warning colour, paused and pending quiet. Each a mark of 3:1 or more on the live column and on the
 * open button in every built-in appearance (tool-dock-status.test.ts); the words beside it stay the quiet words' colour.
 */
export const TONE_MARK: Record<ToolDockStatusTone, string> = {
  running: 'text-live-edge',
  paused: 'text-muted',
  pending: 'text-muted',
  attention: 'text-warning',
};

/** Closed audio facts from the same engine representation used by the existing time bar. */
export function canonicalAudioFacts(engine: EngineState | null): ToolDockStatusFacts['audio'] {
  const audio = engine?.layers.audio;
  return {
    present: audio !== null && audio !== undefined,
    music: audio?.music !== undefined,
    paused: playingOf(engine, { layer: 'audio' })?.paused ?? false,
    over: audio?.over !== undefined,
  };
}

/** Read existing drawing stores only; no connection, command, clock or private source payload enters a status. */
function useCanonicalToolStatuses(eligible: readonly ToolId[]): readonly ToolStatus[] {
  // This is the window's drawing snapshot. LIVE's immediate state and imperative engine decisions have other timing.
  const engine = useEngine((s) => s.state);
  const chatAvailable = useChat((s) => s.view !== null);
  const chatUnread = useChatUnread();
  useUnreadSource30(chatUnread);
  const chatError = useChat((s) => s.error !== null);
  const background = engine?.layers.background;
  const inputId = background?.kind === 'input' ? background.inputId : null;
  const inputStopped = useVideoInputs((s) => inputId !== null && s.status.stopped?.inputId === inputId);
  const inputAccess = useVideoInputs((s) => s.access ?? 'unread');
  const midiAccess = useMidi((s) => s.access);
  const midiConfigured = useMidi((s) => s.settings.deviceName !== null);
  const midiConnected = useMidi((s) => s.connected);
  const midiLearning = useMidi((s) => s.learning !== null);
  const midiProblem = useMidi((s) => s.problem !== null);
  const oscAvailable = useOsc((s) => s.status !== null);
  const oscEnabled = useOsc((s) => s.status?.settings.enabled ?? false);
  const oscState = useOsc((s) => s.status?.state ?? 'off');
  const oscError = useOsc((s) => s.error !== null || (s.status?.message ?? null) !== null);
  const timers = engine?.timers ?? [];
  return projectToolStatuses(
    {
      engineAvailable: engine !== null,
      audio: canonicalAudioFacts(engine),
      stageMessageShown: engine !== null && engine.stageMessage !== null,
      messageCount: engine?.layers.messages.length ?? 0,
      timers: {
        runningCount: timers.filter((timer) => timer.startedAt !== null).length,
        stoppedCount: timers.filter((timer) => timer.startedAt === null).length,
        stoppedCountingWithElapsedCount: timers.filter(
          (timer) =>
            (timer.kind === 'countdown' || timer.kind === 'countup') &&
            timer.startedAt === null &&
            timer.elapsedMs > 0,
        ).length,
        audienceOverlayShown: Boolean(engine?.layers.timer),
        timerAloneShown: engine?.layers.slide?.timer !== undefined,
      },
      lowerThirdShown: Boolean(engine?.layers.lowerThird),
      chat: { available: chatAvailable, unreadCount: chatUnread, hasError: chatError },
      input: { onAudience: inputId !== null, stoppedCurrentInput: inputStopped, access: inputAccess },
      midi: {
        access: midiAccess,
        configured: midiConfigured,
        connected: midiConnected,
        learning: midiLearning,
        hasProblem: midiProblem,
      },
      osc: { available: oscAvailable, enabled: oscEnabled, state: oscState, hasError: oscError },
    },
    eligible,
  );
}

/**
 * Each change of the rooms said once, politely (WCAG 4.1.3): the marks change only a button's name, icon and tooltip,
 * and a closed tool's body is hidden. Nothing as they first draw or as the window first reads the show (`read`), and
 * nothing as a render repeats them; each saying is a new node, so the same words said again are heard again.
 */
function useToolStatusSaid(now: ToolStatusReading, read: boolean): (ToolStatusSaid & { n: number }) | null {
  const key = `${String(read)}\n${now.rooms.join()}\n${now.statuses.map((s) => `${s.toolId} ${s.label}`).join('\n')}`;
  const [heard, setHeard] = useState({
    key,
    now,
    read,
    said: null as (ToolStatusSaid & { n: number }) | null,
  });
  if (heard.key !== key) {
    const said = heard.read && read ? toolStatusSaid(heard.now, now) : null;
    setHeard({ key, now, read, said: said ? { ...said, n: (heard.said?.n ?? 0) + 1 } : heard.said });
  }
  return heard.said;
}

/**
 * The tools' statuses for this render: the ones given (a test's), or the window's own from its drawing stores. The
 * Tools grid shows each in its own button (ToolRail) and the status region says their changes (ToolStatusRegion).
 */
export function useToolStatuses(
  eligible: readonly ToolId[],
  statuses?: readonly ToolStatus[],
): readonly ToolStatus[] {
  const canonical = useCanonicalToolStatuses(eligible);
  return statuses ?? canonical;
}

/** How many of Chat's are new, and the words after the number; null for any other status. */
const unreadOf = (status: ToolStatus) =>
  status.toolId === 'chat' ? /^(\d+)(.*)$/u.exec(statusWords(status)) : null;

/**
 * A running tool's status in its own button (alpha.28, ui29 P4c, in place of alpha.27's separate line of rooms above the
 * tools): its tone's icon, Chat's count, and from 1360 px wide (one tool a row) its words, which give way first in a
 * narrow button, truncated, the tool's name after them. Two a row the words do not fit beside a name (measured at
 * 0f613fd01, the column at its default 380 px: buttons 156-164 px, 26 px left after Picture in Picture's name, 37 after
 * MIDI's, 50 after Lower Thirds'; the icon takes 20 of it, and the words are 36-113 px, "1 running" 52), and a second
 * line would make each of the six rows 12 px taller, so the icon and count stand for them there, as the old line's rooms
 * did; one a row, 194 px or more are left. The button's tip and description hold the whole words at every width. One
 * line, never a second: a status coming or going changes no button's size and moves nothing. Unseen by
 * screen readers: the button's name is the tool's, its description the status, and the status region says changes.
 */
function Mark({ status, read = false }: { status: ToolStatus; read?: boolean }) {
  const arrival = useRef<HTMLSpanElement>(null);
  const words = statusWords(status);
  const match = unreadOf(status);
  const count = match && !read ? Number(match[1]) : 0;
  useUnreadArrival30(arrival, count, false, status.toolId === 'chat');
  const ToneIcon = TONE_ICON[status.tone];
  const privatePart = status.private ? { [REPORT_PRIVATE_ATTR]: '' } : {};
  return (
    <span
      aria-hidden="true"
      data-testid={`tool-status-${status.toolId}`}
      data-tool-status={status.tone}
      ref={arrival}
      data-unread-arrival30={status.toolId === 'chat' ? '' : undefined}
      data-unread-count30={status.toolId === 'chat' ? count : undefined}
      data-read={read ? '' : undefined}
      className="ml-auto flex shrink-[100] items-center gap-1 pl-1 text-2xs font-medium text-muted tabular-nums"
      {...privatePart}
    >
      {match ? (
        <Envelope size={12} />
      ) : (
        <ToneIcon size={12} aria-hidden="true" className={cx('shrink-0', TONE_MARK[status.tone])} />
      )}
      {status.badge !== undefined && (
        <span data-tool-status-badge="" className="shrink-0 leading-none min-[1360px]:hidden">
          {status.toolId === 'chat' ? (
            <>
              <RollNumber30 value={Math.min(99, count)} />
              {count > 99 ? '+' : null}
            </>
          ) : (
            status.badge
          )}
        </span>
      )}
      <span data-tool-status-words="" className="hidden min-w-0 truncate min-[1360px]:inline">
        {match ? (
          <>
            <RollNumber30 value={count} />
            {match[2]}
          </>
        ) : (
          words
        )}
      </span>
    </span>
  );
}

/** Chat's stands a moment longer: read, its envelope opens as the number goes down, and then it is gone. */
function ChatMark({ status }: { status: ToolStatus | undefined }) {
  const [last, setLast] = useState(status);
  if (status && status !== last) setLast(status);
  const mark = useUnreadMark(Number((status && unreadOf(status))?.[1] ?? 0));
  const shown = status ?? (mark?.read ? last : undefined);
  return shown && <Mark status={shown} read={!status} />;
}
export const ToolStatusMark = ({ id, status }: { id: ToolId; status: ToolStatus | undefined }) =>
  id === 'chat' ? <ChatMark status={status} /> : status && <Mark status={status} />;

/**
 * The status region: each change of the tools' statuses said once, politely (WCAG 4.1.3), as the marks change only
 * what a button shows and its description, and a closed tool's body is hidden. Nothing as they first draw or as the
 * window first reads the show (`read`), and nothing as a render repeats them; each saying is a new node, so the same
 * words said again are heard again. Outside the Tools toolbar (ARIA allows only its items in it), and in no button.
 */
export function ToolStatusRegion({
  statuses,
  eligible,
}: {
  statuses?: readonly ToolStatus[];
  eligible: readonly ToolId[];
}) {
  const resolved = useToolStatuses(eligible, statuses);
  const engineRead = useEngine((s) => s.state !== null);
  const allowed = new Set(eligible);
  const rooms = TOOL_IDS.filter((id) => id !== 'qr-code' && allowed.has(id));
  const byTool = new Map<ToolId, ToolStatus>(resolved.map((status) => [status.toolId, status]));
  const said = useToolStatusSaid(
    { rooms, statuses: rooms.flatMap((id) => byTool.get(id) ?? []) },
    statuses !== undefined || engineRead,
  );
  return (
    <span
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="tool-status-said"
      className="sr-only"
      {...(said?.private ? { [REPORT_PRIVATE_ATTR]: '' } : {})}
    >
      {said && <span key={said.n}>{said.text}</span>}
    </span>
  );
}
