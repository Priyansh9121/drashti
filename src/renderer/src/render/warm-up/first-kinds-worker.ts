/*
 * Says when the graphics chip has drawn a picture: it is read back here, where no page is held by the wait
 * (render/warm-up/first-kinds.ts).
 */
self.onmessage = ({ data }: MessageEvent<ImageBitmap>) => {
  const pen = new OffscreenCanvas(1, 1).getContext('2d');
  pen?.drawImage(data, 0, 0);
  pen?.getImageData(0, 0, 1, 1);
  data.close();
  self.postMessage(null);
};

export {};
