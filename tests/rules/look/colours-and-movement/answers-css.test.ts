import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
} from '../../../../src/shared/appearance/colours/approved-look';
import { contrastRatio } from '../../../../src/shared/words/contrast';

/** What the looks of alpha.31's small answers promise (renderer/src/ui/movement/answers31.css). */
const css = (path: string) =>
  readFileSync(join(import.meta.dirname, '../../../../src/renderer/src', path), 'utf8');

it('the light over words of work passes three times, then rests; their button is not faded', () => {
  const answers = css('ui/movement/answers31.css');
  expect(answers).not.toContain('infinite');
  expect(answers.match(/var\(--a30-sheen\) linear 3 both;/gu)).toHaveLength(2);
  expect(answers).toMatch(/\[data-variant\]:disabled:has\(\[data-working31\]\) \{\s*opacity: 1 !important;/u);
});

it('the light moves inside the words’ own box, so nothing they are in can scroll sideways for it', () => {
  const answers = css('ui/movement/answers31.css');
  // The box over the words stays and cuts; the window in it and the words in that are what move.
  const box = /\n\[data-work-light31\] \{([^}]*)\}/u.exec(answers)?.[1] ?? '';
  expect(box).toContain('inset: 0;');
  expect(box).toContain('overflow: hidden;');
  expect(box).not.toMatch(/animation|transform|translate|mask/u);
  for (const [part, name] of [
    ['', 'work-light31'],
    ['::before', 'work-words31'],
  ] as const)
    // The words are found by their own mark, no longer by a bare `i` (d284cfbb4).
    expect(answers).toMatch(
      new RegExp(`\\n\\[data-work-light31\\] > \\[data-words\\]${part} \\{[^}]*animation: ${name} `, 'u'),
    );
});

it('quiet words on a menu, a badge and the cued video’s card read 7 to 1 in every colour', () => {
  expect(css('styles/console-look.css')).toMatch(
    /:is\(\[role='menu'\], \[data-badge\], \[data-testid='video-cue'\]\):not\(\[data-header\] \*\) \{\s*--color-muted: var\(--console-quiet-s2\);\s*--color-faint: var\(--console-quiet-s2\);/u,
  );
  for (const { id, t } of APPROVED_COLOURS_30)
    expect(
      contrastRatio(approvedConsoleVars30(t)['--console-quiet-s2'] ?? '', t.s2),
      id,
    ).toBeGreaterThanOrEqual(7);
});
