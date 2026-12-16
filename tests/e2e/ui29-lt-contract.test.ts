import { describe, expect, it } from 'vitest';
import {
  ltLifecycleFaults,
  ltQaCells,
  ltQaKey,
  ltWordFaults,
  type LtLifecycleTrace,
  type LtWordSample,
  type LtWordTrace,
} from './ui29-lt-contract';

const word = (atMs: number, change: Partial<LtWordSample> = {}): LtWordSample => ({
  atMs,
  x: 100,
  y: 800,
  opacity: 1,
  rotationDeg: 0,
  scale: 1,
  blurPx: 0,
  clippedPx: 0,
  text: 'શ્રી સ્વામિનારાયણ',
  ...change,
});
const words = (): LtWordTrace => ({
  word: 'શ્રી સ્વામિનારાયણ',
  outputHeight: 1080,
  rest: { x: 100, y: 800 },
  entry: [word(0, { x: 76, opacity: 0 }), word(600)],
  held: [word(900), word(8000)],
});
const pro = (): LtLifecycleTrace => ({
  tier: 'pro',
  effectiveTier: 'pro',
  comfort: 'bold',
  gpuReady: false,
  work: { factories: 1, tracks: 2, rafs: 2, gpuContexts: 0 },
  entry: { durationMs: 800, properties: ['opacity', 'transform'] },
  exit: { durationMs: 560, properties: ['clip-path', 'opacity'] },
  loop: {
    periodMs: 5000,
    windows: [
      { fromMs: 1000, untilMs: 6000, fingerprints: ['a', 'b', 'a'] },
      { fromMs: 6000, untilMs: 11000, fingerprints: ['a', 'b', 'a'] },
    ],
  },
  takeover: {
    kind: 'morph',
    durationMs: 600,
    frames: [
      { atMs: 0, outgoingVisible: true, incomingVisible: false },
      { atMs: 300, outgoingVisible: true, incomingVisible: true },
      { atMs: 600, outgoingVisible: false, incomingVisible: true },
    ],
  },
});
const still = (reduced = false): LtLifecycleTrace => ({
  ...pro(),
  tier: 'standard',
  effectiveTier: 'standard',
  comfort: reduced ? 'reduced' : 'bold',
  work: { factories: 0, tracks: 0, rafs: 0, gpuContexts: 0 },
  entry: { durationMs: reduced ? 0 : 250, properties: reduced ? [] : ['opacity'] },
  exit: { durationMs: reduced ? 0 : 180, properties: reduced ? [] : ['opacity'] },
  loop: {
    periodMs: null,
    windows: [{ fromMs: 1000, untilMs: 11000, fingerprints: ['still', 'still'] }],
  },
  takeover: { kind: reduced ? 'cut' : 'none', durationMs: 0, frames: [] },
});

describe('all-template output matrix', () => {
  it('registers every unique surface, output comfort, language and scale without a tier exclusion', () => {
    const cells = ltQaCells(['legacy', 'new']);
    expect(cells).toHaveLength(144);
    expect(new Set(cells.map(ltQaKey)).size).toBe(144);
    expect(
      cells.some((c) => c.template === 'legacy' && c.surface === 'phone' && c.comfort === 'reduced'),
    ).toBe(true);
  });
  it('filters a concrete chunk without silently adding or skipping cases', () => {
    expect(
      ltQaCells(['legacy', 'new'], {
        template: ['legacy'],
        surface: ['hall'],
        comfort: ['reduced'],
        language: ['gu'],
        height: [1080],
      }).map(ltQaKey),
    ).toEqual(['legacy/hall/reduced/gu/1080']);
  });
  it.each([
    { surface: [] },
    { surface: ['hall', 'hall'] },
    { surface: ['stage'] },
    { template: ['unknown'] },
  ])('rejects invalid or empty filters %j rather than registering zero cases', (filter) => {
    expect(() => ltQaCells(['legacy'], filter as never)).toThrow();
  });
  it('rejects empty, duplicate and unsafe template IDs', () => {
    for (const templates of [[], ['same', 'same'], ['bad/id']]) expect(() => ltQaCells(templates)).toThrow();
  });
});

