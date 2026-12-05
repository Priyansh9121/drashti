import { expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { resolve } from 'node:path';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import type { Page } from '@playwright/test';
import {
  CAUSE_CATEGORIES,
  CAUSE_LIMITS,
  buildCauseManifest,
  causeAssetInventory,
  CauseTraceController,
  causeChunks,
  causeConfig,
  checkedExclusiveSources,
  exactCauseAsset,
  mainCauseOperation,
  readCauseChunks,
  reduceCauseTrace,
  resolveCauseFunction,
  selectedCauseWindow,
} from '../../../tests/e2e/video4k-cause-trace';
import type {
  CauseDriver,
  CauseInput,
  CauseManifest,
  CausePageTrace,
} from '../../../tests/e2e/video4k-cause-trace';

const emptyManifest: CauseManifest = { assets: [], functions: [], coordinateConvention: 'unvalidated' };
const caseId = '0:0:live-only:h264-1080p30';
const pages = (): CausePageTrace[] =>
  ['operator', 'sound'].map((role) => ({
    version: 3,
    context: { id: caseId, role, epoch: 1000 },
    origin: 1000,
    armedAt: 100,
    pageStartAt: role === 'operator' ? 100 : null,
    stoppedAt: 300,
    clockUnexpected: 0,
    deliveryGaps: role === 'operator' ? [[110, 290, 180]] : [],
  }));
const input = (): CauseInput => ({
  caseId,
  pid: 101,
  startMark: { before: 99.9, at: 100, after: 100.1, origin: 1000 },
  endMark: { before: 299.9, at: 300, after: 300.1, origin: 1000 },
  traces: pages(),
  invalid: [],
  manifest: emptyManifest,
});
type Event = Record<string, unknown>;
const event = (name: string, ts: number, dur: number, cpu: number | null = 1000): Event => ({
  name,
  ts,
  dur,
  pid: 101,
  tid: 11,
  ph: 'X',
  cat: 'devtools.timeline',
  ...(cpu === null ? {} : { tts: 1000 + (ts - 1_000_000), tdur: cpu }),
});
const raw = (events: Event[], extra: Event[] = []) =>
  JSON.stringify({
    traceEvents: [
      { name: 'thread_name', ph: 'M', pid: 101, tid: 11, args: { name: 'CrRendererMain' } },
      { name: 'R13Cause1:start', ph: 'I', pid: 101, tid: 11, ts: 1_000_000, cat: 'blink.user_timing' },
      ...events,
      ...extra,
      { name: 'R13Cause1:end', ph: 'I', pid: 101, tid: 11, ts: 1_200_000, cat: 'blink.user_timing' },
    ],
  });

it('keeps exactly two approved windows and the recognized immutable PID/category/buffer config', () => {
  expect(CAUSE_CATEGORIES).toEqual([
    'devtools.timeline',
    'disabled-by-default-devtools.timeline',
    'blink.user_timing',
  ]);
  expect(selectedCauseWindow('live-only', 'h264-1080p30')).toBe(true);
  expect(selectedCauseWindow('screen+live', 'hevc-2160p30')).toBe(true);
  for (const [config, key] of [
    ['live-only', 'hevc-2160p30'],
    ['screen+live', 'h264-1080p30'],
    ['cue+go', 'hevc-2160p30'],
    ['screen+live', 'hevc-2160p30-extra'],
  ])
    expect(selectedCauseWindow(config ?? '', key ?? '')).toBe(false);
  expect(causeConfig(101)).toEqual({
    record_mode: 'record-until-full',
    trace_buffer_size_in_kb: 4096,
    included_process_ids: [101],
    included_categories: [...CAUSE_CATEGORIES],
    excluded_categories: ['*'],
  });
  expect(causeConfig(101)).not.toHaveProperty('recording_mode');
});

it('retains 130ms elapsed/2ms CPU and 111ms CPU as inclusive witnesses, with unknown absence and loss', () => {
  const out = reduceCauseTrace(
    raw([event('RunTask', 1_020_000, 130_000, 2000), event('FunctionCall', 1_021_000, 111_000, 111_000)]),
    input(),
  );
  expect(out.valid).toBe(true);
  expect(out.tasks[0]?.[3]).toBe(2000);
  expect(out.scopes[0]?.[3]).toBe(111_000);
  expect(out.scopes[0]?.[4]).toBe(0);
  expect(out.traceCompleteness).toBe('unknown');
  expect(out.absence).toBe('unknown');
  expect(out).not.toHaveProperty('cause');
  expect(out).not.toHaveProperty('nativeResidual');
  expect(out.cpuMeaning).toBe('full-scope-inclusive-not-disjoint');
});

it('does not sum nested scopes or prorate CPU at a clipped shared/gap boundary', () => {
  const out = reduceCauseTrace(
    raw([
      event('RunTask', 1_005_000, 190_000, 100_000),
      event('FunctionCall', 1_020_000, 100_000, 80_000),
      event('Layout', 1_030_000, 40_000, 30_000),
    ]),
    input(),
  );
  expect(out.valid).toBe(true);
  expect(out.tasks.map((r) => r[3])).toEqual([100_000]);
  expect(out.scopes.map((r) => r[3])).toEqual([80_000, 30_000]);
  expect(out.tasks[0]?.[12]).toBeNull(); // Full scope extends beyond this original gap.
  expect(out).not.toHaveProperty('cpuTotal');
  const changed = input();
  const other = changed.traces[1];
  if (!other) throw new Error('fixture');
  other.stoppedAt = 200;
  const clipped = reduceCauseTrace(raw([event('RunTask', 1_020_000, 130_000, 2000)]), changed);
  expect(clipped.tasks[0]?.[11]).toBe(true);
  expect(clipped.tasks[0]?.[3]).toBe(2000);
  expect(clipped.tasks[0]?.[12]).toBeNull();
});

it('keeps known zero distinct from unavailable/invalid/nonmonotonic CPU', () => {
  const zero = reduceCauseTrace(raw([event('RunTask', 1_020_000, 1000, 0)]), input());
  expect(zero.tasks[0]?.[3]).toBe(0);
  expect(zero.valid).toBe(true);
  expect(reduceCauseTrace(raw([event('RunTask', 1_020_000, 1000, null)]), input()).tasks[0]?.[3]).toBeNull();
  for (const cpu of [-1, 100_003]) {
    const out = reduceCauseTrace(raw([event('RunTask', 1_020_000, 100_000, cpu)]), input());
    expect(out.valid).toBe(false);
    expect(out.tasks[0]?.[3]).toBeNull();
  }
  const backwards = { ...event('Layout', 1_021_000, 1000, 0), tts: 1 };
  const out = reduceCauseTrace(raw([event('RunTask', 1_020_000, 1000), backwards]), input());
  expect(out.valid).toBe(false);
  expect(out.tasks[0]?.[3]).toBeNull();
});

it('joins bounded native/page clocks and rejects missing, duplicate, drifting or changed-origin anchors', () => {
  const out = reduceCauseTrace(raw([event('RunTask', 1_020_000, 1000)]), input());
  expect(out.clock?.commonWindow).toEqual([100.1, 299.9]);
  expect(out.clock?.offsetBounds[0]).toBeCloseTo(-900.1);
  for (const change of [
    (v: CauseInput) => {
      v.startMark = null;
    },
    (v: CauseInput) => {
      if (!v.endMark) throw new Error('fixture');
      v.endMark.origin++;
    },
    (v: CauseInput) => {
      if (!v.endMark) throw new Error('fixture');
      v.endMark.before += 10;
      v.endMark.at += 10;
      v.endMark.after += 10;
    },
    (v: CauseInput) => {
      const other = v.traces[1];
      if (!other) throw new Error('fixture');
      other.context.epoch++;
    },
    (v: CauseInput) => {
      const other = v.traces[1];
      if (!other) throw new Error('fixture');
      other.clockUnexpected++;
    },
  ]) {
    const v = input();
    change(v);
    expect(reduceCauseTrace(raw([]), v).valid).toBe(false);
  }
  expect(
    reduceCauseTrace(
      raw(
        [],
        [{ name: 'R13Cause1:start', ph: 'I', pid: 101, tid: 11, ts: 1_000_000, cat: 'blink.user_timing' }],
      ),
      input(),
    ).valid,
  ).toBe(false);
});

it('reconstructs interleaved B/E only on the validated main thread and merges nonconflicting data', () => {
  const b = {
    ...event('EventDispatch', 1_020_000, 0),
    ph: 'B',
    tts: 100,
    args: { data: { type: 'keydown' } },
  };
  const e = { ...event('EventDispatch', 1_100_000, 0), ph: 'E', tts: 500 };
  const out = reduceCauseTrace(
    raw([b, e], [event('RunTask', 1_030_000, 1000), { ...event('FunctionCall', 1_040_000, 1000), tid: 22 }]),
    input(),
  );
  // The second main-thread X has later tts than E, so an impossible history is explicitly unknown.
  expect(out.valid).toBe(false);
  expect(out.counts['otherThread']).toBe(1);
  const valid = reduceCauseTrace(raw([b, e]), input());
  expect(valid.valid).toBe(true);
  expect(valid.scopes[0]?.[3]).toBe(400);
  expect(valid.scopes[0]?.[5]).toBe(1);
  for (const rows of [
    [b],
    [e],
    [b, { ...e, name: 'Layout' }],
    [b, { ...e, args: { data: { type: 'focus' } } }],
  ])
    expect(reduceCauseTrace(raw(rows), input()).valid).toBe(false);
});

it('rejects foreign PID/category/main-thread ambiguity and preserves no-match as unknown', () => {
  expect(
    reduceCauseTrace(raw([], [{ ...event('RunTask', 1_020_000, 1000), pid: 102 }]), input()).reasons,
  ).toContain('pid-filter');
  expect(
    reduceCauseTrace(raw([{ ...event('RunTask', 1_020_000, 1000), cat: 'cc' }]), input()).reasons,
  ).toContain('category-filter');
  expect(
    reduceCauseTrace(
      raw([], [{ name: 'thread_name', ph: 'M', pid: 101, tid: 22, args: { name: 'CrRendererMain' } }]),
      input(),
    ).reasons,
  ).toContain('main-thread');
  const absent = reduceCauseTrace(raw([]), input());
  expect(absent.valid).toBe(true);
  expect(absent.tasks).toEqual([]);
  expect(absent.absence).toBe('unknown');
});

it('requires exact asset bytes/location identity and innermost-function uniqueness; names do not substitute', () => {
  const bytes = Buffer.from('const check = () => { return 1; };\n');
  const url = 'file:///checked/out/renderer/assets/playback-abc.js';
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const manifest: CauseManifest = {
    coordinateConvention: 'one-based',
    assets: [{ url, bytes, sha256 }],
    functions: [{ url, sha256, start: 14, end: 34, label: 1 }],
  };
  const data = { url, functionName: 'check', lineNumber: 1, columnNumber: 15 };
  expect(resolveCauseFunction(data, manifest)).toBe(1);
  expect(resolveCauseFunction(data, { ...manifest, coordinateConvention: 'unvalidated' })).toBe(0);
  expect(resolveCauseFunction({ ...data, functionName: undefined }, manifest)).toBe(0);
  expect(resolveCauseFunction({ ...data, url: url + '?injected' }, manifest)).toBe(0);
  expect(resolveCauseFunction({ ...data, columnNumber: 1 }, manifest)).toBe(0);
  expect(
    resolveCauseFunction(data, { ...manifest, functions: [...manifest.functions, ...manifest.functions] }),
  ).toBe(0);
  expect(
    resolveCauseFunction(data, {
      ...manifest,
      assets: [{ url, sha256, bytes: Buffer.from(bytes.toString().replace('return 1', 'return 2')) }],
    }),
  ).toBe(0);
  expect(exactCauseAsset(url + '#injected', manifest.assets)).toBeUndefined();
  expect(exactCauseAsset(url, manifest.assets)?.sha256).toBe(sha256);
});

it('validates the actual fixed callback ASTs in compiled bytes and rejects changed or duplicated bundles', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'r13-manifest-'));
  const repo = resolve(import.meta.dirname, '../../..');
  try {
    const ts = await import('typescript');
    const files = [
      'src/renderer/src/render/playback.ts',
      'src/renderer/src/operator/focus-origin.ts',
      'src/renderer/src/operator/useKeymap.ts',
      'src/renderer/src/render/slow-video-watch.ts',
    ];
    let code = '';
    for (const file of files) {
      const source = readFileSync(resolve(repo, file), 'utf8');
      mkdirSync(resolve(root, file, '..'), { recursive: true });
      writeFileSync(resolve(root, file), source);
      code +=
        ts.transpileModule(source, {
          compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext },
        }).outputText + '\n';
    }
    mkdirSync(resolve(root, 'out/renderer/assets'), { recursive: true });
    const bundle = resolve(root, 'out/renderer/assets/checked.js');
    writeFileSync(bundle, code);
    const before = new Map(causeAssetInventory(root).map((a) => [a.url, a.sha256]));
    const manifest = await buildCauseManifest(root, before);
    expect([...new Set(manifest.functions.map((f) => f.label))].sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    expect(manifest.coordinateConvention).toBe('one-based');
    writeFileSync(bundle, code + '\n// changed after snapshot\n');
    expect((await buildCauseManifest(root, before)).functions).toEqual([]);
    writeFileSync(bundle, code);
    writeFileSync(resolve(root, 'out/renderer/assets/duplicate.js'), code);
    const duplicated = new Map(causeAssetInventory(root).map((a) => [a.url, a.sha256]));
    expect((await buildCauseManifest(root, duplicated)).functions.every((f) => f.label === 0)).toBe(true);
  } finally {
    rmSync(root, { recursive: true });
  }
});

