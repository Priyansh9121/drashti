import type { CSSProperties, ReactNode } from 'react';
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { deckSlideAt } from '../../../../shared/decks/deck-show';
import type { PipPlace, SlideLayer } from '../../../../shared/engine/state';
import { languageView } from '../../../../shared/words/language-view';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../../shared/controls/looks';
import type { Lang } from '../../../../shared/slides/model';
import type { Size } from '../../../../shared/screens/scaling';
import type { ScalingMode } from '../../../../shared/screens/screens';
import { useEngine } from '../../engine/engine-store';
import { MediaStill } from '../../render/video/MediaStill';
import { namedBackground } from '../../render/wallpaper/named-background';
import { ScreenPictures } from '../../render/slide/picture-looks';
import { PlacedInParent } from '../../render/slide/Placed';
import { SlideView } from '../../render/slide/SlideView';
import { WallpaperView } from '../../render/wallpaper/WallpaperView';
import { useFirstGroupLook, useScreens } from '../../screens/screens-store';
import { cx } from '../../ui/drawing/cx';
import {
  type PreviewBehind,
  previewBehind,
  previewFrame,
  previewParts,
  type PreviewSource,
  previewState,
  previewWords,
} from './pip-preview';
import { ownNames } from '../../ui/own-names';

/*
 * Picture in Picture's preview (QA24-PIPPREVIEW-1, the owner, 26 Nov 2026: "in picture in picture, add a preview to see
 * how it looks"), in the Lower Thirds studio's way (lower-thirds/studio/StudioPreview.tsx): a picture of the screens at
 * their shape, the box over what they show now, before it goes up, with its words beside it. It follows the dialog's
 * choices as they are made (what goes in the box, where, the size, the border and corners).
 *
 * It sends nothing anywhere, and adds nothing to the show's computer: it draws stills only, as Next up's picture does
 * (operator/live/NextPreview.tsx): a picture with its look, a video's still frame, the slide with its videos as stills, the
 * wallpaper. A video input is named in its place, never opened: opening a camera here would be a second capture of it
 * on this computer whenever LIVE does not hold it already (practice, or the box's input before it goes up), for a
 * small picture LIVE shows live once it is up. The box is placed by shares of the picture and drawn with the screens' own border and corners
 * (pip-preview.ts previewFrame, the same as render/pip-box/PipLayerView.tsx PipBox), at whatever size the preview is drawn.
 * A picture for the eyes (hidden from screen readers): its words say what it shows.
 */

const FULL: CSSProperties = { position: 'absolute', inset: 0 };

/** The box's thin border's colour, as the screens draw it. */
const BORDER = 'rgba(255, 255, 255, 0.85)';
/** A stand-in's colours, as the Lower Thirds studio's plain backdrop and a still with none have them. */
const STAND_IN: CSSProperties = { ...FULL, background: '#1f2937', color: '#d1d5db' };

const pct = (n: number, of: number) => `${String((n / of) * 100)}%`;
/** Canvas pixels as a share of the picture's width (cqw: its container is the picture). */
const cq = (n: number, canvas: Size) => `calc(100cqw * ${String(n / canvas.width)})`;

/** Something named in its place: its kind's words and its name, on plain dark. */
function StandIn({ label, name, kind }: { label: string; name: string; kind: string }) {
  return (
    <div
      data-preview-named={kind}
      className="flex flex-col items-center justify-center gap-0.5 overflow-hidden px-[4%] text-center leading-tight"
      style={STAND_IN}
    >
      <span className="max-w-full truncate" style={{ fontSize: 'max(9px, 2.2cqw)' }}>
        {label}
      </span>
      {name !== '' && (
        <span className="max-w-full truncate font-bold" style={{ fontSize: 'max(9px, 2.2cqw)' }}>
          {name}
        </span>
      )}
    </div>
  );
}

