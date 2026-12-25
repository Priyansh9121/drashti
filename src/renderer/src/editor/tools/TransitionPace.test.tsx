import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { deckFromJson, deckToJson } from '../../../../shared/decks/deck-schema';
import type { DeckSlide } from '../../../../shared/decks/deck';
import { phase2PaceOf, withPhase2Pace } from '../../../../shared/decks/phase2-transition-registry';
import { withStepTransition } from './DeckTransitions';
import { withSlideTransition } from './slide-changes';
import { offersPace, PACE_NAME, PACE_WORDS, PaceField, PaceSelect, paceChoiceWords } from './TransitionPace';

/*
 * The pace beside a transition's seconds (alpha.29, scope row 6): Quick, Steady and Slow in English and Gujarati,
 * Other while its seconds are none of them, nothing for a kind without paces, and saved with the deck as its length.
 */

const noop = () => undefined;
const field = (kind: string, durationMs: number) =>
  renderToStaticMarkup(
    <PaceField transition={{ kind, durationMs }} onChange={noop} testId="slide-transition-pace" />,
  );

describe('the transition pace control', () => {
  it('names each pace in English and Gujarati, as the kinds’ own names read', () => {
    expect(paceChoiceWords('quick')).toBe('Quick (ઝડપી)');
    expect(paceChoiceWords('steady')).toBe('Steady (મધ્યમ)');
    expect(paceChoiceWords('slow')).toBe('Slow (ધીમી)');
    expect(paceChoiceWords('other')).toBe('Other (અન્ય)');
    for (const words of [...Object.values(PACE_WORDS), PACE_NAME]) {
      expect(words.en).toMatch(/^[A-Z][a-z]+$/u);
      expect(words.gu).toMatch(/^[઀-૿]+$/u);
    }
  });

  it('shows the pace its seconds are, its name beside it with the Gujarati marked as Gujarati', () => {
    const html = field('clock-wipe', 1440);
    expect(html).toContain('data-testid="slide-transition-pace"');
    expect(html).toContain('Pace <span lang="gu">(ગતિ)</span>');
    expect(html).toMatch(/<option value="slow" selected="">Slow \(ધીમી\)<\/option>/u);
    expect(html).toContain('<option value="quick">Quick (ઝડપી)</option>');
    expect(html).toContain('<option value="steady">Steady (મધ્યમ)</option>');
    expect(html).not.toContain('value="other"');
    expect(field('clock-wipe', 900)).toMatch(/value="steady" selected=""/u);
  });

  it('shows Other, which cannot be chosen, while its seconds are none of the three', () => {
    const html = field('clock-wipe', 1000);
    expect(html).toMatch(/<option value="other" disabled="" selected="">Other \(અન્ય\)<\/option>/u);
  });

  it('shows nothing for Cut and the 27 kept from alpha.28', () => {
    expect(field('dissolve', 800)).toBe('');
    expect(field('cut', 0)).toBe('');
    expect(offersPace({ kind: 'doors' })).toBe(false);
    expect(offersPace({ kind: 'gl-ripple' })).toBe(true);
    expect(offersPace(null)).toBe(false);
  });

  it('saves a deck slide’s and its click’s pace with the deck, and loads them back', () => {
    const deck: DeckSlide = { steps: [], media: [] };
    const quick = withPhase2Pace({ kind: 'gl-ripple' as const, durationMs: 1000 }, 'quick');
    const slow = withPhase2Pace({ kind: 'clock-wipe' as const, durationMs: 900 }, 'slow');
    const paced = withStepTransition(withSlideTransition(deck, { transition: quick, mode: 'instead' }), 1, {
      transition: slow,
      mode: 'over',
    });
    const read = deckFromJson(deckToJson(paced));
    expect(read?.drashti).toEqual({ transition: { kind: 'gl-ripple', durationMs: 600 }, mode: 'instead' });
    expect(phase2PaceOf(read?.drashti?.transition)).toBe('quick');
    expect(phase2PaceOf(read?.stepTransitions?.[1]?.transition)).toBe('slow');
  });
});

describe('the pace in the slide editor’s Motion group (E071)', () => {
  const compact = (durationMs: number) =>
    renderToStaticMarkup(
      <PaceSelect
        compact
        transition={{ kind: 'clock-wipe', durationMs }}
        onChange={noop}
        testId="motion-transition-pace"
      />,
    );

  it('names itself in English and Gujarati, each choice its English word, its Gujarati on the pointer', () => {
    const html = compact(1440);
    expect(html).toContain('aria-label="Pace (ગતિ)"');
    expect(html).toContain('title="Slow (ધીમી)"');
    expect(html).toMatch(/<option value="slow" selected="">Slow<\/option>/u);
    expect(html).toContain('<option value="quick">Quick</option>');
    expect(html).toContain('<option value="steady">Steady</option>');
    expect(html).not.toContain('value="other"');
  });

  it('reads as Other, not to be chosen, while its seconds are none of the three', () => {
    const html = compact(1000);
    expect(html).toContain('title="Other (અન્ય)"');
    expect(html).toMatch(/<option value="other" disabled="" selected="">Other<\/option>/u);
  });
});
