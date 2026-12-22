import { describe, expect, it } from 'vitest';
import {
  declarationsOf,
  forcedColoursOnly,
  subjectMatches,
  windowStyleRules,
} from './testing/window-style-rules';

/*
 * Next's flame (alpha.28, P12 Signature 3, approved; ui/signature.ts NEXT_FLAME_INSIDE and NEXT_FLAME_UNDER, drawn by
 * operator/NextBack.tsx while something goes next): a 3 px bhagwa line along Next's foot, inside it or just under it,
 * taking no room. alpha.29's arranged LIVE (arrangement-live.css, 2d2aa5976) hid it with `display: none`, with Next's
 * key, to draw the review mock's plain Back · Next · Oops; RC9 gave the keys back, and no ruling takes the flame out,
 * so Pro's Next had no flame in any arrangement or colour set (a28-sig4.spec.ts :267). Forced colours hide it, as
 * its own classes say (forced-colors:hidden). a28-sig4.spec.ts measures it in the window; this pins that no style
 * sheet hides both marks. The alpha.30 Third look explicitly keeps only the gold under-mark in approved Console.
 * alpha.31's look (22 and 23 Dec 2026, "one gold button in a place"; styles/look31.css) has no line under Next at all in
 * the approved colours: Next itself is the metal key. One rule takes both marks away there, and only there: a colour of
 * one's own keeps both, and with more contrast asked for the gold one stays.
 */

const APPROVED = "html[data-arrangement='console'][data-window-look='depth']:not([data-appearance^='own-'])";
const APPROVED_INNER = `${APPROVED} [data-next-flame='inside']`;
const APPROVED_BOTH = `${APPROVED} [data-next-flame]`;

const FLAME = /\[data-next-flame(=(['"])(inside|under)\2)?\]/u;

/** A declaration that hides what it styles, or leaves it with nothing to show. */
const hides = ({ property, value }: { property: string; value: string }) =>
  (property === 'display' && value === 'none') ||
  (property === 'visibility' && value !== 'visible') ||
  (property === 'opacity' && Number.parseFloat(value) === 0) ||
  (/^(height|block-size|max-height|max-block-size)$/u.test(property) && Number.parseFloat(value) === 0) ||
  (/^(background|background-color)$/u.test(property) && value === 'transparent');

describe('Next’s flame drawn in every arrangement (alpha.28 P12, Signature 3)', () => {
  it('keeps the native flame, allowing only the approved Console’s own two removals', () => {
    const hidden = windowStyleRules()
      .filter((r) => !forcedColoursOnly(r.media) && r.selectors.some((s) => subjectMatches(s, FLAME)))
      .flatMap((r) =>
        declarationsOf(r.body)
          .filter(hides)
          .filter(
            ({ property, value }) =>
              !(
                ((r.file === 'styles/console-look30.css' &&
                  r.selectors.length === 1 &&
                  r.selectors[0] === APPROVED_INNER) ||
                  (r.file === 'styles/look31.css' &&
                    r.selectors.filter((s) => subjectMatches(s, FLAME)).join() === APPROVED_BOTH)) &&
                property === 'display' &&
                value === 'none'
              ),
          )
          .map(({ property, value }) => `${r.file}: ${r.selectors.join(', ')} { ${property}: ${value} }`),
      );
    expect(hidden).toEqual([]);
    const inner = windowStyleRules().filter((r) => r.selectors.includes(APPROVED_INNER));
    expect(inner).toHaveLength(1);
    const innerRule = inner[0];
    if (!innerRule) throw new Error('Missing approved inner-mark rule');
    expect(declarationsOf(innerRule.body)).toContainEqual({ property: 'display', value: 'none' });
    const both = windowStyleRules().filter((r) => r.selectors.includes(APPROVED_BOTH));
    expect(both).toHaveLength(1);
    // Never in forced colours or with more contrast asked for: the gold mark below stays there.
    expect(both[0]?.media).toEqual(['@media (forced-colors: none) and (prefers-contrast: no-preference)']);
    const gold = windowStyleRules().find(
      (r) =>
        r.file === 'styles/console-look30.css' &&
        r.selectors.some((s) => s.endsWith("[data-next-flame='under']")),
    );
    expect(gold).toBeDefined();
    if (!gold) throw new Error('Missing retained gold mark');
    expect(declarationsOf(gold.body)).toContainEqual({
      property: 'background-color',
      value: 'var(--console-hdd)',
    });
  });
});
