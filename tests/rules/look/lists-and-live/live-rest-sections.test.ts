import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The sections under LIVE in the Depth look, the CSS half of the review's M1 guard (s60-rows-ui2). The renderer half,
 * src/renderer/src/operator/live/live-column.test.ts, holds the rest's own root right inside live-rest; this half holds
 * look-depth.css's rule that reaches the sections that way. Either half going (a box between live-rest and the root,
 * or the rule renamed or emptied) leaves the sections with the one root's paint, or none. A renderer test reads no
 * file, so this half is here, as look-depth.test.ts is.
 */

const FILE = join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', 'styles', 'look-depth.css');
const css = readFileSync(FILE, 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');

/** The sections under LIVE, as live-column.test.ts lays them out. */
const SECTIONS = "[data-testid='live-rest'] > div > *";

/** The declarations of every rule whose selector is exactly this, or null when there is none. */
function declarations(selector: string): Record<string, string> | null {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter(
    (m) => (m[1] ?? '').trim().replace(/\s+/gu, ' ') === selector,
  );
  if (found.length === 0) return null;
  return Object.fromEntries(
    found.flatMap((m) =>
      (m[2] ?? '')
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d !== '')
        .map((d) => {
          const colon = d.indexOf(':');
          return [d.slice(0, colon).trim(), d.slice(colon + 1).trim()] as const;
        }),
    ),
  );
}

describe('Depth’s sections under LIVE (look-depth.css)', () => {
  it('has its rule for live-rest > div > *, and that rule paints each section as a rounded row a gap apart', () => {
    const own = declarations(`:root[data-window-look='depth'] ${SECTIONS}`);
    // First that the rule is there at all: a rule renamed away would otherwise leave nothing to check.
    expect(own, `look-depth.css has no rule for ${SECTIONS}`).not.toBeNull();
    expect(own).toMatchObject({
      // At the LIVE picture's edges, as Back, Next and Oops: the block's own room (alpha.27, ui-live11's
      // audit: at the inset alone the Tools box stood 4 px outside the picture on each side).
      'margin-inline': 'var(--room-panel, calc(var(--spacing) * 3 - var(--depth-gap)))',
      'margin-bottom': '4px',
      'border-width': '0',
      'border-radius': 'var(--radius-row)',
      'background-color': 'var(--state-row)',
    });
  });

  it('has the dark base’s rule for the same sections, which sets the pills’ states on their rows', () => {
    const dark = declarations(`:root[data-window-look='depth'][data-base='dark'] ${SECTIONS}`);
    expect(dark, `look-depth.css has no dark rule for ${SECTIONS}`).not.toBeNull();
    expect(Object.keys(dark ?? {})).toEqual(
      expect.arrayContaining(['--state-fill', '--state-hover', '--state-press']),
    );
  });
});
