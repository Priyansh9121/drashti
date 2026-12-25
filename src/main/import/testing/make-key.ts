import { makeZip, type ZipWriterEntry } from './zip-writer';

/*
 * For tests only: never imported by the app. A tiny Keynote file (alpha.28, #8), written as Keynote writes one: Index/*.iwa
 * parts in Apple's Snappy framing (here every block is literals only, which is valid Snappy), holding objects whose
 * messages use Keynote 14.5's own field numbers (deck/keynote/key-deck.ts), and the document's files under Data/. Only placeholder
 * content: no real deck is ever put in Git.
 */

// ---- protocol buffers --------------------------------------------------------------------------

/** One field: a varint, a double, a float, a string, bytes or a message (already encoded). */
export type Pb = number | boolean | { double: number } | { float: number } | string | Buffer;

function varint(n: number): Buffer {
  const out: number[] = [];
  let v = n;
  do {
    let b = v % 128;
    v = Math.floor(v / 128);
    if (v > 0) b |= 0x80;
    out.push(b);
  } while (v > 0);
  return Buffer.from(out);
}

/** A message from its fields, in the order given (a field given twice is a repeated one). */
export function pb(fields: readonly (readonly [number, Pb | undefined])[]): Buffer {
  const parts: Buffer[] = [];
  for (const [n, value] of fields) {
    if (value === undefined) continue;
    if (typeof value === 'number' || typeof value === 'boolean') {
      parts.push(varint(n * 8), varint(typeof value === 'boolean' ? Number(value) : value));
    } else if (typeof value === 'string' || Buffer.isBuffer(value)) {
      const bytes = typeof value === 'string' ? Buffer.from(value, 'utf8') : value;
      parts.push(varint(n * 8 + 2), varint(bytes.length), bytes);
    } else if ('double' in value) {
      const b = Buffer.alloc(8);
      b.writeDoubleLE(value.double);
      parts.push(varint(n * 8 + 1), b);
    } else {
      const b = Buffer.alloc(4);
      b.writeFloatLE(value.float);
      parts.push(varint(n * 8 + 5), b);
    }
  }
  return Buffer.concat(parts);
}

/** A TSP.Reference (or DataReference) to an identifier. */
export const ref = (id: number): Buffer => pb([[1, id]]);

// ---- Snappy and .iwa ---------------------------------------------------------------------------

/** One raw Snappy block of literals only. */
export function snappyLiterals(data: Buffer): Buffer {
  const parts: Buffer[] = [varint(data.length)];
  for (let at = 0; at < data.length; at += 0x10000) {
    const piece = data.subarray(at, Math.min(data.length, at + 0x10000));
    const n = piece.length - 1;
    if (n < 60) parts.push(Buffer.from([n << 2]));
    else if (n < 0x100) parts.push(Buffer.from([60 << 2, n]));
    else parts.push(Buffer.from([61 << 2, n & 0xff, n >> 8]));
    parts.push(piece);
  }
  return Buffer.concat(parts);
}

/** An .iwa part in Apple's framing: a 0 byte, a 3-byte length, a Snappy block; chunks of at most 64 KiB. */
export function iwaPart(bytes: Buffer): Buffer {
  const chunks: Buffer[] = [];
  for (let at = 0; at < bytes.length || at === 0; at += 0x10000) {
    const block = snappyLiterals(bytes.subarray(at, Math.min(bytes.length, at + 0x10000)));
    chunks.push(Buffer.from([0, block.length & 0xff, (block.length >> 8) & 0xff, block.length >> 16]), block);
    if (bytes.length === 0) break;
  }
  return Buffer.concat(chunks);
}

export interface KeyObject {
  id: number;
  type: number;
  message: Buffer;
}

/** Objects as an .iwa's uncompressed bytes: each a TSP.ArchiveInfo then its message. */
export function iwaObjectBytes(objects: readonly KeyObject[]): Buffer {
  return Buffer.concat(
    objects.flatMap((o) => {
      const info = pb([
        [1, o.id],
        [
          2,
          pb([
            [1, o.type],
            [3, o.message.length],
          ]),
        ],
      ]);
      return [varint(info.length), info, o.message];
    }),
  );
}

// ---- a deck ------------------------------------------------------------------------------------

export interface KeyMovieSpec {
  /** A file under Data/ (its name as Keynote keeps it, "<name>-<id>.<ext>"). */
  file: string;
  audio?: boolean;
  /** Top left and size, in the slide's points. */
  x: number;
  y: number;
  w: number;
  h: number;
  autoPlay?: boolean;
  /** TSD.MovieArchive.MovieLoopOption: 0 none, 1 repeat, 2 back and forth. */
  loop?: 0 | 1 | 2;
  volume?: number;
  /** Seconds. */
  start?: number;
  end?: number;
  acrossSlides?: boolean;
  poster?: string;
  /** Inside a group placed here (its children's places are the group's own). */
  inGroupAt?: { x: number; y: number };
}

