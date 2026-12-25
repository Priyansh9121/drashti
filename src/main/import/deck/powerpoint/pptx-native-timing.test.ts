import { describe, expect, it } from 'vitest';
import { settledDeckElements } from '../../../../shared/decks/deck-motion';
import type { RenderSlide } from '../../../../shared/slides/model';
import { parseXml } from '../../files/xml';
import { readDeckSlide, stepsOf } from './pptx-deck';

function parallel(id: number, condition: string, children: string, attributes = ''): string {
  return `<p:par><p:cTn id="${id}"${attributes ? ` ${attributes}` : ''}><p:stCondLst>${condition}</p:stCondLst><p:childTnLst>${children}</p:childTnLst></p:cTn></p:par>`;
}

const delay = (ms: number | 'indefinite') => `<p:cond delay="${ms}"/>`;
const onEnd = (id: number, ms: number) => `<p:cond evt="onEnd" delay="${ms}"><p:tn val="${id}"/></p:cond>`;

function behaviour(
  name: string,
  shapeId: number,
  durationMs: number,
  attributes = '',
  textTarget = '',
): string {
  return `<p:${name}${attributes ? ` ${attributes}` : ''}><p:cBhvr><p:cTn id="${shapeId + 100}" dur="${durationMs}"/><p:tgtEl><p:spTgt spid="${shapeId}">${textTarget}</p:spTgt></p:tgtEl></p:cBhvr></p:${name}>`;
}

function read(groups: string): ReturnType<typeof readDeckSlide> {
  const slide = parseXml(
    `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree/></p:cSld><p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>${groups}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing></p:sld>`,
  );
  return readDeckSlide(slide, new Map(), { cx: 12_192_000, cy: 6_858_000 });
}

