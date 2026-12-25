import { join } from 'node:path';
import { forkUtility } from '../app/utility-fork';
import type { FromCameraWorker, ToCameraWorker } from './worker-protocol';

export interface CameraWorkerProcess {
  send(message: ToCameraWorker): void;
  onMessage(listener: (message: FromCameraWorker) => void): void;
  onExit(listener: () => void): void;
  kill(): void;
}
export function spawnCameraWorker(): CameraWorkerProcess {
  const child = forkUtility(join(__dirname, 'camera-worker.js'), [], {
    serviceName: 'Drashti wireless cameras',
    stdio: 'pipe',
  });
  // TLS options and signaling are private. No raw worker stdout/stderr is copied into application logs.
  child.stdout?.on('data', () => undefined);
  child.stderr?.on('data', () => undefined);
  return {
    send: (message) => child.postMessage(message),
    onMessage: (listener) => child.on('message', (message: unknown) => listener(message as FromCameraWorker)),
    onExit: (listener) => child.on('exit', listener),
    kill: () => {
      child.kill();
    },
  };
}
