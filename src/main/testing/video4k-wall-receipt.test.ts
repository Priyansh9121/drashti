import { expect, it, vi } from 'vitest';
import {
  reduceCauseTrace,
  causeChunks,
  type CauseInput,
  type CauseManifest,
  type CausePageTrace,
} from '../../../tests/e2e/video4k-cause-trace';
import {
  makeWallReceipt,
  serializeWallReceipt,
  readWallReceipt,
  printWallReceipt,
} from '../../../tests/e2e/video4k-wall-receipt';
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

const parent = 'a'.repeat(64);
function observe(events: Event[], change: (value: CauseInput) => void = () => undefined) {
  const args = input();
  change(args);
  const text = raw(events),
    original = reduceCauseTrace(text, args);
  return { args, text, original, receipt: makeWallReceipt(text, args, original, parent, reduceCauseTrace) };
}
it('retains positive inclusive wall scope while every CPU value remains unknown and original stays invalid', () => {
  const f = observe([event('RunTask', 1_010_000, 424, 931)]);
  expect(f.original.valid).toBe(false);
  expect(f.original.reasons).toContain('invalidCpu');
  expect(f.receipt).toMatchObject({
    wallValid: true,
    status: 'recorded',
    removedCpuFields: 2,
    tasks: [{ startNativeUs: 1_010_000, endNativeUs: 1_010_424 }],
    traceCompleteness: 'unknown',
    absence: 'unknown',
  });
  expect(JSON.stringify(f.receipt['tasks'])).not.toContain('cpu');
  expect(
    readWallReceipt(serializeWallReceipt(f.receipt), {
      caseId,
      hash: parent,
      valid: false,
      reasons: f.original.reasons,
      clock: f.original.clock,
    })['wallValid'],
  ).toBe(true);
});
it('never mutates raw bytes, parent or input and discards CPU from all nested scopes', () => {
  const args = input(),
    text = raw([event('RunTask', 1_010_000, 10000), event('FunctionCall', 1_011_000, 2000)]),
    original = reduceCauseTrace(text, args);
  const before = JSON.stringify({ text, args, original });
  const receipt = makeWallReceipt(text, args, original, parent, reduceCauseTrace);
  expect(receipt['removedCpuFields']).toBe(4);
  expect(JSON.stringify({ text, args, original })).toBe(before);
  for (const key of ['tasks', 'scopes']) expect(JSON.stringify(receipt[key])).not.toContain('Cpu');
});
it('does not carry a nonmonotonic CPU clock into a wall-time claim', () => {
  const a = event('FunctionCall', 1_010_000, 5000),
    b = event('FunctionCall', 1_020_000, 5000);
  b['tts'] = 1;
  const f = observe([a, b]);
  expect(f.original.reasons).toContain('nonmonotonicCpu');
  expect(f.receipt['wallValid']).toBe(true);
  expect(f.receipt['cpuMeaning']).toContain('UNKNOWN');
});
it('still refuses malformed wall durations', () => {
  const f = observe([event('RunTask', 1_010_000, -1)]);
  expect(f.receipt).toMatchObject({
    wallValid: false,
    status: 'wall-refused',
  });
  expect(f.receipt['wallReasons']).toContain('malformed');
});
it('still refuses foreign-only categories and wrong PID', () => {
  for (const change of [
    (e: Event) => {
      e['cat'] = 'v8';
    },
    (e: Event) => {
      e['pid'] = 999;
    },
  ]) {
    const e = event('RunTask', 1_010_000, 10000);
    change(e);
    const f = observe([e]);
    expect(f.receipt['wallValid']).toBe(false);
  }
});
it('still refuses clock drift and source/lifecycle invalidity', () => {
  for (const change of [
    (a: CauseInput) => {
      if (a.endMark) {
        a.endMark.before += 10;
        a.endMark.at += 10;
        a.endMark.after += 10;
      }
    },
    (a: CauseInput) => {
      a.invalid.push('source-precondition');
    },
  ]) {
    const f = observe([event('RunTask', 1_010_000, 10000)], change);
    expect(f.receipt['wallValid']).toBe(false);
  }
});
it('keeps matched B/E wall endpoints while discarding both CPU timestamps', () => {
  const a: Event = { ...event('FunctionCall', 1_010_000, 1000), ph: 'B' },
    b: Event = { ...event('FunctionCall', 1_014_000, 1000), ph: 'E' };
  b['tts'] = 1;
  const f = observe([a, b]);
  expect(f.receipt).toMatchObject({
    wallValid: true,
    scopes: [{ startNativeUs: 1_010_000, endNativeUs: 1_014_000 }],
  });
});
it('caps tasks/scopes and full UTF-8 wire bytes with explicit omissions', () => {
  const f = observe(
    Array.from({ length: 40 }, (_, i) =>
      event(i % 2 ? 'FunctionCall' : 'RunTask', 1_010_000 + i * 2000, 1000),
    ),
  );
  expect(f.receipt).toMatchObject({ wallValid: true, taskOmitted: 12, scopeOmitted: 12 });
  expect(f.receipt['tasks']).toHaveLength(8);
  expect(f.receipt['scopes']).toHaveLength(8);
  const line = serializeWallReceipt(f.receipt);
  expect(Buffer.byteLength(line + '\n')).toBeLessThanOrEqual(8192);
  expect(
    readWallReceipt(line, {
      caseId,
      hash: parent,
      valid: f.original.valid,
      reasons: f.original.reasons,
      clock: f.original.clock,
    })['status'],
  ).toBe('recorded');
});
it('rejects transport tampering and reassociation to another original parent', () => {
  const f = observe([event('RunTask', 1_010_000, 10000)]),
    line = serializeWallReceipt(f.receipt);
  expect(() =>
    readWallReceipt(line.replace('recorded', 'refused'), {
      caseId,
      hash: parent,
      valid: f.original.valid,
      reasons: f.original.reasons,
      clock: f.original.clock,
    }),
  ).toThrow();
  expect(() =>
    readWallReceipt(line, {
      caseId,
      hash: 'b'.repeat(64),
      valid: f.original.valid,
      reasons: f.original.reasons,
      clock: f.original.clock,
    }),
  ).toThrow();
});
it('refuses a rehashed clock change against the independently decoded original clock', () => {
  const f = observe([event('RunTask', 1_010_000, 10000)]);
  const altered = structuredClone(f.receipt);
  altered['clock'] = { different: true };
  expect(() =>
    readWallReceipt(serializeWallReceipt(altered), {
      caseId,
      hash: parent,
      valid: f.original.valid,
      reasons: f.original.reasons,
      clock: f.original.clock,
    }),
  ).toThrow('wall validity');
  const parentChanged = structuredClone(f.original);
  parentChanged.clock = null;
  expect(makeWallReceipt(f.text, f.args, parentChanged, parent, reduceCauseTrace)).toMatchObject({
    wallValid: false,
    status: 'wall-refused',
    wallReasons: ['parent-clock-mismatch'],
  });
});
it('contains publisher failures and emits no raw source URLs or argument data', () => {
  const e = event('FunctionCall', 1_010_000, 10000);
  e['args'] = { data: { url: 'DO_NOT_COPY', functionName: 'DO_NOT_COPY' } };
  const f = observe([e]);
  expect(serializeWallReceipt(f.receipt)).not.toContain('DO_NOT_COPY');
  const spy = vi.spyOn(console, 'log').mockImplementation(() => {
    throw Error('sink');
  });
  expect(() =>
    printWallReceipt(f.text, f.args, f.original, causeChunks(f.original), reduceCauseTrace),
  ).not.toThrow();
  spy.mockRestore();
});
