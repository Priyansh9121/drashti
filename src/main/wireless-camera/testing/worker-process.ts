import type { CameraWorkerProcess } from '../worker-process';
import type { CameraWorkerAnswer, FromCameraWorker, ToCameraWorker } from '../worker-protocol';

/** A component-test transport: no utility process, TLS listener or media is claimed by this stand-in. */
export class TestCameraWorker implements CameraWorkerProcess {
  readonly sent: ToCameraWorker[] = [];
  readonly messages = new Set<(message: FromCameraWorker) => void>();
  readonly exits = new Set<() => void>();
  killed = 0;
  send(message: ToCameraWorker): void {
    this.sent.push(message);
  }
  onMessage(listener: (message: FromCameraWorker) => void): void {
    this.messages.add(listener);
  }
  onExit(listener: () => void): void {
    this.exits.add(listener);
  }
  kill(): void {
    this.killed++;
  }
  post(message: FromCameraWorker): void {
    for (const listener of this.messages) listener(message);
  }
  answer(type: 'start' | 'stop' | 'invite' | 'attach', answer: CameraWorkerAnswer): string {
    const message = [...this.sent].reverse().find((message) => message.type === type);
    if (!message || !('requestId' in message)) throw new Error('Expected a pending camera worker request');
    this.post({ type: 'reply', requestId: message.requestId, answer });
    return message.requestId;
  }
}
