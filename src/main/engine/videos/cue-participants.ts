import type { NodeVideoCueReport } from '../../../shared/nodes/nodes';
import type { ShowEngine } from '../show/show-engine';

/**
 * The pages a video cue waits for, each to say it has the cue's first frame before Go (Session 52's cue), worked out by
 * Main whenever a page comes, goes or changes (engine.videoCuePageJoined), from what it knows of each window. Pure here,
 * so its rule is tested (bh-cuemain F1, alpha.29: it was an inline closure in index.ts).
 */

/** A page as Main sees it: null when it has no window, or its window is destroyed. */
export interface CuePage {
  /** Its webContents' id: it says a cue's first frame as `picture:<id>` or `sound:<id>`. */
  readonly contentsId: number;
  /** Its renderer gone and not loaded again (webContents.isCrashed()). */
  readonly crashed: boolean;
}

/** A hall screen's page on this computer. */
export interface CueOutputPage extends CuePage {
  readonly screenId: string;
  /** Given up on by the watchdog: Stopped (Screens says so) until it draws again. */
  readonly stopped: boolean;
}

/** A screen a paired computer shows. */
export interface CueNodeScreen {
  readonly nodeId: string;
  readonly screenId: string;
  readonly enabled: boolean;
  /** That computer says it is showing it. */
  readonly showing: boolean;
  /** That computer says it is still copying the cue's file (N2, NodeCopies): no first frame can come before it has it. */
  readonly copying?: boolean;
}

export interface CuePages {
  /** The operator window (LIVE). */
  readonly operator: CuePage | null;
  /** The hall's sound player, and whether the watchdog gave up on it (the red notice). */
  readonly sound: (CuePage & { readonly givenUp: boolean }) | null;
  /** This computer's open hall screens, Stage ones among them. */
  readonly outputs: readonly CueOutputPage[];
  /** The screens the audience sees: every screen not in a Stage group. */
  readonly audience: ReadonlySet<string>;
  readonly nodeScreens: readonly CueNodeScreen[];
  /** The stream's page and its sound page. */
  readonly program: CuePage | null;
  readonly streamSound: CuePage | null;
}

/** Can it say a cue's first frame: a page whose renderer is gone can say nothing. */
const answers = (page: CuePage | null): page is CuePage => page !== null && !page.crashed;

/**
 * The participants a cue waits for, in Main's order: LIVE, the sound player, hall screens, paired ones, the stream's.
 *
 * A page that can say nothing is not waited for (a22-review-x86 S1's rule for the stream's pages, now every page's):
 * one whose renderer is gone, a hall screen the watchdog gave up on (Stopped), the sound player given up on. Before
 * (alpha.28 too), such a page held every cue until the watchdog's retry, 2 then 10 minutes on: a manual Go refused
 * ("still preparing"), and a playlist's crossfade never armed, the hall holding the outgoing video's last frame, silent.
 * A page left out that comes back joins the show where the engine's clock is (render/video/playback.ts), as any page opened
 * mid-video does; listed again, it is waited for, its word said again if it said it (CueAcks).
 *
 * So is a paired screen whose computer is still copying the cue's file (bh-cuemain N2): its first frame cannot come
 * before the whole file is there, so a crossfade into a large video held every hall screen on the outgoing video's last
 * frame until that one computer had copied it. Q60-44 (the owner's answer A): the video plays on everywhere else; that
 * screen keeps its picture, and joins at the engine's clock once the file is there.
 */
export function cueParticipants(pages: CuePages): string[] {
  const ids: string[] = [];
  if (answers(pages.operator)) ids.push(`picture:${String(pages.operator.contentsId)}`);
  if (answers(pages.sound) && !pages.sound.givenUp) ids.push(`sound:${String(pages.sound.contentsId)}`);
  for (const output of pages.outputs)
    if (pages.audience.has(output.screenId) && answers(output) && !output.stopped)
      ids.push(`picture:${String(output.contentsId)}`);
  for (const screen of pages.nodeScreens)
    if (screen.enabled && screen.showing && screen.copying !== true && pages.audience.has(screen.screenId))
      ids.push(`node:${screen.nodeId}:${screen.screenId}`);
  if (answers(pages.program)) ids.push(`picture:${String(pages.program.contentsId)}`);
  if (answers(pages.streamSound)) ids.push(`sound:${String(pages.streamSound.contentsId)}`);
  return ids;
}

/** A cue as CueAcks reads it. */
interface CueWords {
  readonly id: string;
  readonly required: readonly string[];
  readonly ready: readonly string[];
}

/**
 * Each page's last word on a cue's first frame (F1). The engine counts a word only from a page listed (reportVideoCue),
 * and forgets a page's word as it leaves the list (videoCuePageJoined), but a page left out (Stopped, given up on) that
 * is listed again without loading again still has the frame it said; one loaded again while still Stopped says it
 * before its first report ends Stopped. Each says it once, so without this the cue would wait for it for ever. Its word
 * is said again for it as it is listed again; forgotten as the page loads again or goes down, its frame gone with it.
 */
