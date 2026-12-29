/*
 * The two frame-by-frame "never blank" checks (alpha.30: Pro and Simple switched, and the oracle proved on faults made
 * on purpose). The suite leaves both out unless A30_NEVER_BLANK=1, which the Mac's list of jobs does not pass on; the
 * strict settings leave nothing out, so asked for by this name they run as they are, with nothing about them changed.
 */
import '../live-column/never-blank-oracle.spec';
import '../simple-mode/mode-switch.spec';
