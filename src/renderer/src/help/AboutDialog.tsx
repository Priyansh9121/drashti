import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { AppInfo } from '../../../shared/app-info';
import { appInfoParts } from '../../../shared/app-info';
import { play31 } from '../motion/answers31';
import { CONSOLE_GLIDE30, CONSOLE_OUT30 } from '../motion/console-motion30';
import { flourish31 } from '../motion/showpiece31';
import { Art } from '../ui/Art';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { LitLamp } from '../ui/Mark';
import { closeAbout, useAbout } from './about-store';
import './about.css';

/*
 * About Drashti (alpha.28, ui29 P13): Help › About Drashti, in either mode. Drashti's three lamps drawn in Blender
 * (the `about` slot, 480 × 270; the lit lamp drawn first, and kept should the picture not load), then its name and
 * version as the status bar says them, what it is for, and what it runs on. The picture is decoration: the words
 * say everything. Since alpha.31 the lamps stand on a round stand in a light from above, which is lit once as the
 * window opens (about.css).
 */

/** The light comes on, then the stand's near edge is lit from its middle outwards. */
const LIT = { light: 420, edge: 460, after: 180 } as const;

/** The stand: an ellipse seen a little from above, its side, a ring turned into its top, and its near edge in two halves. */
const STAND = {
  side: 'M24 168A216 34 0 0 0 456 168V177A216 34 0 0 1 24 177Z',
  top: 'M24 168A216 34 0 0 1 456 168A216 34 0 0 1 24 168Z',
  ring: 'M44 168A196 28 0 0 1 436 168A196 28 0 0 1 44 168Z',
  edge: ['M240 202A216 34 0 0 0 456 168', 'M240 202A216 34 0 0 1 24 168'],
  /** Under each lamp's foot: from the left, how far down, how wide. */
  feet: [
    [113, 172, 27],
    [240, 173.5, 38],
    [367, 172, 27],
  ],
} as const;

/** The lamps' ground: the light from above and the stand, lit once as they are first drawn. */
function Stage({ children }: { children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = stage.current;
    if (!node || !flourish31()) return;
    const playing = [
      ...[...node.querySelectorAll('[data-about-light]')].map((light) =>
        play31(light, [{ opacity: 0 }, { opacity: 1 }], { duration: LIT.light, easing: CONSOLE_OUT30 }),
      ),
      ...[...node.querySelectorAll('[data-edge]')].map((edge) =>
        play31(edge, [{ strokeDasharray: '0 1' }, { strokeDasharray: '1 1' }], {
          delay: LIT.after,
          duration: LIT.edge,
          easing: CONSOLE_GLIDE30,
          fill: 'backwards',
        }),
      ),
    ];
    return () => {
      for (const animation of playing) animation.cancel();
    };
  }, []);
  return (
    <div ref={stage} data-about-stage="">
      <span aria-hidden="true" data-about-light="" />
      <svg aria-hidden="true" data-about-stand="" viewBox="0 0 480 270">
        <path d={STAND.side} data-face="side" />
        <path d={STAND.top} data-face="up" />
        <path d={STAND.ring} data-ring="" />
        {STAND.feet.map(([x, y, wide]) => (
          <ellipse key={x} cx={x} cy={y} rx={wide} ry={wide / 7} />
        ))}
        {STAND.edge.map((half) => (
          <path key={half} d={half} pathLength={1} data-edge="" />
        ))}
      </svg>
      {children}
    </div>
  );
}

export function AboutDialog() {
  const open = useAbout((s) => s.open);
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void window.drashti.app.getInfo().then((got) => {
      if (live) setInfo(got);
    });
    return () => {
      live = false;
    };
  }, [open]);
  if (!open) return null;
  const parts = info ? appInfoParts(info) : null;
  return (
    <Dialog
      title="About Drashti"
      onClose={closeAbout}
      closeLabel="Close About Drashti"
      testId="about"
      footer={<Button onClick={closeAbout}>Close</Button>}
    >
      <div className="flex flex-col items-center gap-2 text-center">
        <Stage>
          <Art slot="about" width={480} height={270} box={{ width: 480, height: 270 }} className="relative">
            <LitLamp size={150} />
          </Art>
        </Stage>
        <p className="relative" data-testid="about-version">
          <span className="block font-display text-3xl leading-tight font-bold text-fg">
            {info?.name ?? 'Drashti'}
          </span>{' '}
          <span className="block text-sm text-fg tabular-nums">{info?.version}</span>
        </p>
        <p className="text-sm text-muted">Presentation software for BAPS mandirs</p>
        {parts && (
          <p className="text-xs text-muted" data-testid="about-runs-on">
            {parts.rest.replace(/^ · /, '')}
          </p>
        )}
      </div>
    </Dialog>
  );
}