it('caps raw/events/rows/bytes with explicit omissions and checks chunk completeness/digest', () => {
  expect(reduceCauseTrace('x'.repeat(CAUSE_LIMITS.rawBytes + 1), input()).reasons).toContain('raw-cap');
  expect(
    reduceCauseTrace(
      JSON.stringify({ traceEvents: Array.from({ length: CAUSE_LIMITS.events + 1 }, () => ({})) }),
      input(),
    ).reasons,
  ).toContain('event-cap');
  const out = reduceCauseTrace(
    raw(Array.from({ length: 900 }, (_, i) => event(i % 2 ? 'RunTask' : 'Layout', 1_020_000 + i, 1000, 0))),
    input(),
  );
  expect(out.tasks).toHaveLength(CAUSE_LIMITS.tasks);
  expect(out.counts['tasksOmitted']).toBe(194);
  const before = JSON.stringify(out);
  const chunks = causeChunks(out);
  expect(readCauseChunks(chunks)).toEqual(out);
  expect(Buffer.byteLength(JSON.stringify(out))).toBeLessThanOrEqual(CAUSE_LIMITS.bytes);
  expect(() => readCauseChunks(chunks.slice(1))).toThrow();
  const corrupt = chunks.map((line, i) => (i ? line : line.replace('0:0:', '9:9:')));
  expect(() => readCauseChunks(corrupt)).toThrow();
  expect(JSON.stringify(out)).not.toContain('file:');
  expect(before).not.toContain('functionName');
});

