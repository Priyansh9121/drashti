// WALL2 BEGIN import
import { printWallReceipt } from './video4k-wall-receipt';
// WALL2 END import
// R13RECEIPT2 BEGIN import
import { printCauseReceipt2 } from './video4k-cause-receipts';
// R13RECEIPT2 END import
import type { ElectronApplication, Page } from '@playwright/test';
import type * as Electron from 'electron';
import type ts from 'typescript';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Never merged. No product callback, browser prototype or measured callback is changed.
export const CAUSE_CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'blink.user_timing',
] as const;
export const CAUSE_SCOPES = [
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
] as const;
export const CAUSE_LABELS = [
  'unmapped',
  'playback.check',
  'playback.wrap',
  'playback.landed',
  'playback.canPlay',
  'playback.rearm',
  'focus.keyCapture',
  'focus.focusCapture',
  'keymap.windowListener',
  'slowVideo.frame',
] as const;
const EVENT_TYPES = ['other', 'keydown', 'keyup', 'focus', 'focusin', 'blur', 'focusout', 'scroll'];
export const CAUSE_LIMITS = {
  rawBytes: 32 * 1024 * 1024,
  events: 200_000,
  tasks: 256,
  scopes: 512,
  bytes: 64 * 1024,
  chunk: 6000,
  watchdogMs: 12_000,
} as const;
export const selectedCauseWindow = (config: string, key: string) =>
  (config === 'live-only' && key === 'h264-1080p30') || (config === 'screen+live' && key === 'hevc-2160p30');

export const causeConfig = (pid: number) => ({
  // The pinned Chromium dictionary accepts record_mode, despite Electron's type spelling.
  record_mode: 'record-until-full' as const,
  trace_buffer_size_in_kb: 4096,
  included_process_ids: [pid],
  included_categories: [...CAUSE_CATEGORIES],
  excluded_categories: ['*'],
});
type Config = ReturnType<typeof causeConfig>;
type ObjectRow = Record<string, unknown>;
const object = (v: unknown): ObjectRow | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as ObjectRow) : null;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const digest = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');

export interface CausePageTrace {
  version: number;
  context: { id: string; epoch: number; role: string };
  origin: number;
  armedAt: number;
  pageStartAt?: number | null;
  stoppedAt?: number;
  clockUnexpected: number;
  deliveryGaps: (string | number | boolean | null)[][];
}
export interface CauseMark {
  before: number;
  after: number;
  at: number;
  origin: number;
}
export interface CauseIdentity {
  pid: number;
  creation: number;
  contents: number;
  roles: { role: string; contents: number; pid: number }[];
}
interface MainResult {
  ok: boolean;
  reason: string;
  identity?: CauseIdentity;
  started?: number;
  requested?: number;
  stopped?: number;
  watchdog?: boolean;
  usage?: { value: number; percentage: number };
}
interface MainArgs {
  op: 'prepare' | 'begin' | 'stop';
  owner: string;
  session: string;
  contents: number;
  roles: { role: string; contents: number }[];
  exclusive: boolean;
  path: string;
}
interface MainState {
  owner: string;
  disabled: boolean;
  starting: boolean;
  active: { session: string; stop: (watchdog: boolean) => Promise<MainResult> } | null;
  last: { session: string; result: Promise<MainResult> } | null;
}

