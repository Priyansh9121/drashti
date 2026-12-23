import type { CSSProperties } from 'react';
import type { Appearance } from '../../../shared/appearance/appearances';
import { APPROVED_COLOURS_30, keyMetal30 } from '../../../shared/appearance/approved-look30';
import { OWN_PREFIX } from '../../../shared/appearance/derive';
import { ownPaints31 } from '../../../shared/appearance/own-paints31';
import { hasStrips, headerImage, stripImage } from '../../../shared/appearance/vars';
import type { ZoneColours } from '../../../shared/appearance/zones';
import { cx } from '../ui/cx';
import { COMBO_DETAILS, type ComboDetail } from './combo-details';

/*
 * An appearance drawn as a small picture of the operator window (Sessions 39–40), as Themes drew a slide theme:
 * the header, the playlists with the chosen row, the slides with the live one's red border, LIVE above the live
 * picture, and Next in the primary with Back beside it. In the appearance's own colours, whatever the window's
 * is now. Flat colours only (no shadows; no gradients but the decoration's own), and a picture for screen readers
 * (the choice's name says it). Session 42: the header in its colour with the states' panel on it, the band under
 * it, headings in their colour, and the chosen row marked in the second colour. Session 44: the header's and the
 * title strips' gradients (decoration, data-decoration), each column and the layer bar in its zone's colours, and
 * a lit and an unlit layer button. alpha.28 UI pass (P6, audit/tools.md AP1): a colour combo's picture draws its one
 * detail too (appearance/combo-details.ts, held equal to styles/looks-combos.css), so the 16 no longer look alike: the
 * line under the top bar in its colour (double, dotted or plain), a pill Next, rounder or square corners, the chosen row
 * framed or underlined, bolder line-work. Drawn with flat rectangles only, as the rest of the picture is: a dotted or
 * double border would be a new way of drawing for the window (appearance-drawing.spec). alpha.31: a shiny one's picture
 * wears its own metal, as the window does: the top bar, the edge under it, the chosen row's edge and Next.
 */

function Bar({ colour, width, className }: { colour: string; width: string; className?: string }) {
  return (
    <span className={cx('block h-[3px] rounded-full', className)} style={{ background: colour, width }} />
  );
}

/** A title strip across the top of a column's picture, with its heading on it (none in Black and White). */
function Strip({
  appearance,
  width,
  zone,
}: {
  appearance: Appearance;
  width: string;
  zone?: 'left' | 'middle';
}) {
  const d = appearance.decoration;
  const tokens = appearance.combination?.tokens;
  const band = zone && tokens?.[`--zone-${zone}-band`];
  const words = zone && tokens?.[`--zone-${zone}-on-band`];
  const strips = hasStrips(appearance);
  return (
    <span
      className="-mx-[8%] -mt-[8%] flex h-[16%] min-h-[6px] items-center px-[8%]"
      data-decoration={strips ? '' : undefined}
      style={band ? { background: band } : strips ? { backgroundImage: stripImage(appearance) } : undefined}
    >
      <Bar colour={words ?? d.heading} width={width} />
    </span>
  );
}

/** A corner in the picture: as drawn, or the combo's rounder or square ones. */
function cornerOf(detail: ComboDetail | undefined, usual: string, rounder: string): string {
  if (detail?.touch === 'square-corners') return 'rounded-none';
  if (detail?.touch === 'round-corners') return rounder;
  return usual;
}

/** The line under the top bar: a combo's, plain, double or dotted, each drawn as flat rectangles on the bar's colour. */
function ComboRule({ detail, header }: { detail: ComboDetail; header: string }) {
  const { line, touch } = detail;
  if (touch === 'double-rule')
    return (
      <div
        className="flex h-[5px] shrink-0 flex-col justify-between"
        data-part="rule"
        data-rule="double"
        style={{ background: header }}
      >
        <span className="block h-[1.5px]" style={{ background: line }} />
        <span className="block h-[1.5px]" style={{ background: line }} />
      </div>
    );
  if (touch === 'dotted-rule')
    return (
      <div
        className="flex h-[3px] shrink-0 gap-[3px] overflow-hidden"
        data-part="rule"
        data-rule="dotted"
        style={{ background: header }}
      >
        {Array.from({ length: 40 }, (_, i) => (
          <span key={i} className="block h-[3px] w-[3px] shrink-0" style={{ background: line }} />
        ))}
      </div>
    );
  return <div className="h-[3px] shrink-0" data-part="rule" data-rule="plain" style={{ background: line }} />;
}