/** A slide as a still, in its languages, placed in its box as the screens place it. */
function SlideStill({
  layer,
  scaling,
  languages,
}: {
  layer: SlideLayer;
  scaling: ScalingMode;
  languages: readonly Lang[] | null;
}) {
  const slide = layer.slide;
  return (
    <PlacedInParent content={slide} mode={scaling} className="absolute inset-0">
      <SlideView slide={languageView(deckSlideAt(slide, layer.step ?? 0), languages)} media="still" />
    </PlacedInParent>
  );
}

/** The chosen wallpaper, with its pictures' looks as the screens have them (as the studio's backdrop draws it). */
function WallpaperStill({ behind }: { behind: PreviewBehind }) {
  const state = behind.state;
  const looks = useMemo(() => ({ pictures: state?.pictures ?? {}, liveZoom: null }), [state?.pictures]);
  const chosen = state?.chosenWallpaper;
  if (!chosen || chosen.pictures.length === 0) return null;
  return (
    <div data-preview-behind="wallpaper" style={FULL}>
      <ScreenPictures.Provider value={looks}>
        <WallpaperView wallpaper={chosen} />
      </ScreenPictures.Provider>
    </div>
  );
}

/** What the screens show now behind the box: the background and the slide, or what shows with nothing up. */
function Behind({
  behind,
  scaling,
  languages,
}: {
  behind: PreviewBehind;
  scaling: ScalingMode;
  languages: readonly Lang[] | null;
}) {
  const { background, slide } = behind;
  const named = namedBackground(background);
  let back: ReactNode = null;
  if (named) back = <StandIn kind={named.kind} label={named.label} name={named.name} />;
  else if (background?.kind === 'color')
    back = <div data-preview-behind="color" style={{ ...FULL, background: background.color }} />;
  else if (background?.kind === 'media')
    back = (
      <div data-preview-behind="media" style={FULL}>
        <MediaStill mediaId={background.mediaId} media={background.media} fit={background.fit} />
      </div>
    );
  return (
    <>
      {named ? (
        <div data-preview-behind="named" style={FULL}>
          {back}
        </div>
      ) : (
        back
      )}
      {behind.nothing === 'wallpaper' && <WallpaperStill behind={behind} />}
      {slide && (
        <div data-preview-behind="slide" style={FULL}>
          <SlideStill layer={slide} scaling={scaling} languages={languages} />
        </div>
      )}
    </>
  );
}

/** What is in the box: a still of it, or its name. */
function InBox({
  source,
  behind,
  languages,
}: {
  source: PreviewSource;
  behind: PreviewBehind;
  languages: readonly Lang[] | null;
}) {
  switch (source.kind) {
    case 'slides':
      return behind.boxSlide ? (
        <div data-preview-in-box="slide" style={FULL}>
          {/* The slide as designed, made small: placed whole in the box. */}
          <SlideStill layer={behind.boxSlide} scaling="fit" languages={languages} />
        </div>
      ) : (
        <div data-preview-in-box="no-slide" style={FULL}>
          <StandIn kind="slides" label="The slides" name="No slide is up" />
        </div>
      );
    case 'media':
      return (
        <div data-preview-in-box="media" style={FULL}>
          <MediaStill mediaId={source.mediaId} media={source.media} fit="fit" />
        </div>
      );
    case 'input':
      return <StandIn kind="input" label="Video input:" name={source.name} />;
    case 'none':
      // Nothing to choose yet: where the box goes.
      return <StandIn kind="none" label="Picture in picture" name="" />;
  }
}

/** A small picture of the screens at their shape: cqw in it is a share of its width. */
function SmallPicture({ canvas, testId, children }: { canvas: Size; testId?: string; children: ReactNode }) {
  return (
    <div
      aria-hidden="true"
      data-a11y-picture
      data-testid={testId}
      className="relative w-full overflow-hidden rounded-md border border-line bg-black"
      style={{
        aspectRatio: `${String(canvas.width)} / ${String(canvas.height)}`,
        containerType: 'inline-size',
      }}
    >
      {children}
    </div>
  );
}

export interface PipPreviewViewProps {
  place: PipPlace;
  source: PreviewSource;
  behind: PreviewBehind;
  /** The first screen's canvas (LIVE's), the preview's shape. */
  canvas: Size;
  scaling: ScalingMode;
  /** A kirtan's languages, as the first audience group shows them (LIVE's). */
  languages: readonly Lang[] | null;
  testId: string;
  className?: string;
  /** What it shows, in a sentence under it. */
  words?: boolean;
}