/** Serialized into Main, with no external runtime references. Source/environment exclusivity is mandatory. */
export async function mainCauseOperation(electron: typeof Electron, args: MainArgs): Promise<MainResult> {
  const global = globalThis as typeof globalThis & { r13Cause6?: MainState };
  const fail = (reason: string): MainResult => ({ ok: false, reason });
  const blocked =
    process.env['DRASHTI_SELFTEST'] !== undefined ||
    Object.entries(process.env).some(
      ([key, value]) => /^(?:DRASHTI_.*(?:PERF|TRACE)|ELECTRON_ENABLE_LOGGING)$/u.test(key) && !!value,
    ) ||
    process.argv.some((value) => /^--(?:trace|enable-tracing|log-net-log)/u.test(value));
  if (blocked || !args.exclusive || electron.app.getAppPath() !== process.cwd())
    return fail('exclusive-source-or-environment');
  if (process.versions.electron !== '44.4.5' || process.versions.chrome !== '152.0.7977.130')
    return fail('version');
  if (args.op === 'prepare') {
    if (global.r13Cause6) return fail('owner-exists');
    const available = await electron.contentTracing.getCategories();
    if (
      !['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink.user_timing'].every((name) =>
        available.includes(name),
      )
    )
      return fail('categories');
    global.r13Cause6 = { owner: args.owner, disabled: false, starting: false, active: null, last: null };
    return { ok: true, reason: 'prepared' };
  }
  const state = global.r13Cause6;
  if (state?.owner !== args.owner) return fail('unowned');
  const stillOwned = () => global.r13Cause6 === state && global.r13Cause6.owner === args.owner;
  if (args.op === 'stop') {
    if (state.active?.session === args.session) return state.active.stop(false);
    if (state.last?.session === args.session) return state.last.result;
    return fail('unowned-session');
  }
  if (state.disabled || state.active || state.starting) return fail('disabled-or-active');
  const own = electron.webContents.fromId(args.contents);
  const pid = own?.getOSProcessId() ?? 0;
  const metrics = electron.app.getAppMetrics();
  const creation = metrics.find((m) => m.pid === pid)?.creationTime;
  const roles = args.roles.map((r) => ({
    ...r,
    pid: electron.webContents.fromId(r.contents)?.getOSProcessId() ?? 0,
  }));
  if (
    pid <= 0 ||
    creation === undefined ||
    !Number.isFinite(creation) ||
    roles.filter((r) => r.pid === pid).length !== 1 ||
    !roles.some((r) => r.role === 'operator' && r.contents === args.contents && r.pid === pid) ||
    roles.some((r) => r.pid <= 0)
  )
    return fail('identity');
  state.starting = true;
  let usage: { value: number; percentage: number };
  try {
    usage = await electron.contentTracing.getTraceBufferUsage();
  } catch {
    state.starting = false;
    state.disabled = true;
    return fail('preflight');
  }
  // A nonzero queue is positive evidence to refuse. Zero alone is NOT ownership proof.
  if (usage.value !== 0 || usage.percentage !== 0) {
    state.starting = false;
    state.disabled = true;
    return fail('preexisting-usage');
  }
  const identity = { pid, creation, contents: args.contents, roles };
  const config: Electron.TraceConfig & { record_mode: string } = {
    record_mode: 'record-until-full',
    trace_buffer_size_in_kb: 4096,
    included_process_ids: [pid],
    included_categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink.user_timing'],
    excluded_categories: ['*'],
  };
  state.last = null;
  const requested = performance.now();
  let started: number | undefined;
  let timedOut = false;
  const timeoutOccurred = (): boolean => timedOut;
  let alarm: ((result: MainResult) => void) | undefined;
  const deadline = new Promise<MainResult>((done) => {
    alarm = done;
  });
  let pending: Promise<MainResult> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = (watchdog: boolean): Promise<MainResult> => {
    if (pending) return pending;
    if (!stillOwned() || state.active?.session !== args.session)
      return Promise.resolve(fail('unowned-session'));
    if (timer) clearTimeout(timer);
    if (watchdog) state.disabled = true;
    pending = (async (): Promise<MainResult> => {
      let endUsage: { value: number; percentage: number } | undefined;
      try {
        const same =
          own?.getOSProcessId() === pid &&
          electron.app.getAppMetrics().some((m) => m.pid === pid && m.creationTime === creation) &&
          roles.every((r) => electron.webContents.fromId(r.contents)?.getOSProcessId() === r.pid);
        let usageFailed = false;
        try {
          endUsage = await electron.contentTracing.getTraceBufferUsage();
        } catch {
          usageFailed = true;
        }
        if (!stillOwned() || state.active?.session !== args.session) return fail('unowned-session');
        await electron.contentTracing.stopRecording(args.path);
        if (!same || watchdog || usageFailed) state.disabled = true;
        return {
          ok: same && !watchdog && !usageFailed,
          reason: watchdog ? 'watchdog' : !same ? 'identity-changed' : usageFailed ? 'usage' : 'stopped',
          identity,
          requested,
          started,
          stopped: performance.now(),
          watchdog,
          usage: endUsage,
        };
      } catch {
        state.disabled = true;
        return {
          ok: false,
          reason: 'stop',
          identity,
          requested,
          started,
          stopped: performance.now(),
          watchdog,
          usage: endUsage,
        };
      } finally {
        if (state.active?.session === args.session) state.active = null;
      }
    })();
    state.last = { session: args.session, result: pending };
    return pending;
  };
  // The 12s safety request starts with StartTracing, not after an arbitrarily late acknowledgement.
  timer = setTimeout(() => {
    timedOut = true;
    state.disabled = true;
    if (state.active?.session === args.session) void stop(true);
    alarm?.({ ok: false, reason: 'watchdog', requested, started, watchdog: true, identity });
  }, 12_000);
  const start = (async (): Promise<MainResult> => {
    try {
      await electron.contentTracing.startRecording(config);
    } catch {
      clearTimeout(timer);
      state.starting = false;
      state.disabled = true;
      return fail('start');
    }
    state.starting = false;
    if (!stillOwned()) return fail('unowned');
    // Exclusive checked source/env/token is mandatory. A resolved promise is not an independent receipt.
    started = performance.now();
    state.active = { session: args.session, stop };
    if (timeoutOccurred()) return stop(true);
    return { ok: true, reason: 'started', identity, requested, started };
  })();
  return Promise.race([start, deadline]);
}

// Exact source precondition: other trace entry points remain unreachable in this app/test, not monkeypatched.
const SOURCE_PROOF: Record<string, string> = {
  'src/main/index.ts': '74e73bbc41746f725b305da1b52904c64e54d21fbafc7f34d276dceb30cb7910',
  'src/main/perf-watch.ts': '6a8c2352755789f3ff66cab820efeaf4a3bc7cf9ffe7446b8138b9795f0f152e',
  'tests/e2e/helpers.ts': 'cb7e6f42cb2f455e372e863f66fe2313e45b440a42728884f9027bed69c192bd',
};
export function checkedExclusiveSources(root: string): boolean {
  try {
    return Object.entries(SOURCE_PROOF).every(
      ([file, hash]) => digest(readFileSync(join(root, file))) === hash,
    );
  } catch {
    return false;
  }
}

export interface CauseManifestEntry {
  url: string;
  sha256: string;
  bytes: Buffer;
}
export interface CauseFunction {
  url: string;
  sha256: string;
  start: number;
  end: number;
  label: number;
}
export interface CauseManifest {
  assets: CauseManifestEntry[];
  functions: CauseFunction[];
  // Until pinned native function-coordinate semantics are proved, locations remain unmapped.
  coordinateConvention: 'unvalidated' | 'one-based';
}
export function resolveCauseFunction(data: ObjectRow, manifest: CauseManifest): number {
  if (
    manifest.coordinateConvention !== 'one-based' ||
    typeof data['url'] !== 'string' ||
    typeof data['functionName'] !== 'string' ||
    !finite(data['lineNumber']) ||
    !finite(data['columnNumber'])
  )
    return 0;
  const asset = manifest.assets.find((a) => a.url === data['url']);
  if (!asset) return 0;
  if (digest(asset.bytes) !== asset.sha256) return 0;
  const lines = asset.bytes.toString('utf8').split('\n');
  const line = data['lineNumber'],
    col = data['columnNumber'];
  if (
    !Number.isInteger(line) ||
    !Number.isInteger(col) ||
    line < 1 ||
    col < 1 ||
    line > lines.length ||
    col > (lines[line - 1]?.length ?? 0) + 1
  )
    return 0;
  let pos = col - 1;
  for (let i = 0; i < line - 1; i++) pos += (lines[i]?.length ?? 0) + 1;
  const matches = manifest.functions
    .filter((f) => f.url === asset.url && f.sha256 === asset.sha256 && f.start <= pos && pos < f.end)
    .sort((a, b) => a.end - a.start - (b.end - b.start));
  const first = matches[0];
  const next = matches[1];
  if (!first || (next && next.end - next.start === first.end - first.start)) return 0;
  return Number.isInteger(first.label) && first.label >= 0 && first.label < CAUSE_LABELS.length
    ? first.label
    : 0;
}

