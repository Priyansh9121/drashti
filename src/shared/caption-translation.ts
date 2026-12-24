import type { SpeechLanguage } from './speech';

/*
 * What an old library or saved state may still say of captions in another language than the speaker's (alpha.24 to
 * alpha.29, removed in alpha.30): the setting "Captions in" (migration 093), read so a library opens unchanged, and
 * the stage's own band beside a translation, which a saved state may carry.
 */

/** "Captions in": the speaker's own language, or one of three others. */
export const CAPTION_TARGETS = ['same', 'gu', 'hi', 'en'] as const;
export type CaptionTarget = (typeof CAPTION_TARGETS)[number];
export const DEFAULT_CAPTION_TARGET: CaptionTarget = 'same';

/** The speaker's own words for the stage screens while the audience screens and the stream show a translation. */
export interface CaptionStageBand {
  lines: string[];
  language: SpeechLanguage;
  fit?: true;
}
