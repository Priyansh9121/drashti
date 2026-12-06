import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  makeCauseReceipt2,
  printCauseReceipt2,
  readCauseReceipt2,
  serializeCauseReceipt2,
} from '../../../tests/e2e/video4k-cause-receipts';
import { causeChunks, reduceCauseTrace, type CauseInput } from '../../../tests/e2e/video4k-cause-trace';

const id = '0:0:screen+live:hevc-2160p30';
const parent = 'a'.repeat(64);
function fixture(extra: unknown[] = []) {
  const input: CauseInput = {
    caseId: id,
    pid: 1,
    invalid: [],
    startMark: { before: 0, after: 0, at: 0, origin: 10000 },
    endMark: { before: 10, after: 10, at: 10, origin: 10000 },
    traces: [
      {
        version: 3,
        context: { id, epoch: 10000, role: 'operator' },
        origin: 10000,
        armedAt: 0,
        pageStartAt: 0,
        stoppedAt: 10,
        clockUnexpected: 0,
        deliveryGaps: [],
      },
    ],
    manifest: { assets: [], functions: [], coordinateConvention: 'one-based' },
  };
  const raw = JSON.stringify({
    traceEvents: [
      { ph: 'M', name: 'thread_name', pid: 1, tid: 2, args: { name: 'CrRendererMain' } },
      { ph: 'I', name: 'R13Cause1:start', cat: 'blink.user_timing', pid: 1, tid: 2, ts: 1000000 },
      {
        ph: 'X',
        name: 'RunTask',
        cat: 'devtools.timeline',
        pid: 1,
        tid: 2,
        ts: 1000100,
        dur: 100,
        tts: 10,
        tdur: 108,
      },
      { ph: 'B', name: 'FunctionCall', cat: 'devtools.timeline', pid: 1, tid: 2, ts: 1000300, tts: 100 },
      { ph: 'E', cat: 'devtools.timeline', pid: 1, tid: 2, ts: 1000320, tts: 99 },
      {
        ph: 'I',
        name: 'unknown-private-scope',
        cat: 'devtools.timeline',
        pid: 1,
        tid: 2,
        ts: 1000400,
        tts: 0,
      },
      { ph: 'X', name: 'Layout', cat: 'devtools.timeline,toplevel', pid: 1, tid: 2, ts: 1000450, dur: 5 },
      ...extra,
      { ph: 'I', name: 'R13Cause1:end', cat: 'blink.user_timing', pid: 1, tid: 2, ts: 1010200 },
    ],
  });
  return { raw, input, out: reduceCauseTrace(raw, input) };
}

