import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ScreenGroupConfig,
  ScreensSnapshot,
  ScreenState,
  SlowVideoReport,
} from '../../../../shared/screens/screens';
import type * as RenderModule from './slow-video';
import type * as NoticeModule from '../../operator/notices/slow-video-notice';

/*
 * s60-video4k3, the screens' own copies: a screen's page measures its large background (render/video/slow-video.ts), Main
 * checks it into the screens' status (output-manager.ts reportSlowVideo), and the operator window tells its notice of
 * it as of its own copies: only this computer's showing screens, and once a video however often the setup is sent.
 */

type Render = typeof RenderModule;
type Notice = typeof NoticeModule;
let render: Render;
let notice: Notice;

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('window', { drashti: { engine: { dispatch: vi.fn() } } });
  vi.stubGlobal('document', undefined);
  render = await import('./slow-video');
  notice = await import('../../operator/notices/slow-video-notice');
});
afterEach(() => {
  render.setSlowVideoTeller(null);
  vi.unstubAllGlobals();
});

const SLOW: SlowVideoReport = { mediaId: 'media-1', width: 3840, height: 2160, fps: 59.7, shown: 0.597 };

/** A setup with one screen per entry: its node (null: this computer), its state and what its page said. */
function setup(
  screens: { nodeId: string | null; state: ScreenState; slowVideo?: SlowVideoReport }[],
): ScreensSnapshot {
  const group: ScreenGroupConfig = {
    id: 'g1',
    name: 'Hall',
    role: 'audience',
    screens: screens.map((s, i) => ({
      id: `s${String(i)}`,
      groupId: 'g1',
      name: `Screen ${String(i)}`,
      displayKey: null,
      canvasWidth: 1920,
      canvasHeight: 1080,
      scaling: 'fit',
      enabled: true,
      feed: null,
      nodeId: s.nodeId,
    })),
  };
  return {
    displays: [],
    groups: [group],
    status: screens.map((s, i) => ({
      screenId: `s${String(i)}`,
      state: s.state,
      displayId: null,
      ...(s.slowVideo ? { slowVideo: s.slowVideo } : {}),
    })),
    nodes: [],
    uses: [],
  };
}

describe('the slow videos this computer’s screens say', () => {
  it('are a showing screen of this computer’s only', () => {
    expect(render.slowVideosHere(null)).toEqual([]);
    expect(render.slowVideosHere(undefined)).toEqual([]);
    expect(render.slowVideosHere(setup([{ nodeId: null, state: 'showing' }]))).toEqual([]);
    expect(render.slowVideosHere(setup([{ nodeId: null, state: 'showing', slowVideo: SLOW }]))).toEqual([
      SLOW,
    ]);
    expect(
      render.slowVideosHere(setup([{ nodeId: 'node-1', state: 'showing', slowVideo: SLOW }])),
      "a paired computer's",
    ).toEqual([]);
    expect(
      render.slowVideosHere(setup([{ nodeId: null, state: 'stopped', slowVideo: SLOW }])),
      'stopped',
    ).toEqual([]);
    const other = { ...SLOW, mediaId: 'media-2' };
    expect(
      render.slowVideosHere(
        setup([
          { nodeId: null, state: 'showing', slowVideo: SLOW },
          { nodeId: null, state: 'showing' },
          { nodeId: null, state: 'showing', slowVideo: other },
        ]),
      ),
    ).toEqual([SLOW, other]);
  });
});

describe('the operator window told of a screen’s slow video', () => {
  it('says it once a video, however often the setup is sent, as of its own copies', async () => {
    const said: string[] = [];
    const details = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        details: {
          mediaId: 'media-1',
          name: 'Sabha opening 4K',
          kind: 'video' as const,
          bytes: 1,
          libraryDurationMs: null,
          importedAt: null,
          importedFrom: null,
          inDrashti: { state: 'plays' as const },
          read: {
            container: 'WebM',
            durationMs: null,
            bitRateKbps: null,
            title: null,
            pictures: [
              {
                codec: 'vp9',
                codecName: 'VP9',
                profile: 'Profile 0',
                level: null,
                pixFmt: 'yuv420p',
                bitDepth: 8,
                chroma: '4:2:0',
                hdr: null,
                alpha: false,
                width: 3840,
                height: 2160,
                sar: null,
                dar: null,
                fps: 60,
                scan: 'progressive' as const,
                bitRateKbps: null,
                language: null,
                title: null,
              },
            ],
            sounds: [],
            captions: [],
            cover: null,
            chapters: 0,
          },
          problem: null,
        },
      }),
    );
    notice.connectSlowVideoNotice({
      details,
      decodingInfo: () => Promise.resolve({ powerEfficient: false }),
      notice: (text) => {
        said.push(text);
      },
    });
    const snapshot = setup([{ nodeId: null, state: 'showing', slowVideo: SLOW }]);
    // As screens-store.ts does at each setup it is sent (every change of any screen's status).
    for (let i = 0; i < 5; i++)
      for (const slow of render.slowVideosHere(snapshot)) render.slowVideoTeller()?.(slow);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(said).toEqual([notice.slowVideoWords('Sabha opening 4K', 0.597)]);
    expect(details).toHaveBeenCalledTimes(1);
  });
});
