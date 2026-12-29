import type * as ChildProcesses from 'node:child_process';
import { afterEach, expect, it, vi } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { type ExitFirstChild, exitFirstChild } from '../../testing/processes/exit-first-child';
import { HIDDEN_KEY } from '../redact';
import { StreamPipeline } from './pipeline';

/*
 * The stream ended and gone live again with another key while the worker went on (it records): the connection let go
 * may still speak, and a server's words can name the key it was given ("NetStream.Publish.BadName"). Only the newest
 * keys were hidden, so the one before stood in the log. Stand-ins for FFmpeg and made-up keys: nothing goes anywhere.
 */

const spawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcesses>();
  return { ...actual, spawn, default: { ...actual, spawn } };
});

const key = (which: string) => ['made', 'up', which, 'placeholder'].join('-');
const turn = () => new Promise((r) => setImmediate(r));
let pipeline: StreamPipeline | null = null;
afterEach(() => {
  pipeline?.stop();
  spawn.mockReset();
});

it('hides the key of a connection let go, whatever it says after the stream went live with another key', async () => {
  const children: ExitFirstChild[] = [];
  spawn.mockImplementation(() => {
    const child = Object.assign(exitFirstChild(), { kill: () => true });
    children.push(child);
    return child;
  });
  const logs: string[] = [];
  const p = new StreamPipeline({ status: () => undefined, log: (_level, line) => logs.push(line) });
  pipeline = p;
  const preset = STREAM_PRESETS.weak;
  await p.start({ ffmpeg: 'placeholder', platform: 'linux', preset, encoder: 'libx264', caFile: null });
  const url = ['rtmp:', '', '127.0.0.1:1935', 'live2'].join('/');
  p.goLive(url, key('first'));
  p.endLive();
  p.goLive(url, key('second'));
  children[0]?.stderr.write(`Server error: Stream ${key('first')} is already publishing\n`);
  children[1]?.stderr.write(`Server error: Stream ${key('second')} is already publishing\n`);
  await turn();
  await turn();
  const said = logs.filter((line) => line.includes('already publishing'));
  expect(said).toHaveLength(2);
  for (const line of said) expect(line).toContain(`Stream ${HIDDEN_KEY} is already publishing`);
});
