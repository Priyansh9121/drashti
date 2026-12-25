import type { CSSProperties } from 'react';
import type { Appearance } from '../../../shared/appearance/colours/appearances';
import {
  APPROVED_COLOURS_30,
  keyMetal30,
  type ApprovedColour30,
} from '../../../shared/appearance/colours/approved-look';
import { OWN_PREFIX } from '../../../shared/appearance/colours/derive';
import { ownPaints31 } from '../../../shared/appearance/colours/own-paints';
import { hasStrips, headerImage, stripImage } from '../../../shared/appearance/colours/vars';
import type { ZoneColours } from '../../../shared/appearance/colours/zones';
import { contrastRatio } from '../../../shared/words/contrast';
import { cx } from '../ui/drawing/cx';

/*
 * An appearance drawn as a small picture of the operator window (Sessions 39–40), as Themes drew a slide theme:
 * the header, the playlists with the chosen row, the slides with the live one's red border, LIVE above the live
 * picture, and Next in the primary with Back beside it. In the appearance's own colours, whatever the window's
 * is now. Flat colours only (no shadows; no gradients but the decoration's own), and a picture for screen readers
 * (the choice's name says it). Session 42: the header in its colour with the states' panel on it,
 * headings in their colour, and the chosen row marked in the second colour. Session 44: the header's and the
 * title strips' gradients (decoration, data-decoration), each column and the layer bar in its zone's colours, and
 * a lit and an unlit layer button. alpha.31: a shiny one's picture wears its own metal, as the window does: the top bar,
 * the edge under it, the chosen row's edge and Next. One of glass has its still silk behind it, its columns panes over it.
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

/** A shiny colour's own metal for its picture, one's own among them; none for a simple one, whose edges are plain lines. */
function metalOf(appearance: Appearance) {
  const t =
    APPROVED_COLOURS_30.find((entry) => entry.id === appearance.id)?.t ??
    (appearance.id.startsWith(OWN_PREFIX) ? ownPaints31(appearance) : undefined);
  return !t || t.ems.startsWith('var(') ? null : t;
}

/** The paints of one that is of glass (styles/glass-material.css), else none. */
const glassOf = (paints: ApprovedColour30['t'] | null | undefined) =>
  paints && 'rib' in paints && paints.mat === 'glass' ? paints : null;
export const glassWith = (id: string) => glassOf(APPROVED_COLOURS_30.find((entry) => entry.id === id)?.t);

/**
 * A bar of glass in small: its own shades, read at the places of the brushed metal that Next has in these small pictures,
 * so that it is no new way of drawing (tests/e2e/helpers/seeing/measured-ways.ts).
 */
function smallBar(hdi: string) {
  const stops = [...hdi.matchAll(/(#\w{6}|rgba\([^)]*\)) (\d+)%/gu)].map(([, paint = '', place]) => ({
    paint,
    place: Number(place),
  }));
  const shades = [0, 16, 34, 52, 70, 86, 100].map((place) => {
    const after = stops.find((stop) => stop.place >= place);
    const before = stops.findLast((stop) => stop.place <= place);
    if (!after || !before || after === before)
      return `${(after ?? before)?.paint ?? 'transparent'} ${String(place)}%`;
    const share = Math.round(((place - before.place) / (after.place - before.place)) * 100);
    return `color-mix(in srgb,${after.paint} ${String(share)}%,${before.paint}) ${String(place)}%`;
  });
  return `linear-gradient(100deg,${shades.join(',')})`;
}

/**
 * What one of glass is made of, as much of each as its window has: the ground with its light, the second colour, and a
 * little of the loud one.
 */
