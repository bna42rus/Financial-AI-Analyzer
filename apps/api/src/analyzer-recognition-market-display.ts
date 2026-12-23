/** Frozen /11 specialized official-source reads. No network fallback: this local
 * read/display proof uses explicit captured synthetic public pages. It never
 * issues a rate reference, quotes a bank tariff or determines eligibility. */
import {isDeepStrictEqual as same} from 'node:util';
import {officialShape,officialQuestion,type OfficialRequest,type OfficialProfile} from './analyzer-recognition-official-intent.ts';
import {sourceEvidenceChronology,validSourceDay} from '../../../packages/analyzer/src/financial-sources.ts';
import {readAnalyzerFinancialSources,FinancialSourceError} from './financial-sources.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import type {RecognitionExecution,SealedRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
const modes=(recognitionWire.registry as unknown as {specializedModes:Record<string,{signature:unknown;legacyOwner:string;slots:Record<string,{required?:boolean;values?:readonly string[]}>}>}).specializedModes;
const time=(x:string)=>{try{return new Date(x).toISOString()===x;}catch{return false;}};
const sourceHosts=new Set(['www.cbr.ru','www.nalog.gov.ru','www.asv.org.ru','domrfbank.ru','www.rosvoenipoteka.ru','rosvoenipoteka.ru','xn--2030-43dmm7ajlhyqa8bq7n.xn--p1ai','government.ru','xn--h1alcedd.xn--d1aqf.xn--p1ai','xn--90aivcdt6dxbc.xn--p1ai']);
const safeUrl=(s:string)=>{try{const u=new URL(s);return u.protocol==='https:'&&sourceHosts.has(u.hostname)&&!u.username&&!u.password&&!u.port&&!u.hash&&u.href===s;}catch{return false;}};
export type MarketSnapshot=Readonly<{version:'synthetic-market-pages/1';at:string;digest:string}>;
const captures=new WeakMap<MarketSnapshot,typeof fetch>();
/** Marked synthetic by construction; request-supplied "facts", fetchers and
 * arbitrary destinations cannot be provided through this surface. Raw pages
 * are parsed afresh by the pre-existing verified native adapter. */
