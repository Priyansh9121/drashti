// This generated stand-in receives the real capture port in its own utility process, like the encoder.
export const PCM_QUEUE_OBSERVER = `
      const ports = []; let port, frames = 0, started = 0, previous = 0, longest = 0, ready = false;
      // Diagnostics only (a22-cue, the Mac's one 38.9 ms gap in a21-s5-1123-152334-44457): each gap over 20 ms, on the
      // wall clock, to set beside the drawing page's long frame.
      let gaps = [], previousWall = 0;
      // Every delivery from the start of the watch to its end, on both clocks: the waits that overlap the long frame are
      // what the test judges (src/main/testing/sound/pcm-gaps.ts).
      let deliveries = [];
      let beginReply = null;
      // Supplemental attribution in THIS control, including its first failed attempt; never a verdict correction.
      let packets = [], heartbeats = [], packetDropped = 0, heartbeatDropped = 0;
      const limit = 4096;
      setInterval(() => {
        if (started <= 0) return;
        if (heartbeats.length < limit) heartbeats.push({ wall: Date.now(), mono: performance.now() });
        else heartbeatDropped++;
      }, 5);
      const send = (message) => process.parentPort.postMessage(message);
      process.parentPort.on('message', (event) => {
        if (event.data === 'clock') {
          send({ kind: 'clock', wall: Date.now(), mono: performance.now(), timeOrigin: performance.timeOrigin });
        } else if (event.data === 'begin') {
          frames = 0; longest = 0; gaps = []; packets = []; heartbeats = []; packetDropped = heartbeatDropped = 0; started = previous = performance.now(); previousWall = Date.now();
          deliveries = [{ wall: previousWall, mono: started }];
          beginReply = { before: { wall: Date.now(), mono: performance.now() }, after: null };
          send({ kind: 'begun' });
          beginReply.after = { wall: Date.now(), mono: performance.now() };
        } else if (event.data === 'finish') {
          const now = performance.now();
          if (started > 0) deliveries.push({ wall: Date.now(), mono: now });
          send({ kind: 'result', frames, elapsed: now - started, packets, heartbeats, packetDropped, heartbeatDropped, timeOrigin: performance.timeOrigin,
            longestGap: Math.max(longest, now - previous), gaps, deliveries, beginReply, begunAt: Date.now() - (now - started) });
        } else if (event.ports[0]) {
          port = event.ports[0]; ports.push(port);
          port.on('message', ({ data }) => {
            if (data.kind !== 'audio') return;
            const now = performance.now();
            frames += data.frames;
            if (started > 0 && data.a25PcmDiagnostic) {
              if (packets.length < limit) packets.push({ wall: Date.now(), mono: now, frames: data.frames,
                ordinal: data.a25PcmDiagnostic.ordinal, captureUs: data.a25PcmDiagnostic.captureUs,
                channels: data.a25PcmDiagnostic.channels, bytes: data.data?.byteLength ?? 0 });
              else packetDropped++;
            }
            longest = Math.max(longest, now - previous);
            if (started > 0 && now - previous > 20) gaps.push({ at: Date.now(), after: previousWall, ms: now - previous, frames: data.frames });
            if (started > 0) deliveries.push({ wall: Date.now(), mono: now });
            previous = now;
            previousWall = Date.now();
            if (!ready) { ready = true; send({ kind: 'ready' }); }
          });
          port.start();
        }
      });
    `;
