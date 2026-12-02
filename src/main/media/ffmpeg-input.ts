/*
 * What FFmpeg may read a library file as (security NET-12 / PROC-4). `-protocol_whitelist file` (Session 31) keeps
 * FFmpeg to files, but a file FFmpeg reads as a playlist or a list of files (HLS, concat, DASH…) opens the files it
 * names: a "picture" that is really such a list would have the phones' previews show another file on this computer.
 * So FFmpeg is also told which of its readers (demuxers) the file may be read with: those of the pictures or the
 * videos Drashti takes (shared/media.ts), never one that opens other files.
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
 * FFmpeg's input options for one library file of this kind (put before its `-i`): files only, read only as a
 * picture or a video.
 */
export function libraryInput(kind: 'image' | 'video'): string[] {
  return [
    '-protocol_whitelist',
    'file',
    '-format_whitelist',
    (kind === 'image' ? PICTURE_READERS : VIDEO_READERS).join(','),
  ];
}
