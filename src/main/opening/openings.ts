import { type BrowserWindow, dialog } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '../../shared/bridge/ipc';
import { OPENING_SOUND_MAX_BYTES, openingLengthOf } from '../../shared/wallpapers/opening';
import { anyTestSwitch, sw } from '../app/switches';
import { handle } from '../ipc/handle';
import { log } from '../logs/log';
import { type MediaProtocolDeps, openingCopyPath, openingSoundBytes } from '../media/media-protocol';
import { openingFilmPlace, openingFilmsIn, openingPhotoPlace, openingPhotoThere } from './opening-photo';
import { OpeningService, type OpeningServiceDeps } from './opening-service';
import { OpeningSoundSeen, type SoundAsksRead } from './opening-sound-seen';
import { OpeningKeys, openingKeysLimitMs, openingWaitsToBeSeen } from './opening-start';

/*
 * The owner's openings (Session 55; alpha.33, the owner's words of 30 Dec 2026: "keep drashti animations on my laptop …
 * but remove opening for all other than me"): on a computer whose data folder has the folder `openings`
 * (opening-folder.ts), and only there, this file is loaded, File › Opening… is in the menu, and a photo or a film stands
 * over the operator window as Drashti starts. Every other computer opens straight into its window and has none of it.
 */

type OpeningEvent = (typeof IPC.opening)['key' | 'shown' | 'open'];
type Fixed = 'hasCopy' | 'defaultPhoto' | 'films' | 'log' | 'boot';

export interface OpeningsDeps extends Omit<OpeningServiceDeps, Fixed> {
  /** The folder `openings`. */
  dir: string;
  boot: Omit<OpeningServiceDeps['boot'], 'testNotAsking'>;
  fromOperator(event: Electron.IpcMainInvokeEvent): boolean;
  operatorWindow(): BrowserWindow | null;
  tell(channel: OpeningEvent, value: { at: number }): void;
  /** How many show screens cover the operator window's display. */
  covering(): number;
  /** The appearance's window colour, and its base. */
  colour(): string;
  base(): string;
  /** It plays from now on; it is over, or there is none at this start. */
  plays(): void;
  over(): void;
}

export type Openings = ReturnType<typeof beginOpenings>;

