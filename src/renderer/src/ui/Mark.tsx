import { useId } from 'react';
import { GUJARATI_NAME } from '../../../shared/appearance/wordmark-name';
import { Art } from './Art';
import { cx } from './cx';

/*
 * Drashti's mark, the lamp (Session 26g): the flame on its tile, drawn from build/icon.svg, the one
 * source every icon is made from (src/main/mark.test.ts keeps these the same). Beside the name in the
 * header, Simple Mode and the phone pages, in the logo's own colours; lit once on the first start, on a
 * tile in the appearance's colours (Sessions 39–40); and unlit, with one wisp of smoke on arrival, in
 * empty places. Decoration only: hidden from screen readers.
 */

/** The drawing's parts, as in build/icon.svg (the tile's rect is drawn as a rect). */
export const MARK = {
  tile: { x: 100, y: 100, width: 824, height: 824, rx: 185 },
  flame: 'M512 172C566 288 690 414 690 552A178 178 0 0 1 334 552C334 414 458 288 512 172Z',
  core: 'M512 404C538 458 594 512 594 584A82 82 0 0 1 430 584C430 512 486 458 512 404Z',
  bowl: 'M262 690H762C750 792 644 852 512 852C380 852 274 792 262 690Z',
  colours: {
    tile: ['#5e1b52', '#2a0b27'],
    flame: ['#ff7a2f', '#ffc23d'],
    core: '#fff3c4',
    bowl: ['#ffd36b', '#ef9b33'],
    bowlEdge: '#370f32',
  },
} as const;

/**
 * The lit lamp's gradients, with ids of their own so two lamps on a page never share them. Its tile and halo
 * take the appearance's colours (Sessions 39–40); the flame and the bowl are the lamp's own.
 */
