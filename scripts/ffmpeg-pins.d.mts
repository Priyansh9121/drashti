/** Shared data-only types for the existing pinned FFmpeg version and builds. */
export const FFMPEG_VERSION: string;
export const FFMPEG_BUILDS: Record<string, { url: string; sha256: string; member: string; exe: string }>;
