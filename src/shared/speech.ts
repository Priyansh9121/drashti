/* The sound taken for a recording, and the languages of captions' words. */

/** The stream's raw sound tap supplies mono PCM at this sample rate. */
export const SPEECH_RATE = 16_000;

/** The languages of captions' words: Gujarati, Hindi, Sanskrit and English. */
export const SPEECH_LANGUAGES = ['gu', 'hi', 'sa', 'en'] as const;
export type SpeechLanguage = (typeof SPEECH_LANGUAGES)[number];
