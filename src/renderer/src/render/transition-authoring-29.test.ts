import { describe, expect, it } from 'vitest';
import { repeatSettingsOf, repeatSettingsSchema } from '../../../shared/repeat';
import { LEGACY_TRANSITION_KINDS, ADDED_TRANSITION_KINDS } from '../../../shared/transition-registry';
import { fitted } from '../playlists/RepeatBar';
import repeatSource from '../playlists/RepeatBar.tsx?raw';
import deckSource from '../editor/DeckTransitions.tsx?raw';
import panelSource from '../editor/SlidePanel.tsx?raw';
import ribbonSource from '../editor/Ribbon.tsx?raw';
import { PHASE2_TRANSITIONS, phase2DurationOnSelection } from '../../../shared/phase2-transition-registry';

describe('reviewed defaults through the existing transition controls', () => {
  it('persists, fits and reloads the new160ms soft-cut without changing legacy minimums', () => {
    const settings = { secondsEach: 3, transition: { kind: 'soft-cut' as const, durationMs: 160 } };
    expect(repeatSettingsSchema.safeParse(settings).success).toBe(true);
    expect(fitted(settings)).toEqual(settings);
    expect(repeatSettingsOf(JSON.stringify(settings))).toEqual(settings);
    for (const kind of [...LEGACY_TRANSITION_KINDS, ...ADDED_TRANSITION_KINDS].filter(
      (kind) => kind !== 'cut',
    ))
      expect(
        repeatSettingsSchema.safeParse({ secondsEach: 3, transition: { kind, durationMs: 299 } }).success,
        kind,
      ).toBe(false);
    expect(
      repeatSettingsSchema.safeParse({ secondsEach: 3, transition: { kind: 'soft-cut', durationMs: 159 } })
        .success,
    ).toBe(false);
  });
  it('uses the current reviewed defaults on a new selection through all four existing hosts', () => {
    for (const source of [repeatSource, deckSource, panelSource, ribbonSource])
      expect(source.includes('phase2DurationOnSelection(')).toBe(true);
    expect(repeatSource).toContain('repeatTransitionMinimum(kind) / 1000');
    expect(deckSource).toContain("exact={t.kind === 'soft-cut'}");
  });
  it('starts every new selection at its reviewed length and retains saved lengths and all original fallback semantics', () => {
    for (const item of PHASE2_TRANSITIONS) {
      expect(phase2DurationOnSelection(item.kind, { kind: 'dissolve', durationMs: 875 }, 875)).toBe(
        item.durationMs,
      );
      expect(phase2DurationOnSelection(item.kind, { kind: item.kind, durationMs: 777 }, 875)).toBe(777);
    }
    for (const kind of [...LEGACY_TRANSITION_KINDS, ...ADDED_TRANSITION_KINDS])
      expect(phase2DurationOnSelection(kind, null, 875)).toBe(875);
  });
});
