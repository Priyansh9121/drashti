import type { ChatEvent } from '../../../shared/chat';
import type { EngineMessage } from '../../../shared/engine/protocol';
import type { NetworkChange } from '../../../shared/network';
import type { DeviceAnswer, DeviceAuth, DeviceRequest, PairAnswer } from '../../../shared/network-api';
import type { ArrivedFile, ArrivedOutcome, UploadPolicy } from '../../../shared/phone-files';
import type { PreviewSource } from '../previews';
import type { SecureListen, SecureStartResult, ServerOptions, StartResult } from '../server';

/*
 * What the main process and the network worker (a utility process) say to
 * each other. The main process hands over each engine message once; the
 * worker asks it whatever a device's request needs (it holds the library,
 * the engine and the devices), and the main process answers by id.
 */

export type ToNetworkWorker =
  | { type: 'start'; options: ServerOptions }
  | { type: 'stop'; reason: 'network-off' }
  | { type: 'engine'; message: EngineMessage }
  | { type: 'devices'; devices: DeviceAuth[] }
  /** With 'presentations', those that changed when Drashti names them (QA24-PHONE-C); left out, any may have. */
  | { type: 'hint'; what: NetworkChange; ids?: string[] }
  /** The chat (alpha.23): an event for the devices in it that follow it. */
  | { type: 'chat'; event: ChatEvent }
  | { type: 'answer'; id: number; answer: unknown }
  /** Files phones add (Session 54): the switch, the limits and on air; and what came of a file handed over. */
  | { type: 'uploads'; policy: UploadPolicy }
  | { type: 'upload-outcome'; id: string; outcome: ArrivedOutcome }
  /** What the phone reads while its file waits to be imported (a deck, while the stream is on air). */
  | { type: 'upload-note'; id: string; message: string }
  /** Whether Drashti is let in (Session 54): every request is refused while it is not. */
  | { type: 'access'; letIn: boolean }
  /** The secure address (alpha.28): listen with this certificate, or take it in place of the one before (renewed). */
  | { type: 'secure'; secure: SecureListen };

export type WorkerQuestion =
  | { kind: 'request'; request: DeviceRequest }
  | { kind: 'pair'; code: string; address: string }
  | { kind: 'media'; mediaId: string }
  /** A sound's file for a phone to play (Session 54, D3): only while a playlist shared with phones has it. */
  | { kind: 'sound'; mediaId: string };

/** The answer each question gets. */
export interface WorkerAnswers {
  request: DeviceAnswer;
  pair: PairAnswer;
  media: PreviewSource | null;
  sound: string | null;
}

export type FromNetworkWorker =
  | { type: 'busy' }
  | { type: 'started'; result: StartResult }
  /** What came of a 'secure' message (alpha.28). */
  | { type: 'secure-started'; result: SecureStartResult }
  | { type: 'stopped' }
  | { type: 'ask'; id: number; question: WorkerQuestion }
  /** The worker stopped waiting for this pairing's answer and told the device to try again (pairsafe27 858-B). */
  | { type: 'gave-up'; id: number }
  | { type: 'connected'; deviceIds: string[] }
  | { type: 'seen'; deviceId: string }
  | { type: 'resync' }
  | { type: 'log'; level: 'info' | 'warn'; message: string }
  /** A file a phone added has all arrived and is what it should be (Session 54): the main process imports it. */
  | { type: 'arrived'; file: ArrivedFile };
