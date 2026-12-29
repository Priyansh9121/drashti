import { mkdir } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import type { DeckMedia, DeckSlide, DeckStep } from '../../../shared/decks/deck';
import type { ImportIssue } from '../../../shared/library/import';
import type { MediaElement, SlideElement } from '../../../shared/slides/model';
import { tidyNotes } from '../../../shared/slides/pictures';
import { cutText, plural } from '../../../shared/words/text';
import { formatBytes } from '../../../shared/words/format';
import { readInfo } from '../../convert/plan/read-info';
import { renameWhenLetGo } from '../../files/state-file';
import { nameFromFile } from '../formats/text';
import type { ParsedCue, ParsedMediaRef, ParsedPresentation } from '../work/model';
import { mediaRef } from '../work/model';
import type { PptxDeck, PptxSlide } from '../pictures/pictures';
import { isBrokenEntry, withZip, writeEntry } from '../files/zip';
import { fileNameOf, isNetworkPath, mayLookAt, pathFromReference, shareOf } from '../media/media-resolver';
import { realPlaceAsync } from '../../media/contained';
import type { BakedDeck, BakeFailure } from './keynote/bake';
import { MAX_OFFSET_MS } from './cut';
import { type Baker, movieChoice } from './plan';
import { type PptxMedia, stepOfGroup } from './powerpoint/pptx-deck';
import { type FreeBytes, removeTaken, roomFor } from './parts-room';

/*
 * A deck shown as it was, as the import writes it (Session 54, C2): one slide per shown slide, holding ONE picture
 * (its last step's last frame, so every place that draws a slide today shows it whole), each of the deck's videos
 * as a video on the slide at its box (so the time bar and the play bar apply), and beside them the slide's `deck`
 * (shared/decks/deck.ts): its steps' clips and last frames, its own transition and its sound, and its videos and sounds
 * with how the deck plays them. Every file is a media item hidden from the Media list, as a deck's pages are.
 *
 * Without the steps (no PowerPoint or Keynote to make them, the stream on air, a movie off its plan) the deck comes
 * in as pictures, as before Session 54, and its videos still come in as real videos on their slides, and a sound
 * that starts with its slide as the slide's sound. The report says plainly which, and why.
 *
 * A sound set to play across slides (Session 54: PowerPoint's Play Across Slides and "stop after N slides", Keynote's
 * soundtrack in its own PowerPoint copy) keeps how many slides it plays across: the deck's own with its steps, which
 * plays on the audio layer from its slide or its click (main/engine/videos/across-slides.ts), or, as pictures, its slide's
 * sound cue saying so.
 */

/** A deck's media file taken out of it (or found where it links to), for the import to copy into Media. */
interface Taken {
  /** Where the import finds it: a file taken out of the deck, or the path or URL the deck links to. */
  path: string;
  /** How long it plays, when FFmpeg could tell (ms). */
  durationMs: number | null;
}

/**
 * The parts of a deck, taken out into `dir` under readable names: each part once. Only with room for them all,
 * beside the 2 GB kept free, and nothing left half done when it fails (security PATH-5: ./parts-room.ts). A damaged one
 * is left out, as one the deck names and does not hold is: never the whole deck for it.
 * `fileName` is the operator's own file, which a refusal names; `deckFile` may be a copy of it.
 */
export async function takeParts(
  deckFile: string,
  wanted: ReadonlyMap<string, string>,
  dir: string,
  options: { fileName: string; freeBytes?: FreeBytes },
): Promise<Map<string, string>> {
  await mkdir(dir, { recursive: true });
  const out = new Map<string, string>();
  const used = new Set<string>();
  const written: string[] = [];
  try {
    await withZip(deckFile, async (entries, fh) => {
      const taking = entries.filter((entry) => !entry.isDirectory && wanted.has(entry.name));
      // Each part stops at the size the deck gives it, so these sizes are all it can write.
      let left = taking.reduce((sum, entry) => sum + entry.size, 0);
      for (const entry of taking) {
        const name = wanted.get(entry.name) ?? entry.name;
        // Each its own name in the folder (two videos may be called alike).
        let file = name;
        for (let n = 2; used.has(file.toLowerCase()); n++)
          file = `${basename(name, extname(name))} ${String(n)}${extname(name)}`;
        used.add(file.toLowerCase());
        // Room for this part and the rest: before the first, before a byte is written; before each after it, as
        // something else may be filling the disk meanwhile.
        roomFor(options.fileName, left, dir, options.freeBytes);
        const target = join(dir, file);
        written.push(target);
        left -= entry.size;
        try {
          await writeEntry(fh, entry, target);
        } catch (error) {
          if (!isBrokenEntry(error)) throw error;
          await removeTaken([target]);
          continue;
        }
        out.set(entry.name, target);
      }
    });
  } catch (error) {
    await removeTaken(written);
    throw error;
  }
  return out;
}

/**
 * Windows' devices (links/names.ts RESERVED): a file named one, in any case, whatever follows its first dot and with any
 * spaces before that dot, is the device and not a file (a deck's video written to "CON.mp4" goes to the console).
 */
const DEVICE = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/iu;

/** A file's name: a name, and the words after it that say which part the file is (" video 1", " poster"). */
interface Named {
  name: string;
  tail?: string;
}

/**
 * A name for a file that is safe on every disk, from a shape's name and the part's own extension. The fallback (the
 * operator's deck's name and the part's kind) is made safe and cut the same way, for a shape's name may clean to
 * nothing ("?"), and a deck's name may be long (hardening's NIT-1 on deckcap-names). Only the name is cut, leaving
 * room for its tail, so "video 1" or "poster" is never cut away (gatekeeper27 U17). The extension is kept as Drashti
 * keeps one (MEDIA_EXT_PATTERN): its letters and digits up to the first other character, at most 8, ".bin" when none.
 * A part is named as the deck's zip likes, so ".mp4:x" would be a hidden stream on Windows (hardening, deckcap-long).
 * A name that is one of Windows' devices before its first dot (DEVICE) gets "_" before it (codex win27 WIN27-1).
 */
