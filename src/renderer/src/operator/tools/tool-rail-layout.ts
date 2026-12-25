import type { ToolId } from './tool-dock-state';
import type { ToolRailPlacement } from './tool-dock-navigation';
import { TOOL_BY_ID } from '../live/live-tools';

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

/**
 * Whether the tools' toolbar takes this key (K31, bh-opui, 17 Dec; the K22 and K25 class): ← and → on a tool (or More)
 * a pointer focused, a click mid-sabha, are the show's, Previous and Next slide, as in alpha.28, until the keyboard
 * leaves it (pointerMarkStays); reached by the keyboard (Tab) the toolbar roves with them (WAI-ARIA). ↑, ↓, Home and End
 * stay the toolbar's either way, as alpha.28 had them.
 */
export function toolbarTakes(key: string, pointerFocused: boolean): boolean {
  return !(pointerFocused && (key === 'ArrowLeft' || key === 'ArrowRight'));
}

/**
 * Whether a tool's click mark (toolbarTakes) stays as the focus leaves it: as the window loses the focus (Cmd+Tab, K26),
 * or into a dialog (aria-modal, as useKeymap reads one) or a menu (More's), which gives it back as it closes (the keys
 * sheet's Esc). Anywhere else in the window (Tab, a click elsewhere) it goes.
 */
export function pointerMarkStays(
  to: { closest: (selector: string) => unknown } | null,
  windowFocused: boolean,
): boolean {
  return !windowFocused || (to?.closest('[aria-modal="true"], [role="menu"]') ?? null) !== null;
}
