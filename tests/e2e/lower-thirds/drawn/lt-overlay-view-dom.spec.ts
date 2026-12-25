import { _electron, expect, type Page, test } from '@playwright/test';
import { build, type Plugin } from 'esbuild';
import { createServer, type ServerResponse } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { LOWER_THIRD_FONT_CHOICES } from '../../../../src/shared/lower-thirds/templates/lower-third-fonts';

/*
 * The alpha.29 lower-third view's own effects in a real Chromium page (in Electron, as Drashti's windows are), with
 * LowerThirdView bundled from the app's source: there is no DOM in the unit project, so its helpers are unit-tested
 * there and this is where the view's wiring of them is seen working (SC-RVSEAM findings 3 and 4; A194, A188).
 * The page has no Noto Sans of its own and serves one face, the studio font's, from the bundled Noto Sans file, only
 * once the test lets it go: until then the words are drawn in the computer's own sans-serif.
 */

const FONT_FILE = join(
  process.cwd(),
  'node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff2',
);
/** A studio font (render/letters/studio-fonts.css) and its first family, the one its Latin words are drawn in. */
const STUDIO = LOWER_THIRD_FONT_CHOICES.find((choice) => choice.bundled === 'studio');
const STUDIO_FAMILY = STUDIO?.families[0] ?? '';

/** Vite's `?url` imports as Vite gives them: the file's address, never read or run (font-arrival-measure.spec.ts). */
const viteUrlImports: Plugin = {
  name: 'vite-url-imports',
  setup(bundler) {
    bundler.onResolve({ filter: /\?url$/ }, (args) => {
      const file = resolve(args.resolveDir, args.path.slice(0, -'?url'.length));
      return existsSync(file)
        ? { path: file, namespace: 'vite-url' }
        : { errors: [{ text: `No file for ${args.path} (from ${args.importer})` }] };
    });
    bundler.onLoad({ filter: /.*/, namespace: 'vite-url' }, (args) => ({
      contents: `export default ${JSON.stringify(args.path)};`,
      loader: 'js',
    }));
  },
};

