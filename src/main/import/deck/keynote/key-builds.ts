import { mkdir, rm, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { DeckEffect, DeckEffectKind, DeckSlide } from '../../../../shared/decks/deck';
import { deckSlideSchema } from '../../../../shared/decks/deck-schema';
import type { ImportIssue } from '../../../../shared/library/import';
import type { MediaElement } from '../../../../shared/slides/model';
import type { PicturesResult } from '../../../../shared/slides/pictures';
import { MEDIA_REF, mediaRef, type ParsedPresentation } from '../../work/model';
import { type Proto, type ProtoValue, protoBool, protoNumber, readProto } from './iwa';
import { editIwa } from './iwa-write';
import { type KeyDeck, type KeySlideBuilds, readKeyParts } from './key-deck';
import { keynoteEffectName } from './key-transition';
import { copyZipReplacing } from '../powerpoint/zip-copy';
import { type FreeBytes, roomFor } from '../parts-room';

/*
 * A Keynote slide's builds, click by click, as Keynote itself draws them (alpha.28, #8). Quick Look draws every object
 * of a slide whatever its builds, but it draws a copy of the file as the copy stands: a copy whose slide lists leave an
 * object out draws the slide without it (checked on this Mac, 11 Dec). So the slide comes in as its pictures before its
 * builds and after each one, each copy showing only the slides it is needed for (the rest skipped), and plays them as
 * a deck's slide plays its own effects (shared/decks/deck-motion.ts): each click's picture comes in over the one before, by
 * the build's effect where Drashti has it (Dissolve, Appear), else by a dissolve, and the report says which slides are
 * the closest Drashti plays. A build of one object By Bullet brings the whole object at its first click (its later
 * clicks are kept, so the clicks still match Keynote's). Keynote is never opened; each copy is removed once drawn.
 */

/** At most this many pictures of one slide's builds, and of all the deck's together. */
const MAX_STAGES_PER_SLIDE = 101;
const MAX_STAGE_PICTURES = 600;

/** The drawables a slide hides at one of its pictures: before its builds (`chunk` -1), or after chunk `chunk`. */
export interface KeyStage {
  chunk: number;
  hidden: number[];
}

/**
 * The pictures a slide's builds need: before any, then after each chunk that brings an object in or takes one away
 * (an object's first build decides whether it starts hidden). None for a slide whose builds only start videos.
 */
export function keyStages(builds: KeySlideBuilds): KeyStage[] {
  const seen = new Set<number>();
  const changes = builds.chunks.map((chunk) => {
    if (chunk.drawable === null || seen.has(chunk.build)) return null;
    seen.add(chunk.build);
    return { drawable: chunk.drawable, out: chunk.out };
  });
  if (!changes.some((change) => change !== null)) return [];
  const hidden = new Set<number>();
  const decided = new Set<number>();
  for (const change of changes) {
    if (!change || decided.has(change.drawable)) continue;
    decided.add(change.drawable);
    if (!change.out) hidden.add(change.drawable);
  }
  const stages: KeyStage[] = [{ chunk: -1, hidden: [...hidden] }];
  changes.forEach((change, chunk) => {
    if (!change) return;
    if (change.out) hidden.add(change.drawable);
    else hidden.delete(change.drawable);
    stages.push({ chunk, hidden: [...hidden] });
  });
  return stages;
}

/** Drashti's closest effect to a build's: exact for Dissolve and Appear (and their Out), a dissolve for any other. */
export function keynoteBuildEffect(effect: string): { kind: DeckEffectKind; exact: boolean } {
  const name = keynoteEffectName(effect).toLowerCase();
  if (name === '' || name === 'none' || name === 'appear' || name === 'disappear')
    return { kind: 'appear', exact: true };
  // Keynote 16 names a text's Dissolve By Object `dissolve character` (the owner's deck, 11 Dec).
  return { kind: 'fade', exact: name === 'dissolve' || name === 'dissolve character' };
}

/** A list of references with those to `hidden` left out; undefined when none is. */
function without(message: Proto, field: number, hidden: ReadonlySet<number>): ProtoValue[] | undefined {
  const values = message.get(field);
  if (!values) return undefined;
  const kept = values.filter((value) => {
    if (value.wire !== 2) return true;
    try {
      const id = protoNumber(readProto(value.bytes), 1);
      return id === undefined || !hidden.has(id);
    } catch {
      return true;
    }
  });
  return kept.length === values.length ? undefined : kept;
}

/**
 * The parts of a copy of the file that shows only `shown`'s slides (by their nodes), each without its hidden objects:
 * every other slide skipped. Only parts that change are given.
 */
export function stageParts(
  parts: ReadonlyMap<string, Buffer>,
  nodes: readonly number[],
  shown: ReadonlyMap<number, { slide: number; hidden: ReadonlySet<number> }>,
): Map<string, Buffer> {
  const nodeSet = new Set(nodes);
  const slides = new Map([...shown.values()].map((s) => [s.slide, s.hidden]));
  const out = new Map<string, Buffer>();
  for (const [name, part] of parts) {
    const changed = editIwa(part, (id, message) => {
      if (nodeSet.has(id)) {
        const skipped = !shown.has(id);
        if ((protoBool(message, 4) === true) === skipped) return undefined;
        const next = new Map(message);
        next.set(4, [{ wire: 0, n: skipped ? 1 : 0 }]);
        return next;
      }
      const hidden = slides.get(id);
      if (!hidden || hidden.size === 0) return undefined;
      const owned = without(message, 7, hidden);
      const order = without(message, 42, hidden);
      if (!owned && !order) return undefined;
      const next = new Map(message);
      if (owned) next.set(7, owned);
      if (order) next.set(42, order);
      return next;
    });
    if (changed) out.set(name, changed);
  }
  return out;
}

interface Plan {
  place: number;
  node: number;
  builds: KeySlideBuilds;
  stages: KeyStage[];
  files: (string | undefined)[];
  failed: boolean;
}

/** A slide's picture, as its pictures' import made it: the image filling the slide. */
function pictureOf(elements: ParsedPresentation['groups'][number]['slides'][number]['elements']) {
  const picture = elements.find((element) => element.id === 'picture');
  return picture?.kind === 'image' && picture.mediaId.startsWith(MEDIA_REF) ? picture : undefined;
}

/** The deck's motion for a slide's stage pictures, or null when it does not hold together. */
function stageDeck(
  plan: Plan,
  existing: DeckSlide | undefined,
): { deck: DeckSlide; ids: { element: string; shape: string }[]; exact: boolean } | null {
  const effects: DeckEffect[] = [];
  const ids: { element: string; shape: string }[] = [];
  let exact = !plan.builds.chunks.some((chunk) => chunk.bullets && chunk.drawable !== null);
  for (const [k, stage] of plan.stages.entries()) {
    if (k === 0) continue;
    const chunk = plan.builds.chunks[stage.chunk];
    if (!chunk) return null;
    // Its target is named as a deck's shape is (digits): its build's own object, one of a kind in the file.
    const shape = String(chunk.build);
    if (!/^\d{1,10}$/u.test(shape)) return null;
    const effect = keynoteBuildEffect(chunk.effect);
    if (!effect.exact) exact = false;
    ids.push({ element: `key-build-${String(k)}`, shape });
    effects.push({
      shapeId: shape,
      step: chunk.step,
      phase: 'in',
      kind: effect.kind,
      delayMs: chunk.delayMs,
      durationMs: chunk.durationMs,
    });
  }
  const steps = 1 + Math.max(0, ...plan.builds.chunks.map((chunk) => chunk.step));
  const stepsMs = Array.from({ length: steps }, () => 0);
  for (const chunk of plan.builds.chunks)
    stepsMs[chunk.step] = Math.max(stepsMs[chunk.step] ?? 0, chunk.delayMs + chunk.durationMs);
  const motion = { effects, stepsMs, approximate: !exact };
  const deck: DeckSlide = existing ? { ...existing, motion } : { steps: [], media: [], motion };
  return deckSlideSchema.safeParse(deck).success ? { deck, ids, exact } : null;
}

/** What the report says of the slides whose builds play click by click, and of those that could not. */
function buildIssues(
  played: number,
  approximate: readonly number[],
  failed: readonly number[],
): ImportIssue[] {
  const issues: ImportIssue[] = [];
  if (played > 0)
    issues.push({
      severity: 'info',
      code: 'key-builds',
      message:
        played === 1
          ? 'One slide plays its builds click by click, each as Keynote draws it.'
          : `${String(played)} slides play their builds click by click, each as Keynote draws it.`,
      fix: null,
    });
  for (const place of approximate)
    issues.push({
      severity: 'warning',
      code: 'key-builds-approximated',
      message: `Slide ${String(place + 1)} plays its builds by the closest effects Drashti has. Check its clicks before going live.`,
      fix: null,
    });
  for (const place of failed)
    issues.push({
      severity: 'warning',
      code: 'key-builds-not-drawn',
      message: `Slide ${String(place + 1)}’s builds could not be drawn click by click, so it shows all its objects at once. Check it before going live.`,
      fix: null,
    });
  return issues;
}

/**
 * Quick Look's pictures of a copy of the file (`copy`, removed once drawn); null when it could not be made or drawn.
 * A copy is as big as the deck: it is made only where it leaves the 2 GB the show keeps free (alpha.28 security
 * review; parts-room.ts, as a deck's parts are taken out), for there may be up to 101 of them, one after another.
 */
async function drawCopy(
  deckFile: string,
  copy: string,
  parts: () => Map<string, Buffer>,
  look: (file: string, outDir: string) => Promise<PicturesResult>,
  outDir: string,
  freeBytes?: FreeBytes,
): Promise<PicturesResult | null> {
  try {
    roomFor(basename(deckFile), (await stat(deckFile)).size, dirname(copy), freeBytes);
    await copyZipReplacing(deckFile, copy, parts());
    return await look(copy, outDir);
  } catch {
    return null;
  } finally {
    await rm(copy, { force: true }).catch(() => undefined);
  }
}

/**
 * The picture slides of a .key (`sourceIndexOf`: each one's slide in the file, by its place) with builds play them
 * click by click: Quick Look (`look`) draws copies of the file in `dir`, one per round of pictures. Returns the
 * report's lines.
 */
export async function withKeyBuilds(
  parsed: ParsedPresentation,
  deck: KeyDeck,
  deckFile: string,
  sourceIndexOf: (place: number) => number | undefined,
  look: (file: string, outDir: string) => Promise<PicturesResult>,
  dir: string,
  signal?: AbortSignal,
  /** Tests: what is free on the disk (parts-room.ts). */
  freeBytes?: FreeBytes,
): Promise<ImportIssue[]> {
  const slides = parsed.groups.flatMap((group) => group.slides);
  const plans: Plan[] = [];
  const failed: number[] = [];
  let pictures = 0;
  for (const [place, slide] of slides.entries()) {
    const index = sourceIndexOf(place);
    const builds = index === undefined ? null : (deck.builds[index] ?? null);
    const node = index === undefined ? undefined : deck.nodes[index];
    if (!builds || node === undefined || !pictureOf(slide.elements)) continue;
    const stages = keyStages(builds);
    if (stages.length === 0) continue;
    if (stages.length > MAX_STAGES_PER_SLIDE || pictures + stages.length > MAX_STAGE_PICTURES) {
      failed.push(place);
      continue;
    }
    pictures += stages.length;
    plans.push({ place, node, builds, stages, files: [], failed: false });
  }
  if (plans.length === 0) return buildIssues(0, [], failed);

  let parts: Map<string, Buffer>;
  try {
    parts = await readKeyParts(deckFile);
  } catch {
    return buildIssues(
      0,
      [],
      [...failed, ...plans.map((plan) => plan.place)].sort((a, b) => a - b),
    );
  }
  await mkdir(dir, { recursive: true });
  const rounds = Math.max(...plans.map((plan) => plan.stages.length));
  for (let k = 0; k < rounds; k++) {
    if (signal?.aborted) throw new Error('Cancelled.');
    const wanted = plans.filter((plan) => !plan.failed && plan.stages[k]);
    if (wanted.length === 0) continue;
    const shown = new Map(
      wanted.map((plan) => [
        plan.node,
        { slide: plan.builds.slide, hidden: new Set(plan.stages[k]?.hidden ?? []) },
      ]),
    );
    const looked = await drawCopy(
      deckFile,
      join(dir, `stage-${String(k)}.key`),
      () => stageParts(parts, deck.nodes, shown),
      look,
      join(dir, `stage-${String(k)}`),
      freeBytes,
    );
    if (!looked?.ok || looked.pages.length !== wanted.length) {
      for (const plan of wanted) plan.failed = true;
      continue;
    }
    for (const [n, plan] of wanted.entries()) plan.files[k] = looked.pages[n]?.file;
  }

  let played = 0;
  const approximate: number[] = [];
  for (const plan of plans) {
    const slide = slides[plan.place];
    const picture = slide ? pictureOf(slide.elements) : undefined;
    const made = slide && !plan.failed ? stageDeck(plan, slide.deck) : null;
    const index = picture ? Number(picture.mediaId.slice(MEDIA_REF.length)) : -1;
    const media = parsed.media[index];
    const files = plan.stages.map((_, k) => plan.files[k]);
    if (!slide || !picture || !made || !media || files.some((file) => file === undefined)) {
      failed.push(plan.place);
      continue;
    }
    parsed.media[index] = { ...media, originalPath: files[0] ?? media.originalPath };
    const added = made.ids.map(({ element, shape }, n): MediaElement => {
      parsed.media.push({ ...media, originalPath: files[n + 1] ?? media.originalPath });
      return { ...picture, id: element, mediaId: mediaRef(parsed.media.length - 1), sourceShapeId: shape };
    });
    slide.elements.splice(slide.elements.indexOf(picture) + 1, 0, ...added);
    slide.deck = made.deck;
    played++;
    if (!made.exact) approximate.push(plan.place);
  }
  return buildIssues(
    played,
    approximate,
    failed.sort((a, b) => a - b),
  );
}
