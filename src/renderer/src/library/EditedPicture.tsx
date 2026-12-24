import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { editLayout, shapeRatio, shownSize, type PixelSize } from '../../../shared/picture-look';
import type { VideoEditRecipe } from '../../../shared/video-edit';
import { VIDEO_FILL, videoColour, videoFrameSize, videoTone } from '../../../shared/video-edit-picture';
import { frameTransform, placed } from '../render/picture-looks';

type Picture = VideoEditRecipe['picture'];

/** The blurred fill's own small picture, across: it is blurred, so no more of it is seen. */
const BEHIND_WIDTH = 320;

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
 * It fills its box, which must be placed. Nothing of it is drawn by the page while the video plays, but the blurred fill.
 */
export function EditedPicture({
  picture,
  size,
  video,
  children,
}: {
  picture: Picture;
  /** The video's own size; null until it is read. */
  size: PixelSize | null;
  video: RefObject<HTMLVideoElement | null>;
  children: ReactNode;
}) {
  const id = useId();
  const own = size ?? { width: 16, height: 9 };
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
    <div className="absolute inset-0 grid place-items-center [container-type:size]">
      {steps.length > 0 && (
        <svg aria-hidden="true" className="absolute h-0 w-0">
          <filter id={id} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
            {steps.map((values, at) => (
              <feColorMatrix key={at} type="matrix" values={values} />
            ))}
          </filter>
        </svg>
      )}
      <div
        data-testid="edited-picture"
        className="relative overflow-hidden bg-black"
        style={{
          width: `min(100cqw, ${String(100 * ratio)}cqh)`,
          aspectRatio: String(ratio),
          filter: steps.length > 0 ? `url(#${id})` : undefined,
        }}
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
      ctx.filter = `blur(${String(soft)}px) brightness(${String(VIDEO_FILL.light)})`;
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
