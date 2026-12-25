import { describe, expect, it } from 'vitest';
import { parseLiveHealthReport, videoQualityDelta } from './live-health-report';

describe('numeric live health reports', () => {
  const report = {
    live: true,
    audioStalls: 0,
    audioWaitingMs: 0,
    videoDropped: 2,
    videoCorrupt: 0,
    videoWaitingMs: 50,
    videoStalls: 1,
    longTaskMs: 0,
  };
  it('accepts bounded measurements without a content or identity field', () => {
    expect(parseLiveHealthReport(report)).toEqual(report);
  });
  it('rejects content, unknown keys, nonfinite, negative and oversized counters', () => {
    for (const raw of [
      null,
      [],
      { ...report, title: 'private words' },
      { ...report, videoDropped: NaN },
      { ...report, videoDropped: -1 },
      { ...report, videoStalls: 1e20 },
    ])
      expect(parseLiveHealthReport(raw)).toBeNull();
  });
});

it('keeps first-interval drops and a decoder reset instead of treating them as a baseline', () => {
  expect(videoQualityDelta(undefined, { dropped: 3, corrupt: 1 })).toEqual({ dropped: 3, corrupt: 1 });
  expect(videoQualityDelta({ dropped: 3, corrupt: 1 }, { dropped: 4, corrupt: 1 })).toEqual({
    dropped: 1,
    corrupt: 0,
  });
  expect(videoQualityDelta({ dropped: 10, corrupt: 4 }, { dropped: 2, corrupt: 1 })).toEqual({
    dropped: 2,
    corrupt: 1,
  });
});

it('grants only the reviewed local renderer pages access to numeric health reports', async () => {
  const { bridgeMethodAllowed, ipcChannelAllowed } = await import('../bridge/ipc-policy');
  const { IPC } = await import('../bridge/ipc');
  for (const page of ['index', 'output', 'audio', 'stream', 'stream-sound', 'node', 'pip'] as const) {
    expect(bridgeMethodAllowed(page, 'health.report'), page).toBe(true);
    expect(ipcChannelAllowed(page, IPC.health.report), page).toBe(true);
  }
  for (const page of [
    'pdf-export',
    'lower-thirds',
    'tools',
    'slide-editor',
    'pdf',
    'sharpen',
    'display-copy',
    'gallery',
    'zoom',
    'lock',
    'access-list',
  ] as const) {
    expect(bridgeMethodAllowed(page, 'health.report'), page).toBe(false);
    expect(ipcChannelAllowed(page, IPC.health.report), page).toBe(false);
  }
});
