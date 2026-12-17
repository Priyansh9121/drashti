import { basename, relative } from 'node:path';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { failTextLines } from './fail-text';

/**
 * On CI (playwright.config.ts): each attempt that ends other than as it should is said in the log as it ends
 * (FAIL_TEXT lines, fail-text.ts), so a run cancelled before Playwright's end block still says what failed and why.
 * A skip is not said. Log only.
 */
export default class FailTextReporter implements Reporter {
  onTestEnd(test: TestCase, result: TestResult): void {
    if (result.status === test.expectedStatus || result.status === 'skipped') return;
    const first = result.errors[0]?.location;
    const lines = failTextLines({
      where: `${basename(test.location.file)}:${String(test.location.line)}`,
      title: test.title,
      retry: result.retry,
      status: result.status,
      ms: result.duration,
      errors: result.errors.map((error) => error.message ?? error.value ?? ''),
      at: first ? `${relative(process.cwd(), first.file).split('\\').join('/')}:${String(first.line)}` : null,
    });
    for (const line of lines) console.log(line);
  }
}