interface Span {
  scope: number;
  start: number;
  end: number;
  cpu: number | null;
  data: ObjectRow;
}
export interface CauseInput {
  caseId: string;
  pid: number;
  startMark: CauseMark | null;
  endMark: CauseMark | null;
  traces: (CausePageTrace | undefined)[];
  invalid: string[];
  manifest: CauseManifest;
}
export interface CauseOutput {
  version: 1;
  caseId: string;
  role: 'operator';
  valid: boolean;
  reasons: string[];
  traceCompleteness: 'unknown';
  absence: 'unknown';
  cpuMeaning: 'full-scope-inclusive-not-disjoint';
  ownership: 'checked-isolated-source-env-token-not-independent-start-receipt';
  config: Config;
  bytes: number;
  events: number;
  counts: Record<string, number>;
  clock: null | {
    anchorBounds: number[][];
    offsetBounds: number[];
    driftBounds: number[];
    commonWindow: number[];
  };
  lifecycle?: {
    identity: CauseIdentity | null;
    startedMainMs: number | null;
    requestedMainMs: number | null;
    stoppedMainMs: number | null;
    watchdog: boolean;
    usage: { value: number; percentage: number } | null;
    startMark: CauseMark | null;
    endMark: CauseMark | null;
    sourceLabelsValidated: number;
  };
  // scope ID, native start/end us, full CPU us/null, fixed source label ID, event-type ID,
  // conservative common start/end bounds, original gap indices, clipped, overlap CPU/null.
  tasks: (number | number[] | boolean | null)[][];
  scopes: (number | number[] | boolean | null)[][];
}

