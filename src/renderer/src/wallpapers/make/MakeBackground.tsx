import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BACKGROUND_KINDS,
  type BackgroundColours,
  type BackgroundKind,
  BACKGROUNDS,
  COLOURS,
  coloursOf,
  FROM_A_PICTURE,
} from '../../../../shared/wallpapers/made-backgrounds';
import { mediaUrl } from '../../../../shared/video-and-sound/media';
import { MediaPicker } from '../../editor/tools/MediaPicker';
import { Button } from '../../ui/buttons/Button';
import { cx } from '../../ui/drawing/cx';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Image as PictureIcon, Shuffle } from '../../ui/drawing/icons';
import { Progress } from '../../ui/numbers/Progress';
import { radioKeys, radioTabIndex } from '../../ui/buttons/radio';
import { Truncate } from '../../ui/lists/Truncate';
import { WaitWords } from '../../ui/numbers/Waiting';
import { swatch, WORDS, wordsOn } from './colours';
import { madeSize } from './made-size';
import { Painter } from './painter';
import './make-background.css';

/*
 * Make a background (alpha.31, the owner's 22 textures): the 22, each painted small by the code that paints the hall's;
 * the chosen one large, with words on it as a kirtan's stand; its colours; Another one; and Use it, which paints it at
 * the screens' size and keeps it in the library as a picture like any other (main/library/media/made-backgrounds.ts).
 */

const TILE = { width: 480, height: 270 };
const SAMPLE_WIDTH = 1280;
/** The largest a library picture is read at to paint from: only its shapes and its light are used. */
const FROM_MAX = 960;

/** Which painting of its kind and which colours a tile stands at. */
interface Choice {
  colours: BackgroundColours;
  seed: number;
}
const FIRST_SEED = 7;
const firstChoice = (kind: BackgroundKind): Choice => ({
  colours: coloursOf(kind)[0] ?? 'blue',
  seed: FIRST_SEED,
});

interface FromPicture {
  name: string;
  data: ImageData;
}

/** A library picture's pixels, small; null when it cannot be read. */
async function readPicture(mediaId: string): Promise<ImageData | null> {
  const img = new Image();
  // CORS, so the canvas can be read back (the media scheme allows it for Drashti's pages).
  img.crossOrigin = 'anonymous';
  img.src = mediaUrl(mediaId);
  try {
    await img.decode();
    const k = Math.min(1, FROM_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = new OffscreenCanvas(
      Math.max(2, Math.round(img.naturalWidth * k)),
      Math.max(2, Math.round(img.naturalHeight * k)),
    );
    const pen = canvas.getContext('2d');
    if (!pen) return null;
    pen.drawImage(img, 0, 0, canvas.width, canvas.height);
    return pen.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return null;
  }
}

/** A painted picture on the page. */
function Painted({ bitmap, className }: { bitmap: ImageBitmap; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const on = canvas.current;
    if (!on) return;
    on.width = bitmap.width;
    on.height = bitmap.height;
    on.getContext('2d')?.drawImage(bitmap, 0, 0);
  }, [bitmap]);
  return <canvas ref={canvas} aria-hidden="true" className={cx('absolute inset-0 size-full', className)} />;
}

const groundOf = (colours: BackgroundColours) => ({
  background: `linear-gradient(160deg, ${swatch(colours).join(', ')})`,
});

function Tile({
  kind,
  choice,
  chosen,
  index,
  painter,
  from,
  onChoose,
}: {
  kind: BackgroundKind;
  choice: Choice;
  chosen: boolean;
  index: number;
  painter: Painter;
  from: ImageData | null;
  onChoose: () => void;
}) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const { colours, seed } = choice;
  useEffect(() => {
    painter.show(kind, { ask: { kind, colours, seed, ...TILE }, from }).then(
      (painted) => {
        if (painted) setBitmap(painted);
      },
      // Its colours stand there in its place.
      () => undefined,
    );
  }, [painter, kind, colours, seed, from]);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={chosen}
      tabIndex={radioTabIndex(chosen, index, true)}
      data-testid="background-tile"
      data-kind={kind}
      data-painted={bitmap ? '' : undefined}
      className="made-tile"
      onClick={onChoose}
    >
      <span className="made-tile-picture" style={groundOf(colours)}>
        {bitmap && <Painted bitmap={bitmap} className="made-arrives" />}
      </span>
      <span className="made-tile-name">{BACKGROUNDS[kind]}</span>
    </button>
  );
}