function Paints({ id }: { id: string }) {
  const c = MARK.colours;
  return (
    <defs>
      <linearGradient id={`${id}-tile`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: 'var(--color-panel-3)' }} />
        <stop offset="1" style={{ stopColor: 'var(--color-ink)' }} />
      </linearGradient>
      <linearGradient id={`${id}-flame`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={c.flame[0]} />
        <stop offset="1" stopColor={c.flame[1]} />
      </linearGradient>
      <linearGradient id={`${id}-bowl`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={c.bowl[0]} />
        <stop offset="1" stopColor={c.bowl[1]} />
      </linearGradient>
      <radialGradient id={`${id}-halo`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" style={{ stopColor: 'var(--color-primary)', stopOpacity: 0.32 }} />
        <stop offset="0.45" style={{ stopColor: 'var(--color-primary)', stopOpacity: 0.14 }} />
        <stop offset="1" style={{ stopColor: 'var(--color-primary)', stopOpacity: 0 }} />
      </radialGradient>
    </defs>
  );
}

/** A gradient's middle colour: halfway between its two stops (#rrggbb). */
export function middle([top, bottom]: readonly [string, string]): string {
  const channel = (hex: string, i: number) => Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round((channel(top, i) + channel(bottom, i)) / 2)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/**
 * The mark: the flame on its tile, in the logo's own colours, with nothing drawn behind it (the phone pages
 * had the lamp's light there until Session 41). Beside a name it is
 * small (24 to 36 px), where the icon's gradients do not show, so each part is filled flat with its
 * gradient's middle colour: the header is drawn again at every slide change, and gradient-filled
 * shapes there cost a computer without a graphics chip eight new ways of drawing (Session 26g, app.css
 * "Depth"). The lamp lit on the first start keeps the gradients.
 */
export function Mark({ size = 24, className }: { size?: number; className?: string }) {
  const c = MARK.colours;
  return (
    <span
      className={cx('mark-halo relative inline-grid shrink-0 place-items-center', className)}
      aria-hidden="true"
    >
      <svg width={size} height={size} viewBox="100 100 824 824" className="relative block" data-mark="">
        <rect {...MARK.tile} fill={middle(c.tile)} />
        <path d={MARK.flame} fill={middle(c.flame)} />
        <path d={MARK.core} fill={c.core} />
        <path d={MARK.bowl} fill={middle(c.bowl)} stroke={c.bowlEdge} strokeWidth={30} paintOrder="stroke" />
      </svg>
    </span>
  );
}

/**
 * The name with the mark beside it, as headers show it. With `art` (the operator window's top bar and Simple Mode's
 * header, alpha.28, ui29 P13) the mark becomes Drashti's Blender diya once it has loaded (Art.tsx): the vector mark is
 * drawn first, so the window's first drawing holds no picture. The phone pages keep the vector mark.
 */
export function WordMark({
  children = 'Drashti',
  size = 24,
  art = false,
}: {
  children?: string;
  size?: number;
  art?: boolean;
}) {
  return (
    <span className="flex items-center gap-2.5">
      {art && size === 24 ? (
        <Art slot="emblem-topbar" width={24} height={24}>
          <Mark size={size} />
        </Art>
      ) : (
        <Mark size={size} />
      )}
      <span>{children}</span>
    </span>
  );
}

/**
 * Drashti's name in Gujarati, દૃષ્ટિ, beside the heading's "Drashti" in the operator window's top bar (alpha.28,
 * Signature 3), behind a thin rule: in the brand's maroon and gold where they read on the appearance's top bar
 * (wordmark.ts, --wordmark and --wordmark-rule), else the top bar's own colours. It repeats the name, so it is
 * decoration: outside the heading, which still reads "Drashti", and hidden from screen readers. `className` holds
 * where it gives way (top-bar.ts).
 */
export function GujaratiName({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      lang="gu"
      className={cx(
        'shrink-0 border-l border-(--wordmark-rule) pl-2.5 text-sm leading-5 font-normal text-(--wordmark)',
        className,
      )}
      data-wordmark=""
    >
      {GUJARATI_NAME}
    </span>
  );
}

/**
 * The lamp lit on the first start, in parts that light in turn (the bowl, a spark, the flame from
 * the wick, its core, the halo): `lamp-lights` in app.css moves them once, over --dur-light; with
 * reduced motion it is simply lit.
 */
export function LitLamp({ size = 96, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg
      width={size * 1.7}
      height={size * 1.25}
      viewBox="-60 40 1144 1000"
      aria-hidden="true"
      className={cx('lamp-lit overflow-visible', className)}
      data-testid="lit-lamp"
    >
      <Paints id={id} />
      <circle className="lamp-halo" cx="512" cy="470" r="470" fill={`url(#${id}-halo)`} />
      <rect className="lamp-bowl" {...MARK.tile} fill={`url(#${id}-tile)`} />
      <path className="lamp-flame" d={MARK.flame} fill={`url(#${id}-flame)`} />
      <path className="lamp-core" d={MARK.core} fill={MARK.colours.core} />
      <circle className="lamp-spark" cx="512" cy="640" r="26" fill={MARK.colours.core} />
      <path
        className="lamp-bowl"
        d={MARK.bowl}
        fill={`url(#${id}-bowl)`}
        style={{ stroke: 'var(--color-ink)' }}
        strokeWidth={30}
        paintOrder="stroke"
      />
    </svg>
  );
}

/**
 * The unlit lamp of an empty place: the bowl and its wick, and one wisp of smoke as it arrives (`wisp`:
 * it is arriving; a place there since the window opened has no smoke). With `lamp` false only the wisp is drawn,
 * over the lamp's Blender picture (alpha.28 P13, ui/Art.tsx `over`).
 */
export function UnlitLamp({
  size = 64,
  className,
  wisp = true,
  lamp = true,
}: {
  size?: number;
  className?: string;
  wisp?: boolean;
  lamp?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="240 470 544 410"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={22}
      strokeLinejoin="round"
      strokeLinecap="round"
      className={cx('text-faint', className)}
      data-testid={lamp ? 'unlit-lamp' : undefined}
    >
      {lamp && <path d={MARK.bowl} />}
      {lamp && <path d="M512 690V626" />}
      {wisp && <path className="lamp-wisp" d="M512 600c-22-24 22-40 0-70" strokeWidth={14} opacity={0.6} />}
    </svg>
  );
}