export function reduceCauseTrace(raw: string, input: CauseInput): CauseOutput {
  const out: CauseOutput = {
    version: 1,
    caseId: /^\d+:\d+:(?:live-only:h264-1080p30|screen\+live:hevc-2160p30)$/u.test(input.caseId)
      ? input.caseId
      : 'invalid',
    role: 'operator',
    valid: false,
    reasons: [...input.invalid],
    traceCompleteness: 'unknown',
    absence: 'unknown',
    cpuMeaning: 'full-scope-inclusive-not-disjoint',
    ownership: 'checked-isolated-source-env-token-not-independent-start-receipt',
    config: causeConfig(input.pid),
    bytes: Buffer.byteLength(raw),
    events: 0,
    counts: {},
    clock: null,
    tasks: [],
    scopes: [],
  };
  const count = (name: string, n = 1) => {
    out.counts[name] = (out.counts[name] ?? 0) + n;
  };
  const invalid = (reason: string) => {
    if (!out.reasons.includes(reason)) out.reasons.push(reason);
  };
  if (out.caseId === 'invalid') invalid('case');
  if (out.bytes > CAUSE_LIMITS.rawBytes) {
    invalid('raw-cap');
    return out;
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw) as unknown;
  } catch {
    invalid('parse');
    return out;
  }
  const events = object(decoded)?.['traceEvents'];
  if (!Array.isArray(events)) {
    invalid('events');
    return out;
  }
  out.events = events.length;
  if (events.length > CAUSE_LIMITS.events) {
    invalid('event-cap');
    return out;
  }
  const rows = events.map(object);
  const threads = new Set<number>();
  for (const e of rows) {
    if (
      e?.['ph'] === 'M' &&
      e['pid'] === input.pid &&
      e['name'] === 'thread_name' &&
      object(e['args'])?.['name'] === 'CrRendererMain' &&
      finite(e['tid'])
    )
      threads.add(e['tid']);
  }
  if (threads.size !== 1) {
    invalid('main-thread');
    return out;
  }
  const tid = [...threads][0];
  const nativeMarks: number[][] = [[], []];
  const stack: { e: ObjectRow; at: number; cpu: number | null }[] = [];
  const spans: Span[] = [];
  let previousCpu = -1;
  const selected = rows
    .filter((e) => {
      if (!e) {
        count('malformed');
        return false;
      }
      if (e['ph'] === 'M') return false;
      if (e['pid'] !== input.pid) {
        count('foreignProcess');
        return false;
      }
      if (e['tid'] !== tid) {
        count('otherThread');
        return false;
      }
      if (
        !(e['ph'] === 'E' && !e['cat']) &&
        (typeof e['cat'] !== 'string' ||
          !e['cat'].split(',').some((cat) => CAUSE_CATEGORIES.some((allowed) => cat === allowed)))
      ) {
        count('foreignCategory');
        return false;
      }
      return true;
    })
    .sort((a, b) => Number(a?.['ts']) - Number(b?.['ts']));
  if (out.counts['foreignProcess']) invalid('pid-filter');
  if (out.counts['foreignCategory']) invalid('category-filter');
  const pushSpan = (e: ObjectRow, start: number, end: number, cpu: number | null) => {
    const scope = CAUSE_SCOPES.findIndex((name) => name === e['name']);
    if (scope < 0) {
      count('otherScope');
      return;
    }
    if (end < start || !Number.isFinite(end)) {
      count('malformed');
      return;
    }
    if (cpu !== null && (cpu < 0 || cpu > end - start + 2)) {
      cpu = null;
      count('invalidCpu');
    }
    if (cpu === null) count('unknownCpu');
    spans.push({ scope, start, end, cpu, data: object(object(e['args'])?.['data']) ?? {} });
  };
  for (const e of selected) {
    if (!e || !finite(e['ts']) || e['ts'] < 0) {
      count('malformed');
      continue;
    }
    const at = e['ts'];
    const mark = e['name'] === 'R13Cause1:start' ? 0 : e['name'] === 'R13Cause1:end' ? 1 : -1;
    if (mark >= 0 && e['cat'] === 'blink.user_timing') {
      nativeMarks[mark]?.push(at);
      continue;
    }
    const cpu = finite(e['tts']) && e['tts'] >= 0 ? e['tts'] : null;
    if (cpu !== null) {
      if (cpu < previousCpu) count('nonmonotonicCpu');
      previousCpu = cpu;
    }
    if (e['ph'] === 'B') stack.push({ e, at, cpu });
    else if (e['ph'] === 'E') {
      const begin = stack.pop();
      if (!begin) {
        count('leftCensored');
        continue;
      }
      if (e['name'] !== undefined && e['name'] !== begin.e['name']) {
        count('malformed');
        continue;
      }
      const data = object(object(begin.e['args'])?.['data']) ?? {};
      const extra = object(object(e['args'])?.['data']) ?? {};
      const conflict = Object.keys(extra).some((key) => key in data && data[key] !== extra[key]);
      if (conflict) count('malformed');
      const merged = { ...begin.e, args: { data: conflict ? {} : { ...data, ...extra } } };
      pushSpan(merged, begin.at, at, begin.cpu !== null && cpu !== null ? cpu - begin.cpu : null);
    } else if (e['ph'] === 'X') {
      if (!finite(e['dur']) || e['dur'] < 0) {
        count('malformed');
        continue;
      }
      pushSpan(e, at, at + e['dur'], cpu !== null && finite(e['tdur']) ? e['tdur'] : null);
    }
  }
  count('rightCensored', stack.length);
  for (const name of ['malformed', 'leftCensored', 'rightCensored', 'invalidCpu', 'nonmonotonicCpu'])
    if (out.counts[name]) invalid(name);
  const pages = input.traces.filter((t): t is CausePageTrace => !!t);
  const own = pages.find((t) => t.context.role === 'operator');
  const start = input.startMark,
    end = input.endMark;
  if (
    !own ||
    pages.length !== input.traces.length ||
    pages.some(
      (t) =>
        t.context.id !== input.caseId ||
        t.context.epoch !== own.context.epoch ||
        t.version !== 3 ||
        t.clockUnexpected !== 0 ||
        !finite(t.armedAt) ||
        !finite(t.stoppedAt),
    )
  )
    invalid('page-coverage');
  if (
    !own ||
    !start ||
    !end ||
    nativeMarks.some((a) => a.length !== 1) ||
    (nativeMarks[0]?.[0] ?? Infinity) >= (nativeMarks[1]?.[0] ?? -Infinity) ||
    start.origin !== own.origin ||
    end.origin !== own.origin ||
    ![
      start.before,
      start.after,
      start.at,
      end.before,
      end.after,
      end.at,
      own.context.epoch,
      own.origin,
    ].every(Number.isFinite) ||
    start.before > start.at ||
    start.at > start.after ||
    end.before > end.at ||
    end.at > end.after ||
    start.after > end.before
  ) {
    invalid('anchors');
    return out;
  }
  const shift = own.origin - own.context.epoch;
  const bounds = [start, end].map((m, i) => [
    m.before + shift - (nativeMarks[i]?.[0] ?? NaN) / 1000,
    m.after + shift - (nativeMarks[i]?.[0] ?? NaN) / 1000,
  ]);
  const low = Math.max(...bounds.map((b) => b[0] ?? NaN)),
    high = Math.min(...bounds.map((b) => b[1] ?? NaN));
  if (!(low <= high)) {
    invalid('clock-drift');
    return out;
  }
  const offsets = [Math.min(...bounds.map((b) => b[0] ?? NaN)), Math.max(...bounds.map((b) => b[1] ?? NaN))];
  const from = Math.max(own.pageStartAt ?? own.armedAt, ...pages.map((p) => p.armedAt), start.after + shift);
  const to = Math.min(...pages.map((p) => p.stoppedAt ?? -Infinity), end.before + shift);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) {
    invalid('common-window');
    return out;
  }
  out.clock = {
    anchorBounds: bounds,
    offsetBounds: offsets,
    driftBounds: [
      (bounds[1]?.[0] ?? NaN) - (bounds[0]?.[1] ?? NaN),
      (bounds[1]?.[1] ?? NaN) - (bounds[0]?.[0] ?? NaN),
    ],
    commonWindow: [from, to],
  };
  const gaps = own.deliveryGaps
    .map((g, index) => ({ from: g[0], to: g[1], index }))
    .filter(
      (g): g is { from: number; to: number; index: number } =>
        finite(g.from) && finite(g.to) && g.from < g.to,
    );
  count('sourceGaps', own.deliveryGaps.length);
  const nativeFrom = nativeMarks[0]?.[0] ?? Infinity,
    nativeTo = nativeMarks[1]?.[0] ?? -Infinity;
  for (const span of spans.sort((a, b) => a.start - b.start || b.end - a.end)) {
    count(span.scope === 0 ? 'tasksSeen' : 'scopesSeen');
    const a = span.start / 1000 + (offsets[0] ?? NaN),
      b = span.end / 1000 + (offsets[1] ?? NaN);
    const refs = gaps.filter((g) => g.from < Math.min(to, b) && g.to > Math.max(from, a)).map((g) => g.index);
    if (!refs.length) continue;
    const clipped = span.start < nativeFrom || span.end > nativeTo || a < from || b > to;
    const label = span.scope === 1 ? resolveCauseFunction(span.data, input.manifest) : 0;
    if (span.scope === 1 && label === 0) count('unmapped');
    const type = typeof span.data['type'] === 'string' ? EVENT_TYPES.indexOf(span.data['type']) : -1;
    const overlapCpu =
      !clipped &&
      refs.every((i) => {
        const g = gaps.find((v) => v.index === i);
        return !!g && a >= g.from && b <= g.to;
      })
        ? span.cpu
        : null;
    const row = [
      span.scope,
      span.start,
      span.end,
      out.counts['nonmonotonicCpu'] ? null : span.cpu,
      label,
      Math.max(0, type),
      a,
      span.start / 1000 + (offsets[1] ?? NaN),
      span.end / 1000 + (offsets[0] ?? NaN),
      b,
      refs,
      clipped,
      out.counts['nonmonotonicCpu'] ? null : overlapCpu,
    ];
    const target = span.scope === 0 ? out.tasks : out.scopes;
    if (target.length < (span.scope === 0 ? CAUSE_LIMITS.tasks : CAUSE_LIMITS.scopes)) target.push(row);
    else {
      count(span.scope === 0 ? 'tasksOmitted' : 'scopesOmitted');
      invalid('row-cap');
    }
    if (clipped) count('clipped');
  }
  out.valid = out.reasons.length === 0;
  return out;
}

