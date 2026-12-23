import type { ToCameraWorker } from './worker-protocol';
import { outlive, runCameraWorker } from './worker-run';

const port = process.parentPort;
const handle = runCameraWorker((message) => port.postMessage(message));
outlive(process, (message) => port.postMessage(message));
port.on('message', (event) => handle(event.data as ToCameraWorker));