export function beginOpenings(o: OpeningsDeps) {
  const photo = openingPhotoPlace(o.dir);
  const service = new OpeningService({
    ...o,
    // A test sees it only when it asks (DRASHTI_TEST_OPENING=1); a packaged Drashti honours no test switch.
    boot: { ...o.boot, testNotAsking: anyTestSwitch() && sw('DRASHTI_TEST_OPENING') !== '1' },
    hasCopy: (sha256) => existsSync(join(o.mediaDir, openingCopyPath(sha256))),
    defaultPhoto: () => openingPhotoThere(photo),
    films: () => openingFilmsIn(o.dir),
    log: (line) => {
      log.info(line);
    },
  });
  const files: Pick<MediaProtocolDeps, 'openingPhoto' | 'openingFilm' | 'openingSound'> = {
    openingPhoto: () => photo,
    openingFilm: (film, part) => openingFilmPlace(o.dir, film, part),
    openingSound: (sha256) => service.soundFile(sha256),
  };
  // Tests only, never a packaged Drashti (P_EVIDENCE_V1, macp9): the asks for the opening's sound, counted with their
  // times and answers for P10's evidence line, read through globalThis.drashtiTestOpeningSound.
  const seen = anyTestSwitch() ? new OpeningSoundSeen(() => performance.now()) : null;
  if (seen)
    (globalThis as { drashtiTestOpeningSound?: () => SoundAsksRead }).drashtiTestOpeningSound = () =>
      seen.read();

  /** When the operator window was made; whether its page was loaded again (or its process ended) since. */
  let madeAt = Date.now();
  let pageAgain = false;
  /** When it started playing, while it plays. */
  let since: number | null = null;
  let limit: NodeJS.Timeout | null = null;
  /** The operator window has been on screen since it was made: its first 'show' (a Mac's comes as it is uncovered). */
  let windowSeen = false;
  /** It waits for the operator window to be on screen: covered from its start (alpha.28, a-openshown). */
  let unseen = false;
  let length = 0;
  // Any key ends it, and the main process keeps that key from the page and the menu (Space never moves the show on).
  const keys = new OpeningKeys(() => {
    o.tell(IPC.opening.key, { at: Date.now() });
  });
  /** What the operator window opened on, while its opening is to come or plays (alpha.28). */
  let opensOn: ReturnType<typeof service.coming> = null;
  const over = () => {
    o.over();
    if (opensOn) {
      opensOn = null;
      o.operatorWindow()?.setBackgroundColor(o.colour());
    }
    unseen = false;
    keys.stop();
    if (limit) clearTimeout(limit);
    limit = null;
  };
  // A page that never says it ended (it stopped, say) leaves the keys to the show soon after (opening-start.ts).
  const limited = () => {
    if (limit) clearTimeout(limit);
    limit = setTimeout(over, openingKeysLimitMs(unseen, length));
  };
  const again = () => {
    pageAgain = true;
    keys.reset();
  };
  const only = (what: string) => ({ ok: false as const, message: `Only the operator window can ${what}.` });
  const change = only('change the opening');

  handle(IPC.opening.atStart, (e) => {
    if (!o.fromOperator(e)) return null;
    const plan = service.atStart({ pageAgain, sinceWindow: Date.now() - madeAt });
    if (!plan) {
      over();
      return null;
    }
    o.plays();
    since = Date.now();
    keys.start();
    // A Mac with one display, a show screen restored over the operator window before that window was ever on screen:
    // a Mac never counts it as shown, and the opening's sound made in it stayed silent (CI's Mac, P10). It waits for
    // the window to be on screen, told here (watch). Never otherwise: the start is as before (a-openshown).
    unseen = openingWaitsToBeSeen({
      mac: process.platform === 'darwin',
      seen: windowSeen,
      covering: o.covering(),
    });
    if (unseen) log.info('Opening: waits for the operator window to be on screen (a screen covers it)');
    length = openingLengthOf(plan);
    limited();
    return unseen ? { ...plan, unseen } : plan;
  });
  handle(IPC.opening.ended, (e, how, figures) => {
    if (!o.fromOperator(e) || since === null) return null;
    over();
    // With the window's figures for it (Session 58), read whole by the service.
    service.ended(how === 'key' || how === 'click' ? how : 'itself', Date.now() - since, figures);
    since = null;
    return null;
  });
  handle(IPC.opening.view, () => service.view());
  handle(IPC.opening.setOn, (e, on) =>
    o.fromOperator(e) && typeof on === 'boolean' ? service.setOn(on) : change,
  );
  handle(IPC.opening.setChoice, (e, choice) => (o.fromOperator(e) ? service.setChoice(choice) : change));
  handle(IPC.opening.loadPack, async (e) => {
    const parent = o.operatorWindow();
    if (!o.fromOperator(e) || !parent) return only('load the opening pack');
    const picked = await dialog.showOpenDialog(parent, {
      title: 'Load the Opening Pack',
      message: 'Choose the opening pack’s folder: the one with the photos folder in it.',
      buttonLabel: 'Load',
      properties: ['openDirectory'],
    });
    const dir = picked.canceled ? null : (picked.filePaths[0] ?? null);
    return dir === null ? null : service.loadPack(dir);
  });
  handle(IPC.opening.removeSound, (e) => (o.fromOperator(e) ? service.removeSound() : change));
  handle(IPC.opening.saveCopy, (e, mediaId, bytes) =>
    o.fromOperator(e) && typeof mediaId === 'string'
      ? service.saveCopy(mediaId, bytes)
      : only('keep a photo’s copy'),
  );
  // The pack's kept sound's bytes for the operator window's Web Audio (alpha.28, a28-hidden): the same file, under the
  // same checks, as drashti-media://opening-sound/<sha256> serves; never a media element a launch's media hold keeps
  // silent (CI's Mac, P10).
  handle(IPC.opening.sound, (e, sha256) => {
    if (!o.fromOperator(e) || typeof sha256 !== 'string') return null;
    const read = () =>
      openingSoundBytes(
        sha256,
        { mediaDir: o.mediaDir, openingSound: files.openingSound, warn: (m) => log.warn(m) },
        OPENING_SOUND_MAX_BYTES,
      );
    return seen ? seen.answer(read) : read();
  });

  return {
    files,
    /** File › Opening…. */
    open: () => {
      o.tell(IPC.opening.open, { at: Date.now() });
    },
    /**
     * What the operator window, about to be made, opens on: the opening's own field, never black (alpha.28), and its
     * photo, painted from the window's first frame (the owner, 11 Dec ~23:54: "coulnt see the photo"); or null, no opening
     * at this start (the log says why).
     */
    coming: () => {
      opensOn = service.coming();
      if (!opensOn) {
        service.atStart({ pageAgain, sinceWindow: 0 });
        over();
      }
      return opensOn && { field: opensOn.field(o.base()), photo: opensOn.photo };
    },
    /** The appearance gives every window its own colour as it changes (the graphics chip said, at start): the field again. */
    colourAgain: () => {
      if (opensOn) o.operatorWindow()?.setBackgroundColor(opensOn.field(o.base()));
    },
    /**
     * The operator window, just made: timed from now; a page loaded again (the watchdog's reload, Reload Operator Window)
     * or gone never plays it; and while it plays, the keys are its own (before the page and the menu).
     */
    watch: (win: BrowserWindow) => {
      madeAt = Date.now();
      let pages = 0;
      win.webContents.on('did-navigate', () => {
        pages += 1;
        if (pages > 1) again();
      });
      win.webContents.on('render-process-gone', again);
      win.webContents.on('before-input-event', (event, input) => {
        if (keys.take(input)) event.preventDefault();
      });
      // On screen: the time of one covered from its start may begin.
      win.once('show', () => {
        windowSeen = true;
        if (!unseen) return;
        unseen = false;
        log.info('Opening: the operator window is on screen');
        o.tell(IPC.opening.shown, { at: Date.now() });
        limited();
      });
    },
    /** The operator window is made again (a quit that did not go ahead): no start, so no opening. */
    again,
  };
}
