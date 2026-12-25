/*
 * What FFmpeg may read a library file as (security NET-12 / PROC-4). `-protocol_whitelist file` (Session 31) keeps
 * FFmpeg to files, but a file FFmpeg reads as a playlist or a list of files (HLS, concat, DASH…) opens the files it
 * names: a "picture" that is really such a list would have the phones' previews show another file on this computer.
 * So FFmpeg is also told which of its readers (demuxers) the file may be read with: those of the pictures, the
 * videos or the sounds Drashti takes (shared/video-and-sound/media.ts), never one that opens other files. Every read of a library
 * file, or of a file on its way in, is given these options (the lead's X04, alpha.27): the phones' previews, the
 * devices' pictures and a deck's cuts, and also what the operator starts (import, a conversion, Trim, an edit, a
 * clip, a combine, a snapshot, a blurred or saved picture, Media information, a sound's loudness, Trim black and
 * silence, a video's analysis and its preparation).
 *
 * FFmpeg picks the reader by the file's contents and name, then refuses it when it is not on the list ("Format not
 * on whitelist"). A name on the list matches any of a reader's names ("mov" is "mov,mp4,m4a,3gp,3g2,mj2").
 */

/**
 * The readers of the pictures Drashti takes, as the bundled FFmpeg (9.0.2) picks them: the picture's own reader by
 * its first bytes (JPEG by any name, PNG, BMP, TIFF, WebP, Photoshop, JPEG 2000), image2 by the name's extension
 * (Targa, which has no first bytes of its own), an animated GIF, PNG or WebP, an icon; HEIC, HEIF and AVIF are read
 * as the ISO files they are ("mov").
 */
export const PICTURE_READERS: readonly string[] = [
  'image2',
  'jpeg_pipe',
  'png_pipe',
  'gif_pipe',
  'bmp_pipe',
  'tiff_pipe',
  'webp_pipe',
  'psd_pipe',
  'j2k_pipe',
  'gif',
  'apng',
  'webp_anim',
  'ico',
  'mov',
];

/** The readers of the videos Drashti takes, as the bundled FFmpeg picks them. */
export const VIDEO_READERS: readonly string[] = [
  // .mp4 .m4v .mov .qt .3gp .3g2 .f4v
  'mov',
  // .mkv .webm
  'matroska',
  // .avi .divx
  'avi',
  // .wmv .asf
  'asf',
  // .mpg .mpeg .vob (and an MPEG video on its own)
  'mpeg',
  'mpegvideo',
  // .ts .mts .m2ts .m2t
  'mpegts',
  'flv',
  'ogg',
  'mxf',
  'dv',
  // .rm .rmvb
  'rm',
];

/**
 * The readers of the sounds Drashti takes, as the bundled FFmpeg picks them (each of SOUND_EXTENSIONS read in
 * src/main/media/playing/ffmpeg-reads.test.ts).
 */
export const SOUND_READERS: readonly string[] = [
  // .mp3 .mp2 .mpa
  'mp3',
  'wav',
  // .aif .aiff .aifc
  'aiff',
  // .m4a .m4b .m4r
  'mov',
  'aac',
  'flac',
  // .ogg .oga .opus
  'ogg',
  // .wma
  'asf',
  // .mka .weba
  'matroska',
  'ac3',
  'eac3',
  'dts',
  'caf',
  'amr',
  'ape',
  'wv',
  'au',
  // .ra
  'rm',
];

/** What a library file is: a picture, a video or a sound (its row's kind). */
export type LibraryKind = 'image' | 'video' | 'audio';

const READERS: Record<LibraryKind, readonly string[]> = {
  image: PICTURE_READERS,
  video: VIDEO_READERS,
  audio: SOUND_READERS,
};

/**
 * FFmpeg's input options for one library file (put before its `-i`): files only, read only by the readers of its
 * kind, or of any of these kinds where the read takes more than one (a file on its way in may be any; Media
 * information, a video or a sound).
 */
export function libraryInput(...kinds: [LibraryKind, ...LibraryKind[]]): string[] {
  return [
    '-protocol_whitelist',
    'file',
    '-format_whitelist',
    [...new Set(kinds.flatMap((kind) => READERS[kind]))].join(','),
  ];
}

