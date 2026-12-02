import { _electron, expect, test } from '@playwright/test';
import { buildSync } from 'esbuild';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/** A real font file, served under each face's own address so each is a face of its own that loads once. */
const FONT_FILE = join(
  process.cwd(),
  'node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff2',
);

/**
 * The faces the page has (as Drashti's own come, from @font-face rules: render/fonts.css, studio-fonts.css), none of
 * them drawn by anything until the test loads it. The box's own font is there twice, as a rule may name it: plainly,
 * and quoted in another case (a family's name is matched whatever its case).
 */
const FACES = `
@font-face{font-family:"Placeholder Studio Face";src:url(/face/studio-1.woff2) format("woff2")}
@font-face{font-family:"Placeholder Other Studio Face";src:url(/face/studio-2.woff2) format("woff2")}
@font-face{font-family:"Placeholder Third Studio Face";src:url(/face/studio-3.woff2) format("woff2")}
@font-face{font-family:"Noto Sans";src:url(/face/noto-sans.woff2) format("woff2")}
@font-face{font-family:Placeholder Arriving Face;src:url(/face/own-1.woff2) format("woff2")}
@font-face{font-family:"placeholder arriving face";font-weight:700;src:url(/face/own-2.woff2) format("woff2")}`;

/*
 * A thumbnail's text box (measured for its overset mark, render/SlideView.tsx useShrinkToFit) draws and measures its
 * words again when a font they are drawn in arrives, and for no other (the owner's item 7, second track). The Lower
 * Thirds studio's 50 faces load one at a time once the operator window has drawn (render/studio-fonts.ts), and each
 * one's `loadingdone` drew and measured again every thumbnail's words in the window, none of them in a studio font.
 * In a real Chromium page (as text-measure-order.spec.ts): boxes in the bundled fonts, one in a studio-like font of
 * its own; each arrival is the browser's own, a face of the page's @font-face rules loaded and its `loadingdone` naming
 * it as the browser names it. (A face made in script from a quoted string, `new FontFace('"x"', …)`, is not one of
 * them: Drashti makes none, and the browser does not name it as a rule's family. The first run of this spec,
 * n-responsive2-1202-182514-47017, sent one as the box's own font and no box measured again; this one reports the
 * name the browser gives it.)
 */