describe('actual word geometry retains the 600ms/24px/6deg/1.06 limits', () => {
  it('accepts the exact travel boundary and still held Gujarati words', () => {
    expect(ltWordFaults(words())).toEqual([]);
  });
  it('normalizes travel to 1080p instead of granting 24px at every canvas height', () => {
    const s = words();
    s.outputHeight = 720;
    s.entry = [word(0, { x: 84 }), word(600)];
    expect(ltWordFaults(s)).toEqual([]);
    s.entry = [word(0, { x: 83.99 }), word(600)];
    expect(ltWordFaults(s)).toContain('word travel exceeds24px at1080p');
  });
  it.each([
    { x: 75.99, fault: 'word travel exceeds24px at1080p' },
    { rotationDeg: 6.01, fault: 'word rotation exceeds6deg' },
    { scale: 1.061, fault: 'word scale exceeds1.06' },
    { blurPx: 0.01, fault: 'blurred words' },
  ])('rejects entry geometry $fault', ({ fault, ...change }) => {
    const s = words();
    s.entry = [word(0, change), word(600)];
    expect(ltWordFaults(s)).toContain(fault);
  });
  it.each([{ opacity: 0.99 }, { clippedPx: 0.01 }, { text: 'શ્રી' }])(
    'requires ALL words fully drawn at the explicit 600ms engine frame: %j',
    (change) => {
      const s = words();
      s.entry = [word(0), word(600, change)];
      expect(ltWordFaults(s)).toContain('words not fully readable by600ms');
    },
  );
  it('fails an unmeasured deadline instead of accepting a late full frame', () => {
    const s = words();
    s.entry = [word(0), word(601)];
    expect(ltWordFaults(s)).toContain('600ms word frame unmeasured');
  });
  it.each([{ x: 100.01 }, { y: 800.01 }, { rotationDeg: 0.1 }, { scale: 1.001 }, { opacity: 0.99 }])(
    'keeps held words static and fully readable: %j',
    (change) => {
      const s = words();
      s.held = [word(900), word(8000, change)];
      expect(ltWordFaults(s)).toContain('held words changed or unreadable');
    },
  );
  it.each(['entry', 'held'] as const)('refuses an empty %s observation', (phase) => {
    const s = words();
    s[phase] = [];
    expect(ltWordFaults(s)).toContain('missing or invalid word observations');
  });
  it('refuses unmeasured/non-finite geometry', () => {
    const s = words();
    s.outputHeight = 0;
    s.entry = [word(0, { x: Number.NaN }), word(600)];
    expect(ltWordFaults(s)).toContain('missing or invalid word observations');
  });
});

