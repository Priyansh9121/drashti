import { tidyNotes } from '../../../../shared/slides/pictures';
import type { PptxDeck, PptxSlide } from '../../pictures/pictures';
import { readZipEntries } from '../../files/zip';
import {
  type IwaObject,
  IwaError,
  iwaBytes,
  iwaObjects,
  MAX_IWA_BYTES,
  type Proto,
  protoBool,
  protoMessage,
  protoMessages,
  protoNumber,
  protoReal,
  protoRef,
  protoRefs,
  protoString,
  readProto,
} from './iwa';
import type { PptxGroup, PptxMedia, PptxTransition } from '../powerpoint/pptx-deck';
import { keynoteTransition } from './key-transition';
import type { DeckShow } from '../powerpoint/show-setup';

/*
 * A Keynote file read by Drashti itself (alpha.28, #8; the owner: Keynote never opens at import, and "the Keynote
 * soundtrack must not be lost"). Its slides come in as Quick Look's pictures (./quicklook.ts); this reads what a picture
 * cannot carry, from the document's own objects (./iwa.ts): the slides in the show's order and which are skipped, each
 * slide's presenter notes, transition, builds (as click groups) and videos and sounds, the document's soundtrack
 * (Document › Audio › Soundtrack: Play Once or Loop) and the show's own settings (Loop slideshow, self-playing). The
 * result has a .pptx's shape (`PptxDeck`), so the import puts the videos, sounds and notes on the slides as it does a
 * PowerPoint deck's.
 *
 * Field numbers are Keynote 14.5's own (its binaries' descriptors: KNArchives.proto, TSDArchives.proto, TSWPArchives
 * .proto, TSPArchiveMessages.proto); type numbers are Apple's registry as the files carry it (1 KN.DocumentArchive, 3007
 * TSD.MovieArchive, 3008 TSD.GroupArchive, 11006 TSP.PackageMetadata). Objects are reached from the document through
 * the fields that name them, so a type number is needed only to tell a video from a picture among a slide's objects.
 */

/** Apple's registry numbers this reader needs. */
const TYPE = {
  document: 1,
  movie: 3007,
  group: 3008,
  packageMetadata: 11006,
} as const;

/** At most this much of the document read uncompressed, all its parts together. */
const MAX_DOCUMENT_BYTES = 512 * 1024 * 1024;
/** Slides, drawables and builds beyond these are left unread (a hostile file). */
const MAX_SLIDES = 10_000;
const MAX_DRAWABLES = 5_000;
const MAX_GROUP_DEPTH = 16;
/**
 * At most this many things read from one document, all kinds together (the names of its slides, builds, chunks, videos,
 * groups' objects, songs and files, and KiB of notes): far more than any deck holds (400 slides with three builds each
 * come to under 5,000). A document that holds more is a hostile file, read no further: it comes in as its pictures
 * (alpha.28 security review: the reading is one synchronous run in the import worker, which Cancel cannot stop).
 */
const MAX_READ_ITEMS = 200_000;
/** At most this much of a slide's notes is read: the notes keep 4,000 characters (tidyNotes). */
const MAX_NOTES_BYTES = 32 * 1024;
/** At most this many of the soundtrack's songs (joined into one sound, ./key-soundtrack.ts). */
const MAX_SOUNDTRACK_SONGS = 50;

/** One chunk of a slide's builds, in the order they play (alpha.28, #8: ./key-builds.ts draws each click). */
export interface KeyBuildChunk {
  /** Its build's object. */
  build: number;
  /** The object it brings in or takes away; null for an action (Start Movie and the like). */
  drawable: number | null;
  /** It takes its object away (a Build Out). */
  out: boolean;
  /** Keynote's effect (`apple:dissolve` …). */
  effect: string;
  /** The step it plays in: 0 with the slide, then one per click. */
  step: number;
  /** When it starts in its step, and how long it runs (ms). */
  delayMs: number;
  durationMs: number;
  /** One of several chunks of one build (By Bullet and the like). */
  bullets: boolean;
}

/** A slide's builds, with the slide's own objects' identifiers, for copies of the file (./key-builds.ts). */
export interface KeySlideBuilds {
  node: number;
  slide: number;
  chunks: KeyBuildChunk[];
}

