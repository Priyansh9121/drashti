import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LOWER_THIRD_29_IDS } from '../../../../shared/lower-thirds/lower-third';
import { reviewedPickName29 } from '../../../../shared/lower-thirds/templates/lower-third-picker';
import { OFFERED_LIST } from '../../../../shared/lower-thirds/templates/lower-third-studio';
import { NEW_LOWER_THIRD, type LowerThirdInput } from '../../../../shared/lower-thirds/lower-thirds';
import { AnimationTab } from './StudioTabs';

/*
 * sc-picker (15 Dec 2026): the Studio's Animation tab lists the 48 reviewed alpha.29 designs by name, apart from the
 * library's ways in and out (whose lists and counts stay as they were), and says plainly what the chosen one is.
 */

const studio = vi.hoisted((): { draft: unknown } => ({ draft: null }));
vi.mock('./studio-store', () => ({
  useStudio: (select: (s: { draft: unknown }) => unknown) => select({ draft: studio.draft }),
  change: vi.fn(),
  changeLook: vi.fn(),
  leaveOut: vi.fn(),
  playAgain: vi.fn(),
}));

function draw(animation: string, more: Partial<LowerThirdInput> = {}): string {
  studio.draft = {
    ...NEW_LOWER_THIRD,
    lines: ['Placeholder name', 'Placeholder title', ''],
    animation,
    ...more,
  };
  return renderToStaticMarkup(createElement(AnimationTab));
}
const decode = (html: string) =>
  html
    .replace(/&#x27;/gu, "'")
    .replace(/&quot;/gu, '"')
    .replace(/&amp;/gu, '&')
    .replace(/&lt;/gu, '<');
const rows = (html: string, testId: string) =>
  [...html.matchAll(new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>([^<]*)</button>`, 'gu'))].map(
    (m) => ({
      id: /data-id="([^"]*)"/u.exec(m[0])?.[1] ?? '',
      pressed: m[0].includes('aria-pressed="true"'),
      name: decode(m[1] ?? ''),
    }),
  );
const text = (html: string, testId: string) =>
  decode(new RegExp(`data-testid="${testId}"[^>]*>([^<]*)<`, 'u').exec(html)?.[1] ?? '');

describe('the Animation tab lists the 48 reviewed designs', () => {
  it('each once, by its readable name, never its id; the library’s lists and counts as they were', () => {
    const html = draw('slide-left-steady');
    const designs = rows(html, 'lower-third-design');
    expect(designs.map((d) => d.id).sort()).toEqual([...LOWER_THIRD_29_IDS].sort());
    for (const d of designs) {
      expect(d.name, d.id).toBe(reviewedPickName29(d.id));
      expect(d.name, d.id).not.toContain(d.id);
      expect(d.pressed, d.id).toBe(false);
    }
    expect(text(html, 'lower-third-designs-count')).toBe('48');
    expect(html).toContain('aria-label="Designs with their own way in and out"');
    for (const family of ['Hairline', 'Ribbon', 'Glint', 'Ornament'])
      expect(html.split(`>${family}<`), family).toHaveLength(2);
    expect(html).not.toMatch(/\b(Pro|Max)\b/u);
    // The library's ways in and out, and what the box says, unchanged.
    expect(rows(html, 'lower-third-animation')).toHaveLength(OFFERED_LIST.length);
    expect(text(html, 'lower-third-search-status')).toBe(
      `${String(OFFERED_LIST.length)} ways in, ${String(OFFERED_LIST.length)} ways out`,
    );
    expect(text(html, 'lower-third-out-chosen')).toBe('As it came in, backwards');
    expect(html).not.toContain('data-testid="lower-third-design-note"');
  });

  it.each([...LOWER_THIRD_29_IDS])(
    '%s chosen: pressed, named, going out its own way, how it plays said plainly',
    (id) => {
      const html = draw(id);
      const name = reviewedPickName29(id) ?? '';
      expect(
        rows(html, 'lower-third-design')
          .filter((d) => d.pressed)
          .map((d) => d.id),
      ).toEqual([id]);
      expect(text(html, 'lower-third-animation-chosen')).toBe(name);
      expect(text(html, 'lower-third-out-chosen')).toBe('Its own way out');
      const note = decode(/data-testid="lower-third-design-note"[^>]*>(.*?)<\/div>/u.exec(html)?.[1] ?? '');
      expect(note).toMatch(
        /^<p>(It has its own way in, its own life|Drawn in 3D where the computer has a graphics chip)/u,
      );
      // No document here: Appearance's Motion reads as Calm, as the preview's does; said in that window's words.
      expect(note).toContain(
        '<p>This preview shows only its calm fade: Motion is Calm. Choose Bold in Appearance to see it play.</p>',
      );
      // An out of its own chosen since: that is said instead.
      expect(text(draw(id, { outAnimation: 'fade-steady' }), 'lower-third-out-chosen')).toBe('Fade out');
    },
  );
});