export class CueAcks {
  /** Participant: the cue whose first frame it last said it has. */
  private readonly said = new Map<string, string>();

  heard(cueId: string, participant: string, ready: boolean): void {
    if (ready) this.said.set(participant, cueId);
    else this.said.delete(participant);
  }

  /** A page loaded again or gone down (its webContents' id). */
  forgetPage(contentsId: number): void {
    this.said.delete(`picture:${String(contentsId)}`);
    this.said.delete(`sound:${String(contentsId)}`);
  }

  /** The listed pages that said this cue's first frame and are not counted ready; words for any other cue let go. */
  sayAgain(cue: CueWords | null | undefined): string[] {
    for (const [participant, cueId] of this.said) if (cueId !== cue?.id) this.said.delete(participant);
    if (!cue) return [];
    return cue.required.filter((p) => !cue.ready.includes(p) && this.said.get(p) === cue.id);
  }
}

/** A cue's pages worked out again (a page left out, or listed again), and what a page listed again said, said again. */
export function cuePagesChanged(
  engine: Pick<ShowEngine, 'videoCuePageJoined' | 'reportVideoCue' | 'current'>,
  acks: CueAcks,
): void {
  engine.videoCuePageJoined('');
  const cue = engine.current.videoCue;
  if (!cue) {
    acks.sayAgain(null);
    return;
  }
  for (const participant of acks.sayAgain(cue)) engine.reportVideoCue(cue.id, participant, true);
}

/**
 * A page's word on a cue's first frame (engine:video-cue-ready), kept for CueAcks (F1) and told to the engine. A ready said
 * early and taken back (U4: the stream's page, warm before Go, its own first frame still to come) is no failure: the
 * engine keeps it counted ready, re-priming, and holds the operator's Go for its first frame a bounded while
 * (engine.withdrawVideoCue, alpha.30). Its word is forgotten as a failure's is, so F1 never says it again for that page
 * listed again (sc-rvmaxk-2's merge rule).
 */
export function pageCueWord(
  engine: Pick<ShowEngine, 'reportVideoCue' | 'withdrawVideoCue'>,
  acks: CueAcks,
  cueId: string,
  participant: string,
  word: boolean | 'withdrawn',
): void {
  acks.heard(cueId, participant, word === true);
  if (word === 'withdrawn') engine.withdrawVideoCue(cueId, participant);
  else engine.reportVideoCue(cueId, participant, word);
}

/**
 * Paired screens whose computer said it is still copying a cue's file (N2), each with the cue it said it for: Main lists
 * such a screen out of that cue's pages (cueParticipants' `copying`). Any other word from it (its page loaded, its first
 * frame, a failure) ends it, and a word for another cue never counts for this one. One entry a paired screen at most.
 */
export class NodeCopies {
  /** Participant (`node:<node>:<screen>`): the cue whose file it last said it is copying. */
  private readonly copying = new Map<string, string>();

  /** Whether it is still copying this cue's file, as it last said. */
  copyingFor(participant: string, cueId: string | undefined): boolean {
    return cueId !== undefined && this.copying.get(participant) === cueId;
  }

  /**
   * A paired computer's word on the cue now, for one of its screens (Main's node videoCue handler; the cue checked to be
   * the engine's own first): `copying` lists it out of the cue's pages; its page loaded (`loading`, as the copy lands)
   * lists it again, waited for afresh, as before N2; its first frame, or a failure, lists it again and counts. A ready
   * taken back (U4) never comes here (nodeScreenCueWord): its type refuses it. A word this build does not know is read as
   * `loading`, as a node that never says `copying` was (a node of another version pairs with none, and the link's
   * schema refuses an unknown word first: this only keeps that so).
   */
  heard(
    engine: Pick<ShowEngine, 'videoCuePageJoined' | 'reportVideoCue'>,
    cueId: string,
    participant: string,
    state: Exclude<NodeVideoCueReport['state'], 'withdrawn'>,
  ): void {
    if (state === 'copying') {
      this.copying.set(participant, cueId);
      engine.videoCuePageJoined(participant);
      return;
    }
    const wasCopying = this.copying.delete(participant);
    if (state === 'ready' || state === 'failed') {
      if (wasCopying) engine.videoCuePageJoined('');
      engine.reportVideoCue(cueId, participant, state === 'ready');
      return;
    }
    engine.videoCuePageJoined(participant);
  }
}

/**
 * A paired screen's word on the cue now, as Main's node videoCue handler hears it: a ready taken back (U4) is no failure,
 * re-priming (engine.withdrawVideoCue, alpha.30); every other word through NodeCopies (N2).
 */
export function nodeScreenCueWord(
  engine: Pick<ShowEngine, 'videoCuePageJoined' | 'reportVideoCue' | 'withdrawVideoCue'>,
  copies: NodeCopies,
  cueId: string,
  participant: string,
  state: NodeVideoCueReport['state'],
): void {
  if (state === 'withdrawn') engine.withdrawVideoCue(cueId, participant);
  else copies.heard(engine, cueId, participant, state);
}