export interface KeyBuildSpec {
  /** The slide's movie it builds (its index in `movies`), or another object of the slide. */
  movie?: number;
  /** The slide's plain object it builds (its index in `shapes`). */
  shape?: number;
  /** By Bullet: the build's chunks, each waiting for a click (1 when left out). */
  chunks?: number;
  /** KN.AnimationAttributesArchive's animation_type ("BuildIn", "BuildOut", "Action") and effect. */
  type: string;
  effect: string;
  /** Starts by itself after the build before (After or With), else at a click. */
  automatic?: boolean;
  delay?: number;
  duration?: number;
}

export interface KeySlideSpec {
  skipped?: boolean;
  notes?: string;
  transition?: { effect: string; duration: number; direction?: number; automatic?: boolean; delay?: number };
  movies?: KeyMovieSpec[];
  /** Plain objects (shapes with text) on the slide, after its movies. */
  shapes?: number;
  builds?: KeyBuildSpec[];
  /** Keynote 6's chunks as their own objects (the slide's field 43), rather than kept in the slide (field 3). */
  chunkObjects?: boolean;
}

export interface KeySpec {
  width?: number;
  height?: number;
  slides: KeySlideSpec[];
  loop?: boolean;
  /** A self-playing show, moving on after this many seconds. */
  selfPlaying?: number;
  /** A self-playing show's build delay, in seconds (Keynote's own is 2). */
  buildDelay?: number;
  /** Document › Audio › Soundtrack: its files (under Data/), Play Once (0), Loop (1) or Off (2), its volume. */
  soundtrack?: { files: string[]; mode: 0 | 1 | 2; volume?: number };
  /** The slide tree as its root's children rather than its list. */
  rootChildren?: boolean;
  /** Files under Data/: by name, their bytes (placeholders). */
  data?: Record<string, Buffer>;
  /** More zip entries, as they are (a hostile part, a missing one). */
  extra?: ZipWriterEntry[];
}

const geometry = (x: number, y: number, w: number, h: number) =>
  pb([
    [
      1,
      pb([
        [
          1,
          pb([
            [1, { float: x }],
            [2, { float: y }],
          ]),
        ],
        [
          2,
          pb([
            [1, { float: w }],
            [2, { float: h }],
          ]),
        ],
      ]),
    ],
  ]);

