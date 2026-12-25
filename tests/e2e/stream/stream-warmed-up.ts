import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { WARMING_STALE_MS } from '../../../src/main/outputs/watch/heartbeat';
import type { Waits } from '../helpers/ci-virtual-mac';
import { allowTestTime, STRICT, VM_WAIT_MS, vmCapTimed, waitsFor } from '../helpers/ci-virtual-mac';

/*
 * The stream page's warm-up over before a test cues a video whose every page it then reads (the lead's ruling of
 * 17 Dec 2026 on GA29i's Mac 5/5 reds, job 153882086030: video-cue-crossfade :325 and video-cue-held-decoder :31).
 *
 * Since alpha.29 a stream page still warming up says a cue ready at once (332cf1fc74, audm): a Go or a playlist's
 * crossfade never waits for its warm-up, and it joins the show when it draws. So cueReady no longer means the stream's
 * player is set up and drawing, which those tests read: while it warms it draws no show at all (program/main.tsx, the
 * show only once ready), so it has no gains and no player until its warm-up ends; then it draws the show from the
 * engine's time at once (a fade joined part-way, a held cue's first player kept awake: the commit says where).
 * setupVideoCue waits for the hall's warm-up (outputReady), never the stream's. On a real Mac the stream's warm-up ends
 * in about 2 s, before any cue; on CI's virtual Mac it took 15-34 s in that same job (STREAM-PICTURES-VM-CAP,
 * WARM-HURRY-FIRST-START), and bh-audio saw it still warming as a crossfade ended.
 *
 * Strict everywhere (Main's own allowance for a page warming up, as the hall's outputReady); on CI's virtual Mac alone
 * (onCiVirtualMac) that allowance and as long again, the test's own time widened by as much, each said in a
 * VIDEO-CUE-VM-CAP line, in the shape of O40/O41 (ci-virtual-mac.ts).
 */

const timed = vmCapTimed('VIDEO-CUE-VM-CAP');

/** The stream page drawing the show: its warm-up done, not needed here, or skipped (no graphics chip). */
export async function streamWarmedUp(win: Page, stream: Page): Promise<void> {
  const waits: Waits = process.platform === 'darwin' ? await waitsFor(win) : STRICT;
  allowTestTime('VIDEO-CUE-VM-CAP', waits, 1);
  await timed(waits, 'stream page warm-up', WARMING_STALE_MS, () =>
    expect(
      stream.getByTestId('program-root'),
      'the stream page’s warm-up is over before the cue',
    ).toHaveAttribute('data-warm-up', /^(?:done|not-needed|skipped)$/u, {
      timeout: waits.vm ? VM_WAIT_MS : WARMING_STALE_MS,
    }),
  );
}
