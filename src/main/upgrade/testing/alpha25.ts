import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../../db/base/database';
import { openDatabase } from '../../db/base/database';
import { MIGRATIONS } from '../../db/base/migrate';
import { NodeRepo } from '../../db/show/nodes';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { PresentationRepo } from '../../db/library/presentations';
import { ScreenRepo } from '../../db/show/screens';
import { seedLibrary } from '../../db/base/seed';
import { SettingsRepo } from '../../db/base/settings';
import { LookRepo } from '../../db/show/looks';
import { placeholderPresentation } from '../../db/testing/big-library';
import { hashToken } from '../../network/server/tokens';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds/lower-thirds';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip/pip';

/*
 * For tests only: what a computer running 1.0.0-alpha.25 (published 2 Dec 2026) left behind, so the release after it
 * is proven to open it, upgrade it and put it back. Real users update from alpha.25 by themselves.
 *
 * Made in code from alpha.25's own schema and writers, never from a copy of anyone's data folder:
 *  - the library at schema 94, by the migrations up to 94 (a released migration is never edited), filled by the
 *    library's writers that are the same as alpha.25's (the seed, presentations, playlists, screens, Looks, nodes,
 *    settings: unchanged since alpha.25); and, for what changed after it, rows exactly as alpha.25's writers wrote
 *    them (its announcements queue, its Announcements phones and its poster link, devices.ts and announcements.ts as
 *    alpha.25 had them);
 *  - the data folder's files as alpha.25 wrote them, field by field, including what was taken out after it (Show a
 *    Window…, Show a Stream Link…, the ticker).
 * Placeholder names and words, made-up tokens (only their hashes are kept, as Drashti keeps them) and made-up files.
 */

/** The version real users update from. */
export const ALPHA25 = '1.0.0-alpha.25';
/** Its library's schema (migration 94, words left out of captions). */
export const ALPHA25_SCHEMA = 94;
/** Its engine state's version, as live-state.json and a node's node-show.json name it. */
export const ALPHA25_ENGINE = 32;

/** The made-up tokens alpha.25 gave its devices (shown once as they paired; the library keeps their hashes). */
export const ALPHA25_TOKENS = {
  remote: 'placeholder-remote-token-aaaaaaaaaaaaaaaa',
  stage: 'placeholder-stage-token-bbbbbbbbbbbbbbbbbb',
  announcements: 'placeholder-announce-token-cccccccccccccc',
  poster: 'placeholder-poster-token-dddddddddddddddddd',
  node: 'placeholder-node-token-eeeeeeeeeeeeeeeeeeee',
} as const;

/** What the library holds, by id, for the tests to look for after the upgrade. */
export interface Alpha25Library {
  libraryId: string;
  presentations: string[];
  media: { picture: string; clip: string };
  playlist: string;
  hall: string;
  stage: string;
  look: string;
  /** The Look's stored settings for the hall, as alpha.25 kept them (the ticker among its layers). */
  hallLook: Record<string, unknown>;
  node: string;
  devices: { remote: string; stage: string; announcements: string; poster: string };
  announcements: string[];
  /** The settings alpha.25 kept, by name, as stored. */
  settings: Record<string, unknown>;
}

/** The media files the library's two media rows name, in Media (made-up bytes). */
export const ALPHA25_MEDIA_FILES = {
  picture: { path: 'a25/placeholder-picture.png', bytes: 3000, fill: 7 },
  clip: { path: 'a25/placeholder-clip.mp4', bytes: 9000, fill: 9 },
} as const;

/** Write the media files the library names, under `mediaDir`. */
export function writeAlpha25Media(mediaDir: string): void {
  for (const file of Object.values(ALPHA25_MEDIA_FILES)) {
    const at = join(mediaDir, file.path);
    mkdirSync(join(at, '..'), { recursive: true });
    writeFileSync(at, Buffer.alloc(file.bytes, file.fill));
  }
}

