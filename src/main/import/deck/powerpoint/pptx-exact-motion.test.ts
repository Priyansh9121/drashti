import { describe, expect, it } from 'vitest';
import { parseXml } from '../../files/xml';
import { readDeckSlide } from './pptx-deck';

/*
 * alpha.28, exact motion: each effect the owner's decks use, read from the very XML they hold (deck13,
 * reports/import28/deck13-effect-xml.md; the shape ids and timing only), played by Drashti exactly as ECMA-376 Part 1
 * §19.5 says (shared/decks/deck-motion-exact.test.ts), and measured against PowerPoint's own movie of run 7
 * (shared/decks/deck-motion-powerpoint.test.ts).
 */

/** One click with the effects `cTns` (each a p:cTn with its preset, as the deck wrote it), read as a slide of its own. */
function oneClick(...cTns: readonly string[]): ReturnType<typeof readDeckSlide>['motion'] {
  const slide = parseXml(
    `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree/></p:cSld><p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst><p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="4" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${cTns.map((cTn) => `<p:par>${cTn}</p:par>`).join('')}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing></p:sld>`,
  );
  return readDeckSlide(slide, new Map(), { cx: 12_192_000, cy: 6_858_000 }).motion;
}

const shown = (spid: number, id: number) =>
  `<p:set><p:cBhvr><p:cTn id="${String(id)}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="${String(spid)}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
const clock = (id: number, dur: number, more = '') =>
  `<p:cTn id="${String(id)}" dur="${String(dur)}"${more} fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>`;
const fade = (spid: number, id: number, dur: number, more = ' decel="60000"') =>
  `<p:animEffect transition="in" filter="fade"><p:cBhvr additive="base">${clock(id, dur, more)}<p:tgtEl><p:spTgt spid="${String(spid)}"/></p:tgtEl></p:cBhvr></p:animEffect>`;
const motion = (spid: number, id: number, path: string, more = ' decel="60000"', attrs = 'origin="layout"') =>
  `<p:animMotion ${attrs} path="${path}" pathEditMode="relative" rAng="0"><p:cBhvr additive="base">${clock(id, 600, more)}<p:tgtEl><p:spTgt spid="${String(spid)}"/></p:tgtEl><p:attrNameLst><p:attrName>ppt_x</p:attrName><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr><p:rCtr x="0" y="0"/></p:animMotion>`;
const scale = (spid: number, id: number, dur: number, from: string, to: string, more = '') =>
  `<p:animScale zoomContents="1"><p:cBhvr additive="base">${clock(id, dur, more)}<p:tgtEl><p:spTgt spid="${String(spid)}"/></p:tgtEl><p:attrNameLst><p:attrName>ppt_w</p:attrName><p:attrName>ppt_h</p:attrName></p:attrNameLst></p:cBhvr>${from}${to}</p:animScale>`;
const colour = (
  spid: number,
  id: number,
  dur: number,
  to: string,
  more = '',
  attr = 'style.color',
  space = 'rgb',
) =>
  `<p:animClr clrSpc="${space}" dir="cw"><p:cBhvr additive="base">${clock(id, dur, more)}<p:tgtEl><p:spTgt spid="${String(spid)}"/></p:tgtEl><p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:to>${to}</p:to></p:animClr>`;
const effect = (preset: number, cls: string, delay: number, children: string, type = 'withEffect') =>
  `<p:cTn id="8" presetID="${String(preset)}" presetClass="${cls}" presetSubtype="0" fill="hold" grpId="0" nodeType="${type}"><p:stCondLst><p:cond delay="${String(delay)}"/></p:stCondLst><p:childTnLst>${children}</p:childTnLst></p:cTn>`;
const point = (name: string, value: number) => `<p:${name} x="${String(value)}" y="${String(value)}"/>`;

describe('the owner’s effects, read from his decks’ own XML and played exactly', () => {
  it('is done at once with a path whose number is thousands of digits, and no number', () => {
    const from = performance.now();
    oneClick(
      effect(
        10,
        'entr',
        0,
        shown(3, 9) + fade(3, 10, 600) + motion(3, 11, `M 0 0 L ${'0'.repeat(40_000)}! 0 E`),
      ),
    );
    expect(performance.now() - from).toBeLessThan(1000);
  });

  it('plays a Fade with a motion path (p:animMotion) along its way from its own place', () => {
    // deck13 slide 1: a Fade with a path in from the left, 600 ms, decelerating over 60 % (39 effects so; 8 from below).
    const left = 'M -0.028125 0 L 0 0 E';
    expect(oneClick(effect(10, 'entr', 80, shown(3, 9) + fade(3, 10, 600) + motion(3, 11, left)))).toEqual({
      approximate: false,
      effects: [
        {
          shapeId: '3',
          step: 1,
          phase: 'in',
          kind: 'fade',
          delayMs: 80,
          durationMs: 600,
          decel: 0.6,
          path: [
            [-0.028125, 0],
            [0, 0],
          ],
        },
      ],
    });
    expect(
      oneClick(effect(10, 'entr', 0, shown(3, 9) + fade(3, 10, 600) + motion(3, 11, 'M 0 0.033333 L 0 0 E')))
        ?.effects[0]?.path,
    ).toEqual([
      [0, 0.033333],
      [0, 0],
    ]);
  });

  it('reads a path’s lines, curves and close, and keeps those PowerPoint’s movie has not shown for its video', () => {
    const along = (path: string, attrs?: string) =>
      oneClick(
        effect(10, 'entr', 0, shown(3, 9) + fade(3, 10, 600) + motion(3, 11, path, ' decel="60000"', attrs)),
      );
    // Several lines, a curve and a close are drawn at an even pace along the way (SMIL's animateMotion), not yet
    // compared with PowerPoint's own movie: kept as approximate.
    expect(along('M 0 0 L 0.1 0 L 0.1 0.1 Z E')).toMatchObject({
      approximate: true,
      effects: [
        {
          path: [
            [0, 0],
            [0.1, 0],
            [0.1, 0.1],
            [0, 0],
          ],
        },
      ],
    });
    expect(along('M 0,0 C 0.1,0 0.2,0.1 0.2,0.2 E')).toMatchObject({
      approximate: true,
      effects: [
        {
          path: [
            [0, 0],
            [0.1, 0, 0.2, 0.1, 0.2, 0.2],
          ],
        },
      ],
    });
    // A path Drashti cannot read, a second start, or one with no way at all: not played, as before.
    for (const path of [
      'M 0 0 E',
      'M 0 0 L 0.1 E',
      'M 0 0 Q 0.1 0.1 E',
      'M 0 0 L 0.1 0 M 0.2 0.2 L 0 0 E',
      '',
    ])
      expect(along(path), path).toMatchObject({ approximate: true, effects: [{ kind: 'fade' }] });
    expect(along('M 0 0 Q 0.1 0.1 E')?.effects[0]).not.toHaveProperty('path');
    // Drawn from the slide's corner rather than the shape's place, or turned: drawn as written, kept approximate.
    expect(along('M -0.028125 0 L 0 0 E', 'origin="parent"')?.approximate).toBe(true);
    // A path on its own clock (here 600 ms against the fade's 400): kept approximate.
    expect(
      oneClick(effect(10, 'entr', 0, shown(3, 9) + fade(3, 10, 400) + motion(3, 11, 'M -0.028125 0 L 0 0 E')))
        ?.approximate,
    ).toBe(true);
  });

  it('plays Grow/Shrink from its own size to the one given (p:animScale from and to)', () => {
    // deck13 slide 1: 100 % to 104 % over 8 s, decelerating over 50 % (5 effects so).
    expect(
      oneClick(
        effect(
          6,
          'emph',
          850,
          scale(2, 23, 8000, point('from', 100_000), point('to', 104_000), ' decel="50000"'),
        ),
      ),
    ).toEqual({
      approximate: false,
      effects: [
        {
          shapeId: '2',
          step: 1,
          phase: 'emphasis',
          kind: 'grow-shrink',
          delayMs: 850,
          durationMs: 8000,
          decel: 0.5,
          scale: 1.04,
        },
      ],
    });
    // From a size of its own (not in the owner's decks): from 50 % to 150 %, drawn as written.
    expect(
      oneClick(effect(6, 'emph', 0, scale(2, 23, 500, point('from', 50_000), point('to', 150_000)))),
    ).toMatchObject({
      approximate: false,
      effects: [{ kind: 'grow-shrink', scale: 1.5, scaleFrom: 0.5 }],
    });
    // Width and height going different ways: not Grow/Shrink as Drashti draws it.
    expect(
      oneClick(effect(6, 'emph', 0, scale(2, 23, 500, '', '<p:to x="150000" y="100000"/>')))?.approximate,
    ).toBe(true);
  });

  it('plays the owner’s Pulse: to 103 % and to a colour, there and back (autoRev), each way smoothed', () => {
    // deck13 slide 1: 300 ms each way, decelerating over 50 % (13 effects so, each its own colour).
    const pulse = effect(
      6,
      'emph',
      1100,
      scale(6, 25, 300, point('from', 100_000), point('to', 103_000), ' decel="50000" autoRev="1"') +
        colour(6, 26, 300, '<a:srgbClr val="FFE3B0"/>', ' decel="50000" autoRev="1"'),
    );
    expect(oneClick(pulse)).toEqual({
      approximate: false,
      effects: [
        {
          shapeId: '6',
          step: 1,
          phase: 'emphasis',
          kind: 'grow-shrink',
          delayMs: 1100,
          durationMs: 600,
          decel: 0.5,
          autoReverse: true,
          scale: 1.03,
          color: 'FFE3B0',
        },
      ],
    });
    // A colour Drashti does not draw (a theme's, one changed by a modifier, a fill's, or in HSL): kept for the video.
    for (const [to, attr, space] of [
      ['<a:schemeClr val="accent1"/>', 'style.color', 'rgb'],
      ['<a:srgbClr val="FFE3B0"><a:lumMod val="50000"/></a:srgbClr>', 'style.color', 'rgb'],
      ['<a:srgbClr val="FFE3B0"/>', 'fillcolor', 'rgb'],
      ['<a:srgbClr val="FFE3B0"/>', 'style.color', 'hsl'],
    ] as const)
      expect(
        oneClick(
          effect(
            6,
            'emph',
            0,
            scale(6, 25, 300, point('from', 100_000), point('to', 103_000)) +
              colour(6, 26, 300, to, '', attr, space),
          ),
        ),
        `${to} ${attr} ${space}`,
      ).toMatchObject({ approximate: true, effects: [{ kind: 'grow-shrink' }] });
  });

  it('plays both of a click’s Pulses, each to 103 % and the words to its colour (run 8, slide 9)', () => {
    // Run 8 (11 Dec 2026), slide 9: deck13's own Pulse twice on one box with words, With Previous at 400 and 1400 ms.
    // PowerPoint for Windows grows a box to 103 % and back (run 7); the Mac's movie of run 8 colours the words as
    // Drashti does (shared/decks/deck-motion-exact.test.ts, run 8). Both play, as the deck says.
    const pulse = (id: number, delay: number) =>
      `<p:cTn id="${String(id)}" presetID="6" presetClass="emph" presetSubtype="0" fill="hold" grpId="0" nodeType="withEffect"><p:stCondLst><p:cond delay="${String(delay)}"/></p:stCondLst><p:childTnLst>${scale(2, id + 1, 300, point('from', 100_000), point('to', 103_000), ' decel="50000" autoRev="1"')}${colour(2, id + 2, 300, '<a:srgbClr val="FFE3B0"/>', ' decel="50000" autoRev="1"')}</p:childTnLst></p:cTn>`;
    const played = (delayMs: number) => ({
      shapeId: '2',
      step: 1,
      phase: 'emphasis',
      kind: 'grow-shrink',
      delayMs,
      durationMs: 600,
      decel: 0.5,
      autoReverse: true,
      scale: 1.03,
      color: 'FFE3B0',
    });
    expect(oneClick(pulse(5, 400), pulse(8, 1400))).toEqual({
      approximate: false,
      effects: [played(400), played(1400)],
    });
  });

  it('plays the owner’s Zoom: a fade and a scale from 95 % together, on one smoothed clock', () => {
    // deck13 slide 12: preset 23 (Zoom) as a fade and p:animScale from 95 % to 100 %, 500 ms, decelerating over 60 %.
    expect(
      oneClick(
        effect(
          23,
          'entr',
          0,
          shown(7, 29) +
            fade(7, 30, 500) +
            scale(7, 31, 500, point('from', 95_000), point('to', 100_000), ' decel="60000"'),
          'clickEffect',
        ),
      ),
    ).toEqual({
      approximate: false,
      effects: [
        {
          shapeId: '7',
          step: 1,
          phase: 'in',
          kind: 'zoom',
          fade: true,
          scale: 0.95,
          delayMs: 0,
          durationMs: 500,
          decel: 0.6,
        },
      ],
    });
  });

  it('reads a Wipe’s filter as the side it comes in from, as PowerPoint’s own movie of run 7 shows it', () => {
    // deck13: wipe(right) 11 times, each in from the box's right side (run 7's movie, fidelity.md Red 4). Drashti's
    // direction is the way the edge travels, so wipe(right) comes in travelling left.
    const set = (to: string) =>
      `<p:set><p:cBhvr><p:cTn id="9" dur="1" fill="hold"><p:stCondLst><p:cond delay="${to === 'visible' ? '0' : '449'}"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="5"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${to}"/></p:to></p:set>`;
    const wiped = (filter: string, transition = 'in') =>
      oneClick(
        effect(
          22,
          transition === 'in' ? 'entr' : 'exit',
          0,
          (transition === 'in' ? set('visible') : '') +
            `<p:animEffect transition="${transition}" filter="${filter}"><p:cBhvr additive="base">${clock(10, 450, ' decel="60000"')}<p:tgtEl><p:spTgt spid="5"/></p:tgtEl></p:cBhvr></p:animEffect>` +
            (transition === 'in' ? '' : set('hidden')),
        ),
      );
    expect(wiped('wipe(right)')).toEqual({
      approximate: false,
      effects: [
        {
          shapeId: '5',
          step: 1,
          phase: 'in',
          kind: 'wipe',
          direction: 'left',
          delayMs: 0,
          durationMs: 450,
          decel: 0.6,
        },
      ],
    });
    expect(wiped('wipe(left)')?.effects[0]?.direction).toBe('right');
    expect(wiped('wipe(up)')?.effects[0]?.direction).toBe('down');
    expect(wiped('wipe(down)')?.effects[0]?.direction).toBe('up');
    // An exit's Wipe hides first the side its filter names (run 8's movie: the next test).
    expect(wiped('wipe(up)', 'out')?.effects[0]).toMatchObject({
      phase: 'out',
      kind: 'wipe',
      direction: 'up',
    });
  });

  it('reads an exit’s Wipe as hiding first the side its filter names, as PowerPoint’s own movie of run 8 shows it', () => {
    // Run 8 (the owner's export, 11 Dec 2026 18:03), slides 10 and 11: Exit Wipe "From Bottom" (wipe(down), subtype 4)
    // hides the box's bottom first and "From Left" (wipe(left), subtype 8) its left (shared/decks/deck-motion-exact.test.ts,
    // run 8). Their XML as the deck holds it: 400 ms in, 1 s, no easing, hidden at its end.
    const exit = (filter: string, subtype: number) =>
      oneClick(
        `<p:cTn id="5" presetID="22" presetClass="exit" presetSubtype="${String(subtype)}" fill="hold" grpId="0" nodeType="withEffect"><p:stCondLst><p:cond delay="400"/></p:stCondLst><p:childTnLst><p:animEffect transition="out" filter="${filter}"><p:cBhvr additive="base">${clock(6, 1000)}<p:tgtEl><p:spTgt spid="2"/></p:tgtEl></p:cBhvr></p:animEffect><p:set><p:cBhvr><p:cTn id="7" dur="1" fill="hold"><p:stCondLst><p:cond delay="999"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="2"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="hidden"/></p:to></p:set></p:childTnLst></p:cTn>`,
      );
    const wiped = (direction: string) => ({
      approximate: false,
      effects: [
        { shapeId: '2', step: 1, phase: 'out', kind: 'wipe', direction, delayMs: 400, durationMs: 1000 },
      ],
    });
    expect(exit('wipe(down)', 4)).toEqual(wiped('down'));
    expect(exit('wipe(left)', 8)).toEqual(wiped('left'));
  });

  it('plays an Appear by paragraph exactly: each paragraph shows at its own click (wehi34, 30 times)', () => {
    const paragraph = (index: number, id: number) =>
      `<p:set><p:cBhvr><p:cTn id="${String(id)}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="4"><p:txEl><p:pRg st="${String(index)}" end="${String(index)}"/></p:txEl></p:spTgt></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
    expect(oneClick(effect(1, 'entr', 0, paragraph(0, 9)))).toEqual({
      approximate: false,
      effects: [
        {
          shapeId: '4',
          step: 1,
          phase: 'in',
          kind: 'appear',
          delayMs: 0,
          durationMs: 0,
          paragraphs: [0, 0],
        },
      ],
    });
  });
});
