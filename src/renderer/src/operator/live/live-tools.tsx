import type { DockMenuItem } from '../../../../shared/help/setup-tools';
import type { Icon } from '../../ui/drawing/icons';
import {
  Captions,
  KeyboardMusic,
  MessageCircle,
  MessagesSquare,
  Monitor,
  Music,
  QrCode,
  SlidersHorizontal,
  Timer,
  Video,
} from '../../ui/drawing/icons';
import type { ToolId } from '../tools/tool-dock-state';

export interface LiveToolDefinition {
  readonly id: ToolId;
  readonly name: string;
  readonly remember: string;
  readonly rootKind: 'panel' | 'group';
  readonly icon: Icon;
}

const tool = (id: ToolId, name: string, icon: Icon): LiveToolDefinition => ({
  id,
  name,
  remember: id,
  rootKind: id === 'audio' ? 'group' : 'panel',
  icon,
});

/** Metadata only. Existing tool roots are supplied by the future released composition, never copied here. */
export const LIVE_TOOLS: readonly LiveToolDefinition[] = [
  tool('audio', 'Audio', Music),
  tool('stage', 'Stage screen', Monitor),
  tool('messages', 'Messages', MessageCircle),
  tool('chat', 'Chat', MessagesSquare),
  tool('timers', 'Timers', Timer),
  tool('lower-thirds', 'Lower Thirds', Captions),
  tool('video-inputs', 'Video inputs', Video),
  tool('qr-code', 'QR code', QrCode),
  tool('midi', 'MIDI controller', KeyboardMusic),
  tool('osc', 'OSC control', SlidersHorizontal),
];

export const TOOL_BY_ID = Object.fromEntries(LIVE_TOOLS.map((entry) => [entry.id, entry])) as Readonly<
  Record<ToolId, LiveToolDefinition>
>;

/** The tools in their groups: a fine line parts them in the rail, and each has its name in the rail's open panel. */
export const TOOL_GROUPS: readonly { readonly name: string; readonly tools: readonly ToolId[] }[] = [
  { name: 'Sound and stage', tools: ['audio', 'stage'] },
  { name: 'Messages', tools: ['messages', 'chat'] },
  { name: 'On the screens', tools: ['timers', 'lower-thirds', 'video-inputs', 'qr-code'] },
  { name: 'Controllers', tools: ['midi', 'osc'] },
];

/** The menu's dialog action remains the caller's exactly-once responsibility. This mapping only selects a root. */
export function toolForMenu(item: DockMenuItem): ToolId {
  if (item === 'add-video-input') return 'video-inputs';
  if (item === 'lower-thirds-studio') return 'lower-thirds';
  return item;
}
