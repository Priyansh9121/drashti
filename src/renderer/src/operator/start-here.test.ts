import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StartHere } from './StartHere';

/*
 * Start here's step 3 in a whole sentence (alpha.27 A, the owner's screenshot map, 9 Dec): it read "A display
 * plugged in shows the audience picture, the next the stage", a sentence with its verb left out. Its card at
 * 1024 × 645 is small-window.spec's and first-start.spec's.
 */
describe('Start here', () => {
  it('says step 3 in a whole sentence: the first screen shows the audience picture; the next shows the stage', () => {
    const html = renderToStaticMarkup(createElement(StartHere));
    const steps = html.split('data-testid="start-step"').slice(1);
    expect(steps).toHaveLength(3);
    expect(steps[2]).toContain('The screens set themselves');
    expect(steps[2]).toContain('The first screen shows the audience picture; the next shows the stage.');
    expect(html).not.toContain('the next the stage');
  });
});

const ROOT = join(__dirname, '..', '..', '..', '..');
/** A file's words, its line breaks (JSX wraps them) as single spaces. */
const words = (file: string) => readFileSync(join(ROOT, file), 'utf8').replace(/\s+/gu, ' ');

// The same left-out verb where the screens' jobs are told (the lead, 9 Dec): the welcome, the setup wizard's Screens
// step, the Screens panel and the manual's page each say it in a whole sentence too.
describe('the screens that set themselves, told in whole sentences', () => {
  it.each([
    'src/renderer/src/setup/Welcome.tsx',
    'src/renderer/src/setup/SetupWizard.tsx',
    'src/renderer/src/screens/ScreensPanel.tsx',
    'docs/manual/screens.md',
  ])('%s: the next shows the stage, its verb said', (file) => {
    const text = words(file);
    expect(text).toContain('shows the audience picture; the next shows the stage.');
    expect(text).not.toMatch(/the next (one )?the stage/u);
  });
});
