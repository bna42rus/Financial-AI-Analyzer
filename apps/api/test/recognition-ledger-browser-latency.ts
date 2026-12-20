import type {Page} from '@playwright/test';
import {isDeliveredRecognitionHttpStages} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {localRecognitionRouteTrace} from './recognition-local-route-evidence.ts';

type BrowserProbe=Readonly<{question:string;amount:string;table?:string}>;
type BrowserMonitor={submittedAt:Map<string,number>;completedAt:WeakMap<Element,number>};
const fail=(why:string):never=>{throw Error('LEDGER_XV_BROWSER_LATENCY_'+why);};
const ms=(n:number)=>Math.round(n*10)/10;
export const warmLedgerSamples=5;

/** Test-only document instrumentation. No fetch/Response override and no
 * layout/polling while the page is rendering: mark insertion of the actual
 * completed answer once its case-specific text/table exists. This is a DOM
 * commit proxy, not a graphics frame, React CPU profiler or paint timing. */
export async function installLedgerBrowserMonitor(page:Page,probes:readonly BrowserProbe[]){
 await page.addInitScript((cases)=>{
  const monitor={submittedAt:new Map<string,number>(),completedAt:new WeakMap<Element,number>()};
  Object.defineProperty(window,'cashneuroLedgerBrowserMonitor',{value:monitor});
  performance.setResourceTimingBufferSize(1500);
  document.addEventListener('submit',e=>{
   const q=(e.target as HTMLFormElement)?.querySelector('textarea')?.value;
   if(q&&cases.some(c=>c.question===q))monitor.submittedAt.set(q,performance.now());
  },true);
  new MutationObserver(()=>{
   const article=document.querySelector('[role="log"] > article:last-child:not([data-pending-question])');
   if(!article||monitor.completedAt.has(article))return;
   const q=article.firstElementChild?.querySelector('p')?.textContent;
   const c=cases.find(x=>x.question===q);
   if(!c||!article.lastElementChild?.textContent?.replace(/\s+/gu,' ').includes(c.amount)||
      c.table&&article.querySelector('table > caption')?.textContent!==c.table)return;
   monitor.completedAt.set(article,performance.now());
  }).observe(document,{subtree:true,childList:true,characterData:true});
 },probes);
}

/** Resource Timing remains available across the two loopback origins at the
 * start/responseEnd boundary. No raw resources, identifiers, turns or DB
 * activity leave this helper. Cross-origin detailed TTFB is not asserted. */
export async function observeLedgerBrowserLatency(page:Page,origin:string,path:string,question:string,kind:'submit'|'reload'){
 // A response can reach the driver before React commits it (especially on
 // navigation). Wait only for the already timestamped event, not to take it.
 await page.waitForFunction(q=>{
  const m=(window as Window&{cashneuroLedgerBrowserMonitor?:BrowserMonitor}).cashneuroLedgerBrowserMonitor;
  const article=document.querySelector('[role="log"] > article:last-child:not([data-pending-question])');
  return !!article&&article.firstElementChild?.querySelector('p')?.textContent===q&&m?.completedAt.has(article)===true;
 },question).catch(()=>fail(kind==='submit'?'SUBMIT_DOM_MARK':'RELOAD_DOM_MARK'));
 const raw=await page.evaluate(({origin,path,question,kind})=>{
  const m=(window as Window&{cashneuroLedgerBrowserMonitor?:BrowserMonitor}).cashneuroLedgerBrowserMonitor;
  const article=document.querySelector('[role="log"] > article:last-child:not([data-pending-question])');
  const started=kind==='reload'?0:m?.submittedAt.get(question);
  if(started===undefined||!article||article.firstElementChild?.querySelector('p')?.textContent!==question)return null;
  const shown=m?.completedAt.get(article);
  if(shown===undefined)return null;
  const steps=performance.getEntriesByType('resource').filter((e):e is PerformanceResourceTiming=>
   e.entryType==='resource'&&e.startTime>=started).flatMap(e=>{
    const u=new URL(e.name);return u.origin===origin?[{path:u.pathname,start:e.startTime,end:e.responseEnd}]:[];
   });
  const matching=steps.filter(e=>e.path===path&&e.end<=shown);
  return {started,shown,matching,additionalStateReads:kind==='submit'?steps.filter(e=>e.path==='/finance/analyzer-state').length:0};
 },{origin,path,question,kind});
 if(!raw)return fail(kind==='submit'?'SUBMIT_DOM_MARK':'RELOAD_DOM_MARK');
 if(!raw.matching.length||kind==='submit'&&raw.matching.length!==1)return fail(kind==='submit'?'SUBMIT_RESOURCE':'RELOAD_RESOURCE');
 // The first completed reload bringing the current answer is verified
 // independently on HTTP by the caller. Report the latest returned state
 // before commit if several calls ever precede the same current DOM.
 const transfer=raw.matching.reduce((a,b)=>a.end>b.end?a:b);
 if(!transfer.end||transfer.start<raw.started||transfer.end<transfer.start||raw.shown<transfer.end)return fail('BROWSER_CLOCK');
 return {untilApiStartMs:ms(transfer.start-raw.started),apiTransferMs:ms(transfer.end-transfer.start),
  responseEndToDomCommitMs:ms(raw.shown-transfer.end),untilDomCommitMs:ms(raw.shown-raw.started),
  matchingResponsesBeforeDom:raw.matching.length,additionalStateReads:raw.additionalStateReads};
}

export function observedLedgerStageLatency(bundle:readonly RecognitionHttpStageObservation[]|undefined,
 requestId:string,planDigest:string,wireMs:number){
 if(!bundle||!isDeliveredRecognitionHttpStages(bundle)||bundle.some(k=>k.requestId!==requestId)||
    bundle.find(k=>k.stage==='compiled_plan')?.planDigest!==planDigest)return fail('MISSING_DELIVERED_PLAN');
 const trace=bundle.find(k=>k.stage==='coordinator_trace')?.trace;
 if(!trace||trace.classifiedBranches!==1||trace.stages.at(-1)?.stage!=='committed')return fail('MISSING_COORDINATOR_COMMIT');
 // Browser timings are sampled to the browser's precision; 1 ms is allowed
 // solely for comparing this independent coarse clock to the Node clock.
 const proof=localRecognitionRouteTrace({requestId,timing:trace,durationMs:wireMs+1,observedCallReceipts:0,observedReservations:0});
 const committed=trace.stages.at(-1)!.elapsedMs,executed=trace.stages.find(s=>s.stage==='plan_executed')?.elapsedMs;
 if(!proof||executed===undefined)return fail('UNJOINED_STAGE_CLOCKS');
 return {coordinatorClaimToCommitMs:ms(committed),extractMs:ms(proof.phaseMs.extract),compileMs:ms(proof.phaseMs.compile),
  executeMs:ms(proof.phaseMs.execute),afterExecutionToCommitMs:ms(committed-executed),
  orderedStages:trace.stages.map(k=>k.stage),observedPlanInvocations:1,providerDispatchStages:0};
}

export function browserLatencyRange(values:readonly number[]){
 if(values.length!==warmLedgerSamples||values.some(v=>!Number.isFinite(v)||v<0))return fail('UNEXPECTED_SAMPLE');
 const [min,...rest]=[...values].sort((a,b)=>a-b);
 return {sampleCount:values.length,minMs:min!,medianMs:rest[1]!,maxMs:rest.at(-1)!};
}
