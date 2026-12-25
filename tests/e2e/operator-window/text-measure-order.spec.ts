import { _electron, expect, test } from '@playwright/test';
import { buildSync } from 'esbuild';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/* The profiled hot path: passive overset metadata must not force synchronous layout for every show revision.
 * Shrink-to-fit and a real editor/thumbnail measurement still have to finish before the box is first drawn: every box
 * of a commit is measured together right after it (Session 57, MS-1), so a slide of many boxes takes a few layouts.
 */
test('passive text measurement leaves the commit free, while fit and editor reports stay immediate', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-text-measure-'));
  const bundle = join(dir, 'probe.js');
  const entry = `import React,{useRef,useLayoutEffect} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {useShrinkToFit} from ${JSON.stringify(join(process.cwd(), 'src/renderer/src/render/slide/SlideView.tsx'))};
import {MeasureContext} from ${JSON.stringify(join(process.cwd(), 'src/renderer/src/render/letters/measure.tsx'))};
import {reportFitFailuresTo} from ${JSON.stringify(join(process.cwd(), 'src/renderer/src/render/letters/shrink-to-fit.ts'))};
import {StageView} from ${JSON.stringify(join(process.cwd(), 'src/renderer/src/render/stage-screen/StageView.tsx'))};
import {holdClock} from ${JSON.stringify(join(process.cwd(), 'src/renderer/src/render/timer/clock.ts'))};
import {initialEngineState} from ${JSON.stringify(join(process.cwd(), 'src/shared/engine/state.ts'))};
const getHeight=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'offsetHeight').get;
let reads=0;
Object.defineProperty(HTMLElement.prototype,'offsetHeight',{configurable:true,get(){if(this.dataset.measureWords==='yes'||this.parentElement?.dataset.testid==='stage-next'||this.parentElement?.dataset.testid==='stage-current')reads++;return getHeight.call(this)}});
const NativeResizeObserver = globalThis.ResizeObserver;
let stageBoxesObserved = 0;
let stageWordsObserved = 0;
const stageBox = (id) => id === 'stage-current' || id === 'stage-next';
globalThis.ResizeObserver = class extends NativeResizeObserver {
 observe(target, options) {
  if (stageBox(target.dataset?.testid)) stageBoxesObserved++;
  if (stageBox(target.parentElement?.dataset.testid)) stageWordsObserved++;
  super.observe(target, options);
 }
};
const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
globalThis.runTextMeasure=async(on,reporting)=>{
 reads=0;let calls=0,snapshot,fail;const host=document.createElement('div');document.body.append(host);const root=createRoot(host,{onUncaughtError:e=>fail(e)});
 const done=new Promise((resolve,reject)=>{fail=reject;
  function Probe(){const box=useRef(null),words=useRef(null);useShrinkToFit(box,words,{id:'placeholder-text',style:{shrinkToFit:on}});
   // After the commit, in its own task: the batch's microtask was queued first, by useShrinkToFit's layout effect.
   useLayoutEffect(()=>{snapshot={readsAtCommit:reads,reportsAtCommit:calls};queueMicrotask(()=>{snapshot.fitInTask=box.current.getAttribute('data-fit');snapshot.reportsInTask=calls});requestAnimationFrame(()=>{snapshot.readsBeforeFrame=reads;snapshot.reportsBeforeFrame=calls;snapshot.fitBeforeFrame=box.current.getAttribute('data-fit');resolve()})});
   return <div ref={box} data-measure-box="yes" style={{width:160,height:16,overflow:'hidden'}}><div ref={words} data-measure-words="yes" style={{fontSize:'calc(24px * var(--fit, 1))',lineHeight:1.1}}>Placeholder words for a narrow box. Placeholder words for a narrow box.</div></div>
  }
  root.render(reporting?<MeasureContext.Provider value={()=>{calls++}}><Probe/></MeasureContext.Provider>:<Probe/>);
 });
 await done;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const box=host.querySelector('[data-measure-box]');const result={...snapshot,readsAfterPaint:reads,over:box.hasAttribute('data-overset'),fit:box.getAttribute('data-fit')};root.unmount();host.remove();return result;
};
globalThis.runTextBatch=async(count,together)=>{
 const reports=new Map(),hosts=[],roots=[],results=[];
 const report=(id,measured)=>{reports.set(id,measured)};
 function Box({i}){const box=useRef(null),words=useRef(null);useShrinkToFit(box,words,{id:'placeholder-batch-'+i,style:{shrinkToFit:true}});
  return <div ref={box} data-batch-box={i} style={{width:150+(i%4)*20,height:40,overflow:'hidden'}}><div ref={words} style={{fontSize:'calc(24px * var(--fit, 1))',lineHeight:1.1}}>{'Placeholder words for a narrow box. '.repeat(2+(i%7))}</div></div>
 }
 const mount=(children)=>{const host=document.createElement('div');document.body.append(host);hosts.push(host);const root=createRoot(host);roots.push(root);flushSync(()=>root.render(<MeasureContext.Provider value={report}>{children}</MeasureContext.Provider>))};
 const read=(i)=>{const b=document.querySelector('[data-batch-box="'+i+'"]');const r=reports.get('placeholder-batch-'+i);return {fit:b.style.getPropertyValue('--fit'),dataFit:b.getAttribute('data-fit'),over:b.hasAttribute('data-overset'),reported:r?r.fit+' '+r.over:null}};
 if(together){
  mount(Array.from({length:count},(_,i)=><Box key={i} i={i}/>));
  await new Promise(r=>requestAnimationFrame(r));
  for(let i=0;i<count;i++)results.push(read(i));
 }else{
  for(let i=0;i<count;i++){mount(<Box i={i}/>);await Promise.resolve();results.push(read(i))}
 }
 for(const root of roots)root.unmount();for(const host of hosts)host.remove();
 return results;
};
globalThis.runFailingReports=async()=>{
 const reported=[],uncaughtBefore=fixtureErrors.length,host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 reportFitFailuresTo(e=>{reported.push(e.message)});
 const report=(id,measured)=>{if(measured)throw new Error('Placeholder report failure for '+id)};
 function Box({i}){const box=useRef(null),words=useRef(null);useShrinkToFit(box,words,{id:'placeholder-failing-'+i,style:{shrinkToFit:true}});
  return <div ref={box} data-failing-box={i} style={{width:150,height:40,overflow:'hidden'}}><div ref={words} style={{fontSize:'calc(24px * var(--fit, 1))',lineHeight:1.1}}>{'Placeholder words for a narrow box. '.repeat(3)}</div></div>
 }
 flushSync(()=>root.render(<MeasureContext.Provider value={report}><Box i={0}/><Box i={1}/></MeasureContext.Provider>));
 await settle();
 const fits=[0,1].map(i=>host.querySelector('[data-failing-box="'+i+'"]').getAttribute('data-fit'));
 const result={reported,fits,uncaught:fixtureErrors.slice(uncaughtBefore)};
 root.unmount();host.remove();return result;
};
globalThis.runStageMeasure=async(long)=>{
 reads=0;let snapshot,fail;const host=document.createElement('div');document.body.append(host);const root=createRoot(host,{onUncaughtError:e=>fail(e)});
 stageBoxesObserved = 0;
 stageWordsObserved = 0;
 const start = Date.UTC(2026, 0, 1, 12);
 holdClock(start);
 const slide={id:'placeholder-stage',width:1920,height:1080,background:null,elements:[{id:'placeholder-words',kind:'text',lang:'en',text:long?'Placeholder river lantern line\\n'.repeat(24):'Placeholder',frame:{x:0,y:0,width:1920,height:1080},opacity:1,rotation:0,style:{fontFamily:null,fontSize:80,fontWeight:400,lineHeight:1.35,color:'#ffffff',align:'center',verticalAlign:'center'}}]};
 const state={...initialEngineState(),next:{kind:'slide',slide}};
 let renderStage;
 await new Promise((resolve,reject)=>{fail=reject;
  function Probe({nextState}){useLayoutEffect(()=>{snapshot={readsAtCommit:reads};resolve()});return <StageView state={nextState}/>}
  renderStage = (nextState) => root.render(<Probe nextState={nextState}/>);
  renderStage(state);
 });
 await settle();
 const mountObservations = stageBoxesObserved;
 const clock = host.querySelector('[data-testid="stage-clock"]');
 const clocks = new Set([clock.textContent]);
 for (let minute = 1; minute <= 5; minute++) {
  flushSync(() => holdClock(start + minute * 60_000));
  clocks.add(clock.textContent);
 }
 await settle();
 const box=host.querySelector('[data-testid="stage-next"]'),words=box.firstElementChild;
 const result = {
  ...snapshot, readsAfterPaint:reads, fit:box.getAttribute('data-stage-fit'),
  over:getHeight.call(words)>box.clientHeight+0.5,
  mountObservations, redrawObservations: stageBoxesObserved - mountObservations, clockTexts: clocks.size,
  fontRefreshes: 0, grewBack: false, observationsAfterChanges: stageBoxesObserved,
 };
 if (long) {
  const beforeFont = stageWordsObserved;
  document.fonts.dispatchEvent(new Event('loadingdone'));
  await settle();
  result.fontRefreshes = stageWordsObserved - beforeFont;
  const shorter = {...slide, elements: [{...slide.elements[0], text: 'Shorter placeholder'}]};
  flushSync(() => renderStage({...state, next: {kind: 'slide', slide: shorter}}));
  await settle();
  result.grewBack = box.textContent === 'Shorter placeholder' && !box.hasAttribute('data-stage-fit');
  result.observationsAfterChanges = stageBoxesObserved;
 }
 root.unmount();host.remove();holdClock(null);return result;
};`;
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
    `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(join(dir, 'profile'))});if(process.platform==='darwin')app.setActivationPolicy('accessory');app.focus=()=>{};app.whenReady().then(()=>{const w=new BrowserWindow({width:1280,height:720,show:false,webPreferences:{backgroundThrottling:false}});w.setOpacity(0);w.setIgnoreMouseEvents(true);w.webContents.setAudioMuted(true);w.showInactive();w.loadURL(process.env.TEXT_MEASURE_URL);});`,
  );
  const server = createServer((request, response) => {
    if (request.url === '/probe.js') {
      response.setHeader('Content-Type', 'text/javascript');
      response.end(readFileSync(bundle));
    } else {
      response.setHeader('Content-Type', 'text/html');
      response.end(
        '<!doctype html><title>Placeholder text measure</title><body><script>globalThis.fixtureErrors=[];addEventListener("error",e=>fixtureErrors.push(e.message));</script><script src="/probe.js"></script>',
      );
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No private text fixture listener');
  const env: Record<string, string> = { TEXT_MEASURE_URL: `http://127.0.0.1:${String(address.port)}/` };
  for (const [key, value] of Object.entries(process.env))
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  const app = await _electron.launch({ args: [bootstrap], env });
  try {
    const page = await app.firstWindow();
    page.on('pageerror', (error) => console.log('Text fixture error:', error.message));
    await page.waitForLoadState('load');
    expect(
      await page.evaluate(() => (globalThis as unknown as { fixtureErrors: string[] }).fixtureErrors),
    ).toEqual([]);
    await expect
      .poll(() =>
        page.evaluate(() => typeof (globalThis as unknown as { runTextMeasure?: unknown }).runTextMeasure),
      )
      .toBe('function');
    const run = (on: boolean, reporting: boolean) =>
      page.evaluate(
        async ({ on, reporting }) =>
          (
            globalThis as unknown as {
              runTextMeasure(
                on: boolean,
                reporting: boolean,
              ): Promise<{
                readsAtCommit: number;
                readsBeforeFrame: number;
                readsAfterPaint: number;
                reportsAtCommit: number;
                reportsBeforeFrame: number;
                over: boolean;
                fit: string | null;
                fitBeforeFrame: string | null;
                fitInTask: string | null;
                reportsInTask: number;
              }>;
            }
          ).runTextMeasure(on, reporting),
        { on, reporting },
      );
    const plain = await run(false, false);
    expect(plain.readsAtCommit).toBe(0);
    expect.soft(plain.readsAfterPaint, 'passive metadata must use sizes supplied by layout').toBe(0);
    expect(plain.over).toBe(true);
    expect(plain.fit).toBeNull();
    const fit = await run(true, false);
    expect(fit.readsBeforeFrame, 'shrink-to-fit finishes before the box is first drawn').toBeGreaterThan(0);
    expect(fit.fitBeforeFrame).toBe(fit.fit);
    // In the commit's own task, before any other task or frame (Session 58, MS-3): a batch moved to a later task or to a
    // passive effect would still usually land before the frame, but misses it for a commit made inside a frame.
    expect(fit.fitInTask, 'shrink-to-fit is measured in the commit’s own task').toBe(fit.fit);
    expect(fit.fit).not.toBeNull();
    expect(Number(fit.fit)).toBeGreaterThan(0);
    expect(Number(fit.fit)).toBeLessThan(1);
    expect(fit.over).toBe(false);
    const editor = await run(false, true);
    expect(editor.readsBeforeFrame).toBeGreaterThan(0);
    expect(editor.reportsBeforeFrame, 'the editor is told before the box is first drawn').toBeGreaterThan(0);
    expect(editor.reportsInTask, 'the editor is told in the commit’s own task').toBeGreaterThan(0);
    expect(editor.over).toBe(true);
    // A report that fails (a fault in whoever asked: the slide editor, a thumbnail) leaves every box fitted, and each
    // failure goes to the window's own report of render errors, never through as uncaught (Session 58, MS-2).
    const failing = await page.evaluate(() =>
      (
        globalThis as unknown as {
          runFailingReports(): Promise<{ reported: string[]; fits: (string | null)[]; uncaught: string[] }>;
        }
      ).runFailingReports(),
    );
    expect(failing.uncaught).toEqual([]);
    expect(failing.reported).toEqual([
      'Placeholder report failure for placeholder-failing-0',
      'Placeholder report failure for placeholder-failing-1',
    ]);
    expect(failing.fits.every((fit) => fit !== null && Number(fit) > 0 && Number(fit) < 1)).toBe(true);
    // A slide of many shrinking boxes (Session 57, MS-1): drawn in one commit, they are measured together in a few
    // of the browser's layouts, and each ends exactly where it ends measured alone (one box to a commit).
    const BOXES = 60;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const layouts = async () =>
      (await cdp.send('Performance.getMetrics')).metrics.find((metric) => metric.name === 'LayoutCount')
        ?.value ?? Number.NaN;
    const batch = (together: boolean) =>
      page.evaluate(
        async ({ count, together }) =>
          (
            globalThis as unknown as {
              runTextBatch(
                count: number,
                together: boolean,
              ): Promise<{ fit: string; dataFit: string | null; over: boolean; reported: string | null }[]>;
            }
          ).runTextBatch(count, together),
        { count: BOXES, together },
      );
    const atStart = await layouts();
    const together = await batch(true);
    const afterTogether = await layouts();
    const alone = await batch(false);
    const afterAlone = await layouts();
    await cdp.detach();
    const layoutsTogether = afterTogether - atStart;
    const layoutsAlone = afterAlone - afterTogether;
    console.log('Shrink-to-fit layouts:', { boxes: BOXES, together: layoutsTogether, alone: layoutsAlone });
    expect(together).toEqual(alone);
    expect(together.filter((box) => box.dataFit !== null && box.reported !== null)).toHaveLength(BOXES);
    expect(layoutsAlone).toBeGreaterThan(BOXES * 10);
    expect(layoutsTogether * 5, 'the boxes of one commit are laid out together').toBeLessThan(layoutsAlone);
    const stage = (long: boolean) =>
      page.evaluate(
        async (long) =>
          (
            globalThis as unknown as {
              runStageMeasure(long: boolean): Promise<{
                readsAtCommit: number;
                readsAfterPaint: number;
                fit: string | null;
                over: boolean;
                mountObservations: number;
                redrawObservations: number;
                clockTexts: number;
                fontRefreshes: number;
                grewBack: boolean;
                observationsAfterChanges: number;
              }>;
            }
          ).runStageMeasure(long),
        long,
      );
    const shortStage = await stage(false);
    expect.soft(shortStage.readsAtCommit, 'ordinary stage words must not force layout in the commit').toBe(0);
    expect.soft(shortStage.readsAfterPaint, 'ordinary stage words must use observed layout sizes').toBe(0);
    expect(shortStage.clockTexts).toBe(6);
    expect(shortStage.mountObservations).toBe(2);
    expect
      .soft(shortStage.redrawObservations, 'stage boxes keep their observers through clock redraws')
      .toBe(0);
    expect(shortStage.fit).toBeNull();
    expect(shortStage.over).toBe(false);
    const longStage = await stage(true);
    console.log('Stage fit measurements:', { short: shortStage, long: longStage });
    expect.soft(longStage.readsAtCommit, 'long stage words must wait for observed layout').toBe(0);
    expect.soft(longStage.redrawObservations, 'fitted stage boxes also keep their observers').toBe(0);
    expect(Number(longStage.fit)).toBeGreaterThan(0);
    expect(Number(longStage.fit)).toBeLessThan(1);
    expect(longStage.over).toBe(false);
    expect(longStage.fontRefreshes).toBe(1);
    expect(longStage.grewBack).toBe(true);
    expect(longStage.observationsAfterChanges).toBe(2);
  } finally {
    await app.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});
