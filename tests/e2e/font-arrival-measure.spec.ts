import { _electron, expect, type Page, test } from '@playwright/test';
import { build, type Plugin } from 'esbuild';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { LOWER_THIRD_FONT_CHOICES } from '../../src/shared/lower-third-fonts';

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

/**
 * Vite's `?url` imports as Vite gives them: the file's address as a string, the file itself never read or run. The
 * renderer's own modules have them (lower thirds Max's films, render/max-light.ts, reached from AudienceBox.tsx), and
 * esbuild alone has no loader for a .webm. A file that is not there fails the bundle, as it fails Vite's.
 */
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

/**
 * A real Chromium page (in Electron, as Drashti's windows are) running `entry` (bundled from the app's own source),
 * with the font faces `faces` declares, from a private listener; ready once the entry has said so (probeReady).
 */
async function openProbe(
  entry: string,
  faces: string,
  name: string,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const dir = mkdtempSync(join(tmpdir(), `drashti-${name}-`));
  const bundle = join(dir, 'probe.js');
  // Asynchronous: esbuild takes plugins only there.
  await build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'tsx' },
    outfile: bundle,
    bundle: true,
    platform: 'browser',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [viteUrlImports],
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
        `<!doctype html><title>Placeholder font arrival</title><style>${faces}</style><body><script>globalThis.fixtureErrors=[];addEventListener("error",e=>fixtureErrors.push(e.message));</script><script src="/probe.js"></script>`,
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
  const close = async () => {
    await app.close();
    server.close();
  };
  try {
    const page = await app.firstWindow();
    page.on('pageerror', (error) => console.log('Font fixture error:', error.message));
    await page.waitForLoadState('load');
    await expect
      .poll(() =>
        page.evaluate(() => (globalThis as unknown as { probeReady?: boolean }).probeReady === true),
      )
      .toBe(true);
    return { page, close };
  } catch (error) {
    await close();
    throw error;
  }
}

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
globalThis.unmountBoxes=()=>{root.unmount();host.remove()};
globalThis.probeReady=true;`;
  const { page, close } = await openProbe(entry, FACES, 'font-arrival');
  try {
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
    await close();
  }
});

/** Three of the Lower Thirds studio's own families, as render/studio-fonts.css names them. */
const [STUDIO_A = '', STUDIO_B = '', STUDIO_C = ''] = LOWER_THIRD_FONT_CHOICES.filter(
  (choice) => choice.bundled === 'studio',
).flatMap((choice) => choice.families);

/**
 * The second page's faces: three of the studio's own families, a family no drawing is in, the bundled Noto Sans
 * Devanagari and a deck box's own font. The last two cover Devanagari only (unicode-range), so nothing drawn here in
 * Latin letters, nor a deck box's heights measured on a canvas, loads them before the test does.
 */
const SURFACE_FACES = `
@font-face{font-family:"${STUDIO_A}";src:url(/face/studio-a.woff2) format("woff2")}
@font-face{font-family:"${STUDIO_B}";src:url(/face/studio-b.woff2) format("woff2")}
@font-face{font-family:"${STUDIO_C}";src:url(/face/studio-c.woff2) format("woff2")}
@font-face{font-family:"Placeholder Other Face";src:url(/face/other.woff2) format("woff2")}
@font-face{font-family:"Noto Sans Devanagari";unicode-range:U+0900-097F;src:url(/face/noto-devanagari.woff2) format("woff2")}
@font-face{font-family:"Placeholder Arriving Face";unicode-range:U+0900-097F;src:url(/face/own-deck.woff2) format("woff2")}`;

/*
 * R03 (alpha.27): every other drawing that measured or worked its words out again at each font's arrival, and so at
 * each of the studio's faces in every window. A deck's own box (first-line-shift.ts useDeckWordsShift) only at a face
 * of one of its own fonts; words drawn only in Drashti's own fonts (a stage screen's "no audience" line, AudienceBox;
 * a stage message's fit; the status bar's room for its words) at every face but the studio's alone, so a face of any
 * other family still counts for them. Each drawing's work is counted: a deck box's renders, the others' layout reads.
 * (The captions' fit takes the same arrivals as the "no audience" line, by the same filter; a stage layout's box takes
 * them too, and a box showing a slide's words the studio's faces of that slide's fonts as well: font-arrivals.test.ts.
 * Their screens are the measuring walk's, refits-measure.spec.ts.)
 */
test('the deck boxes, the stage’s and the status bar’s fitted words measure again only at fonts they are drawn in', async () => {
  const at = (file: string) => JSON.stringify(join(process.cwd(), 'src/renderer/src', file));
  const entry = `import React,{useRef} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {useDeckWordsShift} from ${at('render/first-line-shift.ts')};