/** A .key file (a zip) of placeholder content as `spec` says. */
export function makeTestKey(spec: KeySpec): Buffer {
  let next = 1000;
  const id = () => next++;
  const doc: KeyObject[] = [];
  const slideParts: ZipWriterEntry[] = [];
  const files = new Map<string, number>();
  const fileId = (name: string) => {
    const known = files.get(name);
    if (known !== undefined) return known;
    const made = 9000 + files.size;
    files.set(name, made);
    return made;
  };
  const nodes: number[] = [];
  for (const [index, slide] of spec.slides.entries()) {
    const slideId = id();
    const objects: KeyObject[] = [];
    const drawables: number[] = [];
    const movieIds: number[] = [];
    for (const movie of slide.movies ?? []) {
      const movieId = id();
      movieIds.push(movieId);
      objects.push({
        id: movieId,
        type: 3007,
        message: pb([
          [1, geometry(movie.x, movie.y, movie.w, movie.h)],
          [3, movie.start === undefined ? undefined : { float: movie.start }],
          [4, movie.end === undefined ? undefined : { float: movie.end }],
          [7, movie.volume === undefined ? undefined : { float: movie.volume }],
          [8, movie.autoPlay],
          [9, movie.audio],
          [14, ref(fileId(movie.file))],
          [15, movie.poster === undefined ? undefined : ref(fileId(movie.poster))],
          [24, movie.loop],
          [28, movie.acrossSlides],
        ]),
      });
      if (movie.inGroupAt) {
        const groupId = id();
        objects.push({
          id: groupId,
          type: 3008,
          message: pb([
            [1, geometry(movie.inGroupAt.x, movie.inGroupAt.y, 10, 10)],
            [2, ref(movieId)],
          ]),
        });
        drawables.push(groupId);
      } else drawables.push(movieId);
    }
    const shapeIds: number[] = [];
    for (let s = 0; s < (slide.shapes ?? 0); s++) {
      const shapeId = id();
      shapeIds.push(shapeId);
      objects.push({ id: shapeId, type: 2011, message: pb([[1, geometry(100 + s * 300, 100, 200, 100)]]) });
      drawables.push(shapeId);
    }
    const buildIds: number[] = [];
    const chunks: Buffer[] = [];
    for (const build of slide.builds ?? []) {
      const buildId = id();
      buildIds.push(buildId);
      const target =
        build.shape !== undefined
          ? (shapeIds[build.shape] ?? id())
          : build.movie === undefined
            ? id()
            : (movieIds[build.movie] ?? id());
      const count = build.chunks ?? 1;
      objects.push({
        id: buildId,
        type: 8,
        message: pb([
          [1, ref(target)],
          [2, count > 1 ? 'kKNBuildDeliveryByBullet' : 'kKNBuildDeliveryByObject'],
          [
            4,
            pb([
              [
                18,
                pb([
                  [1, build.type],
                  [2, build.effect],
                  [3, { double: build.duration ?? 1 }],
                ]),
              ],
            ]),
          ],
        ]),
      });
      for (let c = 0; c < count; c++)
        chunks.push(
          pb([
            [1, ref(buildId)],
            [2, c],
            [3, { double: build.delay ?? 0 }],
            [4, { double: build.duration ?? 1 }],
            [5, c === 0 && build.automatic === true],
          ]),
        );
    }
    const chunkFields: [number, Pb][] = [];
    for (const chunk of chunks) {
      if (slide.chunkObjects) {
        const chunkId = id();
        objects.push({ id: chunkId, type: 39, message: chunk });
        chunkFields.push([43, ref(chunkId)]);
      } else chunkFields.push([3, chunk]);
    }
    let noteRef: number | undefined;
    if (slide.notes !== undefined) {
      const storage = id();
      const note = id();
      objects.push({
        id: storage,
        type: 2001,
        message: pb([
          [1, 4],
          [3, slide.notes],
        ]),
      });
      objects.push({ id: note, type: 15, message: pb([[1, ref(storage)]]) });
      noteRef = note;
    }
    const t = slide.transition;
    const transition = pb([
      [
        2,
        t
          ? pb([
              [
                8,
                pb([
                  [1, 'Transition'],
                  [2, t.effect],
                  [3, { double: t.duration }],
                  [4, t.direction],
                  [5, { double: t.delay ?? 0 }],
                  [6, t.automatic === true],
                ]),
              ],
            ])
          : pb([[8, pb([[1, 'Transition']])]]),
      ],
    ]);
    objects.unshift({
      id: slideId,
      type: 5,
      message: pb([
        [1, ref(1)],
        ...buildIds.map((b): [number, Pb] => [2, ref(b)]),
        ...chunkFields,
        [4, transition],
        ...drawables.map((d): [number, Pb] => [7, ref(d)]),
        [19, true],
        [27, noteRef === undefined ? undefined : ref(noteRef)],
        ...drawables.map((d): [number, Pb] => [42, ref(d)]),
      ]),
    });
    slideParts.push({ name: `Index/Slide-${String(index + 1)}.iwa`, data: iwaPart(iwaObjectBytes(objects)) });
    const node = id();
    doc.push({
      id: node,
      type: 4,
      message: pb([
        [2, ref(slideId)],
        [4, slide.skipped === true],
        [6, (slide.builds?.length ?? 0) > 0],
        [7, t !== undefined],
      ]),
    });
    nodes.push(node);
  }
  const showId = id();
  const trackId = id();
  const tree = spec.rootChildren
    ? (() => {
        const root = id();
        doc.push({
          id: root,
          type: 4,
          message: pb([...nodes.map((n): [number, Pb] => [1, ref(n)]), [4, false]]),
        });
        return pb([[1, ref(root)]]);
      })()
    : pb(nodes.map((n): [number, Pb] => [2, ref(n)]));
  const track = spec.soundtrack;
  if (track)
    doc.push({
      id: trackId,
      type: 21,
      message: pb([
        [1, { double: track.volume ?? 1 }],
        [2, track.mode],
        ...track.files.map((f): [number, Pb] => [3, ref(fileId(f))]),
      ]),
    });
  doc.unshift(
    { id: 1, type: 1, message: pb([[2, ref(showId)]]) },
    {
      id: showId,
      type: 2,
      message: pb([
        [3, tree],
        [
          4,
          pb([
            [1, { float: spec.width ?? 1920 }],
            [2, { float: spec.height ?? 1080 }],
          ]),
        ],
        [8, spec.loop],
        [9, spec.selfPlaying === undefined ? undefined : 1],
        [10, spec.selfPlaying === undefined ? undefined : { double: spec.selfPlaying }],
        [11, spec.buildDelay === undefined ? undefined : { double: spec.buildDelay }],
        [17, track ? ref(trackId) : undefined],
      ]),
    },
  );
  const metadata = iwaObjectBytes([
    {
      id: 2,
      type: 11006,
      message: pb([
        [1, next],
        ...[...files].map(([name, dataId]): [number, Pb] => [
          4,
          pb([
            [1, dataId],
            [2, Buffer.alloc(20)],
            [3, name.replace(/-\d+(\.[^.]+)$/u, '$1')],
            [4, name],
          ]),
        ]),
      ]),
    },
  ]);
  return makeZip([
    { name: 'Index/Document.iwa', data: iwaPart(iwaObjectBytes(doc)) },
    ...slideParts,
    { name: 'Index/Metadata.iwa', data: iwaPart(metadata) },
    ...Object.entries(spec.data ?? {}).map(([name, data]) => ({ name: `Data/${name}`, data })),
    ...(spec.extra ?? []),
  ]);
}