test('a measured text box measures again when a font it is drawn in arrives, and only then', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-font-arrival-'));
  const bundle = join(dir, 'probe.js');
  const entry = `import React,{useRef} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {useShrinkToFit} from ${JSON.stringify(join(process.cwd(), 'src/renderer/src/render/SlideView.tsx'))};
import {MeasureContext} from ${JSON.stringify(join(process.cwd(), 'src/renderer/src/render/measure.tsx'))};
const getHeight=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'offsetHeight').get;
const reads=new Map();
Object.defineProperty(HTMLElement.prototype,'offsetHeight',{configurable:true,get(){const id=this.dataset.measureWords;if(id)reads.set(id,(reads.get(id)??0)+1);return getHeight.call(this)}});
const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
const BOXES=[...Array.from({length:12},(_,i)=>({id:'placeholder-bundled-'+i,font:null})),{id:'placeholder-own-font',font:'Placeholder Arriving Face'}];
let root,host;
globalThis.mountBoxes=async()=>{
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
 function Box({id,font}){const box=useRef(null),words=useRef(null);
  useShrinkToFit(box,words,{id,kind:'text',lang:'en',text:'Placeholder words',frame:{x:0,y:0,width:160,height:40},style:{fontFamily:font,fontSize:24,fontWeight:400,color:'#fff',align:'left',verticalAlign:'top',lineHeight:1.1,shadow:false,shrinkToFit:true}});
  return <div ref={box} style={{width:160,height:40,overflow:'hidden'}}><div ref={words} data-measure-words={id} style={{fontSize:'calc(24px * var(--fit, 1))',lineHeight:1.1}}>Placeholder words</div></div>}
 flushSync(()=>root.render(<MeasureContext.Provider value={()=>{}}>{BOXES.map(b=><Box key={b.id} {...b}/>)}</MeasureContext.Provider>));
 await settle();
};
/** These fonts (CSS font values, loaded together) arrive as the browser brings them: the boxes measured again, and
 * the faces its loadingdone named, as it named them. */
globalThis.loadFaces=async(fonts)=>{
 reads.clear();
 const done=new Promise(resolve=>document.fonts.addEventListener('loadingdone',e=>resolve([...e.fontfaces].map(f=>f.family)),{once:true}));
 await Promise.all(fonts.map(f=>document.fonts.load(f)));
 const named=await done;
 await document.fonts.ready;
 await settle();
 return {measured:[...reads.keys()].sort(),named};
};
/** An arrival sent as a test sends one, naming no face: a plain Event (null), or one naming none ([]). */
globalThis.sendArrival=async(faces)=>{
 reads.clear();
 document.fonts.dispatchEvent(faces===null?new Event('loadingdone'):new FontFaceSetLoadEvent('loadingdone',{fontfaces:faces}));
 await settle();
 return [...reads.keys()].sort();
};
/** How the browser names a face made in script from these strings (reported, not loaded). */
globalThis.namedAs=(families)=>families.map(f=>new FontFace(f,'url(/face/never-loaded.woff2)').family);
globalThis.unmountBoxes=()=>{root.unmount();host.remove()};`;
  buildSync({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'tsx' },
    outfile: bundle,
    bundle: true,
    platform: 'browser',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  });
  const bootstrap = join(dir, 'main.cjs');
  writeFileSync(
    bootstrap,
    `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(join(dir, 'profile'))});if(process.platform==='darwin')app.setActivationPolicy('accessory');app.focus=()=>{};app.whenReady().then(()=>{const w=new BrowserWindow({width:800,height:600,show:false,webPreferences:{backgroundThrottling:false}});w.setOpacity(0);w.setIgnoreMouseEvents(true);w.webContents.setAudioMuted(true);w.showInactive();w.loadURL(process.env.FONT_ARRIVAL_URL);});`,
  );
  const server = createServer((request, response) => {
    if (request.url === '/probe.js') {
      response.setHeader('Content-Type', 'text/javascript');
      response.end(readFileSync(bundle));
    } else if (request.url?.startsWith('/face/')) {
      response.setHeader('Content-Type', 'font/woff2');
      response.end(readFileSync(FONT_FILE));
    } else {
      response.setHeader('Content-Type', 'text/html');
      response.end(
        `<!doctype html><title>Placeholder font arrival</title><style>${FACES}</style><body><script>globalThis.fixtureErrors=[];addEventListener("error",e=>fixtureErrors.push(e.message));</script><script src="/probe.js"></script>`,
      );
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No private font fixture listener');
  const env: Record<string, string> = { FONT_ARRIVAL_URL: `http://127.0.0.1:${String(address.port)}/` };
  for (const [key, value] of Object.entries(process.env))
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  const app = await _electron.launch({ args: [bootstrap], env });
  try {
    const page = await app.firstWindow();
    page.on('pageerror', (error) => console.log('Font fixture error:', error.message));
    await page.waitForLoadState('load');
    await expect
      .poll(() => page.evaluate(() => typeof (globalThis as unknown as { loadFaces?: unknown }).loadFaces))
      .toBe('function');
    await page.evaluate(() => (globalThis as unknown as { mountBoxes(): Promise<void> }).mountBoxes());
    interface Arrived {
      measured: string[];
      named: string[];
    }
    const named: Record<string, string[]> = {};
    const arrive = async (fonts: string[]) => {
      const arrived = await page.evaluate(
        (f) => (globalThis as unknown as { loadFaces(f: string[]): Promise<Arrived> }).loadFaces(f),
        fonts,
      );
      named[fonts.join(' + ')] = arrived.named;
      return arrived.measured;
    };
    const send = (faces: [] | null) =>
      page.evaluate(
        (f) => (globalThis as unknown as { sendArrival(f: [] | null): Promise<string[]> }).sendArrival(f),
        faces,
      );
    const bundled = Array.from({ length: 12 }, (_, i) => `placeholder-bundled-${String(i)}`).sort();
    // A face none of them is drawn in (a studio face): nothing measured again.
    expect(await arrive(['24px "Placeholder Studio Face"'])).toEqual([]);
    expect(
      await arrive(['24px "Placeholder Other Studio Face"', '24px "Placeholder Third Studio Face"']),
    ).toEqual([]);
    // The bundled Noto Sans: every box, as every box's list ends in the bundled fonts (fontFamilyFor).
    const all = [...bundled, 'placeholder-own-font'].sort();
    expect(await arrive(['24px "Noto Sans"'])).toEqual(all);
    // The box's own font ("Placeholder Arriving Face"): that box, its rule naming it plainly, or quoted in lower case.
    expect(await arrive(['24px "Placeholder Arriving Face"'])).toEqual(['placeholder-own-font']);
    expect(await arrive(['700 24px "placeholder arriving face"'])).toEqual(['placeholder-own-font']);
    // An arrival naming no face could be any: every box measured again, as before.
    expect(await send(null)).toEqual(all);
    expect(await send([])).toEqual(all);
    // For the report: the faces each arrival named, as the browser names them, and how it names a face made in
    // script from a quoted string (the first run's).
    const scriptMade = await page.evaluate(() =>
      (globalThis as unknown as { namedAs(f: string[]): string[] }).namedAs([
        'Placeholder Arriving Face',
        '"placeholder arriving face"',
      ]),
    );
    test.info().annotations.push({ type: 'faces named', description: JSON.stringify({ named, scriptMade }) });
    await page.evaluate(() => {
      (globalThis as unknown as { unmountBoxes(): void }).unmountBoxes();
    });
    expect(
      await page.evaluate(() => (globalThis as unknown as { fixtureErrors: string[] }).fixtureErrors),
    ).toEqual([]);
  } finally {
    await app.close();
    server.close();
  }
});
