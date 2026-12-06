import { createHash } from 'node:crypto';
import type { CauseInput, CauseOutput } from './video4k-cause-trace';

const PREFIX = 'VIDEO4K_RECEIPT2 ';
const LIMIT = 8192;
const CATEGORIES = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink.user_timing'];
const EXTRAS = ['toplevel', 'v8', 'renderer.scheduler', 'sequence_manager'];
const SCOPES = [
  'RunTask',
  'FunctionCall',
  'TimerFire',
  'EventDispatch',
  'FireAnimationFrame',
  'RunMicrotasks',
  'UpdateLayoutTree',
  'Layout',
  'PrePaint',
  'Paint',
];
type Row = Record<string, unknown>;
const object = (value: unknown): Row | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Row) : null;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const number = (value: unknown) => (finite(value) ? value : null);
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const validCase = (value: string) =>
  value.length <= 96 && /^\d+:\d+:(?:live-only:h264-1080p30|screen\+live:hevc-2160p30)$/u.test(value);

/** Postmeasurement receipts only. Preserve the original reducer's strict refusals and interpretation. */
export function makeCauseReceipt2(
  raw: string,
  input: CauseInput,
  out: CauseOutput,
  parentSha256: string,
): Row {
  const receipt: Row = {
    version: 2,
    caseId: validCase(input.caseId) ? input.caseId : 'invalid',
    parentCauseSha256: parentSha256,
    interpretation: 'rejected-input receipts only; no new clock/CPU validity or absence inference',
    originalValid: out.valid,
    originalReasons: out.reasons,
    originalReported: {
      category: out.counts['foreignCategory'] ?? null,
      cpu: out.counts['invalidCpu'] ?? null,
      nonmonotonic: out.counts['nonmonotonicCpu'] ?? null,
    },
    rawBytes: Buffer.byteLength(raw),
    eventCount: 0,
    status: 'unavailable',
    categoryGroups: [],
    categoryDetailOmitted: 0,
    cpuRejected: [],
    cpuDetailOmitted: 0,
    nonmonotonic: [],
    nonmonotonicDetailOmitted: 0,
    anchorInputs: null,
    labels: Array.from({ length: 9 }, (_, i) => {
      const id = i + 1,
        matches = input.manifest.functions.filter((f) => f.label === id);
      const sha = matches.length === 1 ? matches[0]?.sha256 : null;
      return {
        id,
        matches: matches.length,
        originalManifestAssetSha256: typeof sha === 'string' && /^[0-9a-f]{64}$/u.test(sha) ? sha : null,
      };
    }),
    serializationOmitted: 0,
  };
  if (!validCase(input.caseId) || !/^[0-9a-f]{64}$/u.test(parentSha256)) return receipt;
  if (Buffer.byteLength(raw) > 32 * 1024 * 1024) {
    receipt['status'] = 'raw-cap';
    return receipt;
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw) as unknown;
  } catch {
    receipt['status'] = 'parse';
    return receipt;
  }
  const source = object(decoded)?.['traceEvents'];
  if (!Array.isArray(source)) return receipt;
  receipt['eventCount'] = source.length;
  if (source.length > 200_000) {
    receipt['status'] = 'event-cap';
    return receipt;
  }
  const rows = source.map(object);
  const threads = new Set(
    rows
      .filter(
        (e) =>
          e?.['ph'] === 'M' &&
          e['pid'] === input.pid &&
          e['name'] === 'thread_name' &&
          object(e['args'])?.['name'] === 'CrRendererMain' &&
          finite(e['tid']),
      )
      .map((e) => e?.['tid']),
  );
  receipt['mainThreadCandidates'] = threads.size;
  if (threads.size !== 1) return receipt;
  const tid = [...threads][0];
  const main = rows.filter(
    (e): e is Row => !!e && e['ph'] !== 'M' && e['pid'] === input.pid && e['tid'] === tid,
  );
  const groups = new Map<string, Row>();
  for (const e of main) {
    const cat = e['cat'];
    if (e['ph'] === 'E' && !cat) continue; // Same original unnamed-end allowance.
    const atoms = typeof cat === 'string' ? cat.split(',') : [];
    if (typeof cat === 'string' && atoms.every((a) => CATEGORIES.includes(a))) continue;
    if (typeof cat !== 'string' || cat.length > 512) {
      receipt['categoryDetailOmitted'] = Number(receipt['categoryDetailOmitted']) + 1;
      continue;
    }
    const digest = hash(cat);
    const existing = groups.get(digest);
    if (existing) {
      existing['count'] = Number(existing['count']) + 1;
      continue;
    }
    if (groups.size === 8) {
      receipt['categoryDetailOmitted'] = Number(receipt['categoryDetailOmitted']) + 1;
      continue;
    }
    groups.set(digest, {
      digest,
      count: 1,
      atoms: atoms.length,
      includedMemberMask: CATEGORIES.reduce((mask, c, i) => mask | (atoms.includes(c) ? 1 << i : 0), 0),
      knownExtraMask: EXTRAS.reduce((mask, c, i) => mask | (atoms.includes(c) ? 1 << i : 0), 0),
      otherAtoms: atoms.filter((a) => !CATEGORIES.includes(a) && !EXTRAS.includes(a)).length,
    });
  }
  receipt['categoryGroups'] = [...groups.values()];
  // Reconstruct the SAME original strict filter/arithmetic. These details do not repair its model.
  const selected = main
    .filter(
      (e) =>
        (e['ph'] === 'E' && !e['cat']) ||
        (typeof e['cat'] === 'string' && e['cat'].split(',').every((a) => CATEGORIES.includes(a))),
    )
    .sort((a, b) => Number(a['ts']) - Number(b['ts']));
  const cpuRejected: Row[] = [],
    nonmonotonic: Row[] = [];
  const stack: { row: Row; at: number; cpu: number | null }[] = [];
  const nativeMarks: number[][] = [[], []];
  let previousCpu = -1;
  const reject = (e: Row, phase: 'X' | 'BE', start: number, end: number, cpu: number | null) => {
    const scope = SCOPES.findIndex((s) => s === e['name']);
    if (scope < 0 || !finite(end) || end < start || cpu === null || !(cpu < 0 || cpu > end - start + 2))
      return;
    if (cpuRejected.length === 8) {
      receipt['cpuDetailOmitted'] = Number(receipt['cpuDetailOmitted']) + 1;
      return;
    }
    cpuRejected.push({
      phase,
      scope,
      startNativeUs: start,
      wallUs: end - start,
      fullCpuUs: cpu,
      negative: cpu < 0,
      excessUs: cpu > end - start ? cpu - (end - start) : null,
    });
  };
  for (const e of selected) {
    if (!finite(e['ts']) || e['ts'] < 0) continue;
    const at = e['ts'];
    const mark = e['name'] === 'R13Cause1:start' ? 0 : e['name'] === 'R13Cause1:end' ? 1 : -1;
    if (mark >= 0 && e['cat'] === 'blink.user_timing') {
      nativeMarks[mark]?.push(at);
      continue;
    }
    const cpu = finite(e['tts']) && e['tts'] >= 0 ? e['tts'] : null;
    if (cpu !== null) {
      if (cpu < previousCpu) {
        if (nonmonotonic.length < 8)
          nonmonotonic.push({
            phase: ['B', 'E', 'X', 'I', 'i', 'b', 'e', 'n', 's', 't', 'f', 'R'].includes(String(e['ph']))
              ? e['ph']
              : 'other',
            nativeUs: at,
            beforeCpuUs: previousCpu,
            cpuUs: cpu,
          });
        else receipt['nonmonotonicDetailOmitted'] = Number(receipt['nonmonotonicDetailOmitted']) + 1;
      }
      previousCpu = cpu;
    }
    if (e['ph'] === 'B') stack.push({ row: e, at, cpu });
    else if (e['ph'] === 'E') {
      const begin = stack.pop();
      if (!begin || (e['name'] !== undefined && e['name'] !== begin.row['name'])) continue;
      reject(begin.row, 'BE', begin.at, at, begin.cpu !== null && cpu !== null ? cpu - begin.cpu : null);
    } else if (e['ph'] === 'X' && finite(e['dur']) && e['dur'] >= 0)
      reject(e, 'X', at, at + e['dur'], cpu !== null && finite(e['tdur']) ? e['tdur'] : null);
  }
  receipt['cpuRejected'] = cpuRejected;
  receipt['nonmonotonic'] = nonmonotonic;
  const own = input.traces.find((t) => t?.context.role === 'operator');
  const shift = own ? own.origin - own.context.epoch : NaN;
  receipt['anchorInputs'] = [input.startMark, input.endMark].map((m, i) => {
    const native = nativeMarks[i] ?? [],
      nativeUs = native.length === 1 ? native[0] : null;
    return {
      nativeCount: native.length,
      nativeUs: number(nativeUs),
      beforePageMs: number(m?.before),
      afterPageMs: number(m?.after),
      markPageMs: number(m?.at),
      markOriginMs: number(m?.origin),
      traceOriginMs: number(own?.origin),
      epochMs: number(own?.context.epoch),
      computedBoundsMs:
        m && finite(nativeUs) && finite(shift) && finite(m.before) && finite(m.after)
          ? [m.before + shift - nativeUs / 1000, m.after + shift - nativeUs / 1000]
          : null,
      calibration: 'unvalidated conversion inputs; equal page brackets do not mean zero physical uncertainty',
    };
  });
  receipt['status'] = 'recorded';
  return receipt;
}

