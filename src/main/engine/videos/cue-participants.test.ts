import { describe, expect, it } from 'vitest';
import type { NodeVideoCueReport } from '../../../shared/nodes/nodes';
import { videoCueReady } from '../../../shared/video-and-sound/video-cue';
import {
  CueAcks,
  cuePagesChanged,
  cueParticipants,
  NodeCopies,
  nodeScreenCueWord,
  type CueOutputPage,
  type CuePages,
} from './cue-participants';
import { MemoryPlaylistSource } from '../show/playlist-source';
import { ShowEngine } from '../show/show-engine';
import { makeSource, RecordingTransport } from '../show/testing';

/*
 * bh-cuemain F1 (alpha.29): a hall screen or the hall's sound player that the watchdog gave up on, or whose renderer is
 * gone, was still a page every cue waited for: a manual Go refused ("still preparing") and a playlist's crossfade never
 * armed, the hall holding the outgoing video's last frame, silent, until the watchdog's retry 2 then 10 minutes later.
 */

const page = (contentsId: number, crashed = false) => ({ contentsId, crashed });
const output = (
  contentsId: number,
  screenId: string,
  change: Partial<CueOutputPage> = {},
): CueOutputPage => ({
  ...page(contentsId),
  screenId,
  stopped: false,
  ...change,
});

/** LIVE (1), the sound player (2), hall screens Main (3), Side (4) and a Stage one (5), a paired screen, the stream's (6, 7). */
function hall(change: Partial<CuePages> = {}): CuePages {
  return {
    operator: page(1),
    sound: { ...page(2), givenUp: false },
    outputs: [output(3, 'main'), output(4, 'side'), output(5, 'stage')],
    audience: new Set(['main', 'side', 'remote', 'remote-off']),
    nodeScreens: [
      { nodeId: 'n1', screenId: 'remote', enabled: true, showing: true },
      { nodeId: 'n1', screenId: 'remote-off', enabled: false, showing: true },
      { nodeId: 'n2', screenId: 'remote-copying', enabled: true, showing: false },
    ],
    program: page(6),
    streamSound: page(7),
    ...change,
  };
}

describe('cueParticipants', () => {
  it('lists every page that shows the hall or plays its sound, in Main’s order; a Stage screen and a paired screen not shown are not', () => {
    expect(cueParticipants(hall())).toEqual([
      'picture:1',
      'sound:2',
      'picture:3',
      'picture:4',
      'node:n1:remote',
      'picture:6',
      'sound:7',
    ]);
    expect(
      cueParticipants(hall({ operator: null, sound: null, outputs: [], program: null, streamSound: null })),
    ).toEqual(['node:n1:remote']);
  });

  it('leaves out a hall screen whose renderer is gone (crashed, not loaded again)', () => {
    const ids = cueParticipants(hall({ outputs: [output(3, 'main', { crashed: true }), output(4, 'side')] }));
    expect(ids).not.toContain('picture:3');
    expect(ids).toContain('picture:4');
  });

  it('leaves out a hall screen the watchdog gave up on (Stopped), alive or not', () => {
    const ids = cueParticipants(hall({ outputs: [output(3, 'main', { stopped: true }), output(4, 'side')] }));
    expect(ids).not.toContain('picture:3');
    expect(ids).toContain('picture:4');
  });

  it('leaves out the hall’s sound player given up on, or whose renderer is gone', () => {
    expect(cueParticipants(hall({ sound: { ...page(2), givenUp: true } }))).not.toContain('sound:2');
    expect(cueParticipants(hall({ sound: { ...page(2, true), givenUp: false } }))).not.toContain('sound:2');
  });

  it('leaves out any other page whose renderer is gone: LIVE, the stream’s page and its sound page', () => {
    expect(
      cueParticipants(hall({ operator: page(1, true), program: page(6, true), streamSound: page(7, true) })),
    ).toEqual(['sound:2', 'picture:3', 'picture:4', 'node:n1:remote']);
  });
});

