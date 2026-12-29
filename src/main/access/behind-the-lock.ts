import type { SignInGround } from '../../shared/access/sign-in-ground';
import { app, type BrowserWindow, type IpcMainInvokeEvent, net, powerMonitor } from 'electron';
import { ClockSetInAll } from '../engine/timers/clock-step';
import { gateChannels } from '../ipc/handle';
import { log } from '../logs/log';
import { installLockedMenu } from '../menu/menu';
import { LOCK_REASON_TEXT } from '../../shared/access/access';
import { packaged, sw, swMs } from '../app/switches';
import { createLockWindow, registerAccessIpc } from './access-ipc';
import { AccessClient, accessSwitches, accessTarget } from './client';
import { electronTransport } from './electron-transport';
import { isLetIn, onAccessChange } from './gate';
import { closeOnceShown, onceTheLightIsUp } from './lock-goes';
import { mayRunWhileLocked } from './locked-requests';
import { accessComputer, computerId, type ComputerIdResult, earlyOrNow } from './identity';
import { networkAddresses, networkFromFile, type NetworkNow, watchNetwork } from './network-watch';
import { AccessService, AskedFile, keptAt, performanceAccessFolder } from './service';
import { AccessStore } from './store';

/*
 * Main behind the lock (Session 54, access by Gmail). Before anything of Drashti opens (its library, the screens,
 * the stream, the phones, the nodes), this computer's access is checked with the list: let in, Drashti opens as it
 * always has; not let in, the lock window. Every request from a window passes the gate from now on (handle.ts), and
 * the menu has Quit and the editing keys only until Drashti opens. A self-test opens at once with its controls
 * locked, and never asks the list. When the computer's network comes back, the list is asked at once if it has not
 * answered (network-watch.ts, Session 55).
 */

/** Still checking after this long: the lock window shows, saying so. Let in sooner, it never shows. */
const LOCK_WINDOW_AFTER_MS = 1000;

export interface BehindTheLock {
  service: AccessService;
  /** The list's calls (null with no list to ask): the owner's are made with it too (the Access List, E4). */
  client: AccessClient | null;
  /** Not let in, nor a self-test: nothing may act (the engine's commands, the phones). */
  shut(): boolean;
  /** Check, and open once let in (a self-test opens at once, its controls locked). */
  begin(): void;
  /** The operator window is ready: `show` it now, or once the light of a token just taken is up (lock-goes.ts). */
  firstShow: (show: () => void) => void;
  /** Whether the lock window stands. */
  stands: () => boolean;
}

/** This computer's id, worked out (never the keychain, E6). */
const thisComputer = (): Promise<ComputerIdResult> =>
  computerId({
    platform: process.platform,
    packaged: packaged(),
    switches: accessSwitches,
    // Windows' own folder, where reg.exe is (its MachineGuid), wherever Windows is installed.
    systemRoot: process.env['SystemRoot'],
  });

let early: Promise<ComputerIdResult> | null = null;
/**
 * A program of the system's own says the id, so index.ts asks as soon as Drashti knows it is the only one running,
 * while Chromium starts (alpha.31): the lock waits for this answer, and asks again when it brings none.
 */
export function askThisComputer(): void {
  early = thisComputer();
}

