import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, WheelEvent } from 'react';
import { mediaUrl } from '../../../shared/video-and-sound/media';
import type { CropShape, PictureLook, PixelSize } from '../../../shared/slides/picture-look';
import {
  autoLevels,
  editLayout,
  fillZoom,
  flipAcross,
  flipUpDown,
  framed,
  FULL_CROP,
  hasEdit,
  isPlain,
  PLAIN,
  shownSize,
  turnClockwise,
  turnedSize,
  ZOOM,
} from '../../../shared/slides/picture-look';
import { frameTransform, lookFilter, placed } from '../render/slide/picture-looks';
import { whileHeld } from '../ui/buttons/while-held';
import { useElementSize } from '../render/slide/useElementSize';
import { Tooltip } from '../ui/panels/Tooltip';
import { Button } from '../ui/buttons/Button';
import { Dialog } from '../ui/dialogs/Dialog';
import { Field, Slider } from '../ui/panels/Field';
import {
  Crop,
  FlipAcross,
  FlipDown,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  Wand2,
} from '../ui/drawing/icons';
import { Toggle } from '../ui/buttons/Toggle';
import { CropBox, cropForShape, CropShapes } from './CropBox';
import { closePictureEditor } from './picture-editor';
import { stillHeld } from '../ui/lists/still-held';

/*
 * The Picture editor (Session 26e, shared/slides/picture-look.ts): a picture
 * zoomed 100 to 400 % and moved by dragging (Fit, Fill, Reset), its
 * brightness, contrast, colour and sharpness, and Auto, which sets its
 * levels from the picture itself; Before shows it as it is. What is saved is
 * kept with the picture, so it looks the same wherever it shows. The file
 * is never changed.
 *
 * Session 55 (Part 5): Rotate (a quarter turn clockwise), Flip across, Flip up
 * and down, and Crop (free, 16:9, 4:3 or 1:1: a frame dragged over the whole
 * picture, its sides and corners, or moved with the arrows), all kept with
 * the picture too; the blurred fill's switch (a photo that does not fill the
 * screen has a blurred, darker copy of itself behind it: on for a photo, off
 * for a deck's slide); and As it was taken puts all of it back.
 */

export function PictureEditor({ media }: { media: { id: string; name: string } }) {
  const [loaded, setLoaded] = useState<{ id: string; look: PictureLook; photo: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([window.drashti.media.look(media.id), window.drashti.media.photo(media.id)]).then(
      ([look, photo]) => {
        if (live) setLoaded({ id: media.id, look: look ?? PLAIN, photo });
      },
    );
    return () => {
      live = false;
    };
  }, [media]);
  if (loaded?.id !== media.id) return null;
  return <EditorForm key={media.id} media={media} start={loaded.look} photo={loaded.photo} />;
}

/** The luminance of a picture's pixels, 256 counts (drawn small: enough for its levels). */
function histogram(img: HTMLImageElement): number[] {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight, 1));
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const counts = Array<number>(256).fill(0);
  if (!ctx) return counts;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < data.length; i += 4) {
    const y = Math.round(0.2126 * (data[i] ?? 0) + 0.7152 * (data[i + 1] ?? 0) + 0.0722 * (data[i + 2] ?? 0));
    counts[Math.min(255, y)] = (counts[Math.min(255, y)] ?? 0) + 1;
  }
  return counts;
}

const percent = (v: number) => `${v > 0 ? '+' : ''}${String(Math.round(v * 100))}%`;

