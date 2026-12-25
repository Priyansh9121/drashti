import type { ScreenState } from '../../../shared/screens/screens';
import type { BadgeTone } from '../ui/drawing/Badge';

/** How a screen stands, in words, wherever a screen is named. */
export const SCREEN_STATES: Record<ScreenState, { text: string; tone: BadgeTone }> = {
  showing: { text: 'Showing', tone: 'success' },
  'missing-display': { text: 'Display not connected', tone: 'warning' },
  unassigned: { text: 'No display', tone: 'neutral' },
  disabled: { text: 'Off', tone: 'neutral' },
  // Audience or Stage is off (Session 50): off on purpose, not failed.
  'switched-off': { text: 'Switched off', tone: 'neutral' },
  'node-offline': { text: 'Node offline', tone: 'warning' },
  stopped: { text: 'Stopped', tone: 'danger' },
};