export function MakeBackground({
  presentationId = null,
  shape,
  onUse,
  onClose,
}: {
  /** The presentation whose slide it is for; left out for a wallpaper. */
  presentationId?: string | null;
  /** The slide's shape. */
  shape?: { width: number; height: number };
  /** Its picture is in the library: puts it where the volunteer came from. */
  onUse: (mediaId: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const [painter] = useState(() => new Painter());
  const [kind, setKind] = useState<BackgroundKind>('hills');
  const [choices, setChoices] = useState<Partial<Record<BackgroundKind, Choice>>>({});
  const [from, setFrom] = useState<FromPicture | null>(null);
  const [picking, setPicking] = useState(false);
  const [size, setSize] = useState(() => madeSize(null, shape));
  // The last two samples: the new one comes up over the one before it.
  const [samples, setSamples] = useState<{ id: number; bitmap: ImageBitmap }[]>([]);
  /** How far the hall's picture is painted, 0 to 1, or that it goes into the library; null while none is made. */
  const [making, setMaking] = useState<number | 'keeping' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const open = useRef(true);
  const keeping = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      painter.stop();
      // Not wanted any more: it leaves the library again, or never comes there while another import is before it.
      if (keeping.current) void window.drashti.library.keepBackground(null, presentationId);
    };
  }, [painter, presentationId]);
  useEffect(() => {
    void window.drashti.screens.get().then(
      (screens) => {
        setSize(madeSize(screens, shape));
      },
      () => undefined,
    );
  }, [shape]);

  const choice = choices[kind] ?? firstChoice(kind);
  const { colours, seed } = choice;
  const takesPicture = FROM_A_PICTURE.includes(kind);
  const data = takesPicture ? (from?.data ?? null) : null;
  const ask = useMemo(() => ({ kind, colours, seed }), [kind, colours, seed]);
  const sampleHeight = Math.round((SAMPLE_WIDTH * size.height) / size.width);
  useEffect(() => {
    painter
      .show('sample', { ask: { ...ask, width: SAMPLE_WIDTH, height: sampleHeight }, from: data }, true)
      .then(
        (bitmap) => {
          if (bitmap) setSamples((were) => [...were.slice(-1), { id: (were.at(-1)?.id ?? 0) + 1, bitmap }]);
        },
        () => {
          setProblem('This background could not be painted. Try another one.');
        },
      );
  }, [painter, ask, sampleHeight, data]);

  const change = (to: Partial<Choice>) => {
    setProblem(null);
    setChoices((all) => ({ ...all, [kind]: { ...choice, ...to } }));
  };
  const choose = (to: BackgroundKind) => {
    setProblem(null);
    setKind(to);
  };
  const use = async () => {
    setProblem(null);
    setMaking(0);
    try {
      const jpeg = await painter.keep({ ask: { ...ask, ...size }, from: data }, setMaking);
      if (!jpeg) return;
      setMaking('keeping');
      keeping.current = true;
      const kept = await window.drashti.library.keepBackground(
        { kind, colours, jpeg: new Uint8Array(jpeg) },
        presentationId,
      );
      keeping.current = false;
      if (!open.current) return;
      if (!kept.ok) setProblem(kept.message);
      else if (kept.mediaId) {
        await onUse(kept.mediaId);
        onClose();
      }
    } catch {
      setProblem('The background could not be made. Try again.');
    } finally {
      keeping.current = false;
      setMaking(null);
    }
  };

  const families = coloursOf(kind);
  const busy = making !== null;
  const painting = `Painting it at ${String(size.width)} by ${String(size.height)}`;
  const words = wordsOn(colours);
  return (
    <>
      <Dialog
        title="Make a background"
        size="full"
        className="made-window"
        testId="make-background"
        onClose={onClose}
        bodyClassName="made-body"
        note={
          problem ? (
            <span role="alert">{problem}</span>
          ) : making !== null ? (
            <span role="status">
              <WaitWords kind={making === 'keeping' ? 'files' : 'making'}>
                {making === 'keeping' ? 'Putting it into the library…' : `${painting}…`}
              </WaitWords>
            </span>
          ) : undefined
        }
        footer={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" data-testid="background-use" busy={busy} onClick={() => void use()}>
              {busy ? 'Making it…' : 'Use it'}
            </Button>
          </>
        }
      >
        <div
          role="radiogroup"
          aria-label="Background"
          className="made-tiles"
          inert={busy}
          onKeyDown={radioKeys(BACKGROUND_KINDS, kind, choose)}
        >
          {BACKGROUND_KINDS.map((k, i) => (
            <Tile
              key={k}
              kind={k}
              index={i}
              choice={choices[k] ?? firstChoice(k)}
              chosen={k === kind}
              painter={painter}
              from={FROM_A_PICTURE.includes(k) ? (from?.data ?? null) : null}
              onChoose={() => {
                choose(k);
              }}
            />
          ))}
        </div>
        <div className="made-side">
          <div
            className="made-sample"
            data-testid="background-sample"
            data-painted={samples.at(-1)?.id}
            style={{ ...groundOf(colours), '--shape': size.width / size.height } as CSSProperties}
          >
            {samples.map(({ id, bitmap }) => (
              <Painted key={id} bitmap={bitmap} className="made-arrives" />
            ))}
            <p className="made-words" data-own-colours="" data-words={words} style={{ color: WORDS[words] }}>
              Words stand here
              <span>and are easy to read from the last row</span>
            </p>
            {typeof making === 'number' && (
              <Progress value={making} label={painting} className="made-progress" />
            )}
          </div>
          <div className="made-line">
            <h3 className="made-name">{BACKGROUNDS[kind]}</h3>
            <Button
              icon={Shuffle}
              data-testid="background-another"
              disabled={busy}
              onClick={() => {
                change({ seed: seed + 1 });
              }}
            >
              Another one
            </Button>
          </div>
          <div className="made-line">
            <span className="made-label" id="made-colours">
              Colours: {COLOURS[colours]}
              {words === 'dark' && ', for dark words'}
            </span>
            <div
              role="radiogroup"
              aria-labelledby="made-colours"
              className="made-colours"
              onKeyDown={radioKeys(families, colours, (to) => {
                change({ colours: to });
              })}
            >
              {families.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={c === colours}
                  aria-label={COLOURS[c]}
                  title={COLOURS[c]}
                  tabIndex={radioTabIndex(c === colours, i, true)}
                  disabled={busy}
                  data-testid="background-colours"
                  data-colours={c}
                  className="made-colour"
                  onClick={() => {
                    change({ colours: c });
                  }}
                >
                  <span data-own-colours="" style={groundOf(c)} />
                </button>
              ))}
            </div>
          </div>
          {takesPicture && (
            <div className="made-line">
              {from ? (
                <Truncate text={`From “${from.name}”`} className="made-label min-w-0 flex-1" />
              ) : (
                <span className="made-label">It can be made from a picture of yours.</span>
              )}
              <div className="flex shrink-0 gap-2">
                {from && (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setFrom(null);
                    }}
                  >
                    Without it
                  </Button>
                )}
                <Button
                  size="sm"
                  icon={PictureIcon}
                  disabled={busy}
                  data-testid="background-from"
                  onClick={() => {
                    setPicking(true);
                  }}
                >
                  {from ? 'Another picture…' : 'From a picture…'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </Dialog>
      {picking && (
        <MediaPicker
          title="Choose a picture to make it from"
          picturesOnly
          playableOnly
          onClose={() => {
            setPicking(false);
          }}
          onChoose={(media) => {
            setPicking(false);
            void readPicture(media.id).then((pixels) => {
              if (pixels) setFrom({ name: media.name, data: pixels });
              else setProblem('That picture could not be read. Choose another.');
            });
          }}
        />
      )}
    </>
  );
}