/** A slide's show, as Drashti runs it (./show-setup.ts), and the soundtrack's files. */
export interface KeyDeck extends PptxDeck {
  /** Loop slideshow; self-playing decks move on by themselves (their slides' `advanceMs`). */
  show: DeckShow;
  /**
   * The document's soundtrack, when it plays: its files in the order Keynote plays them (parts of the zip), whether
   * it loops, and its volume. Its first file is also on the first shown slide's media, playing across every slide.
   */
  soundtrack: { parts: string[]; loop: boolean; volume: number } | null;
  /** Each slide's node, in the slides' order (a copy of the file skips slides by them). */
  nodes: number[];
  /** Each slide's builds, in the slides' order; null for a slide with none. */
  builds: (KeySlideBuilds | null)[];
}

/** A deck read from a Keynote file (it has its show and soundtrack), not a .pptx. */
export function isKeyDeck(deck: PptxDeck): deck is KeyDeck {
  return 'show' in deck && 'soundtrack' in deck;
}

/** A zip part's name for one of the document's files (Data/…), or null when its name could leave the folder. */
function dataPart(name: string | undefined): string | null {
  if (!name || name.length > 255 || /[/\\\0]/u.test(name) || name === '.' || name === '..') return null;
  return `Data/${name}`;
}

/** Keynote's paragraph and line marks (and a carriage return), and the marks its text keeps that are not words. */
const NEW_LINE = new Set([0x0b, 0x0c, 0x0d, 0x2028, 0x2029]);
const LEFT_OUT = new Set([0x7f, 0xfffc, 0xfffd]);

/** Keynote's own text: its paragraph and line marks as new lines, its attachment and other control marks left out. */
function plainText(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (NEW_LINE.has(code)) out += '\n';
    else if (code === 0x09) out += ' ';
    else if (!((code < 0x20 && code !== 0x0a) || LEFT_OUT.has(code))) out += ch;
  }
  return out;
}

/** A message with no fields, for an object that is not there. */
const NONE: Proto = new Map();

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1);
const ms = (seconds: number | undefined) =>
  seconds !== undefined && Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : 0;

class Document {
  private readonly objects = new Map<number, IwaObject>();
  private readonly parsed = new Map<number, Proto>();
  readonly files = new Map<number, string>();
  /** Each build's kind, once read (buildKind). */
  readonly kinds = new Map<number, { type: string; effect: string }>();
  /** What has been read so far, against MAX_READ_ITEMS. */
  private items = 0;

  constructor(parts: ReadonlyMap<string, Buffer>) {
    let total = 0;
    for (const [name, part] of parts) {
      const bytes = iwaBytes(part, Math.min(MAX_IWA_BYTES, MAX_DOCUMENT_BYTES - total));
      total += bytes.length;
      for (const object of iwaObjects(bytes)) {
        this.objects.set(object.id, object);
        if (object.type === TYPE.packageMetadata && name === 'Index/Metadata.iwa') this.readFiles(object);
      }
    }
  }

  /** `count` more things read: past MAX_READ_ITEMS, the document is read no further. */
  spend(count: number): void {
    this.items += count;
    if (this.items > MAX_READ_ITEMS) throw new KeyReadError('it names more than a Keynote deck holds');
  }

  /** A repeated reference field's identifiers, each counted as read before any is. */
  refs(m: Proto, n: number): number[] {
    this.spend(m.get(n)?.length ?? 0);
    return protoRefs(m, n);
  }

  /** A repeated message field's messages, each counted as read before any is. */
  messages(m: Proto, n: number): Proto[] {
    this.spend(m.get(n)?.length ?? 0);
    return protoMessages(m, n);
  }

  private readFiles(object: IwaObject): void {
    for (const info of this.messages(readProto(object.message), 4)) {
      const id = protoNumber(info, 1);
      const part = dataPart(protoString(info, 4) ?? protoString(info, 3));
      if (id !== undefined && part) this.files.set(id, part);
    }
  }

  /** An object's message by its identifier (once read, kept). */
  get(id: number | undefined): Proto | undefined {
    if (id === undefined) return undefined;
    const known = this.parsed.get(id);
    if (known) return known;
    const object = this.objects.get(id);
    if (!object) return undefined;
    const message = readProto(object.message);
    this.parsed.set(id, message);
    return message;
  }