/** The lock made ready: this computer's id, the list's calls, the requests' gate, the menu with Quit only. */
export async function prepareTheLock(o: {
  version: string;
  selfTest: boolean;
  /** The tests' placeholder computer name (DRASHTI_TEST_COMPUTER_NAME, never when packaged): the list's name for it. */
  computerName?: string;
  /** The appearance's window colour, for the lock window. */
  background: () => string;
  /** What stands behind the card where people sign in. */
  ground: () => SignInGround;
  /** Whether a request comes from the operator window: a self-test keeps its controls locked. */
  fromOperator: (event: IpcMainInvokeEvent) => boolean;
  /** The operator window, once Drashti has opened: it shows the stop and the countdown. */
  operatorWindow: () => BrowserWindow | null;
  /** No light is to come: nothing is to move, by Drashti's own choice or this computer's, or it is slow. */
  still: () => boolean;
  /** A show waits to be put back after a crash: this start asks nobody to sign in again (alpha.32). */
  showWaits: () => boolean;
  /** Drashti opens (index.ts's start). */
  open: () => void;
  /** Opening stopped in the middle (index.ts's startFailed): nothing else would say so. */
  openFailed: (error: unknown) => void;
  /**
   * The performance check (Session 54, E review): it runs only on a computer let in. Its access is checked with the
   * list as any start's is, from this computer's own data folder (`home`), never its throwaway one; and only once let
   * in does it open and act. Locked, or no answer: `notLetIn` says why, and the check stops.
   */
  performance?: { home: string; notLetIn: (why: string) => void };
}): Promise<BehindTheLock> {
  const userData = app.getPath('userData');
  const perfCheck = o.performance;
  // A self-test asks nothing; the performance check asks as any start does.
  const selfTest = o.selfTest && !perfCheck;
  const accessDir = perfCheck
    ? performanceAccessFolder({
        packaged: packaged(),
        home: perfCheck.home,
        testFolder: sw('DRASHTI_TEST_ACCESS_HOME'),
      })
    : userData;
  const store = new AccessStore(accessDir, (error) => {
    log.warn(`Access: what a check brought could not be kept in the data folder (${error.message})`);
  });
  // Never the keychain at start (E6): the access is a file in the data folder; the computer's id is worked out.
  const computer = selfTest
    ? { ok: false as const, reason: 'a self-test asks nothing' }
    : await earlyOrNow(early, thisComputer);
  const target = selfTest ? null : accessTarget({ packaged: packaged(), switches: accessSwitches });
  let calls: AccessClient | null = null;
  if (target && computer.ok)
    try {
      calls = new AccessClient({
        url: target.url,
        publicKey: target.publicKey,
        local: target.local,
        computer: accessComputer(computer.id, o.version, process.platform, o.computerName),
        transport: electronTransport,
        // Never at or below the last one sent, whatever this computer's clock does (kept in the data folder); this
        // computer's clock when it cannot be kept, never a call that fails to go.
        at: keptAt(
          store,
          () => Date.now(),
          (line) => {
            log.warn(line);
          },
        ),
        ...timeout(),
      });
    } catch (error) {
      log.warn('Access: the access list’s key could not be read', error);
    }
  if (target?.local) log.info('Access: asking the stand-in list on 127.0.0.1 (a test switch)');
  // This computer's clock set while it is awake; what goes by as it sleeps is time without an answer, as before.
  const clockSet = new ClockSetInAll();
  powerMonitor.on('suspend', () => {
    clockSet.sleeps();
  });
  powerMonitor.on('resume', () => {
    clockSet.wakes();
  });
  const service = new AccessService({
    calls,
    kept: store,
    asked: new AskedFile(accessDir),
    computer,
    selfTest,
    // The performance check's own run adds nothing to this computer's totals.
    counts: !perfCheck,
    asksAgain: () => !perfCheck && !o.showWaits(),
    version: o.version,
    // The monotonic clock: the hour without an answer never follows the computer's clock.
    monotonic: () => performance.now(),
    now: () => Date.now(),
    clockSet: () => clockSet.now(),
    setTimer: (ms, run) => {
      const t = setTimeout(run, ms);
      return () => {
        clearTimeout(t);
      };
    },
    log: (level, message) => {
      log[level](message);
    },
    ...testTimes(),
  });

  let lockWindow: BrowserWindow | null = null;
  let opened = false;
  let firstShow = (show: () => void) => {
    show();
  };
  registerAccessIpc({
    service,
    quit: () => {
      app.quit();
    },
    windows: () => [lockWindow, o.operatorWindow()],
  });
  // Every request from a window, from now on: while not let in, the lock screen's and Quit, and Drashti's own screens'
  // reads and reports (locked-requests.ts), never the operator window's. Once Drashti opens, the lock window is only
  // looked at until it goes (lock-goes.ts): whatever its page still asks is refused, as if it were gone.
  gateChannels(
    (channel, event) =>
      !(opened && event.sender === lockWindow?.webContents) &&
      (isLetIn() ||
        mayRunWhileLocked(channel, {
          url: event.senderFrame?.url ?? '',
          operatorWindow: o.fromOperator(event),
        })),
  );
  installLockedMenu();

  // The network coming back: the list asked at once while it has not answered (Session 55). Never in a self-test.
  if (!selfTest && calls) {
    const file = sw('DRASHTI_TEST_NETWORK_FILE');
    const read = (): NetworkNow =>
      file !== undefined && file !== ''
        ? networkFromFile(file)
        : { online: net.isOnline(), addresses: networkAddresses() };
    const stopWatching = watchNetwork({
      read,
      every: (ms, run) => {
        const t = setInterval(run, ms);
        return () => {
          clearInterval(t);
        };
      },
      onResume: (run) => {
        powerMonitor.on('resume', run);
        return () => {
          powerMonitor.off('resume', run);
        };
      },
      back: (why) => {
        service.networkBack(why);
      },
    });
    app.once('will-quit', stopWatching);
  }

  const open = () => {
    try {
      o.open();
    } catch (error) {
      o.openFailed(error);
    }
  };
  const begin = () => {
    if (selfTest) {
      service.start();
      open();
      return;
    }
    if (perfCheck) {
      beginPerformance(perfCheck.notLetIn);
      return;
    }
    beginLocked();
  };
  /** The performance check: open once let in; locked or no answer, say why and stop (never the lock window). */
  const beginPerformance = (notLetIn: (why: string) => void) => {
    let said = false;
    onAccessChange((state) => {
      if (opened || said) return;
      if (state.phase === 'in' || state.phase === 'warning') {
        opened = true;
        log.info('Access: let in: the performance check runs');
        open();
      } else if (state.phase === 'locked') {
        said = true;
        notLetIn(
          state.reason === null
            ? 'This computer is not let in: let it in first (Request Access, or I Have a Token), then run the performance check again.'
            : LOCK_REASON_TEXT[state.reason],
        );
      }
    });
    service.start();
  };
  const beginLocked = () => {
    const showLock = () => {
      if (opened || lockWindow) return;
      lockWindow = createLockWindow(o.background(), o.ground());
      lockWindow.on('closed', () => {
        lockWindow = null;
        // Closed before Drashti opened: Drashti quits, as it does when its window closes.
        if (!opened) app.quit();
      });
    };
    app.on('second-instance', () => {
      if (opened || !lockWindow || lockWindow.isDestroyed()) return;
      if (lockWindow.isMinimized()) lockWindow.restore();
      lockWindow.focus();
    });
    const lockAfter = setTimeout(showLock, LOCK_WINDOW_AFTER_MS);
    // Never at an ordinary start, however long the list takes to answer it: only a token typed now has a light to see.
    let byToken = false;
    const stopHearing = service.onView(({ busy, message, reason }) => {
      byToken = busy === 'redeeming' || (byToken && message === null && reason === null);
    });
    onAccessChange((state) => {
      if (opened) return;
      if (state.phase === 'in' || state.phase === 'warning') {
        opened = true;
        clearTimeout(lockAfter);
        log.info('Access: let in: Drashti opens');
        stopHearing();
        if (byToken && lockWindow) firstShow = onceTheLightIsUp(lockWindow, o.still);
        open();
        // Once the operator window is there: closing the last window would quit.
        if (lockWindow)
          closeOnceShown({
            lock: lockWindow,
            operator: o.operatorWindow(),
            quits: (run) => {
              app.once('before-quit', run);
              return () => app.off('before-quit', run);
            },
            accessEnds: (run) =>
              onAccessChange(() => {
                if (!isLetIn()) run();
              }),
          });
      } else if (state.phase === 'locked') {
        clearTimeout(lockAfter);
        showLock();
      }
    });
    service.start();
  };
  return {
    service,
    client: calls,
    shut: () => !selfTest && !isLetIn(),
    begin,
    firstShow: (show) => {
      firstShow(show);
    },
    stands: () => lockWindow !== null,
  };
}

/** Tests only (never a packaged Drashti): each call's time limit, shorter. */
function timeout(): { timeoutMs?: number } {
  const ms = swMs('DRASHTI_TEST_ACCESS_TIMEOUT_MS');
  return ms === null ? {} : { timeoutMs: ms };
}

/**
 * Tests only (never a packaged Drashti): checks more often, the stop sooner and the bar sooner, so a test need not wait
 * minutes.
 */
function testTimes(): { checkEveryMs?: number; stopAfterMs?: number; barAfterMs?: number } {
  const every = swMs('DRASHTI_TEST_ACCESS_CHECK_MS');
  const stop = swMs('DRASHTI_TEST_ACCESS_STOP_MS');
  const bar = swMs('DRASHTI_TEST_ACCESS_BAR_MS');
  return {
    ...(every === null ? {} : { checkEveryMs: every }),
    ...(stop === null ? {} : { stopAfterMs: stop }),
    ...(bar === null ? {} : { barAfterMs: bar }),
  };
}
