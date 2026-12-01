import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { type EventEmitter, errorMonitor } from 'node:events';
import {
  existsSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  lstatSync,
  linkSync,
  unlinkSync,
} from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, relative, resolve, isAbsolute } from 'node:path';
import { createServer as createTlsServer, type Server as TlsServer } from 'node:tls';
import { afterEach, describe, expect, it } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream';
import { makeAuthority } from '../testing/made-up-ca';
import { StreamPipeline } from './pipeline';
import type { WorkerStatus } from './protocol';
import { ffmpegHere, testFfmpeg } from '../../testing/ffmpeg-here';

/*
 * Going live over RTMPS (Session 23), with the bundled FFmpeg, against a
 * stand-in on this computer: a TLS server on 127.0.0.1 whose certificate a
 * made-up authority signed, passing what it receives on to FFmpeg listening
 * for plain RTMP. Nothing goes to the internet. FFmpeg checks the server's
 * certificate (it always does: Drashti never turns that off), so it is
 * refused until it is given the authority's file, as it is given the
 * system's own authorities on a Mac.
 */

const vendor = (target: string) =>
  join(process.cwd(), 'vendor', 'ffmpeg', target, target.startsWith('win32') ? 'ffmpeg.exe' : 'ffmpeg');
/** This computer's own FFmpeg (it also stands in for YouTube). */
// The bundled FFmpeg, and on CI's Ubuntu its pinned Linux build (Session 58 CI-1, X15's CI-2).
const ffmpeg = testFfmpeg({ linux: true });
/**
 * Every bundled FFmpeg this computer can run: its own, and on an Apple-silicon Mac the Intel Mac's
 * under Rosetta when it is there (CI fetches both Mac builds).
 */
const builds = [
  { label: `${process.platform}-${process.arch}`, path: ffmpeg },
  ...(process.platform === 'darwin' &&
  process.arch === 'arm64' &&
  spawnSync('arch', ['-x86_64', '/usr/bin/true']).status === 0
    ? [{ label: 'darwin-x64 (under Rosetta)', path: vendor('darwin-x64') }]
    : []),
].filter((b) => existsSync(b.path));
const KEY = 'test-made-up-key-rtmps-0000';
const preset = { ...STREAM_PRESETS.weak, width: 320, height: 180, videoKbps: 800 };

let dir = '';
const children: ChildProcess[] = [];
const servers: TlsServer[] = [];
afterEach(() => {
  for (const c of children.splice(0)) c.kill('SIGKILL');
  for (const s of servers.splice(0)) s.close();
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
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

/** FFmpeg waiting for one plain RTMP stream on this port, saving it as FLV. */
function listener(port: number, file: string, diagnostic?: (child: ChildProcess) => void): void {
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
    { stdio: diagnostic ? ['ignore', 'ignore', 'pipe'] : 'ignore' },
  );
  children.push(child);
  diagnostic?.(child);
}

/** The stand-in's TLS front: what it decrypts goes on to the plain RTMP listener. */
function tlsFront(
  certPem: string,
  keyPem: string,
  rtmpPort: number,
): Promise<{ port: number; handshakes: () => number; refusals: string[] }> {
  let handshakes = 0;
  const refusals: string[] = [];
  const server = createTlsServer({ cert: certPem, key: keyPem }, (socket) => {
    handshakes++;
    const back = connect(rtmpPort, '127.0.0.1');
    socket.pipe(back).pipe(socket);
    socket.on('error', () => back.destroy());
    back.on('error', () => socket.destroy());
  });
  server.on('tlsClientError', (error) => {
    refusals.push(error.message);
  });
  servers.push(server);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const a = server.address();
      resolve({ port: typeof a === 'object' && a ? a.port : 0, handshakes: () => handshakes, refusals });
    });
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(what: string, check: () => boolean, ms = 30_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await sleep(100);
  }
}

/** Frames (a grey that changes) and sound, 1/30 s at a time, until stopped. */
function feed(p: StreamPipeline): () => void {
  p.fromProgram({ kind: 'format', width: preset.width, height: preset.height, format: 'I420' });
  let n = 0;
  const timer = setInterval(() => {
    const frame = new Uint8Array((preset.width * preset.height * 3) / 2).fill((n * 7) % 255);
    p.fromProgram({ kind: 'video', data: frame.buffer });
    const audio = new Float32Array(1600 * 2).map(
      (_, i) => 0.2 * Math.sin((2 * Math.PI * 440 * (n * 1600 + (i >> 1))) / 48_000),
    );
    p.fromProgram({ kind: 'audio', data: audio.buffer, frames: 1600 });
    n++;
  }, 1000 / 30);
  return () => {
    clearInterval(timer);
  };
}

