import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { type EventEmitter, errorMonitor } from 'node:events';
import {
  existsSync,
  mkdirSync,
  realpathSync,
  lstatSync,
  linkSync,
  unlinkSync,
  fdatasync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, relative, resolve, isAbsolute } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream';
import type { MkvCluster } from './mkv';
import { MkvSplitter } from './mkv';
import { StreamPipeline } from './pipeline';
import type { WorkerStatus } from './protocol';
import { ffmpegHere, testFfmpeg } from '../../testing/ffmpeg-here';

/*
 * The pipeline with the real FFmpeg (where it has been fetched: macOS and
 * Windows CI, and the dev Mac), generated frames and a tone, and FFmpeg
 * listening for RTMP on this computer in YouTube's place. A made-up key.
 */

// The bundled FFmpeg, and on CI's Ubuntu its pinned Linux build (Session 58 CI-1, X15's CI-2).
const ffmpeg = testFfmpeg({ linux: true });
const KEY = 'test-made-up-key-pipeline-0000';
const preset = { ...STREAM_PRESETS.weak, width: 320, height: 180, videoKbps: 800 };

let dir = '';
const children: ChildProcess[] = [];
afterEach(async () => {
  // Each FFmpeg killed and gone before its folder goes: Windows lets a file go only once the process that had it open
  // has exited, and a killed one can take longer than the retries below (Session 58, CI's Windows: the folder still
  // held after 2 s, EPERM). At most 10 s, then retries for a moment more.
  const gone = children.splice(0).map(
    (c) =>
      new Promise<void>((resolve) => {
        if (c.exitCode !== null || c.signalCode !== null) {
          resolve();
          return;
        }
        c.once('exit', () => {
          resolve();
        });
        c.kill('SIGKILL');
      }),
  );
  await Promise.race([Promise.all(gone), sleep(10_000)]);
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 50, retryDelay: 200 });
});

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const a = server.address();
      server.close(() => {
        resolve(typeof a === 'object' && a ? a.port : 0);
      });
    });
  });
}

function listener(port: number, file: string): ChildProcess {
  const child = spawn(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-listen',
      '1',
      '-i',
      `rtmp://127.0.0.1:${port}/live2/${KEY}`,
      '-c',
      'copy',
      '-f',
      'flv',
      '-y',
      file,
    ],
    // The listener, YouTube's stand-in, never writes a report of its own (a test sets FFREPORT for Drashti).
    { stdio: 'ignore', env: withoutReport() },
  );
  children.push(child);
  return child;
}

function withoutReport(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env['FFREPORT'];
  return env;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(what: string, check: () => boolean, ms = 30_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await sleep(100);
  }
}

/**
 * Frames (a grey that changes) and sound (a 440 Hz tone, 0.2 unless `loud` says otherwise), 1/30 s at a
 * time, until stopped; and the seconds fed so far (the recording's own time: a slow runner's timer can
 * fall behind the clock).
 */
function feed(
  p: StreamPipeline,
  loud: { amplitude: number } = { amplitude: 0.2 },
): { stop: () => void; fed: () => number } {
  p.fromProgram({ kind: 'format', width: preset.width, height: preset.height, format: 'I420' });
  let n = 0;
  const timer = setInterval(() => {
    const frame = new Uint8Array((preset.width * preset.height * 3) / 2).fill((n * 7) % 255);
    p.fromProgram({ kind: 'video', data: frame.buffer });
    const audio = new Float32Array(1600 * 2).map(
      (_, i) => loud.amplitude * Math.sin((2 * Math.PI * 440 * (n * 1600 + (i >> 1))) / 48_000),
    );
    p.fromProgram({ kind: 'audio', data: audio.buffer, frames: 1600 });
    n++;
  }, 1000 / 30);
  return {
    stop: () => {
      clearInterval(timer);
    },
    fed: () => n / 30,
  };
}

/**
 * A recording's sound as the bundled FFmpeg reads it back: its peak and RMS (dBFS), from 0.5 s in and
 * without stretches of silence (a slow runner's feed can stall, and silence keeps the time meanwhile).
 */
