import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { BackgroundLayer, InputBackground, PipLayer } from '../../shared/engine/state';
import { nfc } from '../../shared/words/nfc';
import {
  type CameraAccess,
  inputNamed,
  sameInputName,
  VIDEO_INPUT_DEVICE_MAX,
  VIDEO_INPUT_NAME_MAX,
  VIDEO_INPUTS_MAX,
  type VideoInput,
  type VideoInputReport,
  type VideoInputResult,
  type VideoInputsView,
  type VideoInputStatus,
} from '../../shared/video-and-sound/video-inputs';
import type { CameraSystem } from './camera';
import { readVideoInputsKept, writeVideoInputs } from './video-inputs-file';
import { cleanRenameName } from '../../shared/words/rename-name';
import { wirelessCameraId } from '../../shared/phones/wireless-camera';

/*
 * Video inputs as the main process keeps them (Session 50): this computer's list (named in Pro Mode's Media, kept
 * in its data folder), whether Drashti may use the cameras, and how the input up now stands on the screens.
 *
 * Only the engine puts an input up (its showInput command, which looks the input up here by its id): a page
 * names an input of this list, never a device of its own choosing. Each page drawing the input up now (an output,
 * the stream's page, the operator window's LIVE picture) says whether it plays or stopped; the operator's notice
 * says it stopped while any of them says so, and goes when they all play it again. After a restart, the input
 * put back waits for the first page's word: no camera of its name on this computer, and it comes off, named in
 * the recovery notice; otherwise it stays. An input put back in the picture-in-picture box is checked the same way
 * (Session 51), from the pages' pictures of the box: not there, the box comes off, named. The box's pictures say
 * nothing else: the stopped notice is the background's.
 */

/**
 * How long after a restart the screens have to say whether the input put back is there. Counted from the show put
 * back, before any window has opened: CI's Mac took up to 8.1 s from Drashti starting to a screen's first frame
 * after a crash (tests/e2e/helpers/shows/recovery-figure.ts), so 20 s (Session 51; 8 before). Only a screen's first word ends
 * the wait sooner; with none, the recovery notice waits this long.
 */
export const RESTORE_WAIT_MS = 20_000;

export interface VideoInputsDeps {
  /** Drashti's data folder on this computer: the list is kept there (./video-inputs-file.ts). */
  userData: string;
  camera: CameraSystem;
  /** The background layer now. */
  background(): BackgroundLayer | null;
  /**
   * The picture-in-picture box now (Session 50), or null: a video input in it is kept listed and followed as the
   * background's is, and checked after a restart as the background's is (Session 51).
   */
  box(): PipLayer | null;
  /** Take the background off (the input put back after a restart is not on this computer now). */
  clearBackground(): void;
  /** Take the picture-in-picture box off (the input put back in it after a restart is not on this computer now). */
  takeOffBox(): void;
  /** An input changed in the list while it is up: the screens follow (the engine's refreshInput). */
  refresh(input: VideoInput): void;
  /**
   * An input renamed (Session 52): the library's playlist items and slides' background cues that named it by its
   * old name take its new one (../db/input-renames.ts), once the list has its new name and before anyone is told
   * of the change. Throws only when the library cannot be written (nothing in it changed then): the rename is
   * refused. Once it returns, the library has the new name and the rename stands: what it returns is run straight
   * after, for the rest of Drashti to hear of it, and a failure there is only logged. `kept` (the list written with
   * the new name) must run last inside the library's write, which takes nothing when it throws (pairsafe27 SHOULD-1).
   */
  renamed(from: string, to: string, kept: () => void): () => void;
  /** The operator window is told of every change to the list. */
  changed(view: VideoInputsView): void;
  /** And of every change to how the input up now stands. */
  statusChanged(status: VideoInputStatus): void;
  log(level: 'info' | 'warn', message: string): void;
  /** Run `run` after `ms`; returns a way to cancel it (setTimeout when left out; tests run it by hand). */
  schedule?: (ms: number, run: () => void) => () => void;
  /** Tests: how long to wait before reading an unreadable file again. */
  retryMs?: number;
}

/** What Add a Video Input… and a change to one send; checked here, whatever the page says. */
const fieldsSchema = z.object({
  name: z.string().max(1000),
  device: z.string().max(VIDEO_INPUT_DEVICE_MAX),
  fit: z.enum(['fit', 'fill']),
});
const reportSchema: z.ZodType<VideoInputReport> = z.object({
  inputId: z.string().min(1).max(512),
  state: z.enum(['playing', 'stopped', 'missing']),
  box: z.boolean().optional(),
});

