import { describe, expect, it } from 'vitest';
import { MAY_SHOW_ICON_ALONE, WORDS_FROM } from './top-bar';

/*
 * Picture in Picture in the top bar (alpha.27, the owner's review of 8 Dec, item 9: "add Picture in Picture to the TOP
 * header near Screens/Stream/Phones"), where Ready? was (item 10 took it to the Tools menu). Since alpha.28 (P6 and P8
 * of the ui29 audit; the owner on 10 Dec: "a button in the top bar only, opening a simple window to go live or off")
 * it opens Picture in Picture's own window, marked ↗ as a window of its own, as Tools › Picture in Picture… does, and
 * never picks a source itself; while the box is up it is lit, a red tint and a red dot in its icon's place.
 */

// Header.tsx's own text (the header draws only in a window: its states read the page). Vite hands it over.
const source =
  Object.values(
    import.meta.glob<string>('./Header.tsx', { query: '?raw', import: 'default', eager: true }),
  )[0] ?? '';

/** The Picture in Picture button's own source, from its <Button to its </Button>. */
const pipButton = (): string => {
  const at = source.indexOf('data-testid="open-pip"');
  return source.slice(source.lastIndexOf('<Button', at), source.indexOf('</Button>', at));
};

describe('Picture in Picture in the top bar', () => {
  it('sits after Stream and Phones (or after the tools, where the top bar has them), before Screens, and opens its own window (openPip), never a source by itself', () => {
    // One part since alpha.31 (TopPip, which Simple Mode's top bar draws too), written before the bar: so where the bar
    // draws it is what is read.
    expect(source).toContain('const pip = <TopPip crowded={crowded} />;');
    const from = source.indexOf('const auxiliaryControls = (');
    const header = source.indexOf('<header');
    const at = [
      from,
      source.indexOf('data-testid="open-stream"', from),
      source.indexOf('data-testid="open-network"', from),
      header,
      ...[
        '{auxiliaryControls}',
        '{!pipInTools && pip}',
        // Screens' count first since alpha.28.1 (in its icon's place), then Screens.
        '<ScreensSummary onOpen={openDashboard} />',
        'onClick={onOpenScreens}',
      ].map((mark) => source.indexOf(mark, header)),
    ];
    expect(
      at.every((i) => i >= 0),
      String(at),
    ).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(source.slice(header)).toMatch(/\{tools\}\s*\{pipInTools && pip\}/u);
    const pip = pipButton();
    expect(pip).toMatch(/onClick=\{\(\) => \{\s*openPip\(\);\s*\}\}/u);
    expect(pip).not.toMatch(/showPip|dispatch|toolDock/u);
    expect(pip).toMatch(/<Words button="pip" crowded=\{crowded\}>\s*Picture in Picture\s*<\/Words>/u);
    expect(source).not.toContain('open-ready');
  });

  it('is marked ↗ after its words, for the eye only, the ↗ going with its words where narrow (alpha.28 P6)', () => {
    const pip = pipButton();
    const arrow = /<ArrowUpRight[^>]*\/>/u.exec(pip)?.[0] ?? '';
    expect(arrow).not.toBe('');
    expect(arrow).toContain('aria-hidden="true"');
    expect(arrow).toContain('data-opens-window=""');
    // Shown and hidden with its words (top-bar.ts: its icon alone where the bar is crowded, its name in its tooltip).
    expect(arrow).toMatch(/className=\{cx\('shrink-0', wordsClass\('pip', crowded\)\)\}/u);
    expect(pip.indexOf(arrow)).toBeGreaterThan(pip.indexOf('</Words>'));
    expect(source).toMatch(/import \{[^}]*\bArrowUpRight\b[^}]*\} from '\.\.\/ui\/icons'/u);
  });

  it('is lit while the box is up: a red tint and edge, a red dot in its icon’s place, its tooltip saying so (alpha.28 P6)', () => {
    const pip = pipButton();
    // The show's box alone: never lit in the practice show.
    expect(source).toMatch(/const practising = usePractice\(\(s\) => s\.on\);/u);
    expect(source).toMatch(/const pipOn = usePipOn\(\) && !practising;/u);
    expect(pip).toMatch(/icon=\{pipOn \? undefined : PictureInPicture2\}/u);
    expect(pip).toMatch(/data-live=\{pipOn \? 'true' : undefined\}/u);
    expect(pip).toMatch(/className=\{cx\(iconClass\('pip', crowded\), pipOn && PIP_LIT\)\}/u);
    const lit = /const PIP_LIT =\s*'([^']*)';/u.exec(source)?.[1] ?? '';
    expect(lit).toMatch(/\bbg-live\/\d+!/u);
    expect(lit).toContain('var(--color-live-edge)');
    // Under the pointer the red stays, never the plain hover fill (alpha.28 UI pass, P1: audit topbar T3): the same tint,
    // so its words and dot keep the contrast a28-a11y.spec measures at rest (a deeper tint took the dot under 3:1 on
    // Black), and its red edge deepens to 2 px as the answer.
    const tint = /(?:^| )bg-live\/(\d+)!/u.exec(lit)?.[1];
    expect(tint).toBeDefined();
    expect(lit.split(' ')).toContain(`hover:bg-live/${tint ?? ''}!`);
    expect(lit.split(' ')).toContain('hover:shadow-[inset_0_0_0_2px_var(--color-live-edge)]!');
    expect(lit).not.toMatch(/\bhover:bg-panel/u);
    // The dot stands in the icon's 16 px room, so nothing moves as the box goes up or comes off.
    expect(pip).toMatch(/\{pipOn && \(\s*<span aria-hidden="true" className="flex h-4 w-4 shrink-0[^"]*">/u);
    expect(pip).toMatch(/bg-live-edge/u);
    const tooltip = source.slice(source.lastIndexOf('<Tooltip', source.indexOf('data-testid="open-pip"')));
    expect(tooltip).toMatch(/pipOn\s*\?\s*'Picture in Picture is on the screens/u);
  });

  it('gives up its words after Simple Mode and before Phones and Stream as the window narrows', () => {
    expect([...MAY_SHOW_ICON_ALONE]).toEqual(['simple', 'pip', 'phones', 'stream']);
    expect(WORDS_FROM.pip.quiet).toBeLessThan(WORDS_FROM.simple.quiet);
    expect(WORDS_FROM.pip.quiet).toBeGreaterThan(WORDS_FROM.phones.quiet);
  });
});