function soundLevels(file: string): { peak: number; rms: number } {
  const r = spawnSync(
    ffmpeg,
    [
      '-hide_banner',
      '-nostats',
      '-i',
      file,
      '-map',
      '0:a:0',
      '-af',
      'atrim=start=0.5,silenceremove=stop_periods=-1:stop_duration=0.05:stop_threshold=-60dB,astats=metadata=0:reset=0',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8', env: withoutReport() },
  );
  const overall = r.stderr.slice(r.stderr.lastIndexOf('Overall'));
  const value = (name: string) =>
    Number(new RegExp(`${name}: (-?[0-9.]+|-inf)`, 'u').exec(overall)?.[1] ?? NaN);
  return { peak: value('Peak level dB'), rms: value('RMS level dB') };
}

describe.skipIf(!ffmpegHere(ffmpeg))('the stream pipeline, with FFmpeg', () => {
  it('records and sends; a dropped connection is made again while the recording carries on', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-pipeline-'));
    const port = await freePort();
    const logs: string[] = [];
    const seen: { status: WorkerStatus | null } = { status: null };
    const p = new StreamPipeline({
      status: (s) => {
        seen.status = s;
      },
      log: (_level, line) => {
        logs.push(line);
      },
    });
    const current = () => seen.status;
    await p.start({ ffmpeg, platform: process.platform, preset, encoder: null, caFile: null });
    const { stop, fed } = feed(p);
    // When the connection dropped, in the recording's own time (the seconds fed since it started).
    let droppedAt = 0;
    try {
      const first = listener(port, join(dir, 'first.flv'));
      await sleep(500);
      const recordedFrom = fed();
      p.record(join(dir, 'recording.mkv'), 1024 ** 2);
      p.goLive(`rtmp://127.0.0.1:${port}/live2`, KEY);
      await until('on air', () => current()?.live.state === 'live');
      await sleep(3000);
      droppedAt = fed() - recordedFrom;
      first.kill('SIGKILL');
      await until('reconnecting', () => current()?.live.state === 'reconnecting');
      await sleep(1500);
      listener(port, join(dir, 'second.flv'));
      await until('on air again', () => current()?.live.state === 'live', 40_000).catch((error: unknown) => {
        throw new Error(`${String(error)}\n${logs.join('\n')}`);
      });
      await sleep(3000);
      // Six seconds recorded since the drop, however slowly the frames come.
      await until('six seconds since the drop', () => fed() - recordedFrom > droppedAt + 6);
      expect(current()?.live.reconnects).toBeGreaterThanOrEqual(1);
      p.endLive();
      p.stopRecording();
    } finally {
      stop();
      p.stop();
    }
    await sleep(1000);
    // The second connection received the stream (the first listener was killed, so its file is cut
    // short), and the key never reached a log line.
    expect(statSync(join(dir, 'second.flv')).size).toBeGreaterThan(1000);
    expect(logs.join('\n')).not.toContain(KEY);
    // One recording, unbroken, carrying on after the connection dropped.
    expect(readdirSync(dir).filter((f) => f.endsWith('.mkv'))).toEqual(['recording.mkv']);
    const clusters: MkvCluster[] = [];
    const splitter = new MkvSplitter(
      () => undefined,
      (c) => clusters.push(c),
    );
    splitter.push(readFileSync(join(dir, 'recording.mkv')));
    const secs = clusters.map((c) => (c.timestamp * splitter.timestampScaleNs) / 1e9);
    expect(secs[0]).toBe(0);
    expect(Math.max(...secs.slice(1).map((t, i) => t - (secs[i] ?? 0)))).toBeLessThan(2.1);
    expect(droppedAt).toBeGreaterThan(1);
    expect(secs.at(-1) ?? 0).toBeGreaterThan(droppedAt);
  }, 120_000);

  it('FFmpeg never gets the environment Drashti was started with: FFREPORT set for Drashti writes no report holding the key (Session 28, MED-4)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-pipeline-'));
    // FFREPORT's options are split at ':', so a Windows drive's has to be escaped.
    const report = join(dir, 'ffreport.log')
      .replaceAll('\\', '/')
      .replace(/^([A-Za-z]):/u, '$1\\:');
    const was = process.env['FFREPORT'];
    process.env['FFREPORT'] = `file=${report}:level=32`;
    try {
      const port = await freePort();
      const seen: { live: boolean } = { live: false };
      const watched = new StreamPipeline({
        status: (st) => {
          seen.live ||= st.live.state === 'live';
        },
        log: () => undefined,
      });
      await watched.start({ ffmpeg, platform: process.platform, preset, encoder: null, caFile: null });
      const { stop } = feed(watched);
      try {
        listener(port, join(dir, 'got.flv'));
        await sleep(500);
        watched.goLive(`rtmp://127.0.0.1:${port}/live2`, KEY);
        await until('on air', () => seen.live);
        await sleep(1500);
        watched.endLive();
      } finally {
        stop();
        watched.stop();
      }
      await sleep(500);
      expect(statSync(join(dir, 'got.flv')).size).toBeGreaterThan(1000);
      expect(readdirSync(dir).filter((f) => f.startsWith('ffreport'))).toEqual([]);
    } finally {
      if (was === undefined) delete process.env['FFREPORT'];
      else process.env['FFREPORT'] = was;
    }
  }, 60_000);

  it('the key goes to FFmpeg apart from the address (-rtmp_playpath): what FFmpeg itself says never holds it, and the listener gets the stream by it (Session 28, decision 17)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-pipeline-'));
    // Diagnostic-only, per-case state: no key/path is retained in an event or dedup cache.
    function makeDiagnostic(key: string, folder: string) {
      const started = performance.now();
      const secrets = [
        ...new Set([key, folder, folder.replaceAll('\\', '/'), folder.replaceAll('\\', '\\\\')]),
      ]
        .filter(Boolean)
        .sort((a, b) => b.length - a.length);
      const redact = (text: string) =>
        secrets.reduce((safe, secret) => safe.replaceAll(secret, '[redacted]'), text);
      const events: string[] = [];
      const dropped = { events: 0, recordsTruncated: 0, oversizedLines: 0, incompleteLines: 0 };
      let suppressedStatuses = 0;
      const lastStatuses = new Map<string, string>();
      let pendingBytes = 0;
      const frames: { end: () => void }[] = [];
      const record = (text: string) => {
        if (events.length >= 160) {
          dropped.events++;
          return;
        }
        const safe = `${(performance.now() - started).toFixed(3)}ms ${redact(text)}`;
        if (safe.length > 512) dropped.recordsTruncated++;
        events.push(safe.slice(0, 512));
      };
      const stderr = (label: string) => {
        const safeLabel = redact(label).slice(0, 80);
        let pending = Buffer.alloc(0);
        let discard = false;
        let ended = false;
        const framed = {
          push(chunk: Buffer) {
            if (ended) return;
            let offset = 0;
            while (offset < chunk.length) {
              const newline = chunk.indexOf(10, offset);
              const end = newline < 0 ? chunk.length : newline;
              const part = chunk.subarray(offset, end);
              if (!discard) {
                if (pendingBytes + part.length > 8192) {
                  pendingBytes -= pending.length;
                  pending = Buffer.alloc(0);
                  discard = true;
                  dropped.oversizedLines++;
                } else {
                  pending = Buffer.concat([pending, part]);
                  pendingBytes += part.length;
                }
              }
              if (newline >= 0) {
                if (!discard) record(`stderr ${safeLabel}: ${pending.toString('utf8').replace(/\r$/u, '')}`);
                pendingBytes -= pending.length;
                pending = Buffer.alloc(0);
                discard = false;
              }
              offset = newline < 0 ? chunk.length : newline + 1;
            }
          },
          end() {
            if (ended) return;
            ended = true;
            if (pending.length || discard) dropped.incompleteLines++;
            pendingBytes -= pending.length;
            pending = Buffer.alloc(0);
            discard = false;
          },
        };
        frames.push(framed);
        return framed;
      };
      const snapshot = () => ({
        events: [...events],
        dropped: { ...dropped },
        suppressedStatuses,
        pendingBytes,
      });
      let originalFailure = false;
      const capture = (caseId: string, sourceFile: string) => {
        if (!['pipeline-playpath', 'rtmps-several'].includes(caseId)) throw new Error('CAPTURE_CASE');
        if (
          !['src/main/stream/worker/pipeline.test.ts', 'src/main/stream/worker/rtmps.test.ts'].includes(
            sourceFile,
          )
        )
          throw new Error('CAPTURE_SOURCE');
        const project = realpathSync(process.cwd());
        const scratchRoot = join(project, '.scratch');
        const scratch = join(scratchRoot, 'a25-stream-diagnostic');
        for (const directory of [scratchRoot, scratch]) {
          if (existsSync(directory)) {
            const entry = lstatSync(directory);
            if (entry.isSymbolicLink() || !entry.isDirectory()) throw new Error('CAPTURE_ROOT');
          } else {
            mkdirSync(directory, { mode: 0o700 });
          }
          if (realpathSync(directory) !== directory) throw new Error('CAPTURE_ROOT');
        }
        const canonicalScratch = scratch;
        const withinScratch = (path: string) => {
          const part = relative(canonicalScratch, path);
          return (
            part !== '' &&
            part !== '..' &&
            !part.startsWith('../') &&
            !part.startsWith('..\\') &&
            !isAbsolute(part)
          );
        };
        const sourceSha256 = createHash('sha256')
          .update(readFileSync(resolve(project, sourceFile)))
          .digest('hex');
        const requested = process.env['DRASHTI_STREAM_DIAGNOSTIC_RUN_DIR'];
        let runDir: string;
        if (requested) {
          runDir = realpathSync(resolve(requested));
          if (!withinScratch(runDir)) throw new Error('CAPTURE_ROOT');
        } else {
          const parent = join(canonicalScratch, sourceSha256);
          mkdirSync(parent, { recursive: true, mode: 0o700 });
          const canonicalParent = realpathSync(parent);
          if (!withinScratch(canonicalParent)) throw new Error('CAPTURE_ROOT');
          const runId = `unbound-${String(process.pid)}-${randomUUID()}`;
          runDir = join(canonicalParent, runId);
          mkdirSync(runDir, { mode: 0o700 });
          writeFileSync(
            join(runDir, 'run-manifest.json'),
            JSON.stringify({
              schema: 1,
              kind: 'automatic-capture',
              binding: 'source-file-only',
              runId,
              sourceHead: null,
              sourceTree: null,
              sourceFiles: { [sourceFile]: { sha256: sourceSha256 } },
            }) + '\n',
            { flag: 'wx', mode: 0o400 },
          );
        }
        const manifestPath = join(runDir, 'run-manifest.json');
        if (lstatSync(manifestPath).isSymbolicLink() || statSync(manifestPath).size > 1024 * 1024)
          throw new Error('CAPTURE_MANIFEST');
        const manifestBytes = readFileSync(manifestPath);
        if (manifestBytes.byteLength > 1024 * 1024) throw new Error('CAPTURE_MANIFEST');
        const parsed: unknown = JSON.parse(manifestBytes.toString('utf8'));
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
          throw new Error('CAPTURE_MANIFEST');
        const manifest = parsed as Record<string, unknown>;
        const runId = manifest['runId'];
        if (manifest['schema'] !== 1 || typeof runId !== 'string' || !/^[A-Za-z0-9-]{1,80}$/u.test(runId))
          throw new Error('CAPTURE_MANIFEST');
        const files = manifest['sourceFiles'];
        if (files === null || typeof files !== 'object' || Array.isArray(files))
          throw new Error('CAPTURE_MANIFEST');
        const file = (files as Record<string, unknown>)[sourceFile];
        if (
          file === null ||
          typeof file !== 'object' ||
          (file as Record<string, unknown>)['sha256'] !== sourceSha256
        )
          throw new Error('CAPTURE_SOURCE');
        const bound =
          manifest['kind'] === 'full-src-unit-diagnostic' && manifest['binding'] === 'git-head-tree';
        const unbound =
          ['automatic-capture', 'capture-contract'].includes(String(manifest['kind'])) &&
          manifest['binding'] === 'source-file-only';
        if (!bound && !unbound) throw new Error('CAPTURE_MANIFEST');
        const sourceHead = bound ? manifest['sourceHead'] : null;
        const sourceTree = bound ? manifest['sourceTree'] : null;
        if (
          bound &&
          (typeof sourceHead !== 'string' ||
            !/^[0-9a-f]{40}$/u.test(sourceHead) ||
            typeof sourceTree !== 'string' ||
            !/^[0-9a-f]{40}$/u.test(sourceTree))
        )
          throw new Error('CAPTURE_MANIFEST');
        const runManifestSha256 = createHash('sha256').update(manifestBytes).digest('hex');
        const payload =
          redact(
            JSON.stringify(
              {
                schema: 1,
                caseId,
                runId,
                binding: bound ? 'git-head-tree' : 'source-file-only',
                sourceHead,
                sourceTree,
                sourceFile,
                sourceSha256,
                runManifestSha256,
                snapshot: snapshot(),
              },
              null,
              2,
            ),
          ) + '\n';
        const bytes = Buffer.byteLength(payload, 'utf8');
        if (bytes > 512 * 1024) throw new Error('CAPTURE_SIZE');
        const nonce = randomUUID();
        const staged = join(runDir, `.snapshot-tmp-${nonce}`);
        const final = join(runDir, `${caseId}-${String(process.pid)}-${nonce}.snapshot.json`);
        let created = false;
        try {
          writeFileSync(staged, payload, { flag: 'wx', mode: 0o400 });
          created = true;
          linkSync(staged, final);
        } finally {
          if (created) unlinkSync(staged);
        }
        return {
          artifact: redact(relative(project, final)),
          sha256: createHash('sha256').update(payload).digest('hex'),
          bytes,
          caseId: redact(caseId),
          runId: redact(runId),
        };
      };
      return {
        stage: record,
        status(components: Record<string, unknown>) {
          for (const [name, value] of Object.entries(components)) {
            const componentName = redact(name).slice(0, 80);
            const safe = redact(JSON.stringify(value));
            const fingerprint = createHash('sha256').update(safe).digest('hex');
            if (lastStatuses.get(componentName) === fingerprint) {
              suppressedStatuses++;
              continue;
            }
            lastStatuses.set(componentName, fingerprint);
            record(`status ${componentName} ${safe}`);
          }
        },
        stderr,
        child(label: string, child: ChildProcess) {
          record(`child ${label}: created pid=${String(child.pid ?? 'none')}`);
          child.once('spawn', () => record(`child ${label}: spawn pid=${String(child.pid ?? 'none')}`));
          (child as EventEmitter).on(errorMonitor, (error: Error) =>
            record(`child ${label}: spawn error ${error.message}`),
          );
          child.once('exit', (code, signal) =>
            record(`child ${label}: exit code=${String(code)} signal=${String(signal)}`),
          );
          child.once('close', (code, signal) =>
            record(`child ${label}: close code=${String(code)} signal=${String(signal)}`),
          );
          const framed = stderr(label);
          child.stderr?.on('data', (chunk: Buffer) => framed.push(chunk));
          child.stderr?.once('end', () => framed.end());
          child.stderr?.once('close', () => framed.end());
        },
        snapshot,
        attach(error: unknown) {
          originalFailure = true;
          for (const framed of frames) framed.end();
          if (error !== null && (typeof error === 'object' || typeof error === 'function')) {
            try {
              Object.defineProperty(error, 'streamDiagnostic', {
                value: snapshot(),
                enumerable: true,
                configurable: true,
              });
            } catch {
              // A frozen original error is still rethrown unchanged; the bounded console snapshot remains.
            }
          }
        },
        print(caseId: string, sourceFile: string) {
          for (const framed of frames) framed.end();
          try {
            const receipt = capture(caseId, sourceFile);
            console.info('[a25-stream-diagnostic]', redact(JSON.stringify(receipt)));
            return receipt;
          } catch {
            console.error('[a25-stream-diagnostic-capture-error] CAPTURE_IO');
            if (!originalFailure) throw new Error('Stream diagnostic capture failed (CAPTURE_IO)');
            return null;
          }
        },
      };
    }
    // Meaningful privacy/bounds proof within the owned case; a fresh recorder cannot pollute native evidence.
    const proof = makeDiagnostic(KEY, dir);
    const proofStderr = proof.stderr('privacy-proof');
    proofStderr.push(Buffer.from(`split ${KEY.slice(0, 11)}`));
    expect(proof.snapshot().events).toEqual([]);
    proofStderr.push(Buffer.from(`${KEY.slice(11)} ${dir}\r\n`));
    const privateState = { stage: `${KEY} ${dir}` };
    proof.status(privateState);
    proof.status(privateState);
    expect(proof.snapshot().suppressedStatuses).toBe(1);
    const another = proof.stderr('aggregate-bound-proof');
    proofStderr.push(Buffer.alloc(5000, 120));
    another.push(Buffer.alloc(4000, 121));
    expect(proof.snapshot().pendingBytes).toBeLessThanOrEqual(8192);
    another.push(Buffer.from(`${KEY}\n`));
    proofStderr.push(Buffer.from('\n'));
    another.push(Buffer.from(`unfinished ${KEY}`));
    another.end();
    for (let n = 0; n < 170; n++) proof.stage(`${n} ${'x'.repeat(700)} ${KEY} ${dir}`);
    const cause = new Error('unchanged diagnostic proof cause');
    const original = Object.assign(new Error('unchanged diagnostic proof message'), { cause });
    proof.attach(original);
    expect(original.message).toBe('unchanged diagnostic proof message');
    expect(original.cause).toBe(cause);
    expect(Object.hasOwn(original, 'streamDiagnostic')).toBe(true);
    expect(() => proof.attach(Object.freeze(new Error('frozen proof')))).not.toThrow();
    const proofSnapshot = proof.snapshot();
    const proofText = JSON.stringify(proofSnapshot);
    expect(proofText.includes(KEY)).toBe(false);
    expect(proofText.includes(dir)).toBe(false);
    expect(proofText.includes('unfinished')).toBe(false);
    expect(proofSnapshot.events).toHaveLength(160);
    expect(proofSnapshot.events.every((event) => event.length <= 512)).toBe(true);
    expect(proofSnapshot.dropped.events).toBeGreaterThan(0);
    expect(proofSnapshot.dropped.recordsTruncated).toBeGreaterThan(0);
    expect(proofSnapshot.dropped.oversizedLines).toBe(1);
    expect(proofSnapshot.dropped.incompleteLines).toBe(1);
    expect(proofSnapshot.pendingBytes).toBe(0);
    // A long common message cannot hide a changed final destination or trailing error.
    const tailProof = makeDiagnostic(KEY, dir);
    const longMessage = 'same bounded explanatory prefix '.repeat(40);
    tailProof.status({ message: longMessage, core: { lastDestination: 'connecting' }, error: null });
    tailProof.status({
      message: longMessage,
      core: { lastDestination: 'live' },
      error: 'late diagnostic proof error',
    });
    const tailSnapshot = tailProof.snapshot();
    expect(tailSnapshot.suppressedStatuses).toBe(1);
    expect(tailSnapshot.events.filter((event) => event.includes('status core '))).toHaveLength(2);
    expect(tailSnapshot.events.some((event) => event.includes('"lastDestination":"live"'))).toBe(true);
    expect(tailSnapshot.events.some((event) => event.includes('late diagnostic proof error'))).toBe(true);
    const diagnostic = makeDiagnostic(KEY, dir);
    diagnostic.stage('case started; bounded privacy proof passed');
    try {
      const port = await freePort();
      const said: string[] = [];
      const seen: { state: string } = { state: '' };
      const p = new StreamPipeline({
        status: (st) => {
          seen.state = st.live.state;
          diagnostic.status({
            core: {
              encoding: st.encoding,
              live: [st.live.state, st.live.health, st.live.reconnects, st.live.retryAt],
              destinations: st.destinations.map((d) => [d.id, d.state, d.health, d.reconnects, d.retryAt]),
              recording: st.recording.state,
              hasError: st.error !== null,
            },
            error: st.error,
            liveMessage: st.live.message,
            ...Object.fromEntries(
              st.destinations.map((d, index) => [`destinationMessage${String(index)}`, d.message]),
            ),
          });
        },
        log: (_level, line) => diagnostic.stage(`pipeline log ${line}`),
        connectionLine: (line) => {
          said.push(line);
          diagnostic.stage(`connection ${line}`);
        },
      });
      diagnostic.stage(`pipeline start; port=${String(port)}`);
      await p.start({ ffmpeg, platform: process.platform, preset, encoder: null, caFile: null });
      diagnostic.stage('pipeline start resolved');
      const { stop } = feed(p);
      diagnostic.stage('feed started');
      let heard = '';
      try {
        // Nothing listening yet: FFmpeg says it cannot connect, naming the address.
        diagnostic.stage('goLive called before listener');
        p.goLive(`rtmp://127.0.0.1:${port}/live2`, KEY);
        diagnostic.stage('waiting for refused connection');
        await until('a refused connection', () => seen.state === 'reconnecting');
        diagnostic.stage('refused connection observed; listener spawn follows');
        // Then the listener, which warns of any other stream name than its own (live2/KEY).
        const listening = spawn(
          ffmpeg,
          [
            '-hide_banner',
            '-loglevel',
            'info',
            '-listen',
            '1',
            '-i',
            `rtmp://127.0.0.1:${port}/live2/${KEY}`,
            '-c',
            'copy',
            '-f',
            'flv',
            '-y',
            join(dir, 'got.flv'),
          ],
          { stdio: ['ignore', 'ignore', 'pipe'], env: withoutReport() },
        );
        children.push(listening);
        diagnostic.child('playpath-listener', listening);
        listening.stderr.on('data', (d: Buffer) => {
          heard += d.toString();
        });
        diagnostic.stage('waiting for on air');
        await until('on air', () => seen.state === 'live', 40_000);
        diagnostic.stage('on air observed');
        await sleep(1500);
        p.endLive();
      } finally {
        diagnostic.stage('original feed/pipeline cleanup');
        stop();
        p.stop();
      }
      // The listener's file, once what it got is written.
      await sleep(1000);
      expect(said.length).toBeGreaterThan(0);
      expect(said.join('\n')).not.toContain(KEY);
      expect(said.join('\n')).toContain(`127.0.0.1:${String(port)}`);
      expect(heard).not.toContain('Unexpected stream');
      expect(statSync(join(dir, 'got.flv')).size).toBeGreaterThan(1000);
      diagnostic.stage('all original playpath assertions passed');
    } catch (error: unknown) {
      diagnostic.stage(`caught ${error instanceof Error ? error.message : String(error)}`);
      diagnostic.attach(error);
      throw error;
    } finally {
      diagnostic.print('pipeline-playpath', 'src/main/stream/worker/pipeline.test.ts');
    }
  }, 90_000);

  it('records without going live; when the disk runs low the recording stops and says why, and the stream goes on', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-pipeline-'));
    const port = await freePort();
    const seen: { status: WorkerStatus | null } = { status: null };
    let free = 100 * 1024 ** 3;
    const p = new StreamPipeline({
      status: (s) => {
        seen.status = s;
      },
      log: () => undefined,
      freeBytes: () => free,
    });
    const current = () => seen.status;
    const KEEP_FREE = 2 * 1024 ** 3;
    await p.start({ ffmpeg, platform: process.platform, preset, encoder: null, caFile: null });
    const { stop } = feed(p);
    try {
      // Recording alone: nothing goes on air.
      p.record(join(dir, 'alone.mkv'), KEEP_FREE);
      await until('recording', () => (current()?.recording.bytes ?? 0) > 20_000);
      expect(current()?.recording.state).toBe('recording');
      expect(current()?.live.state).toBe('off');
      // Then on air as well, until the disk runs low: the recording stops with a message; the stream goes on.
      listener(port, join(dir, 'live.flv'));
      await sleep(500);
      p.goLive(`rtmp://127.0.0.1:${port}/live2`, KEY);
      await until('on air', () => current()?.live.state === 'live');
      free = 1.5 * 1024 ** 3;
      await until('the recording stopped', () => current()?.recording.state === 'off');
      expect(current()?.recording.message).toBe(
        'The recording stopped: only 1.5 GB is free on that disk, and Drashti keeps 2 GB free. The stream goes on.',
      );
      await sleep(2000);
      expect(current()?.live.state).toBe('live');
      // A new recording is refused while the disk is that full, and no file is made.
      p.record(join(dir, 'refused.mkv'), KEEP_FREE);
      expect(current()?.recording.state).toBe('off');
      expect(existsSync(join(dir, 'refused.mkv'))).toBe(false);
      p.endLive();
    } finally {
      stop();
      p.stop();
    }
    await sleep(1000);
    // The recording made alone reads from its start, as a player reads it.
    const clusters: MkvCluster[] = [];
    let header = false;
    const splitter = new MkvSplitter(
      () => {
        header = true;
      },
      (c) => clusters.push(c),
    );
    splitter.push(readFileSync(join(dir, 'alone.mkv')));
    expect(header).toBe(true);
    expect(clusters[0]?.startsPicture).toBe(true);
    expect(clusters.at(-1)?.timestamp ?? 0).toBeGreaterThan(0);
  }, 120_000);

  it('when the encoder starts again on air, the connection starts again with it: its times never go back', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-pipeline-'));
    const port = await freePort();
    const logs: string[] = [];
    const seen: { status: WorkerStatus | null } = { status: null };
    const p = new StreamPipeline({
      status: (s) => {
        seen.status = s;
      },
      log: (_level, line) => {
        logs.push(line);
      },
    });
    const current = () => seen.status;
    // A listener for each connection, one after another (each takes one), until the test is done.
    let listeners = 0;
    let listening = true;
    const listen = (): void => {
      if (!listening) return;
      listeners++;
      const child = listener(port, join(dir, `connection ${String(listeners)}.flv`));
      child.on('exit', () => {
        if (listening && listeners < 3) listen();
      });
    };
    await p.start({ ffmpeg, platform: process.platform, preset, encoder: null, caFile: null });
    const { stop } = feed(p);
    try {
      listen();
      await sleep(500);
      p.goLive(`rtmp://127.0.0.1:${port}/live2`, KEY);
      await until('on air', () => current()?.live.state === 'live');
      await sleep(3000);
      // The encoder goes down by itself: a new one starts, and so does the connection.
      (p as unknown as { encodeProcess: ChildProcess | null }).encodeProcess?.kill('SIGKILL');
      await until('the connection started again', () =>
        logs.some((l) => l.includes('The encoder started again, and so does the connection')),
      );
      await until(
        'the second connection sending',
        () =>
          existsSync(join(dir, 'connection 2.flv')) && statSync(join(dir, 'connection 2.flv')).size > 20_000,
      ).catch((error: unknown) => {
        throw new Error(`${String(error)}\n${logs.join('\n')}`);
      });
      expect(current()?.live.state).toBe('live');
      p.endLive();
    } finally {
      listening = false;
      stop();
      p.stop();
    }
    // FFmpeg never saw the times go back (it would say so, and hold every packet's time).
    expect(logs.filter((l) => /non-monotonic/iu.test(l))).toEqual([]);
  }, 120_000);

  it('a recording goes on in a new file only once the encoder is back; going down with it leaves no extra file', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-pipeline-'));
    const seen: { status: WorkerStatus | null } = { status: null };
    const p = new StreamPipeline({
      status: (s) => {
        seen.status = s;
      },
      log: () => undefined,
    });
    const current = () => seen.status;
    /** The encoder going down by itself, as when the system ends it first. */
    const killEncoder = () => {
      (p as unknown as { encodeProcess: ChildProcess | null }).encodeProcess?.kill('SIGKILL');
    };
    const files = () =>
      readdirSync(dir)
        .filter((f) => f.endsWith('.mkv'))
        .sort();
    await p.start({ ffmpeg, platform: process.platform, preset, encoder: null, caFile: null });
    let feeding = feed(p);
    const stop = () => {
      feeding.stop();
    };
    try {
      p.record(join(dir, 'recording.mkv'), 1024 ** 2);
      await until('recording', () => (current()?.recording.bytes ?? 0) > 20_000);
      // The encoder goes down while recording, and no picture comes: no new file however long it waits...
      stop();
      killEncoder();
      await sleep(1500);
      expect(files()).toEqual(['recording.mkv']);
      expect(current()?.recording.state).toBe('recording');
      // ...then pictures come, the encoder is back, and the recording goes on in one new file.
      feeding = feed(p);
      await until('a new part', () => (current()?.recording.file ?? '').includes(' part '));
      await until('the new part grows', () => (current()?.recording.bytes ?? 0) > 20_000);
      expect(files()).toHaveLength(2);
      // Drashti going down, the encoder first: nothing new is made.
      killEncoder();
      stop();
      p.stop();
      await sleep(2500);
      expect(files()).toHaveLength(2);
      expect(current()?.recording.state).toBe('off');
    } finally {
      stop();
      p.stop();
    }
  }, 120_000);

  it('with the encoder down and nothing from the stream page, no new file however long it waits: the encoder started again on the last picture is no sign Drashti is still there (Windows CI, 5 Nov 2026)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-pipeline-'));
    const seen: { status: WorkerStatus | null } = { status: null };
    const logs: string[] = [];
    const p = new StreamPipeline({
      status: (s) => {
        seen.status = s;
      },
      log: (_level, message) => {
        logs.push(message);
      },
    });
    const current = () => seen.status;
    const files = () =>
      readdirSync(dir)
        .filter((f) => f.endsWith('.mkv'))
        .sort();
    await p.start({ ffmpeg, platform: process.platform, preset, encoder: null, caFile: null });
    let feeding = feed(p);
    const stop = () => {
      feeding.stop();
    };
    try {
      p.record(join(dir, 'recording.mkv'), 1024 ** 2);
      await until('recording', () => (current()?.recording.bytes ?? 0) > 20_000);
      stop();
      (p as unknown as { encodeProcess: ChildProcess | null }).encodeProcess?.kill('SIGKILL');
      // The encoder starts again after 1 s and goes on by itself, on the last picture and silence...
      await until(
        'the encoder started again',
        () => logs.filter((l) => l.startsWith('Encoding started')).length === 2,
      );
      await sleep(4000);
      // ...and still no new file: only the page's own pictures or sound say Drashti is there.
      expect(files()).toEqual(['recording.mkv']);
      expect(current()?.recording.state).toBe('recording');
      feeding = feed(p);
      await until('a new part', () => (current()?.recording.file ?? '').includes(' part '));
      expect(files()).toEqual(['recording part 2.mkv', 'recording.mkv']);
      stop();
      p.stop();
      await sleep(2500);
    } finally {
      stop();
      p.stop();
    }
  }, 120_000);

  it('a long recording goes on in parts, each from a picture with its own header, none lost or doubled; names never collide, and the disk keeps it every 10 s at most (Session 31, MED-2)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-pipeline-'));
    // A part left from an earlier recording of the same name: never written over.
    const left = Buffer.from('an earlier recording, kept as it is');
    writeFileSync(join(dir, 'recording part 2.mkv'), left);
    // Every cluster the encoder gives, from the recording's first picture to its stop: what the parts must hold.
    let counting: 'off' | 'waiting' | 'on' = 'off';
    let produced = 0;
    const syncs: number[] = [];
    const p = new StreamPipeline({
      status: () => undefined,
      log: () => undefined,
      cluster: (c) => {
        if (counting === 'waiting' && c.startsPicture) counting = 'on';
        if (counting === 'on') produced++;
      },
      datasync: (fd, done) => {
        syncs.push(Date.now());
        fdatasync(fd, done);
      },
    });
    const parts = () =>
      readdirSync(dir)
        .filter((f) => f.endsWith('.mkv') && f !== 'recording part 2.mkv')
        .sort();
    await p.start({ ffmpeg, platform: process.platform, preset, encoder: null, caFile: null });
    const feeding = feed(p);
    let startedAt = 0;
    try {
      counting = 'waiting';
      startedAt = Date.now();
      // At most 150 KB to a part (about 1.5 s here): the next part from the next picture after that.
      p.record(join(dir, 'recording.mkv'), 1024 ** 2, 150_000);
      await until('three parts', () => parts().length >= 3, 40_000);
      await until('two flushes', () => syncs.length >= 2, 40_000);
      p.stopRecording();
      counting = 'off';
    } finally {
      feeding.stop();
      p.stop();
    }
    await sleep(1500);
    // The earlier part as it was; the new ones named on from it, never over it.
    expect(readFileSync(join(dir, 'recording part 2.mkv'))).toEqual(left);
    const names = parts();
    expect(names).toContain('recording.mkv');
    expect(names).toContain('recording part 3.mkv');
    expect(names).not.toContain('recording part 2.mkv');
    let total = 0;
    for (const name of names) {
      let header = false;
      const clusters: MkvCluster[] = [];
      const splitter = new MkvSplitter(
        () => {
          header = true;
        },
        (c) => clusters.push(c),
      );
      splitter.push(readFileSync(join(dir, name)));
      expect(header, `${name} has its own header`).toBe(true);
      expect(clusters[0]?.startsPicture, `${name} starts with a picture`).toBe(true);
      expect(clusters[0]?.timestamp, `${name} starts at 0`).toBe(0);
      total += clusters.length;
    }
    expect(produced).toBeGreaterThan(0);
    expect(total).toBe(produced);
    // Kept on the disk about every 10 s, the first within 10 s of starting.
    const gaps = syncs.map((t, i) => t - (i === 0 ? startedAt : (syncs[i - 1] ?? 0)));
    for (const gap of gaps) expect(gap).toBeLessThanOrEqual(10_000);
  }, 120_000);

  it('a limiter keeps the sound under -1 dBFS before AAC: full-scale and louder tones read back at -0.5 dBFS at most, and a quiet one as it was (Session 31, MED-3)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-pipeline-'));
    const p = new StreamPipeline({ status: () => undefined, log: () => undefined });
    const loud = { amplitude: 0.2 };
    await p.start({ ffmpeg, platform: process.platform, preset, encoder: null, caFile: null });
    const feeding = feed(p, loud);
    const levels: Record<string, { peak: number; rms: number }> = {};
    try {
      // Quietest first: what is left of one tone in the next recording's first moment is quieter still.
      for (const amplitude of [0.2, 1.0, 1.5]) {
        loud.amplitude = amplitude;
        await sleep(1000);
        const file = join(dir, `tone ${String(amplitude)}.mkv`);
        p.record(file, 1024 ** 2);
        await sleep(4000);
        p.stopRecording();
      }
    } finally {
      feeding.stop();
      p.stop();
    }
    await sleep(1500);
    for (const amplitude of [0.2, 1.0, 1.5])
      levels[String(amplitude)] = soundLevels(join(dir, `tone ${String(amplitude)}.mkv`));
    // The quiet tone (0.2: RMS -16.99 dBFS) is untouched: within 0.5 dB.
    expect(Math.abs((levels['0.2']?.rms ?? 0) - 20 * Math.log10(0.2 / Math.SQRT2))).toBeLessThanOrEqual(0.5);
    // Full scale, and louder than full scale (Drashti's own sound and the microphone together can be), never
    // above -0.5 dBFS once AAC has made its own overshoot.
    expect(levels['1']?.peak).toBeLessThanOrEqual(-0.5);
    expect(levels['1.5']?.peak).toBeLessThanOrEqual(-0.5);
  }, 120_000);
});
