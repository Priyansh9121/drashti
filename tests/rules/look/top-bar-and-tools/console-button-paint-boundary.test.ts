import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { declarationsOf, styleRulesOf } from '../../../../src/main/testing/style-rules/window-style-rules';
const css = readFileSync(
  new URL('../../../../src/renderer/src/ui/buttons/console-button-motion.css', import.meta.url),
  'utf8',
);
const keys = readFileSync(
  new URL('../../../../src/renderer/src/styles/buttons.css', import.meta.url),
  'utf8',
);

/*
 * alpha.31's keys ("the buttons need to be like 3D", 22 Dec 2026): a press sends the face down into its tray and the words
 * and icon with it. The press moved from console-button-motion.css to buttons.css; what it may touch did not change.
 */
const PRESSED = /:active(?![\w-])/u;
/** Paint inside the button's own box. Anything else on the pressed button itself could move it from under the finger. */
const PAINT =
  /^(?:box-shadow|background(?:-color|-image|-position)?|color|transition(?:-duration)?|--[\w-]+)$/u;
const MOVES = /^(?:transform|translate|scale|rotate)$/u;
const pressed = styleRulesOf('styles/buttons.css', keys).filter((r) =>
  r.selectors.some((s) =>
    PRESSED.test(s.replaceAll(/:not\(\s*(?:\[data-hand31='yes'\])?:active\s*\)/gu, '')),
  ),
);

it('keeps the public press target still and moves only private words/icons, never a picture', () => {
  expect(css).not.toMatch(/:active/u);
  const moving = pressed.filter((r) => declarationsOf(r.body).some((d) => MOVES.test(d.property)));
  for (const r of pressed.filter((one) => !moving.includes(one)))
    for (const { property } of declarationsOf(r.body)) expect(property, r.selectors.join()).toMatch(PAINT);
  // The words and icon of a button, those of what changes the screens, and the mode's knob.
  expect(moving).toHaveLength(3);
  // Only with motion on: said by <html> to the button, which its own words and icon ask (--a30-hand); and only for the
  // mouse: on the one button it is on (data-hand31), and never on what a key works by itself (data-by-key).
  const hand = styleRulesOf('ui/buttons/console-button-motion.css', css).filter((r) =>
    r.body.includes('--a30-hand'),
  );
  expect(hand.map((r) => r.body)).toEqual(['--a30-hand: yes;', '--a30-hand: no;']);
  for (const s of hand[0]?.selectors ?? ['']) expect(s).toMatch(/^html\[data-console-motion30='on'\]\s/u);
  for (const s of hand[1]?.selectors ?? ['']) expect(s).toMatch(/^body\[data-by-key\]\s/u);
  const still = '@media (prefers-reduced-motion: no-preference) and (forced-colors: none)';
  for (const r of moving) {
    const asked = r.media.includes('@container style(--a30-hand: yes)');
    expect(r.media).toEqual(asked ? [still, '@container style(--a30-hand: yes)'] : [still]);
    for (const s of r.selectors) {
      if (asked) expect(s).toContain("[data-hand31='yes']");
      else expect(s).toMatch(/\[data-console-motion30='on'\].*:not\(\[data-by-key\]\)/u);
      if (s.endsWith(' [data-console-choice-pill]')) continue;
      // Of the pressed button, held or only tapped (data-hand31='down'), only what lies in it.
      const [button = '', part = ''] = s.split(/:active(?:,\s*\[data-hand31='down'\]\))?\s*>\s*/u);
      expect(button).toContain('[data-console-button30]');
      expect(part).toMatch(/^:not\([^()]*\[data-a11y-picture\],\s*\[data-a11y-picture\] \*[^()]*\)$/u);
      expect(button).toMatch(/:not\(\s*:disabled/u);
    }
  }
});

