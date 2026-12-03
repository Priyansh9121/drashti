import { readFileSync } from 'node:fs';

/*
 * SCRATCH DIAGNOSTIC ONLY (stagecam27, alpha.27 family 4; never merged). On a job's first launch the LIVE warm-up of
 * motionpanels-warm-pipelines.spec.ts:121 once ended at its 8 s cap (run 46806914201): the GPU process submitted
 * little, in 0.4–2 s gaps, while the operator page answered at once, then did not answer for 4.5 s. The warm trace
 * also records toplevel, renderer.scheduler, gpu, viz, cc and devtools.timeline here, and this reads it into ONE log
 * line (WARMDIAG), so the job log names what filled those gaps without any artifact download.
 */

interface TraceEvent {
  name?: string;
  ph?: string;
  ts?: number;
  dur?: number;
  pid?: number;
  tid?: number;
  args?: { name?: string; desc?: string };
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
}

interface HeldTask {
  at: number;
  ms: number;
  name: string;
  held: [string, number][];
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
    if (span.end <= from || span.start >= to) continue;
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

export interface WarmDiagnosisContext {
  scene: string;
  launch: number;
  repeat: number;
  retry: number;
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
      if (owner === 'Browser' && thread === 'CrBrowserMain') return thread;
      return null;
    };
    const spans = new Map<string, Span[]>();
    const opened = new Map<string, { name: string; start: number }[]>();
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
      if (ph === 'X') list.push({ name, start: ts, end: ts + (event.dur ?? 0), depth: 0 });
      else if (ph === 'B') {
        const stack = opened.get(key) ?? [];
        stack.push({ name, start: ts });
        opened.set(key, stack);
      } else if (ph === 'E') {
        const begun = opened.get(key)?.pop();
        if (begun) list.push({ name: begun.name, start: begun.start, end: ts, depth: 0 });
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
    const threadReport = Object.fromEntries(
      kept.map(([key, list]): [string, ThreadReport] => {
        const nested = list.filter((span) => span.depth > 0);
        const longest = list
          .filter((span) => span.depth === 0 && span.end > from && span.start < to)
          .sort((a, b) => b.end - b.start - (a.end - a.start))
          .slice(0, 5)
          .map((task): HeldTask => ({
            at: at(task.start),
            ms: ms(task.end - task.start),
            name: short(task.name),
            held: heldBy(nested, task.start, task.end, 4),
          }));
        return [key, { busyMs: ms(busy(list, from, to)), longest }];
      }),
    );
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
          kept.map(([key, list]): [string, GapThread] => [
            key,
            { busyMs: ms(busy(list, gap.from, gap.to)), held: heldBy(list, gap.from, gap.to, 4) },
          ]),
        ),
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