export function causeChunks(out: CauseOutput): string[] {
  let json = JSON.stringify(out);
  while (Buffer.byteLength(json) > CAUSE_LIMITS.bytes && (out.scopes.length || out.tasks.length)) {
    const kind = out.scopes.length ? 'scopes' : 'tasks';
    out[kind].pop();
    out.counts[kind + 'ByteOmitted'] = (out.counts[kind + 'ByteOmitted'] ?? 0) + 1;
    if (!out.reasons.includes('byte-cap')) out.reasons.push('byte-cap');
    out.valid = false;
    json = JSON.stringify(out);
  }
  if (Buffer.byteLength(json) > CAUSE_LIMITS.bytes) {
    out.caseId = 'invalid';
    json = JSON.stringify({
      version: 1,
      caseId: 'invalid',
      reason: 'metadata-cap',
      traceCompleteness: 'unknown',
    });
  }
  const hash = digest(json),
    total = Math.ceil(json.length / CAUSE_LIMITS.chunk);
  return Array.from({ length: total }, (_, index) =>
    JSON.stringify({
      version: 1,
      caseId: out.caseId,
      hash,
      index,
      total,
      data: json.slice(index * CAUSE_LIMITS.chunk, (index + 1) * CAUSE_LIMITS.chunk),
    }),
  );
}

/** Reject missing/reordered/changed output instead of accepting a partial native payload. */
export function readCauseChunks(lines: string[]): unknown {
  const rows = lines.map((line) => object(JSON.parse(line) as unknown));
  const first = rows[0];
  if (
    !first ||
    rows.length > 16 ||
    first['version'] !== 1 ||
    first['total'] !== rows.length ||
    rows.some(
      (r, i) =>
        r?.['index'] !== i ||
        r['total'] !== rows.length ||
        r['hash'] !== first['hash'] ||
        r['caseId'] !== first['caseId'] ||
        typeof r['data'] !== 'string' ||
        r['data'].length > 6000,
    )
  )
    throw new Error('Invalid cause chunks');
  const json = rows.map((r) => String(r?.['data'])).join('');
  if (Buffer.byteLength(json) > CAUSE_LIMITS.bytes || digest(json) !== first['hash'])
    throw new Error('Invalid cause digest');
  const value = object(JSON.parse(json) as unknown);
  if (
    value?.['version'] !== 1 ||
    value['caseId'] !== first['caseId'] ||
    value['traceCompleteness'] !== 'unknown'
  )
    throw new Error('Invalid cause schema');
  if (value['reason'] === 'metadata-cap' && value['caseId'] === 'invalid') return value;
  const allowed = new Set([
    'version',
    'caseId',
    'role',
    'valid',
    'reasons',
    'traceCompleteness',
    'absence',
    'cpuMeaning',
    'ownership',
    'config',
    'bytes',
    'events',
    'counts',
    'clock',
    'tasks',
    'scopes',
    'lifecycle',
  ]);
  const config = object(value['config']);
  const pids = config?.['included_process_ids'];
  const counts = object(value['counts']);
  const integer = (n: unknown): n is number => finite(n) && Number.isInteger(n) && n >= 0;
  if (
    Object.keys(value).some((key) => !allowed.has(key)) ||
    value['role'] !== 'operator' ||
    typeof value['valid'] !== 'boolean' ||
    value['absence'] !== 'unknown' ||
    !Array.isArray(value['reasons']) ||
    !config ||
    !Array.isArray(pids) ||
    pids.length !== 1 ||
    !integer(pids[0]) ||
    JSON.stringify(config) !== JSON.stringify(causeConfig(pids[0])) ||
    !counts ||
    Object.values(counts).some((n) => !integer(n)) ||
    !Array.isArray(value['tasks']) ||
    !Array.isArray(value['scopes'])
  )
    throw new Error('Invalid cause metadata');
  for (const [kind, cap] of [
    ['tasks', CAUSE_LIMITS.tasks],
    ['scopes', CAUSE_LIMITS.scopes],
  ] as const) {
    const rows = value[kind];
    if (!Array.isArray(rows) || rows.length > cap) throw new Error('Invalid cause row cap');
    for (const row of rows) {
      if (
        !Array.isArray(row) ||
        row.length !== 13 ||
        !integer(row[0]) ||
        row[0] >= CAUSE_SCOPES.length ||
        (kind === 'tasks' ? row[0] !== 0 : row[0] === 0) ||
        !finite(row[1]) ||
        !finite(row[2]) ||
        row[2] < row[1] ||
        !(row[3] === null || (finite(row[3]) && row[3] >= 0 && row[3] <= row[2] - row[1] + 2)) ||
        !integer(row[4]) ||
        row[4] >= CAUSE_LABELS.length ||
        !integer(row[5]) ||
        row[5] >= EVENT_TYPES.length ||
        !row.slice(6, 10).every(finite) ||
        !Array.isArray(row[10]) ||
        !row[10].length ||
        row[10].some((n) => !integer(n) || n >= Number(counts['sourceGaps'] ?? 0)) ||
        typeof row[11] !== 'boolean' ||
        !(row[12] === null || (row[12] === row[3] && !row[11]))
      )
        throw new Error('Invalid cause row');
    }
  }
  return value;
}

