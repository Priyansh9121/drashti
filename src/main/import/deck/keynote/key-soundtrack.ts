import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { libraryInput } from '../../../media/playing/ffmpeg-input';
import { nameFromFile } from '../../formats/text';
import { runFfmpeg } from '../cut';
import { takeParts } from '../deck-import';
import type { ImportIssue } from '../../../../shared/library/import';
import type { KeyDeck } from './key-deck';

/*
 * A Keynote soundtrack of several songs (Document › Audio › Soundtrack takes a list, played one after another, the list
 * looping when set to Loop; alpha.28, #8, the owner: "the Keynote soundtrack must not be lost"). Drashti plays one
 * sound across a deck's slides, so the songs are joined into one, in Keynote's order, by Drashti's own FFmpeg: the
 * joined sound plays across every slide, looping when the soundtrack loops. A list that cannot be joined plays its
 * first song, as the report says.
 */

/** The report's line for a soundtrack whose songs could not be joined. */
export function soundtrackNotJoinedIssue(songs: number): ImportIssue {
  return {
    severity: 'warning',
    code: 'key-soundtrack-first-song',
    message: `The soundtrack’s ${String(songs)} songs could not be joined into one, so only its first plays across the slides. Add the others to the first slide’s sounds in the editor.`,
    fix: null,
  };
}

/** Each song as 48 kHz stereo, then all of them one after another. */
export function joinArgs(files: readonly string[], out: string): string[] {
  const inputs = files.flatMap((file) => [...libraryInput('audio', 'video'), '-i', file]);
  const each = files
    .map(
      (_, i) =>
        `[${String(i)}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a${String(i)}]`,
    )
    .join(';');
  const all = files.map((_, i) => `[a${String(i)}]`).join('');
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-y',
    ...inputs,
    '-filter_complex',
    `${each};${all}concat=n=${String(files.length)}:v=0:a=1[out]`,
    '-map',
    '[out]',
    '-vn',
    '-c:a',
    'aac',
    '-b:a',
    '256k',
    out,
  ];
}

/**
 * The deck with its soundtrack's songs joined into one sound (the first shown slide's soundtrack sound then names that
 * file); the deck as it was when it has one song, or when they could not be joined (`joined` false).
 */
export async function withJoinedSoundtrack(
  deck: KeyDeck,
  deckFile: string,
  ownName: string,
  dir: string,
  ffmpeg: string | null,
  signal?: AbortSignal,
): Promise<{ deck: KeyDeck; joined: boolean }> {
  const parts = deck.soundtrack?.parts ?? [];
  if (parts.length < 2) return { deck, joined: false };
  const unjoined = { deck, joined: false };
  if (!ffmpeg) return unjoined;
  const taken = await takeParts(
    deckFile,
    new Map(
      parts.map((part, i) => [
        part,
        `soundtrack ${String(i + 1)}${/\.[A-Za-z0-9]{1,8}$/u.exec(part)?.[0] ?? ''}`,
      ]),
    ),
    dir,
    { fileName: ownName },
  ).catch(() => null);
  const files = parts.flatMap((part) => taken?.get(part) ?? []);
  if (files.length < 2) return unjoined;
  const out = join(dir, `${nameFromFile(ownName)} soundtrack.m4a`);
  const ran = await runFfmpeg(ffmpeg, joinArgs(files, out), { signal, timeoutMs: 10 * 60_000 });
  const made =
    ran.code === 0 &&
    !ran.stopped &&
    (await stat(out).then(
      (s) => s.size > 0,
      () => false,
    ));
  if (!made) return unjoined;
  const slides = deck.slides.map((slide) => {
    const d = slide.deck;
    if (!d?.media.some((m) => m.shapeId === 'soundtrack')) return slide;
    const media = d.media.map((m) =>
      m.shapeId === 'soundtrack' ? { ...m, file: out, name: `${nameFromFile(ownName)} soundtrack` } : m,
    );
    return { ...slide, deck: { ...d, media } };
  });
  return { deck: { ...deck, slides }, joined: true };
}
