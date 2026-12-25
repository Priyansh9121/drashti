/*
 * P_EVIDENCE_V1 (P8 and P9, macp9b, 9 Dec 2026), as values only. No Playwright here, so a unit test reads it
 * (tests/rules/e2e-tools/e2e-p-deck.test.ts).
 *
 * P8: how the restarted Drashti's output started, from that start's own copy of its log (helpers.ts logCopyHere:
 * drashti-<n>.log in the test's output folder, every line from its first): when the output opened, when Chromium's word
 * on how it draws reached it, how its warm-up ended (drew everything, or stopped at its 8-s cap: a window that drew no
 * frames), and when its first frame of the show was said. Each as ms from the log's first line, on the same clock as
 * when allShow began, so the line says whether the warm-up ended on frames or by its clock, and how long before the
 * colour was looked for. And when the operator window was shown and drew its controls (macp10, 9 Dec 2026): windowed
 * outputs are never on top, so of the operator window and the output, the one shown last is in front, and a window
 * under another draws no frames on CI. Only times, kinds and counts: never a name, a display or a path.
 *
 * P9: the deck video's own state when its poll gave up (deck-show.spec.ts deckVideoRead), as numbers.
 */

import { closeSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';

/** The most of a log copy read (bytes): one start's own log is far smaller. */
export const LOG_READ_BYTES = 4 * 1024 * 1024;

const COPY = /^drashti-(\d+)\.log$/u;

/**
 * The text of the newest start's log copy in `dir` (the highest drashti-<n>.log: the start that is running, after any
 * start again), its first `maxBytes` at most; '' when there is none or it cannot be read.
 */
export function newestLogCopy(dir: string, maxBytes = LOG_READ_BYTES): string {
  try {
    let newest: string | null = null;
    let highest = -1;
    for (const name of readdirSync(dir)) {
      const n = Number(COPY.exec(name)?.[1] ?? Number.NaN);
      if (Number.isSafeInteger(n) && n > highest) {
        highest = n;
        newest = name;
      }
    }
    if (newest === null) return '';
    const fd = openSync(join(dir, newest), 'r');
    try {
      const buffer = Buffer.alloc(maxBytes);
      const read = readSync(fd, buffer, 0, maxBytes, 0);
      return buffer.subarray(0, read).toString('utf8');
    } finally {
      closeSync(fd);
    }
  } catch {
    return '';
  }
}

/**
 * The number of the newest start's log copy in `dir` (the highest drashti-<n>.log), or 0 when there is none or it
 * cannot be read: 1 is the test's first start, 2 or more a start again (P8's wait reads only a relaunch's own).
 */
export function newestLogCopyNumber(dir: string): number {
  try {
    let highest = 0;
    for (const name of readdirSync(dir)) {
      const n = Number(COPY.exec(name)?.[1] ?? Number.NaN);
      if (Number.isSafeInteger(n) && n > highest) highest = n;
    }
    return highest;
  } catch {
    return 0;
  }
}

/** How Chromium's word on an output's drawing was said (warm-up-choice.ts warmUpLine). */
export type WarmUpTold = 'chip' | 'unclear' | 'none' | 'stage' | 'other';

/** How an output's warm-up ended, as its log line says it (warm-up-choice.ts warmUpEndLine). */
export type WarmUpHow = 'drawn' | 'cap' | 'unseen' | 'error' | 'cut' | 'other';

/** The restarted output's start, each time in ms from the log's first line (null: not said in the log). */
export interface OutputStartValues {
  /** When allShow began (the observer's start). */
  readFrom: number | null;
  /** The first output window opened ("Opening output …"). */
  opened: number | null;
  /** Chromium's word on how it draws reached the first output ("Warm-up: …, for output …"): how, and when. */
  told: [WarmUpTold, number] | null;
  /** The first output's warm-up ended ("Warm-up of output …: …"): how, how long it took (ms), why if cut, and when. */
  ended: [WarmUpHow, number | null, string | null, number] | null;
  /** The first output's first frame of the show said ("Start: output … first painted revision …"). */
  painted: number | null;
  /** The operator window shown, so brought to the front ("Start: operator window shown at …", said as it shows). */
  operatorShown: number | null;
  /** The operator window said it drew its controls ("Start: operator window drawn at … (…)"). */
  operatorDrawn: number | null;
  /** Its answer on HEVC said (hevcAnswerSaid): its GPU process had listed its video decoders by then. */
  hevcAnswered: number | null;
  /** Warm-up ends said for any output (more than one: a reloaded output, or more screens). */
  ends: number;
  /** The watchdog's lines on an output not answering ("Watchdog: output … unresponsive / hung / crashed"). */
  outputHung: number;
  /** "A GPU process stopped" lines. */
  gpuStopped: number;
  /** Lines with a time read. */
  lines: number;
}

const LINE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z) \[[a-z]+\] (.*)$/u;
const TOLD = /^Warm-up: (.*), for output "/u;
const ENDED = /^Warm-up of output ".*?": (.*)$/u;
const PAINTED = /^Start: output ".*?" first painted revision \d+ at -?\d+ ms$/u;
const OPERATOR_SHOWN = /^Start: operator window shown at -?\d+ ms$/u;
const OPERATOR_DRAWN = /^Start: operator window drawn at -?\d+ ms \(/u;
const OUTPUT_HUNG = /^Watchdog: output ".*?" (?:unresponsive|hung|crashed)\b/u;

/** How a start's answer on HEVC was said (main/index.ts askHevc), one of HEVC_SAID. */
export type HevcSaid = 'plays' | 'cannot' | 'untold';

/**
 * Main's own words for a start's answer on HEVC (main/index.ts askHevc; e2e-p-deck.test.ts checks they are there):
 * asked in a page of its own once the operator window has loaded, and answered by Chromium only once its GPU process
 * has listed its video decoders (about 15 s on CI's Mac late in a job: convert/plan/hevc-page.ts). Not asked when a test
 * gives the answer (DRASHTI_TEST_PLAYS_HEVC without DRASHTI_TEST_HEVC_ANSWER_MS).
 */
export const HEVC_SAID: readonly (readonly [HevcSaid, string])[] = [
  ['plays', 'This computer plays HEVC video'],
  ['cannot', 'This computer cannot play HEVC video: imports convert it by itself'],
  ['untold', 'Whether this computer plays HEVC video could not be told'],
];

function hevcSaidIn(said: string): HevcSaid | null {
  for (const [kind, words] of HEVC_SAID) if (said === words) return kind;
  return null;
}

/** The first answer on HEVC a log copy's `text` says, or null while it says none. */
export function hevcAnswerSaid(text: string): HevcSaid | null {
  for (const line of text.split('\n')) {
    const kind = hevcSaidIn(LINE.exec(line)?.[2] ?? '');
    if (kind !== null) return kind;
  }
  return null;
}

function toldOf(what: string): WarmUpTold {
  if (what.startsWith('none (stage)')) return 'stage';
  if (what.startsWith('skipped, no graphics chip')) return 'none';
  if (what.startsWith('as before, a graphics chip')) return 'chip';
  if (what.startsWith('as before, the graphics status unclear')) return 'unclear';
  return 'other';
}

const SECONDS = String.raw`(\d+(?:\.\d+)?) s`;
const ENDS: readonly (readonly [WarmUpHow, RegExp])[] = [
  ['drawn', new RegExp(`^drew everything in ${SECONDS}$`, 'u')],
  ['cap', new RegExp(`^stopped at its longest, ${SECONDS}$`, 'u')],
  ['unseen', new RegExp(`^ended after ${SECONDS}, its window hidden$`, 'u')],
  ['error', new RegExp(`^ended after ${SECONDS} by a scene that failed as it drew$`, 'u')],
  [
    'cut',
    new RegExp(
      `^cut short after ${SECONDS}(, told it draws without a graphics chip|, a stage screen now)?$`,
      'u',
    ),
  ],
];

function endOf(how: string): [WarmUpHow, number | null, string | null] {
  for (const [kind, pattern] of ENDS) {
    const m = pattern.exec(how);
    if (!m) continue;
    const ms = Math.round(Number(m[1]) * 1000);
    const why =
      kind !== 'cut' ? null : m[2] === undefined ? 'other' : m[2].includes('chip') ? 'no-gpu' : 'stage';
    return [kind, Number.isFinite(ms) ? ms : null, why];
  }
  return ['other', null, null];
}

/**
 * The restarted output's start from its log copy's `text`, every time from the log's first line, `observedAt` (this
 * computer's clock, ms) being when allShow began; 'none' when no line has a time.
 */
export function outputStartValues(text: string, observedAt: number): OutputStartValues | 'none' {
  let first: number | null = null;
  const values: OutputStartValues = {
    readFrom: null,
    opened: null,
    told: null,
    ended: null,
    painted: null,
    operatorShown: null,
    operatorDrawn: null,
    hevcAnswered: null,
    ends: 0,
    outputHung: 0,
    gpuStopped: 0,
    lines: 0,
  };
  for (const line of text.split('\n')) {
    const m = LINE.exec(line);
    if (!m) continue;
    const at = Date.parse(m[1] ?? '');
    const said = m[2] ?? '';
    if (!Number.isFinite(at)) continue;
    first ??= at;
    const ms = at - first;
    values.lines++;
    if (values.opened === null && said.startsWith('Opening output "')) values.opened = ms;
    const told = TOLD.exec(said);
    if (told && values.told === null) values.told = [toldOf(told[1] ?? ''), ms];
    const ended = ENDED.exec(said);
    if (ended) {
      values.ends++;
      values.ended ??= [...endOf(ended[1] ?? ''), ms];
    }
    if (values.painted === null && PAINTED.test(said)) values.painted = ms;
    if (values.operatorShown === null && OPERATOR_SHOWN.test(said)) values.operatorShown = ms;
    if (values.operatorDrawn === null && OPERATOR_DRAWN.test(said)) values.operatorDrawn = ms;
    if (values.hevcAnswered === null && hevcSaidIn(said) !== null) values.hevcAnswered = ms;
    if (OUTPUT_HUNG.test(said)) values.outputHung++;
    if (said.startsWith('A GPU process stopped (')) values.gpuStopped++;
  }
  if (first === null) return 'none';
  values.readFrom = Number.isFinite(observedAt) ? Math.round(observedAt - first) : null;
  return values;
}

/** The deck video's state when P9's poll gave up, by name (deck-show.spec.ts deckVideoRead gives them in this order). */
const VIDEO_KEYS = [
  'paused',
  'ended',
  'seeking',
  't',
  'sinceClick',
  'duration',
  'ready',
  'network',
  'error',
  'buffered',
  'rate',
  'w',
  'h',
] as const;

export type DeckVideoValues = Record<(typeof VIDEO_KEYS)[number], number | null>;

/** The page's read as values only (numbers to 3 places, or null); 'bad' for anything that is not that read. */
export function deckVideoValues(raw: unknown): DeckVideoValues | 'bad' {
  if (!Array.isArray(raw) || raw.length !== VIDEO_KEYS.length) return 'bad';
  const values = {} as DeckVideoValues;
  for (const [i, key] of VIDEO_KEYS.entries()) {
    const v: unknown = raw[i];
    if (v !== null && (typeof v !== 'number' || !Number.isFinite(v))) return 'bad';
    values[key] = v === null ? null : Math.round(v * 1000) / 1000;
  }
  return values;
}
