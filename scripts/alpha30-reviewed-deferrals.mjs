// Owner-reviewed, alpha.30 only. This is a named list, never a pattern that can hide a new failure.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
export const alpha30Deferrals = JSON.parse(
  readFileSync(join(process.cwd(), 'scripts', 'alpha30-reviewed-deferrals.json'), 'utf8'),
);
export function reviewedTestPatterns(version, enabled = false) {
  if (!enabled) return [];
  if (version !== alpha30Deferrals.version)
    throw new Error('Remove the alpha.30 CI exception and restore its checks before alpha.31.');
  const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const seen = new Set();
  const categories = new Set([
    'old-rail',
    'old-header',
    'old-widths',
    'old-motion',
    'removed-look',
    'removed-ai',
    'live-words',
    'known-ci-speed',
  ]);
  return alpha30Deferrals.tests.map((test) => {
    if (
      !/^[\w-]+\.spec\.ts$/u.test(test.file) ||
      !test.title ||
      /[\r\n]/u.test(test.title) ||
      !categories.has(test.category) ||
      !test.cause ||
      test.due !== '1.0.0-alpha.31'
    )
      throw new Error('Invalid alpha.30 named deferral');
    const key = `${test.file} ${test.title}`;
    if (seen.has(key)) throw new Error(`Duplicate alpha.30 deferral: ${key}`);
    seen.add(key);
    return new RegExp(`(?:^|\\s)${escape(test.file)}\\s+(?:.*?\\s)?${escape(test.title)}$`, 'u');
  });
}
export function requiredJobsForVersion(version, allRequired) {
  if (version !== '1.0.0-alpha.30') return allRequired;
  const omitted = alpha30Deferrals.omittedDuplicateJobs;
  const expected = [1, 2, 3].map((part) => `End-to-end in Black, part ${part} of 3 (windows-latest)`);
  if (JSON.stringify(omitted) !== JSON.stringify(expected))
    throw new Error('Only the three owner-approved duplicate Black jobs may be omitted.');
  return allRequired.filter((name) => !omitted.includes(name));
}
