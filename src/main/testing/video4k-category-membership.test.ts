import { expect, it } from 'vitest';
import {
  reduceCauseTrace,
  type CauseInput,
  type CauseManifest,
  type CausePageTrace,
} from '../../../tests/e2e/video4k-cause-trace';
import { makeCauseReceipt2 } from '../../../tests/e2e/video4k-cause-receipts';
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

it.each([
  'devtools.timeline,v8',
  'v8,devtools.timeline',
  'disabled-by-default-devtools.timeline,toplevel',
  'toplevel,blink.user_timing',
])('matches native explicit category membership for %s', (cat) => {
  const e = event('RunTask', 1_010_000, 10000);
  e['cat'] = cat;
  const out = reduceCauseTrace(raw([e]), input());
  expect(out.valid).toBe(true);
  expect(out.reasons).not.toContain('category-filter');
  expect(out.tasks).toHaveLength(1);
  const receipt = makeCauseReceipt2(raw([e]), input(), out, 'a'.repeat(64));
  expect(receipt['categoryGroups']).toEqual([]);
  expect(receipt['cpuRejected']).toEqual([]);
});
it.each(['v8', 'v8,toplevel', 'devtools.timeline-extra,v8'])(
  'still refuses a group with no included member: %s',
  (cat) => {
    const e = event('RunTask', 1_010_000, 10000);
    e['cat'] = cat;
    const out = reduceCauseTrace(raw([e]), input());
    expect(out.valid).toBe(false);
    expect(out.reasons).toContain('category-filter');
    expect(out.tasks).toEqual([]);
  },
);
it('keeps impossible CPU refused after a legitimate composite category is admitted', () => {
  const e = event('RunTask', 1_010_000, 424, 931);
  e['cat'] = 'devtools.timeline,v8';
  const out = reduceCauseTrace(raw([e]), input());
  expect(out.valid).toBe(false);
  expect(out.reasons).toContain('invalidCpu');
  expect(out.reasons).not.toContain('category-filter');
  const receipt = makeCauseReceipt2(raw([e]), input(), out, 'a'.repeat(64));
  expect(receipt['categoryGroups']).toEqual([]);
  expect(receipt['cpuRejected']).toMatchObject([{ wallUs: 424, fullCpuUs: 931, excessUs: 507 }]);
});
it('still rejects foreign PID with an explicitly included composite category', () => {
  const e = event('RunTask', 1_010_000, 10000);
  e['cat'] = 'devtools.timeline,v8';
  e['pid'] = 999;
  const out = reduceCauseTrace(raw([e]), input());
  expect(out.valid).toBe(false);
  expect(out.reasons).toContain('pid-filter');
});