  typeOf(id: number): number | undefined {
    return this.objects.get(id)?.type;
  }

  /** The document's root: the object of type KN.DocumentArchive. */
  root(): Proto | undefined {
    const doc = this.objects.get(1);
    if (doc?.type === TYPE.document) return this.get(1);
    for (const object of this.objects.values()) if (object.type === TYPE.document) return this.get(object.id);
    return undefined;
  }

  /** A data reference's file in the zip (Data/…), or null. */
  file(m: Proto, n: number): string | null {
    const id = protoRef(m, n);
    return id === undefined ? null : (this.files.get(id) ?? null);
  }
}

/** The slide nodes in the show's order: the slide tree's list, or its root's children depth first. */
function slideNodes(doc: Document, show: Proto): { id: number; node: Proto }[] {
  const tree = protoMessage(show, 3);
  if (!tree) return [];
  const listed = doc.refs(tree, 2);
  const out: { id: number; node: Proto }[] = [];
  if (listed.length > 0) {
    // Each slide once: a show names each of its slides once.
    for (const id of [...new Set(listed)].slice(0, MAX_SLIDES)) {
      const node = doc.get(id);
      if (node) out.push({ id, node });
    }
    return out;
  }
  const seen = new Set<number>();
  const walk = (ids: number[], depth: number) => {
    for (const id of ids) {
      if (out.length >= MAX_SLIDES || seen.has(id) || depth > MAX_SLIDES) return;
      seen.add(id);
      const node = doc.get(id);
      if (!node) continue;
      if (protoRef(node, 2) !== undefined) out.push({ id, node });
      walk(doc.refs(node, 1), depth + 1);
    }
  };
  const root = doc.get(protoRef(tree, 1));
  if (root) walk(doc.refs(root, 1), 0);
  return out;
}

/** A slide's presenter notes: its note's text. */
function notesOf(doc: Document, slide: Proto): string {
  const note = doc.get(protoRef(slide, 27));
  const storage = note ? doc.get(protoRef(note, 1)) : undefined;
  if (!storage) return '';
  // Its first MAX_NOTES_BYTES only, counted as read by the KiB (a hostile file's notes may run to 64 MB a slide).
  const runs = storage.get(3) ?? [];
  doc.spend(runs.length);
  const pieces: Buffer[] = [];
  let left = MAX_NOTES_BYTES;
  for (const run of runs) {
    if (left <= 0) break;
    if (run.wire !== 2) continue;
    const piece = run.bytes.subarray(0, left);
    pieces.push(piece);
    left -= piece.length;
  }
  const bytes = Buffer.concat(pieces);
  doc.spend(Math.ceil(bytes.length / 1024));
  return tidyNotes(plainText(bytes.toString('utf8')));
}

/** The animation attributes of a transition or a build: Keynote 6's own, or the older fields beside them. */
function animation(attributes: Proto, own: number): Proto {
  return protoMessage(attributes, own) ?? attributes;
}

/** A slide's own transition (Keynote keeps it on the slide it leaves), and its "after N s" when it moves on by itself. */
function transitionOf(slide: Proto, selfPlaying: number | null): PptxTransition | null {
  const attributes = protoMessage(protoMessage(slide, 4) ?? NONE, 2);
  const a = attributes ? animation(attributes, 8) : undefined;
  const effect = a ? (protoString(a, 2) ?? '') : '';
  const durationMs = a ? ms(protoReal(a, 3)) : 0;
  const automatic = a ? protoBool(a, 6) === true : false;
  const delayMs = a ? ms(protoReal(a, 5)) : 0;
  const advanceMs = automatic ? delayMs : selfPlaying;
  const named = keynoteTransition(effect, a ? protoNumber(a, 4) : undefined, durationMs);
  if (!named && advanceMs === null) return null;
  return {
    name: named?.name ?? '',
    durationMs: named ? durationMs : 0,
    sound: null,
    advanceMs,
    ...(named?.native ? { native: named.native } : {}),
  };
}

interface Chunk {
  build: number;
  automatic: boolean;
  delayMs: number;
  durationMs: number;
}

