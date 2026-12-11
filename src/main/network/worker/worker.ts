import type { ToNetworkWorker } from './protocol';
import { runNetworkWorker } from './run';

/*
 * The network worker: an Electron utility process (started by
 * src/main/network/network-worker.ts) that runs Drashti's HTTP and WebSocket
 * server, so the main process, which carries every slide change, hands it
 * each engine message once and the worker sends it to every device.
 */

// A Ctrl-C in the terminal that started Drashti reaches every process of its group at once (the owner's quit of
// 11 Dec 23:53: signal 2). Chromium's own helpers let it pass, and Main turns it into its quit; this worker, a Node
// utility process, died of it first, so Main took it for a problem ("stopped by the system", said at the next start).
// It lets it pass too: the quit stops it (network-service.ts close), once Main has marked that it is quitting. Never
// in Main itself, where Electron's own handler makes the Ctrl-C a quit.
process.on('SIGINT', () => undefined);

const port = process.parentPort;
const handle = runNetworkWorker((message) => {
  port.postMessage(message);
});
port.on('message', (event) => {
  handle(event.data as ToNetworkWorker);
});
