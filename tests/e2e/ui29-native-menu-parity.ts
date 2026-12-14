import type { QaMode } from './ui29-arrangement-contract';

export interface QaNativeMenuEntry {
  row: string;
  id: string;
  label: string;
  scope: 'both' | 'pro';
  simpleLabel?: string;
  platform?: 'darwin';
}
export interface QaNativeMenuItem {
  label: string;
  visible: boolean;
  enabled: boolean;
}
/** Independent literal alpha.28 menu entry points; optional/device/owner-only entries stay unresolved, never inferred. */
export const QA_NATIVE_MENUS: readonly QaNativeMenuEntry[] = [
  { row: 'P0112', id: 'app-about', label: 'About Drashti', scope: 'both', platform: 'darwin' },
  { row: 'P0119', id: 'import-from-link', label: 'Import from a Link…', scope: 'pro' },
  { row: 'P0120', id: 'backup-library', label: 'Back Up Library…', scope: 'pro' },
  { row: 'P0121', id: 'restore-library', label: 'Restore Library…', scope: 'pro' },
  { row: 'P0122', id: 'scheduled-backups', label: 'Scheduled Backups…', scope: 'pro' },
  { row: 'P0123', id: 'drop-folder', label: 'Drop Folder…', scope: 'pro' },
  { row: 'P0126', id: 'events-out', label: 'Events Out…', scope: 'pro' },
  { row: 'P0127', id: 'opening', label: 'Opening…', scope: 'pro' },
  { row: 'P0128', id: 'use-as-node', label: 'Use This Computer as a Node…', scope: 'pro' },
  { row: 'P0138', id: 'simple-features', label: 'Simple Mode Features…', scope: 'pro' },
  {
    row: 'P0140',
    id: 'switch-mode',
    label: 'Switch to Simple Mode',
    simpleLabel: 'Switch to Pro Mode',
    scope: 'both',
  },
  { row: 'P0141', id: 'set-up-screens', label: 'Set Up Screens…', scope: 'pro' },
  { row: 'P0142', id: 'zoom-window', label: 'Window for Zoom…', scope: 'pro' },
  { row: 'P0143', id: 'screen-switch-audience', label: 'Audience', scope: 'pro' },
  { row: 'P0144', id: 'screen-switch-stage', label: 'Stage', scope: 'pro' },
  { row: 'P0145', id: 'show-extras', label: 'Show Books, Templates and Kirtan Details', scope: 'pro' },
  { row: 'P0146', id: 'show-safe-areas', label: 'Show Safe Areas', scope: 'pro' },
  { row: 'P0147', id: 'appearance', label: 'Appearance', scope: 'pro' },
  { row: 'P0150', id: 'appearance-window', label: 'Appearance…', scope: 'pro' },
  { row: 'P0157', id: 'uncover-controls', label: 'Uncover the Controls', scope: 'both' },
  { row: 'P0161', id: 'manual', label: 'Drashti Manual…', scope: 'both' },
  { row: 'P0162', id: 'guides', label: 'Guides…', scope: 'both' },
  { row: 'P0163', id: 'help-switch', label: 'Show Help', scope: 'both' },
  { row: 'P0164', id: 'keyboard-shortcuts', label: 'Keyboard Shortcuts…', scope: 'both' },
  { row: 'P0165', id: 'report-problem', label: 'Report a Problem…', scope: 'both' },
  { row: 'P0168', id: 'check-for-updates', label: 'Check for Updates…', scope: 'pro' },
  { row: 'P0169', id: 'about', label: 'About Drashti', scope: 'both' },
  { row: 'P0105', id: 'tools', label: 'Tools', scope: 'pro' },
  { row: 'P0106', id: 'tools-add-video-input', label: 'Add a Video Input…', scope: 'pro' },
  { row: 'P0106', id: 'tools-picture-in-picture', label: 'Picture in Picture…', scope: 'pro' },
  { row: 'P0106', id: 'tools-qr-code', label: 'QR code…', scope: 'pro' },
  { row: 'P0106', id: 'tools-lower-thirds-studio', label: 'Lower Thirds Studio…', scope: 'pro' },
  { row: 'P0106', id: 'tools-midi', label: 'MIDI Controller…', scope: 'pro' },
  { row: 'P0106', id: 'tools-osc', label: 'OSC Control…', scope: 'pro' },
  { row: 'P0106', id: 'tools-ready', label: 'Ready? Check Before the Sabha…', scope: 'pro' },
];
export function nativeMenuFaults(
  expected: readonly QaNativeMenuEntry[],
  actual: Record<string, QaNativeMenuItem | null>,
  mode: QaMode,
): string[] {
  const faults: string[] = [];
  for (const entry of expected) {
    const item = actual[entry.id];
    const prefix = `${entry.row}/${entry.id}`;
    if (entry.scope === 'pro' && mode === 'simple') {
      if (item !== null && item !== undefined) faults.push(`${prefix}: Pro-only entry exposed in Simple`);
      continue;
    }
    if (!item) {
      faults.push(`${prefix}: missing`);
      continue;
    }
    if (item.label !== (mode === 'simple' ? (entry.simpleLabel ?? entry.label) : entry.label))
      faults.push(`${prefix}: label changed`);
    if (!item.visible) faults.push(`${prefix}: hidden`);
    if (!item.enabled) faults.push(`${prefix}: disabled`);
  }
  return faults;
}

export interface QaNativeMenuNode extends QaNativeMenuItem {
  id: string;
  children?: readonly QaNativeMenuNode[];
}
export function flattenNativeMenu(nodes: readonly QaNativeMenuNode[]): Record<string, QaNativeMenuItem> {
  const result: Record<string, QaNativeMenuItem> = {};
  const walk = (items: readonly QaNativeMenuNode[], visible: boolean, enabled: boolean) => {
    for (const item of items) {
      const shown = visible && item.visible,
        active = enabled && item.enabled;
      if (item.id) result[item.id] = { label: item.label, visible: shown, enabled: active };
      if (item.children) walk(item.children, shown, active);
    }
  };
  walk(nodes, true, true);
  return result;
}