export function ColourShares({ id }: { id: string }) {
  const t = glassWith(id);
  if (!t) return null;
  // On a ground too light for words the second is the panes they stand on.
  const second =
    'hp' in t && t.hp !== '0%'
      ? t.bg
      : [t.hd, t.k2, t.s1].reduce((far, paint) =>
          contrastRatio(paint, t.bg) > contrastRatio(far, t.bg) ? paint : far,
        );
  return (
    <span aria-hidden="true" className="flex h-3 gap-[3px]" data-part="shares">
      {[
        { flexGrow: 6, backgroundColor: t.bg, '--picture-silk': t.rib },
        { flexGrow: 3, background: second },
        { flexGrow: 1, background: t.acbi },
      ].map((share) => (
        <span
          key={share.flexGrow}
          className="block rounded-[4px] forced-colors:border"
          data-silk={'--picture-silk' in share ? '' : undefined}
          style={{ ...share, boxShadow: 'inset 0 0 0 1px rgb(128 128 128 / 40%)' }}
        />
      ))}
    </span>
  );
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
    depth ? 'rounded-[4px]' : 'rounded-[3px]',
    depth ? 'forced-colors:border' : 'border',
  );
  const raised = (colours: ZoneColours) =>
    depth ? (appearance.base === 'dark' ? colours['panel-3'] : colours.panel) : colours['panel-2'];
  const ring =
    appearance.base === 'dark' ? `color-mix(in srgb, ${c['live-edge']} 45%, transparent)` : '#d42a314b';
  const metal = metalOf(appearance);
  const glass = glassOf(metal);
  const pane = (paint: string) => `color-mix(in srgb, ${paint} 88%, transparent)`;
  // The ring and the side its keys are set in (styles/buttons.css).
  const [setTop, setRing, setSide] = keyMetal30(metal ?? undefined);
  const setIn =
    setSide === 'initial' ? undefined : `0 -1px 0 ${setTop}, 0 0 0 1px ${setRing}, 0 2px 0 1px ${setSide}`;
  // A quiet key: Back, and the show bar's.
  const quietKey = (colours: ZoneColours): CSSProperties => ({
    background: raised(colours),
    borderColor: colours.field,
    // A colour whose keys have an enamel of their own (each of the 55).
    ...(metal && 'k2' in metal && { background: metal.k2 }),
    ...(setIn && { borderColor: 'transparent', boxShadow: setIn }),
  });
  const gradient = headerImage(appearance);
  const row = 'rounded-[2px]';
  const button = 'rounded-[3px]';
  return (
    <div
      aria-hidden="true"
      data-a11y-picture=""
      data-testid="appearance-preview"
      data-look={depth ? 'depth' : undefined}
      className={cx('flex aspect-video w-full flex-col overflow-hidden rounded-md border', className)}
      data-silk={glass ? '' : undefined}
      style={{
        ...(glass ? { backgroundColor: c.ink, '--picture-silk': glass.rib } : { background: c.ink }),
        borderColor: c['line-strong'],
      }}
    >
      <div
        className="flex h-[13%] shrink-0 items-center gap-[4%] px-[4%] border-b"
        data-part="header"
        data-metal={metal ? '' : undefined}
        data-decoration={gradient === 'none' ? undefined : ''}
        style={{
          backgroundColor: d.header,
          backgroundImage: gradient === 'none' ? undefined : gradient,
          ...(metal && {
            '--picture-bar': glass && !glass.hdi.startsWith('var(') ? smallBar(glass.hdi) : metal.hdi,
          }),
          borderColor: c.line,
        }}
      >
        <Bar colour={d['on-header']} width="16%" />
        <span className="block h-[46%] w-[30%] rounded-[2px]" style={{ background: c.panel }} />
        <Bar colour={d['on-header-muted']} width="10%" className="ml-auto" />
      </div>
      {metal && (
        <span
          className="block h-[2px] shrink-0"
          data-part="metal"
          style={{ backgroundImage: `linear-gradient(90deg,${metal.ems})` }}
        />
      )}
      <div
        className="flex min-h-0 flex-1 gap-[2.5%] p-[2.5%]"
        style={{ background: glass ? undefined : depth ? c.ink : z.middle.ink }}
      >
        <div
          className={cx('flex w-[24%] flex-col gap-[6%] overflow-hidden p-[4%]', columnShape)}
          data-part="left"
          style={{ ...zone(z.left, true), ...(glass && { background: pane(glass.bg) }) }}
        >
          <Strip appearance={appearance} width="60%" zone="left" />
          <span
            className={cx('block h-[14%] border', row)}
            data-part="chosen"
            style={{
              background: tokens?.['--zone-left-selected'] ?? z.left['panel-3'],
              borderColor: d.second,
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
          style={glass ? undefined : zone(z.middle)}
        >
          <Strip appearance={appearance} width="30%" zone="middle" />
          <div className="grid grid-cols-3 content-start gap-[5%]">
            {/* One row of slides over silk, so that its folds are seen. */}
            {[0, 1, 2, 3, 4, 5].slice(0, glass ? 3 : 6).map((i) => (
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
          style={{ ...zone(z.right, true), ...(glass && { background: pane(glass.s1) }) }}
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
            className={cx('block h-[60%] w-[10%] border', button)}
            data-part="bar-key"
            style={quietKey(z.bar)}
          />
        ))}
      </div>
    </div>
  );
}