/** A slide's builds in the order they play: its chunks (Keynote 6's objects, or the older list kept in the slide). */
function chunksOf(doc: Document, slide: Proto): Chunk[] {
  const inline = doc.messages(slide, 3);
  const chunks = inline.length > 0 ? inline : doc.refs(slide, 43).flatMap((id) => doc.get(id) ?? []);
  return chunks.flatMap((c) => {
    const build = protoRef(c, 1);
    return build === undefined
      ? []
      : [
          {
            build,
            automatic: protoBool(c, 5) === true,
            delayMs: ms(protoReal(c, 3)),
            // Start Movie/Audio is instantaneous; Keynote still stores its default animation duration.
            durationMs: startsPlaying(doc, build) ? 0 : ms(protoReal(c, 4)),
          },
        ];
  });
}

/** A self-playing show plays each build that waits for a click by itself, its build delay after the one before. */
function playedBy(chunks: Chunk[], buildDelayMs: number | null): Chunk[] {
  return buildDelayMs === null
    ? chunks
    : chunks.map((c) => (c.automatic ? c : { ...c, automatic: true, delayMs: c.delayMs + buildDelayMs }));
}

/**
 * Keynote keeps a transition on the slide it leaves, and Drashti a deck's slide's on the slide it brings in: each shown
 * slide comes in by the one before it shown (a skipped slide's never plays), the first by the last's only in a Loop
 * slideshow. Each keeps its own "after N s".
 */
function comingIn(slides: PptxSlide[], loop: boolean): void {
  const leaving = slides.map((s) => s.deck?.transition ?? null);
  const shown = slides.flatMap((s, i) => (s.hidden ? [] : [i]));
  slides.forEach((slide, i) => {
    if (!slide.deck) return;
    const before = shown.filter((j) => j < i).pop() ?? (loop ? shown[shown.length - 1] : undefined);
    const way = before === undefined ? null : leaving[before];
    const advanceMs = leaving[i]?.advanceMs ?? null;
    const named = way !== null && way !== undefined && way.name !== '';
    slide.deck.transition =
      named || advanceMs !== null
        ? {
            name: named ? way.name : '',
            durationMs: named ? way.durationMs : 0,
            sound: null,
            advanceMs,
            ...(named && way.native ? { native: way.native } : {}),
          }
        : null;
  });
}

/** The click groups of a slide's builds, and the group each build is first in. */
function groupsOf(chunks: readonly Chunk[]): { groups: PptxGroup[]; groupOf: Map<number, number> } {
  const groups: PptxGroup[] = [];
  const groupOf = new Map<number, number>();
  for (const chunk of chunks) {
    let group = groups[groups.length - 1];
    if (!group || !chunk.automatic) {
      group = {
        byClick: !chunk.automatic,
        lengthMs: 0,
        mediaOnly: false,
        repeatsMs: null,
        untilClickMs: null,
      };
      groups.push(group);
    }
    group.lengthMs += chunk.delayMs + chunk.durationMs;
    if (!groupOf.has(chunk.build)) groupOf.set(chunk.build, groups.length - 1);
  }
  return { groups, groupOf };
}

/**
 * A slide's builds chunk by chunk: the object each brings in or takes away, and the step it plays in and when (as
 * `groupsOf` counts them: a chunk that waits for a click starts a step; one that follows by itself starts after the
 * chunk before it ends, plus its delay).
 */
function buildsOf(
  doc: Document,
  node: number,
  slide: number,
  chunks: readonly Chunk[],
): KeySlideBuilds | null {
  if (chunks.length === 0) return null;
  const counts = new Map<number, number>();
  for (const chunk of chunks) counts.set(chunk.build, (counts.get(chunk.build) ?? 0) + 1);
  let step = 0;
  let at = 0;
  const played = chunks.slice(0, MAX_DRAWABLES).map((chunk): KeyBuildChunk => {
    if (!chunk.automatic) {
      step++;
      at = 0;
    }
    const kind = buildKind(doc, chunk.build);
    const away = /out/iu.test(kind.type);
    // Keynote 16 saves a movie's start (on click or by itself) as a Build In named Start Movie: it plays, never hides.
    const plays = /^apple:(?:movie|audio)-/u.test(kind.effect);
    const brings = !plays && (away || /in$/iu.test(kind.type));
    const delayMs = at + chunk.delayMs;
    at = delayMs + chunk.durationMs;
    return {
      build: chunk.build,
      drawable: brings ? (protoRef(doc.get(chunk.build) ?? NONE, 1) ?? null) : null,
      out: away,
      effect: kind.effect,
      step,
      delayMs,
      durationMs: chunk.durationMs,
      bullets: (counts.get(chunk.build) ?? 0) > 1,
    };
  });
  return { node, slide, chunks: played };
}

