# a24-audioqueue-flake: video-cue-audio-queue.spec.ts:126 (the long-frame PCM wait) on CI's Mac VM

Claude diagnoser for the alpha.24 release lead, Sat 28 Nov 2026 02:35-03:05 AEDT. A proposal only: **nothing was built,
nothing was committed, no CI was asked.** I read the code with `git show phase1:` (local phase1 07a33ae9f) and never
touched app/. I used the data from N/logs/a22-pcmlong/ (the Mac ask 45578492615, its try0/try1 records, timeline.py).

## Answer in one paragraph
**The stream's sound never goes through the stream page's main thread, in the code or in the measurements.** The PCM
worker's own `onmessage` and `self.postMessage` are used only for control messages (start, pair, stop, and the result).
The sound goes on a MessagePort whose far end is in the encoder's utility process. That port crosses the page's main
thread **once, when the encoder is paired**. In the test this happens before the watch begins. The Mac failures are two
**normal-priority threads in two processes not being run** while the 500 ms spin takes one of the VM's three cores:
- the PCM worker (renderer);
- the receiver's main thread (the utility process).

The real-time audio thread ran on time all through. No product change within our reach takes the receiver out of the
path. The AudioWorklet option takes out only the worker part, and by the measured numbers it would not have passed try 0.
**Recommendation: build nothing for alpha.24.** Keep the 33 ms bound (QA23-PCMLONG-2 A). Rely on the owner's
QA24-GATE-RERUN-1 (one re-run if only :306 or :126 trips).

## 1. The sound path, from the code (phase1)
1. **Main** (`src/main/stream/stream-service.ts:973-975`, pairEncoder): `const sound = new MessageChannelMain()`.
   - `worker.sendFrames(sound.port1)` sends port1 to the stream utility (`stream-worker.ts:32-33`,
     `child.postMessage({type:'frames'}, [port])`).
   - port2 goes to the page: `program.webContents.postMessage(IPC.stream.port, {role:'encoder-audio'}, [sound.port2])`.
   - The spec does the same at `video-cue-audio-queue.spec.ts:77-79`, with its stand-in utility in place of the stream
     worker.
2. **The preload**, on the renderer's main thread, isolated world (`src/preload/index.ts:36-41`): `ipcRenderer.on` →
   `pageWindow.postMessage({drashtiStreamPort: role}, '*', event.ports)`. This is a main-thread hop, **once per
   pairing**.
3. **The page**, main world, main thread (`src/renderer/src/program/capture.ts:552-555`): `encoderAudio.pair(port,
   soundTrack())`.
4. **EncoderAudio** (`src/renderer/src/program/encoder-audio.ts:41-61`) makes
   `new MediaStreamTrackProcessor({track, maxBufferSize: 30}).readable`. It transfers **both the port and the readable**
   to the dedicated worker "Drashti stream sound" with `postMessage({type:'start', port, source}, [port, source])`. A
   repair sends `{type:'pair', port}` (line 30). Both are main-thread hops, once per pairing.
5. **The worker** (`encoder-audio-worker.ts:9-21`): its `onmessage` handles only start, pair and stop. Its
   `self.postMessage` (line 15) runs only once, when the forwarder ends.
6. **PcmForwarder** (`pcm-forwarder.ts:35-63`) runs on the worker thread.
   - It loops: `reader.read()`, copies to interleaved f32, then `this.port.postMessage({kind:'audio', data, frames})`
     (line 60). The packet is cloned, with no transfer list.
   - **That port is entangled on the worker thread.** Its posts go straight to the utility process's end, not through
     the page.
