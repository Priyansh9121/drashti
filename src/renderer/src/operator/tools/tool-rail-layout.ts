import type { ToolId } from './tool-dock-state';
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

/** Local navigation only; the caller prevents these arrows from reaching show controls. */
export function toolRailKey(key: string): 'ArrowUp' | 'ArrowDown' | 'Home' | 'End' | null {
  if (key === 'ArrowLeft') return 'ArrowUp';
  if (key === 'ArrowRight') return 'ArrowDown';
  return key === 'ArrowUp' || key === 'ArrowDown' || key === 'Home' || key === 'End' ? key : null;
}

/**
 * Whether the tools' toolbar takes this key (K31, bh-opui, 17 Dec; the K22 and K25 class): ← and → on a tool
 * a pointer focused, a click mid-sabha, are the show's, Previous and Next slide, as in alpha.28, until the keyboard
 * leaves it (pointerMarkStays); reached by the keyboard (Tab) the toolbar roves with them (WAI-ARIA). ↑, ↓, Home and End
 * stay the toolbar's either way, as alpha.28 had them.
 */
export function toolbarTakes(key: string, pointerFocused: boolean): boolean {
  return !(pointerFocused && (key === 'ArrowLeft' || key === 'ArrowRight'));
}

/**
 * Whether a tool's click mark (toolbarTakes) stays as the focus leaves it: as the window loses the focus (Cmd+Tab, K26),
 * or into a dialog (aria-modal, as useKeymap reads one) or a menu, which gives it back as it closes (the keys sheet's
 * Esc). Anywhere else in the window (Tab, a click elsewhere) it goes.
 */
export function pointerMarkStays(
  to: { closest: (selector: string) => unknown } | null,
  windowFocused: boolean,
): boolean {
  return !windowFocused || (to?.closest('[aria-modal="true"], [role="menu"]') ?? null) !== null;
}
