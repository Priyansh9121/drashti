import type { SpeechLanguage } from './speech';

/** Ephemeral phase D data. Never status/API/recovery/log data. */
export interface CaptionRevision {
  sessionId: string;
  phraseId: string;
  revision: number;
  sourceLanguage: SpeechLanguage;
  targetLanguage: SpeechLanguage;
  sourceText: string;
  startAt: number;
  endAt: number;
  /** Trusted adapter values use Main's monotonic clock. Legacy Heard envelopes are mapped once on ingress. */
  timeDomain?: 'main';
  status: 'provisional' | 'settled' | 'corrected';
  parent?: {
    enginePhraseId: string;
    observationSequence: number;
    rangeStart: number;
    rangeEnd: number;
    timingPrecision: 'phrase';
  };
}

export interface CaptionCorrection extends Pick<CaptionRevision, 'sessionId' | 'phraseId' | 'revision'> {
  text: string;
}

export interface CaptionReview {
  version: number;
  canCorrect: boolean;
  on: boolean;
  sessionId: string | null;
  current: CaptionRevision | null;
  previous: CaptionRevision | null;
  busy: boolean;
  omitted: number;
}