/** The page, with the studio face held back until `release()`; ready once the entry says so (probeReady). */
async function openProbe(
  entry: string,
): Promise<{ page: Page; release: () => void; close: () => Promise<void> }> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-lt-overlay-dom-'));
  const bundle = join(dir, 'probe.js');
  await build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'tsx' },
    outfile: bundle,
    bundle: true,
    platform: 'browser',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [viteUrlImports],
    loader: { '.woff2': 'file', '.woff': 'file', '.png': 'file', '.svg': 'file', '.webm': 'file' },
    logLevel: 'silent',
  });
  const css = join(dir, 'probe.css');
  const bootstrap = join(dir, 'main.cjs');
  writeFileSync(
    bootstrap,
    `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(join(dir, 'profile'))});if(process.platform==='darwin')app.setActivationPolicy('accessory');app.focus=()=>{};app.whenReady().then(()=>{const w=new BrowserWindow({width:1100,height:700,show:false,webPreferences:{backgroundThrottling:false}});w.setOpacity(0);w.setIgnoreMouseEvents(true);w.webContents.setAudioMuted(true);w.showInactive();w.loadURL(process.env.LT_OVERLAY_DOM_URL);});`,
  );
  const held: ServerResponse[] = [];
  let released = false;
  const sendFace = (response: ServerResponse) => {
    response.setHeader('Content-Type', 'font/woff2');
    response.end(readFileSync(FONT_FILE));
  };
  const release = () => {
    released = true;
    for (const response of held.splice(0)) sendFace(response);
  };
  const server = createServer((request, response) => {
    if (request.url === '/probe.js') {
      response.setHeader('Content-Type', 'text/javascript');
      response.end(readFileSync(bundle));
    } else if (request.url === '/probe.css') {
      response.setHeader('Content-Type', 'text/css');
      response.end(existsSync(css) ? readFileSync(css) : '');
    } else if (request.url === '/face/studio.woff2') {
      if (released) sendFace(response);
      else held.push(response);
    } else {
      response.setHeader('Content-Type', 'text/html');
      response.end(
        `<!doctype html><title>Placeholder lower third</title><link rel="stylesheet" href="/probe.css"><style>@font-face{font-family:"${STUDIO_FAMILY}";src:url(/face/studio.woff2) format("woff2")}body{margin:0}</style><body><script>globalThis.fixtureErrors=[];addEventListener("error",e=>fixtureErrors.push(e.message));</script><script src="/probe.js"></script>`,
      );
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No private probe listener');
  const env: Record<string, string> = { LT_OVERLAY_DOM_URL: `http://127.0.0.1:${String(address.port)}/` };
  for (const [key, value] of Object.entries(process.env))
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  const app = await _electron.launch({ args: [bootstrap], env });
  const close = async () => {
    release();
    await app.close();
    server.close();
  };
  try {
    const page = await app.firstWindow();
    page.on('pageerror', (error) => {
      console.log('Probe page error:', error.message);
    });
    await page.waitForLoadState('load');
    await expect
      .poll(() =>
        page.evaluate(() => (globalThis as unknown as { probeReady?: boolean }).probeReady === true),
      )
      .toBe(true);
    return { page, release, close };
  } catch (error) {
    await close();
    throw error;
  }
}

const at = (file: string) => JSON.stringify(join(process.cwd(), 'src', file));

/**
 * The probe page's own script: mount a lower third, read its overlay's nodes, and (A188) a stand-in motion. The view's
 * drawing is a chunk of its own (render/lower-third/lower-third-drawing-load.ts, sc-pstart), and the 48 alpha.29 motions register
 * as it loads: the page loads it before it mounts or stands a motion in, as a screen has it before its first Take.
 */
const ENTRY = `import React from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {LowerThirdView} from ${at('renderer/src/render/lower-third/LowerThirdView.tsx')};
import {DEFAULT_LOWER_THIRD_LOOK} from ${at('shared/lower-thirds/lower-thirds.ts')};
import {registerLtMotion29,unregisterLtMotion29} from ${at('shared/lower-thirds/motion/kit/contract.ts')};
import {loadLowerThirdDrawing} from ${at('renderer/src/render/lower-third/lower-third-drawing-load.ts')};
const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
const canvas={width:960,height:540};
const roots=new Map();
/** A lower third on its own picture, held at frozenAt (a picture of one moment, as a thumbnail is). */
globalThis.mount=async(name,layer,frozenAt)=>{
 await loadLowerThirdDrawing();
 let root=roots.get(name);
 if(!root){const host=document.createElement('div');host.dataset.probe=name;host.style.cssText='position:relative;width:960px;height:540px;overflow:hidden';document.body.append(host);root=createRoot(host);roots.set(name,root)}
 flushSync(()=>root.render(<LowerThirdView layer={layer} off={null} canvas={canvas} place="hall" frozenAt={frozenAt}/>));
 await settle();await settle();
};
/** Every overlay node's place and size, as drawn (each kind's own geometry: a line's ends, a rect's box, a path). */
globalThis.geometry=(name)=>[...document.querySelectorAll('[data-probe="'+name+'"] [data-lt29-node]')].map(n=>[n.getAttribute('data-lt29-node'),...['x','y','width','height','x1','y1','x2','y2','cx','cy','r','d','points'].map(k=>k+'='+(n.getAttribute(k)??'')),n.style.transform].join(' '));
/** One overlay node's paint, as drawn. */
globalThis.paintOf=(name,id)=>{const n=document.querySelector('[data-probe="'+name+'"] [data-lt29-node="'+id+'"]');return n?{transform:n.style.transform,opacity:n.style.opacity,x:n.getAttribute('x')}:null};
/** The studio face's arrival, as the browser brings it once the test lets it go. */
globalThis.faceArrived=()=>new Promise(resolve=>{
 const check=()=>{if([...document.fonts].some(f=>f.family.replace(/"/g,'')===${JSON.stringify(STUDIO_FAMILY)}&&f.status==='loaded'))resolve(true);else setTimeout(check,20)};
 check();
}).then(()=>document.fonts.ready).then(settle).then(settle);
/** The default look in a style, in a font of the studio's (or Drashti's own, with none). */
globalThis.lookOf=(style,font)=>({...DEFAULT_LOWER_THIRD_LOOK,style,...(font?{font}:{})});
/**
 * A stand-in alpha.29 motion for plate-shutter: its in moves its one node across; its still gives opacity only. In
 * place of the real one once the drawing has registered it (one registered sooner would make that registration fail,
 * and with it the drawing's load: nothing drawn).
 */
globalThis.standIn=async()=>{
 await loadLowerThirdDrawing();
 unregisterLtMotion29('plate-shutter');
 registerLtMotion29({id:'plate-shutter',kind:'rework',sha256:'placeholder',owns:['in','still','out'],inMs:400,outMs:300,takeoverMs:0,loopMs:0,
  scene:()=>[{id:'probe',part:'p0',kind:'rect',fill:'accent',rest:{x:0,y:0,width:40,height:10}}],
  frame:(phase)=>({nodes:[phase==='in'?{id:'probe',opacity:1,transform:'translate(30px, 0px)',x:5}:{id:'probe',opacity:1}]})});
};
globalThis.probeReady=true;`;

test('the overlay measures its band again when its words’ studio face arrives (A194, finding 3)', async () => {
  expect(STUDIO_FAMILY).not.toBe('');
  const { page, release, close } = await openProbe(ENTRY);
  try {
    // Only a font's arrival may measure the band again here: a "Band across" band does not change size when its words'
    // face comes, and its ResizeObserver is taken away so that nothing else can (the view checks for one).
    await page.evaluate(() => {
      (globalThis as unknown as { ResizeObserver?: unknown }).ResizeObserver = undefined;
    });
    const layer = (font: string) => ({
      id: 'placeholder',
      lines: ['Placeholder name of many words', 'Placeholder role'],
      font,
      where: 'hall',
      // Its scene has one node on each grapheme of the words (letter-rise, Pro).
      animation: 'letter-rise',
      shownAt: 0,
    });
    interface Probe {
      mount(name: string, layer: unknown, frozenAt: number): Promise<void>;
      geometry(name: string): string[];
      faceArrived(): Promise<void>;
      lookOf(style: string, font?: string): unknown;
    }
    const mount = (name: string) =>
      page.evaluate(
        async ([n, l]) => {
          const probe = globalThis as unknown as Probe;
          const { font, ...saved } = l;
          await probe.mount(n, { ...saved, look: probe.lookOf('band', font) }, 60_000);
        },
        [name, layer(STUDIO?.name ?? '')] as const,
      );
    const geometry = (name: string) =>
      page.evaluate((n) => (globalThis as unknown as Probe).geometry(n), name);
    await mount('before');
    const before = await geometry('before');
    expect(before.length, 'a node on each grapheme').toBeGreaterThan(20);
    release();
    await page.evaluate(() => (globalThis as unknown as Probe).faceArrived());
    const after = await geometry('before');
    // The same lower third drawn afresh now its face is here: where its nodes belong.
    await mount('fresh');
    const fresh = await geometry('fresh');
    expect(fresh, 'the case is real: the face moves the words').not.toEqual(before);
    expect(after, 'measured again at its face’s arrival').toEqual(fresh);
    expect(
      await page.evaluate(() => (globalThis as unknown as { fixtureErrors: string[] }).fixtureErrors),
    ).toEqual([]);
  } finally {
    await close();
  }
});

test('the view paints an overlay’s nodes back to rest when its phase changes (A188, finding 4)', async () => {
  const { page, close } = await openProbe(ENTRY);
  try {
    interface Probe {
      mount(name: string, layer: unknown, frozenAt: number): Promise<void>;
      paintOf(name: string, id: string): { transform: string; opacity: string; x: string | null } | null;
      standIn(): Promise<void>;
    }
    await page.evaluate(() => (globalThis as unknown as Probe).standIn());
    const layer = {
      id: 'placeholder',
      lines: ['Placeholder name', 'Placeholder role'],
      where: 'hall',
      animation: 'plate-shutter',
      shownAt: 0,
    };
    const showAt = (ms: number) =>
      page.evaluate(
        async ([l, t]) => {
          const probe = globalThis as unknown as Probe & { lookOf(style: string): unknown };
          await probe.mount('phases', { ...l, look: probe.lookOf('box') }, t);
          return probe.paintOf('phases', 'probe');
        },
        [layer, ms] as const,
      );
    // Coming in (its in is 400 ms): the in's paint.
    expect(await showAt(200)).toEqual({ transform: 'translate(30px, 0px)', opacity: '1', x: '5' });
    // Landed: the still gives opacity only, so the rest of its paint is its rest's, not what the in left.
    expect(await showAt(1000)).toEqual({ transform: '', opacity: '1', x: '0' });
    expect(
      await page.evaluate(() => (globalThis as unknown as { fixtureErrors: string[] }).fixtureErrors),
    ).toEqual([]);
  } finally {
    await close();
  }
});