/** The preview itself, from what it is given: no store, no bridge. */
export function PipPreviewView({
  place,
  source,
  behind,
  canvas,
  scaling,
  languages,
  testId,
  className,
  words = true,
}: PipPreviewViewProps) {
  const { rect, radius, line } = previewFrame(place, canvas);
  const rounded = radius > 0 ? cq(radius, canvas) : undefined;
  return (
    <div data-testid={testId} className={cx('space-y-1.5', className)}>
      <SmallPicture canvas={canvas} testId={`${testId}-picture`}>
        <Behind behind={behind} scaling={scaling} languages={languages} />
        <div
          data-testid={`${testId}-box`}
          data-pip-source={source.kind}
          data-pip-corner={place.corner ?? 'none'}
          data-pip-size={place.size}
          data-pip-rect={`${String(rect.x)},${String(rect.y)},${String(rect.width)},${String(rect.height)}`}
          data-pip-radius={radius}
          data-pip-line={line}
          style={{
            position: 'absolute',
            left: pct(rect.x, canvas.width),
            top: pct(rect.y, canvas.height),
            width: pct(rect.width, canvas.width),
            height: pct(rect.height, canvas.height),
          }}
        >
          <div style={{ ...FULL, background: '#000000', overflow: 'hidden', borderRadius: rounded }}>
            <InBox source={source} behind={behind} languages={languages} />
          </div>
          {line > 0 && (
            <div
              data-pip-border=""
              style={{
                ...FULL,
                borderRadius: rounded,
                // Never thinner than a pixel, however small the preview is drawn.
                border: `max(1px, ${cq(line, canvas)}) solid ${BORDER}`,
              }}
            />
          )}
        </div>
      </SmallPicture>
      {words && (
        <p data-testid={`${testId}-words`} className="text-xs text-muted">
          {ownNames(previewWords(place, source, behind))}
        </p>
      )}
    </div>
  );
}

/**
 * The screens' shape and the first audience group's look and languages, as LIVE draws them, and of the engine's state
 * only what a preview draws (previewParts: the owner's review, 8 Dec 2026, item 3), so nothing else the engine changes
 * draws it again.
 */
function useShown() {
  const parts = useEngine(useShallow((s) => previewParts(s.state)));
  const state = useMemo(() => previewState(parts), [parts]);
  const first = useScreens((s) => s.snapshot?.groups.flatMap((g) => g.screens)[0]);
  const audience = useFirstGroupLook('audience');
  const look = audience?.look ?? DEFAULT_LIVE_GROUP_LOOK;
  return {
    state,
    look,
    canvas: { width: first?.canvasWidth ?? 1920, height: first?.canvasHeight ?? 1080 },
    scaling: first?.scaling ?? 'fit',
    languages: look.languages,
  };
}

/** Picture in Picture…'s preview: the box as chosen, over what the screens show now. */
export function PipPreview({
  place,
  source,
  className,
  words = true,
}: Pick<PipPreviewViewProps, 'place' | 'source' | 'className' | 'words'>) {
  const { state, look, canvas, scaling, languages } = useShown();
  return (
    <PipPreviewView
      place={place}
      source={source}
      behind={previewBehind(state, look, source.kind === 'slides')}
      canvas={canvas}
      scaling={scaling}
      languages={languages}
      testId="pip-preview"
      words={words}
      {...(className ? { className } : {})}
    />
  );
}

/** What the audience's screens show now, small and in stills: the background and the slide, the wallpaper, or black. */
export function HallStill() {
  const { state, look, canvas, scaling, languages } = useShown();
  const behind = previewBehind(state, look, false);
  return (
    <SmallPicture canvas={canvas}>
      {behind.covered === null && <Behind behind={behind} scaling={scaling} languages={languages} />}
      {behind.covered === 'wallpaper' && <WallpaperStill behind={behind} />}
    </SmallPicture>
  );
}