/** A build's kind (BuildIn, BuildOut, Action) and effect (`apple:dissolve`, `apple:movie-start` …). */
function buildKind(doc: Document, buildId: number): { type: string; effect: string } {
  const known = doc.kinds.get(buildId);
  if (known) return known;
  const build = doc.get(buildId);
  const attributes = build ? protoMessage(build, 4) : undefined;
  let kind = { type: '', effect: '' };
  if (attributes) {
    const a = animation(attributes, 18);
    kind = {
      type: protoString(a, 1) ?? protoString(attributes, 1) ?? '',
      effect: protoString(a, 2) ?? protoString(attributes, 2) ?? '',
    };
  }
  doc.kinds.set(buildId, kind);
  return kind;
}

/** A build that takes its object away. */
const buildsOut = (doc: Document, buildId: number) => /out/iu.test(buildKind(doc, buildId).type);
/** An action that starts a video or a sound (Keynote's Start Movie). */
const startsPlaying = (doc: Document, buildId: number) =>
  /^apple:(?:movie|audio)-start$/u.test(buildKind(doc, buildId).effect);

interface Placed {
  id: number;
  movie: Proto;
  x: number;
  y: number;
}

/** A slide's videos and sounds, inside its groups too, each with where its group puts it. */
function moviesOf(doc: Document, slide: Proto): Placed[] {
  const out: Placed[] = [];
  const order = doc.refs(slide, 42);
  const ids = order.length > 0 ? order : doc.refs(slide, 7);
  // Each object once: a slide (or a group) names each of its objects once.
  const seen = new Set<number>();
  const walk = (list: readonly number[], dx: number, dy: number, depth: number) => {
    for (const id of list) {
      if (seen.size >= MAX_DRAWABLES || depth > MAX_GROUP_DEPTH) return;
      if (seen.has(id)) continue;
      seen.add(id);
      const type = doc.typeOf(id);
      if (type === TYPE.movie) {
        const movie = doc.get(id);
        if (movie) out.push({ id, movie, x: dx, y: dy });
      } else if (type === TYPE.group) {
        const group = doc.get(id);
        const at = geometry(group);
        if (group) walk(doc.refs(group, 2), dx + at.x, dy + at.y, depth + 1);
      }
    }
  };
  walk(ids, 0, 0, 0);
  return out;
}

/** A drawable's place and size (TSD.GeometryArchive: its frame's top left corner, in the slide's points). */
function geometry(drawable: Proto | undefined): { x: number; y: number; w: number; h: number } {
  const g = drawable ? protoMessage(protoMessage(drawable, 1) ?? NONE, 1) : undefined;
  const at = g ? protoMessage(g, 1) : undefined;
  const size = g ? protoMessage(g, 2) : undefined;
  const num = (m: Proto | undefined, n: number) => {
    const v = m ? protoReal(m, n) : undefined;
    return v !== undefined && Number.isFinite(v) ? v : 0;
  };
  return { x: num(at, 1), y: num(at, 2), w: num(size, 1), h: num(size, 2) };
}

/** The name a sound goes by on LIVE's line: its file's own name, without its extension. */
function nameOf(part: string): string {
  const file = part.slice(part.lastIndexOf('/') + 1);
  // Keynote names its copy "<name>-<data id>.<ext>".
  return file.replace(/\.[A-Za-z0-9]{1,8}$/u, '').replace(/-\d+$/u, '');
}