interface Ticket {
  args: MainArgs;
  begin: MainResult;
  end?: MainResult;
  startMark: CauseMark | null;
  endMark: CauseMark | null;
  traces: (CausePageTrace | undefined)[];
  caseId: string;
  invalid: string[];
}
export interface CauseDriver {
  operation(args: MainArgs): Promise<MainResult>;
  contents(page: Page): Promise<number>;
  mark(page: Page, name: 'R13Cause1:start' | 'R13Cause1:end'): Promise<CauseMark>;
}
export class CauseTraceController {
  private disabled = false;
  private readonly tickets: Ticket[] = [];
  private readonly owner = randomUUID();
  private prepared = false;
  private reported = false;
  private readonly assetHashes = new Map<string, string>();
  constructor(
    private readonly driver: CauseDriver,
    private readonly root: string,
    private readonly operator: Page,
    private readonly sound: Page,
    private readonly folder: string,
  ) {}

  async prepare(): Promise<void> {
    try {
      try {
        for (const asset of causeAssetInventory(this.root)) this.assetHashes.set(asset.url, asset.sha256);
      } catch {
        /* No validated bundle means unmapped labels, never an inferred location. */
      }
      const r = await this.driver.operation({
        op: 'prepare',
        owner: this.owner,
        session: '',
        contents: 0,
        roles: [],
        exclusive: checkedExclusiveSources(this.root),
        path: '',
      });
      this.prepared = r.ok;
      this.disabled = !r.ok;
    } catch {
      this.disabled = true;
    }
  }
  async begin(config: string, key: string, caseId: string, screen: Page | null): Promise<void> {
    if (!selectedCauseWindow(config, key)) return;
    if (this.tickets.length >= 2 || this.tickets.some((t) => t.caseId === caseId)) {
      this.disabled = true;
      return;
    }
    const args: MainArgs = {
      op: 'begin',
      owner: this.owner,
      session: randomUUID(),
      contents: 0,
      roles: [],
      exclusive: this.prepared && checkedExclusiveSources(this.root),
      path: join(this.folder, `r13-cause-${this.tickets.length}.json`),
    };
    const ticket: Ticket = {
      args,
      begin: { ok: false, reason: 'disabled' },
      startMark: null,
      endMark: null,
      traces: [],
      caseId,
      invalid: [],
    };
    this.tickets.push(ticket);
    if (this.disabled) {
      ticket.invalid.push('disabled');
      return;
    }
    try {
      args.contents = await this.driver.contents(this.operator);
      const roles: [string, Page][] = [
        ['operator', this.operator],
        ['sound', this.sound],
      ];
      if (screen) roles.push(['output', screen]);
      args.roles = await Promise.all(
        roles.map(async ([role, page]) => ({ role, contents: await this.driver.contents(page) })),
      );
      ticket.begin = await this.driver.operation(args);
      if (!ticket.begin.ok) {
        ticket.invalid.push('begin');
        this.disabled = true;
        return;
      }
      ticket.startMark = await this.driver.mark(this.operator, 'R13Cause1:start');
    } catch {
      ticket.invalid.push('begin');
      this.disabled = true;
    }
  }
  async end(caseId: string, traces: (CausePageTrace | undefined)[]): Promise<void> {
    const ticket = this.tickets.find((t) => t.caseId === caseId);
    if (!ticket) return;
    ticket.traces = traces;
    if (!ticket.begin.ok) return;
    try {
      ticket.endMark = await this.driver.mark(this.operator, 'R13Cause1:end');
    } catch {
      ticket.invalid.push('end-mark');
    }
    try {
      ticket.end = await this.driver.operation({ ...ticket.args, op: 'stop' });
      if (!ticket.end.ok) {
        ticket.invalid.push('stop');
        this.disabled = true;
      }
    } catch {
      ticket.invalid.push('stop');
      this.disabled = true;
    }
  }
  async cleanup(): Promise<void> {
    for (const ticket of this.tickets) {
      if (!ticket.begin.ok || ticket.end) continue;
      try {
        ticket.end = await this.driver.operation({ ...ticket.args, op: 'stop' });
      } catch {
        ticket.invalid.push('cleanup');
      }
    }
  }
  /** Diagnostics never replace an original assertion/exception, including during failure cleanup. */
  async report(): Promise<void> {
    if (this.reported) return;
    this.reported = true;
    try {
      await this.emitReports();
    } catch {
      try {
        const failed = reduceCauseTrace('', {
          caseId: 'invalid',
          pid: 0,
          startMark: null,
          endMark: null,
          traces: [],
          invalid: ['report'],
          manifest: { assets: [], functions: [], coordinateConvention: 'unvalidated' },
        });
        for (const chunk of causeChunks(failed)) console.log(`VIDEO4K_CAUSE1 ${chunk}`);
      } catch {
        /* An unusable diagnostic sink cannot replace the original test result. */
      }
    }
  }
  /** All decoding/source resolution occurs after the original case/B1 phase, including an aborted phase. */
  private async emitReports(): Promise<void> {
    let manifest: CauseManifest = { assets: [], functions: [], coordinateConvention: 'unvalidated' };
    try {
      manifest = await buildCauseManifest(this.root, this.assetHashes);
    } catch {
      /* Collection is still reportable with explicit unmapped source labels. */
    }
    for (const ticket of this.tickets) {
      let raw = '';
      try {
        const size = statSync(ticket.args.path).size;
        if (size > CAUSE_LIMITS.rawBytes) ticket.invalid.push('raw-cap');
        else raw = readFileSync(ticket.args.path, 'utf8');
      } catch {
        ticket.invalid.push('raw-read');
      }
      const began = performance.now();
      const out = reduceCauseTrace(raw, {
        caseId: ticket.caseId,
        pid: ticket.begin.identity?.pid ?? 0,
        startMark: ticket.startMark,
        endMark: ticket.endMark,
        traces: ticket.traces,
        invalid: ticket.invalid,
        manifest,
      });
      out.lifecycle = {
        identity: ticket.begin.identity ?? null,
        requestedMainMs: ticket.begin.requested ?? null,
        startedMainMs: ticket.begin.started ?? null,
        stoppedMainMs: ticket.end?.stopped ?? null,
        watchdog: ticket.end?.watchdog === true || ticket.begin.watchdog === true,
        usage: ticket.end?.usage ?? null,
        startMark: ticket.startMark,
        endMark: ticket.endMark,
        sourceLabelsValidated: new Set(manifest.functions.filter((f) => f.label > 0).map((f) => f.label))
          .size,
      };
      out.counts['reductionWallUs'] = Math.round((performance.now() - began) * 1000);
      out.counts['manifestAssets'] = manifest.assets.length;
      out.counts['manifestFunctions'] = manifest.functions.length;
      // R13RECEIPT2 BEGIN publication
      const chunks = causeChunks(out);
      for (const chunk of chunks) console.log(`VIDEO4K_CAUSE1 ${chunk}`);
      printCauseReceipt2(
        raw,
        {
          caseId: ticket.caseId,
          pid: ticket.begin.identity?.pid ?? 0,
          startMark: ticket.startMark,
          endMark: ticket.endMark,
          traces: ticket.traces,
          invalid: ticket.invalid,
          manifest,
        },
        out,
        chunks,
      );
      // WALL2 BEGIN publication
      printWallReceipt(
        raw,
        {
          caseId: ticket.caseId,
          pid: ticket.begin.identity?.pid ?? 0,
          startMark: ticket.startMark,
          endMark: ticket.endMark,
          traces: ticket.traces,
          invalid: ticket.invalid,
          manifest,
        },
        out,
        chunks,
        reduceCauseTrace,
      );
      // WALL2 END publication
      // R13RECEIPT2 END publication
    }
  }
}

