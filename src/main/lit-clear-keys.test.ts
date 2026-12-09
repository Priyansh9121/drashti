import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * A lit clear's words in the middle of its button at rest (alpha.27, the owner's "i still see a lot of UI mis-center
 * in the app", 9 Dec; the lead's ruling (b) on ui-live11's audit: 14 to 16 px left of the middle). help/help.css, read
 * from the source (a renderer's tests have no Node): while the keys are hidden, a lit clear's key is out of the flow
 * and its padding even; nothing else changes, nothing moves in time, and the key stays in the button (and its name).
 * The e2e half (a27-bar-centre.spec.ts) measures the words' middle at rest and the box with Help on.
 */

const css = readFileSync(join(__dirname, '..', 'renderer', 'src', 'help', 'help.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//gu,
  '',
);
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((m) => ({
  selector: (m[1] ?? '').trim().replace(/\s+/gu, ' '),
  body: (m[2] ?? '').trim().replace(/\s+/gu, ' '),
}));
const LIT = ':root[data-keys-hidden] [data-clear-room] > button[data-lit]';

describe("a lit clear's words in the middle at rest (help.css)", () => {
  it('evens its padding to the dot side’s 14 px while the keys are hidden', () => {
    expect(rules.find((r) => r.selector === LIT)?.body).toBe('padding-inline: calc(var(--spacing) * 3.5);');
  });
  it('takes its hidden key out of the flow, and does nothing else to it', () => {
    expect(rules.find((r) => r.selector === `${LIT} > kbd`)?.body).toBe('position: absolute;');
  });
  it('keeps the key see-through and in the button, as every hidden key', () => {
    const hidden = rules.find((r) => r.selector.startsWith(':root[data-keys-hidden] :is(button'));
    expect(hidden?.body).toBe('opacity: 0;');
    // Never out of the name (visibility, display) and never in time (a transition or an animation).
    for (const rule of rules.filter((r) => r.selector.includes('[data-clear-room]')))
      expect(rule.body).not.toMatch(/visibility|display|transition|animation|transform|will-change/u);
  });
});
