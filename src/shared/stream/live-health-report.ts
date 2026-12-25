export interface LiveHealthReport {
  live: boolean;
  audioStalls: number;
  audioWaitingMs: number;
  videoDropped: number;
  videoCorrupt: number;
  videoWaitingMs: number;
  videoStalls: number;
  longTaskMs: number;
}

const NUMERIC = [
  'audioStalls',
  'audioWaitingMs',
  'videoDropped',
  'videoCorrupt',
  'videoWaitingMs',
  'videoStalls',
  'longTaskMs',
] as const;
/** No text, identifiers, paths or nested values cross this diagnostic seam. */
export function parseLiveHealthReport(raw: unknown): LiveHealthReport | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).length !== NUMERIC.length + 1 || typeof r['live'] !== 'boolean') return null;
  for (const key of NUMERIC) {
    const n = r[key];
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1_000_000_000) return null;
  }
  return {
    live: r['live'],
    audioStalls: r['audioStalls'] as number,
    audioWaitingMs: r['audioWaitingMs'] as number,
    videoDropped: r['videoDropped'] as number,
    videoCorrupt: r['videoCorrupt'] as number,
    videoWaitingMs: r['videoWaitingMs'] as number,
    videoStalls: r['videoStalls'] as number,
    longTaskMs: r['longTaskMs'] as number,
  };
}

export interface VideoQualityCounters {
  dropped: number;
  corrupt: number;
}
/** Decoder counters start at zero and may reset when an element loads another file. */
export function videoQualityDelta(
  previous: VideoQualityCounters | undefined,
  current: VideoQualityCounters,
): VideoQualityCounters {
  const delta = (value: number, before: number | undefined) => {
    if (!Number.isFinite(value) || value < 0) return 0;
    const baseline = before !== undefined && Number.isFinite(before) && before >= 0 ? before : 0;
    return value >= baseline ? value - baseline : value;
  };
  return {
    dropped: delta(current.dropped, previous?.dropped),
    corrupt: delta(current.corrupt, previous?.corrupt),
  };
}
