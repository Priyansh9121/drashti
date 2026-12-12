import { useEffect, useState } from 'react';
import type { AppInfo } from '../../../shared/app-info';
import { appInfoParts } from '../../../shared/app-info';
import { Art } from '../ui/Art';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { LitLamp } from '../ui/Mark';
import { closeAbout, useAbout } from './about-store';

/*
 * About Drashti (alpha.28, ui29 P13): Help › About Drashti, in either mode. Drashti's three lamps drawn in Blender
 * (the `about` slot, 480 × 270; the lit lamp drawn first, and kept should the picture not load), then its name and
 * version as the status bar says them, what it is for, and what it runs on. The picture is decoration: the words
 * say everything.
 */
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
        <Art slot="about" width={480} height={270} box={{ width: 480, height: 270 }}>
          <LitLamp size={150} />
        </Art>
        <p className="text-lg font-semibold text-fg" data-testid="about-version">
          {parts?.short ?? 'Drashti'}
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