describe('PowerPoint slide animation timing', () => {
  it('starts With Previous siblings at their own delays, then starts the next After Previous group', () => {
    const fade = (
      id: number,
      shape: number,
      start: number,
      type: 'clickEffect' | 'withEffect' | 'afterEffect',
    ) =>
      parallel(
        id,
        delay(start),
        behaviour('animEffect', shape, 200, 'filter="fade" transition="in"'),
        `nodeType="${type}" presetClass="entr" presetID="10"`,
      );
    // Office puts effects that start together in one inner par. Each delay is relative to that par.
    const delayed = parallel(
      10,
      delay('indefinite'),
      parallel(11, delay(0), fade(12, 2, 500, 'clickEffect') + fade(13, 3, 0, 'withEffect')),
    );
    const staggered = parallel(
      20,
      delay('indefinite'),
      parallel(
        21,
        delay(0),
        fade(22, 4, 0, 'clickEffect') +
          fade(23, 5, 200, 'withEffect') +
          fade(24, 6, 400, 'withEffect') +
          fade(25, 7, 600, 'withEffect'),
      ) + parallel(26, delay(800), fade(27, 8, 100, 'afterEffect') + fade(28, 9, 0, 'withEffect')),
    );
    const slide = read(delayed + staggered);
    expect(slide.groups.map((group) => group.lengthMs)).toEqual([700, 1100]);
    expect(slide.motion?.approximate).toBe(false);
    expect(slide.motion?.effects.map(({ shapeId, step, delayMs }) => [shapeId, step, delayMs])).toEqual([
      ['3', 1, 0],
      ['2', 1, 500],
      ['4', 2, 0],
      ['5', 2, 200],
      ['6', 2, 400],
      ['7', 2, 600],
      ['9', 2, 800],
      ['8', 2, 900],
    ]);
  });

  it('reads all four diagonal Fly paths from their edge coordinates for entrance and exit', () => {
    const directions = [
      { subtype: '3', x: 'right', y: 'up' },
      { subtype: '6', x: 'right', y: 'down' },
      { subtype: '9', x: 'left', y: 'up' },
      { subtype: '12', x: 'left', y: 'down' },
    ] as const;
    const coordinates = {
      left: '0-#ppt_w/2',
      right: '1+#ppt_w/2',
      up: '0-#ppt_h/2',
      down: '1+#ppt_h/2',
    } as const;
    const opposite = { left: 'right', right: 'left', up: 'down', down: 'up' } as const;
    const examples = directions.flatMap((edge) =>
      (['in', 'out'] as const).map((phase) => ({ ...edge, phase })),
    );
    const groups = examples
      .map(({ subtype, x, y, phase }, index) => {
        const id = index * 10 + 10;
        const shape = index + 2;
        const position = (property: 'ppt_x' | 'ppt_y', outside: string, clockId: number) => {
          const inside = `#${property}`;
          const [from, to] = phase === 'in' ? [outside, inside] : [inside, outside];
          return behaviour('anim', shape, 400, 'calcmode="lin"')
            .replace(`id="${shape + 100}"`, `id="${clockId}"`)
            .replace(
              '</p:cBhvr>',
              `<p:attrNameLst><p:attrName>${property}</p:attrName></p:attrNameLst></p:cBhvr>`,
            )
            .replace(
              '</p:anim>',
              `<p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`,
            );
        };
        return parallel(
          id,
          delay('indefinite'),
          parallel(
            id + 1,
            delay(0),
            parallel(
              id + 2,
              delay(0),
              position('ppt_x', coordinates[x], id + 3) + position('ppt_y', coordinates[y], id + 4),
              `nodeType="clickEffect" presetClass="${phase === 'in' ? 'entr' : 'exit'}" presetID="2" presetSubtype="${subtype}"`,
            ),
          ),
        );
      })
      .join('');
    expect(read(groups).motion).toMatchObject({
      approximate: false,
      effects: examples.map(({ phase, x, y }, index) => ({
        shapeId: String(index + 2),
        step: index + 1,
        phase,
        kind: 'fly',
        direction: phase === 'in' ? opposite[x] : x,
        verticalDirection: phase === 'in' ? opposite[y] : y,
        delayMs: 0,
        durationMs: 400,
      })),
    });
    expect(read(groups.replace('1+#ppt_w/2', '#ppt_x+0.08')).motion?.approximate).toBe(true);
  });

  it('uses the fade clock and accepts only the matching visibility bookkeeping', () => {
    const clip = (phase: 'in' | 'out', setAt: number, property = 'style.visibility') => {
      const set = behaviour('set', 2, 1)
        .replace('id="102" dur="1"/>', `id="103" dur="1"><p:stCondLst>${delay(setAt)}</p:stCondLst></p:cTn>`)
        .replace(
          '</p:cBhvr>',
          `<p:attrNameLst><p:attrName>${property}</p:attrName></p:attrNameLst></p:cBhvr>`,
        )
        .replace(
          '</p:set>',
          `<p:to><p:strVal val="${phase === 'in' ? 'visible' : 'hidden'}"/></p:to></p:set>`,
        );
      const fade = behaviour('animEffect', 2, 300, `filter="fade" transition="${phase}"`).replace(
        'dur="300"/>',
        `dur="300"><p:stCondLst>${delay(50)}</p:stCondLst></p:cTn>`,
      );
      return read(
        parallel(
          10,
          delay('indefinite'),
          parallel(
            11,
            delay(0),
            parallel(
              12,
              delay(0),
              set + fade,
              `nodeType="clickEffect" presetClass="${phase === 'in' ? 'entr' : 'exit'}" presetID="10"`,
            ),
          ),
        ),
      ).motion;
    };
    for (const [phase, setAt] of [
      ['in', 50],
      ['out', 349],
    ] as const) {
      expect(clip(phase, setAt)).toMatchObject({
        approximate: false,
        effects: [{ kind: 'fade', phase, delayMs: 50, durationMs: 300 }],
      });
      expect(clip(phase, 0)?.approximate).toBe(true);
      expect(clip(phase, setAt, 'style.opacity')?.approximate).toBe(true);
    }
  });

  it('reads the gallery Zoom, Float, Split and symmetric Grow/Shrink with their durations, all as PowerPoint plays them', () => {
    const click = (id: number, preset: string, cls: 'entr' | 'exit' | 'emph', children: string) =>
      parallel(
        id,
        delay('indefinite'),
        parallel(
          id + 1,
          delay(0),
          parallel(
            id + 2,
            delay(0),
            children,
            `nodeType="clickEffect" presetClass="${cls}" presetID="${preset}"`,
          ),
        ),
      );
    const withFade = (shape: number, durationMs: number, direction: 'in' | 'out') =>
      behaviour('animEffect', shape, durationMs, `filter="fade" transition="${direction}"`).replace(
        `id="${shape + 100}"`,
        `id="${shape + 200}"`,
      );
    const float = (shape: number, direction: 'in' | 'out') => {
      const [from, to] = direction === 'in' ? ['#ppt_y+0.08', '#ppt_y'] : ['#ppt_y', '#ppt_y-0.08'];
      return (
        behaviour('anim', shape, 450)
          .replace('</p:cBhvr>', '<p:attrNameLst><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr>')
          .replace(
            '</p:anim>',
            `<p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`,
          ) + withFade(shape, 450, direction)
      );
    };
    const zoom =
      behaviour('animScale', 2, 300).replace(
        '</p:animScale>',
        '<p:from x="0" y="0"/><p:to x="100000" y="100000"/></p:animScale>',
      ) + withFade(2, 300, 'in');
    const split = behaviour('animEffect', 5, 500, 'filter="barn(outVertical)" transition="in"');
    const grow = behaviour('animScale', 6, 600).replace(
      '</p:animScale>',
      '<p:by x="150000" y="150000"/></p:animScale>',
    );
    const slide = read(
      click(10, '53', 'entr', zoom) +
        click(20, '42', 'entr', float(3, 'in')) +
        click(30, '47', 'exit', float(4, 'out')) +
        click(40, '16', 'entr', split) +
        click(50, '6', 'emph', grow),
    );
    // Compared with PowerPoint's own movie: the gallery Zoom (12 Nov), Float in and out, Grow/Shrink and Split (13 Nov),
    // all within a pixel (shared/decks/deck-motion-powerpoint.test.ts), so Drashti plays them itself.
    for (const [preset, cls, children] of [
      ['53', 'entr', zoom],
      ['42', 'entr', float(3, 'in')],
      ['47', 'exit', float(4, 'out')],
      ['16', 'entr', split],
      ['6', 'emph', grow],
    ] as const)
      expect(read(click(20, preset, cls, children)).motion?.approximate, `preset ${preset}`).toBe(false);
    expect(slide.motion).toMatchObject({
      approximate: false,
      effects: [
        { shapeId: '2', step: 1, phase: 'in', kind: 'zoom', fade: true, durationMs: 300 },
        {
          shapeId: '3',
          step: 2,
          phase: 'in',
          kind: 'float',
          direction: 'up',
          distance: 0.08,
          durationMs: 450,
        },
        {
          shapeId: '4',
          step: 3,
          phase: 'out',
          kind: 'float',
          direction: 'up',
          distance: 0.08,
          durationMs: 450,
        },
        { shapeId: '5', step: 4, phase: 'in', kind: 'split', splitAxis: 'x', durationMs: 500 },
        { shapeId: '6', step: 5, phase: 'emphasis', kind: 'grow-shrink', scale: 1.5, durationMs: 600 },
      ],
    });
  });

  /** One click with one effect of these behaviours, read as a slide of its own. */
  const alone = (preset: string, cls: 'entr' | 'exit' | 'emph', children: string, attributes = '') =>
    read(
      parallel(
        10,
        delay('indefinite'),
        parallel(
          11,
          delay(0),
          parallel(
            12,
            delay(0),
            children,
            `nodeType="clickEffect" presetClass="${cls}" presetID="${preset}"${attributes ? ` ${attributes}` : ''}`,
          ),
        ),
      ),
    ).motion;
  /** A linear track of one property, its values as PowerPoint writes them (a number or a formula). */
  const track = (
    shape: number,
    clock: number,
    property: string,
    from: string,
    to: string,
    ms = 500,
    timing = '',
  ) =>
    `<p:anim calcmode="lin" valueType="num"><p:cBhvr><p:cTn id="${String(clock)}" dur="${String(ms)}" fill="hold"${timing}/><p:tgtEl><p:spTgt spid="${String(shape)}"/></p:tgtEl><p:attrNameLst><p:attrName>${property}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val>${from}</p:val></p:tav><p:tav tm="100000"><p:val>${to}</p:val></p:tav></p:tavLst></p:anim>`;
  const number = (value: number) => `<p:fltVal val="${String(value)}"/>`;
  const formula = (value: string) => `<p:strVal val="${value}"/>`;
  const fadeOf = (shape: number, clock: number, direction: 'in' | 'out', ms = 500) =>
    `<p:animEffect transition="${direction}" filter="fade"><p:cBhvr><p:cTn id="${String(clock)}" dur="${String(ms)}"/><p:tgtEl><p:spTgt spid="${String(shape)}"/></p:tgtEl></p:cBhvr></p:animEffect>`;
  const filtered = (shape: number, filter: string, direction: 'in' | 'out' = 'in', ms = 500) =>
    `<p:animEffect transition="${direction}" filter="${filter}"><p:cBhvr><p:cTn id="${String(shape + 300)}" dur="${String(ms)}"/><p:tgtEl><p:spTgt spid="${String(shape)}"/></p:tgtEl></p:cBhvr></p:animEffect>`;

  it('reads the gallery Zoom as PowerPoint writes it, its width and height growing from the number 0', () => {
    const zoom =
      track(2, 21, 'ppt_w', number(0), formula('#ppt_w')) +
      track(2, 22, 'ppt_h', number(0), formula('#ppt_h')) +
      fadeOf(2, 23, 'in');
    expect(alone('53', 'entr', zoom)).toMatchObject({
      approximate: false,
      effects: [{ shapeId: '2', phase: 'in', kind: 'zoom', fade: true, scale: 0, durationMs: 500 }],
    });
  });

  it('plays Basic Zoom and its variants as PowerPoint writes them, each track evenly from where it starts', () => {
    const grow = (width: string, height: string, ...moves: string[]) =>
      alone(
        '23',
        'entr',
        track(2, 21, 'ppt_w', width, formula('#ppt_w')) +
          track(2, 22, 'ppt_h', height, formula('#ppt_h')) +
          moves.join(''),
      );
    // In: its width and height grow from the number 0 where the shape stands, as Drashti draws it.
    expect(grow(number(0), number(0))).toMatchObject({
      approximate: false,
      effects: [{ shapeId: '2', phase: 'in', kind: 'zoom', durationMs: 500 }],
    });
    expect(grow(number(0), number(0))?.effects[0]).not.toHaveProperty('zoomAway');
    // Leaving the same way: shrinking to nothing where it stands.
    expect(
      alone(
        '23',
        'exit',
        track(2, 21, 'ppt_w', formula('#ppt_w'), number(0)) +
          track(2, 22, 'ppt_h', formula('#ppt_h'), number(0)),
      ),
    ).toMatchObject({ approximate: false, effects: [{ phase: 'out', kind: 'zoom', durationMs: 500 }] });
    // The other variants start from another size, or move as they grow: each read from its tracks, PowerPoint's own
    // formulas of the shape's place and size, and played evenly as written. Compared with PowerPoint's own movie
    // (13 Nov): within a pixel (shared/decks/deck-motion-powerpoint.test.ts).
    const large = (base: string) => `(6*min(max(#ppt_w*#ppt_h,.3),1)-7.4)/-.7*${base}`;
    const fromCentre = [
      track(2, 23, 'ppt_x', number(0.5), formula('#ppt_x')),
      track(2, 24, 'ppt_y', number(0.5), formula('#ppt_y')),
    ];
    const fromBottom = [
      track(2, 23, 'ppt_x', number(0.5), formula('#ppt_x')),
      track(2, 24, 'ppt_y', formula(`1+${large('#ppt_h')}/2`), formula('#ppt_y')),
    ];
    const big = { w: large('#ppt_w'), h: large('#ppt_h') };
    for (const [variant, motion, zoomAway] of [
      [
        'In Slightly',
        grow(formula('2/3*#ppt_w'), formula('2/3*#ppt_h')),
        { w: '2/3*#ppt_w', h: '2/3*#ppt_h' },
      ],
      ['Out', grow(formula(big.w), formula(big.h)), big],
      [
        'In From Screen Center',
        grow(number(0), number(0), ...fromCentre),
        { w: '0', h: '0', x: '0.5', y: '0.5' },
      ],
      [
        'Out From Screen Bottom',
        grow(formula(big.w), formula(big.h), ...fromBottom),
        { ...big, x: '0.5', y: `1+${large('#ppt_h')}/2` },
      ],
    ] as const)
      expect(motion, variant).toMatchObject({
        approximate: false,
        effects: [{ shapeId: '2', phase: 'in', kind: 'zoom', zoomAway, durationMs: 500 }],
      });
    // Leaving to another size or place, each its entrance played backwards as PowerPoint writes them: Out, In Slightly
    // and In To Screen Center compared with PowerPoint's own movie (13 Nov, run 2: within a pixel); Out To Screen
    // Bottom too (14 Nov, runs 2 and 3 at three lengths: within, its last sliver by its edges).
    const shrink = (width: string, height: string, ...moves: string[]) =>
      alone(
        '23',
        'exit',
        track(2, 21, 'ppt_w', formula('#ppt_w'), width) +
          track(2, 22, 'ppt_h', formula('#ppt_h'), height) +
          moves.join(''),
      );
    const toCentre = [
      track(2, 23, 'ppt_x', formula('#ppt_x'), number(0.5)),
      track(2, 24, 'ppt_y', formula('#ppt_y'), number(0.5)),
    ];
    const toBottom = [
      track(2, 23, 'ppt_x', formula('#ppt_x'), number(0.5)),
      track(2, 24, 'ppt_y', formula('#ppt_y'), formula(`1+${large('#ppt_h')}/2`)),
    ];
    for (const [variant, motion, zoomAway] of [
      ['Out', shrink(formula(big.w), formula(big.h)), big],
      [
        'In Slightly',
        shrink(formula('2/3*#ppt_w'), formula('2/3*#ppt_h')),
        { w: '2/3*#ppt_w', h: '2/3*#ppt_h' },
      ],
      [
        'In To Screen Center',
        shrink(number(0), number(0), ...toCentre),
        { w: '0', h: '0', x: '0.5', y: '0.5' },
      ],
    ] as const)
      expect(motion, variant).toMatchObject({
        approximate: false,
        effects: [{ shapeId: '2', phase: 'out', kind: 'zoom', zoomAway, durationMs: 500 }],
      });
    expect(shrink(formula(big.w), formula(big.h), ...toBottom)).toMatchObject({
      approximate: false,
      effects: [{ phase: 'out', kind: 'zoom', zoomAway: { ...big, x: '0.5', y: `1+${large('#ppt_h')}/2` } }],
    });
    // A width and height that grow apart, or a formula Drashti cannot read: the closest zoom, keeping the video.
    for (const motion of [
      grow(formula('2/3*#ppt_w'), formula('3/4*#ppt_h')),
      grow(number(0), number(0), track(2, 23, 'ppt_x', formula('sin(#ppt_x)'), formula('#ppt_x'))),
    ]) {
      expect(motion).toMatchObject({ approximate: true, effects: [{ kind: 'zoom' }] });
      expect(motion?.effects[0]).not.toHaveProperty('zoomAway');
    }
    // Read, but never compared with PowerPoint's own movie (EF-2): a power, abs, sqrt, a number with an exponent, a +
    // sign, min or max of other than two values. Drawn as written, keeping PowerPoint's video.
    for (const width of [
      '#ppt_w^1*2',
      'abs(-2*#ppt_w)',
      'sqrt(4)*#ppt_w',
      '2e0*#ppt_w',
      '+2*#ppt_w',
      '2*max(#ppt_w,#ppt_w,#ppt_w)',
      '2*min(#ppt_w)',
    ]) {
      const height = width.replaceAll('#ppt_w', '#ppt_h');
      expect(grow(formula(width), formula(height)), width).toMatchObject({
        approximate: true,
        effects: [{ kind: 'zoom', zoomAway: { w: width, h: height } }],
      });
    }
  });

  it('turns Grow & Turn and Shrink & Turn while they scale and fade, as PowerPoint plays them', () => {
    const turn = (direction: 'in' | 'out') => {
      const [small, full] =
        direction === 'in' ? [number(0), formula('#ppt_w')] : [formula('#ppt_w'), number(0)];
      const [tall, high] =
        direction === 'in' ? [number(0), formula('#ppt_h')] : [formula('#ppt_h'), number(0)];
      const [turned, upright] = direction === 'in' ? [number(90), number(0)] : [number(0), number(90)];
      return (
        track(2, 21, 'ppt_w', small, full) +
        track(2, 22, 'ppt_h', tall, high) +
        track(2, 23, 'style.rotation', turned, upright) +
        fadeOf(2, 24, direction)
      );
    };
    // As PowerPoint writes them, compared with its own movie (13 Nov): within a pixel and a degree.
    for (const [direction, cls] of [
      ['in', 'entr'],
      ['out', 'exit'],
    ] as const)
      expect(alone('31', cls, turn(direction))).toMatchObject({
        approximate: false,
        effects: [{ phase: direction, kind: 'zoom', fade: true, scale: 0, degrees: 90, durationMs: 500 }],
      });
    // A turn Drashti cannot read is drawn the closest way, keeping PowerPoint's video where one can be made.
    expect(alone('31', 'entr', turn('in').replace(number(90), formula('#ppt_w')))?.approximate).toBe(true);
  });

  it('plays Split in from both edges as well as out from the middle, coming in and leaving, as PowerPoint does', () => {
    // PowerPoint's "In" (barn(in…)) moves both edges from the box's own edges to its middle; "Out" from the middle to
    // the edges. Compared with its own movie (13 Nov), all eight within a pixel.
    for (const [filter, axis] of [
      ['barn(inVertical)', 'x'],
      ['barn(inHorizontal)', 'y'],
      ['barn(outVertical)', 'x'],
      ['barn(outHorizontal)', 'y'],
    ] as const) {
      const inward = filter.startsWith('barn(in') ? { inward: true } : {};
      expect(alone('16', 'entr', filtered(2, filter)), filter).toMatchObject({
        approximate: false,
        effects: [{ phase: 'in', kind: 'split', splitAxis: axis, ...inward, durationMs: 500 }],
      });
      expect(alone('16', 'exit', filtered(2, filter, 'out')), filter).toMatchObject({
        approximate: false,
        effects: [{ phase: 'out', kind: 'split', splitAxis: axis, ...inward, durationMs: 500 }],
      });
    }
    expect(alone('16', 'entr', filtered(2, 'barn(outVertical)'))?.effects[0]).not.toHaveProperty('inward');
  });

  it('plays a smooth start and smooth end of any effect exactly, the effect’s own or the one its behaviours share', () => {
    const fly = (timing: string, own = '') =>
      alone(
        '2',
        'entr',
        track(2, 21, 'ppt_x', formula('#ppt_x'), formula('#ppt_x'), 500, timing) +
          track(2, 22, 'ppt_y', formula('1+#ppt_h/2'), formula('#ppt_y'), 500, timing),
        `presetSubtype="4"${own}`,
      );
    // The same Fly is played exactly with or without a smooth start or end: PowerPoint's own ramps (its half-cosines),
    // compared with its own movie (13 Nov: within half a pixel, shared/decks/deck-motion-powerpoint.test.ts).
    expect(fly('')).toMatchObject({ approximate: false, effects: [{ kind: 'fly', direction: 'up' }] });
    expect(fly('')?.effects[0]).not.toHaveProperty('decel');
    expect(fly(' decel="100000"')).toMatchObject({
      approximate: false,
      effects: [{ kind: 'fly', direction: 'up', decel: 1 }],
    });
    expect(fly('', ' accel="25000" decel="50000"')).toMatchObject({
      approximate: false,
      effects: [{ kind: 'fly', accel: 0.25, decel: 0.5 }],
    });
    // The effect's own and its behaviours' differ: Drashti cannot say which PowerPoint plays.
    expect(fly(' decel="100000"', ' accel="50000"')?.approximate).toBe(true);
    // Float and Grow/Shrink eased the same are played exactly too: compared with PowerPoint's own movie (13 Nov, run 2:
    // within half a pixel and 2 % of the box, shared/decks/deck-motion-powerpoint.test.ts).
    const float = track(2, 21, 'ppt_y', formula('#ppt_y+0.08'), formula('#ppt_y')) + fadeOf(2, 22, 'in');
    expect(alone('42', 'entr', float)?.approximate).toBe(false);
    expect(alone('42', 'entr', float, 'accel="25000" decel="50000"')).toMatchObject({
      approximate: false,
      effects: [{ kind: 'float', accel: 0.25, decel: 0.5 }],
    });
    const sink = track(2, 21, 'ppt_y', formula('#ppt_y'), formula('#ppt_y+0.08')) + fadeOf(2, 22, 'out');
    expect(alone('47', 'exit', sink, 'accel="25000" decel="50000"')).toMatchObject({
      approximate: false,
      effects: [{ phase: 'out', kind: 'float', direction: 'down', accel: 0.25, decel: 0.5 }],
    });
    const grow = `<p:animScale><p:cBhvr><p:cTn id="21" dur="500" decel="100000"/><p:tgtEl><p:spTgt spid="2"/></p:tgtEl></p:cBhvr><p:by x="150000" y="150000"/></p:animScale>`;
    expect(alone('6', 'emph', grow)).toMatchObject({
      approximate: false,
      effects: [{ kind: 'grow-shrink', scale: 1.5, decel: 1 }],
    });
    expect(
      alone('6', 'emph', grow.replace(' decel="100000"', ''), 'accel="25000" decel="50000"'),
    ).toMatchObject({
      approximate: false,
      effects: [{ kind: 'grow-shrink', scale: 1.5, accel: 0.25, decel: 0.5 }],
    });
    // alpha.28: a smooth start or end is the timing node's own clock (ECMA-376 p:cTn accel, decel), whatever its
    // behaviours: a Fade, a Wipe, a Split and a Zoom so eased are played exactly too, on the same smoothed time.
    expect(alone('10', 'entr', fadeOf(2, 21, 'in', 700), 'decel="60000"')).toMatchObject({
      approximate: false,
      effects: [{ kind: 'fade', durationMs: 700, decel: 0.6 }],
    });
    expect(
      alone('22', 'entr', filtered(2, 'wipe(right)', 'in', 450), 'accel="30000" decel="30000"'),
    ).toMatchObject({
      approximate: false,
      effects: [{ kind: 'wipe', accel: 0.3, decel: 0.3 }],
    });
    expect(alone('16', 'entr', filtered(2, 'barn(outVertical)'), 'decel="100000"')).toMatchObject({
      approximate: false,
      effects: [{ kind: 'split', decel: 1 }],
    });
    expect(
      alone(
        '23',
        'entr',
        track(2, 21, 'ppt_w', number(0), formula('#ppt_w')) +
          track(2, 22, 'ppt_h', number(0), formula('#ppt_h')),
        'accel="50000"',
      ),
    ).toMatchObject({ approximate: false, effects: [{ kind: 'zoom', accel: 0.5 }] });
  });

  it('plays all sixteen of Shape’s ways exactly as PowerPoint does (Session 58: runs 2, 3 and 4, 16:9 and 4:3)', () => {
    // Within a pixel or two and a frame in every movie, a frame's shape judged once 1 % of the box shows and its amount
    // on every frame (C21: below that, a faint trace's centre, size and turn are the movie's encoding, not PowerPoint's
    // drawing): drawn by Drashti itself wherever it plays.
    const exact = (['entr', 'exit'] as const).flatMap((presetClass) =>
      ['circle', 'box', 'diamond', 'plus'].flatMap((outline) =>
        ['in', 'out'].map((way) => [presetClass, `${outline}(${way})`] as const),
      ),
    );
    expect(exact).toHaveLength(16);
    const close: typeof exact = [];
    for (const [list, approximate] of [
      [exact, false],
      [close, true],
    ] as const)
      for (const [presetClass, filter] of list) {
        const leaving = presetClass === 'exit';
        const [shape = '', way = ''] = filter.split(/[()]/u);
        expect(
          alone('6', presetClass, filtered(2, filter, leaving ? 'out' : 'in')),
          `${presetClass} ${filter}`,
        ).toMatchObject({
          approximate,
          effects: [
            {
              phase: leaving ? 'out' : 'in',
              kind: 'shape',
              shape,
              ...(way === 'in' ? { inward: true } : {}),
              durationMs: 500,
            },
          ],
        });
      }
  });

  it('draws Wheel, Random Bars and Bounce, keeping PowerPoint’s video where one can be made', () => {
    expect(alone('21', 'entr', filtered(2, 'wheel(4)'))).toMatchObject({
      approximate: true,
      effects: [{ kind: 'wheel', spokes: 4 }],
    });
    expect(alone('14', 'entr', filtered(2, 'randombar(horizontal)'))).toMatchObject({
      approximate: true,
      effects: [{ kind: 'bars', bars: 'horizontal' }],
    });
    const bounce =
      filtered(2, 'wipe(down)', 'in', 580) +
      track(2, 21, 'ppt_x', formula('#ppt_x-0.25'), formula('#ppt_x'), 1822) +
      track(2, 22, 'ppt_y', formula('#ppt_y-0.25'), formula('#ppt_y'), 664);
    expect(alone('26', 'entr', bounce)).toMatchObject({
      approximate: true,
      effects: [{ kind: 'bounce', delayMs: 0, durationMs: 1822 }],
    });
  });

  it('keeps the click, whole shape, parallel delays, and previous end for each effect', () => {
    const automatic = parallel(
      10,
      '<p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>',
      parallel(
        11,
        delay(120),
        behaviour('animEffect', 2, 350, 'filter="fade" transition="in"'),
        'nodeType="withEffect" presetClass="entr" presetID="10"',
      ),
    );
    const first = parallel(
      20,
      delay('indefinite'),
      parallel(
        21,
        delay(0),
        parallel(
          22,
          delay(0),
          behaviour('set', 3, 1),
          'nodeType="clickEffect" presetClass="entr" presetID="1"',
        ) +
          parallel(
            23,
            delay(80),
            behaviour('anim', 4, 400),
            'nodeType="withEffect" presetClass="entr" presetID="2" presetSubtype="4"',
          ),
      ) +
        parallel(
          24,
          onEnd(23, 120),
          parallel(
            25,
            delay(0),
            behaviour('animEffect', 5, 300, 'filter="wipe(left)" transition="in"'),
            'nodeType="afterEffect" presetClass="entr" presetID="22"',
          ) +
            parallel(
              26,
              delay(200),
              // Basic Zoom, growing from nothing where the shape stands.
              behaviour('animScale', 6, 150).replace(
                '</p:animScale>',
                '<p:from x="0" y="0"/><p:to x="100000" y="100000"/></p:animScale>',
              ),
              'nodeType="withEffect" presetClass="entr" presetID="23"',
            ),
        ),
    );
    const second = parallel(
      30,
      delay('indefinite'),
      parallel(
        31,
        delay(45),
        behaviour('animRot', 6, 240, 'by="10800000"'),
        'nodeType="clickEffect" presetClass="emph" presetID="8"',
      ) +
        parallel(
          32,
          onEnd(106, 50),
          behaviour('animEffect', 2, 300, 'filter="fade" transition="out"'),
          'nodeType="afterEffect" presetClass="exit" presetID="10"',
        ),
    );
    const slide = read(automatic + first + second);
    expect(stepsOf(slide.groups)).toBe(3);
    expect(slide).toMatchObject({
      motion: {
        approximate: false,
        effects: [
          { shapeId: '2', step: 0, phase: 'in', kind: 'fade', delayMs: 120, durationMs: 350 },
          { shapeId: '3', step: 1, phase: 'in', kind: 'appear', delayMs: 0, durationMs: 0 },
          { shapeId: '4', step: 1, phase: 'in', kind: 'fly', direction: 'up', delayMs: 80, durationMs: 400 },
          {
            shapeId: '5',
            step: 1,
            phase: 'in',
            kind: 'wipe',
            // wipe(left) comes in from the left side, travelling right (PowerPoint's own movie of run 7, 11 Dec 2026).
            direction: 'right',
            delayMs: 600,
            durationMs: 300,
          },
          { shapeId: '6', step: 1, phase: 'in', kind: 'zoom', delayMs: 800, durationMs: 150 },
          {
            shapeId: '6',
            step: 2,
            phase: 'emphasis',
            kind: 'spin',
            degrees: 180,
            delayMs: 45,
            durationMs: 240,
          },
          { shapeId: '2', step: 2, phase: 'out', kind: 'fade', delayMs: 335, durationMs: 300 },
        ],
      },
    });
  });

  it('shows and hides each paragraph of a paragraph build at its own click, never before', () => {
    const click = (id: number, phase: 'in' | 'out', index: number) =>
      parallel(
        id,
        delay('indefinite'),
        parallel(
          id + 1,
          delay(0),
          parallel(
            id + 2,
            delay(0),
            behaviour(
              'animEffect',
              3,
              250,
              `filter="fade" transition="${phase}"`,
              `<p:txEl><p:pRg st="${index}" end="${index}"/></p:txEl>`,
            ).replace('id="103"', `id="${id + 3}"`),
            `nodeType="clickEffect" presetClass="${phase === 'in' ? 'entr' : 'exit'}" presetID="10"`,
          ),
        ),
      );
    const slide = read(click(10, 'in', 0) + click(20, 'in', 1) + click(30, 'out', 0) + click(40, 'out', 1));
    expect(stepsOf(slide.groups)).toBe(5);
    // Still PowerPoint's video where one can be made: Drashti fades each paragraph by itself.
    expect(slide.motion).toMatchObject({
      approximate: true,
      effects: [
        { shapeId: '3', step: 1, phase: 'in', kind: 'fade', durationMs: 250, paragraphs: [0, 0] },
        { shapeId: '3', step: 2, phase: 'in', kind: 'fade', durationMs: 250, paragraphs: [1, 1] },
        { shapeId: '3', step: 3, phase: 'out', kind: 'fade', durationMs: 250, paragraphs: [0, 0] },
        { shapeId: '3', step: 4, phase: 'out', kind: 'fade', durationMs: 250, paragraphs: [1, 1] },
      ],
    });
  });

  it('brings an animated attached shape in with its first point without animating the whole text box', () => {
    const fadeIn = (target: string, id: number) =>
      behaviour('animEffect', 3, 250, 'filter="fade" transition="in"', target).replace(
        'id="103"',
        `id="${id}"`,
      );
    const group = parallel(
      10,
      delay('indefinite'),
      parallel(
        11,
        delay(0),
        parallel(
          12,
          delay(0),
          fadeIn('<p:bg/>', 13),
          'nodeType="clickEffect" presetClass="entr" presetID="10"',
        ) +
          parallel(
            14,
            delay(0),
            fadeIn('<p:txEl><p:pRg st="0" end="0"/></p:txEl>', 15),
            'nodeType="withEffect" presetClass="entr" presetID="10"',
          ),
      ),
    );
    expect(read(group).motion).toMatchObject({
      approximate: true,
      effects: [
        { shapeId: 'background:3', step: 1, phase: 'in', kind: 'fade', durationMs: 250 },
        { shapeId: '3', step: 1, phase: 'in', kind: 'fade', durationMs: 250, paragraphs: [0, 0] },
      ],
    });
    // The box's picture fill, drawn as a picture of its own: left out before the click, drawn by it (DK-5).
    const motion = read(group).motion;
    expect(motion).toBeDefined();
    if (!motion) return;
    const slide: RenderSlide = {
      id: 'placeholder-slide',
      width: 1920,
      height: 1080,
      background: null,
      elements: [
        {
          id: 'placeholder-text-box-fill',
          kind: 'image',
          frame: { x: 0, y: 0, width: 100, height: 60 },
          mediaId: 'placeholder-fill',
          fit: 'fit',
          sourceShapeId: '3',
        },
      ],
    };
    const drawn = (step: number) =>
      settledDeckElements(slide, { ...motion, stepsMs: [0, 250] }, step).map((e) => e.id);
    expect(drawn(0)).toEqual([]);
    expect(drawn(1)).toEqual(['placeholder-text-box-fill']);
  });

  it('plays an emphasis that goes and comes back (autoRev) as PowerPoint does: there and back, each way smoothed', () => {
    // alpha.28 (ECMA-376 p:cTn autoRev, SMIL's autoReverse): the behaviour's own length forward, then the same back,
    // so the effect lasts twice it; its smooth start and end apply to each way.
    const pulse = (attributes: string) =>
      `<p:animScale><p:cBhvr><p:cTn id="21" dur="250" ${attributes} fill="hold"/><p:tgtEl><p:spTgt spid="2"/></p:tgtEl></p:cBhvr><p:by x="105000" y="105000"/></p:animScale>`;
    expect(alone('6', 'emph', pulse('autoRev="1"'))).toMatchObject({
      approximate: false,
      effects: [{ kind: 'grow-shrink', phase: 'emphasis', scale: 1.05, durationMs: 500, autoReverse: true }],
    });
    expect(alone('6', 'emph', pulse('decel="50000" autoRev="1"'))).toMatchObject({
      approximate: false,
      effects: [{ kind: 'grow-shrink', durationMs: 500, decel: 0.5, autoReverse: true }],
    });
    expect(alone('6', 'emph', pulse(''))?.effects[0]).not.toHaveProperty('autoReverse');
    // Repeated as well, it keeps PowerPoint's video for now.
    expect(alone('6', 'emph', pulse('autoRev="1" repeatCount="2000"'))?.approximate).toBe(true);
  });

  it('keeps a word-by-word or letter-by-letter build for PowerPoint’s video', () => {
    const effect = parallel(
      10,
      delay('indefinite'),
      parallel(
        11,
        delay(0),
        behaviour('animEffect', 3, 400, 'filter="fade" transition="in"'),
        'nodeType="clickEffect" presetClass="entr" presetID="10"',
      ).replace(
        '<p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>',
        '<p:stCondLst><p:cond delay="0"/></p:stCondLst><p:iterate type="lt"><p:tmPct val="10000"/></p:iterate><p:childTnLst>',
      ),
    );
    expect(effect).toContain('<p:iterate');
    expect(read(effect).motion).toMatchObject({
      approximate: true,
      effects: [{ shapeId: '3', kind: 'fade' }],
    });
  });

  it('flags unsupported effects for a baked slide and preserves a whole-shape fallback at its click', () => {
    const first = parallel(
      20,
      delay('indefinite'),
      parallel(
        21,
        delay(35),
        behaviour('animMotion', 2, 650, 'path="M 0 0 L 1 1 E"'),
        'nodeType="clickEffect" presetClass="path" presetID="0"',
      ),
    );
    const second = parallel(
      30,
      delay('indefinite'),
      parallel(
        31,
        delay(0),
        behaviour(
          'animEffect',
          3,
          250,
          'filter="fade" transition="in"',
          '<p:txEl><p:pRg st="0" end="0"/></p:txEl>',
        ),
        'nodeType="clickEffect" presetClass="entr" presetID="10"',
      ) +
        parallel(
          32,
          delay(50),
          behaviour('animEffect', 4, 430, 'filter="checkerboard(across)" transition="in"'),
          'nodeType="withEffect" presetClass="entr" presetID="5"',
        ),
    );
    const slide = read(first + second);
    expect(stepsOf(slide.groups)).toBe(3);
    expect(slide).toMatchObject({
      motion: {
        approximate: true,
        effects: [
          { shapeId: '2', step: 1, phase: 'emphasis', kind: 'pulse', delayMs: 35, durationMs: 650 },
          { shapeId: '3', step: 2, phase: 'in', kind: 'fade', delayMs: 0, durationMs: 250 },
          { shapeId: '4', step: 2, phase: 'in', kind: 'fade', delayMs: 50, durationMs: 430 },
        ],
      },
    });
  });
});