// This evaluates the actual serialized Main function with deterministic APIs; no Electron app is launched.
function mainHarness() {
  let appPath = '/own';
  let now = 0,
    starts = 0,
    stops = 0,
    usage = 0,
    rejectStart = false,
    creation = 10;
  const timers = new Map<number, () => void>();
  let next = 0;
  const sandbox = {
    process: {
      env: {},
      argv: [] as string[],
      versions: { electron: '44.4.5', chrome: '152.0.7977.130' },
      cwd: () => '/own',
    },
    performance: { now: () => now },
    setTimeout: (fn: () => void, ms: number) => {
      expect(ms).toBe(12_000);
      const id = ++next;
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id: number) => {
      timers.delete(id);
    },
  };
  const run = vm.runInNewContext(`(${mainCauseOperation.toString()})`, sandbox) as typeof mainCauseOperation;
  const electron = {
    app: { getAppMetrics: () => [{ pid: 101, creationTime: creation }], getAppPath: () => appPath },
    webContents: { fromId: (id: number) => ({ getOSProcessId: () => 100 + id }) },
    contentTracing: {
      getCategories: () => Promise.resolve([...CAUSE_CATEGORIES]),
      getTraceBufferUsage: () => Promise.resolve({ value: usage, percentage: usage }),
      startRecording: (config: unknown) => {
        starts++;
        expect(config).toEqual(causeConfig(101));
        return rejectStart ? Promise.reject(new Error('start')) : Promise.resolve();
      },
      stopRecording: () => {
        stops++;
        return Promise.resolve('/own.json');
      },
    },
  } as unknown as Parameters<typeof mainCauseOperation>[0];
  const args: Parameters<typeof mainCauseOperation>[1] = {
    op: 'prepare',
    owner: 'owner',
    session: 'first',
    contents: 1,
    roles: [
      { role: 'operator', contents: 1 },
      { role: 'sound', contents: 2 },
    ],
    exclusive: true,
    path: '/own.json',
  };
  return {
    run: (extra: Partial<typeof args> = {}) => run(electron, { ...args, ...extra }),
    starts: () => starts,
    stops: () => stops,
    timers,
    sandbox,
    usage: (v: number) => {
      usage = v;
    },
    reject: () => {
      rejectStart = true;
    },
    reuse: () => {
      creation++;
    },
    externalApp: () => {
      appPath = '/external';
    },
    advance: () => {
      now = 12_000;
      for (const fn of [...timers.values()]) fn();
    },
  };
}