const CANNOT_KEEP = 'That video input cannot be kept.';
const GONE = 'That video input is no longer on this computer.';

/** One showing of an input: the same input put up again, or on another device, is another. */
const showingOf = (bg: InputBackground): string => `${bg.inputId}@${String(bg.startedAt)}:${bg.device}`;

/** The video input in the picture-in-picture box, with its showing (the box's: another box is another), or null. */
function boxInputOf(box: PipLayer | null): { inputId: string; name: string; showing: string } | null {
  if (!box) return null;
  const { source, shownAt } = box;
  if (source.kind !== 'input') return null;
  return {
    inputId: source.inputId,
    name: source.name,
    showing: `${source.inputId}@${String(shownAt)}:${source.device}`,
  };
}

const sameStatus = (a: VideoInputStatus, b: VideoInputStatus): boolean =>
  a.access === b.access && a.stopped?.inputId === b.stopped?.inputId && a.stopped?.name === b.stopped?.name;

/** Where restart recovery put an input back: as the background, or in the picture-in-picture box (Session 51). */
type Place = 'background' | 'box';

interface Pending {
  showing: string;
  name: string;
  done(gone: string | null): void;
}

export class VideoInputsService {
  private inputs: VideoInput[];
  /**
   * The input chosen in the Stage screen panel (Session 55), by its id, or null: then the first in the list is the
   * chosen one (chosen()).
   */
  private chosenOne: string | null;
  /** The showing of the input up now, or null. */
  private following: string | null = null;
  /** What each page drawing it said last, by the page's id. */
  private readonly words = new Map<number, VideoInputReport['state']>();
  private stopped: VideoInputStatus['stopped'] = null;
  private told: VideoInputStatus | null = null;
  /** After a restart: the input put back (the background, or in the box), until a page says whether it is there. */
  private readonly waiting: Record<Place, Pending | null> = { background: null, box: null };
  /** What each wait found: the input's name when it was not on this computer (taken off), else null. */
  private readonly answers: Record<Place, Promise<string | null>> = {
    background: Promise.resolve(null),
    box: Promise.resolve(null),
  };

  constructor(private readonly deps: VideoInputsDeps) {
    const kept = readVideoInputsKept(
      deps.userData,
      (line) => {
        deps.log('warn', line);
      },
      deps.retryMs === undefined ? {} : { retryMs: deps.retryMs },
    );
    this.inputs = kept.inputs;
    this.chosenOne = kept.chosen;
  }

  view(): VideoInputsView {
    return { inputs: this.inputs.map((i) => ({ ...i })), chosenId: this.chosen()?.id ?? null };
  }

  /**
   * The chosen video input (Session 55): what a stage layout's video input box shows and LIVE's one press puts up on
   * the audience. The one chosen in the Stage screen panel while the list has it, else the first in the list; null
   * with none.
   */
  chosen(): VideoInput | null {
    const found = this.inputs.find((i) => i.id === this.chosenOne) ?? this.inputs[0];
    return found ? { ...found } : null;
  }

  /** The Stage screen panel's Video input (Session 55): this one chosen, and kept on this computer. */
  choose(id: unknown): VideoInputResult {
    const input = typeof id === 'string' ? this.inputs.find((i) => i.id === id) : undefined;
    if (!input) return { ok: false, message: GONE };
    const was = this.chosenOne;
    this.chosenOne = input.id;
    const kept = this.keep(this.inputs);
    if (kept) {
      this.chosenOne = was;
      return kept;
    }
    this.deps.log('info', 'Video input chosen for the stage and LIVE’s one press');
    return { ok: true, view: this.view() };
  }

  /** An input by its id, for the engine's showInput (and a picture-in-picture box's), or null. */
  get(inputId: string): VideoInput | null {
    const found = this.inputs.find((i) => i.id === inputId);
    return found ? { ...found } : null;
  }

  /**
   * The input a playlist item or a slide's background cue names (Session 51: shared/video-and-sound/video-inputs.ts inputNamed),
   * or null when this computer has none of that name.
   */
  named(name: string): VideoInput | null {
    const found = inputNamed(this.inputs, name);
    return found ? { ...found } : null;
  }

  /** Add a Video Input…: one of this computer's cameras or capture inputs, named. */
  add(raw: unknown): VideoInputResult {
    const parsed = fieldsSchema.safeParse(raw);
    if (!parsed.success || parsed.data.device.startsWith('drashti-camera:'))
      return { ok: false, message: CANNOT_KEEP };
    return this.addKept(parsed.data);
  }