/**
 * A file opened at `seconds` (put before its `-i`). One cut elsewhere without encoding, as download and cutting tools do,
 * hides a second of sound before its start, and FFmpeg leaves out as much again wherever it lands: a part began silent, or
 * its sound ran that much ahead of the picture (x5, 24 Dec 2026). What is hidden is never heard anyway, so none is left out.
 */
export const openedAt = (seconds: string): string[] => [
  ...(Number(seconds) > 0 ? ['-flags2:a', '+skip_manual'] : []),
  ...['-ss', seconds],
];

/**
 * FFmpeg's input for pieces Drashti itself has just made, played one after the other (Combine videos…, alpha.31): the
 * one place FFmpeg reads a list. The list is written by Drashti in its own work folder and names only files there, each
 * by its whole address (combineList). FFmpeg opens files only, and reads each as an MP4 only, so nothing a library file
 * holds can send it elsewhere.
 */
export function ownPieces(list: string): string[] {
  return [
    ...['-protocol_whitelist', 'file', '-format_whitelist', 'concat,mov'],
    ...['-f', 'concat', '-safe', '0', '-i', list],
  ];
}

/*
 * A file read under the name its owner gave it (the lead's N09, alpha.27). A library copy is named by its hash, but
 * import reads a chosen picture before it is copied in (media-store.ts judgePicture). FFmpeg's image2 reader takes a
 * picture's name that is a numbered sequence's (`Scan%03d.tif`) by the name alone, without opening the file, and
 * then reads the files it numbers (Scan000.tif, Scan001.tif… beside it) in its place. `-pattern_type none` has it
 * read the file itself. It is given only for such a name: FFmpeg refuses the option ("Option pattern_type not
 * found") when another reader takes the file, so a name that is not a sequence's, or any other name with a %, is
 * read as before.
 */

/**
 * The extensions Drashti takes that the bundled FFmpeg's image2 takes by the name alone when it is a sequence's (as
 * tried for each in ffmpeg-input.test.ts; any case). Not gif, heic, heif, avif, jfif, jpe, pjpeg, pjp, apng, ico or
 * psd, nor a video's or a sound's: FFmpeg opens those and reads what is in them.
 */
const IMAGE2_BY_NAME = new Set(['jpg', 'jpeg', 'png', 'bmp', 'tif', 'tiff', 'webp', 'tga', 'jp2', 'j2k']);

/** The most a width (the 3 of %3d) may be read to before FFmpeg gives up on the name: INT_MAX / 10 - 255. */
const WIDTH_MOST = Math.floor(2_147_483_647 / 10) - 255;

/**
 * Whether FFmpeg takes this path as a numbered sequence's (its av_filename_number_test): exactly one %d, of any width
 * (%3d, %03d), and every other % in the whole path doubled (%%, or %5%). `50%.png`, `a%%b.png`, two %d, or a lone %
 * in a folder's name are not.
 */
function sequenceName(path: string): boolean {
  const PERCENT = 37;
  const ZERO = 48;
  const NINE = 57;
  const D = 100;
  let found = false;
  for (let i = 0; i < path.length;) {
    if (path.charCodeAt(i++) !== PERCENT) continue;
    let width = 0;
    for (let c = path.charCodeAt(i); c >= ZERO && c <= NINE; c = path.charCodeAt(++i)) {
      if (width >= WIDTH_MOST) return false;
      width = width * 10 + c - ZERO;
    }
    const after = path.charCodeAt(i++);
    if (after === PERCENT) continue;
    if (after !== D || found) return false;
    found = true;
  }
  return found;
}

/**
 * The input option a file read under its owner's name needs besides libraryInput (with the picture readers, so image2
 * among them): `-pattern_type none` when image2 would take its name as a sequence's, nothing otherwise.
 */
export function ownNameInput(file: string): string[] {
  const dot = file.lastIndexOf('.');
  const ext = dot < 0 ? '' : file.slice(dot + 1).toLowerCase();
  return IMAGE2_BY_NAME.has(ext) && sequenceName(file) ? ['-pattern_type', 'none'] : [];
}