/** An engine whose cue waits for the pages `pages` lists, as Main's does, and Main's own handling of their words. */
function show() {
  let pages = hall({ program: null, streamSound: null, nodeScreens: [] });
  const lists = new MemoryPlaylistSource();
  lists.set('pl', [
    {
      id: 'a',
      kind: 'media',
      mediaId: 'first',
      media: 'video',
      label: 'Placeholder first',
      whenEnds: 'next',
    },
    {
      id: 'b',
      kind: 'media',
      mediaId: 'second',
      media: 'video',
      label: 'Placeholder second',
      whenEnds: 'freeze',
    },
  ]);
  const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => 10_000, lists, {
    schedule: () => () => undefined,
    mediaLength: () => 10_000,
    mediaKind: () => 'video',
    mediaMarkers: () => ({ startMs: 500, endMs: 8000, markers: [] }),
    videoCueParticipants: () => cueParticipants(pages),
  });
  const acks = new CueAcks();
  engine.dispatch({ type: 'cueVideo', mediaId: 'second', playlist: { playlistId: 'pl', itemId: 'b' } });
  const cue = () => {
    const now = engine.current.videoCue;
    if (!now) throw new Error('No cue');
    return now;
  };
  return {
    engine,
    cue,
    ready: () => videoCueReady(cue()),
    /** A page says the cue's first frame (Main's videoCueReady handler). */
    say: (participant: string, ready = true) => {
      acks.heard(cue().id, participant, ready);
      engine.reportVideoCue(cue().id, participant, ready);
    },
    /** The hall's main screen changed, then Main works the cue's pages out again (the manager's onChange, the watchdog's). */
    main: (change: Partial<CueOutputPage>) => {
      pages = {
        ...pages,
        outputs: pages.outputs.map((o) => (o.screenId === 'main' ? { ...o, ...change } : o)),
      };
      cuePagesChanged(engine, acks);
    },
    sound: (givenUp: boolean) => {
      pages = { ...pages, sound: { ...page(2), givenUp } };
      cuePagesChanged(engine, acks);
    },
    /** A page loaded again (its subscribe): its frame is gone, and it is waited for afresh. */
    loadedAgain: (contentsId: number) => {
      acks.forgetPage(contentsId);
      engine.videoCuePageJoined(`picture:${String(contentsId)}`);
      engine.videoCuePageJoined(`sound:${String(contentsId)}`);
    },
  };
}

describe('a cue and the pages Main lists for it (F1)', () => {
  it('no longer waits for a hall screen given up on: the cue is ready, and a page tried again is waited for again', () => {
    const s = show();
    expect(s.cue().required).toContain('picture:3');
    for (const p of ['picture:1', 'sound:2', 'picture:4']) s.say(p);
    expect(s.ready(), 'its main screen crashing again and again').toBe(false);
    s.main({ crashed: true });
    s.main({ stopped: true });
    expect(s.ready(), 'given up on: Go is no longer refused, the crossfade arms').toBe(true);
    // Tried again (its retry, 2 minutes on): loaded again, then drawing; waited for until it says the frame.
    s.main({ crashed: false });
    s.loadedAgain(3);
    s.main({ stopped: false });
    expect(s.cue().required).toContain('picture:3');
    expect(s.ready(), 'tried again: waited for').toBe(false);
    s.say('picture:3');
    expect(s.ready()).toBe(true);
  });

  it('no longer waits for the hall’s sound player given up on; tried again, it is waited for again', () => {
    const s = show();
    for (const p of ['picture:1', 'picture:3', 'picture:4']) s.say(p);
    expect(s.ready()).toBe(false);
    s.sound(true);
    expect(s.ready(), 'the sound player given up on').toBe(true);
    s.loadedAgain(2);
    s.sound(false);
    expect(s.ready(), 'tried again: waited for').toBe(false);
    s.say('sound:2');
    expect(s.ready()).toBe(true);
  });

  it('a hall screen listed again without loading again has its word said again: the cue never waits for a frame already said', () => {
    const s = show();
    for (const p of ['picture:1', 'sound:2', 'picture:3', 'picture:4']) s.say(p);
    expect(s.ready()).toBe(true);
    // Stopped and back by itself (a kept, not-answering page that painted again: no reload), its frame still there.
    s.main({ stopped: true });
    s.main({ stopped: false });
    expect(s.cue().required).toContain('picture:3');
    expect(s.ready(), 'its word, said before it was left out, said again').toBe(true);
  });

  it('a word said while left out counts once the page is listed again; one for another cue, or taken back, does not', () => {
    const s = show();
    for (const p of ['picture:1', 'sound:2', 'picture:4']) s.say(p);
    s.main({ stopped: true });
    // Loaded again while still Stopped (its retry): it says the frame before its first report ends Stopped.
    s.loadedAgain(3);
    s.say('picture:3');
    expect(s.cue().ready, 'not counted while left out').not.toContain('picture:3');
    s.main({ stopped: false });
    expect(s.ready(), 'counted once listed again').toBe(true);
    // Taken back (its frame failed): not said again.
    s.main({ stopped: true });
    s.say('picture:3', false);
    s.main({ stopped: false });
    expect(s.cue().ready).not.toContain('picture:3');
  });

  it('a page that went down or loaded again is not said for: its frame went with it', () => {
    const s = show();
    for (const p of ['picture:1', 'sound:2', 'picture:3', 'picture:4']) s.say(p);
    s.main({ crashed: true });
    s.loadedAgain(3);
    s.main({ crashed: false });
    expect(s.ready(), 'loaded again: waited for afresh').toBe(false);
  });
});

