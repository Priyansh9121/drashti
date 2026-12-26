import { contrastRatio, over } from '../../words/contrast';
import { describe, expect, it } from 'vitest';
import { APPROVED_APPEARANCES_30 } from './approved-appearance';
import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
  BAR_EDGE31,
  BAR_PLACE31,
  keyTop30,
  nearestApprovedColour30,
} from './approved-look';
import { oklabMix } from './oklab';
import { hexToOklch } from './oklch';
import { COLOUR_COUNT } from './colour-count.fixture';

/** `from` to `to`, as the colours' own ids are written. */
const ids = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `s${String(from + i).padStart(2, '0')}`);

/*
 * The owner, 23 Dec 2026: "Keep only shiny colours, with only 2 black and white simple, and rest all shiny colours."
 * alpha.30's 51 left the list (each opens as one of these: approved-colours.test.ts).
 */
/** Black Platinum (s77) went the same day: "Remove black platinum, blend with other master appearances." */
const FIVE = ids(76, 81).filter((id) => id !== 's77');
/** The owner, 25 Dec 2026: the black and white of their recordings first, then pairs, a light one and a dark one: still glass. */
const DAY_AND_NIGHT = ['s82', 's92', 's83', ...ids(84, 91)];
/** And the same day: "60/30/10 … useful colour combinations", each made for a use (purpose-colours.test.ts). Of the same glass. */
const FOR_A_PURPOSE = ids(93, 100);
const GLASS = ['Day and night', 'Made for a purpose'];