it('the serialized lifecycle refuses foreign ownership, duplicate sessions, busy buffers and changed identity', async () => {
  const h = mainHarness();
  expect((await h.run()).ok).toBe(true);
  expect((await h.run({ op: 'begin', owner: 'other' })).ok).toBe(false);
  expect(h.starts()).toBe(0);
  expect((await h.run({ op: 'begin' })).ok).toBe(true);
  expect((await h.run({ op: 'begin' })).ok).toBe(false);
  expect(h.starts()).toBe(1);
  expect((await h.run({ op: 'stop', session: 'foreign' })).ok).toBe(false);
  expect(h.stops()).toBe(0);
  h.reuse();
  expect((await h.run({ op: 'stop' })).ok).toBe(false);
  expect(h.stops()).toBe(1);
  expect((await h.run({ op: 'begin', session: 'second' })).ok).toBe(false);
  const busy = mainHarness();
  await busy.run();
  busy.usage(1);
  expect((await busy.run({ op: 'begin' })).ok).toBe(false);
  expect(busy.starts()).toBe(0);
  expect(busy.stops()).toBe(0);
});

it('rejects shared renderer roles, missing source proof, versions, flags and foreign tokens without stop', async () => {
  const external = mainHarness();
  external.externalApp();
  expect((await external.run()).ok).toBe(false);
  expect(external.starts()).toBe(0);
  expect(external.stops()).toBe(0);
  const shared = mainHarness();
  await shared.run();
  expect(
    (
      await shared.run({
        op: 'begin',
        roles: [
          { role: 'operator', contents: 1 },
          { role: 'sound', contents: 1 },
        ],
      })
    ).ok,
  ).toBe(false);
  expect(shared.starts()).toBe(0);
  expect(shared.stops()).toBe(0);
  const flags = mainHarness();
  flags.sandbox.process.argv.push('--trace-startup');
  expect((await flags.run()).ok).toBe(false);
  expect(flags.stops()).toBe(0);
  const version = mainHarness();
  version.sandbox.process.versions.chrome = 'other';
  expect((await version.run()).ok).toBe(false);
  expect(version.stops()).toBe(0);
  expect(checkedExclusiveSources('/missing-r13-source-proof')).toBe(false);
});

