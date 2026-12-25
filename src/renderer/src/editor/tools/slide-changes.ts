import type { DeckDrashtiTransition, DeckSlide } from '../../../../shared/decks/deck';
import { CUT, type Transition, type TransitionKind } from '../../../../shared/slides/model';
import { phase2DurationOnSelection } from '../../../../shared/decks/phase2-transition-registry';
import { type EditDoc, type EditSlide, slidesOf } from '../../../../shared/decks/slide-edit';

/*
 * How slides come in, for one slide or for all of them (the list "Slide changes"). A slide follows its presentation's
 * change until it has one of its own. A PowerPoint's slide comes in the PowerPoint's way, whatever the presentation's
 * is, until Drashti's is set on the slide itself: so one for all is set on each of those, and such a slide still counts
 * as one that follows it.
 */

/** The transition a choice in the list means: none (what is over it), a cut, or a kind taking as long as the last did. */
export function chosenTransition(choice: string, was: Transition | null): Transition | null {
  if (choice === 'none') return null;
  if (choice === 'cut') return CUT;
  return {
    kind: choice as TransitionKind,
    durationMs: phase2DurationOnSelection(choice, was, was && was.kind !== 'cut' ? was.durationMs : 800),
  };
}

const same = (a: Transition | null, b: Transition | null): boolean =>
  a?.kind === b?.kind && a?.durationMs === b?.durationMs;

/** A deck's slide with Drashti's own transition into it, or none (the deck's own). */
export function withSlideTransition(deck: DeckSlide, own: DeckDrashtiTransition | null): DeckSlide {
  const { drashti: _was, ...rest } = deck;
  return own ? { ...rest, drashti: own } : rest;
}

/** The change set on this slide; null for the presentation's, or a PowerPoint's own. */
export const changeOf = ({ deck, transition }: EditSlide): Transition | null =>
  deck ? (deck.drashti?.transition ?? null) : transition;

/** What is no movement of Drashti's: `none`, which the slide is then left to, and a cut. */
type Plain = readonly (readonly [value: string, name: string])[];
const CUT_ALSO = ['cut', 'Cut (at once)'] as const;
const DECKS = [['none', 'The PowerPoint’s own'], CUT_ALSO] as const;
export const plainFor = (slide: EditSlide | undefined): Plain =>
  slide?.deck ? DECKS : [['none', 'As the presentation'], CUT_ALSO];
export const plainForAll = (doc: EditDoc): Plain =>
  slidesOf(doc).some((slide) => slide.deck) ? DECKS : [['none', 'Drashti’s default'], CUT_ALSO];

/** The slide with this change set on it, or none; Drashti's over the PowerPoint's own stays over it. */
export function withChange(slide: EditSlide, change: Transition | null): EditSlide {
  const { deck } = slide;
  if (!deck) return { ...slide, transition: change };
  const own = change && { transition: change, mode: deck.drashti?.mode ?? 'instead' };
  return { ...slide, deck: withSlideTransition(deck, own) };
}

/** A PowerPoint's slides come in as all do: with the presentation's change set on them. */
const followsAll = ({ deck }: EditSlide, doc: EditDoc): boolean =>
  deck?.drashti?.mode === 'instead' && same(deck.drashti.transition, doc.transition);

/** The change all the slides have, but for those with one of their own; null for none of Drashti's. */
export function changeOfAll(doc: EditDoc): Transition | null {
  const decks = slidesOf(doc).filter((slide) => slide.deck);
  // The presentation's alone plays on none of a PowerPoint's slides.
  return decks.length === 0 || decks.some((slide) => followsAll(slide, doc)) ? doc.transition : null;
}

/** The slides somebody chose a change for. */
export const withTheirOwn = (doc: EditDoc): EditSlide[] =>
  slidesOf(doc).filter((slide) => changeOf(slide) !== null && !followsAll(slide, doc));

/** All the slides with this change; those with one of their own keep it, unless `theirsToo`. */
export function withChangeForAll(doc: EditDoc, change: Transition | null, theirsToo: boolean): EditDoc {
  const keep = new Set(theirsToo ? [] : withTheirOwn(doc));
  // One that stays as it is stays the same one, and so does the whole: only what is another is sent to be saved.
  const next = (slide: EditSlide) => {
    const own = slide.deck ? change : null;
    return keep.has(slide) || same(changeOf(slide), own) ? slide : withChange(slide, own);
  };
  if (same(doc.transition, change) && slidesOf(doc).every((slide) => next(slide) === slide)) return doc;
  return {
    ...doc,
    transition: change,
    groups: doc.groups.map((group) => ({ ...group, slides: group.slides.map(next) })),
  };
}