import {PictureBoxLine} from ${at('render/AudienceBox.tsx')};
import {useStageMessageFit,wordsPast,atMessageFit} from ${at('render/stage-message-fit.ts')};
import {useStatusPriority} from ${at('operator/status-priority.ts')};
import {fontFamilyFor} from ${at('render/fonts.ts')};
const work=new Map();
const count=id=>{if(id)work.set(id,(work.get(id)??0)+1)};
const probeOf=node=>{const el=node instanceof Element?node:node?.parentElement;return el?.closest?.('[data-probe]')?.dataset.probe};
for(const [proto,name] of [[HTMLElement.prototype,'offsetHeight'],[HTMLElement.prototype,'offsetWidth'],[Element.prototype,'scrollWidth'],[Element.prototype,'scrollHeight'],[Element.prototype,'clientWidth'],[Element.prototype,'clientHeight']]){
 const read=Object.getOwnPropertyDescriptor(proto,name).get;
 Object.defineProperty(proto,name,{configurable:true,get(){count(probeOf(this));return read.call(this)}});
}
const rangeRect=Range.prototype.getBoundingClientRect;
Range.prototype.getBoundingClientRect=function(){count(probeOf(this.startContainer));return rangeRect.call(this)};
const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
const deck=(id,font)=>({id,kind:'text',lang:'en',text:'Placeholder line one\\nPlaceholder line two',frame:{x:0,y:0,width:400,height:120},sourceShapeId:'7',
 runs:[{text:'Placeholder line one\\n',size:24,paragraph:{align:'left'}},{text:'Placeholder line two',size:24,paragraph:{align:'left'}}],
 style:{fontFamily:font,fontSize:24,fontWeight:400,color:'#fff',align:'left',verticalAlign:'top',lineHeight:1.2,shadow:false}});
const DECKS=[deck('deck-bundled',null),deck('deck-own-font','Placeholder Arriving Face')];
function DeckBox({el}){count(el.id);useDeckWordsShift(el);return <div/>}
const over=place=>wordsPast(place,place.firstElementChild);
function Message(){const place=useRef(null);useStageMessageFit(place,over,'Placeholder stage message');
 return <div data-probe="stage-message" ref={place} style={{width:300,height:60,overflow:'hidden',fontFamily:fontFamilyFor(null,null)}}><div style={{fontSize:atMessageFit('32px')}}>Placeholder stage message</div></div>}
function Status(){const {slotRef,wordsRef}=useStatusPriority('Placeholder status words');
 return <div data-probe="status" ref={slotRef} style={{width:300,display:'flex',columnGap:4,fontFamily:"'Noto Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari', system-ui, sans-serif"}}><span ref={wordsRef}>Placeholder status words</span></div>}
let root,host;
globalThis.mountSurfaces=async()=>{
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
 flushSync(()=>root.render(<>
  {DECKS.map(el=><DeckBox key={el.id} el={el}/>)}
  <Message/>
  <Status/>
  <div data-probe="no-audience-line" style={{position:'relative',width:400,height:200}}><PictureBoxLine box={{width:400,height:200}} words="Placeholder no audience words" testId="placeholder-no-audience"/></div>
 </>));
 await settle();
};
/** These families' faces arrive together, as the browser brings them: what measured or drew again. */
globalThis.loadFaces=async(families)=>{
 await document.fonts.ready;
 await settle();
 work.clear();
 const done=new Promise(resolve=>document.fonts.addEventListener('loadingdone',()=>resolve(),{once:true}));
 await Promise.all(families.map(f=>document.fonts.load('24px "'+f+'"','\\u0915')));
 await done;
 await document.fonts.ready;
 await settle();
 return [...work.keys()].sort();
};
globalThis.sendArrival=async(faces)=>{
 work.clear();
 document.fonts.dispatchEvent(faces===null?new Event('loadingdone'):new FontFaceSetLoadEvent('loadingdone',{fontfaces:faces}));
 await settle();
 return [...work.keys()].sort();
};
globalThis.unmountSurfaces=()=>{root.unmount();host.remove()};
globalThis.probeReady=true;`;
  expect(STUDIO_A).not.toBe('');
  expect(STUDIO_C).not.toBe('');
  const { page, close } = await openProbe(entry, SURFACE_FACES, 'font-arrival-surfaces');
  try {
    await page.evaluate(() => (globalThis as unknown as { mountSurfaces(): Promise<void> }).mountSurfaces());
    const arrive = (families: string[]) =>
      page.evaluate(
        (f) => (globalThis as unknown as { loadFaces(f: string[]): Promise<string[]> }).loadFaces(f),
        families,
      );
    const send = (faces: [] | null) =>
      page.evaluate(
        (f) => (globalThis as unknown as { sendArrival(f: [] | null): Promise<string[]> }).sendArrival(f),
        faces,
      );
    const ownFontsOnly = ['no-audience-line', 'stage-message', 'status'];
    const all = ['deck-bundled', 'deck-own-font', ...ownFontsOnly].sort();
    // The studio's own faces, one and then two together: nothing measured or drawn again.
    expect(await arrive([STUDIO_A])).toEqual([]);
    expect(await arrive([STUDIO_B, STUDIO_C])).toEqual([]);
    // A face of a family nothing here is drawn in, not the studio's: the words in Drashti's own fonts take it (any face
    // but the studio's counts for them); the deck boxes, whose fonts are known, do not.
    expect(await arrive(['Placeholder Other Face'])).toEqual(ownFontsOnly);
    // A bundled Noto face: all of them.
    expect(await arrive(['Noto Sans Devanagari'])).toEqual(all);
    // A deck box's own font: that box, and the words in Drashti's own fonts (not a studio face).
    expect(await arrive(['Placeholder Arriving Face'])).toEqual(['deck-own-font', ...ownFontsOnly].sort());
    // An arrival naming no face could be any: all of them, as before.
    expect(await send(null)).toEqual(all);
    expect(await send([])).toEqual(all);
    await page.evaluate(() => {
      (globalThis as unknown as { unmountSurfaces(): void }).unmountSurfaces();
    });
    expect(
      await page.evaluate(() => (globalThis as unknown as { fixtureErrors: string[] }).fixtureErrors),
    ).toEqual([]);
  } finally {
    await close();
  }
});
