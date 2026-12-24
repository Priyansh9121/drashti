/** `kind`: a video, where one may be chosen (a slide's); left out for a picture. */
export type SlidePictureResult =
  { ok: true; mediaId: string | null; kind?: 'video' } | { ok: false; message: string };