export function serializeCauseReceipt2(receipt: Row): string {
  const body = { ...receipt };
  for (;;) {
    const payload = { ...body, sha256: hash(JSON.stringify(body)) };
    const line = PREFIX + JSON.stringify(payload);
    if (Buffer.byteLength(line + '\n') <= LIMIT) return line;
    const key = ['nonmonotonic', 'cpuRejected', 'categoryGroups'].find(
      (k) => Array.isArray(body[k]) && body[k].length > 0,
    );
    if (!key) break;
    body[key] = (body[key] as unknown[]).slice(0, -1);
    body['serializationOmitted'] = Number(body['serializationOmitted']) + 1;
  }
  const minimal = {
    version: 2,
    caseId:
      typeof receipt['caseId'] === 'string' && validCase(receipt['caseId']) ? receipt['caseId'] : 'invalid',
    parentCauseSha256:
      typeof receipt['parentCauseSha256'] === 'string' && /^[0-9a-f]{64}$/u.test(receipt['parentCauseSha256'])
        ? receipt['parentCauseSha256']
        : null,
    status: 'metadata-cap',
    interpretation: 'unavailable; no validity or absence inference',
  };
  return PREFIX + JSON.stringify({ ...minimal, sha256: hash(JSON.stringify(minimal)) });
}

