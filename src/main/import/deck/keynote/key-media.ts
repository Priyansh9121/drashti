import { join } from 'node:path';
import { deckSlideSchema } from '../../../../shared/decks/deck-schema';
import type { ParsedPresentation } from '../../work/model';
import { addNativeDeckMedia } from '../deck-import';
import type { KeyDeck } from './key-deck';

/** The soundtrack keeps its slide cue; the other media use the deck's playback clock. */
export function keySoundtrackOnly(deck: KeyDeck, parsed: ParsedPresentation): KeyDeck {
  const slides = parsed.groups.flatMap((group) => group.slides);
  const shown = deck.slides.flatMap((slide, index) => (slide.hidden ? [] : [index]));
  // Keep the original picture fallback and its missing-media report when the pages do not match.
  if (
    slides.length !== shown.length ||
    slides.some((slide, place) => slide.documentPage?.page !== shown[place])
  )
    return deck;
  return {
    ...deck,
    slides: deck.slides.map((slide) => ({
      ...slide,
      ...(slide.deck
        ? { deck: { ...slide.deck, media: slide.deck.media.filter((m) => m.shapeId === 'soundtrack') } }
        : {}),
    })),
  };
}

/** A picture slide still needs its media-only clicks, even when Quick Look draws no build stages. */
export async function withKeyMedia(
  parsed: ParsedPresentation,
  deck: KeyDeck,
  deckFile: string,
  sourcePath: string,
  work: string,
  ffmpeg: string | null,
  deckDir: string,
  sourceIndexOf: (place: number) => number | undefined,
): Promise<void> {
  const slides = parsed.groups.flatMap((group) => group.slides);
  const shown = deck.slides.flatMap((slide, index) => (slide.hidden ? [] : [index]));
  const indices = slides.map((_, place) => sourceIndexOf(place));
  // The picture route adds media only when its pages match every shown slide, in source order.
  if (indices.length !== shown.length || indices.some((index, place) => index !== shown[place])) return;
  const playback: KeyDeck = {
    ...deck,
    slides: deck.slides.map((slide) => ({
      ...slide,
      ...(slide.deck
        ? { deck: { ...slide.deck, media: slide.deck.media.filter((m) => m.shapeId !== 'soundtrack') } }
        : {}),
    })),
  };
  slides.forEach((slide, place) => {
    const index = shown[place];
    if (index === undefined || !playback.slides[index]?.deck?.media.length) return;
    const chunks = deck.builds[index]?.chunks ?? [];
    const stepsMs = Array.from({ length: 1 + Math.max(0, ...chunks.map((c) => c.step)) }, () => 0);
    for (const chunk of chunks)
      stepsMs[chunk.step] = Math.max(stepsMs[chunk.step] ?? 0, chunk.delayMs + chunk.durationMs);
    const made = {
      steps: [],
      media: [],
      ...slide.deck,
      motion: { effects: [], stepsMs, approximate: false },
    };
    if (deckSlideSchema.safeParse(made).success) slide.deck = made;
  });
  await addNativeDeckMedia(
    parsed,
    playback,
    deckFile,
    sourcePath,
    join(work, 'key-media'),
    ffmpeg,
    deckDir,
    shown,
  );
  const count = slides.reduce((sum, slide) => sum + (slide.deck?.media.length ?? 0), 0);
  if (count > 0)
    parsed.issues.push({
      severity: 'info',
      code: 'key-media-playback',
      message: 'Movies and sounds keep their own starts and delays. Next plays each click.',
      fix: null,
    });
}