/** Go live to the stand-in with this authority file given to FFmpeg (or none), and see what happens. */
async function goLive(build: string, caFile: string | null, want: 'live' | 'refused') {
  const authority = makeAuthority();
  const rtmpPort = await freePort();
  const flv = join(dir, 'received.flv');
  listener(rtmpPort, flv);
  const front = await tlsFront(authority.certPem, authority.keyPem, rtmpPort);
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
  if (caFile === 'authority') {
    caFile = join(dir, 'made-up-authority.pem');
    writeFileSync(caFile, authority.caPem);
  }
  await p.start({ ffmpeg: build, platform: process.platform, preset, encoder: null, caFile });
  const stop = feed(p);
  try {
    p.goLive(`rtmps://127.0.0.1:${front.port}/live2`, KEY);
    await until(
      want === 'live' ? 'on air' : 'the connection refused',
      () => seen.status?.live.state === (want === 'live' ? 'live' : 'reconnecting'),
      40_000,
    ).catch((error: unknown) => {
      throw new Error(`${String(error)}\n${logs.join('\n')}\nTLS refusals: ${front.refusals.join('; ')}`);
    });
    if (want === 'live') await sleep(2000);
    return {
      live: seen.status?.live ?? null,
      handshakes: front.handshakes(),
      refusals: [...front.refusals],
      logs,
      received: () => (existsSync(flv) ? statSync(flv).size : 0),
    };
  } finally {
    p.endLive();
    stop();
    p.stop();
  }
}

// Without FFmpeg (CI's Ubuntu checks) there is no build to try: say so, rather than have no suite at all.
if (builds.length === 0 && !ffmpegHere(ffmpeg))
  it.skip('going live over RTMPS needs the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs)', () => undefined);

describe.each(builds)('going live over RTMPS with FFmpeg $label', ({ path }) => {
  it('refuses a server whose authority it was not given, and says why in plain words', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-rtmps-'));
    const r = await goLive(path, null, 'refused');
    // OpenSSL (the Mac's FFmpeg) and GnuTLS (Windows') each say it their way.
    expect(r.logs.join('\n')).toMatch(/certificate verify failed|Peer certificate failed verification/u);
    expect(r.live?.message ?? '').toMatch(/^The stream server’s certificate could not be checked/u);
    await sleep(1000);
    expect(r.received()).toBe(0);
    expect(r.logs.join('\n')).not.toContain(KEY);
  }, 120_000);

  it('goes live once given that authority’s file', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-rtmps-'));
    const r = await goLive(path, 'authority', 'live');
    expect(r.handshakes).toBeGreaterThanOrEqual(1);
    expect(r.refusals).toEqual([]);
    await until('the stand-in receiving the stream', () => r.received() > 1000, 10_000);
    expect(r.logs.join('\n')).not.toContain(KEY);
  }, 120_000);
});

