/*
 * What FFmpeg may read a library file as (security NET-12 / PROC-4). `-protocol_whitelist file` (Session 31) keeps
 * FFmpeg to files, but a file FFmpeg reads as a playlist or a list of files (HLS, concat, DASH…) opens the files it
 * names: a "picture" that is really such a list would have the phones' previews show another file on this computer.
 * So FFmpeg is also told which of its readers (demuxers) the file may be read with: those of the pictures, the
 * videos or the sounds Drashti takes (shared/media.ts), never one that opens other files. Every read of a library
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
 * src/main/media/ffmpeg-reads.test.ts).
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
