import { useState } from 'react';
import type { EngineState } from '../../../shared/engine/state';
import { playingOf } from '../../../shared/engine/playing';
import { REPORT_PRIVATE_ATTR } from '../../../shared/report-private';
import { useChat, useChatUnread } from '../chat/chat-store';
import { useEngine } from '../engine/engine-store';
import { useMidi } from '../midi/midi-store';
import { useOsc } from '../osc/osc-store';
import { cx } from '../ui/cx';
import { AlertTriangle, Clock, Pause, Play } from '../ui/icons';
import { Tooltip } from '../ui/Tooltip';
import { useVideoInputs } from '../video-inputs/video-inputs-store';
import { TOOL_BY_ID } from './live-tools';
import { TOOL_IDS, type ToolId } from './tool-dock-state';
import type {
  ToolDockStatus as ToolStatus,
  ToolDockStatusTone,
  ToolDockStatusFacts,
} from './tool-dock-status';
import { projectToolStatuses } from './tool-dock-status';
import { toolStatusSaid, type ToolStatusReading, type ToolStatusSaid } from './tool-status-said';

const TONE_ICON = { running: Play, paused: Pause, pending: Clock, attention: AlertTriangle };
const TONE_CLASS: Record<ToolDockStatusTone, string> = {
  running: 'border-live bg-live text-white',
  paused: 'border-field bg-panel-2 text-fg',
  pending: 'border-field bg-panel-2 text-fg',
  attention: 'border-warning bg-warning-bg text-warning-fg',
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
      pipShown: Boolean(engine?.layers.pip),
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

/** "Nothing running": over the line's empty rooms, out of the flow, so the line's height is its rooms' alone. */
export const IDLE_LINE =
  'pointer-events-none absolute inset-0 flex items-center justify-center text-2xs text-muted';

/**
 * An empty room's icon while a tool runs (alpha.28, the owner on 10 Dec: the lit pills had floated alone at 1280 and
 * 1920 px): the room's own tool, faint, so the line reads as one row of places with the running ones lit. The quietest
 * words' colour at half strength: 2:1 to under 3:1 on the live column in every appearance (tool-dock-status.test.ts),
 * so it is seen as a place but never taken for a control (a control's edge is 3:1 or more). In forced colours the
 * system's colour for what cannot be used, whole (as a disabled button's). No control: its room's place is unseen by
 * screen readers and inert, with no tooltip, so nothing a pointer, Tab or a screen reader meets changes.
 */
export const FAINT_ICON =
  'shrink-0 text-faint opacity-50 forced-colors:text-[GrayText] forced-colors:opacity-100';

/**
 * The tool's icon beside a count only where both fit (icon 12, gap 2, edges 2): a two-figure count from 30 px, Chat's
 * 99+ from 38 px. A one-figure count and a tone's icon fit in the least room.
 */
export function iconFits(badge: string | undefined): string {
  if (badge === undefined || badge.length < 2) return '';
  return badge.length === 2 ? '@max-[1.875rem]/status-room:hidden' : '@max-[2.375rem]/status-room:hidden';
}

/**
 * Fixed rooms keep one tool's status changes from moving any other status target. Selection only opens its body.
 * On one line at every width of the live column (alpha.27, the owner's review of 8 Dec, item 1: an empty box under the
 * Audio and Video sliders): each room is an even share of the line, 40 px at most, so Pro Mode's ten fit the column at
 * its least (about 26 px each in its 275 to 300 px). Until then each was 40 px, and the ten wrapped to a second line of
 * empty rooms (26 px more) in the column at its first width and less. A room's width follows the column's only, never
 * a status, so a status coming or going still moves no other. A count drops the tool's icon in a room too narrow for
 * both (iconFits); the button's name says both.
 *
 * While no tool runs, the line says so, quietly (alpha.27, the lead on ui-live11's audit, item 7: a blank 24 px line
 * above the Tools box): "Nothing running", muted, in the middle of the line, over its empty rooms and out of the flow,
 * so the line is exactly as tall with it as with a running tool's status, and nothing moves as a tool starts or stops.
 * Outside the live region: nothing is said as it comes and goes.
 *
 * While a tool runs, each empty room shows its own tool's icon, faint (alpha.28, the owner on 10 Dec; FAINT_ICON),
 * so the lit rooms read as one row; the rooms keep their size and place, so a tool starting or stopping still moves
 * nothing. While none runs the rooms stay empty under "Nothing running", whose words would stand over the icons.
 */
export function ToolDockStatus({
  statuses,
  eligible,
  onSelect,
}: {
  statuses?: readonly ToolStatus[];
  eligible: readonly ToolId[];
  onSelect: (id: ToolId) => void;
}) {
  const canonicalStatuses = useCanonicalToolStatuses(eligible);
  const engineRead = useEngine((s) => s.state !== null);
  const allowed = new Set(eligible);
  const rooms = TOOL_IDS.filter((id) => id !== 'qr-code' && allowed.has(id));
  const byTool = new Map<ToolId, ToolStatus>(
    (statuses ?? canonicalStatuses).map((status) => [status.toolId, status]),
  );
  const said = useToolStatusSaid(
    { rooms, statuses: rooms.flatMap((id) => byTool.get(id) ?? []) },
    statuses !== undefined || engineRead,
  );
  if (rooms.length === 0) return null;
  const running = rooms.some((id) => byTool.has(id));
  return (
    <div
      role="group"
      aria-label="Running tools"
      data-testid="tool-dock-status"
      data-space-next=""
      className="relative flex shrink-0 gap-0.5"
    >
      {rooms.map((id) => {
        const status = byTool.get(id);
        const privateStatus = id === 'chat' || status?.private === true;
        const privatePart = privateStatus ? { [REPORT_PRIVATE_ATTR]: '' } : {};
        const Icon = TOOL_BY_ID[id].icon;
        const ToneIcon = status ? TONE_ICON[status.tone] : null;
        return (
          <span
            key={id}
            data-tool-status-room={id}
            data-testid={`tool-status-room-${id}`}
            className="@container/status-room inline-flex h-[24px] max-w-[40px] min-w-0 flex-1 items-center justify-center"
            {...privatePart}
          >
            {status ? (
              <Tooltip content={<span {...privatePart}>{status.label}</span>} describes={false}>
                {/* The room's whole width (100cqw: the room is its container), through the tooltip's own box. */}
                <button
                  type="button"
                  aria-label={status.label}
                  data-testid={`tool-status-${id}`}
                  data-tool-status={status.tone}
                  className={cx(
                    'inline-flex h-[24px] w-[100cqw] items-center justify-center gap-0.5 rounded-sm border text-[11px] font-medium tabular-nums hover:brightness-110',
                    TONE_CLASS[status.tone],
                  )}
                  onClick={() => onSelect(id)}
                  {...privatePart}
                >
                  <Icon size={12} aria-hidden="true" className={cx('shrink-0', iconFits(status.badge))} />
                  {status.badge !== undefined ? (
                    <span aria-hidden="true" className="shrink-0 leading-none">
                      {status.badge}
                    </span>
                  ) : (
                    ToneIcon && <ToneIcon size={10} aria-hidden="true" className="shrink-0" />
                  )}
                </button>
              </Tooltip>
            ) : (
              // Unseen by screen readers and inert either way; while a tool runs, its tool's icon, faint (FAINT_ICON).
              <span
                aria-hidden="true"
                inert
                data-tool-status-faint={running ? '' : undefined}
                className="flex h-[24px] w-full items-center justify-center"
              >
                {running && <Icon size={12} aria-hidden="true" className={FAINT_ICON} />}
              </span>
            )}
          </span>
        );
      })}
      {!running && (
        <p data-testid="tool-dock-idle" className={IDLE_LINE}>
          Nothing running
        </p>
      )}
      <span
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        {...(said?.private ? { [REPORT_PRIVATE_ATTR]: '' } : {})}
      >
        {said && <span key={said.n}>{said.text}</span>}
      </span>
    </div>
  );
}