export function EditorForm({
  media,
  start,
  photo,
}: {
  media: { id: string; name: string };
  start: PictureLook;
  /** A photo (its blurred fill on unless its look says not), not a deck's slide (off unless it says on). */
  photo: boolean;
}) {
  const [look, setLook] = useState<PictureLook>(start);
  const [before, setBefore] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The picture's own size, as this window shows it (turned by its EXIF already): kept with a turned or cropped look.
  const [natural, setNatural] = useState<PixelSize | null>(start.size ?? null);
  const frame = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number; from: PictureLook } | null>(null);
  const measured = useElementSize(frame);
  const box: PixelSize = measured.width > 0 ? measured : { width: 16, height: 9 };
  const set = (change: Partial<PictureLook>) => {
    setLook((was) => framed({ ...was, ...change }));
  };
  const shape: CropShape = look.cropShape ?? 'free';
  const fillOn = look.fill ?? photo;
  const shown = before ? PLAIN : look;
  // Cropping: the whole picture (turned and flipped), unzoomed, with the part kept marked on it.
  const drawn: PictureLook = cropping ? { ...shown, crop: undefined, zoom: 1, x: 0, y: 0 } : shown;
  const layout = natural ? editLayout(drawn, natural, box, 'contain') : null;
  const turned = natural ? turnedSize(natural, look.turn) : null;
  const crop = look.crop ?? FULL_CROP;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (cropping) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, from: look };
  };
  const letGo = () => {
    drag.current = null;
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    // Let go where this never heard it: the picture stays as it was left.
    if (!stillHeld(e, letGo)) return;
    const d = drag.current;
    const b = frame.current?.getBoundingClientRect();
    if (!d || !b || b.width === 0) return;
    set({ x: d.from.x + (e.clientX - d.x) / b.width, y: d.from.y + (e.clientY - d.y) / b.height });
  };
  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (cropping) return;
    set({ zoom: look.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1) });
  };
  const chooseShape = (next: CropShape) => {
    setLook((was) => ({
      ...was,
      cropShape: next,
      ...(turned && next !== 'free' ? { crop: cropForShape(next, turned, was.crop ?? FULL_CROP) } : {}),
    }));
  };
  const fill = () => {
    if (!natural) return;
    set({ zoom: fillZoom(shownSize(look, natural), box), x: 0, y: 0 });
  };
  const auto = async () => {
    const img = picture.current;
    if (!img) return;
    // Its levels once it is loaded (Auto pressed at once waits for it).
    await img.decode().catch(() => undefined);
    try {
      if (img.naturalWidth > 0) set(autoLevels(histogram(img)));
    } catch {
      setProblem('Auto could not read this picture: set its brightness and contrast by hand.');
    }
  };
  const save = async () => {
    // A turned or cropped picture keeps its own size with its look, so every screen places it from the first frame.
    const final = framed({ ...look, ...(hasEdit(look) && natural ? { size: natural } : {}) });
    if (hasEdit(final) && !final.size) {
      setProblem('The picture has not loaded yet: wait a moment, then save again.');
      return;
    }
    const result = await window.drashti.media.setLook(media.id, isPlain(final) ? null : final);
    if (result.ok) closePictureEditor();
    else setProblem(result.message);
  };
  // The blurred fill, as the screens draw it: here the picture itself, blurred and darker (a small window's only).
  const blurredBehind = fillOn && !cropping && !before;
  return (
    <Dialog
      title={`Picture: ${media.name}`}
      size="lg"
      onClose={closePictureEditor}
      closeLabel="Close the Picture editor"
      testId="picture-editor"
      footer={
        <>
          <Button
            onClick={() => {
              setLook(PLAIN);
              setCropping(false);
            }}
            data-testid="pe-reset-all"
          >
            As it was taken
          </Button>
          <span className="flex-1" />
          <Button onClick={closePictureEditor}>Cancel</Button>
          <Button variant="primary" data-testid="pe-save" onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-[3fr_2fr]">
        <div className="space-y-2">
          <div
            ref={frame}
            data-testid="pe-frame"
            data-a11y-picture
            data-cropping={cropping ? '' : undefined}
            {...(cropping
              ? { role: 'group', 'aria-label': `Crop ${media.name}` }
              : {
                  role: 'img',
                  'aria-label': `${media.name}, as the screens will show it. Drag to move it; scroll to zoom.`,
                })}
            className="relative aspect-video w-full cursor-grab touch-none overflow-hidden rounded-md border border-line bg-black active:cursor-grabbing"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={letGo}
            onPointerCancel={letGo}
            onLostPointerCapture={letGo}
            onWheel={onWheel}
          >
            {blurredBehind && (
              <img
                src={mediaUrl(media.id)}
                alt=""
                draggable={false}
                data-testid="pe-blurred-preview"
                className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover"
                style={{ filter: 'blur(16px) brightness(0.55)' }}
              />
            )}
            <div
              data-testid="pe-picture"
              style={{
                position: 'absolute',
                inset: 0,
                transformOrigin: '50% 50%',
                transform: frameTransform(drawn) || undefined,
                filter: lookFilter(shown) || undefined,
              }}
            >
              {layout ? (
                <div data-testid="pe-kept" style={{ ...placed(layout.frame), overflow: 'hidden' }}>
                  <img
                    ref={picture}
                    // Read for Auto: the media protocol allows it (as the stills do).
                    crossOrigin="anonymous"
                    src={mediaUrl(media.id)}
                    alt=""
                    draggable={false}
                    className="pointer-events-none"
                    style={{
                      ...placed(layout.picture),
                      objectFit: 'fill',
                      transformOrigin: '50% 50%',
                      transform: layout.transform || undefined,
                    }}
                  />
                </div>
              ) : (
                <img
                  ref={picture}
                  crossOrigin="anonymous"
                  src={mediaUrl(media.id)}
                  alt=""
                  draggable={false}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth > 0)
                      setNatural({ width: img.naturalWidth, height: img.naturalHeight });
                  }}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                />
              )}
            </div>
            {cropping && layout && turned && (
              <CropBox
                frame={frame}
                picture={layout.frame}
                crop={crop}
                change={(update) => {
                  setLook((was) => ({ ...was, crop: update(was.crop ?? FULL_CROP) }));
                }}
                shape={shape}
                turned={turned}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" data-testid="pe-before" aria-pressed={before} {...whileHeld(setBefore)}>
              Hold to see the original
            </Button>
            <span className="text-xs text-muted">{before ? 'As it was taken' : 'As it will show'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Rotate, flip and crop">
            {/* The app's own tip, not the computer's grey one (X5: two tooltip systems in one dialog). */}
            <Tooltip content="A quarter turn clockwise">
              <Button
                size="sm"
                icon={RotateCw}
                data-testid="pe-rotate"
                onClick={() => setLook((l) => turnClockwise(l))}
              >
                Rotate
              </Button>
            </Tooltip>
            <Button
              size="sm"
              icon={FlipAcross}
              data-testid="pe-flip-across"
              aria-pressed={look.flipX === true}
              onClick={() => setLook((l) => flipAcross(l))}
            >
              Flip across
            </Button>
            <Button
              size="sm"
              icon={FlipDown}
              data-testid="pe-flip-down"
              aria-pressed={look.flipY === true}
              onClick={() => setLook((l) => flipUpDown(l))}
            >
              Flip up and down
            </Button>
            <Button
              size="sm"
              icon={Crop}
              data-testid="pe-crop"
              aria-pressed={cropping}
              disabled={!natural}
              onClick={() => {
                setCropping((c) => !c);
              }}
            >
              {cropping ? 'Done cropping' : 'Crop'}
            </Button>
          </div>
          {cropping && (
            <div className="flex flex-wrap items-center gap-2">
              <CropShapes shape={shape} choose={chooseShape} />
              <Button
                size="sm"
                data-testid="pe-crop-whole"
                onClick={() => setLook(({ crop: _crop, ...rest }) => ({ ...rest, cropShape: 'free' }))}
              >
                The whole picture
              </Button>
            </div>
          )}
        </div>
        <div className="space-y-3">
          <Field label="Zoom">
            <Slider
              data-testid="pe-zoom"
              min={ZOOM.min * 100}
              max={ZOOM.max * 100}
              step={1}
              stops={{ 150: 'Half as big again', 200: 'Twice as big', 300: 'Three times as big' }}
              value={Math.round(look.zoom * 100)}
              format={(v) => `${String(v)}%`}
              onChange={(e) => {
                set({ zoom: Number(e.target.value) / 100 });
              }}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              icon={Minimize2}
              data-testid="pe-fit"
              onClick={() => set({ zoom: 1, x: 0, y: 0 })}
            >
              Fit
            </Button>
            <Button size="sm" icon={Maximize2} data-testid="pe-fill" onClick={fill}>
              Fill
            </Button>
            <Button
              size="sm"
              icon={RotateCcw}
              data-testid="pe-reset"
              onClick={() => set({ zoom: 1, x: 0, y: 0 })}
            >
              Reset
            </Button>
          </div>
          <Field label="Brightness">
            <Slider
              data-testid="pe-brightness"
              min={-50}
              max={50}
              step={1}
              value={Math.round(look.brightness * 100)}
              format={(v) => percent(v / 100)}
              onChange={(e) => {
                set({ brightness: Number(e.target.value) / 100 });
              }}
            />
          </Field>
          <Field label="Contrast">
            <Slider
              data-testid="pe-contrast"
              min={-50}
              max={50}
              step={1}
              value={Math.round(look.contrast * 100)}
              format={(v) => percent(v / 100)}
              onChange={(e) => {
                set({ contrast: Number(e.target.value) / 100 });
              }}
            />
          </Field>
          <Field label="Colour">
            <Slider
              data-testid="pe-colour"
              min={-100}
              max={100}
              step={1}
              value={Math.round(look.colour * 100)}
              format={(v) => percent(v / 100)}
              onChange={(e) => {
                set({ colour: Number(e.target.value) / 100 });
              }}
            />
          </Field>
          <Field label="Sharpness">
            <Slider
              data-testid="pe-sharpness"
              min={0}
              max={100}
              step={5}
              value={Math.round(look.sharpness * 100)}
              format={(v) => `${String(v)}%`}
              onChange={(e) => {
                set({ sharpness: Number(e.target.value) / 100 });
              }}
            />
          </Field>
          <Button icon={Wand2} data-testid="pe-auto" onClick={() => void auto()}>
            Auto
          </Button>
          <div className="space-y-1">
            <Toggle
              checked={fillOn}
              label="Blurred fill behind"
              data-testid="pe-blurred-fill"
              onChange={(on) => {
                // Kept only where it differs from the picture's own: on for a photo, off for a deck's slide.
                setLook((was) => {
                  const { fill: _fill, ...rest } = was;
                  return on === photo ? rest : { ...rest, fill: on };
                });
              }}
            />
            <p className="text-xs text-muted">
              Instead of black at the sides, a blurred copy of the picture.
            </p>
          </div>
          <p className="text-xs text-muted">
            Auto sets the brightness and contrast for you. The picture shows like this everywhere; its file is
            never changed.
          </p>
          {problem && (
            <p role="alert" className="text-sm text-danger-fg" data-testid="pe-problem">
              {problem}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