/*
 * bh-cuemain N2 (alpha.29, K4): a paired computer's screen was waited for as soon as it was showing, while its computer
 * still copied the cue's file. Its first frame cannot come before the whole file is there (node-app.ts waits for the
 * copy, and drops its word until then), so a playlist's crossfade into a large video never armed: every hall screen held
 * the outgoing video's last frame, silent, until that one computer had copied it, and a manual Go was refused. Q60-44
 * (the owner's answer A): the video plays on everywhere else. Its screen keeps its picture and joins at the engine's
 * clock once the file is there, as any page opened mid-video does.
 */

/** A paired screen whose computer says it is still copying the cue's file (`copying`, N2). */
const copyingScreen = { nodeId: 'n1', screenId: 'remote', enabled: true, showing: true, copying: true };

describe('a paired computer still copying the cue’s file (N2)', () => {
  it('is not waited for: its screen is not among the cue’s pages, the other paired screens are', () => {
    const ids = cueParticipants(
      hall({
        nodeScreens: [copyingScreen, { nodeId: 'n2', screenId: 'remote-off', enabled: true, showing: true }],
      }),
    );
    expect(ids).not.toContain('node:n1:remote');
    expect(ids).toContain('node:n2:remote-off');
  });

  it('holds no cue: with every page on this computer ready, the cue is ready (Go, the crossfade arms)', () => {
    const lists = new MemoryPlaylistSource();
    lists.set('pl', [
      {
        id: 'a',
        kind: 'media',
        mediaId: 'first',
        media: 'video',
        label: 'Placeholder first',
        whenEnds: 'next',
      },
      {
        id: 'b',
        kind: 'media',
        mediaId: 'large',
        media: 'video',
        label: 'Placeholder large',
        whenEnds: 'freeze',
      },
    ]);
    const pages = hall({ program: null, streamSound: null, nodeScreens: [copyingScreen] });
    const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => 10_000, lists, {
      schedule: () => () => undefined,
      mediaLength: () => 10_000,
      mediaKind: () => 'video',
      mediaMarkers: () => ({ startMs: 500, endMs: 8000, markers: [] }),
      videoCueParticipants: () => cueParticipants(pages),
    });
    engine.dispatch({ type: 'cueVideo', mediaId: 'large', playlist: { playlistId: 'pl', itemId: 'b' } });
    const cue = engine.current.videoCue;
    if (!cue) throw new Error('No cue');
    for (const p of ['picture:1', 'sound:2', 'picture:3', 'picture:4'])
      engine.reportVideoCue(cue.id, p, true);
    const now = engine.current.videoCue;
    expect(now?.required, 'the copying computer’s screen').not.toContain('node:n1:remote');
    expect(now && videoCueReady(now), 'every page here said its first frame').toBe(true);
  });
});