/** Only exact file URLs under this build can be manifest inputs; source locations stay private. */
export function causeAssetInventory(root: string): CauseManifestEntry[] {
  const folder = resolve(root, 'out/renderer/assets');
  const names = readdirSync(folder).filter((name) => /^[\w-]+\.js$/u.test(name));
  if (names.length > 256) return [];
  let total = 0;
  return names.flatMap((name) => {
    const path = join(folder, name);
    total += statSync(path).size;
    if (total > CAUSE_LIMITS.rawBytes) return [];
    const bytes = readFileSync(path);
    return [{ url: pathToFileURL(path).href, bytes, sha256: digest(bytes) }];
  });
}

const CALLBACK_SOURCES = [
  [
    'src/renderer/src/render/playback.ts',
    'd57c404c78fd4b607e92b753beb1cec4f5e9c3272d5da687353abfd504efa58b',
    'startPlayback',
  ],
  [
    'src/renderer/src/operator/focus-origin.ts',
    '54490239e14d651d2e914a87ea29889f6c04129b3c59ea5616e84a10f4725fea',
    'connectFocusOrigin',
  ],
  [
    'src/renderer/src/operator/useKeymap.ts',
    '0de683d02b08618ceebd49651dd36318f0a065d34f2e385b464bb92144e8dc1f',
    'keyListener',
  ],
  [
    'src/renderer/src/render/slow-video-watch.ts',
    'ba97b59d0952ed6598a2a1d9409e6186948398c2272cd978a860e81a4b2b6a58',
    'watchSlowVideo',
  ],
] as const;

