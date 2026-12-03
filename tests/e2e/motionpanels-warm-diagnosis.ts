import { readFileSync } from 'node:fs';

/*
 * SCRATCH DIAGNOSTIC ONLY (stagecam27, alpha.27 family 4; never merged). On a job's first launch the LIVE warm-up of
 * motionpanels-warm-pipelines.spec.ts:121 once ended at its 8 s cap (run 46806914201): the GPU process submitted
 * little, in 0.4–2 s gaps, while the operator page answered at once, then did not answer for 4.5 s. The warm trace
 * also records toplevel, renderer.scheduler, gpu, viz, cc and devtools.timeline here, and this reads it into ONE log
 * line (WARMDIAG), so the job log names what filled those gaps without any artifact download.
 * v2 (run 47029199140 showed the GPU main thread busy in 0.5–1.4 s raster flushes): it also records the Dawn and Skia
 * GPU categories, names the work INSIDE each long flush (below its wrappers), what the GPU process's other threads did
 * meanwhile, and which JavaScript function made each canvas readback.
 */

interface CallData {
  functionName?: string;
  url?: string;
  lineNumber?: number;
  columnNumber?: number;
}

interface TraceEvent {
  name?: string;
  ph?: string;
  ts?: number;
  dur?: number;
  pid?: number;
  tid?: number;
  args?: { name?: string; desc?: string; data?: CallData };
}

const METADATA = '],"metadata":';

/** Each event of a Chrome JSON trace (one per line), read from its bytes: a big trace never becomes one string. */
function eachTraceEvent(bytes: Buffer, use: (event: TraceEvent) => void, only?: string): number {
  let unread = 0;
  let start = 0;
  while (start < bytes.length) {
    const newline = bytes.indexOf(10, start);
    const end = newline < 0 ? bytes.length : newline;
    let line = bytes.toString('utf8', start, end).trim();
    start = end + 1;
    if (!line.startsWith('{"') || line.startsWith('{"traceEvents"')) continue;
    // The last event shares its line with the end of the list: then the trace's metadata (no event), or the end.
    if (line.endsWith(METADATA)) {
      line = line.slice(0, -METADATA.length);
      start = bytes.length;
    } else if (start >= bytes.length && line.endsWith(']}')) line = line.slice(0, -2);
    if (only !== undefined && !line.includes(only)) continue;
    if (line.endsWith(',')) line = line.slice(0, -1);
    try {
      use(JSON.parse(line) as TraceEvent);
    } catch {
      unread++;
    }
  }
  return unread;
}

/** The GPU pipelines a trace made, in its order (what the spec's pipelines() read with one JSON.parse). */
export function createdPipelines(file: string): string[] {
  const made: string[] = [];
  eachTraceEvent(
    readFileSync(file),
    (event) => {
      if (event.ph === 'X' && event.name === 'createGraphicsPipeline')
        made.push(event.args?.desc ?? 'unnamed pipeline');
    },
    '"createGraphicsPipeline"',
  );
  return made;
}

interface Span {
  name: string;
  start: number;
  end: number;
  depth: number;
  /** For a FunctionCall: the function, its script's file name, line and column. */
  call?: string;
}

interface HeldTask {
  at: number;
  ms: number;
  name: string;
  held: [string, number][];
  /** The task's time inside no named span below its wrappers. */
  unnamedMs: number;
  /** For the GPU main thread: what the GPU process's other threads did during the task. */
  alongside?: Record<string, GapThread>;
  /** For a renderer: the longest JavaScript calls inside the task. */
  calls?: [string, number][];
}

interface ThreadReport {
  busyMs: number;
  longest: HeldTask[];
}

interface GapThread {
  busyMs: number;
  held: [string, number][];
}

const ms = (us: number) => Math.round(us / 100) / 10;
const short = (name: string) => (name.length > 90 ? name.slice(0, 90) : name);
/** The task and IPC wrappers around a GPU flush (run 47029199140): they hide the work inside it, so they are skipped. */
const WRAPPERS = new Set([
  'ThreadControllerImpl::RunTask',
  'GpuChannel::ExecuteDeferredRequest',
  'RendererRasterWorker',
  'RendererMainThread',
  'CommandBuffer::Flush',
  'CommandBufferStub::OnAsyncFlush',
]);
const OTHER_GPU = 'gpu:';

