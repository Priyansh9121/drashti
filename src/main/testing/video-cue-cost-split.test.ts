import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * S5 split in two (the lead's 14:1x ruling, 3 Dec 2026): tests/e2e/video-cue-cost.spec.ts was one test of three
 * rotating rounds (plain, cue, crossfade), 180 s in all. On CI's two-core Windows (AMD EPYC 7763) its slowest pass
 * took 179.3 s with a 12 s outgoing clip (run 47019893225), and the 16 s clip adds up to 4 s to each crossfade round.
 * Now a cue test (plain and cue rounds) and a crossfade test (crossfade rounds, each setting up its own playlist
 * cue), each its own 180 s. This pins the single test's every check to exactly one place after the split: shared
 * by both tests (setup, each round's reset, the stream's own health), or the cue test's, or the crossfade test's.
 * Nothing dropped, nothing loosened: each check is read with its bound.
 */

const spec = readFileSync(new URL('../../../tests/e2e/video-cue-cost.spec.ts', import.meta.url), 'utf8');
const lines = spec.split('\n');

/** Where a check runs after the split: in both tests, or in one. */
type Place = 'both' | 'cue' | 'crossfade';

/**
 * The single S5's checks (its lines at 8652a683b), each as its source reads, spaces aside, bound included.
 * S: setup; R: a round's; E: after the rounds, from the stream's recording and the pages' records.
 */
const INVENTORY: { id: string; was: number; place: Place; source: string }[] = [
  {
    id: 'S01',
    was: 357,
    place: 'both',
    source: "throw new Error('The bundled encoder is required for S5 measuring')",
  },
  { id: 'S02', was: 390, place: 'both', source: 'expect(previousAffinity).toMatch(/^\\d+$/)' },
  { id: 'S03', was: 404, place: 'both', source: ".ProcessorAffinity.ToInt64()`)).toBe('3')" },
  { id: 'S04', was: 417, place: 'both', source: "expect(features.gpu_compositing).not.toBe('enabled')" },
  { id: 'S05', was: 418, place: 'both', source: "expect(features.video_decode).not.toBe('enabled')" },
  { id: 'S06', was: 428, place: 'both', source: "if (!p) throw new Error('No generated stream profile')" },
  { id: 'S07', was: 438, place: 'both', source: 'if (!result.ok) throw new Error(result.message)' },
  { id: 'S08', was: 441, place: 'both', source: 'if (!live.ok) throw new Error(live.message)' },
  { id: 'S09', was: 453, place: 'both', source: "{ timeout: 45_000 }, ) .toBe('live')" },
  {
    id: 'S10',
    was: 477,
    place: 'both',
    source: "if (process.platform === 'win32') expect(encoder).toMatch(/software/u)",
  },
  { id: 'S11', was: 482, place: 'both', source: 'if (!made.ok) throw new Error(made.message)' },
  { id: 'S12', was: 489, place: 'both', source: 'if (!rows.ok) throw new Error(rows.message)' },
  {
    id: 'S13',
    was: 498,
    place: 'both',
    source: "if (!captureWorker) throw new Error('No native PCM worker for the capture cause observation')",
  },
  {
    id: 'S14',
    was: 501,
    place: 'both',
    source: "if (!original) throw new Error('No native audio frame closer')",
  },
  { id: 'S15', was: 504, place: 'both', source: "if (!post) throw new Error('No native PCM port sender')" },
  {
    id: 'R01',
    was: 745,
    place: 'both',
    source:
      "await expect(hall.locator(`video[data-media-id=\"${ids[0] ?? ''}\"]`).first()).toHaveAttribute( 'data-state', 'ready', )",
  },
  {
    id: 'R02',
    was: 766,
    place: 'crossfade',
    source:
      '{ message: `round ${String(round)}: the playlist’s automatic cue never ready${note}` }, ) .toBeNull()',
  },
  {
    id: 'R03',
    was: 802,
    place: 'crossfade',
    source: "if (outgoing?.kind !== 'media') throw new Error('No outgoing video before the crossfade')",
  },
  {
    id: 'R04',
    was: 811,
    place: 'crossfade',
    source: 'the playlist’s automatic cue never ready (gone once read)${note}`',
  },
  {
    id: 'R05',
    was: 869,
    place: 'crossfade',
    source:
      'if (!settled) throw new Error( `round ${String(round)}: the outgoing sound never settled (at rate 1 and within ${String(SETTLED_WITHIN_S)} s of its clock for ${String(SETTLED_FOR_MS)} ms on end)',
  },
  {
    id: 'R06',
    was: 894,
    place: 'cue',
    source: "if (!cue) throw new Error('No prepared cue for the streaming Go measurement')",
  },
  {
    id: 'R07',
    was: 895,
    place: 'cue',
    source: "expect((await dispatch(win, { type: 'goVideoCue', cueId: cue.id })).ok).toBe(true)",
  },
  {
    id: 'R08',
    was: 960,
    place: 'crossfade',
    source:
      'expect( notNextsOwnFade(nextRound ?? { askedAt: Number.NaN, fadeAt: null, automaticAt: null }), `round ${String(round)}’s crossfade is the one its Next made',
  },
  {
    id: 'R09',
    was: 965,
    place: 'crossfade',
    source: "if (!observed) throw new Error('No actual engine crossfade to observe')",
  },
  { id: 'E01', was: 1173, place: 'both', source: 'expect(ended.ok).toBe(true)' },
  { id: 'E02', was: 1175, place: 'both', source: 'expect(existsSync(received)).toBe(true)' },
  { id: 'E03', was: 1177, place: 'both', source: 'expect(media.videoFrames).toBeGreaterThan(180)' },
  { id: 'E04', was: 1178, place: 'both', source: 'expect(media.audioFrames).toBeGreaterThan(100)' },
  { id: 'E05', was: 1197, place: 'both', source: 'expect(pixels.status).toBe(0)' },
  { id: 'E06', was: 1220, place: 'both', source: 'expect(decoded.status).toBe(0)' },
  {
    id: 'E07',
    was: 1410,
    place: 'both',
    source: "expect(begun, 'the actual encoded stream received the videos').toBe(true)",
  },
  {
    id: 'E08',
    was: 1411,
    place: 'both',
    source: "expect(black, 'the encoded video has no black frame after its first video').toBe(0)",
  },
  { id: 'E09', was: 1412, place: 'both', source: 'expect(maxA).toBeGreaterThan(0.01)' },
  { id: 'E10', was: 1413, place: 'both', source: 'expect(maxB).toBeGreaterThan(0.01)' },
  {
    id: 'E11',
    was: 1414,
    place: 'both',
    source: "expect(streamUnderflows, 'the stream page’s sound players are watched').not.toBeNull()",
  },
  {
    id: 'E12',
    was: 1415,
    place: 'both',
    source:
      "expect( streamUnderflows, 'the stream’s own sound players never run out of decoded sound while they play', ).toEqual([])",
  },
  {
    id: 'E13',
    was: 1419,
    place: 'crossfade',
    source:
      "expect( longest, 'both generated tones overlap continuously through the sound crossfade', ).toBeGreaterThanOrEqual(12)",
  },
  {
    id: 'E14',
    was: 1423,
    place: 'both',
    source: "expect(streamSoundAhead.length, 'the stream page plays its own sound').toBeGreaterThan(0)",
  },
  {
    id: 'E15',
    was: 1425,
    place: 'both',
    source:
      "expect(player, 'each stream sound player keeps a second of sound decoded ahead').toEqual({ asked: '1', latencyHint: 1, })",
  },
  {
    id: 'E16',
    was: 1429,
    place: 'crossfade',
    source:
      'expect(fadeJumps, `stream sound never jumps during a fade behind picture decoding${note}`).toEqual([])',
  },
  {
    id: 'E17',
    was: 1432,
    place: 'crossfade',
    source: "expect(fadeSteps.length, 'every crossfade round had its two sounds’ clocks').toBe(3)",
  },
  {
    id: 'E18',
    was: 1434,
    place: 'crossfade',
    source:
      'expect(fade.silent, `no stream sound is still jumping (silent) at any moment of a fade${note}`).toEqual( [], )',
  },
  {
    id: 'E19',
    was: 1443,
    place: 'crossfade',
    source:
      "expect( Math.max(...sound.offsets.map((o) => Math.abs(o.ms))), `the ${sound.role} sound stays within ${String(FADE_MOST_OFF_MS)} ms of its clock through the fade${note}; around its worst: ${worst ? aroundMiss(index, sound.role, worst.t) : 'none'}`, ).toBeLessThanOrEqual(FADE_MOST_OFF_MS)",
  },
  {
    id: 'E20',
    was: 1447,
    place: 'crossfade',
    source:
      'expect( sound.offsets.filter((o) => o.t >= FADE_CLOSED_AFTER_MS && Math.abs(o.ms) > FADE_CLOSED_WITHIN_MS), `the ${sound.role} sound is back within ${String(FADE_CLOSED_WITHIN_MS)} ms of its clock ${String(FADE_CLOSED_AFTER_MS)} ms into the fade`, ).toEqual([])',
  },
  {
    id: 'E21',
    was: 1457,
    place: 'crossfade',
    source:
      "expect(heard, `the stream recording’s position sweeps are read for every fade${note}`).not.toHaveProperty( 'error', )",
  },
  {
    id: 'E22',
    was: 1461,
    place: 'crossfade',
    source: "expect(heardList.length, 'every crossfade is heard in the recording').toBe(fadeSteps.length)",
  },
  {
    id: 'E23',
    was: 1468,
    place: 'crossfade',
    source:
      'expect( sound.readings.length, `the ${sound.role} sound is heard through the fade (read where its gain is at least 0.1)${note}`, ).toBeGreaterThanOrEqual(20)',
  },
  {
    id: 'E24',
    was: 1472,
    place: 'crossfade',
    source:
      "expect( Math.max(...sound.readings.map((r) => Math.abs(r.ms))), `the ${sound.role} sound is heard within ${String(FADE_MOST_OFF_MS)} ms of its clock through the fade${note}; around its worst: ${worst ? aroundMiss(index, sound.role, worst.t) : 'none'}`, ).toBeLessThanOrEqual(FADE_MOST_OFF_MS)",
  },
  {
    id: 'E25',
    was: 1476,
    place: 'crossfade',
    source:
      'expect( sound.readings .filter((r) => r.t >= FADE_CLOSED_AFTER_MS && Math.abs(r.ms) > FADE_CLOSED_WITHIN_MS) .map((r) => ({ t: Math.round(r.t), ms: Math.round(r.ms) })), `the ${sound.role} sound is heard back within ${String(FADE_CLOSED_WITHIN_MS)} ms of its clock ${String(FADE_CLOSED_AFTER_MS)} ms into the fade${note}`, ).toEqual([])',
  },
  {
    id: 'E26',
    was: 1486,
    place: 'both',
    source:
      "expect( pictureSeekProbes.every((probe) => probe?.installed), 'native picture seek probes installed', ).toBe(true)",
  },
  {
    id: 'E27',
    was: 1490,
    place: 'both',
    source:
      "expect( pictureSeekProbes.map((probe) => [probe?.errors, probe?.dropped]), 'complete seek request observations', ).toEqual([ [0, 0], [0, 0], [0, 0], ])",
  },
  {
    id: 'E28',
    was: 1498,
    place: 'both',
    source:
      "expect(pictureJumps, 'the hall’s, LIVE’s and the stream page’s pictures are watched').not.toContain(null)",
  },
  {
    id: 'E29',
    was: 1499,
    place: 'crossfade',
    source:
      'expect( pictureFreezes, `no picture on the hall, LIVE or the stream’s page is frozen in a jump at any moment of a fade${note}`, ).toEqual([])',
  },
  {
    id: 'E30',
    was: 1511,
    place: 'crossfade',
    source: "expect((frame.gains[0] ?? -1) + incoming, 'the two gains sum to one').toBeCloseTo(1, 2)",
  },
  {
    id: 'E31',
    was: 1512,
    place: 'crossfade',
    source: "expect(incoming, 'the incoming gain only rises').toBeGreaterThanOrEqual(previous - 0.001)",
  },
  {
    id: 'E32',
    was: 1522,
    place: 'crossfade',
    source:
      "expect( gains ? heardGainsMisses(gains) : ['no fade asked'], `fade ${String(index + 1)}’s two gains, as heard, follow the engine’s fade (${JSON.stringify(gains)})${note}`, ).toEqual([])",
  },
  { id: 'E33', was: 1527, place: 'both', source: 'expect(streamSoundPid).toBeGreaterThan(0)' },
  {
    id: 'E34',
    was: 1528,
    place: 'both',
    source:
      "expect(streamSoundPid, 'sound has its own renderer and media thread').not.toBe( decoderProcesses.find((p) => p.role === 'stream')?.pid, )",
  },
  {
    id: 'E35',
    was: 1531,
    place: 'both',
    source: "expect(await stream.locator('audio').count(), 'picture renderer owns no sound players').toBe(0)",
  },
  { id: 'E36', was: 1532, place: 'both', source: 'expect(soundPid).toBeGreaterThan(0)' },
  {
    id: 'E37',
    was: 1534,
    place: 'both',
    source: "expect(page.length, 'the generated video sounds are playing').toBeGreaterThan(0)",
  },
  {
    id: 'E38',
    was: 1536,
    place: 'both',
    source: "expect(tracks.available, 'sound-only track selection is supported on this system').toBe(true)",
  },
  { id: 'E39', was: 1537, place: 'both', source: 'expect(tracks.videos).toBeGreaterThan(0)' },
  {
    id: 'E40',
    was: 1538,
    place: 'both',
    source: "expect(tracks.selected, 'sound players select no pictures to decode').toBe(0)",
  },
  {
    id: 'E41',
    was: 1541,
    place: 'crossfade',
    source:
      "expect( soundPictureDecodes, 'the sound-only renderer does no picture decoding during the actual overlap', ).toBe(0)",
  },
];

/** The bounds the checks read, unchanged (the spec's own constants). */
const BOUNDS = [
  'const FADE_CLOSED_AFTER_MS = 1500;',
  'const FADE_CLOSED_WITHIN_MS = 50;',
  'const FADE_MOST_OFF_MS = 100;',
  'test.setTimeout(180_000);',
  'for (let round = 0; round < 3; round++) {',
];

/**
 * Source as prettier may lay it out any way: no spaces or line breaks, and no comma before a closing bracket (one
 * wrapped over lines gains one).
 */
function bare(source: string): { text: string; lineOf: number[] } {
  let text = '';
  const lineOf: number[] = [];
  let line = 1;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i] ?? '';
    if (ch === '\n') line++;
    if (/\s/u.test(ch)) continue;
    if (ch === ',' && /^\s*[)\]}]/u.test(source.slice(i + 1, i + 200))) continue;
    text += ch;
    lineOf.push(line);
  }
  return { text, lineOf };
}