it('preserves a canonical exception through diagnostic cleanup/report failures and reports only once', async () => {
  const sink = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const p = {} as Page;
  const original = new Error('original assertion');
  const driver: CauseDriver = {
    operation: (args) =>
      args.op === 'stop'
        ? Promise.reject(new Error('diagnostic stop'))
        : Promise.resolve({ ok: true, reason: args.op }),
    contents: () => Promise.resolve(1),
    mark: () => Promise.resolve({ before: 100, at: 100, after: 100, origin: 1000 }),
  };
  const c = new CauseTraceController(
    driver,
    resolve(import.meta.dirname, '../../..'),
    p,
    p,
    '/missing-r13-own',
  );
  try {
    await c.prepare();
    await c.begin('live-only', 'h264-1080p30', caseId, null);
    try {
      throw original;
    } finally {
      await c.cleanup();
      await c.report();
    }
  } catch (error) {
    expect(error).toBe(original);
    const count = sink.mock.calls.length;
    expect(count).toBeGreaterThan(0);
    await c.report();
    expect(sink.mock.calls).toHaveLength(count);
  } finally {
    sink.mockRestore();
  }
});

it('the actual watchdog stops only its own session once and disables continuation', async () => {
  const h = mainHarness();
  await h.run();
  await h.run({ op: 'begin' });
  h.advance();
  await h.run({ op: 'stop' });
  expect(h.stops()).toBe(1);
  expect((await h.run({ op: 'begin', session: 'second' })).ok).toBe(false);
  const rejected = mainHarness();
  await rejected.run();
  rejected.reject();
  expect((await rejected.run({ op: 'begin' })).ok).toBe(false);
  expect(rejected.stops()).toBe(0);
  const unowned = mainHarness();
  expect((await unowned.run({ exclusive: false })).ok).toBe(false);
  expect((await unowned.run({ op: 'stop' })).ok).toBe(false);
  expect(unowned.stops()).toBe(0);
});

