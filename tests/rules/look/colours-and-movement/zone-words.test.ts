import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Every zone's words, after the middle's (middle-words.test.ts). In one's own colour each zone draws its own words,
 * secondary words, headings and strips (styles/app.css); an approved colour gives none, and the window's are drawn.
 */

const source = (file: string) =>
  readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', file), 'utf8');
const flat = (text: string) => text.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\s+/gu, ' ');

describe('every zone’s words', () => {
  it('are each zone’s own in one’s own colour, and the window’s with none', () => {
    const app = flat(source('styles/app.css'));
    for (const zone of ['right', 'bar', 'top', 'desk', 'side']) {
      const block =
        new RegExp(`\\[data-zone='${zone}'\\] \\{ --zone-words-now: [^}]*\\}`, 'u').exec(app)?.[0] ?? '';
      expect(block, zone).toContain(
        `--zone-words-now: var(${zone === 'desk' ? '--window-words' : `--zone-${zone}-text`});`,
      );
      expect(block, zone).toContain(
        `--zone-muted-now: var(${zone === 'desk' ? '--window-words-muted' : `--zone-${zone}-muted`});`,
      );
      expect(block, zone).toContain(
        `--zone-on-band-now: var(${zone === 'desk' ? '--window-words' : `--zone-${zone}-on-band`});`,
      );
      expect(block, zone).toContain(
        zone === 'desk'
          ? '--zone-strip-now: linear-gradient(90deg, var(--window-panel-2), var(--window-panel-2));'
          : `--zone-strip-now: linear-gradient(90deg, var(--zone-${zone}-band), var(--zone-${zone}-band));`,
      );
      expect(block, zone).toContain('--color-danger: var(--window-danger);');
      if (zone === 'top' || zone === 'desk' || zone === 'side') {
        expect(block, zone).toContain(
          `--zone-surface-now: var(${zone === 'desk' ? '--window-panel' : `--zone-${zone}-surface`});`,
        );
        expect(block, zone).toContain(
          `--zone-line-now: var(${zone === 'desk' ? '--window-line' : `--zone-${zone}-line`});`,
        );
        expect(block, zone).toContain(
          `--zone-edge-now: var(${zone === 'desk' ? '--window-line-strong' : `--zone-${zone}-edge`});`,
        );
      }
    }
    for (const zone of ['left', 'middle']) {
      const block =
        new RegExp(`\\[data-zone='${zone}'\\] \\{ --zone-words-now: [^}]*\\}`, 'u').exec(app)?.[0] ?? '';
      expect(block, zone).toContain(
        `--zone-words-now: var(${zone === 'desk' ? '--window-words' : `--zone-${zone}-text`});`,
      );
      expect(block, zone).toContain(`--color-heading: var(--zone-${zone}-text, var(--window-heading));`);
      expect(block, zone).toContain('--color-danger: var(--window-danger);');
    }
    const zones =
      ":is([data-zone='right'], [data-zone='bar'], [data-zone='top'], [data-zone='desk'], [data-zone='side'])";
    expect(app).toContain(
      `${zones} { --color-fg: var(--zone-words-now, var(--window-words)); --color-muted: var(--zone-muted-now, var(--window-words-muted)); --color-faint: var(--zone-muted-now, var(--window-words-faint)); --color-heading: var(--zone-words-now, var(--window-heading)); --strip-image: var(--zone-strip-now, var(--window-strip-image)); color: var(--color-fg); }`,
    );
    expect(app).toContain(
      ":is([data-zone='top'], [data-zone='desk'], [data-zone='side']) { --color-ink: var(--zone-surface-now, var(--window-ink)); --color-panel: var(--zone-surface-now, var(--window-panel)); --color-panel-2: var(--zone-surface-now, var(--window-panel-2)); --color-panel-3: var(--zone-surface-now, var(--window-panel-3)); --color-line: var(--zone-line-now, var(--window-line)); --color-line-strong: var(--zone-edge-now, var(--window-line-strong)); --color-field: var(--zone-edge-now, var(--window-field)); }",
    );
    expect(app).toContain(
      `${zones} [data-strip] { --color-muted: var(--zone-on-band-now, var(--window-words-muted)); --color-heading: var(--zone-on-band-now, var(--window-heading)); color: var(--zone-on-band-now, var(--window-words)); }`,
    );
    expect(app).toContain(
      "[data-zone='left'] [data-strip] { --color-heading: var(--zone-left-on-band, var(--window-heading)); }",
    );
    expect(app).toContain(
      "[data-zone='middle'] [data-strip] { --color-heading: var(--zone-middle-on-band, var(--window-heading)); }",
    );
    const root = /:root \{ --window-heading: [^}]*\}/u.exec(app)?.[0] ?? '';
    for (const name of [
      'heading',
      'danger',
      'ink',
      'panel',
      'panel-2',
      'panel-3',
      'line',
      'line-strong',
      'field',
    ])
      expect(root).toContain(`--window-${name}: var(--color-${name});`);
  });

  it('take the zone’s words on a fill, and keep the window’s on its washes', () => {
    const app = flat(source('styles/app.css'));
    expect(app).toContain(
      ":not( [data-next='true'], [data-last-seconds], .bg-next-wash, .bg-warning-bg, .bg-danger-bg, .bg-success-bg ) { --color-muted: var(--zone-words-now, var(--window-words-muted)); --color-faint: var(--zone-words-now, var(--window-words-faint)); }",
    );
    for (const state of [
      ':hover',
      ':active',
      "[aria-pressed='true']",
      "[aria-selected='true']",
      "[aria-current]:not([aria-current='false'])",
      "[aria-expanded='true']",
      '.list-row-selected',
      '.list-row-marked',
    ])
      expect(app).toContain(state);
    expect(app).toContain(
      ':is(.bg-next-wash, .bg-warning-bg, .bg-danger-bg, .bg-success-bg, .bg-warning-bg\\!) { --color-fg: var(--window-words); --color-muted: var(--window-words-muted); --color-faint: var(--window-words-faint); --color-heading: var(--window-heading); --color-danger: var(--window-danger); --zone-words-now: var(--window-words); }',
    );
    // Approved Console state words meet 4.5:1; the exact white fallback remains for custom/legacy appearances.
    expect(flat(source('styles/app.css'))).toContain(
      '.bg-live.text-white { color: var(--console-live-words, #fff); }',
    );
    // The NEXT row keeps its wash when pressed too, as when pointed at (playlists/panel/layout-middle.css).
    expect(flat(source('playlists/panel/layout-middle.css'))).toContain(
      "[data-testid='slide-thumb']:not([aria-current], [data-next]) ):active { background-color: var(--d-press, var(--state-press, var(--color-panel-3))); }",
    );
  });
});