/** Each gate's lines, `if (mode|kind === 'cue'|'crossfade') {` to its closing brace at the same indent. */
function gates(): { place: Exclude<Place, 'both'>; from: number; to: number }[] {
  const found: { place: Exclude<Place, 'both'>; from: number; to: number }[] = [];
  lines.forEach((line, index) => {
    const open = /^(\s*)if \((?:mode|kind) === '(cue|crossfade)'\) \{$/u.exec(line);
    if (!open) return;
    const indent = open[1] ?? '';
    const close = lines.findIndex((l, i) => i > index && l === `${indent}}`);
    found.push({ place: open[2] as 'cue' | 'crossfade', from: index + 1, to: close + 1 });
  });
  return found;
}

const flat = bare(spec);
const allGates = gates();

/**
 * Where a check is now: how many times it occurs, its line, and the gates around it: none ('both'), one kind's, or
 * both kinds' ('mixed', which no check may be in).
 */
function placed(source: string): { count: number; line: number; place: Place | 'mixed' } {
  const want = bare(source).text;
  const at: number[] = [];
  for (let i = flat.text.indexOf(want); i >= 0; i = flat.text.indexOf(want, i + 1)) at.push(i);
  const line = flat.lineOf[at[0] ?? -1] ?? 0;
  const kinds = new Set(allGates.filter((g) => g.from < line && line < g.to).map((g) => g.place));
  const place = kinds.size === 0 ? 'both' : kinds.size === 1 ? ([...kinds][0] ?? 'both') : 'mixed';
  return { count: at.length, line, place };
}

describe('S5 split in two: the single test’s every check in exactly one place (the lead’s 14:1x ruling)', () => {
  it('two tests, the cue’s (plain and cue rounds) and the crossfade’s (crossfade rounds), each running S5 for its kind', () => {
    const tests = [...spec.matchAll(/^test\('S5 [^']*'/gmu)].map((m) => m[0]);
    expect(tests).toEqual([
      "test('S5 drawing and sound cost of cues: actual 1080p cues while a loopback stream encodes, three rounds rotating with plain playing'",
      "test('S5 drawing and sound cost of crossfades: two-decoder crossfades while a loopback stream encodes, three rounds, each setting up its own playlist cue'",
    ]);
    expect(spec.split("await streamCost('cue');")).toHaveLength(2);
    expect(spec.split("await streamCost('crossfade');")).toHaveLength(2);
    expect(spec).toContain("const modes: string[] = kind === 'cue' ? ['plain', 'cue'] : ['crossfade'];");
  });

  it('the single test’s 65 checks, each once, in its place: shared, the cue test’s or the crossfade test’s', () => {
    expect(INVENTORY).toHaveLength(65);
    expect(new Set(INVENTORY.map((c) => c.id)).size).toBe(65);
    const misplaced = INVENTORY.map((c) => ({ id: c.id, want: c.place, ...placed(c.source) })).filter(
      (c) => c.count !== 1 || c.place !== c.want,
    );
    expect(misplaced).toEqual([]);
  });

  it('no gate nests in another of a different kind, and none is left open', () => {
    expect(allGates.every((g) => g.to > g.from)).toBe(true);
    for (const g of allGates)
      expect(allGates.filter((h) => h.place !== g.place && h.from < g.from && g.from < h.to)).toEqual([]);
  });

  // The lead's 14:24 ruling, option 1: the renderers' priority classes, read after each Next, by ONE PowerShell for
  // all of them, not one each: five a Next took 10-17 s of each crossfade round on the 7763, on the app's own two
  // cores through the fade. Same data, same moment; diagnostics only.
  // Pinned by its start and its command, not by its program's name: this file only reads the spec, and the app's
  // guard (system/powershell-spawns.test.ts) lists every file under src/main that names the program.
  const classesFrom = spec.indexOf('function schedulingClasses(');
  const classesBody = spec.slice(classesFrom, spec.indexOf('\n}\n', classesFrom));
  it('the priority classes after a Next are read by one PowerShell for every renderer, before any loop over them', () => {
    // Two starts in all: the one PowerShell on Windows, `ps` elsewhere; the PowerShell's before the first loop.
    expect(classesBody.split('spawnSync(')).toHaveLength(3);
    expect(classesBody.indexOf('spawnSync(')).toBeLessThan(classesBody.indexOf('for ('));
    expect(classesBody).toContain("Get-Process -Id ${known.map(({ pid }) => String(pid)).join(',')}");
  });

  // gate3 (alpha.26, system/powershell-spawns.test.ts): Windows PowerShell started with PowerShell 7's PSModulePath
  // loads 7's modules and fails; the app's starts and links/link-service.test.ts's priority read leave it out. The
  // spec's start, outside that guard's src/main, leaves it out alike, in code.
  it('the spec’s PowerShell starts without PowerShell 7’s PSModulePath', () => {
    expect(classesBody).toMatch(/^\s*const env = \{ \.\.\.process\.env \};$/mu);
    expect(classesBody).toMatch(/^\s*delete env\['PSModulePath'\];$/mu);
    expect(classesBody).toMatch(/\{ encoding: 'utf8', env \}/u);
  });

  it('the bounds the checks read are as they were: nothing loosened', () => {
    for (const bound of BOUNDS) expect(spec.split(bound), bound).toHaveLength(2);
  });

  // pcmtime's tail (the lead's 22:24 ruling): End stream lets go of each place's feed at once (pipeline.ts drop()), and
  // after the split the crossfade test's last fade is the last thing before End: on CI's two-core Windows its end was
  // not in the recording (run 47088206126). The crossfade test waits for the recording before End, failing by name
  // (sweep-position.ts recordedPastFade, from the moment going live was asked); the cue test does not wait.
  it('before End stream the crossfade test, only it, waits until the recording holds its last fade and a second after', () => {
    const at = (source: string) => flat.text.indexOf(bare(source).text);
    const wait = at('recordedPastFade(readFlv(received).durationMs,');
    expect(wait, 'the wait for the recording').toBeGreaterThan(-1);
    expect(wait).toBeLessThan(at('drashti.stream.end({ confirmed: true })'));
    expect(at('.toMatchObject({ covered: true })')).toBeGreaterThan(wait);
    expect(at('.toMatchObject({ covered: true })')).toBeLessThan(
      at('drashti.stream.end({ confirmed: true })'),
    );
    const line = flat.lineOf[wait] ?? 0;
    expect(allGates.filter((g) => g.from < line && line < g.to).map((g) => g.place)).toEqual(['crossfade']);
    expect(spec.split('recordedPastFade(')).toHaveLength(2);
    expect(spec.split('const liveAskedAt = Date.now();')).toHaveLength(2);
    expect(spec.indexOf('const liveAskedAt = Date.now();')).toBeGreaterThan(-1);
    expect(spec.indexOf('const liveAskedAt = Date.now();')).toBeLessThan(
      spec.indexOf('d.stream.goLive({ confirmed: true })'),
    );
  });
});