  /** Only the Main-owned secure camera service creates UUID capture keys; ordinary IPC/network fields cannot. */
  addWireless(raw: unknown): VideoInputResult {
    const parsed = fieldsSchema.safeParse(raw);
    if (
      !parsed.success ||
      !wirelessCameraId(parsed.data.device) ||
      this.inputs.some((input) => input.device === parsed.data.device)
    )
      return { ok: false, message: CANNOT_KEEP };
    return this.addKept(parsed.data);
  }

  private addKept(raw: unknown): VideoInputResult {
    const parsed = fieldsSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, message: CANNOT_KEEP };
    const checked = this.check(parsed.data, null);
    if (typeof checked === 'string') return { ok: false, message: checked };
    if (this.inputs.length >= VIDEO_INPUTS_MAX)
      return {
        ok: false,
        message: `This computer keeps ${String(VIDEO_INPUTS_MAX)} video inputs at most: remove one first.`,
      };
    const input: VideoInput = { id: randomUUID(), ...checked };
    const kept = this.keep([...this.inputs, input]);
    if (kept) return kept;
    this.deps.log('info', `Video input added (${String(this.inputs.length)} on this computer)`);
    return { ok: true, view: this.view() };
  }

  /**
   * A change to one (its name, its device, fit or fill): the screens follow while it is up. Renamed (Session 52),
   * the library's items and slides that named it take its new name in the same change, so none is left Not on
   * this computer; when the library cannot take it, the input keeps its name.
   */
  update(id: unknown, raw: unknown): VideoInputResult {
    const was = typeof id === 'string' ? this.inputs.find((i) => i.id === id) : undefined;
    if (!was) return { ok: false, message: GONE };
    const parsed = fieldsSchema.partial().safeParse(raw);
    if (!parsed.success) return { ok: false, message: CANNOT_KEEP };
    const checked = this.check({ ...was, ...defined(parsed.data) }, was.id);
    if (typeof checked === 'string') return { ok: false, message: checked };
    if (
      checked.device !== was.device &&
      (checked.device.startsWith('drashti-camera:') || was.device.startsWith('drashti-camera:'))
    )
      return { ok: false, message: CANNOT_KEEP };
    const input: VideoInput = { id: was.id, ...checked };
    const kept = this.keep(
      this.inputs.map((i) => (i.id === was.id ? input : i)),
      input.name === was.name ? undefined : { from: was.name, to: input.name },
    );
    if (kept) return kept;
    const bg = this.deps.background();
    const inBox = this.inBox()?.inputId === input.id;
    if ((bg?.kind === 'input' && bg.inputId === input.id) || inBox) this.deps.refresh({ ...input });
    return { ok: true, view: this.view() };
  }

  /**
   * Remove one from the list. Never the input up now: the screens draw only an input this list has, so it stays
   * listed until it is cleared (the show never changes from Media's list).
   */
  remove(id: unknown): VideoInputResult {
    const input = typeof id === 'string' ? this.inputs.find((i) => i.id === id) : undefined;
    if (!input) return { ok: false, message: GONE };
    const bg = this.deps.background();
    if (bg?.kind === 'input' && bg.inputId === input.id)
      return { ok: false, message: `“${input.name}” is on the screens: clear it first, then remove it.` };
    // In the picture-in-picture box (Session 50): the same, for the same reason.
    if (this.inBox()?.inputId === input.id)
      return {
        ok: false,
        message: `“${input.name}” is in the picture-in-picture box: take it off first, then remove it.`,
      };
    // The chosen one removed (Session 55): the first in the list is chosen again.
    const was = this.chosenOne;
    if (was === input.id) this.chosenOne = null;
    const kept = this.keep(this.inputs.filter((i) => i.id !== input.id));
    if (kept) {
      this.chosenOne = was;
      return kept;
    }
    this.deps.log('info', `Video input removed (${String(this.inputs.length)} on this computer)`);
    return { ok: true, view: this.view() };
  }

  /** Whether Drashti may use the cameras now. */
  access(): CameraAccess {
    return this.deps.camera.access();
  }

  /** A Mac: macOS's question (the page has said why first). How it stands then. */
  async askAccess(): Promise<CameraAccess> {
    const access = await this.deps.camera.ask();
    this.publish();
    return access;
  }

  openSettings(): Promise<void> {
    return this.deps.camera.openSettings();
  }

  status(): VideoInputStatus {
    return { stopped: this.stopped, access: this.deps.camera.access() };
  }

  /** A page drawing the input up now says how it stands (`page`: its web contents' id). */
  report(page: number, raw: unknown): void {
    const parsed = reportSchema.safeParse(raw);
    if (!parsed.success) return;
    const { inputId, state, box } = parsed.data;
    // Of the box's picture (Session 51): heard only by its check after a restart.
    if (box === true) {
      this.boxSays(inputId, state);
      return;
    }
    const bg = this.deps.background();
    if (bg?.kind !== 'input' || bg.inputId !== inputId) return;
    this.follow();
    const pending = this.waiting.background;
    if (pending?.showing === showingOf(bg)) {
      if (state === 'missing') {
        // Not on this computer after the restart: off the screens, and the recovery notice names it.
        this.deps.log(
          'warn',
          'The video input put back after the restart is not on this computer: taken off',
        );
        pending.done(pending.name);
        this.deps.clearBackground();
        return;
      }
      pending.done(null);
    }
    this.words.set(page, state);
    this.recount(bg);
  }

  /** A page closed: what it said is forgotten. */
  pageGone(page: number): void {
    if (!this.words.delete(page)) return;
    const bg = this.deps.background();
    if (bg?.kind === 'input') this.recount(bg);
  }

  /** The show changed: follow the background (an input up, put back, replaced or cleared). */
  follow(): void {
    // The box's input put back after a restart (Session 51): another box, or none, ends its check.
    const box = this.waiting.box;
    if (box && box.showing !== this.inBox()?.showing) box.done(null);
    const bg = this.deps.background();
    const showing = bg?.kind === 'input' ? showingOf(bg) : null;
    if (showing === this.following) {
      // The same showing, renamed in Media while up: the notice says its new name.
      const stopped = this.stopped;
      if (bg?.kind === 'input' && stopped !== null && stopped.name !== bg.name) this.recount(bg);
      return;
    }
    this.following = showing;
    this.words.clear();
    this.stopped = null;
    const pending = this.waiting.background;
    if (pending && pending.showing !== showing) pending.done(null);
    this.publish();
  }

  /**
   * Restart recovery has just put the show back: an input it put back as the background, or in the
   * picture-in-picture box (Session 51), waits for the first page drawing it there to say whether it is on this
   * computer (`settled` and `boxSettled` answer then, or after RESTORE_WAIT_MS with no word, or once something
   * else is up there).
   */
  restored(): void {
    const bg = this.deps.background();
    if (bg?.kind === 'input') {
      this.follow();
      this.waitFor('background', showingOf(bg), bg.name);
    }
    const box = this.inBox();
    if (box) this.waitFor('box', box.showing, box.name);
  }

  /** The name of the input restart recovery put back that was not on this computer (taken off), or null. */
  settled(): Promise<string | null> {
    return this.answers.background;
  }

  /** The same for the input it put back in the picture-in-picture box (Session 51: the box taken off). */
  boxSettled(): Promise<string | null> {
    return this.answers.box;
  }

  close(): void {
    this.waiting.background?.done(null);
    this.waiting.box?.done(null);
  }

  /** The video input in the picture-in-picture box now (Session 50), with its showing, or null. */
  private inBox(): ReturnType<typeof boxInputOf> {
    return boxInputOf(this.deps.box());
  }

  /** A page says how the box's input stands: right after a restart, one not on this computer takes the box off. */
  private boxSays(inputId: string, state: VideoInputReport['state']): void {
    const pending = this.waiting.box;
    const box = this.inBox();
    if (!pending || box?.inputId !== inputId || box.showing !== pending.showing) return;
    if (state !== 'missing') {
      pending.done(null);
      return;
    }
    this.deps.log(
      'warn',
      'The video input put back in the picture-in-picture box after the restart is not on this computer: taken off',
    );
    pending.done(pending.name);
    this.deps.takeOffBox();
  }

  /** Wait for the first page's word on the input put back in `place` after a restart, at most RESTORE_WAIT_MS. */
  private waitFor(place: Place, showing: string, name: string): void {
    let answer: (gone: string | null) => void = () => undefined;
    this.answers[place] = new Promise((resolve) => {
      answer = resolve;
    });
    const schedule =
      this.deps.schedule ??
      ((ms: number, run: () => void) => {
        const t = setTimeout(run, ms);
        return () => {
          clearTimeout(t);
        };
      });
    let cancel: () => void = () => undefined;
    const pending: Pending = {
      showing,
      name,
      done: (gone) => {
        if (this.waiting[place] !== pending) return;
        this.waiting[place] = null;
        cancel();
        answer(gone);
      },
    };
    this.waiting[place] = pending;
    cancel = schedule(RESTORE_WAIT_MS, () => {
      pending.done(null);
    });
  }

  /** A name and a device as they are kept, or why not. */
  private check(fields: z.infer<typeof fieldsSchema>, self: string | null): Omit<VideoInput, 'id'> | string {
    // Cleaned as Rename… cleans a name (X14), as a phone's name for an input is: nothing visible is no name.
    const name = nfc(cleanRenameName(fields.name));
    if (name === '') return 'Give the video input a name, such as “Input 1”.';
    if (name.length > VIDEO_INPUT_NAME_MAX)
      return `A video input’s name has ${String(VIDEO_INPUT_NAME_MAX)} characters at most.`;
    const taken = this.inputs.find((i) => i.id !== self && sameInputName(i.name, name));
    if (taken) return `There is already a video input called “${taken.name}”: give this one another name.`;
    // The device's name exactly as this computer gives it: every page finds the camera by it.
    if (fields.device === '') return 'Choose one of this computer’s cameras or capture inputs.';
    return { name, device: fields.device, fit: fields.fit };
  }

  /**
   * Keep the list on disk, then tell the operator window; why not, when it could not be written. Renamed (Session
   * 52), the library's names are carried and the list is kept inside that one write (carry), before anyone is told.
   */
  private keep(inputs: VideoInput[], renamed?: { from: string; to: string }): VideoInputResult | null {
    if (!renamed)
      try {
        writeVideoInputs(this.deps.userData, inputs, this.chosenOne);
      } catch (error) {
        return this.notSaved(error);
      }
    const before = this.inputs;
    this.inputs = inputs;
    if (renamed) {
      const refused = this.carry(renamed, before);
      if (refused) return refused;
    }
    this.deps.changed(this.view());
    return null;
  }

  /** The list could not be written: said in the log, and why to the operator. */
  private notSaved(error: unknown): VideoInputResult {
    this.deps.log('warn', `The video inputs could not be saved: ${String(error)}`);
    return { ok: false, message: 'The video inputs could not be saved on this computer. Try again.' };
  }

  /**
   * A rename's names carried in the library (Session 52), the list holding the new name already. The list is written
   * last inside the library's one write (pairsafe27 SHOULD-1), so the library and the list on disk keep the new name
   * together or neither does: the library refusing first, the list is never written; the list's write refused, the
   * library takes nothing; written, and the library's write failing as it finishes, the list is put back as it was.
   * Either way it keeps its name here too, and the words say why. Once the library has the new name the rename
   * stands, whatever happens as the rest of Drashti hears of it (only logged): undoing it then would leave the
   * library naming an input this computer no longer has, every item and slide that named it Not on this computer.
   */
  private carry(renamed: { from: string; to: string }, before: VideoInput[]): VideoInputResult | null {
    const inputs = this.inputs;
    const list: { written: boolean; refused?: { error: unknown } } = { written: false };
    let heard: () => void;
    try {
      heard = this.deps.renamed(renamed.from, renamed.to, () => {
        try {
          writeVideoInputs(this.deps.userData, inputs, this.chosenOne);
        } catch (error) {
          list.refused = { error };
          throw error;
        }
        list.written = true;
      });
    } catch (error) {
      this.inputs = before;
      if (list.refused) return this.notSaved(list.refused.error);
      this.deps.log(
        'warn',
        `A renamed video input’s playlist items and slides could not be changed, so it keeps its name: ${String(error)}`,
      );
      if (list.written)
        try {
          writeVideoInputs(this.deps.userData, before, this.chosenOne);
        } catch (again) {
          this.deps.log('warn', `The video inputs could not be put back as they were: ${String(again)}`);
        }
      return {
        ok: false,
        message: `The playlists and slides that name “${renamed.from}” could not be changed, so it keeps its name. Try again.`,
      };
    }
    try {
      heard();
    } catch (error) {
      this.deps.log(
        'warn',
        `A renamed video input’s playlist items and slides took its new name, but not everything heard of it: ${String(error)}`,
      );
    }
    return null;
  }

  /** Stopped while any page drawing the input says it is not playing. */
  private recount(bg: InputBackground): void {
    const stopped = [...this.words.values()].some((w) => w !== 'playing');
    this.stopped = stopped ? { inputId: bg.inputId, name: bg.name } : null;
    this.publish();
  }

  private publish(): void {
    const status = this.status();
    if (this.told && sameStatus(this.told, status)) return;
    const was = this.told?.stopped ?? null;
    this.told = status;
    if (status.stopped && !was) this.deps.log('warn', 'The video input on the screens stopped');
    else if (!status.stopped && was)
      this.deps.log('info', 'The video input on the screens plays again, or is off');
    this.deps.statusChanged(status);
  }
}

/** The fields given, without the ones left out (a page may send one as undefined). */
function defined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}
