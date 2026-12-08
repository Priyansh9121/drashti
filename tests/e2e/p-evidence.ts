import { test } from '@playwright/test';
import { relative, sep } from 'node:path';

/*
 * P_EVIDENCE_V1 (alpha.27, 8 Dec 2026): when the passive observers of the held P groups print (deck-show, one-click,
 * opening, and the quit crash's dump in helpers.ts). The held groups passed in isolation and failed only late in a long
 * Mac part of a full run (C/work/evening8-triage.md, (c)), so they print in a full run as well as on a selection naming
 * them: on CI only, and only for the test that asks (each asks from inside its own test). Never a verdict: nothing here
 * throws into a test or changes what it checks.
 */

/** The running test's own file (from the repository's root, as SPECS names one) and its line; null outside a test. */
function ownTest(): { file: string; line: number } | null {
  try {
    const info = test.info();
    return { file: relative(process.cwd(), info.file).split(sep).join('/'), line: info.line };
  } catch {
    return null;
  }
}

/**
 * Whether the running test prints its P_EVIDENCE_V1 lines: on CI, in a full run (no SPECS), or on a selection naming
 * this test by its line or its whole file. `fullRunFiles`, for a caller every test passes through (the quit in
 * helpers.ts): in a full run, only a test of these files prints.
 */
export function pEvidenceWanted(fullRunFiles?: readonly string[]): boolean {
  try {
    if (process.env['CI'] !== 'true') return false;
    const own = ownTest();
    if (!own) return false;
    const specs = (process.env['SPECS'] ?? '').split(/\s+/u).filter((s) => s !== '');
    if (specs.length === 0) return fullRunFiles === undefined || fullRunFiles.includes(own.file);
    return specs.includes(`${own.file}:${String(own.line)}`) || specs.includes(own.file);
  } catch {
    return false;
  }
}
