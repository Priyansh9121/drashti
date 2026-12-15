import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The arranged top bar's words with the tools in it (SC-RUN1 RC8, then the lead's ruling of 16 Dec 2026: one measured
 * rule in place of RC8's 2064 and 2256 px): header-arrangement.css keeps the group's words and Picture in Picture's
 * words and ↗ out from 1440 px wherever the tools are in the top bar, unless the bar measured room for them
 * (top-bar-fold.ts sets data-header-words-fit; renderer/src/operator/header-arrangement-words.test.tsx checks where),
 * and દૃષ્ટિ keeps PARITY-PHOTOS' 1440 px. Read here, as middle-words-contrast.test.ts reads the renderer's CSS: a
 * renderer test cannot read a file.
 */
const css = readFileSync(
  join(__dirname, '..', 'renderer', 'src', 'operator', 'header-arrangement.css'),
  'utf8',
)
  // Its rules alone, without its notes (a note may name what a rule holds), on one line.
  .replace(/\/\*[\s\S]*?\*\//gu, '')
  .replace(/\s+/gu, ' ');

describe('header-arrangement.css', () => {
  /** Every `@media (width >= 1440px)` block, its rules whole. */
  const wide = () => {
    const head = '@media (width >= 1440px) {';
    const blocks: string[] = [];
    for (let at = css.indexOf(head); at !== -1; at = css.indexOf(head, at + head.length)) {
      const next = css.indexOf('@media', at + head.length);
      blocks.push(css.slice(at, next === -1 ? undefined : next));
    }
    return blocks;
  };

  it('keeps the icons alone from 1440 px wherever the tools are in the top bar, until the bar measured room for the words', () => {
    const measured = wide().filter((block) => block.includes('data-header-words-fit'));
    expect(measured).toHaveLength(1);
    const [block = ''] = measured;
    for (const part of [
      "[data-header-arranged][data-header-tools='topbar']:not([data-header-words-fit]) [data-header-words]",
      "[data-header-arranged][data-header-tools='topbar']:not([data-header-words-fit]) button:has(> [data-header-words])",
      "[data-header-arranged][data-header-tools='topbar']:not([data-header-words-fit]) [data-top-pip] [data-opens-window]",
    ])
      expect(block).toContain(part);
    expect(block).toContain('width: 32px !important;');
    expect(block).toContain('clip: rect(0, 0, 0, 0);');
  });

  it('holds no fixed width for the top bar’s words any more, Phones off or on', () => {
    expect(css).not.toMatch(/@media \(\d+px <= width/u);
    expect(css).not.toContain('[data-header-crowded]');
  });

  it('leaves the rail and grid arrangements their 1440 px words, and દૃષ્ટિ its 1440 px everywhere', () => {
    expect(wide().length).toBeGreaterThanOrEqual(2);
    expect(css).not.toMatch(/data-header-tools='(rail|grid)'/u);
    for (const block of wide().filter((b) => b.includes('data-header-words-fit')))
      expect(block).not.toContain('data-wordmark');
  });
});
