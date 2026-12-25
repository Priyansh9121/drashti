import type { StreamCompletion } from './stream';
export function completionWords30(done: StreamCompletion): string {
  const seconds = Math.floor(Math.max(0, done.elapsedMs) / 1000);
  const duration = `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const what =
    done.kind === 'stream'
      ? 'Stream ended'
      : done.kind === 'sound'
        ? 'Sound recording saved'
        : 'Video recording saved';
  return `${what} · ${duration}${done.file ? ` · ${done.file}` : ''} · ${done.location}`;
}