/** An engine whose cue waits for LIVE, the hall's sound and screens, and paired screen n1:remote, told as Main is (N2). */
function paired() {
  const copies = new NodeCopies();
  const lists = new MemoryPlaylistSource();
  lists.set('pl', [
    {
      id: 'a',
      kind: 'media',
      mediaId: 'first',
      media: 'video',
      label: 'Placeholder first',
      whenEnds: 'next',
    },
    {
      id: 'b',
      kind: 'media',
      mediaId: 'large',
      media: 'video',
      label: 'Placeholder large',
      whenEnds: 'freeze',
    },
  ]);
  let cueNow: () => string | undefined = () => undefined;
  const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => 10_000, lists, {
    schedule: () => () => undefined,
    mediaLength: () => 10_000,
    mediaKind: () => 'video',
    mediaMarkers: () => ({ startMs: 500, endMs: 8000, markers: [] }),
    videoCueParticipants: () =>
      cueParticipants(
        hall({
          program: null,
          streamSound: null,
          nodeScreens: [
            {
              nodeId: 'n1',
              screenId: 'remote',
              enabled: true,
              showing: true,
              copying: copies.copyingFor('node:n1:remote', cueNow()),
            },
          ],
        }),
      ),
  });
  cueNow = () => engine.current.videoCue?.id;
  engine.dispatch({ type: 'cueVideo', mediaId: 'large', playlist: { playlistId: 'pl', itemId: 'b' } });
  const cue = () => {
    const now = engine.current.videoCue;
    if (!now) throw new Error('No cue');
    return now;
  };
  for (const p of ['picture:1', 'sound:2', 'picture:3', 'picture:4'])
    engine.reportVideoCue(cue().id, p, true);
  return {
    cue,
    ready: () => videoCueReady(cue()),
    copies,
    /** Its computer's word on the cue, as Main's node videoCue handler hears it (index.ts). */
    node: (state: NodeVideoCueReport['state'], cueId = cue().id) => {
      nodeScreenCueWord(engine, copies, cueId, 'node:n1:remote', state);
    },
  };
}

