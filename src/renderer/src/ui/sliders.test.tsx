import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { approvedAppearance30 } from '../../../shared/appearance/colours/approved-appearance';
import { APPROVED_COLOURS_30 } from '../../../shared/appearance/colours/approved-look';
import { contrastRatio } from '../../../shared/words/contrast';
import { levelStyle, Slider } from './panels/Field';

/* alpha.31: every slider is drawn as LIVE's volume (ui/panels/level.css), and every tick and round in the colour's accent. */
const PAGES = import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx', '!../{web,output}/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

it('is the same native slider, filled as far along its own range as it stands', () => {
  const html = renderToStaticMarkup(
    <Slider
      value={1.5}
      min={0.5}
      max={2.5}
      step={0.1}
      format={(v) => `${String(v)} times`}
      aria-label="Zoom"
    />,
  );
  expect(html).toMatch(/<input type="range"[^>]*aria-label="Zoom"/u);
  expect(html).toContain('min="0.5" max="2.5" step="0.1"');
  expect(html).toContain('aria-valuetext="1.5 times"');
  expect(html).toContain('style="--live-level:0.5"');
  // Its box is what it was.
  expect(html).toMatch(/class="live-level [^"]*\bh-1\.5 min-w-24 flex-1"/u);
});

it('never fills past its ends, nor where there is no range', () => {
  const at = (...of: Parameters<typeof levelStyle>) =>
    (levelStyle(...of) as unknown as Record<string, number>)['--live-level'];
  expect([at(30), at(-5), at(140), at(-12, -24, 0), at(0, '-10', '10'), at(3, 3, 3)]).toEqual([
    0.3, 0, 1, 0.5, 0.5, 0,
  ]);
});

it('no slider, tick or round of the operator’s windows is left in another colour', () => {
  expect(Object.keys(PAGES).length).toBeGreaterThan(200);
  for (const [file, text] of Object.entries(PAGES)) {
    expect(text, file).not.toContain('accent-primary');
    for (const [tag] of text.matchAll(/<input\b(?:(?!\/>)[\s\S])*type="range"(?:(?!\/>)[\s\S])*\/>/gu))
      expect(tag, file).toMatch(/levelClass|'live-level /u);
  }
});

it('the accent is seen on every panel, in all 55 colours', () => {
  for (const entry of APPROVED_COLOURS_30) {
    const { accent } = approvedAppearance30(entry).colours;
    const { t } = entry;
    for (const ground of [t.bg, t.s1, t.s2, t.s3])
      expect(contrastRatio(accent, ground), entry.id).toBeGreaterThanOrEqual(3);
  }
});
