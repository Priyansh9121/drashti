import { TOOL_BY_ID } from '../live/live-tools';
import type { ToolId } from './tool-dock-state';
import type { ToolDockStatus } from './tool-dock-status';

/** The running tools' rooms at one render, and the status each held. */
export interface ToolStatusReading {
  rooms: readonly ToolId[];
  statuses: readonly ToolDockStatus[];
}

/** What to say: whole status words, private when any of them are Chat's (as its mark is). */
export interface ToolStatusSaid {
  text: string;
  private: boolean;
}

// Chat's words (tool-dock-status.ts): "Chat: 3 new messages", "Chat: 3 new messages; needs attention".
const unread = (status: ToolDockStatus) => Number(/(\d+) new message/u.exec(status.label)?.[1] ?? '0');
const needsAttention = (status: ToolDockStatus | undefined) =>
  status?.label.endsWith('needs attention') ?? false;

/**
 * What changed from one reading to the next, said once (WCAG 4.1.3): a tool's new words, or that it is no longer
 * running. Only rooms in both readings count: a room comes and goes with the tools on offer, not with what runs.
 * Chat speaks as its count rises and as it comes to need attention; a count falling as messages are read was said on
 * its way up, and its mark going is the reading.
 */
export function toolStatusSaid(was: ToolStatusReading, now: ToolStatusReading): ToolStatusSaid | null {
  const before = new Map(was.statuses.map((status) => [status.toolId, status]));
  const after = new Map(now.statuses.map((status) => [status.toolId, status]));
  const rooms = new Set(was.rooms);
  const words: string[] = [];
  let hidden = false;
  for (const id of now.rooms) {
    if (!rooms.has(id)) continue;
    const old = before.get(id);
    const status = after.get(id);
    if (old?.label === status?.label) continue;
    if (
      id === 'chat' &&
      !(
        status !== undefined &&
        (old === undefined ||
          unread(status) > unread(old) ||
          (needsAttention(status) && !needsAttention(old)))
      )
    )
      continue;
    if (status) {
      words.push(status.label);
      hidden ||= status.private;
    } else if (old) {
      words.push(`${TOOL_BY_ID[id].name}: no longer running`);
      hidden ||= old.private;
    }
  }
  return words.length > 0 ? { text: words.join('. '), private: hidden } : null;
}