describe.skipIf(!ffmpegHere(ffmpeg))('several places at once (Session 28)', () => {
  it('one encode goes to a plain RTMP place and an RTMPS one; the first dropping leaves the other, the encoder and the recording going, and it comes back by itself', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-several-'));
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
      const authority = makeAuthority();
      const caFile = join(dir, 'made-up-authority.pem');
      writeFileSync(caFile, authority.caPem);
      const [plainPort, behindPort] = [await freePort(), await freePort()];
      const plain = (file: string) => {
        const child = spawn(
          ffmpeg,
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-listen',
            '1',
            '-i',
            `rtmp://127.0.0.1:${plainPort}/live2/${KEY}`,
            '-c',
            'copy',
            '-f',
            'flv',
            '-y',
            join(dir, file),
          ],
          { stdio: ['ignore', 'ignore', 'pipe'] },
        );
        children.push(child);
        diagnostic.child(file, child);
        return child;
      };
      const first = plain('first.flv');
      listener(behindPort, join(dir, 'secure.flv'), (child) => diagnostic.child('secure.flv', child));
      const front = await tlsFront(authority.certPem, authority.keyPem, behindPort);
      const logs: string[] = [];
      const seen: { status: WorkerStatus | null } = { status: null };
      const p = new StreamPipeline({
        status: (s) => {
          seen.status = s;
          diagnostic.status({
            core: {
              encoding: s.encoding,
              live: [s.live.state, s.live.health, s.live.reconnects, s.live.retryAt],
              destinations: s.destinations.map((d) => [d.id, d.state, d.health, d.reconnects, d.retryAt]),
              recording: s.recording.state,
              hasError: s.error !== null,
            },
            error: s.error,
            liveMessage: s.live.message,
            ...Object.fromEntries(
              s.destinations.map((d, index) => [`destinationMessage${String(index)}`, d.message]),
            ),
          });
        },
        log: (_level, line) => {
          logs.push(line);
          diagnostic.stage(`pipeline log ${line}`);
        },
        connectionLine: (line) => diagnostic.stage(`connection ${line}`),
      });
      diagnostic.stage(
        `pipeline start; plainPort=${String(plainPort)} behindPort=${String(behindPort)} tlsPort=${String(front.port)}`,
      );
      await p.start({ ffmpeg, platform: process.platform, preset, encoder: null, caFile });
      diagnostic.stage('pipeline start resolved');
      const stop = feed(p);
      diagnostic.stage('feed started');
      const states = () => seen.status?.destinations.map((d) => d.state).join(' ') ?? '';
      const secure = () => (existsSync(join(dir, 'secure.flv')) ? statSync(join(dir, 'secure.flv')).size : 0);
      try {
        diagnostic.stage('record and goLive called');
        p.record(join(dir, 'recording.mkv'), 1024 ** 2);
        p.goLive(`rtmp://127.0.0.1:${String(plainPort)}/live2`, KEY, [
          { id: 'second', url: `rtmps://127.0.0.1:${String(front.port)}/live2`, key: KEY },
        ]);
        await until('both on air', () => states() === 'live live', 40_000).catch((error: unknown) => {
          throw new Error(`${String(error)}\n${logs.join('\n')}`);
        });
        diagnostic.stage(`both on air observed; TLS handshakes=${String(front.handshakes())}`);
        expect(seen.status?.destinations.map((d) => [d.id, d.name])).toEqual([
          ['', 'the stream server'],
          ['second', 'the stream server'],
        ]);
        expect(seen.status?.live).toMatchObject({ state: 'live', health: 'good' });
        // The plain place drops: it reconnects; the stream is on air still, on the other.
        diagnostic.stage('first listener SIGKILL requested');
        first.kill('SIGKILL');
        await until('the first reconnecting', () => states().startsWith('reconnecting'));
        diagnostic.stage('first reconnecting observed');
        expect(seen.status?.live.state).toBe('live');
        expect(seen.status?.live.health).toBe('struggling');
        expect(seen.status?.live.message ?? '').toMatch(/^The connection to the stream server/u);
        // What the other receives keeps growing (FFmpeg writes it 32 KB at a time).
        const before = secure();
        await until('the other place still receiving', () => secure() > before, 30_000);
        diagnostic.stage(
          `TLS continued after drop; prior bytes=${String(before)} handshakes=${String(front.handshakes())}`,
        );
        // It comes back by itself.
        diagnostic.stage('replacement listener spawn follows');
        plain('first-again.flv');
        diagnostic.stage('waiting for both on air again');
        await until('both on air again', () => states() === 'live live', 40_000);
        diagnostic.stage('both on air again observed');
        await sleep(2000);
      } finally {
        diagnostic.stage('original live/recording/feed/pipeline cleanup');
        p.endLive();
        p.stopRecording();
        stop();
        p.stop();
      }
      await sleep(1000);
      expect(statSync(join(dir, 'first-again.flv')).size).toBeGreaterThan(1000);
      // One encoder throughout, and one recording.
      expect(logs.filter((l) => l.startsWith('Encoding started'))).toHaveLength(1);
      expect(statSync(join(dir, 'recording.mkv')).size).toBeGreaterThan(1000);
      expect(logs.join('\n')).not.toContain(KEY);
      diagnostic.stage('all original several-destinations assertions passed');
    } catch (error: unknown) {
      diagnostic.stage(`caught ${error instanceof Error ? error.message : String(error)}`);
      diagnostic.attach(error);
      throw error;
    } finally {
      diagnostic.print('rtmps-several', 'src/main/stream/worker/rtmps.test.ts');
    }
  }, 150_000);
});
