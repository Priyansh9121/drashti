import { useCallback, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { controls30 } from '../../../../../shared/lower-thirds/templates/lower-third-controls';
import {
  lowerThirdDesign30,
  lowerThirdFrame30,
  type LowerThirdPhase30,
} from '../../../../../shared/lower-thirds/lifecycle/lower-third-clock';
import type { LowerThirdLook } from '../../../../../shared/lower-thirds/lower-thirds';
import { useFontArrivals } from '../../letters/font-arrivals';
import { textLang } from '../../letters/lang';
import { letGoWhenGone } from '../max/gpu-release';
import { ltFontArrivals29 } from '../motion/lt-motion-overlay-29';
import { ReadingPlane } from '../ReadingPlane';
import { clamp, easeInOut, easeOut, mix, part, smooth, type FilmColours, type FilmFrame } from './film';
import { FILMS } from './films';
import { layOut } from './fit';
import { type Coming, comingAfter, LATE_MS, momentOf, PLAIN_MS } from './late';
import { takeFilmStage } from './stage';

/*
 * A lower third with a story of its own on a screen (lower-third/films/film.ts): its words, always the page's own text and always
 * straight, and behind them its drawing by the graphics chip (lower-third/films/stage.ts), or the same plate drawn plainly where
 * there is none. Painted from the view's frame loop and at every drawing, by the show's clock alone.
 */

/** A logo without a place of its own in the design, and the space after it. */
const LOGO = 92;
const LOGO_GAP = 26;
/** From the picture's sides, as a share of its width. */
const SIDE = 0.05;
/** A change of name: the old words go, the plate finds its new width, the new ones come. */
const OLD_GO = [0, 300] as const;
const GLIDE = [160, 640] as const;
const NEW_COME = [440, 880] as const;

/** Asked for with this piece (films-load.ts). */
export { drawFilmsAhead } from './ahead';

const u = (units: number) => `calc(var(--film) * ${units.toFixed(3)})`;

export function FilmLowerThird({
  id,
  lines,
  previousLines,
  phase,
  elapsedMs,
  reducedMotion = false,
  onPainter,
  userLogo,
  layerId,
  viewPhase,
  look,
  gpu,
  live = false,
  lift = 0,
}: {
  id: string;
  lines: readonly string[];
  previousLines?: readonly string[] | undefined;
  phase: LowerThirdPhase30;
  elapsedMs: number;
  reducedMotion?: boolean;
  /** Told how to draw a later moment; that says false once nothing more moves. */
  onPainter?: (paint: ((elapsed: number) => boolean) | null, idle?: boolean) => void;
  userLogo?: ReactNode;
  layerId?: string;
  viewPhase?: 'in' | 'still' | 'out';
  look: LowerThirdLook;
  /** Whether this page may draw with a graphics chip here. */
  gpu: boolean;
  /** Its clock runs: it is shown, not looked at in one moment. */
  live?: boolean;
  /** Pixels kept clear along the bottom. */
  lift?: number;
}) {
  const film = FILMS[id];
  const design = lowerThirdDesign30(id);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawnOn = useCallback((el: HTMLCanvasElement | null) => {
    canvas.current = el;
    const gone = letGoWhenGone(el);
    return () => {
      canvas.current = null;
      gone?.();
    };
  }, []);
  const card = useRef<HTMLDivElement>(null);
  const stage = useRef<ReturnType<typeof takeFilmStage>>(null);
  const typed = look.designTypography === false;
  const fonts = useFontArrivals(ltFontArrivals29(typed ? look.font : (film?.font ?? null)));
  const { scale, opacity } = controls30(look);
  const { align } = look;
  const logo = userLogo !== undefined;
  const changing = phase === 'next';
  const old = changing ? previousLines : undefined;
  const laid = useMemo(() => {
    if (!film) return null;
    const most = (1920 * (1 - 2 * SIDE)) / scale;
    const before = film.lead ?? (logo ? LOGO + LOGO_GAP : 0);
    const of = (words: readonly string[]) =>
      layOut(film, words, most, before, align, typed ? { font: look.font, weight: look.weight } : undefined);
    return { now: of(lines), old: old ? of(old) : null, fonts };
  }, [film, scale, align, logo, typed, look.font, look.weight, lines, old, fonts]);
  const colours = useMemo(
    (): FilmColours =>
      look.designColours === false || !film
        ? { ground: look.band, ink: look.text, light: look.accent ?? '#d4af37' }
        : film.colours,
    [film, look.designColours, look.band, look.text, look.accent],
  );
  const wide = laid ? Math.max(laid.now.w, laid.old?.w ?? 0) : 0;
  const high = laid ? Math.max(laid.now.h, laid.old?.h ?? 0) : 0;
  /** How far a plate so wide stands from the picture's own sides. */
  const margins = (w: number) => {
    const free = 1920 / scale - w;
    const side = (1920 * SIDE) / scale;
    const left = align === 'left' ? side : align === 'right' ? free - side : free / 2;
    return { left, right: free - left };
  };
  const [above = 0, right = 0, below = 0, left = 0] = film?.bleed ?? [];
  const ahead = Math.min(left, margins(wide).left);
  const after = Math.min(right, margins(wide).right);
  const size = { w: wide + ahead + after, h: high + above + below };
  /** Screen pixels to a unit, measured once a drawing. */
  const pixels = useRef(1);
  /** The next frame's asking, while its drawing is made ready. */
  const again = useRef(0);
  /** How it comes (null: not yet known), and how far it has come (ms). */
  const coming = useRef<{ how: Coming | null; to: number }>({ how: null, to: 0 });
  /** The moment drawn last. */
  const last = useRef(0);

  const paint = (elapsed: number): boolean => {
    const at = root.current;
    if (!film || !design || !laid || !at) return false;
    cancelAnimationFrame(again.current);
    last.current = elapsed;
    const its = coming.current;
    const comes = live && phase === 'in';
    if (comes) {
      // Shown anew, it is asked anew.
      if (elapsed < its.to) its.how = null;
      its.to = elapsed;
    }
    const moment = comes ? momentOf(its.how, elapsed, design.inMs) : elapsed;
    const clock = lowerThirdFrame30(design, phase, moment, reducedMotion);
    const next = clock.phase === 'next' && laid.old !== null;
    const t = clock.timeMs;
    const glide = next ? easeInOut(part(t, ...GLIDE)) : 1;
    const [w, h] = laid.old
      ? [mix(laid.old.w, laid.now.w, glide), mix(laid.old.h, laid.now.h, glide)]
      : [laid.now.w, laid.now.h];
    const oldWords = next && t < NEW_COME[0];
    const resting = clock.phase === 'rest' || clock.phase === 'next';
    const frame: FilmFrame = {
      phase: clock.phase === 'next' ? 'rest' : clock.phase,
      ms: resting ? 0 : t,
      inMs: design.inMs,
      outMs: design.outMs ?? design.inMs,
      box: {
        x: ahead + (align === 'left' ? 0 : (wide - w) / (align === 'centre' ? 2 : 1)),
        y: above + high - h,
        w,
        h,
      },
      margin: margins(w),
      colours,
      opacity,
      words: oldWords && laid.old ? laid.old : laid.now,
      logo,
      said: next ? (oldWords ? 1 - part(t, ...OLD_GO) : part(t, ...NEW_COME)) : 1,
    };
    let drawn =
      its.how === 'plain'
        ? 'card'
        : ((canvas.current && stage.current?.draw(film, frame, size, pixels.current, canvas.current)) ??
          'card');
    if (comes) its.how = comingAfter(its.how, drawn === 'waiting', elapsed);
    // In the place of another there is no empty moment.
    else if (live && phase === 'next' && drawn === 'waiting') its.how = 'plain';
    let there = 1;
    if (its.how === 'plain') {
      drawn = 'card';
      if (comes) {
        // It fades in where it stands.
        Object.assign(frame, { phase: 'rest', ms: 0 });
        there = smooth(part(elapsed, LATE_MS, LATE_MS + PLAIN_MS));
      }
    }
    // Not ready yet: nothing of it, plate or words, and the next frame asks again.
    if (drawn === 'waiting') {
      again.current = requestAnimationFrame(() => {
        paint(elapsed);
      });
    }
    at.dataset['film'] = drawn === 'drawn' ? 'graphics' : drawn;
    if (canvas.current) canvas.current.style.visibility = drawn === 'drawn' ? '' : 'hidden';
    if (card.current) {
      const { style } = card.current;
      style.visibility = drawn === 'card' ? '' : 'hidden';
      // Without a chip: the plate opens from its start and closes to it, the same time under way.
      const open =
        frame.phase === 'in'
          ? easeOut(part(t, 0, frame.inMs * 0.5))
          : frame.phase === 'out'
            ? 1 - easeInOut(part(t, frame.outMs * 0.3, frame.outMs))
            : 1;
      style.width = u(w);
      style.height = u(h);
      style.left = u(frame.box.x - ahead);
      style.opacity = String(opacity * there * smooth(clamp(open * 3)));
      style.clipPath =
        open >= 1
          ? ''
          : `inset(-20% ${((1 - open) * 100 * (align === 'right' ? 0 : 1)).toFixed(2)}% -20% ${((1 - open) * 100 * (align === 'right' ? 1 : 0)).toFixed(2)}%)`;
    }
    for (const el of at.querySelectorAll<HTMLElement>('[data-film-line]')) {
      const line = Number(el.dataset['filmLine']);
      const going = el.dataset['filmOld'] !== undefined;
      const pose = !next
        ? film.words(frame, line)
        : going
          ? { opacity: 1 - smooth(part(t, ...OLD_GO)), y: -8 * smooth(part(t, ...OLD_GO)) }
          : {
              opacity: smooth(part(t, NEW_COME[0] + line * 50, NEW_COME[1])),
              y: 10 * (1 - easeOut(part(t, NEW_COME[0] + line * 50, NEW_COME[1]))),
            };
      const { from = 0, to = 1, x = 0, y = 0 } = pose;
      const seen = drawn === 'waiting' ? 0 : pose.opacity * there;
      el.style.opacity = seen >= 1 ? '' : String(Math.max(0, seen));
      el.style.transform = x || y ? `translate(${u(x)}, ${u(y)})` : '';
      // Uncovered with a soft edge an eighth of the line wide.
      const edge = (share: number) => (share * 112.5 - 12.5).toFixed(2);
      el.style.maskImage =
        from <= 0 && to >= 1
          ? ''
          : `linear-gradient(90deg, transparent ${edge(from)}%, #000 ${(Number(edge(from)) + (from <= 0 ? 0 : 12.5)).toFixed(2)}%, #000 ${edge(to)}%, transparent ${(Number(edge(to)) + 12.5).toFixed(2)}%)`;
    }
    const picture = at.querySelector<HTMLElement>('[data-lt30-user-logo]');
    if (picture) {
      const { opacity: clear, y = 0 } = next ? { opacity: 1 } : film.words(frame, 0);
      const seen = drawn === 'waiting' ? 0 : clear * there;
      picture.style.opacity = seen >= 1 ? '' : String(Math.max(0, seen));
      picture.style.transform = y ? `translateY(${u(y)})` : '';
    }
    return clock.phase !== 'rest' || drawn === 'waiting';
  };

  useLayoutEffect(() => {
    if (!gpu) return;
    const taken = takeFilmStage();
    stage.current = taken;
    return () => {
      stage.current = null;
      taken?.leave();
    };
  }, [gpu]);
  useLayoutEffect(() => {
    const box = canvas.current?.getBoundingClientRect();
    if (box && box.width > 0) pixels.current = (box.width / size.w) * devicePixelRatio;
    onPainter?.(paint, film !== undefined);
    paint(elapsedMs);
    // Taken from the graphics chip its canvas is empty, and at rest no later frame would draw the words' ground again.
    const anew = () => {
      paint(last.current);
    };
    const on = canvas.current;
    on?.addEventListener('contextlost', anew);
    on?.addEventListener('contextrestored', anew);
    return () => {
      on?.removeEventListener('contextlost', anew);
      on?.removeEventListener('contextrestored', anew);
      cancelAnimationFrame(again.current);
      onPainter?.(null);
    };
  });
  if (!film || !laid) return null;

  const words = (of: NonNullable<typeof laid.old>, going: boolean) =>
    [...new Set(of.rows.map((row) => row.line))].map((line) => {
      const rows = of.rows.filter((row) => row.line === line);
      const first = rows[0];
      if (!first) return null;
      const x = Math.min(...rows.map((row) => row.x)) - 12;
      const half = first.size * 0.68;
      const top = first.baseline - first.size * 0.36 - half;
      return (
        <div
          key={`${going ? 'old' : 'now'}${String(line)}`}
          data-film-line={line}
          data-film-old={going ? '' : undefined}
          lang={textLang(first.text)}
          style={{
            position: 'absolute',
            left: u(x),
            top: u(top),
            width: u(Math.max(...rows.map((row) => row.width)) + 24),
            height: u((rows.length - 1) * first.size * 1.36 + half * 2),
            ...film.line(colours, line),
          }}
        >
          {rows.map((row, i) => (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: u(row.x - x),
                // Its letters' foot where the drawing has it: the line box's middle is (ascent - descent) / 2 above.
                top: u(i * first.size * 1.36),
                height: u(first.size * 1.36),
                lineHeight: u(first.size * 1.36),
                whiteSpace: 'pre',
                direction: row.direction,
                fontFamily: row.family,
                fontWeight: row.weight,
                fontSize: u(row.size),
                letterSpacing: row.spacing ? `${String(row.spacing)}em` : undefined,
              }}
            >
              {row.text}
            </div>
          ))}
        </div>
      );
    });
  const picture = film.lead ? film.lead * 0.5 : LOGO;
  return (
    <div
      ref={root}
      data-lt30={id}
      data-lt-style={look.style}
      data-lt-font={look.font}
      data-lt-template-phase={changing ? 'takeover' : phase === 'rest' ? 'hold' : phase}
      data-testid="lower-third-layer"
      data-lt-id={layerId ?? id}
      data-lt-phase={viewPhase ?? (phase === 'rest' || changing ? 'still' : phase)}
      style={{ position: 'absolute', inset: 0, containerType: 'size' }}
    >
      <ReadingPlane lines={lines} />
      <div
        aria-hidden="true"
        style={
          {
            '--film': `calc(min(100cqw / 1920, 100cqh / 1080) * ${String(scale)})`,
            position: 'absolute',
            left: `${String(SIDE * 100)}%`,
            right: `${String(SIDE * 100)}%`,
            bottom: `max(${String(look.bottom)}%, ${String(lift)}px)`,
            display: 'flex',
            justifyContent: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
          } as CSSProperties
        }
      >
        <div style={{ position: 'relative', flex: 'none', width: u(wide), height: u(high) }}>
          <canvas
            ref={drawnOn}
            style={{
              position: 'absolute',
              left: u(-ahead),
              top: u(-above),
              width: u(size.w),
              height: u(size.h),
            }}
          />
          <div ref={card} style={{ position: 'absolute', bottom: 0, ...film.card(colours, logo) }} />
          {(
            [
              [laid.old, true],
              [laid.now, false],
            ] as const
          ).map(
            ([of, going]) =>
              of && (
                <div
                  key={String(going)}
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    left: u(align === 'left' ? 0 : (wide - of.w) / (align === 'centre' ? 2 : 1)),
                    width: u(of.w),
                    height: u(of.h),
                  }}
                >
                  {words(of, going)}
                  {!going && userLogo && (
                    <div
                      data-lt30-user-logo
                      data-lt-logo=""
                      style={{
                        position: 'absolute',
                        left: u(film.pad[3] + (film.lead ? (film.lead - picture) / 2 : 0)),
                        top: u((of.h - picture) / 2),
                        width: u(picture),
                        height: u(picture),
                      }}
                    >
                      {userLogo}
                    </div>
                  )}
                </div>
              ),
          )}
        </div>
      </div>
    </div>
  );
}
