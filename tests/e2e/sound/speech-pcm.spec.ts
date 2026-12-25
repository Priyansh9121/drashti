// Owner18Dec removed AI. The retained local sound-recording input is this PCM capture's successor.
import { _electron, expect, test } from '@playwright/test';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

/* Real browser audio and preload/Main ports, without a model or a recording. Chromium supplies a generated tone.
 * A DOM MessageChannel alone misses Electron's rejection of a transferred PCM ArrayBuffer (payload becomes null).
 */
for (const origin of ['http', 'file'] as const) {
  const title =
    origin === 'http'
      ? 'browser microphone PCM reaches Main intact through the preload port'
      : 'browser microphone PCM survives the production file origin and CSP';
  test(title, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-recording-port-'));
    const bundle = join(dir, 'recording-input.js');
    const worklet = join(dir, 'recording-worklet.js');
    const workletSource = join(process.cwd(), 'src/renderer/src/program/recording-worklet.ts');
    await build({
      entryPoints: [workletSource],
      outfile: worklet,
      bundle: true,
      format: 'iife',
      platform: 'browser',
      logLevel: 'silent',
    });
    await build({
      plugins: [
        {
          name: 'native-worklet-url',
          setup(build) {
            build.onResolve({ filter: /recording-worklet\.ts\?worker&url$/ }, () => ({
              path: 'recording-worklet-url',
              namespace: 'fixture',
            }));
            build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
              contents: "export default new URL('./recording-worklet.js', document.baseURI).href",
              loader: 'js',
            }));
          },
        },
      ],
      entryPoints: [join(process.cwd(), 'src/renderer/src/program/recording-input.ts')],
      outfile: bundle,
      bundle: true,
      format: 'iife',
      globalName: 'DrashtiRecordingInput',
      platform: 'browser',
      logLevel: 'silent',
    });
    const preload = join(dir, 'preload.cjs');
    writeFileSync(
      preload,
      `const {ipcRenderer}=require('electron');
ipcRenderer.on('recording-port',event=>window.postMessage({recordingPort:true},'*',event.ports));`,
    );
    const bootstrap = join(dir, 'main.cjs');
    writeFileSync(
      bootstrap,
      `const {app,BrowserWindow,session,MessageChannelMain}=require('electron');
app.setPath('userData',${JSON.stringify(join(dir, 'profile'))});
if(process.platform==='darwin')app.setActivationPolicy('accessory');
app.focus=()=>{};
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.whenReady().then(()=>{
 session.defaultSession.setPermissionRequestHandler((_w,_p,yes)=>yes(true));
 const w=new BrowserWindow({width:640,height:360,show:false,webPreferences:{backgroundThrottling:false,preload:${JSON.stringify(preload)}}});
 w.setOpacity(0);w.setIgnoreMouseEvents(true);w.webContents.setAudioMuted(true);w.showInactive();
 globalThis.pcmReceipt={messages:0,chunks:0,samples:0,nonSilent:false,timed:0,maxTransit:0};
 globalThis.pairPcm=()=>{
  const {port1,port2}=new MessageChannelMain();
  port1.on('message',event=>{
   globalThis.pcmReceipt.messages++;
   const data=event.data;
   if(data?.kind!=='pcm')return;
   const values=data.samples instanceof Int16Array?data.samples:data.samples instanceof ArrayBuffer?new Int16Array(data.samples):null;
   if(!values)return;
   globalThis.pcmReceipt.chunks++;globalThis.pcmReceipt.samples+=values.length;
   if(values.some(v=>v!==0))globalThis.pcmReceipt.nonSilent=true;
   if(Number.isFinite(data.startAt)&&Number.isFinite(data.endAt)&&data.startAt>=Date.now()-10000&&data.startAt<=data.endAt&&data.endAt<=Date.now()+250){
    globalThis.pcmReceipt.timed++;globalThis.pcmReceipt.maxTransit=Math.max(globalThis.pcmReceipt.maxTransit,Date.now()-data.endAt);
   }
  });
  port1.start();globalThis.pcmPort=port1;
  w.webContents.postMessage('recording-port',{},[port2]);
 };
 w.loadURL(process.env.PCM_PROBE_URL);
});`,
    );
    const csp = /http-equiv="Content-Security-Policy"[\s\S]*?content="([^"]+)"/u.exec(
      readFileSync(join(process.cwd(), 'src/renderer/stream.html'), 'utf8'),
    )?.[1];
    if (!csp) throw new Error('The production stream policy is missing');
    const html = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${csp}"><title>Generated microphone fixture</title><script src="./recording-input.js"></script>`;
    const htmlFile = join(dir, 'index.html');
    writeFileSync(htmlFile, html);
    const server = createServer((request, response) => {
      if (request.url === '/recording-worklet.js') {
        response.setHeader('Content-Type', 'text/javascript');
        response.end(readFileSync(worklet));
      } else if (request.url === '/recording-input.js') {
        response.setHeader('Content-Type', 'text/javascript');
        response.end(readFileSync(bundle));
      } else {
        response.setHeader('Content-Type', 'text/html');
        response.end(html);
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No private audio fixture listener');
    const env: Record<string, string> = {
      PCM_PROBE_URL:
        origin === 'file' ? pathToFileURL(htmlFile).href : `http://127.0.0.1:${String(address.port)}/`,
    };
    for (const [key, value] of Object.entries(process.env))
      if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
    const app = await _electron.launch({ args: [bootstrap], env });
    try {
      const page = await app.firstWindow();
      await page.waitForLoadState('load');
      await expect
        .poll(() =>
          page.evaluate(
            () => typeof (globalThis as unknown as { DrashtiRecordingInput?: unknown }).DrashtiRecordingInput,
          ),
        )
        .toBe('object');
      await page.evaluate(async () => {
        interface Tap {
          recordingPort(
            port: MessagePort | null,
            track: () => MediaStreamTrack | null,
            graph: () => { context: AudioContext; source: AudioNode; sink: AudioNode } | null,
          ): void;
        }
        const tap = (globalThis as unknown as { DrashtiRecordingInput: Tap }).DrashtiRecordingInput;
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        const context = new AudioContext({ sampleRate: 48_000 });
        const source = context.createMediaStreamSource(stream);
        const sink = context.createMediaStreamDestination();
        source.connect(sink);
        const state = globalThis as unknown as {
          tapDisconnects: number;
          moduleErrors: string[];
          audioState: () => AudioContextState;
        };
        state.tapDisconnects = 0;
        state.moduleErrors = [];
        state.audioState = () => context.state;
        const addModule = context.audioWorklet.addModule.bind(context.audioWorklet);
        context.audioWorklet.addModule = (url, options) =>
          addModule(url, options).catch((error: unknown) => {
            state.moduleErrors.push(
              error instanceof Error ? `${error.name}: ${error.message}` : String(error),
            );
            throw error;
          });
        const disconnect = source.disconnect.bind(source);
        Object.defineProperty(source, 'disconnect', {
          value: (destination?: AudioNode) => {
            state.tapDisconnects++;
            if (destination) disconnect(destination);
            else disconnect();
          },
        });
        await context.resume();
        window.addEventListener('message', (event: MessageEvent<{ recordingPort?: boolean }>) => {
          if (event.source === window && event.data.recordingPort === true && event.ports[0])
            tap.recordingPort(
              event.ports[0],
              () => stream.getAudioTracks()[0] ?? null,
              () => ({ context, source, sink }),
            );
        });
      });
      await app.evaluate(() => (globalThis as unknown as { pairPcm(): void }).pairPcm());
      const receipt = () =>
        app.evaluate(
          () =>
            (
              globalThis as unknown as {
                pcmReceipt: {
                  chunks: number;
                  samples: number;
                  nonSilent: boolean;
                  timed: number;
                  maxTransit: number;
                };
              }
            ).pcmReceipt,
        );
      await expect.poll(async () => (await receipt()).samples).toBeGreaterThan(8_000);
      expect((await receipt()).chunks).toBeGreaterThan(0);
      expect((await receipt()).nonSilent).toBe(true);
      // Drawing/encoding must not turn two seconds of microphone input into a few isolated fragments.
      const before = (await receipt()).samples;
      await page.evaluate(async () => {
        for (let i = 0; i < 4; i += 1) {
          const until = performance.now() + 400;
          while (performance.now() < until) {
            /* generated renderer load */
          }
          // eslint-disable-next-line no-restricted-syntax -- the measured load deliberately stalls for 400 ms, then lets capture run for 100 ms
          await new Promise<void>((resolve) => setTimeout(resolve, 100));
        }
      });
      expect((await receipt()).samples - before).toBeGreaterThanOrEqual(24_000);
      const timed = await receipt();
      expect(timed.timed, 'every batch must retain its audio-thread capture times').toBe(timed.chunks);
      expect(timed.maxTransit, 'renderer stalls must remain visible as capture age').toBeGreaterThanOrEqual(
        150,
      );
      await app.evaluate(() => (globalThis as unknown as { pcmPort: { close(): void } }).pcmPort.close());
      await expect
        .poll(() => page.evaluate(() => (globalThis as unknown as { tapDisconnects: number }).tapDisconnects))
        .toBe(1);
      expect(await page.evaluate(() => document.querySelectorAll('audio').length)).toBe(0);
    } finally {
      const page = app.windows()[0];
      if (page)
        console.log(
          'Recording transport diagnostic:',
          await page.evaluate(() => {
            const state = globalThis as unknown as {
              moduleErrors?: string[];
              audioState?: () => AudioContextState;
            };
            return { moduleErrors: state.moduleErrors ?? [], context: state.audioState?.() ?? 'not-created' };
          }),
        );
      await app.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