/** Postmeasurement only. Exact transpiled AST equality; ambiguous/changed native bundles stay unmapped. */
export async function buildCauseManifest(
  root: string,
  before: ReadonlyMap<string, string>,
): Promise<CauseManifest> {
  const compiler = await import('typescript');
  const all = (node: ts.Node, match: (n: ts.Node) => boolean): ts.Node[] => {
    const found: ts.Node[] = [];
    const visit = (n: ts.Node) => {
      if (match(n)) found.push(n);
      compiler.forEachChild(n, visit);
    };
    visit(node);
    return found;
  };
  const signature = (node: ts.Node): unknown[] => {
    const children: unknown[] = [];
    compiler.forEachChild(node, (child) => {
      children.push(signature(child));
    });
    return [
      node.kind,
      compiler.isIdentifier(node) ||
      compiler.isLiteralExpression(node) ||
      compiler.isTemplateHead(node) ||
      compiler.isTemplateMiddle(node) ||
      compiler.isTemplateTail(node)
        ? node.text
        : null,
      compiler.isVariableDeclarationList(node)
        ? node.flags & (compiler.NodeFlags.Let | compiler.NodeFlags.Const)
        : null,
      children,
    ];
  };
  const compiledSignature = (node: ts.Node) => JSON.stringify(signature(node));
  const canonical = (node: ts.Node, source: ts.SourceFile): string => {
    const code = compiler.transpileModule(`const __callback = ${node.getText(source)};`, {
      compilerOptions: { target: compiler.ScriptTarget.ES2023, module: compiler.ModuleKind.ESNext },
    }).outputText;
    const parsed = compiler.createSourceFile('callback.js', code, compiler.ScriptTarget.Latest, true);
    const declarations = all(
      parsed,
      (n) => compiler.isVariableDeclaration(n) && n.name.getText(parsed) === '__callback',
    );
    const declaration = declarations[0];
    if (!declaration || !compiler.isVariableDeclaration(declaration) || !declaration.initializer) return '';
    return compiledSignature(declaration.initializer);
  };
  const expected = new Map<string, number[]>();
  const put = (nodes: ts.Node[], label: number, source: ts.SourceFile) => {
    if (nodes.length !== 1 || !nodes[0]) return;
    const signature = canonical(nodes[0], source);
    expected.set(signature, [...(expected.get(signature) ?? []), label]);
  };
  for (const [file, hash, name] of CALLBACK_SOURCES) {
    const bytes = readFileSync(join(root, file));
    if (digest(bytes) !== hash) continue;
    const source = compiler.createSourceFile(
      file,
      bytes.toString('utf8'),
      compiler.ScriptTarget.Latest,
      true,
    );
    const outer = all(source, (n) => compiler.isFunctionDeclaration(n) && n.name?.text === name);
    const ancestor = outer[0];
    if (outer.length !== 1 || !ancestor) continue;
    const variables = (key: string) =>
      all(
        ancestor,
        (n) => compiler.isVariableDeclaration(n) && compiler.isIdentifier(n.name) && n.name.text === key,
      ).flatMap((n) =>
        compiler.isVariableDeclaration(n) && n.initializer && compiler.isArrowFunction(n.initializer)
          ? [n.initializer]
          : [],
      );
    if (name === 'startPlayback') {
      for (const [key, label] of [
        ['check', 1],
        ['landed', 3],
        ['canPlay', 4],
        ['rearm', 5],
      ] as const)
        put(variables(key), label, source);
      const wraps = all(
        ancestor,
        (n) =>
          compiler.isBinaryExpression(n) &&
          n.left.getText(source) === 'wrap' &&
          compiler.isCallExpression(n.right) &&
          n.right.expression.getText(source) === 'setTimeout',
      ).flatMap((n) =>
        compiler.isBinaryExpression(n) && compiler.isCallExpression(n.right)
          ? [...n.right.arguments].slice(0, 1)
          : [],
      );
      put(wraps, 2, source);
    } else if (name === 'connectFocusOrigin') {
      put(variables('onKey'), 6, source);
      put(variables('onFocus'), 7, source);
    } else if (name === 'keyListener') {
      const fn = ancestor;
      put(
        compiler.isFunctionDeclaration(fn)
          ? (fn.body?.statements ?? []).flatMap((n) =>
              compiler.isReturnStatement(n) && n.expression ? [n.expression] : [],
            )
          : [],
        8,
        source,
      );
    } else put(variables('frame'), 9, source);
  }
  const assets = causeAssetInventory(root).filter((a) => before.get(a.url) === a.sha256);
  const functions: CauseFunction[] = [];
  for (const asset of assets) {
    const parsed = compiler.createSourceFile(
      'asset.js',
      asset.bytes.toString('utf8'),
      compiler.ScriptTarget.Latest,
      true,
    );
    for (const fn of all(
      parsed,
      (n) =>
        compiler.isArrowFunction(n) ||
        compiler.isFunctionExpression(n) ||
        compiler.isFunctionDeclaration(n) ||
        compiler.isMethodDeclaration(n) ||
        compiler.isGetAccessorDeclaration(n) ||
        compiler.isSetAccessorDeclaration(n) ||
        compiler.isConstructorDeclaration(n),
    )) {
      const matches =
        compiler.isArrowFunction(fn) || compiler.isFunctionExpression(fn)
          ? (expected.get(compiledSignature(fn)) ?? [])
          : [];
      functions.push({
        url: asset.url,
        sha256: asset.sha256,
        start: fn.getStart(parsed),
        end: fn.end,
        label: matches.length === 1 ? (matches[0] ?? 0) : 0,
      });
    }
  }
  // A callback duplicated across compiled assets is ambiguous even with identical names/bodies.
  const totals = new Map<number, number>();
  for (const fn of functions) if (fn.label) totals.set(fn.label, (totals.get(fn.label) ?? 0) + 1);
  for (const fn of functions) if (fn.label && totals.get(fn.label) !== 1) fn.label = 0;
  // Pinned SourceLocation::CaptureSourceLocation(Function) adds one to V8's line AND column.
  // chromium/152.0.7977.130/third_party/blink/renderer/platform/bindings/source_location.cc:187-196.
  return { assets, functions, coordinateConvention: 'one-based' };
}
export function exactCauseAsset(url: string, assets: CauseManifestEntry[]): CauseManifestEntry | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.search || parsed.hash || parsed.protocol !== 'file:') return undefined;
    return assets.find(
      (a) =>
        a.url === url && pathToFileURL(fileURLToPath(parsed)).href === a.url && digest(a.bytes) === a.sha256,
    );
  } catch {
    return undefined;
  }
}

export async function prepareCauseTrace(
  app: ElectronApplication,
  operator: Page,
  sound: Page,
  folder: string,
): Promise<CauseTraceController> {
  const controller = new CauseTraceController(
    {
      operation: (args) => app.evaluate(mainCauseOperation, args),
      contents: async (page) => {
        const handle = await app.browserWindow(page);
        try {
          return await handle.evaluate((win: Electron.BrowserWindow) => win.webContents.id);
        } finally {
          await handle.dispose();
        }
      },
      mark: (page, name) =>
        page.evaluate((name) => {
          const before = performance.now();
          const mark = performance.mark(name);
          const after = performance.now();
          return { before, after, at: mark.startTime, origin: performance.timeOrigin };
        }, name),
    },
    process.cwd(),
    operator,
    sound,
    folder,
  );
  await controller.prepare();
  return controller;
}
