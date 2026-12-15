import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARRANGED_TOPBAR_WORDS_FROM } from '../renderer/src/operator/top-bar';

/*
 * The arranged top bar's words with the tools in it (SC-RUN1 RC8; renderer/src/operator/header-arrangement-words.test.tsx
 * works out ARRANGED_TOPBAR_WORDS_FROM): header-arrangement.css keeps the group's words and Picture in Picture's words
 * and ↗ out from 1440 px to there, with the tools in the top bar only, and દૃષ્ટિ at PARITY-PHOTOS' 1440 px. Read here,
 * as middle-words-contrast.test.ts reads the renderer's CSS: a renderer test cannot read a file.
 */
const css = readFileSync(
  join(__dirname, '..', 'renderer', 'src', 'operator', 'header-arrangement.css'),
  'utf8',
);

describe('header-arrangement.css', () => {
  const block = (from: number, below: number) => {
    const head = `@media (${String(from)}px <= width < ${String(below)}px) {`;
    const at = css.indexOf(head);
    expect(at, head).toBeGreaterThan(-1);
    const next = css.indexOf('@media', at + head.length);
    return css.slice(at, next === -1 ? undefined : next);
  };

  it('keeps the icons alone from 1440 px to the quiet width wherever the tools are in the top bar', () => {
    const quiet = block(1440, ARRANGED_TOPBAR_WORDS_FROM.quiet);
    for (const part of [
      "[data-header-arranged][data-header-tools='topbar'] [data-header-words]",
      "[data-header-arranged][data-header-tools='topbar'] button:has(> [data-header-words])",
      "[data-header-arranged][data-header-tools='topbar'] [data-top-pip] [data-opens-window]",
    ])
      expect(quiet).toContain(part);
    expect(quiet).toContain('width: 32px !important;');
  });

  it('and with Phones on to the crowded width', () => {
    const crowded = block(ARRANGED_TOPBAR_WORDS_FROM.quiet, ARRANGED_TOPBAR_WORDS_FROM.crowded);
    for (const part of [
      "[data-header-arranged][data-header-tools='topbar'][data-header-crowded] [data-header-words]",
      "[data-header-arranged][data-header-tools='topbar'][data-header-crowded] button:has(> [data-header-words])",
      "[data-header-arranged][data-header-tools='topbar'][data-header-crowded] [data-top-pip] [data-opens-window]",
    ])
      expect(crowded).toContain(part);
  });

  it('leaves the rail and grid arrangements their 1440 px words, and દૃષ્ટિ its 1440 px everywhere', () => {
    expect(css).toContain('@media (width >= 1440px) {');
    expect(css).not.toMatch(/data-header-tools='(rail|grid)'/u);
    const { quiet, crowded } = ARRANGED_TOPBAR_WORDS_FROM;
    expect(block(1440, quiet)).not.toContain('data-wordmark');
    expect(block(quiet, crowded)).not.toContain('data-wordmark');
  });
});
