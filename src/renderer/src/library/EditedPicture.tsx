import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import {
  editLayout,
  FULL_CROP,
  shapeRatio,
  shownSize,
  turnedSize,
  type PixelSize,
} from '../../../shared/picture-look';
import type { VideoEditRecipe } from '../../../shared/video-edit';
import { VIDEO_FILL, videoColour, videoFrameSize, videoTone } from '../../../shared/video-edit-picture';
import { CropBox, type CropChange } from '../pictures/CropBox';
import { frameTransform, placed } from '../render/picture-looks';
import { cx } from '../ui/cx';

type Picture = VideoEditRecipe['picture'];

/** The blurred fill's own small picture, across: it is blurred, so no more of it is seen. */
const BEHIND_WIDTH = 320;

/**
 * What the display is given for a video's value, 0 to 1. macOS shows a BT.709 video by a curve of 1.961, so the values a
 * filter meets here are not the file's, which FFmpeg reckons with. On a Mac alone: without it 40 % more contrast was
 * measured 5.7 in 255 off on average (5.9 by this curve), 30 % darker 3.0 (3.6); Windows is not measured yet.
 */
const MAC_CURVE = 1.961;
const mac = typeof navigator !== 'undefined' && /\bMac/u.test(navigator.userAgent);
const shown = (v: number) => {
  if (!mac) return v;
  const light = v ** MAC_CURVE;
  return light <= 0.0031308 ? 12.92 * light : 1.055 * light ** (1 / 2.4) - 0.055;
};
/** And back: the file's value for what the display is given. */
const filed = (v: number) => {
  if (!mac) return v;
  return (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) ** (1 / MAC_CURVE);
};
const table = (of: (v: number) => number) =>
  Array.from({ length: 33 }, (_, at) => of(at / 32).toFixed(4)).join(' ');
const [TO_FILE, TO_DISPLAY] = [table(filed), table(shown)];

function Curve({ values }: { values: string }) {
  return (
    <feComponentTransfer>
      <feFuncR type="table" tableValues={values} />
      <feFuncG type="table" tableValues={values} />
      <feFuncB type="table" tableValues={values} />
    </feComponentTransfer>
  );
}

/** The changes to its colours, as one matrix each: the tone, then the colour (none that changes nothing). */
function colourSteps(picture: Picture): string[] {
  const steps: string[] = [];
  const { light, contrast } = videoTone(picture);
  if (light !== 1 || contrast !== 1) {
    const [by, on] = [String(light * contrast), String((1 - contrast) / 2)];
    steps.push(`${by} 0 0 0 ${on} 0 ${by} 0 0 ${on} 0 0 ${by} 0 ${on} 0 0 0 1 0`);
  }
  if (picture.colour !== 0)
    steps.push([...videoColour(picture.colour).map((row) => `${row.join(' ')} 0 0`), '0 0 0 1 0'].join(' '));
  return steps;
}

/**
 * Edit Video…'s picture as the hall will show it, at once: `children` (the video playing) turned, flipped, cropped,
 * zoomed, moved, coloured and set in its frame by the numbers its file will be made with (shared/video-edit-picture.ts).
 * While it is cropped by hand it is whole, turned and flipped, with the crop's box over it.
 * It fills its box, which must be placed. Nothing of it is drawn by the page while the video plays, but the blurred fill.
 */
export function EditedPicture({
  picture: edited,
  size,
  video,
  cropping,
  children,
}: {
  picture: Picture;
  /** The video's own size; null until it is read. */
  size: PixelSize | null;
  video: RefObject<HTMLVideoElement | null>;
  /** Cropped by hand now: what a drag of the box changes. */
  cropping: CropChange | null;
  children: ReactNode;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const own = size ?? { width: 16, height: 9 };
  const picture: Picture = cropping
    ? { ...edited, crop: FULL_CROP, zoom: 1, x: 0, y: 0, frame: 'source', fill: false }
    : edited;
  const part = shownSize(picture, own);
  const ratio = shapeRatio(picture.frame) ?? part.width / part.height;
  const steps = colourSteps(picture);
  const layer = (fit: 'contain' | 'cover', drawn: ReactNode) => {
    const at = editLayout(picture, own, { width: ratio, height: 1 }, fit);
    return (
      <div style={{ ...placed(at.frame), overflow: 'hidden' }}>
        <div style={{ ...placed(at.picture), transform: at.transform || undefined }}>{drawn}</div>
      </div>
    );
  };
  const frame = videoFrameSize(picture.frame, own) ?? part;
  return (
    // While it is cropped, room for the box's handles at its edges.
    <div
      className={cx(
        'absolute inset-0 grid place-items-center [container-type:size]',
        cropping !== null && 'p-2.5',
      )}
    >
      {steps.length > 0 && (
        <svg aria-hidden="true" className="absolute h-0 w-0">
          <filter id={id} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
            <Curve values={TO_FILE} />
            {steps.map((values, at) => (
              <feColorMatrix key={at} type="matrix" values={values} />
            ))}
            <Curve values={TO_DISPLAY} />
          </filter>
        </svg>
      )}
      <div
        ref={box}
        className="relative"
        style={{ width: `min(100cqw, ${String(100 * ratio)}cqh)`, aspectRatio: String(ratio) }}
      >
        <div
          className="absolute inset-0 overflow-hidden bg-black"
          style={{ filter: steps.length > 0 ? `url(#${id})` : undefined }}
        >
          {picture.fill &&
            layer(
              'cover',
              <Behind
                video={video}
                blur={VIDEO_FILL.blur / Math.max(frame.width / part.width, frame.height / part.height)}
              />,
            )}
          <div className="absolute inset-0" style={{ transform: frameTransform(picture) || undefined }}>
            {layer('contain', children)}
          </div>
        </div>
        {cropping && (
          <CropBox
            frame={box}
            picture={{ left: 0, top: 0, width: 100, height: 100 }}
            crop={edited.crop}
            change={cropping}
            shape="free"
            turned={turnedSize(own, edited.turn)}
          />
        )}
      </div>
    </div>
  );
}

/** The blurred, darker picture behind the video, drawn small as each frame of it comes. `blur`: in its own pixels. */
function Behind({ video, blur }: { video: RefObject<HTMLVideoElement | null>; blur: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const from = video.current;
    const to = canvas.current;
    const ctx = to?.getContext('2d');
    if (!from || !to || !ctx) return;
    const draw = () => {
      if (from.videoWidth === 0) return;
      const { width } = to;
      const height = Math.round((width * from.videoHeight) / from.videoWidth);
      if (to.height !== height) to.height = height;
      const soft = (blur * width) / from.videoWidth;
      ctx.filter = `blur(${String(soft)}px) brightness(${String(shown(VIDEO_FILL.light))})`;
      // A little larger first: its edges go on under the blurred edges of the second.
      const over = Math.ceil(soft * 3);
      ctx.drawImage(from, -over, -over, width + 2 * over, height + 2 * over);
      ctx.drawImage(from, 0, 0, width, height);
    };
    draw();
    let next = from.requestVideoFrameCallback(function frame() {
      draw();
      next = from.requestVideoFrameCallback(frame);
    });
    return () => from.cancelVideoFrameCallback(next);
  }, [video, blur]);
  return <canvas ref={canvas} width={BEHIND_WIDTH} aria-hidden="true" className="h-full w-full" />;
}