describe('the owner’s colours: nineteen of glass, 53 shiny ones and two simple (alpha.31)', () => {
  it('keeps exactly these, a family together, Day and night first and the two simple ones last', () => {
    const family = (group: string) => APPROVED_COLOURS_30.filter((c) => c.group === group).map((c) => c.id);
    // 23 Dec, later: "Keep only palace sunrise", and "white and black with ultra pro max combinations … non distracting".
    expect(family('Day and night')).toEqual(DAY_AND_NIGHT);
    expect(family('Made for a purpose')).toEqual(FOR_A_PURPOSE);
    expect(family('Signature')).toEqual([...FIVE, 's75']);
    expect(family('Jewels and metals')).toEqual(ids(51, 63));
    expect(family('Classic')).toEqual(ids(31, 47));
    expect(family('Shiny')).toEqual(ids(11, 27));
    expect(family('Simple')).toEqual(ids(1, 2));
    expect(APPROVED_COLOURS_30.map((colour) => colour.id)).toEqual([
      ...DAY_AND_NIGHT,
      ...FOR_A_PURPOSE,
      ...FIVE,
      's75',
      ...ids(51, 63),
      ...ids(31, 47),
      ...ids(11, 27),
      ...ids(1, 2),
    ]);
    expect(new Set(APPROVED_COLOURS_30.map((colour) => colour.name)).size).toBe(COLOUR_COUNT);
  });
  it('is shiny, a metal bar and metal edges, in all but the two simple ones, which are plain black and plain white', () => {
    for (const { id, group, t } of APPROVED_COLOURS_30) {
      const shiny = group !== 'Simple';
      expect(t.hdi !== 'none', `${id}: its bar`).toBe(shiny);
      expect(/#[0-9a-f]{6} 0%/u.test(t.ems), `${id}: the trim's metal`).toBe(shiny);
      expect(/#[0-9a-f]{6} 0%/u.test(t.eds), `${id}: the chosen row's metal edge`).toBe(shiny);
      // The five black and white of Signature too, since the owner's "bring the … shiny and other required animations in
      // all appearances" (23 Dec, evening): it rests while anything is live, and five minutes after (light-pace.ts).
      // Those of glass keep still, always (the owner, 25 Dec).
      expect(Number(t.shn) > 0, `${id}: a light passes over the bar`).toBe(shiny && !GLASS.includes(group));
    }
    const simple = APPROVED_COLOURS_30.filter((c) => c.group === 'Simple');
    expect(simple.map((c) => [c.name, c.dark])).toEqual([
      ['Simple black', true],
      ['Simple white', false],
    ]);
  });
  it('keeps a metal line in sight along its whole length: on white its glints were as white as the panel', () => {
    const channels = (paint: string) => [1, 3, 5].map((i) => parseInt(paint.slice(i, i + 2), 16));
    /** A gradient's paint at each half hundredth of its length, as the browser mixes it. */
    const along = (list: string) => {
      const stops = [...list.matchAll(/(#[0-9a-f]{6}) (\d+)%/gu)].map(([, paint = '', at]) => ({
        paint: channels(paint),
        at: Number(at),
      }));
      return Array.from({ length: 201 }, (_, i) => i / 2).map((x) => {
        const after = Math.max(
          1,
          stops.findIndex((stop) => stop.at >= x),
        );
        const [a, b] = [stops[after - 1], stops[after]];
        if (!a || !b) throw new Error(`No stop at ${String(x)} in ${list}`);
        const share = (x - a.at) / (b.at - a.at);
        const mixed = a.paint.map((v, c) => Math.round(v + share * ((b.paint[c] ?? 0) - v)));
        return `#${mixed.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      });
    };
    const least = (list: string, t: (typeof APPROVED_COLOURS_30)[number]['t']) =>
      Math.min(
        ...along(list).flatMap((paint) =>
          [t.bg, t.s1, t.wbg, t.w1].map((ground) => contrastRatio(paint, ground)),
        ),
      );
    let light = 0;
    for (const { id, group, dark, t } of APPROVED_COLOURS_30) {
      if (group === 'Simple') continue;
      const vars = approvedConsoleVars30(t);
      const across = vars['--console-ems-across'] ?? '';
      if (dark) {
        expect(across, `${id}: a dark colour's line is its metal as it is`).toBe(t.ems);
        continue;
      }
      light++;
      expect(
        least(across, t),
        `${id}: under a name, the top bar and over the show bar`,
      ).toBeGreaterThanOrEqual(1.35);
      expect(vars['--console-ems'], `${id}: the metal its keys take their light from`).toBe(t.ems);
    }
    expect(light).toBe(30);
  });
  it('gives each part of every colour a paint of its own, and every key words that read', () => {
    // The owner, 23 Dec: "use multiple colours maybe 5-6 different colours, (different for buttons, toggle, hover, etc.)".
    // Then "bring the button and shiny and other required animations in all appearances". What is chosen has a colour of its
    // own in those five, and the colour's own metal, which may be Next's, in the rest. The two simple ones have no colour.
    for (const { id, group, t } of APPROVED_COLOURS_30) {
      const jobs = [t.acb, t.k2, t.h2, t.tg, t.live];
      if (group !== 'Simple') jobs.push(t.sl);
      if (FIVE.includes(id)) jobs.push(t.ch);
      expect(new Set(jobs).size, `${id}: Next, keys, pointed at, switches, LIVE, levels, chosen`).toBe(
        jobs.length,
      );
      // Keys of another tone than the window's have words of their own, the quiet ones too (styles/glass-material.css).
      const own = approvedConsoleVars30(t)['--console-kt'] ?? 'initial';
      const words = own === 'initial' ? t.tx : own;
      const quiet = words === t.tx ? t.mu : words;
      for (const face of [t.k1, t.k2, t.k3]) {
        expect(contrastRatio(words, face), `${id}: words on a key`).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(quiet, face), `${id}: quiet words on a key`).toBeGreaterThanOrEqual(4.5);
      }
      for (const face of [t.h1, t.h2, t.h3])
        expect(contrastRatio(words, face), `${id}: words on a key pointed at`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.tgt, t.tg), `${id}: the word on the Pro / Simple knob`).toBeGreaterThanOrEqual(
        4.5,
      );
      for (const ground of [t.s1, t.s2]) {
        expect(contrastRatio(t.ch, ground), `${id}: the edge of what is chosen`).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(t.sl, ground), `${id}: a level`).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('opens a new computer in the first dark one or the first light one', () => {
    expect(APPROVED_COLOURS_30.find((colour) => colour.dark)?.id).toBe('s83');
    expect(APPROVED_COLOURS_30.find((colour) => !colour.dark)?.id).toBe('s82');
  });
  it('maps every supplied surface and button paint into app tokens', () => {
    APPROVED_APPEARANCES_30.forEach((appearance, index) => {
      const source = APPROVED_COLOURS_30[index];
      if (!source) throw new Error('Missing source palette.');
      expect(appearance.colours.ink).toBe(source.t.bg);
      expect(appearance.colours.primary).toBe(source.t.acb);
      expect(appearance.colours['on-primary']).toBe(source.t.act);
      expect(appearance.zones.left.panel).toBe(source.t.s1);
      for (const surface of [source.t.bg, source.t.s1, source.t.s2, source.t.s3]) {
        expect(contrastRatio(appearance.colours.fg, surface)).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(appearance.colours.muted, surface)).toBeGreaterThanOrEqual(7);
      }
    });
  });
  it('keeps quiet words quieter than the full ones where no ground is named, and readable on every one', () => {
    APPROVED_APPEARANCES_30.forEach(({ id, colours }, index) => {
      const t = APPROVED_COLOURS_30[index]?.t;
      if (!t) throw new Error('Missing source palette.');
      const chosen = approvedConsoleVars30(t)['--console-selected'] ?? '';
      expect(colours.faint, id).toBe(colours.muted);
      // The colour's own light at its strongest behind the ground and the panels (wbg, w1) too.
      for (const ground of [t.bg, t.s1, t.s2, t.s3, t.wbg, t.w1, chosen])
        expect(contrastRatio(colours.muted, ground), `${id} on ${ground}`).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(t.tx, colours.muted), `${id}: quieter`).toBeGreaterThanOrEqual(1.5);
    });
  });
  it('edges a chosen row of a light colour in its keys’ metal, 3:1 or more on every ground', () => {
    const own: string[] = [];
    const darker: string[] = [];
    for (const { id, dark, t } of APPROVED_COLOURS_30) {
      const vars = approvedConsoleVars30(t);
      const [edge = '', side = '', chosen = ''] = [
        '--console-chosen-edge',
        '--console-set-side',
        '--console-selected',
      ].map((name) => vars[name]);
      if (dark) {
        expect(edge, id).toBe('initial');
        continue;
      }
      if (edge === 'initial') {
        // The colour's own, as before: it reads there too.
        own.push(id);
        for (const ground of [t.bg, t.s1, chosen])
          expect(contrastRatio(t.ac, ground), `${id} on ${ground}`).toBeGreaterThanOrEqual(3);
        continue;
      }
      if (edge !== side) darker.push(id);
      for (const ground of [t.bg, t.wbg, t.s1, t.w1, chosen])
        expect(contrastRatio(edge, ground), `${id} on ${ground}`).toBeGreaterThanOrEqual(3);
    }
    expect(own).toEqual(['s02']);
    // The silver ones and the pale ones of glass, by as little as reads; and two gold, by a shade, where their dawn light
    // is strongest.
    expect(darker).toEqual([
      's82',
      's84',
      's86',
      's88',
      's90',
      's75',
      's59',
      's16',
      's18',
      's22',
      's24',
      's27',
    ]);
    expect(approvedConsoleVars30()['--console-chosen-edge']).toBe('initial');
  });
  it('keeps every header ring at least 3:1 using only its own accent or words', () => {
    let fallbacks = 0;
    APPROVED_APPEARANCES_30.forEach((appearance, index) => {
      const source = APPROVED_COLOURS_30[index];
      if (!source) throw new Error('Missing source palette.');
      const { t } = source;
      const ring = appearance.decoration['header-ring'];
      expect(ring).toBe(contrastRatio(t.fr, t.hd) >= 3 ? t.fr : t.hdt);
      expect(contrastRatio(ring, t.hd)).toBeGreaterThanOrEqual(3);
      if (ring !== t.fr) fallbacks++;
      expect(appearance.decoration['header-field']).toBe(t.fr);
      expect(appearance.colours['primary-edge']).toBe(t.fr);
    });
    // A gold ring on a gold bar would be lost: these wear the bar's own words' colour.
    expect(fallbacks).toBe(25);
  });
  it('keeps the rail ring at 3:1 at rest, active and hover without changing authored paints', () => {
    const inWords: string[] = [];
    for (const { id, dark, t } of APPROVED_COLOURS_30) {
      const vars = approvedConsoleVars30(t);
      const ring = vars['--console-rail-ring'];
      expect([t.fr, t.tx]).toContain(ring);
      // On the rail's glass too, with the whole of the colour's own light behind it (w1), and on the light top of its key
      // (held to styles/buttons.css in console-board.test.ts).
      const top = dark ? oklabMix('#ffffff', 0.15, t.s3) : oklabMix('#ffffff', 0.7, t.s1);
      expect(keyTop30(t), id).toBe(top);
      for (const ground of [t.s1, t.s2, t.s3, t.w1, top])
        expect(contrastRatio(ring ?? '', ground), `${id} on ${ground}`).toBeGreaterThanOrEqual(3);
      expect(vars['--console-fr']).toBe(t.fr);
      if (ring !== t.fr) inWords.push(id);
    }
    // Midnight indigo's copper is 2.8:1 on its key's top: its ring is its words' colour.
    expect(inWords).toEqual(['s53']);
    expect(approvedConsoleVars30()['--console-rail-ring']).toBe('initial');
  });
  it('keeps live and on-air words at 4.5:1 in every colour without changing state fills', () => {
    for (const { t } of APPROVED_COLOURS_30) {
      const vars = approvedConsoleVars30(t);
      for (const [key, ground] of [
        ['live', 'live'],
        ['onair', 'ac'],
      ] as const) {
        const words = vars[`--console-${key}-words`] ?? '';
        expect(['#ffffff', t.act, t.tx, t.hdt, t.bg, t.hd]).toContain(words);
        expect(contrastRatio(words, t[ground])).toBeGreaterThanOrEqual(4.5);
        expect(vars[`--console-${ground}`]).toBe(t[ground]);
      }
    }
    expect(approvedConsoleVars30()['--console-live-words']).toBe('initial');
    expect(approvedConsoleVars30()['--console-onair-words']).toBe('initial');
  });
  // The retired sets' rules (tests/rules/look: zone-words-, middle-words- and set-marks-contrast, zone-status-words,
  // chosen-row-ring) measure what no window draws any more: these are the same words and marks, in the owner's colours.
  it('finds LIVE’s mark, a warning’s, a success’s and the ring on every ground at 3:1, and reads their words at 7:1', () => {
    APPROVED_APPEARANCES_30.forEach(({ id, colours }, index) => {
      const t = APPROVED_COLOURS_30[index]?.t;
      if (!t) throw new Error('Missing source palette.');
      const chosen = approvedConsoleVars30(t)['--console-selected'] ?? '';
      const grounds = [t.bg, t.s1, t.s2, t.s3, t.w1, t.wbg, chosen];
      for (const ground of grounds) {
        for (const mark of ['live-edge', 'warning', 'success', 'accent'] as const)
          expect(contrastRatio(colours[mark], ground), `${id}: ${mark} on ${ground}`).toBeGreaterThanOrEqual(
            3,
          );
      }
      for (const kind of ['warning', 'danger', 'success'] as const)
        for (const ground of [...grounds, colours[`${kind}-bg`]])
          expect(
            contrastRatio(colours[`${kind}-fg`], ground),
            `${id}: ${kind}'s words on ${ground}`,
          ).toBeGreaterThanOrEqual(7);
    });
  });
  it('keeps active divider paint at 3:1 on every adjacent surface in every colour', () => {
    for (const { t } of APPROVED_COLOURS_30) {
      const vars = approvedConsoleVars30(t);
      const paint = vars['--console-divider-active'] ?? '';
      expect([t.ac, t.fr, t.tx]).toContain(paint);
      for (const ground of [t.bg, t.s1, t.s2, t.s3, t.w1, t.wbg])
        expect(contrastRatio(paint, ground)).toBeGreaterThanOrEqual(3);
      expect(vars['--console-ln']).toBe(t.ln);
    }
    expect(approvedConsoleVars30()['--console-divider-active']).toBe('initial');
  });
  it('the time of day’s bead stands out of its place in every bar, in the colour’s own metal where that does', () => {
    const beads = new Map(
      APPROVED_COLOURS_30.map(({ id, t }) => {
        const bead = approvedConsoleVars30(t)['--console-bar-bead'] ?? '';
        const place = over(t.hdt, BAR_PLACE31, t.hd);
        expect(contrastRatio(bead, place), id).toBeGreaterThanOrEqual(3);
        // The key's edge on the bar, and the half of its sign in the bar's words' colour.
        expect(contrastRatio(over(t.hdt, BAR_EDGE31, t.hd), t.hd), `${id} edge`).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(t.hdt, place), `${id} sign`).toBeGreaterThanOrEqual(3);
        if (contrastRatio(t.acb, place) >= 3) expect(bead, id).toBe(t.acb);
        // Red in the bar is LIVE's alone.
        const { c, h } = hexToOklch(bead);
        expect(c > 0.12 && (h < 38 || h > 340), `${id} red`).toBe(false);
        return [id, bead] as const;
      }),
    );
    // A light colour under a black bar: its main key is near black there, the knob beside it copper.
    expect(beads.get('s81')).toBe('#fb9a34');
    expect(beads.get('s11')).toBe('#dfa231');
    expect(approvedConsoleVars30()['--console-bar-bead']).toBe('initial');
  });
  it('meets the final words and button contrast budgets', () => {
    for (const { t } of APPROVED_COLOURS_30) {
      expect(contrastRatio(t.tx, t.bg)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(t.act, t.acb)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.act, t.ach)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.act, t.acp)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('reads every word on the glass and on the bare ground where the colour’s own light is strongest, and on what is chosen', () => {
    APPROVED_APPEARANCES_30.forEach((appearance, index) => {
      const source = APPROVED_COLOURS_30[index];
      if (!source) throw new Error('Missing source palette.');
      const { id, t } = source;
      const vars = approvedConsoleVars30(t);
      const reads = (words: string | undefined, ground: string, what: string, least = 7) =>
        expect(contrastRatio(words ?? '', ground), `${id}: ${what}`).toBeGreaterThanOrEqual(least);
      for (const ground of [t.bg, t.s1, t.s2, t.s3, t.w1, t.wbg]) {
        reads(t.tx, ground, `words on ${ground}`);
        reads(appearance.colours['next-fg'], ground, `NEXT on ${ground}`);
      }
      // What is chosen has a solid ground, so the light behind the panel never shows through it.
      const chosen = vars['--console-selected'] ?? '';
      const lit = over('#ffffff', 0.07, chosen);
      const [r = 0, g = 0, b = 0, strength = 0] = (t.acs.match(/[\d.]+/gu) ?? []).map(Number);
      const tint = `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
      expect(chosen, `${id}: the colour's own tint on its panel`).toBe(over(tint, strength, t.s1));
      for (const ground of source.dark ? [chosen, lit] : [chosen]) {
        reads(t.tx, ground, 'words of the chosen row');
        // Quiet words: 4.5 in the still light along its top edge, or in 21 dark colours they would be the full words.
        const least = ground === chosen ? 7 : 4.5;
        reads(vars['--console-quiet-selected'], ground, 'quiet words of the chosen row', least);
      }
      expect(
        contrastRatio(t.tx, vars['--console-quiet-selected'] ?? ''),
        `${id}: the chosen row's quieter`,
      ).toBeGreaterThanOrEqual(1.5);
      reads(vars['--console-next-s2'], t.s2, '"Up next" on its plate');
      if (source.dark)
        reads(vars['--console-next-s2'], over('#ffffff', 0.06, t.s2), '"Up next" at its lit edge');
      if ('mat' in t) reads(vars['--console-next-s2'], chosen, '"Up next" on its plate of glass');
      reads(vars['--console-next-s1'], t.w1, '"Up next" in Simple Mode');
    });
    for (const role of ['selected', 'next-s1', 'next-s2'])
      expect(approvedConsoleVars30()[`--console-${role}`]).toBe('initial');
  });
  it('keeps "Up next" in the metal wherever that reads, and only as far from it as reading needs', () => {
    for (const { id, t } of APPROVED_COLOURS_30) {
      const vars = approvedConsoleVars30(t);
      // Its plate; of glass, what is chosen.
      const plates = [t.s2, ...('mat' in t ? [vars['--console-selected'] ?? ''] : [])];
      if (plates.every((on) => [on, over('#ffffff', 0.07, on)].every((g) => contrastRatio(t.nxt, g) >= 7)))
        expect(vars['--console-next-s2'], id).toBe(t.nxt);
      if (contrastRatio(t.nxt, t.w1) >= 7) expect(vars['--console-next-s1'], id).toBe(t.nxt);
    }
  });
  // The owner, 25 Dec, evening: red is LIVE's alone in Palace Sunrise too, and no blue in a black, copper and white room.
  it('marks what comes next in Palace Sunrise in dark gold, and draws White Onyx’s levels in copper', () => {
    const paints = (id: string) => {
      const t = APPROVED_COLOURS_30.find((colour) => colour.id === id)?.t;
      if (!t) throw new Error(`Missing ${id}`);
      return { t, grounds: [t.bg, t.s1, t.s2, t.s3, t.w1, t.wbg] };
    };
    const [sunrise, onyx] = [paints('s75'), paints('s81')];
    expect([sunrise.t.nx, sunrise.t.nxt]).toEqual(['#8a5a00', '#8a5a00']);
    expect(onyx.t.sl).toBe('#a5521c');
    for (const ground of sunrise.grounds)
      expect(contrastRatio(sunrise.t.nx, ground), `next on ${ground}`).toBeGreaterThanOrEqual(3);
    for (const ground of onyx.grounds)
      expect(contrastRatio(onyx.t.sl, ground), `a level on ${ground}`).toBeGreaterThanOrEqual(3);
  });
  // What the evening drew or repainted, in every colour and on the chosen row too: the quiet words (a recording getting
  // ready), what comes next as a mark (dark gold in Palace Sunrise) and the levels (copper in White Onyx).
  it('reads quiet words at 7:1 and finds what comes next at 3:1 on every ground, and White Onyx’s copper on the chosen row', () => {
    APPROVED_APPEARANCES_30.forEach(({ id, colours }, index) => {
      const t = APPROVED_COLOURS_30[index]?.t;
      if (!t) throw new Error('Missing source palette.');
      const chosen = approvedConsoleVars30(t)['--console-selected'] ?? '';
      for (const ground of [t.bg, t.s1, t.s2, t.s3, t.w1, t.wbg, chosen]) {
        expect(
          contrastRatio(colours.muted, ground),
          `${id}: quiet words on ${ground}`,
        ).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(colours.next, ground), `${id}: next on ${ground}`).toBeGreaterThanOrEqual(3);
        if (id === 's81')
          expect(contrastRatio(t.sl, ground), `${id}: a level on ${ground}`).toBeGreaterThanOrEqual(3);
      }
    });
  });
  it('names no colour after an eclipse, which is held to be inauspicious', () => {
    expect(APPROVED_COLOURS_30.find((colour) => colour.id === 's58')?.name).toBe('Black, gold and red glow');
    for (const { id, name, use = '' } of APPROVED_COLOURS_30)
      expect(`${name} ${use}`, id).not.toMatch(/eclipse|grahan/iu);
  });
  it('keeps exact saved colours and maps retired colours by background distance', () => {
    const first = APPROVED_COLOURS_30[0];
    if (!first) throw new Error('Missing first palette.');
    expect(nearestApprovedColour30(first.id, '#ffffff').id).toBe(first.id);
    // A colour kept from before the ones of glass opens in one of metal, as it was.
    const metal = APPROVED_COLOURS_30.find((colour) => !GLASS.includes(colour.group));
    if (!metal) throw new Error('Missing first palette of metal.');
    expect(nearestApprovedColour30('retired', metal.t.bg).id).toBe(metal.id);
    expect(nearestApprovedColour30('retired', 'invalid').id).toBe(metal.id);
    for (const { t } of APPROVED_COLOURS_30)
      expect(GLASS).not.toContain(nearestApprovedColour30('retired', t.bg).group);
  });
});

it('transports exact authored Console paints and resets them for a custom appearance', () => {
  const first = APPROVED_COLOURS_30[0];
  if (!first) throw new Error('Missing approved palette');
  expect(approvedConsoleVars30(first.t)['--console-s1']).toBe(first.t.s1);
  expect(approvedConsoleVars30(first.t)['--console-acbi']).toBe(first.t.acbi);
  expect(approvedConsoleVars30()['--console-s1']).toBe('initial');
  expect(approvedConsoleVars30()['--console-acbi']).toBe('initial');
});
