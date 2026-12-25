// Immutable A-H reference proof; runtime20 source equivalence is checked separately.
import { describe, expect, it } from 'vitest';
import { A_H_ARRANGEMENT_IDS as ARRANGEMENT_IDS } from '../arrangements/arrangements';
import { CORE_COMBINATIONS } from '../combinations/combination-manifest';
import { coreSurfaceBasis } from './core-surface-basis';
import original from './core-surface-basis.v1.json';
import derived from './core-derived-roles.v3.json';

const approvedTintRoles: Readonly<Record<string, readonly string[]>> = {
  black: ['left', 'middle', 'right'],
  white: ['left', 'middle', 'right'],
  graphite: ['left', 'middle', 'right'],
  slate: ['left'],
  ash: ['left', 'middle', 'right'],
  saffron: ['left'],
  teal: ['middle', 'right'],
  indigo: ['left', 'right'],
  plum: [],
  'rich-gold': ['right'],
};

describe('explicitly approved C-only failing core surface tints', () => {
  it('publishes the distinct tint authorization and the twenty corrected derived red fills', () => {
    expect(derived.version).toBe(3);
    expect(derived.source.scope).toContain('Only failing Daylight');
    expect(derived.changes.filter((change) => 'revision' in change && change.revision === 3)).toHaveLength(
      39,
    );
    for (const arrangement of ARRANGEMENT_IDS) {
      const teal = coreSurfaceBasis(arrangement, 'teal').tokens;
      const plum = coreSurfaceBasis(arrangement, 'plum').tokens;
      expect(teal['--wallpaper-toggle-fill']).toBe(arrangement === 'mirror' ? '#f53d35' : '#ef3a33');
      expect(plum['--wallpaper-toggle-fill']).toBe(arrangement === 'mirror' ? '#ee3a33' : '#fe453b');
      if (arrangement === 'night' || arrangement === 'mirror') {
        expect(teal['--zone-right-live-label']).toBe('#f53d35');
        expect(plum['--zone-right-live-label']).toBe('#ee3a33');
      }
    }
  });
  it('changes exactly the nineteen failing C surfaces and preserves every other approved ground and band', () => {
    let changes = 0;
    for (const arrangement of ARRANGEMENT_IDS)
      for (const core of CORE_COMBINATIONS) {
        const entry = original.sets.find((item) => item.id === core.id);
        if (!entry) throw new Error('Missing approved core reference.');
        const expected = {
          ...entry.tokens,
          ...(['night', 'mirror'].includes(arrangement) ? entry.bdLive : {}),
        };
        const actual = coreSurfaceBasis(arrangement, core.id).tokens;
        for (const [role, hex] of Object.entries(expected)) {
          if (!role.endsWith('-surface') && !role.endsWith('-band')) continue;
          if (role.startsWith('--zone-side-') && !['studio', 'big-live'].includes(arrangement)) continue;
          const approved =
            arrangement === 'daylight' &&
            approvedTintRoles[core.id]?.some((zone) => role === `--zone-${zone}-surface`);
          if (approved) {
            expect(actual[role], `${arrangement}:${core.id}:${role}`).not.toBe(hex);
            changes += 1;
          } else expect(actual[role], `${arrangement}:${core.id}:${role}`).toBe(hex);
        }
      }
    expect(changes).toBe(19);
  });
});
