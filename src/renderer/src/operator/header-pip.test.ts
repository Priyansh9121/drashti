import { describe, expect, it } from 'vitest';
import { MAY_SHOW_ICON_ALONE, WORDS_FROM } from './top-bar';

/*
 * Picture in Picture in the top bar (alpha.27, the owner's review of 8 Dec, item 9: "add Picture in Picture to the TOP
 * header near Screens/Stream/Phones"), where Ready? was (item 10 took it to the Tools menu): it opens the Picture in
 * Picture panel beside LIVE (alpha.27, pipux10), as Tools › Picture in Picture… does, and never picks a source itself.
 */

// Header.tsx's own text (the header draws only in a window: its states read the page). Vite hands it over.
const source =
  Object.values(
    import.meta.glob<string>('./Header.tsx', { query: '?raw', import: 'default', eager: true }),
  )[0] ?? '';

describe('Picture in Picture in the top bar', () => {
  it('sits after Stream and Phones, before Screens: opens the Picture in Picture panel, its words for screen readers only where narrow', () => {
    const at = [
      'data-testid="open-stream"',
      'data-testid="open-network"',
      'data-testid="open-pip"',
      'icon={Monitor} onClick={onOpenScreens}',
    ].map((mark) => source.indexOf(mark));
    expect(
      at.every((i) => i >= 0),
      String(at),
    ).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const pip = source.slice(source.lastIndexOf('<Button', at[2]), source.indexOf('</Button>', at[2]));
    expect(pip).toMatch(/icon=\{PictureInPicture2\}/u);
    expect(pip).toMatch(/onClick=\{\(\) => \{\s*openPip\(\);\s*\}\}/u);
    expect(pip).toMatch(/className=\{iconClass\('pip', crowded\)\}/u);
    expect(pip).toMatch(/<Words button="pip" crowded=\{crowded\}>\s*Picture in Picture\s*<\/Words>/u);
    expect(source).not.toContain('open-ready');
  });

  it('gives up its words after Simple Mode and before Phones and Stream as the window narrows', () => {
    expect([...MAY_SHOW_ICON_ALONE]).toEqual(['simple', 'pip', 'phones', 'stream']);
    expect(WORDS_FROM.pip.quiet).toBeLessThan(WORDS_FROM.simple.quiet);
    expect(WORDS_FROM.pip.quiet).toBeGreaterThan(WORDS_FROM.phones.quiet);
  });
});
