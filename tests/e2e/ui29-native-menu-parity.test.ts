import { describe, expect, it } from 'vitest';
import {
  nativeMenuFaults,
  flattenNativeMenu,
  QA_NATIVE_MENUS,
  type QaNativeMenuEntry,
} from './ui29-native-menu-parity';

const entries: readonly QaNativeMenuEntry[] = [
  { row: 'P0119', id: 'import-from-link', label: 'Import from a Link…', scope: 'pro' },
  { row: 'P0161', id: 'manual', label: 'Drashti Manual…', scope: 'both' },
  {
    row: 'P0140',
    id: 'switch-mode',
    label: 'Switch to Simple Mode',
    simpleLabel: 'Switch to Pro Mode',
    scope: 'both',
  },
];
const pro = () => ({
  'import-from-link': { label: 'Import from a Link…', visible: true, enabled: true },
  manual: { label: 'Drashti Manual…', visible: true, enabled: true },
  'switch-mode': { label: 'Switch to Simple Mode', visible: true, enabled: true },
});
describe('real native menu reachability and original mode guards', () => {
  it('accepts the original visible/enabled Pro entries', () => {
    expect(nativeMenuFaults(entries, pro(), 'pro')).toEqual([]);
  });
  it('rejects a dropped original entry and a changed label', () => {
    const actual = pro();
    actual.manual.label = 'Unrelated';
    expect(nativeMenuFaults(entries, { ...actual, 'import-from-link': null }, 'pro')).toContain(
      'P0119/import-from-link: missing',
    );
    expect(nativeMenuFaults(entries, actual, 'pro')).toContain('P0161/manual: label changed');
  });
  it('rejects hidden or disabled original reachable controls', () => {
    const actual = pro();
    actual.manual.visible = false;
    actual['import-from-link'].enabled = false;
    const faults = nativeMenuFaults(entries, actual, 'pro');
    expect(faults).toContain('P0161/manual: hidden');
    expect(faults).toContain('P0119/import-from-link: disabled');
  });
  it('requires original Pro-only entries absent in Simple', () => {
    expect(nativeMenuFaults(entries, pro(), 'simple')).toContain(
      'P0119/import-from-link: Pro-only entry exposed in Simple',
    );
  });
  it('retains the original Simple-to-Pro label and common Help paths', () => {
    expect(
      nativeMenuFaults(
        entries,
        {
          'import-from-link': null,
          manual: { label: 'Drashti Manual…', visible: true, enabled: true },
          'switch-mode': { label: 'Switch to Pro Mode', visible: true, enabled: true },
        },
        'simple',
      ),
    ).toEqual([]);
  });
  it('rejects a Simple switch that still announces the opposite transition', () => {
    expect(nativeMenuFaults(entries, { ...pro(), 'import-from-link': null }, 'simple')).toContain(
      'P0140/switch-mode: label changed',
    );
  });
  it('expands all seven original Tools menu family values without adding a PiP rail trigger', () => {
    expect(QA_NATIVE_MENUS.filter((e) => e.row === 'P0106').map((e) => e.id)).toEqual([
      'tools-add-video-input',
      'tools-picture-in-picture',
      'tools-qr-code',
      'tools-lower-thirds-studio',
      'tools-midi',
      'tools-osc',
      'tools-ready',
    ]);
  });
});

describe('effective native menu ancestors', () => {
  it('a visible child remains unreachable behind a hidden parent', () => {
    const menu = flattenNativeMenu([
      {
        id: 'file',
        label: 'File',
        visible: false,
        enabled: true,
        children: [{ id: 'import-from-link', label: 'Import from a Link…', visible: true, enabled: true }],
      },
    ]);
    expect(menu['import-from-link']?.visible).toBe(false);
  });
  it('a disabled ancestor cannot report an enabled reachable command', () => {
    const menu = flattenNativeMenu([
      {
        id: 'tools',
        label: 'Tools',
        visible: true,
        enabled: false,
        children: [{ id: 'tools-midi', label: 'MIDI Controller…', visible: true, enabled: true }],
      },
    ]);
    expect(menu['tools-midi']?.enabled).toBe(false);
  });
});
