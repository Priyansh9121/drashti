export type HealthMetric =
  | 'loop-lag-ms'
  | 'late-frames'
  | 'encoder-dropped-frames'
  | 'reconnects'
  | 'video-not-ready'
  | 'command-ms'
  | 'audio-stalls'
  | 'audio-wait-ms'
  | 'video-stalls'
  | 'video-wait-ms'
  | 'video-dropped-frames'
  | 'video-corrupt-frames'
  | 'long-task-ms';
export type HealthSource = 'main' | 'stream' | `output:${number}` | `renderer:${number}`;

interface MetricState {
  value: number;
  worst: number;
  crossings: number;
  bad: boolean;
  last: number;
  reportedBad: boolean;
  lastLog: number;
}

/** Bounded numeric diagnostics; no titles, words, paths or remote addresses are accepted. */
export class LiveHealth {
  private readonly metrics = new Map<string, MetricState>();
  private lastSummary = 0;

  constructor(private readonly write: (line: string) => void) {}

  sample(source: HealthSource, metric: HealthMetric, value: number, limit: number, at: number): void {
    if (!Number.isFinite(value) || value < 0 || !Number.isFinite(at)) return;
    const key = `${source}/${metric}`;
    const before = this.metrics.get(key);
    if (!before && this.metrics.size >= 256) {
      for (const [id, state] of this.metrics) if (at - state.last > 300_000) this.metrics.delete(id);
      if (this.metrics.size >= 256) return;
    }
    const bad = value > limit;
    const state: MetricState = {
      value,
      worst: Math.max(before?.worst ?? 0, value),
      crossings: (before?.crossings ?? 0) + (bad && !before?.bad ? 1 : 0),
      bad,
      last: at,
      reportedBad: before?.reportedBad ?? false,
      lastLog: before?.lastLog ?? -Infinity,
    };
    this.metrics.set(key, state);
    if (bad !== state.reportedBad && at - state.lastLog >= 10_000) {
      state.reportedBad = bad;
      state.lastLog = at;
      this.write(`Health: ${key} ${bad ? 'threshold' : 'recovered'} value=${value} limit=${limit}`);
    }
  }

  forget(source: HealthSource): void {
    for (const id of this.metrics.keys()) if (id.startsWith(`${source}/`)) this.metrics.delete(id);
  }

  summary(at: number, live: boolean): void {
    if (!live || at - this.lastSummary < 60_000) return;
    this.lastSummary = at;
    const metrics = [...this.metrics].map(([id, s]) => ({
      id,
      value: s.value,
      worst: s.worst,
      crossings: s.crossings,
    }));
    this.write(`Health: summary ${JSON.stringify(metrics)}`);
    for (const [id, s] of this.metrics) if (at - s.last > 300_000) this.metrics.delete(id);
  }
}