export type CapturedPage={url:string;body:string;soapRequest?:string};
export function replayRecognitionMarketPages(at:string,pages:readonly CapturedPage[]):MarketSnapshot{
 if(!time(at)||!pages.length||pages.length>12)throw new TypeError('MARKET_CAPTURE_INVALID');
 const rows=new Map<string,string>();let size=0;
 const manifest=pages.map(p=>{
  const soap=p.soapRequest;
  if(!safeUrl(p.url)||typeof p.body!=='string'||!p.body.length||p.body.length>250000||
   (soap!==undefined&&(typeof soap!=='string'||!soap.length||soap.length>2048||p.url!=='https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx')))
   throw new TypeError('MARKET_CAPTURE_INVALID');
  const k=soap===undefined?p.url:JSON.stringify(['POST',p.url,soap]);
  size+=Buffer.byteLength(p.body)+Buffer.byteLength(soap??'');
  if(rows.has(k)||size>1_000_000)throw new TypeError('MARKET_CAPTURE_INVALID');rows.set(k,p.body);
  return {url:p.url,body:recognitionDigest(p.body),...(soap===undefined?{}:{soap:recognitionDigest(soap)})};
 }).sort((a,b)=>a.url<b.url?-1:a.url>b.url?1:(a.soap??'').localeCompare(b.soap??''));
 // GET-only manifests and previous market/1 receipt namespaces stay unchanged.
 const c=Object.freeze({version:'synthetic-market-pages/1' as const,at,digest:recognitionDigest({at,manifest})});
 const local:typeof fetch=async(u,i)=>{const s=String(u),method=i?.method??'GET',hdr=new Headers(i?.headers);
  if(!safeUrl(s)||i?.redirect!=='error'||i?.credentials==='include'||hdr.has('cookie')||hdr.has('authorization'))throw new Error('MARKET_CAPTURE_PAGE_MISSING');
  const k=method==='GET'&&!i?.body?s:method==='POST'&&s==='https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx'&&
   typeof i?.body==='string'&&hdr.get('SOAPAction')==='"http://web.cbr.ru/KeyRateXML"'?JSON.stringify(['POST',s,i.body]):'';
  const b=rows.get(k);if(!b)throw new Error('MARKET_CAPTURE_PAGE_MISSING');
  return new Response(b,{status:200,headers:{'content-type':method==='POST'||s.includes('/XML_daily.asp?')?'text/xml; charset=utf-8':'text/html; charset=utf-8'}});
 };
 captures.set(c,local);return c;
}
export const isRecognitionMarketCapture=(c:MarketSnapshot)=>captures.has(c);
export function retireRecognitionMarketPages(c:MarketSnapshot){captures.delete(c);}
type Bound=Readonly<{source:RecognitionExtractionSource;node:VerifiedRecognitionNode;semantic:ReturnType<typeof decodeRecognitionSemantic>;request:OfficialRequest}>;
const bindings=new WeakSet<Bound>();
export function bindRecognitionMarketDisplay(source:RecognitionExtractionSource,id='market',profile:OfficialProfile='market/1'):Bound|null{
 if(!isIssuedRecognitionExtractionSource(source)||!/^[-a-zA-Z0-9_]{1,48}$/u.test(id))return null;
 const e=source.evidence;if(!e.text||e.text.length>384||e.syntax.length||e.lexical.some(x=>x.quoted||x.kind==='entity'))return null;
 // The old product guard also recognizes "show banks ...". Do not reinterpret a
 // request for an offer, a comparison or personal data as a public statistic.
 const request=officialQuestion(e.text,profile);if(!request)return null;
 const {signature:sig,parameters,adapter}=officialShape(request),mode=modes[request.kind];
 if(!mode||!same(mode.signature,sig)||mode.legacyOwner!==adapter||Object.keys(parameters).some(k=>
  !Object.hasOwn(mode.slots,k)||mode.slots[k]?.values&&!mode.slots[k]!.values!.includes(parameters[k]!))||
  Object.entries(mode.slots).some(([k,v])=>v.required&&!Object.hasOwn(parameters,k)))return null;
 const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...sig,parameters}]}));
 const node:VerifiedRecognitionNode=freezeRecognitionValue({id,visible:true,proof:'true',...sig,parameters,requestedOutputs:[recognitionResultKey]});
 const b=Object.freeze({source,node,semantic:freezeRecognitionValue(semantic),request:freezeRecognitionValue(request)});
 bindings.add(b);return b;
}
const isSource=(b:Bound)=>bindings.has(b)&&isIssuedRecognitionExtractionSource(b.source);
const execKey=(b:Bound)=>'exec:'+b.node.action+':'+b.node.subject+':'+b.node.operation;
const descriptor=(b:Bound,d:RecognitionExecution)=>d.key===execKey(b)&&d.owner===b.request.kind&&d.adapter===officialShape(b.request).adapter&&!d.internal&&
 same(d.signature,officialShape(b.request).signature)&&d.outputs.length===1&&d.outputs[0]?.key===recognitionResultKey&&d.outputs[0]?.reference===false;
