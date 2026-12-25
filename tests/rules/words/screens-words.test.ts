import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..', '..');
/** A file's words, its line breaks (JSX wraps them) as single spaces. */
const words = (file: string) => readFileSync(join(ROOT, file), 'utf8').replace(/\s+/gu, ' ');

/*
 * The screens that set themselves, told in whole sentences (alpha.27 A, the lead, 9 Dec): Start here's step 3 said
 * "…the audience picture, the next the stage", its verb left out, and so did the welcome, the setup wizard's Screens
 * step, the Screens panel and the manual's page. Today's first steps have their words in operator/today/today-view.test.ts.
 */
describe('the screens that set themselves, told in whole sentences', () => {
  it.each([
    'src/renderer/src/setup/Welcome.tsx',
    'src/renderer/src/setup/SetupWizard.tsx',
    'src/renderer/src/screens/ScreensPanel.tsx',
    'docs/manual/screens.md',
  ])('%s: the next shows the stage, its verb said', (file) => {
    const text = words(file);
    expect(text).toContain('the first extra screen shows the audience picture; the next shows the stage.');
    expect(text).not.toMatch(/the next (one )?the stage/u);
  });
});