function mediaOf(
  doc: Document,
  placed: Placed,
  size: { w: number; h: number },
  groupOf: ReadonlyMap<number, number>,
  /** The slide's builds by the object each works on. */
  builds: ReadonlyMap<number, readonly { id: number; target: number }[]>,
  startOffsets: ReadonlyMap<number, number>,
): PptxMedia | null {
  const { movie } = placed;
  const part = doc.file(movie, 14) ?? doc.file(movie, 22);
  if (!part) return null;
  const audio = protoBool(movie, 9) === true;
  const at = geometry(movie);
  const loopOption = protoNumber(movie, 24) ?? protoNumber(movie, 6) ?? 0;
  const startMs = ms(protoReal(movie, 3));
  const endAtMs = ms(protoReal(movie, 4));
  const volume = protoReal(movie, 7);
  const mine = builds.get(placed.id) ?? [];
  const enter = mine.find((b) => !buildsOut(doc, b.id) && !startsPlaying(doc, b.id));
  const exit = mine.find((b) => buildsOut(doc, b.id));
  const play = mine.find((b) => startsPlaying(doc, b.id));
  const enterGroup = enter ? (groupOf.get(enter.id) ?? null) : null;
  const exitGroup = exit ? (groupOf.get(exit.id) ?? null) : null;
  const playGroup = play ? (groupOf.get(play.id) ?? null) : null;
  const startBuild = playGroup !== null ? play : enter;
  const offsetMs = startBuild ? (startOffsets.get(startBuild.id) ?? 0) : 0;
  const poster = audio ? null : doc.file(movie, 15);
  return {
    kind: audio ? 'audio' : 'video',
    shapeId: String(placed.id),
    name: nameOf(part),
    part,
    link: null,
    box: {
      x: size.w > 0 ? (placed.x + at.x) / size.w : 0,
      y: size.h > 0 ? (placed.y + at.y) / size.h : 0,
      w: size.w > 0 ? at.w / size.w : 0,
      h: size.h > 0 ? at.h / size.h : 0,
    },
    poster,
    trim:
      startMs > 0 || endAtMs > startMs
        ? { startMs, endMs: 0, ...(endAtMs > startMs ? { endAtMs } : {}) }
        : null,
    fadeInMs: 0,
    fadeOutMs: 0,
    volume: volume === undefined ? 1 : clamp01(volume),
    muted: false,
    loop: loopOption > 0,
    // Its Start Movie action, else Keynote's "Start: Automatically" as it appears (with its slide, or its build in);
    // otherwise it waits to be played (its own play button, the time bar's Play).
    start:
      playGroup !== null
        ? { group: playGroup, offsetMs }
        : protoBool(movie, 8) === true
          ? { group: enterGroup ?? -1, offsetMs }
          : { clicked: true },
    acrossSlides: audio && protoBool(movie, 28) === true ? 999 : null,
    hideWhenStopped: false,
    enterGroup,
    exitGroup,
  };
}

/** The document's soundtrack when it plays (Play Once or Loop; Off plays nothing). */
function soundtrackOf(doc: Document, show: Proto): KeyDeck['soundtrack'] {
  const track = doc.get(protoRef(show, 17));
  if (!track) return null;
  const mode = protoNumber(track, 2) ?? 0;
  if (mode !== 0 && mode !== 1) return null;
  const songs = track.get(3) ?? [];
  doc.spend(songs.length);
  const parts = songs
    .flatMap((v) => {
      if (v.wire !== 2) return [];
      const id = protoNumber(readProto(v.bytes), 1);
      const part = id === undefined ? undefined : doc.files.get(id);
      return part ? [part] : [];
    })
    .slice(0, MAX_SOUNDTRACK_SONGS);
  if (parts.length === 0) return null;
  const volume = protoReal(track, 1);
  return { parts, loop: mode === 1, volume: volume === undefined ? 1 : clamp01(volume) };
}

/** The soundtrack as a sound on the first shown slide, from its start, across every slide. */
function soundtrackMedia(track: NonNullable<KeyDeck['soundtrack']>, first: string): PptxMedia {
  return {
    kind: 'audio',
    shapeId: 'soundtrack',
    name: nameOf(first),
    part: first,
    link: null,
    box: { x: 0, y: 0, w: 0, h: 0 },
    poster: null,
    trim: null,
    fadeInMs: 0,
    fadeOutMs: 0,
    volume: track.volume,
    muted: false,
    loop: track.loop,
    start: { group: -1, offsetMs: 0 },
    acrossSlides: 999,
    hideWhenStopped: true,
    enterGroup: null,
    exitGroup: null,
  };
}