/** A FunctionCall's place: function, script file name (not its folder), line and column. */
function callOf(data: CallData | undefined): string | undefined {
  if (data === undefined) return undefined;
  const file = (data.url ?? '').split(/[\\/]/).at(-1) ?? '';
  // An empty function name is an anonymous function's, as an absent one is.
  const name = data.functionName ?? '';
  return `${name === '' ? '(anonymous)' : name} @ ${file || '(no url)'}:${String(data.lineNumber ?? -1)}:${String(data.columnNumber ?? -1)}`;
}
const FRAME_NAMES = [
  'FireAnimationFrame',
  'BeginMainThreadFrame',
  'ProxyMain::BeginMainFrame',
  'Scheduler::BeginFrame',
  'DisplayScheduler::DrawAndSwap',
  'SkiaOutputSurfaceImplOnGpu::SwapBuffers',
  'GraphitePipelineUse',
];

/** Spans' nesting on one thread: each one's depth below the thread's top-level tasks. */
function nest(spans: Span[]): void {
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const open: Span[] = [];
  for (const span of spans) {
    while (open.length > 0 && (open.at(-1)?.end ?? 0) <= span.start) open.pop();
    span.depth = open.length;
    open.push(span);
  }
}

/** Time a thread's top-level tasks cover inside [from, to], in µs (spans sorted by start). */
function busy(spans: Span[], from: number, to: number): number {
  let covered = 0;
  let reached = from;
  for (const span of spans) {
    if (span.depth !== 0 || span.end <= reached || span.start >= to) continue;
    covered += Math.min(span.end, to) - Math.max(span.start, reached);
    reached = Math.min(span.end, to);
  }
  return covered;
}

/** The names that held a thread inside [from, to], longest overlap first (nested work before its wrapping task). */
function heldBy(spans: Span[], from: number, to: number, count: number): [string, number][] {
  const inner = new Map<string, number>();
  const outer = new Map<string, number>();
  for (const span of spans) {
    if (span.end <= from || span.start >= to || WRAPPERS.has(span.name)) continue;
    const overlap = Math.min(span.end, to) - Math.max(span.start, from);
    const into = span.depth === 0 || span.name.includes('RunTask') ? outer : inner;
    into.set(span.name, (into.get(span.name) ?? 0) + overlap);
  }
  const names = inner.size > 0 ? inner : outer;
  return [...names.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([name, us]): [string, number] => [short(name), ms(us)]);
}

/** Time inside [from, to] that no nested span below the wrappers covers, in µs (spans sorted by start). */
function unnamed(spans: Span[], from: number, to: number): number {
  let covered = 0;
  let reached = from;
  for (const span of spans) {
    if (span.depth === 0 || WRAPPERS.has(span.name) || span.end <= reached || span.start >= to) continue;
    covered += Math.min(span.end, to) - Math.max(span.start, reached);
    reached = Math.min(span.end, to);
  }
  return to - from - covered;
}

/** The longest JavaScript calls inside [from, to] (each call's own length). */
function callsIn(spans: Span[], from: number, to: number, count: number): [string, number][] {
  return spans
    .filter((span) => span.call !== undefined && span.end > from && span.start < to)
    .sort((a, b) => b.end - b.start - (a.end - a.start))
    .slice(0, count)
    .map((span): [string, number] => [short(span.call ?? ''), ms(span.end - span.start)]);
}

export interface WarmDiagnosisContext {
  scene: string;
  launch: number;
  repeat: number;
  retry: number;
  /** Which added GPU categories getCategories() knows, and every GPU-like one it lists (read after the warm trace). */
  categories?: { known: string[]; listed: string[] };
}

