import { test } from '@playwright/test';
import { cpus } from 'node:os';

/*
 * CI's Windows runners on AMD EPYC 7763, and nowhere else (the lead's ruling of 17 Dec 2026, O75, class 2; on the
 * owner's list). GitHub's Windows runners have no graphics chip, so Chromium draws WebGL in software there; these runs
 * tell Drashti the chip is on (DRASHTI_TEST_GPU_COMPOSITING 'enabled'), a configuration no real computer reaches (one
 * without a chip says 'disabled_software', and Drashti draws its software tier). Over alpha.29's Windows part 3 jobs
 * (GA29f to GA29m; N/reports/ui29/ledger/GA29m-win3-crash.md and sc-more-2's tally of the 11 job logs):
 * - flash-29-templates :14, flash-29-transitions :14 and ui29-transition-reworks :114 went red, between them, on 3 of
 *   the 4 EPYC 7763 jobs that reached them (each alone: templates 2, transitions 2, reworks 3), with the screens'
 *   renderers crashed where the log shows it (from GA29k on: "Target crashed" / "Page crashed" on the hall, the
 *   audience and the program, never the operator window), and on none of the 5 jobs on other processors (EPYC 9V45,
 *   Intel 8573C);
 * - ui29-transitions-22 :548 crashed a screen the same way (GA29m Black, 7763), and flash-29-calm :39,
 *   flash-29-reduced :68 and flash-29-lower-thirds :14 went red on 7763 alone, about once in 4 to 6 jobs each;
 * - flash-29-screens :37 went red on 7763 in 3 of 6 jobs, and once on Intel before O69 (GA29i Black); its key and fill
 *   run also once on CI's virtual Mac (GA29i), which this does not cover.
 * And on Windows the stream's page, in software, fell behind on 7763 alone (O75c; stream-pictures :350 and
 * lt-takeover-screen :573 also went red on CI's virtual Mac, which these skips do not cover: there stream-pictures has
 * O22's allowance and passed in GA29m): stream-pictures :350 (told no chip after its
 * warm-up began; a real computer's case, not the chip-on one) sent black frames up to 4.6 s after the slide, both tries,
 * on GA29m's Black part 3, and ui29-stream-mid-crossfade-join :265 presented no frame (GA29i's Windows and GA29m's
 * Black part 3, both 7763; once on a 9V45 too, GA29f, before sc-warm-2's fix), and ui29-lt-takeover-screen :573 drew
 * no frame for 126 ms in a 250 ms handover (GA29m's Windows part 3, 7763). No 7763 part 3 job has ever finished green
 * (8 of 8 with a red; its parts 1 and 2: 0 reds in 10; N/reports/ui29/ledger/a29-windows-7763.md). A 4-processor
 * 7763 drawing in software is below any computer Drashti is for; what it showed is in ALPHA30-DEFERRED for alpha.30.
 * So on a 7763 alone, flash-29's screen runs (every flash-29 spec that records the screens, through screens()),
 * reworks :114's chip-on runs, transitions-22 :548, stream-pictures :350, mid-crossfade-join :265 and
 * lt-takeover-screen :573 are not taken, each said in one SOFTWARE-GL-7763-SKIP line; every other runner, CI's Macs
 * included, runs them as before.
 */

/** Whether this is a Windows CI runner on AMD EPYC 7763 (a GitHub-hosted runner's processor as Windows names it). */
export function onCiEpyc7763(platform: string, processor: string, ci: string | undefined): boolean {
  return platform === 'win32' && !!ci && /\bAMD EPYC 7763\b/u.test(processor);
}

/** Skip the running test on CI's EPYC 7763 Windows runners (O75), said in a SOFTWARE-GL-7763-SKIP line. */
export function skipOnCiEpyc7763(what: string): void {
  const processor = cpus()[0]?.model.trim() ?? '';
  if (!onCiEpyc7763(process.platform, processor, process.env['CI'])) return;
  console.info(`SOFTWARE-GL-7763-SKIP ${JSON.stringify({ what, processor })}`);
  test.skip(
    true,
    'O75: on CI’s Windows runners on AMD EPYC 7763, software WebGL told the chip is on crashes the screens’ renderers (never a real computer’s configuration)',
  );
}