describe('latest tier rule applies equally to old and new templates', () => {
  it('accepts still Standard with plain250/180 fades and no takeover', () => {
    expect(ltLifecycleFaults(still())).toEqual([]);
  });
  it.each(['entry', 'exit'] as const)('rejects Standard %s choreography or wrong fade duration', (phase) => {
    const s = still();
    s[phase] = { durationMs: 300, properties: ['transform', 'opacity'] };
    expect(ltLifecycleFaults(s)).toContain('Standard must use only250ms-in/180ms-out opacity fades');
  });
  it('rejects any Standard on-air motion or takeover', () => {
    const s = still();
    s.loop = pro().loop;
    s.takeover = pro().takeover;
    expect(ltLifecycleFaults(s)).toContain('still tier must not loop');
    expect(ltLifecycleFaults(s)).toContain('Standard must not have takeover choreography');
  });
  it('requires Pro live ornament motion in successive full periods', () => {
    expect(ltLifecycleFaults(pro())).toEqual([]);
    const s = pro();
    s.loop.windows = s.loop.windows.map((w) => ({ ...w, fingerprints: ['still', 'still'] }));
    expect(ltLifecycleFaults(s)).toContain('Pro/Max continuous loop unobserved');
  });
  it('does not call a brief arrival ornament or one observed period a continuous loop', () => {
    const s = pro();
    s.loop.windows = [{ fromMs: 0, untilMs: 500, fingerprints: ['a', 'b'] }];
    expect(ltLifecycleFaults(s)).toContain('Pro/Max continuous loop unobserved');
  });
  it('rejects missing own in/out and out-then-in substitution', () => {
    const s = pro();
    s.entry = { durationMs: 0, properties: [] };
    s.takeover.kind = 'out-then-in';
    expect(ltLifecycleFaults(s)).toContain('Pro/Max own in/out unobserved');
    expect(ltLifecycleFaults(s)).toContain('Pro/Max takeover must hand over without out-then-in');
  });
  it('rejects a blank frame during handover', () => {
    const s = pro();
    s.takeover.frames = [{ atMs: 0, outgoingVisible: false, incomingVisible: false }];
    expect(ltLifecycleFaults(s)).toContain('blank or unmeasured takeover frame');
  });
  it('Calm keeps a live ornament loop and uses a takeover crossfade', () => {
    const s = pro();
    s.comfort = 'calm';
    s.takeover.kind = 'crossfade';
    expect(ltLifecycleFaults(s)).toEqual([]);
    s.takeover.kind = 'morph';
    expect(ltLifecycleFaults(s)).toContain('Calm takeover must crossfade');
  });
  it.each(['standard', 'pro', 'max'] as const)(
    'Reduced %s is still, with immediate cuts and zero owned work',
    (tier) => {
      const s = still(true);
      s.tier = tier;
      s.effectiveTier = tier === 'max' ? 'pro' : tier;
      expect(ltLifecycleFaults(s)).toEqual([]);
      s.work.tracks = 1;
      s.work.rafs = 1;
      expect(ltLifecycleFaults(s)).toContain('Reduced created LT work');
    },
  );
  it('Reduced rejects even opacity fades, motion and morphs', () => {
    const s = pro();
    s.comfort = 'reduced';
    expect(ltLifecycleFaults(s)).toContain('Reduced must cut immediately');
    expect(ltLifecycleFaults(s)).toContain('still tier must not loop');
  });
  it('Max requires actual GPU work and automatically becomes Pro without GPU', () => {
    const s = pro();
    s.tier = 'max';
    s.effectiveTier = 'max';
    s.gpuReady = true;
    expect(ltLifecycleFaults(s)).toContain('GPU Max has no observed3D context');
    s.work.gpuContexts = 1;
    expect(ltLifecycleFaults(s)).toEqual([]);
    s.gpuReady = false;
    expect(ltLifecycleFaults(s)).toContain('no-GPU Max must use actual Pro version without GPU work');
    s.effectiveTier = 'pro';
    s.work.gpuContexts = 0;
    expect(ltLifecycleFaults(s)).toEqual([]);
  });
  it('rejects missing loop observations and malformed work instead of assuming zero', () => {
    const s = still();
    s.loop.windows = [];
    s.work.rafs = Number.NaN;
    expect(ltLifecycleFaults(s)).toContain('on-air observation missing or invalid');
    expect(ltLifecycleFaults(s)).toContain('invalid LT work counters');
  });
  it('requires an observed transfer from outgoing to incoming identity, not a declared morph label', () => {
    const s = pro();
    s.takeover.frames = s.takeover.frames.map((frame) => ({
      ...frame,
      incomingVisible: false,
      outgoingVisible: true,
    }));
    expect(ltLifecycleFaults(s)).toContain('handover did not transfer visibility');
  });
  it('requires a complete nonzero observed handover window', () => {
    const s = pro();
    s.takeover.frames = [{ atMs: 0, incomingVisible: true, outgoingVisible: false }];
    expect(ltLifecycleFaults(s)).toContain('handover window missing or incomplete');
    s.takeover = { ...pro().takeover, durationMs: Number.NaN };
    expect(ltLifecycleFaults(s)).toContain('handover window missing or incomplete');
  });
  it('requires an observed Calm crossfade overlap, not a declared crossfade label', () => {
    const s = pro();
    s.comfort = 'calm';
    s.takeover.kind = 'crossfade';
    s.takeover.frames = s.takeover.frames.filter((frame) => frame.atMs !== 300);
    expect(ltLifecycleFaults(s)).toContain('Calm crossfade overlap unobserved');
  });
});
