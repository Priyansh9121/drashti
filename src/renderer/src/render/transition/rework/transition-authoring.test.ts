import { describe, expect, it } from 'vitest';
import { repeatSettingsOf, repeatSettingsSchema } from '../../../../../shared/playlists/repeat';
import {
  LEGACY_TRANSITION_KINDS,
  ADDED_TRANSITION_KINDS,
} from '../../../../../shared/slides/transition-registry';
import { fitted } from '../../../playlists/rows/RepeatBar';
import repeatSource from '../../../playlists/rows/RepeatBar.tsx?raw';
import deckSource from '../../../editor/tools/DeckTransitions.tsx?raw';
import slideSource from '../../../editor/tools/slide-changes.ts?raw';
import panelSource from '../../../editor/canvas/SlidePanel.tsx?raw';
import ribbonSource from '../../../editor/tools/Ribbon.tsx?raw';
import quickSource from '../../../editor/QuickTools.tsx?raw';
import pdfSource from '../../../editor/pdf/PdfTools.tsx?raw';
import listSource from '../../../editor/tools/SlideChanges.tsx?raw';
import {
  PHASE2_TRANSITIONS,
  phase2DurationOnSelection,
} from '../../../../../shared/decks/phase2-transition-registry';

describe('reviewed defaults through the existing transition controls', () => {
  it('persists, fits and reloads reviewed900ms TXR03 with the unchanged original minimums', () => {
    const settings = { secondsEach: 3, transition: { kind: 'soft-cut' as const, durationMs: 900 } };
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
      repeatSettingsSchema.safeParse({ secondsEach: 3, transition: { kind: 'soft-cut', durationMs: 160 } })
        .success,
    ).toBe(false);
    expect(
      fitted({ ...settings, transition: { kind: 'soft-cut', durationMs: 160 } }).transition.durationMs,
    ).toBe(300);
    // One that needs longer has it, and never more than half the seconds each.
    const through = (secondsEach: number, durationMs: number) =>
      fitted({ secondsEach, transition: { kind: 'universes', durationMs } }).transition.durationMs;
    expect([through(3, 300), through(3, 2800), through(10, 300), through(10, 2800)]).toEqual([
      1200, 1500, 1200, 2800,
    ]);
  });
  it('uses the current reviewed defaults on a new selection in every place that has one', () => {
    for (const source of [repeatSource, deckSource, slideSource])
      expect(source.includes('phase2DurationOnSelection(')).toBe(true);
    // A slide's own is chosen through SlideTransition's box and its key alone, wherever they stand (alpha.31).
    expect(ribbonSource).toContain('<SlideTransition ');
    for (const source of [quickSource, pdfSource]) expect(source).toContain('<SlideChangesKey ');
    expect(listSource).toContain('chosenTransition(');
    expect(panelSource).toContain('chosenTransition(');
    expect(repeatSource).toContain('REPEAT_TRANSITION_MS.min / 1000');
    expect(repeatSource).not.toContain('repeatTransitionMinimum');
    expect(deckSource).not.toContain("exact={t.kind === 'soft-cut'}");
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
