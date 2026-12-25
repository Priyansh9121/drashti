import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { formatBytes } from '../../../shared/words/format';
import { CrashFilesChoice, type KeptCrashFiles } from './CrashFilesChoice';

/*
 * sec27c SHOULD-5b: Report a Problem's choice to send the crash files kept on this computer said each holds
 * what a part of Drashti had in memory, which can include words from slides. A crash file can hold more than
 * that, so the choice says so in the owner's words (q:2601, his "Proposed notice"), and whom to send it to.
 */
const OWNERS_WORDS =
  'A crash file can hold anything Drashti had open, such as slide words, stream keys or Wi-Fi details. Only include it for someone you trust.';
const KEPT: KeptCrashFiles = { count: 2, bytes: 3 * 1024 * 1024 };
const render = (crash: KeptCrashFiles | null) =>
  renderToStaticMarkup(createElement(CrashFilesChoice, { crash, checked: false, onChange: () => undefined }));

describe('Report a Problem’s choice to send the crash files kept on this computer (sec27c SHOULD-5b)', () => {
  it('says what a crash file can hold, and whom to send it to, in the owner’s words', () => {
    const html = render(KEPT);
    expect(html).toContain(`Crash files: 2 (${formatBytes(KEPT.bytes)}). ${OWNERS_WORDS}`);
    expect(html, 'the earlier sentence is gone').not.toContain('had in memory');
  });

  it('is not shown when no crash files are kept', () => {
    expect(render(null)).toBe('');
  });

  it('is the one Report a Problem shows, with the crash files it found as it opened', () => {
    const [dialog = ''] = Object.values(
      import.meta.glob<string>('./ReportDialog.tsx', { query: '?raw', import: 'default', eager: true }),
    );
    expect(dialog.match(/<CrashFilesChoice\b/gu)).toHaveLength(1);
    expect(dialog).toMatch(/<CrashFilesChoice\s+crash=\{opened\?\.crash\}\s+checked=\{s\.crashFiles\}/u);
    expect(dialog).toMatch(/setTick\('crashFiles', on\)/u);
    expect(dialog, 'no crash files choice of its own').not.toMatch(/Crash files:/u);
  });
});