/** A shiny colour's own metal for its picture, one's own among them; none for a simple one, whose edges are plain lines. */
function metalOf(appearance: Appearance) {
  const t =
    APPROVED_COLOURS_30.find((entry) => entry.id === appearance.id)?.t ??
    (appearance.id.startsWith(OWN_PREFIX) ? ownPaints31(appearance) : undefined);
  return !t || t.ems.startsWith('var(') ? null : t;
}

export function AppearancePreview({
  appearance,
  className,
  depth = false,
}: {
  appearance: Appearance;
  className?: string;
  depth?: boolean;
}) {
  const c = appearance.colours;
  const d = appearance.decoration;
  const z = appearance.zones;
  const tokens = appearance.combination?.tokens;
  // A colour combo's one detail (AP1), drawn small; none for any other appearance.
  const detail = tokens ? undefined : COMBO_DETAILS[appearance.id];
  const touch = detail?.touch;
  // Choice cards request Depth explicitly; callers that omit it retain the flat component fallback.
  const zone = (colours: ZoneColours, side = false): CSSProperties => ({
    background: depth && side ? colours['panel-2'] : colours.panel,
    borderColor: colours.line,
    boxShadow: depth
      ? appearance.base === 'light'
        ? `inset 0 0 0 1px ${colours.line}`
        : 'inset 0 1px 0 #ffffff17'
      : undefined,
  });
  // Depth's columns are drawn by their fill and inset shadow, which forced colours drop: an edge there keeps them.
  const columnShape = cx(
    cornerOf(detail, depth ? 'rounded-[4px]' : 'rounded-[3px]', 'rounded-[7px]'),
    depth ? 'forced-colors:border' : 'border',
  );
  const raised = (colours: ZoneColours) =>
    depth ? (appearance.base === 'dark' ? colours['panel-3'] : colours.panel) : colours['panel-2'];
  const ring =
    appearance.base === 'dark' ? `color-mix(in srgb, ${c['live-edge']} 45%, transparent)` : '#d42a314b';
  const metal = metalOf(appearance);
  // The ring and the side its keys are set in (styles/buttons31.css).
  const [setTop, setRing, setSide] = keyMetal30(metal ?? undefined);
  const setIn =
    setSide === 'initial' ? undefined : `0 -1px 0 ${setTop}, 0 0 0 1px ${setRing}, 0 2px 0 1px ${setSide}`;
  // A quiet key: Back, and the show bar's.
  const quietKey = (colours: ZoneColours): CSSProperties => ({
    background: raised(colours),
    borderColor: colours.field,
    // A colour whose keys have an enamel of their own (the black and white Ultra Pro Max).
    ...(metal && 'k2' in metal && { background: metal.k2 }),
    ...(setIn && { borderColor: 'transparent', boxShadow: setIn }),
  });
  const gradient = headerImage(appearance);
  // The chosen row's mark: an edge all round, or a combo's thicker frame or line under it.
  const chosenMark: CSSProperties =
    touch === 'chosen-frame'
      ? { borderColor: d.second, boxShadow: `inset 0 0 0 1px ${d.second}` }
      : touch === 'chosen-underline'
        ? { borderColor: 'transparent', boxShadow: `inset 0 -2px 0 ${d.second}` }
        : { borderColor: d.second };
  const row = cornerOf(detail, 'rounded-[2px]', 'rounded-[4px]');
  const button = touch === 'pill-next' ? 'rounded-full' : cornerOf(detail, 'rounded-[3px]', 'rounded-[6px]');
  const layerEdge = touch === 'bold-icons' ? 'border-2' : 'border';
  return (
    <div
      aria-hidden="true"
      data-a11y-picture=""
      data-testid="appearance-preview"
      data-look={depth ? 'depth' : undefined}
      data-combo-touch={touch}
      className={cx('flex aspect-video w-full flex-col overflow-hidden rounded-md border', className)}
      style={{ background: c.ink, borderColor: c['line-strong'] }}
    >
      <div
        className={cx('flex h-[13%] shrink-0 items-center gap-[4%] px-[4%]', !detail && 'border-b')}
        data-part="header"
        data-metal={metal ? '' : undefined}
        data-decoration={gradient === 'none' ? undefined : ''}
        style={{
          backgroundColor: d.header,
          backgroundImage: gradient === 'none' ? undefined : gradient,
          ...(metal && { '--picture-bar': metal.hdi }),
          borderColor: c.line,
        }}
      >
        <Bar colour={d['on-header']} width="16%" />
        <span className="block h-[46%] w-[30%] rounded-[2px]" style={{ background: c.panel }} />
        <Bar colour={d['on-header-muted']} width="10%" className="ml-auto" />
      </div>
      {detail && <ComboRule detail={detail} header={d.header} />}
      {metal && (
        <span
          className="block h-[2px] shrink-0"
          data-part="metal"
          style={{ backgroundImage: `linear-gradient(90deg,${metal.ems})` }}
        />
      )}
      {d.band.length > 0 && (
        <div className="flex h-[3px] shrink-0" data-testid="appearance-preview-band">
          {d.band.map((colour, i) => (
            <span key={i} className="block flex-1" style={{ background: colour }} />
          ))}
        </div>
      )}
      <div
        className="flex min-h-0 flex-1 gap-[2.5%] p-[2.5%]"
        style={{ background: depth ? c.ink : z.middle.ink }}
      >
        <div
          className={cx('flex w-[24%] flex-col gap-[6%] overflow-hidden p-[4%]', columnShape)}
          data-part="left"
          style={zone(z.left, true)}
        >
          <Strip appearance={appearance} width="60%" zone="left" />
          <span
            className={cx('block h-[14%] border', row)}
            data-part="chosen"
            style={{
              background: tokens?.['--zone-left-selected'] ?? z.left['panel-3'],
              ...chosenMark,
              ...(metal && {
                borderColor: 'transparent',
                backgroundImage: `linear-gradient(180deg,${metal.eds})`,
                backgroundSize: '3px 100%',
                backgroundRepeat: 'no-repeat',
                backgroundOrigin: 'border-box',
              }),
            }}
          />
          <span className={cx('block h-[14%]', row)} style={{ background: raised(z.left) }} />
          <span className={cx('block h-[14%]', row)} style={{ background: raised(z.left) }} />
        </div>
        <div
          className={cx('flex flex-1 flex-col gap-[5%] overflow-hidden p-[4%]', columnShape)}
          data-part="middle"
          style={zone(z.middle)}
        >
          <Strip appearance={appearance} width="30%" zone="middle" />
          <div className="grid grid-cols-3 content-start gap-[5%]">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span
                key={i}
                className={cx('block aspect-video border', row)}
                style={{
                  background: tokens?.['--zone-middle-card'] ?? '#000000',
                  borderColor: i === 1 ? (tokens?.['--frame-live-on-card'] ?? c['live-edge']) : z.middle.line,
                }}
              />
            ))}
          </div>
        </div>
        <div
          className={cx('flex w-[30%] flex-col gap-[6%] overflow-hidden p-[4%]', columnShape)}
          data-part="right"
          style={zone(z.right, true)}
        >
          <Bar colour={tokens?.['--zone-right-text'] ?? d.second} width="40%" />
          <span
            className={cx('self-start px-[6%] text-[7px] leading-[11px] font-bold text-white', row)}
            style={{ background: c.live, color: tokens?.['--zone-right-on-live-label'] }}
          >
            LIVE
          </span>
          <span
            className={cx('block aspect-video border', row)}
            data-part="live"
            style={{
              background: '#000000',
              borderColor: c['live-edge'],
              boxShadow: depth ? `0 0 0 1px ${ring}` : undefined,
            }}
          />
          <div className="mt-auto flex gap-[6%]">
            <span
              className={cx('block h-[14px] w-[34%] border', button)}
              data-part="back"
              style={quietKey(z.right)}
            />
            <span
              className={cx('flex h-[14px] flex-1 items-center justify-center text-[7px] font-bold', button)}
              data-part="next"
              style={{
                background: tokens?.['--zone-right-text'] ?? c.primary,
                color: tokens?.['--zone-right-surface'] ?? c['on-primary'],
                ...(metal && {
                  backgroundImage: metal.acbi,
                  boxShadow: setIn ?? `inset 0 1px 0 ${metal.kg}, 0 2px 0 ${metal.kf}`,
                }),
              }}
            >
              Next
            </span>
          </div>
        </div>
      </div>
      {/* The show bar in its zone's colours: three of its keys, 2 px up for the side each stands on. */}
      <div
        className="flex h-[10%] shrink-0 items-center gap-[2%] border-t px-[2.5%] pb-[2px]"
        data-part="bar"
        style={{ background: z.bar.panel, borderColor: z.bar.line }}
      >
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={cx('block h-[60%] w-[10%]', button, layerEdge)}
            data-part="bar-key"
            style={quietKey(z.bar)}
          />
        ))}
      </div>
    </div>
  );
}