export function verifyRecognitionMarketNode(b:Bound,node:VerifiedRecognitionNode,d:RecognitionExecution,frame:{requestId:string;sourceDigest:string;basisDigest:string}){
 const f=b.source.frame;return isSource(b)&&descriptor(b,d)&&same(node,b.node)&&frame.requestId===f.requestId&&frame.sourceDigest===f.sourceDigest&&frame.basisDigest===f.basisDigest;
}
type R=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Ports=Pick<RecognitionPlanPorts,'invoke'|'verifyResult'|'verifyOutput'|'verifyIndependentOutput'>;
export function recognitionMarketDisplayPorts(b:Bound,c:MarketSnapshot,day:string):Ports{
 const key=execKey(b);
 const observed=new WeakMap<SealedRecognitionPlan,R>();
 const live=(p:SealedRecognitionPlan)=>isSource(b)&&captures.has(c)&&validSourceDay(day)&&c.at.slice(0,10)===day&&
  p.requestId===b.source.frame.requestId&&p.sourceDigest===b.source.frame.sourceDigest&&p.basisDigest===b.source.frame.basisDigest&&
  p.nodes.length===1&&same(p.nodes[0],b.node)&&!p.bindings.length&&same(p.visibleRoots,[b.node.id]);
 const goodStep=(s:JsonObject)=>same(s,{id:b.node.id,action:'read',source:key,inputs:b.node.parameters});
 const verify:Ports['verifyOutput']=async(f,d,r,x,p)=>live(p)&&descriptor(b,x)&&d.key===recognitionResultKey&&d.reference===false&&
  !f.referenceEligible&&same(r,observed.get(p))&&same(f,r.outputs[recognitionResultKey]);
 return {
  invoke:async(step,d,links,p)=>{
   if(!live(p)||!descriptor(b,d)||links.length||!goodStep(step)||observed.has(p))throw new TypeError('MARKET_DISPLAY_AUTHORITY');
   const common={basisDigest:p.basisDigest,stepId:b.node.id,executionKey:key};
   let r:R;
   try{
    const read=await readAnalyzerFinancialSources(b.request,day,captures.get(c)!,()=>new Date(c.at));
    const ss=read.sources;
    if(!live(p)||read.version!=='cashneuro-financial-sources/1'||!same(read.request,b.request)||!ss.length||ss.length>6||
       new Set(ss.map(s=>s.id)).size!==ss.length||new Set(ss.map(s=>s.url)).size!==ss.length||ss.some(s=>
       !safeUrl(s.url)||s.retrievedAt!==c.at||!sourceEvidenceChronology(day,s.retrievedAt,s.publishedDate)||!s.facts.length||
        s.bankPdfEvidence||s.publishedBankTerms))throw new Error('MARKET_SOURCE_CHANGED');
    // Keep distinct sources, including footnotes from independent state
    // agencies. A source URL or individual program cap is not a market mean.
    const numeric=ss.some(s=>s.facts.some(f=>f.unit==='percent'||f.unit==='money'));
    const product=b.request.kind==='market_reference'?b.request.product:null;
    const numericRoute=product==='deposit'||product==='mortgage_market'||product==='retail_credit';
    const commonOfficial=ss.length===1&&!!ss[0]!.publishedDate&&ss[0]!.publishedDate<=('date' in b.request&&b.request.date||day);
    const proved=b.request.kind==='key_rate'?commonOfficial&&ss[0]!.facts.length===1&&ss[0]!.facts[0]!.unit==='percent':
     b.request.kind==='currency'?commonOfficial&&ss[0]!.facts.some(f=>f.label==='Номинал')&&ss[0]!.facts.some(f=>f.label==='Курс в рублях за номинал'):
     numericRoute?ss.length===1&&!!ss[0]!.publishedDate&&ss[0]!.facts.some(f=>f.unit==='percent')&&
       ss[0]!.facts.some(f=>f.label==='Период наблюдения'&&f.unit==='text'):
      product==='nis_contribution'?ss.length===1&&ss[0]!.facts.some(f=>f.label==='Год'&&f.value===day.slice(0,4))&&
        ss[0]!.facts.some(f=>f.label==='Ежегодный накопительный взнос НИС'&&f.unit==='money'&&typeof f.minor==='string'):false;
    if((b.request.kind==='key_rate'||b.request.kind==='currency')&&!proved)throw new Error('OFFICIAL_OBSERVATION_INCOMPLETE');
    const value={sourceKind:'synthetic_official_source_replay',...(product?{product}:{request:b.request}),accessDay:day,sources:ss,
     numericEvidence:numeric||b.request.kind==='currency'&&proved,personalEligibility:'not_established',bankOffer:false,
     resultScope:proved?'dated_official_observation':product?'guidance_only_no_verified_weighted_rate':'source_page_only_no_applicability'};
    const quality=proved?'exact':'partial',status=proved?'ok':'partial';
    r={...common,status,outputs:{[recognitionResultKey]:{quality,type:'display_result',role:'display',
     value:JSON.parse(JSON.stringify(value)) as JsonObject,provenance:{adapter:officialShape(b.request).adapter,version:c.version,
     captureDigest:c.digest,sourceDigest:b.source.frame.sourceDigest,sourceUrls:ss.map(s=>s.url),retrievedAt:c.at},referenceEligible:false}}};
   }catch(e){
    if(!live(p))throw e;
    const reason=e instanceof FinancialSourceError?e.code:'MARKET_SOURCE_UNAVAILABLE';
    r={...common,status:'unavailable',outputs:{[recognitionResultKey]:{quality:'unavailable',reason}}};
   }
   if(!live(p))throw new Error('MARKET_SOURCE_CHANGED');
   const clean=freezeRecognitionValue(r);observed.set(p,clean);return clean;
  },
  verifyResult:async(r,s,d,p)=>live(p)&&descriptor(b,d)&&goodStep(s)&&same(r,observed.get(p)),
  verifyOutput:verify,verifyIndependentOutput:async()=>false,
 };
}
