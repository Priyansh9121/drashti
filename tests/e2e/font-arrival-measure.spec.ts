import { _electron, expect, test } from '@playwright/test';
import { buildSync } from 'esbuild';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/*
 * A thumbnail's text box (measured for its overset mark, render/SlideView.tsx useShrinkToFit) draws and measures its
 * words again when a font they are drawn in arrives, and for no other (the owner's item 7, second track). The Lower
 * Thirds studio's 50 faces load one at a time once the operator window has drawn (render/studio-fonts.ts), and each
 * one's `loadingdone` drew and measured again every thumbnail's words in the window, none of them in a studio font.
 * In a real Chromium page (as text-measure-order.spec.ts): boxes in the bundled fonts, one in a studio-like font of
 * its own; each arrival is sent as the browser sends it, a FontFaceSetLoadEvent naming the faces that came.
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
/** The boxes measured again after an arrival naming these faces (none: a plain Event, naming none). */
globalThis.arrive=async(families)=>{
 reads.clear();
 const event=families===null?new Event('loadingdone'):new FontFaceSetLoadEvent('loadingdone',{fontfaces:families.map(f=>new FontFace(f,'local(Arial)'))});
 document.fonts.dispatchEvent(event);
 await settle();
 return [...reads.keys()].sort();
};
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
    } else {
      response.setHeader('Content-Type', 'text/html');
      response.end(
        '<!doctype html><title>Placeholder font arrival</title><body><script>globalThis.fixtureErrors=[];addEventListener("error",e=>fixtureErrors.push(e.message));</script><script src="/probe.js"></script>',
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
      .poll(() => page.evaluate(() => typeof (globalThis as unknown as { arrive?: unknown }).arrive))
      .toBe('function');
    await page.evaluate(() => (globalThis as unknown as { mountBoxes(): Promise<void> }).mountBoxes());
    const arrive = (families: string[] | null) =>
      page.evaluate(
        (f) => (globalThis as unknown as { arrive(f: string[] | null): Promise<string[]> }).arrive(f),
        families,
      );
    const bundled = Array.from({ length: 12 }, (_, i) => `placeholder-bundled-${String(i)}`).sort();
    // A face none of them is drawn in (a studio face): nothing measured again.
    expect(await arrive(['Placeholder Studio Face'])).toEqual([]);
    expect(await arrive(['Placeholder Studio Face', 'Placeholder Other Studio Face'])).toEqual([]);
    // The bundled Noto Sans: every box, as every box's list ends in the bundled fonts (fontFamilyFor).
    const all = [...bundled, 'placeholder-own-font'].sort();
    expect(await arrive(['Noto Sans'])).toEqual(all);
    // The box's own font: that box, quoted or not, whatever its case.
    expect(await arrive(['Placeholder Arriving Face'])).toEqual(['placeholder-own-font']);
    expect(await arrive(['"placeholder arriving face"'])).toEqual(['placeholder-own-font']);
    // An arrival naming no face could be any: every box measured again, as before.
    expect(await arrive(null)).toEqual(all);
    expect(await arrive([])).toEqual(all);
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