it('no rule hangs on whether the mouse or the keys are in use: every button was styled again at the first key', () => {
  const src = join(__dirname, '../../../../src/renderer/src');
  const sheets = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css'));
  expect(sheets.length).toBeGreaterThan(20);
  const said = (file: string) => readFileSync(join(src, file), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  expect(sheets.filter((file) => said(file).includes('data-console-pointer30'))).toEqual([]);
  // <body data-by-key> changes at that key too: a rule that asks for it ends in a mark or a class of its own, never in a
  // bare tag, or every part of the window with that tag is styled again.
  const bare = sheets.flatMap((file) =>
    styleRulesOf(file, said(file)).flatMap((r) =>
      r.selectors.filter((s) => s.includes('data-by-key') && /[\s>+~][a-z]+$/u.test(s)),
    ),
  );
  expect(bare).toEqual([]);
});

it('a press goes down 3 px (2 px on a small key) and what changes the screens takes no time over it', () => {
  const words = pressed.filter((r) => r.body.includes('transform:')).map((r) => r.body);
  expect(words).toEqual([
    'transform: translateY(var(--k3-travel, 3px)) scale(0.97); transition-duration: 80ms;',
    'transform: translateY(3px); transition-duration: 0s;',
  ]);
  expect(keys).toMatch(/--k3-travel:\s*2px;/u);
});

it('the ring and shine are inert private transform/opacity paint, held with the app’s and the computer’s motion', () => {
  expect(css).toContain('prefers-reduced-motion: no-preference');
  expect(css).toContain('forced-colors: none');
  expect(css).toContain("html[data-console-motion30='on']");
  for (const name of ['console-shine30', 'console-ring30', 'console-work30']) {
    const start = css.indexOf('@keyframes ' + name);
    expect(start).toBeGreaterThan(0);
    const animation = /^[\s\S]*?\n}/.exec(css.slice(start))?.[0] ?? '';
    expect(animation).not.toMatch(/(?:^|[;{]\s*)(?:width|height|margin|background-position|filter)\s*:/);
  }
  expect(css).toContain('pointer-events: none');
  expect(css).toContain('var(--a30-ring-x), var(--a30-ring-y)');
});

it('the band of light that crosses a key pointed at is moved by the graphics chip, never drawn again by the page', () => {
  expect(/@keyframes b31-light \{[\s\S]*?\n\}/.exec(keys)?.[0]).toMatch(
    /^@keyframes b31-light \{\s*to \{\s*transform: translateX\(18%\);\s*\}\s*\}$/u,
  );
  // As a transition of the key's own background it was one drawing of the key a frame, for 700 ms.
  expect(keys).not.toMatch(/background-position\s+\d/u);
});

it('the windows of its own wear the same sheets, and no page of the screens, the stream or the phones does', () => {
  const src = join(__dirname, '../../../../src/renderer');
  const sheet = /import '[./]*styles\/(?:windows|look|buttons|shine)\.css'/gu;
  const own: string[] = [];
  for (const page of readdirSync(src).filter((f) => f.endsWith('.html'))) {
    const html = readFileSync(join(src, page), 'utf8');
    const main = readFileSync(join(src, /src="\.\/([^"]+)"/u.exec(html)?.[1] ?? ''), 'utf8');
    const worn = main.match(sheet) ?? [];
    if (html.includes('data-console-private30') && worn.length > 0) own.push(page);
    else if (page !== 'index.html') expect(worn, page).toEqual([]);
  }
  // The sound's page is never seen.
  expect(own).toEqual([
    'access-list.html',
    'gallery.html',
    'lock.html',
    'lower-thirds.html',
    'pip.html',
    'slide-editor.html',
    'tools.html',
  ]);
  // What it adds for them is paint: their layouts are the owner's, approved.
  const added = readFileSync(join(src, 'src/styles/windows.css'), 'utf8');
  for (const r of styleRulesOf('styles/windows.css', added))
    for (const { property } of declarationsOf(r.body))
      expect(property, r.selectors.join()).toMatch(
        /^(?:background(?:-[a-z]+)?|border-(?:radius|bottom-color)|color|outline|translate|--[\w-]+)$/u,
      );
});