describe('postmeasurement refusal receipts, without changing the original reducer', () => {
  it('retains disjoint failed anchor inputs and exact CPU/category refusal details while the original stays invalid', () => {
    const f = fixture(),
      before = JSON.stringify(f);
    const r = makeCauseReceipt2(f.raw, f.input, f.out, parent);
    expect(f.out.valid).toBe(false);
    expect(f.out.reasons).toEqual(expect.arrayContaining(['category-filter', 'invalidCpu', 'clock-drift']));
    expect(r['originalValid']).toBe(false);
    expect(r['cpuRejected']).toMatchObject([
      { phase: 'X', wallUs: 100, fullCpuUs: 108, excessUs: 8 },
      { phase: 'BE', wallUs: 20, fullCpuUs: -1, negative: true },
    ]);
    expect(r['categoryGroups']).toMatchObject([{ includedMemberMask: 1, knownExtraMask: 1, count: 1 }]);
    expect(r['nonmonotonic']).toMatchObject([{ phase: 'E' }, { phase: 'I' }]);
    expect(r['anchorInputs']).toMatchObject([
      { computedBoundsMs: [-1000, -1000] },
      { computedBoundsMs: [expect.closeTo(-1000.2, 6), expect.closeTo(-1000.2, 6)] },
    ]);
    expect(JSON.stringify(f)).toBe(before);
  });
  it('never prints arbitrary names, URLs, function data, categories or source locations', () => {
    const f = fixture([
      {
        ph: 'X',
        name: 'RunTask',
        cat: 'devtools.timeline,DO_NOT_COPY',
        pid: 1,
        tid: 2,
        ts: 1000600,
        dur: 5,
        args: { data: { url: 'DO_NOT_COPY', functionName: 'DO_NOT_COPY', lineNumber: 42 } },
      },
    ]);
    const line = serializeCauseReceipt2(makeCauseReceipt2(f.raw, f.input, f.out, parent));
    expect(line).not.toContain('DO_NOT_COPY');
    expect(line).not.toContain('unknown-private-scope');
    expect(readCauseReceipt2(line, id, parent)['originalValid']).toBe(false);
  });
  it('caps rejection details, preserves omission counts and includes the whole prefix/newline in its wire limit', () => {
    const extra = Array.from({ length: 30 }, (_, i) => ({
      ph: 'X',
      name: 'RunTask',
      cat: 'devtools.timeline',
      pid: 1,
      tid: 2,
      ts: 1001000 + i * 10,
      dur: 1,
      tts: 2000 + i * 10,
      tdur: 10,
    }));
    const f = fixture(extra),
      r = makeCauseReceipt2(f.raw, f.input, f.out, parent);
    expect(r['cpuRejected']).toHaveLength(8);
    expect(r['cpuDetailOmitted']).toBe(24);
    const line = serializeCauseReceipt2(r);
    expect(Buffer.byteLength(line + '\n')).toBeLessThanOrEqual(8192);
    expect(readCauseReceipt2(line, id, parent)['status']).toBe('recorded');
  });
  it('preserves unavailable raw/event/mark/thread evidence and zero native time without inventing a calibrated clock', () => {
    const f = fixture();
    expect(makeCauseReceipt2('', f.input, f.out, parent)['status']).toBe('parse');
    expect(makeCauseReceipt2(' '.repeat(32 * 1024 * 1024 + 1), f.input, f.out, parent)['status']).toBe(
      'raw-cap',
    );
    expect(
      makeCauseReceipt2(
        JSON.stringify({ traceEvents: Array.from({ length: 200001 }, () => null) }),
        f.input,
        f.out,
        parent,
      )['status'],
    ).toBe('event-cap');
    const none = makeCauseReceipt2('{"traceEvents":[]}', f.input, f.out, parent);
    expect(none['status']).toBe('unavailable');
    const raw = f.raw.replace('1000000', '0');
    const r = makeCauseReceipt2(raw, f.input, f.out, parent);
    expect(r['anchorInputs']).toEqual([
      expect.objectContaining({
        nativeUs: 0,
        calibration:
          'unvalidated conversion inputs; equal page brackets do not mean zero physical uncertainty',
      }),
      expect.any(Object),
    ]);
  });
  it('binds the packet to the exact parent CAUSE1 payload and original case, rejecting changed data and rehashed reassociation', () => {
    const f = fixture(),
      chunks = causeChunks(f.out);
    const first: { hash: string } = JSON.parse(chunks[0] ?? '{}') as { hash: string };
    const line = serializeCauseReceipt2(makeCauseReceipt2(f.raw, f.input, f.out, first.hash));
    expect(readCauseReceipt2(line, id, first.hash)['parentCauseSha256']).toBe(first.hash);
    expect(() => readCauseReceipt2(line, id, parent)).toThrow();
    expect(() => readCauseReceipt2(line, '1:0:screen+live:hevc-2160p30', first.hash)).toThrow();
    expect(() => readCauseReceipt2(line.replace('recorded', 'altered'), id, first.hash)).toThrow();
    const payload = JSON.parse(line.slice('VIDEO4K_RECEIPT2 '.length)) as Record<string, unknown>;
    delete payload['sha256'];
    payload['caseId'] = '1:0:screen+live:hevc-2160p30';
    const changed =
      'VIDEO4K_RECEIPT2 ' +
      JSON.stringify({
        ...payload,
        sha256: createHash('sha256').update(JSON.stringify(payload)).digest('hex'),
      });
    expect(() => readCauseReceipt2(changed, id, first.hash)).toThrow();
  });
  it('fails open only for the new observation and never mutates or relabels the parent payload', () => {
    const f = fixture(),
      before = JSON.stringify(f),
      spy = vi.spyOn(console, 'log').mockImplementation(() => {
        throw new Error('private-error');
      });
    try {
      expect(() => printCauseReceipt2(f.raw, f.input, f.out, causeChunks(f.out))).not.toThrow();
    } finally {
      spy.mockRestore();
    }
    expect(JSON.stringify(f)).toBe(before);
  });
  it('keeps even a metadata-only failure bounded and leaves the input object intact during pruning', () => {
    const f = fixture(),
      r = makeCauseReceipt2(f.raw, f.input, f.out, parent);
    r['large'] = 'x'.repeat(10000);
    const before = JSON.stringify(r),
      line = serializeCauseReceipt2(r);
    expect(Buffer.byteLength(line + '\n')).toBeLessThanOrEqual(8192);
    expect(readCauseReceipt2(line, id, parent)['status']).toBe('metadata-cap');
    expect(JSON.stringify(r)).toBe(before);
  });
});