describe('NodeCopies: a paired computer’s words on a cue, as Main hears them (N2)', () => {
  it('copying: not waited for; its first frame once the file is there lists it again, and counts', () => {
    const s = paired();
    expect(s.cue().required).toContain('node:n1:remote');
    expect(s.ready(), 'every page here ready, the paired screen not yet').toBe(false);
    s.node('copying');
    expect(s.cue().required).not.toContain('node:n1:remote');
    expect(s.ready(), 'still copying: the hall does not wait for it').toBe(true);
    s.node('ready');
    expect(s.cue().required).toContain('node:n1:remote');
    expect(s.cue().ready).toContain('node:n1:remote');
    expect(s.ready()).toBe(true);
  });

  it('its page loaded once the file is there (loading): listed again, waited for afresh', () => {
    const s = paired();
    s.node('copying');
    expect(s.ready()).toBe(true);
    s.node('loading');
    expect(s.cue().required).toContain('node:n1:remote');
    expect(s.ready(), 'waited for until it says its first frame').toBe(false);
    s.node('ready');
    expect(s.ready()).toBe(true);
  });

  it('a failure once the file is there lists it again and is the cue’s failure, as before', () => {
    const s = paired();
    s.node('copying');
    s.node('failed');
    expect(s.cue().required).toContain('node:n1:remote');
    expect(s.cue().error).toBeDefined();
  });

  it('copying said for another cue never leaves it out of this one', () => {
    const s = paired();
    s.node('copying', 'an earlier cue');
    expect(s.cue().required).toContain('node:n1:remote');
    expect(s.ready()).toBe(false);
  });

  it('a copy that lands before Go is waited for as before N2: its page loaded lists it again, Go waits for its frame', () => {
    const s = paired();
    s.node('copying');
    expect(s.ready(), 'copying: Go does not wait for it').toBe(true);
    // The file lands: that computer says its screens loaded (node-cue-copying.ts landed), before any Go.
    s.node('loading');
    expect(s.cue().required).toContain('node:n1:remote');
    expect(s.ready(), 'Go now waits for its first frame, as it always did').toBe(false);
    s.node('ready');
    expect(s.ready()).toBe(true);
    expect(s.cue().error).toBeUndefined();
  });

  it('a computer that never says copying (another build) is waited for exactly as before N2', () => {
    const s = paired();
    expect(s.cue().required).toContain('node:n1:remote');
    s.node('loading');
    expect(s.cue().required).toContain('node:n1:remote');
    expect(s.ready(), 'waited for, as before').toBe(false);
    s.node('ready');
    expect(s.ready()).toBe(true);
    expect(s.copies.copyingFor('node:n1:remote', s.cue().id)).toBe(false);
  });

  it('a word this build does not know, or none, is read as loading: listed, waited for afresh, no failure', () => {
    for (const word of ['later', undefined]) {
      const s = paired();
      s.node('copying');
      s.node(word as never);
      expect(s.cue().required, String(word)).toContain('node:n1:remote');
      expect(s.ready(), String(word)).toBe(false);
      expect(s.cue().error, String(word)).toBeUndefined();
      expect(s.copies.copyingFor('node:n1:remote', s.cue().id), String(word)).toBe(false);
    }
  });

  it('copying, then ready, then a ready taken back (U4): still counted ready (re-priming, alpha.30), listed, no failure, its copying not touched', () => {
    const s = paired();
    s.node('copying');
    s.node('ready');
    expect(s.cue().ready).toContain('node:n1:remote');
    s.node('withdrawn');
    expect(s.cue().ready, 'still counted ready: Main holds a Go for its first frame (alpha.30)').toContain(
      'node:n1:remote',
    );
    expect(s.cue().ready, 'only that ready is taken back').toEqual(
      expect.arrayContaining(['picture:1', 'sound:2', 'picture:3', 'picture:4']),
    );
    expect(s.cue().required).toContain('node:n1:remote');
    expect(s.cue().error, 'never a failure').toBeUndefined();
    expect(s.ready()).toBe(true);
    expect(s.copies.copyingFor('node:n1:remote', s.cue().id)).toBe(false);
  });

  it('copyingFor: only for the cue it was said for, and only until another word', () => {
    const copies = new NodeCopies();
    const engine = { videoCuePageJoined: () => undefined, reportVideoCue: () => ({ ok: true, actions: [] }) };
    expect(copies.copyingFor('node:n1:remote', 'cue')).toBe(false);
    copies.heard(engine as never, 'cue', 'node:n1:remote', 'copying');
    expect(copies.copyingFor('node:n1:remote', 'cue')).toBe(true);
    expect(copies.copyingFor('node:n1:remote', 'another cue')).toBe(false);
    expect(copies.copyingFor('node:n1:remote', undefined)).toBe(false);
    expect(copies.copyingFor('node:n1:other', 'cue')).toBe(false);
    copies.heard(engine as never, 'cue', 'node:n1:remote', 'ready');
    expect(copies.copyingFor('node:n1:remote', 'cue')).toBe(false);
  });
});

describe('CueAcks', () => {
  it('says again only this cue’s words for listed pages not counted ready, and lets the older cues’ go', () => {
    const acks = new CueAcks();
    acks.heard('old', 'picture:3', true);
    acks.heard('now', 'picture:4', true);
    acks.heard('now', 'sound:2', true);
    acks.heard('now', 'sound:2', false);
    expect(acks.sayAgain({ id: 'now', required: ['picture:3', 'picture:4', 'sound:2'], ready: [] })).toEqual([
      'picture:4',
    ]);
    expect(acks.sayAgain({ id: 'now', required: ['picture:4'], ready: ['picture:4'] })).toEqual([]);
    acks.forgetPage(4);
    expect(acks.sayAgain({ id: 'now', required: ['picture:4'], ready: [] })).toEqual([]);
    acks.heard('now', 'picture:4', true);
    expect(acks.sayAgain(null)).toEqual([]);
    expect(acks.sayAgain({ id: 'now', required: ['picture:4'], ready: [] }), 'no cue: all let go').toEqual(
      [],
    );
  });
});
