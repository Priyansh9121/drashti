/**
 * A failed end-to-end attempt said in the log the moment it ends (FAIL_TEXT, fail-text-reporter.ts): Playwright's
 * list reporter says why a test failed only in its end block, so a CI run cancelled before that block (GA29i,
 * 17 Dec: three reds, marks only) never says. Log only: nothing waits on it, nothing fails by it.
 */

/** The most lines of error said for one attempt; the rest are in the run's report. */
export const FAIL_TEXT_LINES = 20;
/** The longest line said, in characters. */
export const FAIL_TEXT_WIDTH = 400;

const ESC = String.fromCharCode(27);
/** Terminal colours, as Playwright writes them into an expect's message. */
const COLOURS = new RegExp(`${ESC}\\[[0-9;]*m`, 'gu');

/** One attempt of a test that ended other than as it should. */
export interface FailedAttempt {
  /** The test's file (its name only) and line. */
  where: string;
  title: string;
  /** 0 for the first try, 1 for the first retry. */
  retry: number;
  /** How it ended: failed, timedOut, interrupted (or passed, for a test that should fail). */
  status: string;
  ms: number;
  /** Each error's message (or the value thrown), as Playwright has it. */
  errors: readonly string[];
  /** Where the first error was thrown (file:line), if Playwright knows. */
  at: string | null;
}

/** The FAIL_TEXT lines for one failed attempt: a head line, then its errors' lines. */
export function failTextLines(attempt: FailedAttempt): string[] {
  const tried = attempt.retry === 0 ? 'first try' : `retry #${String(attempt.retry)}`;
  const at = attempt.at === null ? '' : `, at ${attempt.at}`;
  const head = `FAIL_TEXT ${attempt.where} > ${attempt.title} (${attempt.status}, ${tried}, ${(attempt.ms / 1000).toFixed(1)} s${at})`;
  const lines = attempt.errors
    .flatMap((error) => error.replace(COLOURS, '').split(/\r?\n/u))
    .map((line) => line.trimEnd())
    .filter((line) => line !== '');
  if (lines.length === 0) return [head, 'FAIL_TEXT   (no error text)'];
  const said = lines
    .slice(0, FAIL_TEXT_LINES)
    .map(
      (line) =>
        `FAIL_TEXT   ${line.length > FAIL_TEXT_WIDTH ? `${line.slice(0, FAIL_TEXT_WIDTH)}...` : line}`,
    );
  if (lines.length > FAIL_TEXT_LINES)
    said.push(`FAIL_TEXT   ... and ${String(lines.length - FAIL_TEXT_LINES)} more lines, in the report`);
  return [head, ...said];
}
