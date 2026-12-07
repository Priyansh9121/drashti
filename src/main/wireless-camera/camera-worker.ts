import type { ToCameraWorker } from './worker-protocol';
import { runCameraWorker } from './worker-run';

const port = process.parentPort;
const handle = runCameraWorker((message) => port.postMessage(message));
port.on('message', (event) => handle(event.data as ToCameraWorker));