/** Thrown for a file that is not a Keynote document Drashti can read (a damaged one, or Keynote '09's XML). */
export class KeyReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KeyReadError';
  }
}

/** A .key's document parts as they are in its zip. */
export async function readKeyParts(path: string): Promise<Map<string, Buffer>> {
  return readZipEntries(
    path,
    (name) => /^Index\/[A-Za-z0-9_.-]+\.iwa$/u.test(name),
    MAX_IWA_BYTES,
    MAX_DOCUMENT_BYTES,
  );
}

/** A .key's slides, as Drashti reads them itself (see the top of this file). Throws KeyReadError. */
export function keyDeckOf(parts: ReadonlyMap<string, Buffer>): KeyDeck {
  if (!parts.has('Index/Document.iwa')) throw new KeyReadError('it has no Keynote document inside');
  let doc: Document;
  try {
    doc = new Document(parts);
  } catch (error) {
    throw new KeyReadError(error instanceof IwaError ? error.message : String(error));
  }
  const root = doc.root();
  const show = root ? doc.get(protoRef(root, 2)) : undefined;
  if (!show) throw new KeyReadError('its document has no slides');
  const sizeOf = protoMessage(show, 4);
  const size = {
    w: sizeOf ? (protoReal(sizeOf, 1) ?? 1920) : 1920,
    h: sizeOf ? (protoReal(sizeOf, 2) ?? 1080) : 1080,
  };
  const selfPlaying = protoNumber(show, 9) === 1 ? ms(protoReal(show, 10) ?? 5) : null;
  const buildDelay = protoNumber(show, 9) === 1 ? ms(protoReal(show, 11) ?? 2) : null;
  const nodes = slideNodes(doc, show);
  const slideBuilds: (KeySlideBuilds | null)[] = [];
  const slides: PptxSlide[] = nodes.map(({ id, node }) => {
    const slideId = protoRef(node, 2);
    const slide = doc.get(slideId);
    const hidden = protoBool(node, 4) === true;
    if (!slide || slideId === undefined) {
      slideBuilds.push(null);
      return { hidden, notes: '', animated: false };
    }
    const chunks = playedBy(chunksOf(doc, slide), buildDelay);
    const played = buildsOf(doc, id, slideId, chunks);
    slideBuilds.push(played);
    const { groups, groupOf } = groupsOf(chunks);
    const builds = new Map<number, { id: number; target: number }[]>();
    for (const build of doc.refs(slide, 2)) {
      const target = protoRef(doc.get(build) ?? NONE, 1);
      if (target === undefined) continue;
      const list = builds.get(target);
      if (list) list.push({ id: build, target });
      else builds.set(target, [{ id: build, target }]);
    }
    const startOffsets = new Map<number, number>();
    for (const chunk of played?.chunks ?? [])
      if (!startOffsets.has(chunk.build)) startOffsets.set(chunk.build, chunk.delayMs);
    const media = moviesOf(doc, slide).flatMap(
      (placed) => mediaOf(doc, placed, size, groupOf, builds, startOffsets) ?? [],
    );
    return {
      hidden,
      notes: notesOf(doc, slide),
      animated: chunks.length > 0,
      deck: { transition: transitionOf(slide, selfPlaying), groups, media, triggers: 0 },
    };
  });
  const loop = protoBool(show, 8) === true;
  comingIn(slides, loop);
  const soundtrack = soundtrackOf(doc, show);
  const first = slides.find((s) => !s.hidden);
  const track = soundtrack?.parts[0];
  if (soundtrack && track && first?.deck) first.deck.media.unshift(soundtrackMedia(soundtrack, track));
  return {
    size: { cx: Math.round(size.w * 12_700), cy: Math.round(size.h * 12_700) },
    slides,
    show: { loop, timings: true },
    soundtrack,
    nodes: nodes.map((n) => n.id),
    builds: slideBuilds,
  };
}

/** A .key file's slides as Drashti reads them itself. Throws KeyReadError, or the zip reader's own error. */
export async function readKeyDeck(path: string): Promise<KeyDeck> {
  return keyDeckOf(await readKeyParts(path));
}