7. **Chromium's side of the readable:** the transferred MediaStreamTrackProcessor source is moved onto the worker's task
   runner (Chromium's AudioDataQueueTransferOptimizer, as x69 designed). The audio thread queues each chunk and wakes
   the worker directly.
8. **The receiver:** the utility's main thread. In production that is `worker.ts:30-34` → `pipeline.fromProgram` →
   `writeAudio` (`pipeline.ts:399`). In the test it is the OBSERVER's `port.on('message')` (spec:32-42).
   - The sound keeps the pipeline's clock.
   - The pipeline fills silence only after `STREAM_SOUND_QUIET_MS` = 300 ms of quiet (`pipeline.ts:589-596`).

**The measurements agree that the main thread is not in the path:**
- If any step went through the page's main thread, every run would show a wait of about 500 ms.
- Windows (two cores), 10 of 10 runs through the same spin: longest read gap 21-22 ms, stand-in wait 20.7-21.1 ms.
- Mac: 9 of 11 runs at 21.6-31.5 ms.
- The held-worker test (:172) proves that the worker is the sender.

## 2. Why the busy frame still delays it on the Mac VM
Mac try 0 (126.3 ms), from the earlier timeline.py, re-run:
- The capture times show the audio thread made every chunk on time (+307, +327, +329, +349, +369, ...).
- **The worker** read nothing from +308 to +360, then nothing again until +427. Its chunks had waited up to 57 ms.
- **The receiver** delivered nothing from +308 until +434.
  - The chunks the worker posted at +360/+361 arrived at +434, so the receiver side was held for at least 73 ms.
  - That hold overlapped the worker's second hold.

Try 1 (39.7 ms): the worker read 5-6 ms late (a 26 ms gap), and the receiver took 13 ms more.

**Reading:** for about 120 ms, two default-priority threads in two different processes were not run at the same time.
Meanwhile the real-time audio thread was. That looks like the guest's three vCPUs taken up by higher-priority work:
- the spinning renderer main thread (one core);
- the rest the video cue keeps running while the main thread spins (decode, compositing, the window capture).

This matches the pattern so far:
- the run's first test on a cold VM (goearly, 57 ms);
- a 2-in-11 rate;
- Windows never.

It is **not** a dependency on the page's main thread, so making "sound leave without waiting on the main thread" is
already done.
- **Product effect: none heard.** Nothing is lost. The duration bound held 11 of 11 times. The 300 ms queue and the
  pipeline's sound clock absorb 126 ms.

## 3. The options asked about
| option | does it help? | size / risk |
|---|---|---|
| A MessagePort straight from the worker to the utility | **Already the design** (steps 1-6; x69, built in alpha.22). Nothing to add. | - |
| An AudioWorklet that posts to a port held by the utility | **Partly.** It removes the worker part: process() runs on the audio rendering thread, which ran on time. It keeps the receiver part. Try 0's receiver held from <= +361 to +434. A worklet's +349 chunk would still have waited about 85 ms: **fail**. Try 1 would be about 20 ms (the 20 ms render bursts) + 13 ms = about 33 ms: **at the bound**. | ~300-400 lines with tests. **High risk at the freeze:** it replaces the stream's whole sound path, :172's subject (the PCM worker) goes away, and video-cue-cost.spec.ts:221's probe goes too. |
| A SharedArrayBuffer ring read from Main | **Not possible.** A SharedArrayBuffer cannot cross processes. Electron's IPC and MessagePortMain cannot carry one, and the page is not cross-origin isolated. Reading from Main would need a native addon, which is a new library. | - |
| Raising the receiver's priority | No API: `os.setPriority` cannot go below nice 0 without root, and utilityProcess has no QoS option. | - |

**Timing:** a worklet build means about 2-3 h of code and units, Windows (~40 min), a Mac repeat-10 (~60 min plus the
queue) and a review. That runs **past Sat 07:00**, changes the stream's sound path at the freeze, and by the numbers does
not cure the measured failure. **Not for alpha.24.**

## 4. If the lead still wants it (alpha.25 at most): the red test
- **Name:** "The stream's sound reaches the encoder within 33 ms while every dedicated worker on its page is held for a
  quarter of a second".
- **Steps:**
  - Use the spec's observer.
  - `stream.workers()` → run `evaluate(spin 250 ms by both clocks)` on each, in parallel.
  - Judge `longestPcmWait(deliveries, held.from, held.to) <= 1000/30`, plus the full-duration bound.
- **Why it fails today, deterministically, on both OSes, and for the right reason:** a normal-priority JS thread (the PCM
  worker) carries the sound. :172's own fail-closed check already shows a wait of 200 ms or more when that worker is held.
- **With the worklet it passes:** worklets are not in `workers()`, and process() runs on the audio thread.
- **Caveat:** spinning workers loads the Mac VM like :126 does, so this test can trip the same receiver part. It proves
  the design, not the flake's cure.
- **:172's replacement** (to keep its loss check): hold the encoder's process (the observer's main thread, a 'hold'
  message) for 250 ms, then expect the full duration. No bound changes; it is a new subject. The owner or lead decides
  whether this counts as keeping the test.

## 5. Codex-ready brief (only on the lead's go; alpha.25)
Worktree via N/bin/mkwt from phase1. Owner identity only. **No Co-Authored-By.** No push or merge. Red first. Never
loosen a test. **No fallback** to the old path without the owner.
1. **New `src/renderer/src/program/encoder-audio-worklet.ts`**, a processor named `drashti-encoder-audio`, modelled on
   speech-worklet.ts.
   - `this.port.onmessage` handles `{type:'pair'}`: it takes `event.ports[0]` as `out` and closes the old one.
     `{type:'stop'}` closes `out` and ends.
   - process():
     - interleave input[0] to stereo f32, duplicating mono;
     - fill 480-frame (10 ms) packets;
     - `out.postMessage({kind:'audio', data: packet.buffer, frames: 480})` with **no transfer list** (the utility port
       empties transferred buffers), then a new packet;
     - write silence to its output.
2. **`encoder-audio.ts`:**
   - `pair(port, graph)`, where `graph = {context, from: mix, to: out}` comes from a new `StreamSound.encoderGraph()`.
   - Call `addModule(url)` once per context (`?worker&url`, as speech-tap.ts:1/52).
   - Make one node: `mix → node → out` (zeros into the MediaStreamDestination; never back into mix, which would be a
     cycle).
   - Hand ports with `node.port.postMessage({type:'pair'}, [port])`.
   - `stop()` disconnects the node and sends `{type:'stop'}`.
   - An addModule or node failure calls `failed()` (says it, as today).
   - Remove the MediaStreamTrackProcessor, the dedicated worker, pcm-forwarder.ts and PCM_QUEUE_CHUNKS. Keep
     STREAM_SOUND_QUIET_MS (the pipeline's).
3. **`capture.ts:552-555`** passes the graph. `program/main.tsx` startCapture gets `() => sound.encoderGraph()`.
4. **Units:**
   - the packetizer: 128-frame quanta into 480-frame packets, with no sample lost or repeated across pairs; mono
     duplicated; no transfer list;
   - EncoderAudio: one module per context, a re-pair gives only the new port, stop closes it.
5. **e2e:**
   - add the red test from §4 first (red on today's head);
   - replace :172 as in §4;
   - move video-cue-cost.spec.ts:221's capture probe to the worklet (ask the lead);
   - keep :126 unchanged.
6. **Local checks:** typecheck, lint, prettier, unicode-check, and the program/ and testing/ units (foreground, with
   counts).
7. **Windows:**
   `HEAVY_ROLE=worker HEAVY_WHO=<who> N/bin/ci-ask tests/e2e/video-cue-audio-queue.spec.ts tests/e2e/video-cue-cost.spec.ts tests/e2e/stream-pictures.spec.ts tests/e2e/stream-live.spec.ts tests/e2e/record-sound.spec.ts tests/e2e/no-sound.spec.ts tests/e2e/sound-levels.spec.ts tests/e2e/speech-pcm.spec.ts unit=src/renderer/src/program/encoder-audio.test.ts os=windows repeat=5`
   - The Mac repeat-10 is lead 2's to queue.
8. **CHANGELOG:** none (sound unchanged to the user). README and manual: none.

## Optional, test-only, no bound (alpha.25)
- **The probe:** a 5 ms `setInterval` in the OBSERVER that records its own longest tick gap during the watch, written to
  s5-pcm-queue.json and the PCM_LONG line.
- **What it shows:** if the receiver's own timer stalled about as long as the delivery did, the receiving process was not
  run. Then no change on the page can help.
- **Size:** about 10 lines.

## Side finding (not this flake)
Live captions' speech tap sends every 100 ms batch through the page's main thread:
- `speech-tap.ts:64-75`: `node.port.onmessage` → `to.postMessage`.
- So a busy frame delays captions' sound by the frame's length. The batch stamps keep its real age.
- **A possible later fix:** transfer Main's speech port into the worklet and post from process(), about 15 lines. Not
  proposed for alpha.24.

## State
**DONE, proposal only.** No branch, no commit, no CI. Nothing for the owner beyond what is already answered
(QA23-PCMLONG-2 A, QA24-GATE-RERUN-1).