/** Association and transport guard; receipt fields never override the parent reducer's validity. */
export function readCauseReceipt2(line: string, expectedCase: string, parentSha256: string): Row {
  if (!line.startsWith(PREFIX) || Buffer.byteLength(line + '\n') > LIMIT || !validCase(expectedCase))
    throw new Error('receipt transport');
  const parsed: unknown = JSON.parse(line.slice(PREFIX.length));
  const value = object(parsed);
  if (!value) throw new Error('receipt object');
  const body = { ...value };
  delete body['sha256'];
  if (
    value['version'] !== 2 ||
    value['caseId'] !== expectedCase ||
    value['parentCauseSha256'] !== parentSha256 ||
    !/^[0-9a-f]{64}$/u.test(parentSha256) ||
    value['sha256'] !== hash(JSON.stringify(body))
  )
    throw new Error('receipt digest or association');
  if (
    !['unavailable', 'raw-cap', 'event-cap', 'parse', 'recorded', 'metadata-cap'].includes(
      String(value['status']),
    )
  )
    throw new Error('receipt status');
  if (value['status'] !== 'metadata-cap') {
    for (const key of ['categoryGroups', 'cpuRejected', 'nonmonotonic'])
      if (!Array.isArray(value[key]) || value[key].length > 8) throw new Error('receipt detail cap');
    const labels = value['labels'];
    if (
      !Array.isArray(labels) ||
      labels.length !== 9 ||
      labels.some((v: unknown, i: number) => object(v)?.['id'] !== i + 1)
    )
      throw new Error('receipt label geometry');
    if (
      value['anchorInputs'] !== null &&
      (!Array.isArray(value['anchorInputs']) || value['anchorInputs'].length !== 2)
    )
      throw new Error('receipt anchors');
  }
  return value;
}

/** Failure receipts cannot change the original CAUSE1 output or the original test outcome. */
export function printCauseReceipt2(
  raw: string,
  input: CauseInput,
  out: CauseOutput,
  parentChunks: string[],
): void {
  try {
    const first: unknown = JSON.parse(parentChunks[0] ?? '{}');
    const parent = object(first)?.['hash'];
    if (typeof parent !== 'string' || !/^[0-9a-f]{64}$/u.test(parent)) return;
    console.log(serializeCauseReceipt2(makeCauseReceipt2(raw, input, out, parent)));
  } catch {
    // Original verdicts and refusals stand even when this postmeasurement observation is unavailable.
  }
}