function fileName(label: Named, part: string, fallback: Named): string {
  const ext = `.${/^[A-Za-z0-9]{1,8}/u.exec(extname(part).slice(1))?.[0] ?? 'bin'}`;
  const clean = (text: string) =>
    text
      .replace(/[\\/:*?"<>|]|\p{Cc}/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim();
  const safe = ({ name, tail = '' }: Named) => {
    const head = clean(name);
    if (head === '') return clean(tail);
    const kept = DEVICE.test(`${head}${tail}`) ? `_${head}` : head;
    return `${cutText(kept, 80 - tail.length).trimEnd()}${tail}`;
  };
  const named = safe(label) || safe(fallback);
  return named.toLowerCase().endsWith(ext.toLowerCase()) ? named : `${named}${ext}`;
}

/** Media references for the presentation, each file once. */
class MediaRefs {
  private readonly at = new Map<string, number>();

  constructor(readonly list: ParsedMediaRef[] = []) {
    for (const [index, media] of list.entries()) this.at.set(media.originalPath, index);
  }

  ref(
    path: string,
    kind: ParsedMediaRef['kind'],
    sourcePath: string,
    markers?: ParsedMediaRef['markers'],
  ): string {
    let i = this.at.get(path);
    if (i === undefined) {
      i = this.list.length;
      this.list.push({ originalPath: path, kind, sourcePath, ...(markers ? { markers } : {}) });
      this.at.set(path, i);
    }
    return mediaRef(i);
  }
  /** The index a reference made by `ref` points at. */
  indexOf(ref: string): number {
    return Number(ref.slice(ref.lastIndexOf(':') + 1));
  }
}

/** Every video and sound of the deck's shown slides, taken out of it (or found where it links to). */
/**
 * Where a deck's linked video or sound is taken from (Session 54, C review): the file it names only when that
 * really is inside the deck's own folder, or on the share that folder is on when macOS mounts it from another computer
 * (shareOf, the owner's O19 A); otherwise a file of its name beside the deck, or nothing. A deck from a phone (or
 * anywhere) never brings in a file from elsewhere on this computer by naming it.
 */
export async function followLink(link: string, deckDir: string): Promise<string> {
  const named = pathFromReference(link);
  // A link to another computer is never looked at (security PATH-3).
  if (isNetworkPath(named)) return join(deckDir, fileNameOf(link));
  const full = isAbsolute(named) ? named : resolve(deckDir, named);
  // Nor is one in a folder macOS mounts from another computer when it is opened (security PATH-4, review2 N05), unless
  // it is on the share the deck's own folder is on: that is a mount the person already opened (rmaudit SHOULD-1), and
  // every folder on it counts as opened (the owner's O19 A, the lead 17:27). A file is taken only from there; any
  // other deck's only from its own folder, as before (shareOf is the folder itself). The rule is every look's
  // (mayLookAt, U22): a Mac compares in any case, and on Windows /net is a folder on the current drive.
  const opened = shareOf(deckDir);
  if (!mayLookAt(full, [opened])) return join(deckDir, fileNameOf(link));
  const place = await realPlaceAsync(opened, full);
  return place?.inside ? place.path : join(deckDir, fileNameOf(link));
}

async function takeMedia(
  deckFile: string,
  /**
   * The operator's own file's name: a refusal for room names it (review3 S1), and a part with no name of its own is
   * named after it, never after the copy read (its stored name, keynote.pptx).
   */
  ownName: string,
  /**
   * The deck's own folder (the operator's file's, not a copy's): links are followed only inside it, or on the share it
   * is on (followLink).
   */
  deckDir: string,
  slides: readonly PptxSlide[],
  shown: readonly number[],
  dir: string,
  ffmpeg: string | null,
): Promise<{
  media: Map<string, Taken>;
  posters: Map<string, string>;
  sounds: Map<string, string>;
  /** Its videos and sounds that the file does not hold whole. */
  lost: number;
}> {
  const played = new Set<string>();
  const wanted = new Map<string, string>();
  const deckName = nameFromFile(ownName);
  for (const index of shown) {
    const deck = slides[index]?.deck;
    if (!deck) continue;
    deck.media.forEach((m, n) => {
      if (m.part && !m.file) played.add(m.part);
      if (m.part && !m.file && !wanted.has(m.part))
        wanted.set(
          m.part,
          fileName({ name: m.name }, m.part, {
            name: deckName,
            tail: ` ${m.kind === 'audio' ? 'sound' : 'video'} ${String(n + 1)}`,
          }),
        );
      if (m.poster && !wanted.has(m.poster))
        wanted.set(
          m.poster,
          fileName({ name: m.name || deckName, tail: ' poster' }, m.poster, {
            name: deckName,
            tail: ' poster',
          }),
        );
    });
    const sound = deck.transition?.sound?.part;
    if (sound) played.add(sound);
    if (sound && !wanted.has(sound))
      wanted.set(
        sound,
        fileName({ name: deckName, tail: ' transition sound' }, sound, { name: 'transition sound' }),
      );
  }
  const taken =
    wanted.size > 0
      ? await takeParts(deckFile, wanted, dir, { fileName: ownName })
      : new Map<string, string>();
  const media = new Map<string, Taken>();
  for (const index of shown)
    for (const m of slides[index]?.deck?.media ?? []) {
      const key = mediaKey(m);
      if (key === '' || media.has(key)) continue;
      const path =
        m.file ?? (m.part ? taken.get(m.part) : m.link ? await followLink(m.link, deckDir) : undefined);
      if (!path) continue;
      const info = (m.part || m.file) && ffmpeg ? await readInfo(ffmpeg, path).catch(() => null) : null;
      media.set(key, { path, durationMs: info?.durationMs ?? null });
    }
  const posters = new Map<string, string>();
  const sounds = new Map<string, string>();
  for (const [part, path] of taken) {
    if (/\.(png|jpe?g|gif|bmp|tiff?|emf|wmf)$/iu.test(part)) posters.set(part, path);
    sounds.set(part, path);
  }
  return { media, posters, sounds, lost: [...played].filter((part) => !taken.has(part)).length };
}

/** Where a deck's video or sound is found among those taken out: its own file, its part, or its link. */
const mediaKey = (m: PptxMedia): string => m.file ?? m.part ?? m.link ?? '';

/**
 * The deck's trims as points in the file: `end` is cut from the END (PowerPoint's p14:trim); a Keynote movie's
 * `endAtMs` is its end point itself.
 */
function clipOf(m: PptxMedia, durationMs: number | null): { startMs: number; endMs: number | null } | null {
  if (!m.trim) return null;
  if (m.trim.endAtMs !== undefined)
    return { startMs: m.trim.startMs, endMs: Math.max(m.trim.startMs + 1, m.trim.endAtMs) };
  const endMs =
    m.trim.endMs > 0 && durationMs !== null ? Math.max(m.trim.startMs + 1, durationMs - m.trim.endMs) : null;
  return { startMs: m.trim.startMs, endMs };
}

/** The furthest a stored box may be off its slide (deck-schema.ts): one parked past it never costs its slide's clicks. */
const near = (share: number) => Math.min(10, Math.max(-10, share));

/** A deck's own media retains the same trims, poster, fades and across-slide rules in either playback path. */
function sourceMedia(
  m: PptxMedia,
  taken: Taken,
  refs: MediaRefs,
  posters: ReadonlyMap<string, string>,
  sourcePath: string,
  start: DeckMedia['start'],
  step: (group: number) => number,
): DeckMedia {
  const clip = clipOf(m, taken.durationMs);
  const mediaId = refs.ref(
    taken.path,
    m.kind,
    m.part ? `${sourcePath}#${m.part}` : taken.path,
    clip ? { startMs: clip.startMs, endMs: clip.endMs, markers: [] } : undefined,
  );
  const poster = m.poster ? posters.get(m.poster) : undefined;
  return {
    kind: m.kind,
    mediaId,
    box: { x: near(m.box.x), y: near(m.box.y), w: near(m.box.w), h: near(m.box.h) },
    ...(poster ? { posterId: refs.ref(poster, 'image', `${sourcePath}#${m.poster ?? ''}`) } : {}),
    ...(clip ? { clip } : {}),
    loop: m.loop,
    volume: m.volume,
    ...(m.muted ? { muted: true } : {}),
    ...(m.fadeInMs > 0 ? { fadeInMs: m.fadeInMs } : {}),
    ...(m.fadeOutMs > 0 ? { fadeOutMs: m.fadeOutMs } : {}),
    start,
    ...(m.kind === 'audio' && m.acrossSlides
      ? { acrossSlides: m.acrossSlides, ...(m.name ? { name: m.name } : {}) }
      : {}),
    ...(m.hideWhenStopped ? { hideWhenStopped: true } : {}),
    ...(m.enterGroup !== null ? { enterStep: step(m.enterGroup) } : {}),
    ...(m.exitGroup !== null ? { exitStep: step(m.exitGroup) } : {}),
  };
}

const frameOf = (box: PptxMedia['box'], width: number, height: number) => ({
  x: Math.round(box.x * width),
  y: Math.round(box.y * height),
  width: Math.max(1, Math.round(box.w * width)),
  height: Math.max(1, Math.round(box.h * height)),
});

/**
 * A deck as its pictures while its animations are made (Session 56): every shown slide its picture, the page of the PDF
 * the app saved; a slide that moves marked as preparing, its picture a still step of its own until its clips are in; a
 * lead-in a still step too (./plan.ts `movieChoice`). With the deck's own index of each slide, in order.
 */
export function preparingPresentation(
  fileName: string,
  sourcePath: string,
  deck: PptxDeck,
  pictures: ReadonlyMap<number, string>,
  size: { width: number; height: number },
): { parsed: ParsedPresentation; indices: number[] } {
  const choice = movieChoice(deck.slides);
  const refs = new MediaRefs();
  const indices: number[] = [];
  const slides = [];
  for (const [index, source] of deck.slides.entries()) {
    const file = pictures.get(index);
    if (source.hidden || !file) continue;
    indices.push(index);
    const picture = refs.ref(file, 'image', `${sourcePath}#slide=${String(index + 1)}&picture`);
    const step = { clipId: picture, clipMs: 0, lastId: picture };
    const elements: SlideElement[] = [
      {
        id: 'picture',
        kind: 'image',
        frame: { x: 0, y: 0, width: size.width, height: size.height },
        mediaId: picture,
        fit: 'fit',
      },
    ];
    const deckSlide: DeckSlide | null = choice.moving.has(index)
      ? { preparing: true, steps: [step], media: [] }
      : choice.leadIns.has(index)
        ? { steps: [step], media: [] }
        : null;
    slides.push({
      label: '',
      notes: tidyNotes(source.notes),
      background: null,
      enabled: true,
      elements,
      cues: [] as ParsedCue[],
      ...(deckSlide ? { deck: deckSlide } : {}),
    });
  }
  return {
    parsed: {
      name: nameFromFile(basename(fileName)),
      ref: null,
      width: size.width,
      height: size.height,
      notes: '',
      groups: [{ name: '', color: null, slides }],
      arrangements: [],
      selectedArrangement: null,
      media: refs.list,
      issues: [],
    },
    indices,
  };
}

/** What the import makes of a deck with its steps: the presentation, with its media references and report. */
export async function bakedPresentation(
  fileName: string,
  sourcePath: string,
  baked: BakedDeck,
  work: string,
  ffmpeg: string | null,
  /** The deck's own folder: its links are followed only inside it. */
  deckDir: string,
  /**
   * The pictures of the slides that came in as their pictures, never cut (Session 56: those that do not move, and the
   * lead-ins), by the deck's own index; null when every shown slide went through the movie.
   */
  still: ReadonlyMap<number, string> | null = null,
): Promise<ParsedPresentation> {
  const { deck, plan, cuts, files } = baked;
  const width = baked.movie.width > 0 ? baked.movie.width : 1920;
  const height = baked.movie.height > 0 ? baked.movie.height : 1080;
  const shown = plan.slides.map((s) => s.index);
  /** Every shown slide, in order (those that came in as their pictures too). */
  const shownAll = deck.slides.flatMap((s, index) => (s.hidden ? [] : [index]));
  const choice = baked.choice ?? null;
  const { media, posters, sounds, lost } = await takeMedia(
    baked.deckFile,
    basename(fileName),
    deckDir,
    deck.slides,
    shown,
    join(work, 'media'),
    ffmpeg,
  );
  const refs = new MediaRefs();
  const steps = join(work, 'named');
  await mkdir(steps, { recursive: true });
  const slides = [];
  let videos = 0;
  let audios = 0;
  let clicked = 0;
  /** Sounds set to play across slides: playing on across them; only a click on one starts it (on its own slide). */
  let across = 0;
  let acrossTriggered = 0;
  let advancing = 0;
  let transitionSounds = 0;
  let trimmed = 0;
  /** The last still of the shown slide before, which the movie's next transition starts from. */
  let before: string | null = null;
  /** Slides whose steps came off their moments: each comes in as its picture (C review). */
  const off = new Set(cuts.offSlides);
  const offWords: { slide: number; offsetMs: number }[] = [];
  /** Slides that came in as their pictures, never cut (Session 56). */
  let stillSlides = 0;
  for (const [n, index] of (choice ? shownAll : shown).entries()) {
    const source = deck.slides[index];
    const at = `${sourcePath}#slide=${String(index + 1)}`;
    // Readable names for the steps' files (they show where what plays is named).
    const named = async (from: string, label: string) => {
      const to = join(steps, `${label}${extname(from)}`);
      // Windows: a virus scanner may be reading it, as it was made only now, and one refusal failed the whole deck.
      await renameWhenLetGo(from, to);
      return to;
    };
    // Nothing on it moves (Session 56): its picture, the page of the PDF; a lead-in has that picture as a still step
    // of its own, so the slide after it plays its own transition from it, as from a slide cut into steps.
    if (choice && !choice.moving.has(index)) {
      const file = still?.get(index);
      if (!file) throw new Error(`Slide ${String(n + 1)} has no picture.`);
      const picture = refs.ref(await named(file, `Slide ${String(n + 1)}`), 'image', `${at}&picture`);
      const elements: SlideElement[] = [
        { id: 'picture', kind: 'image', frame: { x: 0, y: 0, width, height }, mediaId: picture, fit: 'fit' },
      ];
      const stillStep: DeckSlide = { steps: [{ clipId: picture, clipMs: 0, lastId: picture }], media: [] };
      slides.push({
        label: '',
        notes: tidyNotes(source?.notes ?? ''),
        background: null,
        enabled: true,
        elements,
        cues: [] as ParsedCue[],
        ...(choice.leadIns.has(index) ? { deck: stillStep } : {}),
      });
      before = picture;
      stillSlides++;
      continue;
    }
    const i = plan.slides.findIndex((s) => s.index === index);
    const planned = plan.slides[i];
    if (!planned) continue;
    const d = source?.deck;
    const cut = cuts.slides[i];
    const made = files[i] ?? [];
    // A slide whose steps came off their moments comes in as its picture (C review: slide by slide, never the
    // whole deck for one slide): its last step's last still, its videos where they sit, its sound as its own.
    const isOff = off.has(i);
    const deckSteps: DeckStep[] = [];
    for (const [k, f] of made.entries()) {
      const label = `Slide ${String(n + 1)} step ${String(k)}`;
      if (isOff) {
        if (k < made.length - 1) continue;
        const last = refs.ref(await named(f.last, `Slide ${String(n + 1)}`), 'image', `${at}&last`);
        deckSteps.push({ clipId: last, clipMs: 0, lastId: last });
        continue;
      }
      const clip = refs.ref(await named(f.clip, label), 'video', `${at}&step=${String(k)}`);
      const last = refs.ref(await named(f.last, `${label} last`), 'image', `${at}&step=${String(k)}&last`);
      const hold = f.hold
        ? refs.ref(await named(f.hold.file, `${label} hold`), 'video', `${at}&step=${String(k)}&hold`)
        : null;
      deckSteps.push({
        clipId: clip,
        clipMs: f.clipMs,
        ...(k === 0 ? { transitionMs: cut?.steps[0]?.transitionMs ?? planned.transitionMs } : {}),
        lastId: last,
        ...(hold && f.hold ? { holdId: hold, holdMs: f.hold.ms } : {}),
      });
    }
    const lastStep = deckSteps[deckSteps.length - 1];
    const elements: SlideElement[] = lastStep
      ? [
          {
            id: 'picture',
            kind: 'image',
            frame: { x: 0, y: 0, width, height },
            mediaId: lastStep.lastId,
            fit: 'fit',
          },
        ]
      : [];
    const deckMedia: DeckMedia[] = [];
    const cues: ParsedCue[] = [];
    const timeline = (cut?.steps[0]?.fromMs ?? 0) + planned.transitionMs + plan.settleMs;
    for (const m of d?.media ?? []) {
      const taken = media.get(mediaKey(m));
      if (!taken) continue;
      // A sound set to play across slides (Session 54): the deck's own, with its slide or at its click, playing on
      // across its slides from the audio layer; one only a click on it starts stays on its slide.
      const isAcross = m.kind === 'audio' && m.acrossSlides !== null;
      if (isAcross && 'clicked' in m.start) acrossTriggered++;
      else if (isAcross) across++;
      let start: DeckMedia['start'];
      if ('clicked' in m.start) {
        start = { clicked: true };
        clicked++;
      } else {
        const step = stepOfGroup(d?.groups ?? [], m.start.group);
        // From the step's own start (its clip's first frame) to its group's start, then the media's own delay.
        const groupAt = timeline + (planned.groups[m.start.group]?.startMs ?? 0);
        const stepFrom = cut?.steps[step]?.fromMs ?? groupAt;
        start = { step, offsetMs: Math.max(0, Math.round(groupAt - stepFrom + m.start.offsetMs)) };
      }
      const entry = sourceMedia(m, taken, refs, posters, sourcePath, start, (group) =>
        stepOfGroup(d?.groups ?? [], group),
      );
      if (entry.clip) trimmed++;
      deckMedia.push(entry);
      const { mediaId, loop, volume } = entry;
      if (m.kind === 'video') {
        videos++;
        const element: MediaElement = {
          id: `video-${String(deckMedia.length)}`,
          sourceShapeId: m.shapeId,
          kind: 'video',
          frame: frameOf(m.box, width, height),
          mediaId,
          // PowerPoint stretches a video to its box.
          fit: 'stretch',
          ...(loop ? { loop: true } : {}),
          ...(m.muted ? { volume: 0 } : volume < 1 ? { volume } : {}),
        };
        elements.push(element);
      } else audios++;
    }
    const t = d?.transition;
    const sound = t?.sound ? sounds.get(t.sound.part) : undefined;
    if (sound) transitionSounds++;
    if (t?.advanceMs) advancing++;
    const deckSlide: DeckSlide = {
      ...(planned.transitionName
        ? {
            transition: {
              name: planned.transitionName,
              durationMs: planned.transitionMs,
              ...(sound
                ? { soundId: refs.ref(sound, 'audio', `${sourcePath}#${t?.sound?.part ?? ''}`) }
                : {}),
            },
          }
        : {}),
      ...(t?.advanceMs ? { deckAdvanceMs: t.advanceMs } : {}),
      // Its step-0 clip was made after the shown slide before it (Session 54, C review): the show plays the deck's
      // own transition only where that slide's last still is what is up.
      ...(before ? { after: before } : {}),
      steps: deckSteps,
      media: deckMedia,
    };
    before = deckSteps.at(-1)?.lastId ?? null;
    if (isOff) {
      // Its sound that starts with it, as its own sound (one a slide): one set to play across slides first, which
      // its cue says (Session 54); the rest stays out.
      const withIt = deckMedia.filter((m) => m.kind === 'audio' && 'step' in m.start && m.start.step === 0);
      const sound = withIt.find((m) => m.acrossSlides !== undefined) ?? withIt[0];
      if (sound && cues.length === 0)
        cues.push({
          kind: 'audio',
          label: sound.name ?? '',
          media: refs.indexOf(sound.mediaId),
          props: {
            volume: sound.muted ? 0 : sound.volume,
            loop: sound.loop,
            ...(sound.acrossSlides ? { acrossSlides: sound.acrossSlides } : {}),
          },
        });
      const worst = Math.max(
        0,
        ...cuts.offsets
          .filter((o) => o.slide === i && o.offsetMs !== null)
          .map((o) => Math.abs(o.offsetMs ?? 0)),
      );
      offWords.push({ slide: n + 1, offsetMs: worst });
    }
    slides.push({
      label: '',
      notes: tidyNotes(source?.notes ?? ''),
      background: null,
      enabled: true,
      elements,
      cues,
      ...(isOff ? {} : { deck: deckSlide }),
    });
  }
  const hidden = deck.slides.length - shownAll.length;
  const stepsCount = slides.reduce(
    (n, s) => n + (s.deck && s.deck.steps.length > 0 ? s.deck.steps.length - 1 : 0),
    0,
  );
  // The furthest step from its moment on the slides cut into steps (those off it came in as pictures).
  const onSlides = baked.cuts.offsets.filter((o) => o.offsetMs !== null && !off.has(o.slide));
  const worstOn = onSlides.length > 0 ? Math.max(...onSlides.map((o) => Math.abs(o.offsetMs ?? 0))) : null;
  return {
    name: nameFromFile(basename(fileName)),
    ref: null,
    width,
    height,
    notes: '',
    groups: [{ name: '', color: null, slides }],
    arrangements: [],
    selectedArrangement: null,
    media: refs.list,
    issues: [
      ...bakedIssues({
        baker: baked.baker,
        bakeMs: baked.bakeMs,
        slides: slides.length - stillSlides,
        still: stillSlides,
        clicks: stepsCount,
        worstMs: worstOn,
        offSlides: offWords,
        hidden,
        withNotes: slides.filter((s) => s.notes !== '').length,
        videos,
        audios,
        clicked,
        across,
        acrossTriggered,
        transitionSounds,
        advancing,
        trimmed,
        triggers: shownAll.reduce((n, index) => n + (deck.slides[index]?.deck?.triggers ?? 0), 0),
      }),
      ...lostMediaIssues(lost),
    ],
  };
}

// ---- the report ---------------------------------------------------------------------------------------

/**
 * Each app by its name. The tests' stand-in makes a deck's movie as PowerPoint does (its plan is PowerPoint's), and is
 * named as PowerPoint, as a real computer's report says (Session 55: the guides' pictures never show the tests' words).
 */
const APP: Record<Baker, string> = {
  powerpoint: 'PowerPoint',
  keynote: 'Keynote',
  'stand-in': 'PowerPoint',
};

/** "video", "2 videos", or '' for none: what a deck has, after "Its". */
const some = (n: number, one: string) => (n === 0 ? '' : n === 1 ? one : `${String(n)} ${one}s`);

/** "17 s", "1 min 5 s". */
export function took(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${String(s)} s` : `${String(Math.floor(s / 60))} min ${String(s % 60)} s`;
}

/** What the report says of a deck that came in with its steps. */
export function bakedIssues(d: {
  baker: Baker;
  bakeMs: number;
  slides: number;
  /** Its clicks: every step but each slide's coming in. */
  clicks: number;
  /** The furthest a step was from its moment, as measured (ms), or null when none could be seen. */
  worstMs: number | null;
  hidden: number;
  withNotes: number;
  videos: number;
  audios: number;
  /** Videos and sounds that start only when clicked on (a trigger in the deck). */
  clicked: number;
  /** Sounds set to play across slides (Session 54): playing on across them; only a click on one starts it. */
  across: number;
  acrossTriggered: number;
  transitionSounds: number;
  /** Slides that moved on by themselves in the deck. */
  advancing: number;
  trimmed: number;
  /** Effects that ran when a shape was clicked. */
  triggers: number;
  /** Slides (from 1) that came in as their pictures, a step off its moment by so much (C review). */
  offSlides?: readonly { slide: number; offsetMs: number }[];
  /** Slides with nothing that moves, which came in as their pictures straight away (Session 56). */
  still?: number;
}): ImportIssue[] {
  const info = (code: string, message: string): ImportIssue => ({
    severity: 'info',
    code,
    message,
    fix: null,
  });
  const out: ImportIssue[] = [
    info(
      'deck-animations',
      `${APP[d.baker]} made this deck’s movie with its animations in ${took(d.bakeMs)}: ${plural(d.slides, 'slide')} with ${plural(d.clicks, 'click')}. Next and Back step through the clicks as in its slide show, then on to the next slide; each slide’s own transition plays as it comes in.`,
    ),
  ];
  const still = d.still ?? 0;
  if (still > 0)
    out.push(
      info(
        'deck-still-slides',
        `${still === 1 ? '1 slide has' : `${String(still)} slides have`} nothing that moves (no animations, transition, video or sound), so ${still === 1 ? 'it came in as its picture' : 'they came in as their pictures'} straight away.`,
      ),
    );
  const offs = d.offSlides ?? [];
  if (offs.length > 0) {
    const names = offs.map((o) => String(o.slide));
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
    const furthest = Math.max(...offs.map((o) => o.offsetMs));
    out.push({
      severity: 'warning',
      code: 'deck-slides-pictures',
      message: `${offs.length === 1 ? `Slide ${list ?? ''} came in as its picture` : `Slides ${list ?? ''} came in as their pictures`}, without ${offs.length === 1 ? 'its' : 'their'} animations: a step came ${(furthest / 1000).toFixed(2)} s from its moment in the movie (more than ${(MAX_OFFSET_MS / 1000).toFixed(1)} s), so ${offs.length === 1 ? 'it' : 'they'} could not be cut exactly. Something there may move all the time (an animated picture).`,
      fix: null,
    });
  }
  if (d.worstMs !== null)
    out.push(
      info(
        'deck-steps-checked',
        `Every step was found where it should be in the movie, the furthest ${(d.worstMs / 1000).toFixed(2)} s from its moment.`,
      ),
    );
  if (d.videos + d.audios > 0)
    out.push(
      info(
        'deck-media',
        `Its ${[some(d.videos, 'video'), some(d.audios, 'sound')].filter(Boolean).join(' and ')} came in as real media, played as the deck plays ${d.videos + d.audios === 1 ? 'it' : 'them'} (when ${d.videos + d.audios === 1 ? 'it starts' : 'they start'}, ${d.trimmed > 0 ? 'trims, ' : ''}loop and volume), with the time bar under LIVE.`,
      ),
    );
  if (d.across > 0)
    out.push(
      info(
        'deck-across-slides',
        d.across === 1
          ? '1 sound set to play across slides plays on as the slides and their clicks change, as in its slide show, until its last slide; Next and Back never start it again.'
          : `${String(d.across)} sounds set to play across slides play on as the slides and their clicks change, as in its slide show, each until its last slide; Next and Back never start one again.`,
      ),
    );
  if (d.acrossTriggered > 0)
    out.push(
      info(
        'deck-across-own-slide',
        d.acrossTriggered === 1
          ? '1 sound set to play across slides starts only when clicked on: here it plays on its own slide, from Play on the time bar under LIVE.'
          : `${String(d.acrossTriggered)} sounds set to play across slides start only when clicked on: here they play on their own slides, from Play on the time bar under LIVE.`,
      ),
    );
  if (d.transitionSounds > 0)
    out.push(
      info(
        'deck-transition-sounds',
        `${plural(d.transitionSounds, 'transition sound plays', 'transition sounds play')} as its slide comes in.`,
      ),
    );
  if (d.baker === 'keynote' && d.videos > 0)
    out.push(
      info(
        'deck-keynote-trims',
        'Keynote does not tell a video’s trims: a video trimmed in Keynote plays whole here. Its start and end points can be set in Media (Markers).',
      ),
    );
  if (d.clicked > 0)
    out.push(
      info(
        'deck-clicked-media',
        `${plural(d.clicked, 'video or sound starts', 'videos or sounds start')} only when clicked on in the deck: in Drashti, start ${d.clicked === 1 ? 'it' : 'them'} with Play on the time bar under LIVE.`,
      ),
    );
  if (d.triggers > 0)
    out.push(
      info(
        'deck-triggers',
        `${plural(d.triggers, 'effect ran', 'effects ran')} only when a shape was clicked, which Next never does: ${d.triggers === 1 ? 'it is' : 'they are'} left out.`,
      ),
    );
  if (d.advancing > 0)
    out.push(
      info(
        'deck-advance',
        `${plural(d.advancing, 'slide moved on by itself', 'slides moved on by themselves')} after some seconds in the deck: in Drashti each waits for Next (a Repeat Slides playlist moves on by itself).`,
      ),
    );
  if (d.hidden > 0)
    out.push(
      info(
        'pictures-hidden',
        `${d.hidden === 1 ? '1 slide is' : `${String(d.hidden)} slides are`} hidden in the file and left out, as in its slide show.`,
      ),
    );
  out.push(
    info(
      'pictures-notes',
      d.withNotes > 0
        ? `${plural(d.withNotes, 'slide has', 'slides have')} speaker notes, kept as the slide’s notes (the stage screen shows them).`
        : 'The file has no speaker notes.',
    ),
  );
  return out;
}

/** Why a deck's movie was left out, said plainly (the report's first word on it). */
export function whyPictures(
  why: BakeFailure,
  baker: Baker,
  kept = false,
  fallback: 'pictures' | 'editable' = 'pictures',
): ImportIssue {
  const app = APP[baker];
  // The deck was imported as pictures before, and asked for again for its animations: that import stays.
  const lost =
    fallback === 'editable'
      ? 'Drashti brought in editable slides with the effects it can play. Check the deck’s clicks and transitions before going live'
      : kept
        ? 'the earlier import was kept as it was'
        : 'its slides came in as pictures, without their animations';
  const message =
    why.kind === 'on-air'
      ? why.during
        ? `The stream went on air, so Drashti stopped making this deck’s animations (that would slow the stream): ${lost}. Import it again once the stream is off air.`
        : `The stream was on air, so Drashti did not make this deck’s animations (that would slow the stream): ${lost}. Import it again once the stream is off air.`
      : why.kind === 'disk'
        ? `There is not enough free space on the drive to make this deck’s animations (it needs about ${formatBytes(why.neededBytes)} more than the 2 GB Drashti keeps free): ${lost}.`
        : why.kind === 'off-plan'
          ? `${app} made the deck’s movie, but ${
              why.cuts.lengthOff
                ? `it was ${took(why.cuts.lengths.movieMs)} long where ${took(why.cuts.lengths.plannedMs)} were planned (it did not use the deck’s timings)`
                : `steps on ${String(why.cuts.offSlides.length)} of its ${String(why.cuts.slides.length)} slides came more than ${(MAX_OFFSET_MS / 1000).toFixed(1)} s from their moments`
            }, so its clicks could not be cut exactly: ${lost}.`
          : why.kind === 'cut'
            ? `${app} made the deck’s movie, but it could not be cut into its steps${why.detail ? ` (${why.detail})` : ''}: ${lost}.`
            : why.kind === 'nothing'
              ? `This deck has nothing to show with its animations (${why.detail}).`
              : why.kind === 'cancelled'
                ? `Cancelled while its animations were being made: ${lost}.`
                : `${app} could not make the deck’s movie (${why.reason}): ${lost}.`;
  return { severity: 'warning', code: 'deck-pictures', message, fix: null };
}

/** A deck where nothing moves (Session 56): no movie made, its pictures straight away. */
/**
 * alpha.28 (the lead, 10 Dec 2026): the slides of a deck Drashti's own reading could not draw (from 1), so the whole
 * deck came in as its slides' pictures (on a Mac, by Quick Look), never by opening an app.
 */
export function ownReadingGapIssue(slides: readonly number[], onlyThose = false): ImportIssue {
  const list = slideList(slides);
  const one = slides.length === 1;
  return {
    severity: 'warning',
    code: 'deck-own-reading-gap',
    // alpha.28 (#9): only those slides came in as their pictures, the others as Drashti's own drawing.
    message: onlyThose
      ? `Drashti’s own reading could not draw${list} of this deck, so ${one ? 'it' : 'they'} came in as ${one ? 'its picture' : 'their pictures'}, without ${one ? 'its' : 'their'} animations. Check ${one ? 'that picture looks' : 'those pictures look'} right.`
      : `Drashti’s own reading could not draw${list || ' every slide'} of this deck, so it came in as its slides’ pictures, without its animations. Check its pictures look right.`,
    fix: null,
  };
}

/**
 * alpha.28 (#9, the lead, 10 Dec 2026: if Quick Look cannot draw a file, import what own reading can draw and say
 * plainly which slides it could not): the slides of a deck (from 1) left out, with no picture to stand in for them.
 */
export function slidesLeftOutIssue(slides: readonly number[]): ImportIssue {
  const one = slides.length === 1;
  return {
    severity: 'warning',
    code: 'deck-slides-left-out',
    message: `Drashti could not draw${slideList(slides)} of this deck, so ${one ? 'it was' : 'they were'} left out. To bring ${one ? 'it' : 'them'} in, save the deck as PDF in PowerPoint or Keynote and import the PDF.`,
    fix: null,
  };
}

/** " slide 4" or " slides 2, 3 and 4" (empty for none). */
function slideList(slides: readonly number[]): string {
  return slides.length === 0
    ? ''
    : slides.length === 1
      ? ` slide ${String(slides[0])}`
      : ` slides ${slides.slice(0, -1).join(', ')} and ${String(slides.at(-1))}`;
}

export function stillDeckIssue(): ImportIssue {
  return {
    severity: 'info',
    code: 'deck-still',
    message:
      'Nothing on this deck’s slides moves (no animations, transitions, videos or sounds), so it came in as its pictures straight away, with no movie made of it.',
    fix: null,
  };
}

/** The report's word on a deck's videos and sounds that the file does not hold whole. */
function lostMediaIssues(lost: number): ImportIssue[] {
  if (lost === 0) return [];
  const one = lost === 1;
  return [
    {
      severity: 'warning',
      code: 'deck-media-damaged',
      message: `${plural(lost, 'video or sound', 'videos or sounds')} of this deck ${one ? 'is' : 'are'} damaged or missing in the file, so ${one ? 'it was' : 'they were'} left out. If ${one ? 'it plays' : 'they play'} where the deck was made, save it again there and import that.`,
      fix: null,
    },
  ];
}

/** The report's word on a deck's videos and sounds, brought in beside its pictures. */
export function picturesMediaIssues(d: {
  videos: number;
  cued: number;
  left: number;
  /** Its videos and sounds that could not be put on their slides (its pictures not one a slide; C review). */
  unmatched?: number;
  /** Why: a Keynote PDF's pages in another order than its PowerPoint copy's slides (C15's review, L1). */
  outOfOrder?: boolean;
  /** Its videos and sounds that the file does not hold whole. */
  lost?: number;
  /** Sounds set to play across slides, as their slides' sounds saying so (Session 54). */
  across?: number;
  /** Slides (from 1) whose own sound goes up where one of those plays on: it takes its place (one sound a slide). */
  overMusic?: readonly number[];
}): ImportIssue[] {
  const out = lostMediaIssues(d.lost ?? 0);
  if ((d.unmatched ?? 0) > 0)
    out.push({
      severity: 'warning',
      code: 'deck-media-unmatched',
      message: `${d.unmatched === 1 ? 'Its video or sound was' : `Its ${String(d.unmatched)} videos and sounds were`} left out: its pictures could not be matched to its slides one for one (${d.outOfOrder ? 'the PDF’s pages are in a different order than its slides' : 'some pages could not be drawn, or the PDF has a different number of pages than it has slides shown'}).`,
      fix: null,
    });
  if (d.videos > 0)
    out.push({
      severity: 'info',
      code: 'deck-media',
      message:
        d.videos === 1
          ? 'Its video came in as a real video where its slide has it, with the time bar under LIVE; it starts as its slide goes up.'
          : `Its ${String(d.videos)} videos came in as real videos where the slides have them, with the time bar under LIVE; they start as their slide goes up.`,
      fix: null,
    });
  if (d.cued > 0)
    out.push({
      severity: 'info',
      code: 'deck-sounds',
      message: `${plural(d.cued, 'sound plays', 'sounds play')} as ${d.cued === 1 ? 'its' : 'their'} slide goes up.`,
      fix: null,
    });
  const across = d.across ?? 0;
  if (across > 0)
    out.push({
      severity: 'info',
      code: 'deck-across-slides',
      message:
        across === 1
          ? '1 sound set to play across slides plays on from its slide, as in its slide show, until its last slide; Next and Back never start it again.'
          : `${String(across)} sounds set to play across slides play on from their slides, as in its slide show, each until its last slide; Next and Back never start one again.`,
      fix: null,
    });
  const over = d.overMusic ?? [];
  if (over.length > 0) {
    const names = over.map(String);
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
    out.push({
      severity: 'info',
      code: 'deck-sound-over-music',
      message: `${over.length === 1 ? `The sound of slide ${list ?? ''} takes` : `The sounds of slides ${list ?? ''} take`} the place of the sound playing across slides as ${over.length === 1 ? 'that slide goes' : 'those slides go'} up: as pictures, one sound plays at a time (with the deck’s animations, both play).`,
      fix: null,
    });
  }
  if (d.left > 0)
    out.push({
      severity: 'info',
      code: 'deck-sounds-left',
      message: `${plural(d.left, 'sound', 'sounds')} that started on a click, or with a transition, ${d.left === 1 ? 'is' : 'are'} left out: they need the deck’s animations, which PowerPoint or Keynote makes.`,
      fix: null,
    });
  return out;
}

/** What needs PowerPoint or Keynote, on a computer with neither (the deck's own media came in all the same). */
export function noAppIssue(d: { media: number }): ImportIssue {
  return {
    severity: 'info',
    code: 'deck-needs-app',
    message: `${
      d.media === 1
        ? 'Its video or sound came in as media (in the Media list), with the time bar. '
        : d.media > 1
          ? `Its ${String(d.media)} videos and sounds came in as media (in the Media list), with the time bar. `
          : ''
    }Its slides as pictures, and its animations, clicks and transitions, need PowerPoint (or Keynote on a Mac): import it on a computer with one, or save it as PDF there and import the PDF here.`,
    fix: null,
  };
}

// ---- pictures, with the deck's own videos and sounds ----------------------------------------------------

/**
 * The deck's videos and sounds on the slides Drashti plays from their editable shapes (Session 57): each video in
 * place of its poster (or at its box), with its loop, volume and trims and its own start, and a transition's sound
 * as the slide's. `indices` are the source slides of the parsed ones, in order; slides with baked steps are left.
 */
export async function addNativeDeckMedia(
  parsed: ParsedPresentation,
  deck: PptxDeck,
  deckFile: string,
  sourcePath: string,
  work: string,
  ffmpeg: string | null,
  deckDir: string,
  indices: readonly number[],
): Promise<void> {
  const slides = parsed.groups.flatMap((group) => group.slides);
  const active = indices.filter((_, i) => slides[i]?.deck?.steps.length === 0);
  if (
    !active.some((index) => {
      const page = deck.slides[index]?.deck;
      return page && (page.media.length > 0 || page.transition?.sound);
    })
  )
    return;
  const { media, posters, sounds, lost } = await takeMedia(
    deckFile,
    basename(sourcePath),
    deckDir,
    deck.slides,
    active,
    work,
    ffmpeg,
  );
  parsed.issues.push(...lostMediaIssues(lost));
  const refs = new MediaRefs(parsed.media);
  for (const [n, index] of indices.entries()) {
    const slide = slides[n];
    const source = deck.slides[index]?.deck;
    if (!slide?.deck?.motion || slide.deck.steps.length > 0 || !source) continue;
    const target = slide.deck;
    const step = (group: number) => stepOfGroup(source.groups, group);
    for (const m of source.media) {
      const taken = media.get(mediaKey(m));
      if (!taken) continue;
      const start: DeckMedia['start'] =
        'clicked' in m.start
          ? { clicked: true }
          : { step: step(m.start.group), offsetMs: Math.round(m.start.offsetMs) };
      const entry = sourceMedia(m, taken, refs, posters, sourcePath, start, step);
      target.media.push(entry);
      if (m.kind !== 'video') continue;
      const poster = slide.elements.find((el) => el.kind === 'image' && el.sourceShapeId === m.shapeId);
      const video: MediaElement = {
        id: poster?.id ?? `deck-video-${target.media.length}`,
        sourceShapeId: m.shapeId,
        ...(poster?.sourceGroupIds ? { sourceGroupIds: poster.sourceGroupIds } : {}),
        kind: 'video',
        frame: poster?.frame ?? frameOf(m.box, parsed.width, parsed.height),
        fit: 'stretch',
        mediaId: entry.mediaId,
        ...(entry.loop ? { loop: true } : {}),
        ...(entry.muted ? { volume: 0 } : entry.volume < 1 ? { volume: entry.volume } : {}),
      };
      if (poster) slide.elements = slide.elements.map((el) => (el === poster ? video : el));
      else slide.elements.push(video);
    }
    const sound = source.transition?.sound?.part;
    const file = sound ? sounds.get(sound) : undefined;
    if (file && target.transition)
      target.transition.soundId = refs.ref(file, 'audio', `${sourcePath}#${sound}`);
  }
}

/**
 * The deck's videos and sounds put on its pictures' slides (Session 54, C2): each video at its box, with its loop
 * and volume (its trims as the file's own start and end points), and a sound that starts with its slide as the
 * slide's sound. `pages` are the pictures' slides in order, one per shown slide. Returns the media refs to add.
 */
export async function addDeckMedia(
  parsed: ParsedPresentation,
  deck: PptxDeck,
  deckFile: string,
  sourcePath: string,
  work: string,
  ffmpeg: string | null,
  /** The deck's own folder: its links are followed only inside it. */
  deckDir: string,
): Promise<{
  videos: number;
  cued: number;
  left: number;
  unmatched?: number;
  lost?: number;
  across?: number;
  overMusic?: number[];
}> {
  const shown = deck.slides.flatMap((s, i) => (s.hidden ? [] : [i]));
  const slides = parsed.groups.flatMap((g) => g.slides);
  if (slides.length !== shown.length) return { videos: 0, cued: 0, left: 0, unmatched: deckMediaCount(deck) };
  const { media, lost } = await takeMedia(
    deckFile,
    basename(sourcePath),
    deckDir,
    deck.slides,
    shown,
    join(work, 'media'),
    ffmpeg,
  );
  let videos = 0;
  let cued = 0;
  let left = 0;
  let across = 0;
  /** Where a sound set to play across slides plays (Session 54): from its slide (by place), to its last. */
  const plays: { from: number; to: number }[] = [];
  /** The slides (by place) with a sound of their own. */
  const own: number[] = [];
  const refFor = (path: string, kind: ParsedMediaRef['kind'], markers?: ParsedMediaRef['markers']) => {
    parsed.media.push({ originalPath: path, kind, sourcePath, ...(markers ? { markers } : {}) });
    return parsed.media.length - 1;
  };
  shown.forEach((index, i) => {
    const slide = slides[i];
    const d = deck.slides[index]?.deck;
    if (!slide || !d) return;
    // With the slide: the slide's sound, as Drashti plays one (one a slide), a sound set to play across slides first.
    const withSlide = d.media.filter(
      (m) =>
        m.kind === 'audio' &&
        !('clicked' in m.start) &&
        stepOfGroup(d.groups, m.start.group) === 0 &&
        media.has(mediaKey(m)),
    );
    const sound = withSlide.find((m) => m.acrossSlides !== null) ?? withSlide[0];
    for (const m of d.media) {
      const taken = media.get(mediaKey(m));
      if (!taken) continue;
      const clip = clipOf(m, taken.durationMs);
      const markers = clip ? { startMs: clip.startMs, endMs: clip.endMs, markers: [] } : undefined;
      if (m.kind === 'video') {
        const n = refFor(taken.path, 'video', markers);
        slide.elements.push({
          id: `video-${String(n)}`,
          kind: 'video',
          frame: frameOf(m.box, parsed.width, parsed.height),
          mediaId: mediaRef(n),
          fit: 'stretch',
          ...(m.loop ? { loop: true } : {}),
          ...(m.muted ? { volume: 0 } : m.volume < 1 ? { volume: m.volume } : {}),
        });
        videos++;
      } else if (m === sound && slide.cues.length === 0) {
        // Set to play across slides (Session 54), its cue says how many: it plays on across them.
        const cue: ParsedCue = {
          kind: 'audio',
          label: m.name,
          media: refFor(taken.path, 'audio', markers),
          props: {
            volume: m.muted ? 0 : m.volume,
            loop: m.loop,
            ...(m.acrossSlides ? { acrossSlides: m.acrossSlides } : {}),
          },
        };
        slide.cues.push(cue);
        if (m.acrossSlides) {
          across++;
          plays.push({ from: i, to: i + m.acrossSlides - 1 });
        } else {
          cued++;
          own.push(i);
        }
      } else left++;
    }
  });
  // A slide's own sound where one set to play across slides plays on takes its place there (one sound a slide): the
  // first in each one's slides, which stops it.
  const overMusic = [
    ...new Set(
      plays.flatMap((p) => {
        const first = own.find((i) => i > p.from && i <= p.to);
        return first === undefined ? [] : [first + 1];
      }),
    ),
  ].sort((a, b) => a - b);
  return {
    videos,
    cued,
    left,
    across,
    ...(lost > 0 ? { lost } : {}),
    ...(overMusic.length > 0 ? { overMusic } : {}),
  };
}

/** How many videos and sounds the deck's shown slides have. */
export function deckMediaCount(deck: PptxDeck): number {
  return deck.slides.reduce((n, s) => n + (s.hidden ? 0 : (s.deck?.media.length ?? 0)), 0);
}

/**
 * The deck's videos and sounds as files of their own (a computer with neither PowerPoint nor Keynote). `fileName` is
 * the operator's own file, which a refusal for room names.
 */
export async function deckMediaFiles(
  deckFile: string,
  deck: PptxDeck,
  dir: string,
  fileName: string,
): Promise<string[]> {
  const shown = deck.slides.flatMap((s, i) => (s.hidden ? [] : [i]));
  // Taken out of the deck only: a link is never followed here.
  const { media } = await takeMedia(deckFile, fileName, dir, deck.slides, shown, dir, null);
  return [...media.values()].map((m) => m.path).filter((p) => dirname(p) === dir);
}
