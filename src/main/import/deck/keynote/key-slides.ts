import type { DeckSlide } from '../../../../shared/decks/deck';
import type { ImportIssue } from '../../../../shared/library/import';
import { deckSlideSchema } from '../../../../shared/decks/deck-schema';
import type { ParsedPresentation } from '../../work/model';
import type { PptxDeck } from '../../pictures/pictures';

/*
 * A Keynote file's slides as Quick Look's pictures (alpha.28, #8), each coming in by the deck's own transition: the
 * closest whole-slide motion Drashti draws (./key-transition.ts), played over the picture as a deck's slide plays it
 * (engine/decks/deck-steps.ts deckShow: a slide with no baked steps and its own motion, here none of its own).
 */

/**
 * Each picture slide whose source slide (`sourceIndexOf`, by its place among the pictures) has a transition Drashti
 * draws gets it; returns how many did. A slide's builds stay its finished picture, as the report says.
 */
export function withKeyTransitions(
  parsed: ParsedPresentation,
  deck: PptxDeck,
  sourceIndexOf: (place: number) => number | undefined,
): number {
  let count = 0;
  parsed.groups
    .flatMap((group) => group.slides)
    .forEach((slide, place) => {
      const index = sourceIndexOf(place);
      const transition = index === undefined ? undefined : deck.slides[index]?.deck?.transition;
      const native = transition?.native?.transition;
      if (!transition || !native || slide.deck) return;
      const made: DeckSlide = {
        steps: [],
        media: [],
        motion: { effects: [], stepsMs: [0], approximate: false },
        transition: { name: transition.name, durationMs: transition.durationMs, nativeTransition: native },
        ...(transition.advanceMs === null ? {} : { deckAdvanceMs: transition.advanceMs }),
      };
      if (!deckSlideSchema.safeParse(made).success) return;
      slide.deck = made;
      count++;
    });
  return count;
}

/** The report's line for the slides that come in by Keynote's own transitions. */
export function keyTransitionsIssue(count: number): ImportIssue {
  return {
    severity: 'info',
    code: 'key-transitions',
    message:
      count === 1
        ? 'One slide comes in by the closest transition Drashti draws to Keynote’s own.'
        : `${String(count)} slides come in by the closest transitions Drashti draws to Keynote’s own.`,
    fix: null,
  };
}
