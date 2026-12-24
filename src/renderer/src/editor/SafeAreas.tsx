import type { CSSProperties } from 'react';
import { BLACK } from '../../../shared/appearance/appearances';
import { ACTION_SAFE, MESSAGE_BAND, TITLE_SAFE } from '../../../shared/safe-areas';
import { cropLines, type Size } from '../../../shared/scaling';
import type { ScreenGroupConfig } from '../../../shared/screens';
import { useScreens } from '../screens/screens-store';
import { guideLine } from '../boxes/guide-line';
import { useSafeAreas } from './safe-areas-store';

/*
 * Where words are safe on a slide (Sessions 31–36, SLD-2), drawn over the slide editor's slide while View ›
 * Show Safe Areas is on: action-safe (93%) and title-safe (90%), a message's band along the bottom, and a line
 * where each screen group's canvas, or its Fill, cuts the slide off. The ticker's band (7.5%), below the message's,
 * and the inspector's warning for words in it went after alpha.25 with the ticker.
 */

/** Each group's screens' ways of placing a slide, once each: their canvas and scaling. */
function placements(
  group: ScreenGroupConfig,
): { canvas: Size; scaling: ScreenGroupConfig['screens'][number]['scaling'] }[] {
  const seen = new Map<string, { canvas: Size; scaling: ScreenGroupConfig['screens'][number]['scaling'] }>();
  for (const s of group.screens) {
    if (!s.enabled) continue;
    seen.set(`${String(s.canvasWidth)}x${String(s.canvasHeight)} ${s.scaling}`, {
      canvas: { width: s.canvasWidth, height: s.canvasHeight },
      scaling: s.scaling,
    });
  }
  return [...seen.values()];
}

const label = (scale: number): CSSProperties => ({
  position: 'absolute',
  fontSize: 12 / scale,
  lineHeight: 1.2,
  padding: `${String(1 / scale)}px ${String(4 / scale)}px`,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
});

/**
 * Drawn over the slide, not the window (Sessions 39–40): its marks and words read against the slide whatever
 * the window's appearance, so they keep the dark appearances' accent, warning and danger (a light appearance's
 * darker shades would be lost on a dark slide).
 */
const OVER_THE_SLIDE = {
  '--color-accent': BLACK.colours.accent,
  '--color-warning': BLACK.colours.warning,
  '--color-danger': BLACK.colours.danger,
} as CSSProperties;

export function SafeAreas({ slide, scale }: { slide: Size; scale: number }) {
  const on = useSafeAreas((s) => s.on);
  const groups = useScreens((s) => s.snapshot?.groups);
  if (!on) return null;
  const px = 1 / scale;
  const { width: w, height: h } = slide;
  const inset = (share: number): CSSProperties => ({
    position: 'absolute',
    left: (w * (1 - share)) / 2,
    top: (h * (1 - share)) / 2,
    width: w * share,
    height: h * share,
    pointerEvents: 'none',
  });
  const messageTop = h * (1 - MESSAGE_BAND);
  const cuts = (groups ?? []).flatMap((g) =>
    g.role === 'stage'
      ? []
      : placements(g).flatMap(({ canvas, scaling }) => {
          const lines = cropLines(slide, canvas, scaling);
          return [
            ...lines.across.map((y) => ({ group: g.name, y, x: null })),
            ...lines.down.map((x) => ({ group: g.name, x, y: null })),
          ];
        }),
  );
  return (
    <div
      data-testid="safe-areas"
      aria-hidden="true"
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...OVER_THE_SLIDE }}
    >
      <div
        data-testid="safe-action"
        style={{
          ...inset(ACTION_SAFE),
          border: `${String(px)}px dashed var(--color-guide)`,
          boxShadow: guideLine(px).boxShadow,
        }}
      />
      <div
        data-testid="safe-title"
        style={{ ...inset(TITLE_SAFE), border: `${String(px)}px dashed var(--color-accent)` }}
      >
        <span style={{ ...label(scale), left: 0, top: 0, color: 'var(--color-accent)' }}>
          Words inside here
        </span>
      </div>
      <div
        data-testid="guide-message"
        data-y={Math.round(messageTop)}
        style={{
          position: 'absolute',
          left: 0,
          width: w,
          top: messageTop,
          height: h - messageTop,
          borderTop: `${String(px)}px dashed var(--color-warning)`,
        }}
      >
        <span style={{ ...label(scale), right: 0, top: 0, color: 'var(--color-warning)' }}>A message</span>
      </div>
      {cuts.map((c) => (
        <div
          key={`${c.group} ${String(c.x ?? '')} ${String(c.y ?? '')}`}
          data-testid="guide-crop"
          data-group={c.group}
          data-y={c.y === null ? undefined : Math.round(c.y)}
          data-x={c.x === null ? undefined : Math.round(c.x)}
          style={{
            position: 'absolute',
            background: 'var(--color-danger)',
            ...(c.y === null
              ? { left: c.x - px / 2, top: 0, width: px, height: h }
              : { top: c.y - px / 2, left: 0, height: px, width: w }),
          }}
        >
          <span style={{ ...label(scale), left: 0, top: 0, color: 'var(--color-danger)' }}>
            Cut on “{c.group}”
          </span>
        </div>
      ))}
    </div>
  );
}
