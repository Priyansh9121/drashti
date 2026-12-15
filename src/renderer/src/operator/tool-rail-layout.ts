import type { ToolId } from './tool-dock-state';
import type { ToolRailPlacement } from './tool-dock-navigation';
import { TOOL_BY_ID } from './live-tools';

/** Approved chip captions; complete names remain the trigger's accessible name and tooltip. */
export function toolChipCaption(id: ToolId): string {
  const captions: Partial<Record<ToolId, string>> = {
    stage: 'Stage',
    'lower-thirds': 'Lower 3rds',
    'video-inputs': 'Video in',
    'qr-code': 'QR',
    midi: 'MIDI',
    osc: 'OSC',
  };
  return captions[id] ?? TOOL_BY_ID[id].name;
}

const FOLDED = new Set<ToolId>(['qr-code', 'midi', 'osc']);
/**
 * Pure presentation decisions: original eligible order and ownership never change. In the top bar, `folded` (measured:
 * top-bar-fold.ts) is how many tools fold into More from the last; until it is measured, `compact` folds QR code, MIDI
 * and OSC.
 */
export function toolRailPartition(
  eligible: readonly ToolId[],
  placement: ToolRailPlacement,
  compact: boolean,
  folded?: number,
) {
  if (placement === 'topbar' && folded !== undefined) {
    const at = eligible.length - Math.min(Math.max(folded, 0), eligible.length);
    return { visible: eligible.slice(0, at), overflow: eligible.slice(at) };
  }
  const folds = placement === 'topbar' && compact;
  return {
    visible: eligible.filter((id) => !folds || !FOLDED.has(id)),
    overflow: folds ? eligible.filter((id) => FOLDED.has(id)) : [],
  };
}
/** Local navigation only; the caller prevents these arrows from reaching show controls. */
export function toolRailKey(key: string): 'ArrowUp' | 'ArrowDown' | 'Home' | 'End' | null {
  if (key === 'ArrowLeft') return 'ArrowUp';
  if (key === 'ArrowRight') return 'ArrowDown';
  return key === 'ArrowUp' || key === 'ArrowDown' || key === 'Home' || key === 'End' ? key : null;
}
