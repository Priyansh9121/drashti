import { createHash } from 'node:crypto';
import type { CauseInput, CauseOutput } from './video4k-cause-trace';

type Row = Record<string, unknown>;
const PREFIX = 'VIDEO4K_WALL2 ';
const LIMIT = 8192;
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const object = (v: unknown): Row | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Row) : null;
const validCase = (s: string) =>
  s.length <= 96 && /^\d+:\d+:(?:live-only:h264-1080p30|screen\+live:hevc-2160p30)$/u.test(s);

/** Independent wall-only projection. Every thread-CPU input is discarded; the original result remains untouched. */
export function makeWallReceipt(
  raw: string,
  input: CauseInput,
  original: CauseOutput,
  parentSha256: string,
  reduce: (text: string, input: CauseInput) => CauseOutput,
): Row {
  const out: Row = {
    version: 2,
    caseId: validCase(input.caseId) ? input.caseId : 'invalid',
    parentCauseSha256: parentSha256,
    originalValid: original.valid,
    originalReasons: [...original.reasons],
    wallValid: false,
    wallReasons: [],
    status: 'unavailable',
    cpuMeaning: 'UNKNOWN: all thread CPU inputs omitted from separate wall-only projection',
    traceCompleteness: 'unknown',
    absence: 'unknown',
    ownership: original.ownership,
    interpretation:
      'positive inclusive wall scopes only; nested scopes are not additive; no CPU, physical paint or absence inference',
    rawBytes: Buffer.byteLength(raw),
    rawSha256: hash(raw),
    projectedSha256: null,
    removedCpuFields: 0,
    clock: null,
    projectedCounts: null,
    tasks: [],
    scopes: [],
    reducerRetainedTasks: 0,
    reducerRetainedScopes: 0,
    taskOmitted: 0,
    scopeOmitted: 0,
    serializationOmitted: 0,
  };
  if (!validCase(input.caseId) || original.caseId !== input.caseId || !/^[0-9a-f]{64}$/u.test(parentSha256))
    return out;
  if (Buffer.byteLength(raw) > 32 * 1024 * 1024) return { ...out, status: 'raw-cap' };
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw) as unknown;
  } catch {
    return { ...out, status: 'parse' };
  }
  const source = object(decoded),
    events = source?.['traceEvents'];
  if (!source || !Array.isArray(events)) return out;
  if (events.length > 200000) return { ...out, status: 'event-cap' };
  let removed = 0;
  const projected = events.map((value: unknown) => {
    const event = object(value);
    if (!event) return value;
    const copy = { ...event };
    if (Object.hasOwn(copy, 'tts')) {
      delete copy['tts'];
      removed++;
    }
    if (Object.hasOwn(copy, 'tdur')) {
      delete copy['tdur'];
      removed++;
    }
    return copy;
  });
  const text = JSON.stringify({ ...source, traceEvents: projected });
  const wall = reduce(text, input);
  out['removedCpuFields'] = removed;
  out['projectedSha256'] = hash(text);
  out['wallReasons'] = wall.reasons;
  out['clock'] = wall.clock;
  out['projectedCounts'] = wall.counts;
  if (!wall.valid) return { ...out, status: 'wall-refused' };
  if (JSON.stringify(wall.clock) !== JSON.stringify(original.clock))
    return { ...out, status: 'wall-refused', wallReasons: ['parent-clock-mismatch'] };
  const row = (r: CauseOutput['tasks'][number]) => {
    if (r[3] !== null || r[12] !== null) throw new Error('CPU survived wall projection');
    return {
      scope: r[0],
      startNativeUs: r[1],
      endNativeUs: r[2],
      label: r[4],
      eventType: r[5],
      commonStartBoundsMs: [r[6], r[7]],
      commonEndBoundsMs: [r[8], r[9]],
      gapIndices: r[10],
      clipped: r[11],
    };
  };
  const longest = (rows: CauseOutput['tasks']) =>
    [...rows]
      .sort((a, b) => Number(b[2]) - Number(b[1]) - (Number(a[2]) - Number(a[1])))
      .slice(0, 8)
      .map(row);
  return {
    ...out,
    status: 'recorded',
    wallValid: true,
    tasks: longest(wall.tasks),
    scopes: longest(wall.scopes),
    reducerRetainedTasks: wall.tasks.length,
    reducerRetainedScopes: wall.scopes.length,
    taskOmitted: Math.max(0, wall.tasks.length - 8),
    scopeOmitted: Math.max(0, wall.scopes.length - 8),
  };
}

