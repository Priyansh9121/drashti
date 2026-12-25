import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { AppInfo } from '../../../shared/help/app-info';
import { appInfoParts } from '../../../shared/help/app-info';
import { useAccess } from '../access/access-store';
import darkLamps from '../assets/art/about-dark.webp';
import lightLamps from '../assets/art/about-light.webp';
import { play31 } from '../motion/answers/answers';
import { CONSOLE_GLIDE30, CONSOLE_OUT30 } from '../motion/console/console-motion';
import { flourish31 } from '../motion/showpieces/showpiece';
import { Art } from '../ui/drawing/Art';
import { Button } from '../ui/buttons/Button';
import { Dialog } from '../ui/dialogs/Dialog';
import { LitLamp } from '../ui/drawing/Mark';
import { closeAbout, useAbout } from './about-store';
import './about.css';

/*
 * About Drashti (alpha.28, ui29 P13): Help › About Drashti, in either mode. Drashti's three lamps made in Blender
 * (the `about` slot, 480 × 270; the lit lamp drawn first, and kept should the picture not load), then its name and
 * version as the status bar says them, what it is for, and what it runs on. The picture is decoration: the words
 * say everything. Since alpha.31 they are brass lamps (tools/ui-art/build_about_lamps.py) on a round stand in a light
 * from above; as the window opens the light comes on and the lamps are lit one after the other, once (about.css). And
 * under it all the Gmail this computer is let in for, with Use Another Gmail… (main/access/another-gmail.ts).
 */
const LAMPS = { light: lightLamps, dark: darkLamps } as const;

/** The light comes on, then the stand's near edge is lit from its middle outwards. */
const LIT = { light: 420, edge: 460, after: 180 } as const;

/** A flame catches, dips and stands: each this long after the one before. */
const FLAMES = { first: 200, apart: 130, each: 320 } as const;
const CATCHES: Keyframe[] = [
  { opacity: 0 },
  { opacity: 0.9, offset: 0.4 },
  { opacity: 0.7, offset: 0.6 },
  { opacity: 1 },
];

/**
 * The stand: an ellipse seen from 13° above, as the lamps are, its side, a ring turned into its top, and its near edge
 * in two halves.
 */
const STAND = {
  side: 'M24 152A216 48.6 0 0 0 456 152V161A216 48.6 0 0 1 24 161Z',
  top: 'M24 152A216 48.6 0 0 1 456 152A216 48.6 0 0 1 24 152Z',
  ring: 'M42 152A198 44.5 0 0 1 438 152A198 44.5 0 0 1 42 152Z',
  edge: ['M240 200.6A216 48.6 0 0 0 456 152', 'M240 200.6A216 48.6 0 0 1 24 152'],
} as const;

/** The three lamps lit, over the unlit ones: there with the picture, so nothing is lit before there is a lamp. */
function Flames() {
  const row = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!row.current || !flourish31()) return;
    const playing = [...row.current.children].map((lamp, i) =>
      play31(lamp, CATCHES, {
        delay: FLAMES.first + i * FLAMES.apart,
        duration: FLAMES.each,
        easing: CONSOLE_OUT30,
        fill: 'backwards',
      }),
    );
    return () => {
      for (const animation of playing) animation.cancel();
    };
  }, []);
  return (
    <span ref={row} data-about-flames="">
      <span />
      <span />
      <span />
    </span>
  );
}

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
  const gmail = useAccess((s) => s.view?.gmail ?? null);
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
          <Art
            slot="about"
            pictures={LAMPS}
            width={480}
            height={270}
            box={{ width: 480, height: 270 }}
            over={<Flames />}
            className="relative"
          >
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
        {gmail !== null && (
          <div
            className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 pt-3 text-sm"
            data-testid="about-gmail"
          >
            <p className="text-muted">
              Let in for <span className="wrap-anywhere text-fg">{gmail}</span>
            </p>
            <Button
              data-testid="about-another-gmail"
              onClick={() => {
                // Main asks over the window itself, or says there why it has to wait.
                closeAbout();
                void window.drashti.app.anotherGmail();
              }}
            >
              Use Another Gmail…
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
