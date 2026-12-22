import { describe, expect, it } from 'vitest';
import {
  alpha30Deferrals,
  requiredJobsForVersion,
  reviewedTestPatterns,
} from '../../../scripts/alpha30-reviewed-deferrals.mjs';
import { APP_JOBS, MAC_JOBS, REQUIRED_JOBS, ciCheck } from '../../../scripts/release-gate.mjs';

describe('owner-reviewed alpha.30-only omissions', () => {
  it('keeps every other version’s complete policy; alpha.30 requires secrets, types and lint from its push', () => {
    for (const version of ['1.0.0-alpha.29', '1.0.0-alpha.31', '1.0.0'])
      expect(requiredJobsForVersion(version, REQUIRED_JOBS)).toBe(REQUIRED_JOBS);
    const required = requiredJobsForVersion('1.0.0-alpha.30', REQUIRED_JOBS);
    expect(required).toEqual([
      'Secret scan (gitleaks, whole history)',
      'Typecheck, lint, unit tests (Ubuntu)',
    ]);
    const sha = 'a'.repeat(40),
      runs = [{ id: 1, event: 'push', head_sha: sha }];
    const jobs = [...new Set([...APP_JOBS, ...required])].map((name) => ({ name, conclusion: 'success' }));
    const onlyRequired = jobs.filter((job) => required.includes(job.name));
    expect(ciCheck(runs, { 1: onlyRequired }, sha, {}, required, MAC_JOBS).ok).toBe(true);
    for (const job of onlyRequired)
      for (const conclusion of ['failure', 'skipped', 'cancelled', null])
        expect(
          ciCheck(
            runs,
            { 1: onlyRequired.map((entry) => (entry === job ? { ...entry, conclusion } : entry)) },
            sha,
            {},
            required,
            MAC_JOBS,
          ).ok,
          `${job.name}: ${String(conclusion)}`,
        ).toBe(false);
    for (const name of required)
      expect(
        ciCheck(runs, { 1: jobs.filter((job) => job.name !== name) }, sha, {}, required, MAC_JOBS).ok,
        name,
      ).toBe(false);
    expect(
      ciCheck(
        [{ id: 1, event: 'workflow_dispatch', head_sha: sha }],
        { 1: jobs },
        sha,
        {},
        required,
        MAC_JOBS,
      ).ok,
    ).toBe(false);
    expect(ciCheck(runs, { 1: jobs }, 'b'.repeat(40), {}, required, MAC_JOBS).ok).toBe(false);
    // The generic gate still requires every original Black job; its denial tests remain unchanged.
    expect(
      ciCheck(
        runs,
        { 1: jobs.filter((job) => !alpha30Deferrals.omittedDuplicateJobs.includes(job.name)) },
        sha,
      ).ok,
    ).toBe(false);
  });
  it('has no local default skips, fails closed for alpha.31, and matches only the named file and complete title', () => {
    expect(reviewedTestPatterns('1.0.0-alpha.30')).toEqual([]);
    expect(() => reviewedTestPatterns('1.0.0-alpha.31', true)).toThrow('restore');
    const patterns = reviewedTestPatterns('1.0.0-alpha.30', true);
    expect(patterns).toHaveLength(alpha30Deferrals.tests.length);
    for (const [i, entry] of alpha30Deferrals.tests.entries()) {
      const pattern = patterns[i];
      expect(pattern?.test(`rest ${entry.file} ${entry.title}`)).toBe(true);
      expect(pattern?.test(`rest different.spec.ts ${entry.title}`)).toBe(false);
      expect(pattern?.test(`rest ${entry.file} ${entry.title} plus a safety check`)).toBe(false);
    }
  });
});