export function serializeWallReceipt(receipt: Row): string {
  const body = { ...receipt };
  for (;;) {
    const line = PREFIX + JSON.stringify({ ...body, sha256: hash(JSON.stringify(body)) });
    if (Buffer.byteLength(line + '\n') <= LIMIT) return line;
    const key = ['scopes', 'tasks'].find((k) => Array.isArray(body[k]) && body[k].length > 0);
    if (!key) break;
    body[key] = (body[key] as unknown[]).slice(0, -1);
    body['serializationOmitted'] = Number(body['serializationOmitted']) + 1;
  }
  const small = {
    version: 2,
    caseId: receipt['caseId'],
    parentCauseSha256: receipt['parentCauseSha256'],
    wallValid: false,
    status: 'metadata-cap',
    cpuMeaning: 'UNKNOWN',
    traceCompleteness: 'unknown',
    absence: 'unknown',
  };
  return PREFIX + JSON.stringify({ ...small, sha256: hash(JSON.stringify(small)) });
}

/** Parent identity is supplied by the independently decoded original CAUSE1 record. */
export function readWallReceipt(
  line: string,
  expected: { caseId: string; hash: string; valid: boolean; reasons: string[]; clock: CauseOutput['clock'] },
): Row {
  if (!line.startsWith(PREFIX) || Buffer.byteLength(line + '\n') > LIMIT || !validCase(expected.caseId))
    throw new Error('wall transport');
  const value: unknown = JSON.parse(line.slice(PREFIX.length));
  const parsed = object(value);
  if (!parsed) throw new Error('wall object');
  const body = { ...parsed };
  delete body['sha256'];
  if (
    parsed['version'] !== 2 ||
    parsed['caseId'] !== expected.caseId ||
    parsed['parentCauseSha256'] !== expected.hash ||
    !/^[0-9a-f]{64}$/u.test(expected.hash) ||
    parsed['sha256'] !== hash(JSON.stringify(body))
  )
    throw new Error('wall association');
  if (parsed['status'] === 'metadata-cap') {
    if (parsed['wallValid'] !== false) throw new Error('wall cap validity');
    return parsed;
  }
  if (
    parsed['originalValid'] !== expected.valid ||
    JSON.stringify(parsed['originalReasons']) !== JSON.stringify(expected.reasons) ||
    parsed['traceCompleteness'] !== 'unknown' ||
    parsed['absence'] !== 'unknown' ||
    parsed['cpuMeaning'] !== 'UNKNOWN: all thread CPU inputs omitted from separate wall-only projection'
  )
    throw new Error('wall parent meaning');
  if (
    !['unavailable', 'raw-cap', 'event-cap', 'parse', 'wall-refused', 'recorded'].includes(
      String(parsed['status']),
    )
  )
    throw new Error('wall status');
  for (const key of ['tasks', 'scopes']) {
    const rows = parsed[key];
    if (!Array.isArray(rows) || rows.length > 8) throw new Error('wall row cap');
    for (const value of rows) {
      const row = object(value);
      if (
        !row ||
        Object.keys(row).some(
          (k) =>
            ![
              'scope',
              'startNativeUs',
              'endNativeUs',
              'label',
              'eventType',
              'commonStartBoundsMs',
              'commonEndBoundsMs',
              'gapIndices',
              'clipped',
            ].includes(k),
        )
      )
        throw new Error('wall row fields');
      if (
        typeof row['startNativeUs'] !== 'number' ||
        typeof row['endNativeUs'] !== 'number' ||
        !Number.isFinite(row['startNativeUs']) ||
        !Number.isFinite(row['endNativeUs']) ||
        row['startNativeUs'] > row['endNativeUs']
      )
        throw new Error('wall row time');
    }
  }
  if (
    parsed['wallValid'] === true &&
    (parsed['status'] !== 'recorded' ||
      JSON.stringify(parsed['wallReasons']) !== '[]' ||
      parsed['clock'] === null ||
      JSON.stringify(parsed['clock']) !== JSON.stringify(expected.clock))
  )
    throw new Error('wall validity');
  return parsed;
}

/** Postmeasurement only; observation failures cannot change original refusals or test acceptance. */
export function printWallReceipt(
  raw: string,
  input: CauseInput,
  original: CauseOutput,
  chunks: string[],
  reduce: (text: string, input: CauseInput) => CauseOutput,
): void {
  try {
    const header: unknown = JSON.parse(chunks[0] ?? '{}'),
      parent = object(header)?.['hash'];
    if (typeof parent !== 'string' || !/^[0-9a-f]{64}$/u.test(parent)) return;
    console.log(serializeWallReceipt(makeWallReceipt(raw, input, original, parent, reduce)));
  } catch {
    /* Original payload, refusal and test outcomes remain unchanged. */
  }
}