/** One WARMDIAG line in the job log: the warm-up's end, each key thread's longest tasks, and what held each gap. */
export function logWarmDiagnosis(file: string, context: WarmDiagnosisContext): void {
  try {
    const bytes = readFileSync(file);
    const threads = new Map<string, string>();
    const processes = new Map<number, string>();
    eachTraceEvent(
      bytes,
      (event) => {
        if (event.ph !== 'M' || event.pid === undefined) return;
        if (event.name === 'process_name') processes.set(event.pid, event.args?.name ?? '');
        if (event.name === 'thread_name')
          threads.set(`${String(event.pid)}:${String(event.tid ?? 0)}`, event.args?.name ?? '');
      },
      '"__metadata"',
    );
    const keyOf = (pid: number, tid: number): string | null => {
      const thread = threads.get(`${String(pid)}:${String(tid)}`) ?? '';
      const owner = processes.get(pid) ?? '';
      if (owner === 'Renderer' && (thread === 'CrRendererMain' || thread === 'Compositor'))
        return `${thread}@${String(pid)}`;
      if (owner === 'GPU Process' && (thread === 'CrGpuMain' || thread === 'VizCompositorThread'))
        return thread;
      // Any other GPU-process thread (Dawn's or Skia's workers, if any): what it did during a long flush.
      if (owner === 'GPU Process') return `${OTHER_GPU}${thread || 'unnamed'}:${String(tid)}`;
      if (owner === 'Browser' && thread === 'CrBrowserMain') return thread;
      return null;
    };
    const spans = new Map<string, Span[]>();
    const opened = new Map<string, { name: string; start: number; call?: string }[]>();
    const marks: { name: string; at: number; pid: number }[] = [];
    const frames = new Map<string, number[]>();
    let first = Number.POSITIVE_INFINITY;
    let last = 0;
    let events = 0;
    const unread = eachTraceEvent(bytes, (event) => {
      const { name = '', ph = '', ts = 0, pid = 0, tid = 0 } = event;
      if (ph === 'M' || ts <= 0) return;
      events++;
      first = Math.min(first, ts);
      last = Math.max(last, ts + (event.dur ?? 0));
      if (name.startsWith('drashti-warm-up:')) marks.push({ name, at: ts, pid });
      if (FRAME_NAMES.includes(name) && ph !== 'E' && ph !== 'e') {
        const times = frames.get(name) ?? [];
        times.push(ts);
        frames.set(name, times);
      }
      const key = keyOf(pid, tid);
      if (key === null) return;
      const list = spans.get(key) ?? [];
      spans.set(key, list);
      const call = name === 'FunctionCall' ? callOf(event.args?.data) : undefined;
      if (ph === 'X') list.push({ name, start: ts, end: ts + (event.dur ?? 0), depth: 0, call });
      else if (ph === 'B') {
        const stack = opened.get(key) ?? [];
        stack.push({ name, start: ts, call });
        opened.set(key, stack);
      } else if (ph === 'E') {
        const begun = opened.get(key)?.pop();
        if (begun) list.push({ name: begun.name, start: begun.start, end: ts, depth: 0, call: begun.call });
      }
    });
    const live = marks.find((mark) => mark.name === 'drashti-warm-up:live');
    const ended = marks.find((mark) => mark.name === 'drashti-warm-up:live-end');
    const from = live?.at ?? first;
    const to = ended?.at ?? last;
    const operator = live === undefined ? '' : `@${String(live.pid)}`;
    const at = (us: number) => ms(us - first);
    const kept = [...spans.entries()].filter(([key]) => !key.includes('@') || key.endsWith(operator));
    for (const [, list] of kept) nest(list);
    const main = kept.filter(([key]) => !key.startsWith(OTHER_GPU));
    const others = kept.filter(([key]) => key.startsWith(OTHER_GPU));
    // The other GPU-process threads busy over [start, end]: each that worked at least 5% of it, busiest first.
    const othersDuring = (start: number, end: number): Record<string, GapThread> =>
      Object.fromEntries(
        others
          .map(([key, list]): [string, number, Span[]] => [key, busy(list, start, end), list])
          .filter(([, covered]) => covered >= (end - start) * 0.05)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([key, covered, list]): [string, GapThread] => [
            key.slice(OTHER_GPU.length),
            { busyMs: ms(covered), held: heldBy(list, start, end, 4) },
          ]),
      );
    const threadReport = Object.fromEntries(
      main.map(([key, list]): [string, ThreadReport] => {
        const nested = list.filter((span) => span.depth > 0);
        const longest = list
          .filter((span) => span.depth === 0 && span.end > from && span.start < to)
          .sort((a, b) => b.end - b.start - (a.end - a.start))
          .slice(0, 5)
          .map((task): HeldTask => ({
            at: at(task.start),
            ms: ms(task.end - task.start),
            name: short(task.name),
            held: heldBy(nested, task.start, task.end, 8),
            unnamedMs: ms(unnamed(list, task.start, task.end)),
            ...(key === 'CrGpuMain' ? { alongside: othersDuring(task.start, task.end) } : {}),
            ...(key.includes('@') ? { calls: callsIn(nested, task.start, task.end, 3) } : {}),
          }));
        return [key, { busyMs: ms(busy(list, from, to)), longest }];
      }),
    );
    // The GPU process's other threads over the whole warm-up: each that worked at least 50 ms, busiest first.
    const otherGpu = Object.fromEntries(
      others
        .map(([key, list]): [string, number, Span[]] => [key, busy(list, from, to), list])
        .filter(([, covered]) => covered >= 50_000)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([key, covered, list]): [string, GapThread] => [
          key.slice(OTHER_GPU.length),
          { busyMs: ms(covered), held: heldBy(list, from, to, 4) },
        ]),
    );
    // Each canvas readback on the operator page inside the warm-up, longest first, with the JavaScript call it was in.
    const readbacks = main
      .filter(([key]) => key.startsWith('CrRendererMain@'))
      .flatMap(([, list]) =>
        list
          .filter(
            (span) =>
              span.name === 'RasterImplementation::ReadbackImagePixels' && span.end > from && span.start < to,
          )
          .map((span) => {
            const caller = list
              .filter(
                (outer) => outer.call !== undefined && outer.start <= span.start && outer.end >= span.end,
              )
              .sort((a, b) => b.depth - a.depth)[0];
            return {
              at: at(span.start),
              ms: ms(span.end - span.start),
              call: caller?.call ?? '(no FunctionCall)',
            };
          }),
      )
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 6);
    const uses = (frames.get('GraphitePipelineUse') ?? [])
      .filter((ts) => ts >= from && ts <= to)
      .sort((a, b) => a - b);
    const gaps: { from: number; to: number }[] = [];
    for (let i = 1; i < uses.length; i++) {
      const before = uses[i - 1] ?? 0;
      const after = uses[i] ?? 0;
      if (after - before > 300_000) gaps.push({ from: before, to: after });
    }
    const gapReport = gaps
      .sort((a, b) => b.to - b.from - (a.to - a.from))
      .slice(0, 6)
      .map((gap) => ({
        from: at(gap.from),
        ms: ms(gap.to - gap.from),
        threads: Object.fromEntries(
          main.map(([key, list]): [string, GapThread] => [
            key,
            { busyMs: ms(busy(list, gap.from, gap.to)), held: heldBy(list, gap.from, gap.to, 4) },
          ]),
        ),
        otherGpu: othersDuring(gap.from, gap.to),
      }));
    const perHalfSecond = Object.fromEntries(
      [...frames.entries()].map(([name, times]): [string, number[]] => {
        const counts = new Array<number>(Math.max(1, Math.ceil((to - from) / 500_000))).fill(0);
        for (const ts of times) {
          const bin = Math.floor((ts - from) / 500_000);
          if (bin >= 0 && bin < counts.length) counts[bin] = (counts[bin] ?? 0) + 1;
        }
        return [name, counts];
      }),
    );
    const tail = bytes.subarray(-200_000).toString('utf8');
    const stat = (name: string) => Number(new RegExp(`"${name}":(\\d+)`).exec(tail)?.[1] ?? -1);
    const summary = {
      ...context,
      workerUptimeS: Math.round(process.uptime()),
      traceBytes: bytes.length,
      events,
      unread,
      buffer: {
        size: stat('buffer_size'),
        chunksWritten: stat('chunks_written'),
        chunksDiscarded: stat('chunks_discarded'),
        bytesOverwritten: stat('bytes_overwritten'),
      },
      marks: marks.map((mark) => ({ name: mark.name, at: at(mark.at), pid: mark.pid })),
      window: { from: at(from), to: at(to) },
      threads: threadReport,
      otherGpu,
      readbacks,
      gaps: gapReport,
      perHalfSecond,
    };
    console.log('WARMDIAG ' + JSON.stringify(summary));
  } catch (error) {
    console.log(
      'WARMDIAG ' +
        JSON.stringify({ ...context, error: error instanceof Error ? error.message : String(error) }),
    );
  }
}