/** One device row as alpha.25's devices.ts wrote it (the poster link: an Announcements device with poster = 1). */
function device(
  db: Db,
  id: string,
  name: string,
  kind: string,
  token: string,
  poster: 0 | 1,
  at: string,
): void {
  db.prepare(
    'INSERT INTO network_devices (id, name, kind, token_hash, poster, paired_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, name, kind, hashToken(token), poster, at, at);
}

/**
 * A library as alpha.25 left it (schema 94), at `file`: its first start's seed (the example sabha templates, the
 * built-in themes and the placeholder presentations, as the end-to-end tests' libraries have them), three
 * presentations, a picture and a video in Media, a playlist with a header, a presentation, a video and a video input,
 * an audience and a stage group with a screen each, a Look whose hall layers still name the ticker, a paired node,
 * a Remote and a Stage phone, an Announcements phone and the poster link, three announcements, and settings that
 * name Show a Window and Show a Stream Link. The connection is closed before this returns.
 */
export function writeAlpha25Library(file: string): Alpha25Library {
  const db = openDatabase(
    file,
    MIGRATIONS.filter((m) => m.version <= ALPHA25_SCHEMA),
  );
  try {
    return db.transaction(() => fill(db))();
  } finally {
    db.close();
  }
}

function fill(db: Db): Alpha25Library {
  seedLibrary(db, { placeholders: true });
  const presentations = new PresentationRepo(db);
  const libraryId = presentations.ensureLibrary('Default');
  const ids = [1, 2, 3].map((n) => presentations.insert(placeholderPresentation(libraryId, n)));

  const media = { picture: 'a25-picture', clip: 'a25-clip' };
  const addMedia = db.prepare(
    'INSERT INTO media (id, kind, name, path, sha256, width, height) VALUES (?, ?, ?, ?, ?, 1920, 1080)',
  );
  addMedia.run(
    media.picture,
    'image',
    'Placeholder picture',
    ALPHA25_MEDIA_FILES.picture.path,
    'a'.repeat(64),
  );
  addMedia.run(media.clip, 'video', 'Placeholder clip', ALPHA25_MEDIA_FILES.clip.path, 'b'.repeat(64));

  // The computer had a video input named "Input 1" when it was added (a playlist takes only one it has).
  const playlists = new PlaylistRepo(db, (name) =>
    name === 'Input 1' ? { id: 'a25-input-1', name, device: 'Placeholder capture device', fit: 'fit' } : null,
  );
  const playlist = playlists.create('Placeholder Sunday sabha', null, false);
  if (playlist === null) throw new Error('The playlist was not made.');
  const items = playlists.addItems(playlist, null, [
    { kind: 'header', label: 'Placeholder opening' },
    { kind: 'presentation', presentationId: ids[0] ?? '' },
    { kind: 'media', mediaId: media.clip },
    { kind: 'input', name: 'Input 1' },
  ]);
  if (items.length !== 4) throw new Error('The playlist’s items were not added.');

  const screens = new ScreenRepo(db);
  const hall = screens.createGroup('Placeholder hall', 'audience');
  screens.addScreen(hall, 'Placeholder projector', null);
  const stage = screens.createGroup('Placeholder stage', 'stage');
  screens.addScreen(stage, 'Placeholder stage screen', null);

  // A Look kept as alpha.25 kept it: the hall's layers name the ticker (taken out after alpha.25), Bold, two languages.
  const looks = new LookRepo(db);
  const look = looks.create('Placeholder evening');
  const hallLook = {
    layers: ['background', 'slide', 'pip', 'messages', 'ticker'],
    languages: ['gu', 'en'],
    slides: 'designed',
    stageLayoutId: null,
    maskId: null,
    idle: 'off',
    movement: 'bold',
  };
  db.prepare('UPDATE looks SET definition = ? WHERE id = ?').run(
    JSON.stringify({ groups: { [hall]: hallLook } }),
    look,
  );

  const node = new NodeRepo(db).add({
    name: 'Placeholder node',
    tokenHash: hashToken(ALPHA25_TOKENS.node),
    address: '192.0.2.10',
    version: ALPHA25,
  }).id;

  const devices = {
    remote: 'a25-remote',
    stage: 'a25-stage',
    announcements: 'a25-sender',
    poster: 'a25-poster',
  };
  device(
    db,
    devices.remote,
    'Placeholder phone',
    'remote',
    ALPHA25_TOKENS.remote,
    0,
    '2026-11-29T09:00:00.000Z',
  );
  device(
    db,
    devices.stage,
    'Placeholder tablet',
    'stage',
    ALPHA25_TOKENS.stage,
    0,
    '2026-11-29T09:01:00.000Z',
  );
  device(
    db,
    devices.announcements,
    'Placeholder sender',
    'announcements',
    ALPHA25_TOKENS.announcements,
    0,
    '2026-11-29T09:02:00.000Z',
  );
  device(db, devices.poster, 'Poster', 'announcements', ALPHA25_TOKENS.poster, 1, '2026-11-29T09:03:00.000Z');
  // The queue as alpha.25's announcements.ts kept it: waiting, showing and ended, one from a phone removed since.
  const announcement = db.prepare(
    `INSERT INTO announcements (id, text, sent_text, from_name, minutes, device_id, device_name, status, sent_at)
     VALUES (?, ?, ?, 'Placeholder volunteer', 5, ?, ?, ?, '2026-11-29T10:00:00.000Z')`,
  );
  announcement.run(
    'a25-a1',
    'Placeholder words',
    'Placeholder words',
    devices.announcements,
    'Placeholder sender',
    'waiting',
  );
  announcement.run(
    'a25-a2',
    'Placeholder poster words',
    'Placeholder poster words',
    devices.poster,
    'Poster',
    'showing',
  );
  announcement.run(
    'a25-a3',
    'Placeholder older words',
    'Placeholder older words',
    null,
    'Placeholder gone',
    'ended',
  );

  // Settings as alpha.25 kept them (app_meta, "setting.<name>"): Simple Mode's three tools named Show a Window and
  // Show a Stream Link, a quick bar pin, MIDI pads (one still mapped to the Logo, from before Session 55), the version
  // that last started.
  const settings: Record<string, unknown> = {
    simpleFeatures: ['timers', 'show-a-window', 'show-a-stream-link'],
    operatorMode: 'pro',
    quickBar: [{ kind: 'media', mediaId: media.picture, media: 'image', label: 'Placeholder picture' }],
    midi: {
      deviceName: 'Placeholder pads',
      mappings: [
        { input: { type: 'note', channel: 0, number: 36 }, action: { kind: 'next' } },
        { input: { type: 'note', channel: 0, number: 37 }, action: { kind: 'logo' } },
      ],
    },
    showExtras: true,
    'updates.autoCheck': true,
    lastStartVersion: ALPHA25,
  };
  const kept = new SettingsRepo(db);
  for (const [name, value] of Object.entries(settings)) kept.set(name, value);

  return {
    libraryId,
    presentations: ids,
    media,
    playlist,
    hall,
    stage,
    look,
    hallLook,
    node,
    devices,
    announcements: ['a25-a1', 'a25-a2', 'a25-a3'],
    settings,
  };
}

/** The run of alpha.25 that saved live-state.json. */
export const ALPHA25_SESSION = 'a25-run-0001';

/**
 * live-state.json as alpha.25's LiveStateWriter wrote it (savedFrom, engine 32) with everything up at once: a slide from
 * the playlist, a video background, the sound, a message, the ticker (taken out after alpha.25), the stage message
 * with its size, a running timer, the lower third, the picture-in-picture box with a picture, a timer for the
 * audience. `lib` names the library's own presentation, playlist and media.
 */
export function alpha25LiveState(
  lib: Pick<Alpha25Library, 'presentations' | 'media'>,
  savedAt: Date,
): Record<string, unknown> {
  const t = savedAt.getTime();
  const look = {
    place: { x: 0.5, y: 0.5 },
    animation: 'fade-steady',
    font: 'Noto Sans',
    size: 0,
    color: '#ffffff',
    weight: 500,
    behind: 'none',
    behindColor: '#000000',
    behindOpacity: 0.72,
  };
  return {
    version: 2,
    session: ALPHA25_SESSION,
    engineVersion: ALPHA25_ENGINE,
    savedAt: savedAt.toISOString(),
    slide: {
      presentationId: lib.presentations[0],
      slideIndex: 1,
      arrangementId: null,
      shownAt: t - 20_000,
    },
    playlist: null,
    background: {
      kind: 'media',
      mediaId: lib.media.clip,
      media: 'video',
      fit: 'fill',
      loop: true,
      startedAt: t - 60_000,
    },
    blackout: false,
    wallpaper: false,
    audio: {
      id: 'a25-sound',
      title: 'Placeholder tune',
      mediaId: 'a25-tune',
      volume: 1,
      loop: false,
      startedAt: t - 30_000,
    },
    messages: [{ id: 'a25-m1', text: 'Placeholder message', look, shownAt: t - 10_000 }],
    ticker: {
      items: [{ id: 'a25-a1', text: 'Placeholder words' }],
      startedAt: t - 40_000,
      shownAt: t - 40_000,
    },
    stageMessage: 'Placeholder stage words',
    timers: [{ id: 'a25-t1', startedAt: t - 50_000, elapsedMs: 0 }],
    autoAdvance: null,
    repeat: null,
    lowerThird: {
      id: 'a25-lt',
      lines: ['Placeholder name', 'Placeholder title'],
      look: DEFAULT_LOWER_THIRD_LOOK,
      where: 'hall',
      animation: 'fade-steady',
      shownAt: t - 15_000,
    },
    pip: {
      source: { kind: 'media', mediaId: lib.media.picture, media: 'image' },
      place: DEFAULT_PIP_PLACE,
      swapped: false,
      shownAt: t - 12_000,
    },
    stageCall: { size: 'large', flash: false, shownAt: t - 9000 },
    stageRecent: ['Placeholder stage words'],
    audienceTimer: { timerId: 'a25-t1', shownAt: t - 8000 },
  };
}

/**
 * What else alpha.25 could have had up, taken out after it, as its live-state.json kept it: another app's window as
 * the background and in the picture-in-picture box (Show a Window…), or a stream link as the background (Show a
 * Stream Link…). Each goes in alpha25LiveState's place for it.
 */
export function alpha25TakenOut(savedAt: Date): {
  window: Record<string, unknown>;
  windowBox: Record<string, unknown>;
  link: Record<string, unknown>;
} {
  const t = savedAt.getTime();
  const source = { kind: 'window', sourceId: 'window:4021:0', name: 'Placeholder meeting' };
  return {
    window: { ...source, startedAt: t - 60_000 },
    windowBox: { source, place: DEFAULT_PIP_PLACE, swapped: false, shownAt: t - 12_000 },
    link: {
      kind: 'link',
      linkId: '00000000-0000-4000-8000-0000000000a5',
      name: 'Placeholder stream link',
      startedAt: t - 60_000,
    },
  };
}

/** The data folder's other files as alpha.25 wrote them: the role, the appearance, the crash journal. */
export function writeAlpha25DataFiles(userData: string): void {
  mkdirSync(userData, { recursive: true });
  writeFileSync(join(userData, 'drashti-role.json'), JSON.stringify({ role: 'main' }, null, 2));
  writeFileSync(
    join(userData, 'drashti-appearance.json'),
    JSON.stringify(
      {
        version: 1,
        choice: 'own-a25place',
        motion: 'lively',
        own: [{ id: 'own-a25place', name: 'Placeholder own', base: 'dark', accent: '#5aa2ff' }],
        seconds: { 'own-a25place': '#e0a040' },
        moving: false,
        favourites: ['sandalwood', 'own-a25place'],
      },
      null,
      2,
    ),
  );
  writeFileSync(
    join(userData, 'crash-journal.json'),
    JSON.stringify({
      version: 1,
      next: 3,
      shown: 1,
      entries: [
        { n: 1, at: '2026-11-28T10:00:00.000Z', what: 'Placeholder: the output window stopped responding' },
        { n: 2, at: '2026-11-29T10:00:00.000Z', what: 'Placeholder: the GPU process stopped' },
      ],
    }),
  );
}