it('pairs two selected controller sessions, catches diagnostics without changing original actions, and defers reports', async () => {
  const calls: string[] = [];
  const driver: CauseDriver = {
    operation: (args) => {
      calls.push(args.op);
      return Promise.resolve({
        ok: true,
        reason: args.op,
        identity: { pid: 101, creation: 10, contents: 1, roles: [] },
      });
    },
    contents: () => Promise.resolve(1),
    mark: (_page, name) => {
      calls.push(name);
      return Promise.resolve({ before: 100, at: 100, after: 100, origin: 1000 });
    },
  };
  const p = {} as Page;
  const c = new CauseTraceController(driver, resolve(import.meta.dirname, '../../..'), p, p, '/own');
  expect(checkedExclusiveSources(resolve(import.meta.dirname, '../../..'))).toBe(true);
  await c.prepare();
  await c.begin('live-only', 'hevc-2160p30', 'skip', null);
  expect(calls).toEqual(['prepare']);
  await c.begin('live-only', 'h264-1080p30', caseId, null);
  calls.push('cpu0/t0', 'original-measurement', 'cpu1/wall/log/flush');
  await c.end(caseId, pages());
  await c.begin('screen+live', 'hevc-2160p30', '0:0:screen+live:hevc-2160p30', p);
  await c.end('0:0:screen+live:hevc-2160p30', pages());
  await c.cleanup();
  expect(calls).toEqual([
    'prepare',
    'begin',
    'R13Cause1:start',
    'cpu0/t0',
    'original-measurement',
    'cpu1/wall/log/flush',
    'R13Cause1:end',
    'stop',
    'begin',
    'R13Cause1:start',
    'R13Cause1:end',
    'stop',
  ]);
});
