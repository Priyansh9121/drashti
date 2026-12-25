import { mkdir, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import type { LinkCaptionTrack, LinkSavedCaptions, VideoDetails } from '../../shared/library/links';
import { LINK_KEEP_FREE_BYTES, YOUTUBE_ID } from '../../shared/library/links';
import { cutText } from '../../shared/words/text';
import { claimFolder } from './names';
import { publishDownload, type PublicationOptions } from './link-publication';

export const captionSuffix = (track: LinkCaptionTrack): string =>
  `.${track.language}${track.kind === 'automatic' ? '.auto' : ''}.srt`;

export const captionName = (media: string, track: LinkCaptionTrack): string => {
  const name = basename(media);
  return `${cutText(name, name.length - extname(name).length)}${captionSuffix(track)}`;
};

/** Save captions only; these paths never go through the library import. */
export async function saveCaptions(input: {
  media: string;
  tracks: (LinkCaptionTrack & { file: string })[];
  failed: LinkCaptionTrack[];
  video: VideoDetails;
  link: string;
  learning: { folder: string; create: boolean };
  freeBytes(folder: string): Promise<number>;
  /** Windows' mark of a file from the internet (U19; zone.ts): each caption before it takes its name, and each copy. */
  mark(file: string): Promise<unknown>;
  publication?: PublicationOptions;
}): Promise<LinkSavedCaptions> {
  const result: LinkSavedCaptions = { files: [], failed: [], learningSkipped: false, learningFolder: null };
  const failed = (track: LinkCaptionTrack) =>
    `${track.language}${track.kind === 'automatic' ? ' (automatic)' : ''}`;
  result.failed.push(...input.failed.map(failed));
  const saved: { file: string; language: string; kind: LinkCaptionTrack['kind'] }[] = [];
  for (const track of input.tracks) {
    const target = join(dirname(input.media), captionName(input.media, track));
    if (input.publication?.active?.() === false) return result;
    try {
      const source = await stat(track.file);
      if (!source.isFile() || source.size === 0) throw new Error('No caption');
      await input.mark(track.file);
      const published = await publishDownload(track.file, target, {
        ...input.publication,
        freeBytes: (folder) => input.freeBytes(folder),
        markCopy: (file) => input.mark(file),
      });
      if (!(await published.current())) throw new Error('Caption changed');
      result.files.push(target);
      saved.push({ file: basename(target), language: track.language, kind: track.kind });
    } catch {
      result.failed.push(failed(track));
    }
  }
  result.failed = [...new Set(result.failed)];
  if (!saved.length || input.publication?.active?.() === false) return result;
  try {
    const base = input.learning.folder;
    if (input.learning.create) await mkdir(base, { recursive: true });
    if (!(await stat(base)).isDirectory()) throw new Error('No captions folder');
    const linkId = new URL(input.link).searchParams.get('v') ?? 'video';
    const id = input.video.id && YOUTUBE_ID.test(input.video.id) ? input.video.id : linkId;
    const manifest = `${JSON.stringify(
      {
        id,
        link: input.link,
        title: input.video.title,
        channel: input.video.channel ?? null,
        uploadDate: input.video.uploadDate ?? null,
        duration: input.video.duration,
        files: saved,
      },
      null,
      2,
    )}\n`;
    const sizes = await Promise.all(result.files.map(async (path) => (await stat(path)).size));
    const bytes = sizes.reduce((sum, size) => sum + size, 0) + Buffer.byteLength(manifest);
    if ((await input.freeBytes(base)) - bytes < LINK_KEEP_FREE_BYTES) throw new Error('Keep space free');
    const mediaName = basename(input.media);
    const stem = cutText(mediaName, mediaName.length - extname(mediaName).length);
    // The already safe media stem and a fixed video id fit within a 255-byte component.
    const learning = await claimFolder(base, `${stem} [${id}]`);
    for (const file of saved) {
      const copy = join(learning, file.file);
      await publishDownload(join(dirname(input.media), file.file), copy, {
        ...input.publication,
        copy: true,
        keepSource: true,
        freeBytes: (folder) => input.freeBytes(folder),
        markCopy: (file) => input.mark(file),
      });
    }
    if (input.publication?.active?.() === false) throw new Error('Links closed');
    await writeFile(join(learning, 'captions.json'), manifest, { flag: 'wx' });
    result.learningFolder = learning;
  } catch {
    // A failed copy can leave uncertain bytes, or the public folder may have been replaced. Keep
    // those entries rather than recursively removing a folder whose current contents are unproven.
    result.learningSkipped = true;
  }
  return result;
}
