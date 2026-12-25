import { type ForkOptions, type UtilityProcess, utilityProcess } from 'electron';
import { log } from '../logs/log';

/**
 * Every utility process Main starts (n4's sweep, CRASH 3, alpha.27). Electron 44 emits 'error' ('FatalError': an
 * out-of-memory or another V8 fatal error in the worker) and then 'exit', whether or not 'error' is heard. Unheard, the
 * 'error' is thrown in Main as an uncaught exception, a crash entry for a worker's end that the caller's 'exit'
 * handling already deals with. Here it is heard and logged by its kind alone: its location can be a file path, and its
 * diagnostic report is never logged. The caller's 'exit' handling still decides what happens next.
 */
export function forkUtility(modulePath: string, args: string[], options: ForkOptions): UtilityProcess {
  const child = utilityProcess.fork(modulePath, args, options);
  child.on('error', (type) => {
    log.warn(`${options.serviceName ?? 'A utility process'} stopped on a fatal error (${type})`);
  });
  return child;
}
