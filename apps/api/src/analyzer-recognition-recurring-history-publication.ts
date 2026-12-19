import {isDeepStrictEqual as same} from 'node:util';
import type {NextRecognitionPublicationContext,NextRecognitionStaged} from './analyzer-next-store.ts';
import {historicalRecurringGrantCurrent,historicalRecurringLocator,
 historicalRecurringReceipt,ownsHistoricalRecurringObservation} from './analyzer-recognition-recurring-history.ts';
import type {HistoricalRecurringGrant,HistoricalRecurringObservation} from './analyzer-recognition-recurring-history.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {publishRecognitionSingleLedger} from './analyzer-recognition-single-ledger-publication.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import {safeText} from '../../../packages/privacy/src/text.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';
import type {Expected} from './analyzer-recognition-read-contract.ts';
import {pgRevision,recurringHistoryAdapterVersion} from './analyzer-recognition-read-contract.ts';

export const recurringHistoryPlaceholder='Результат изолированной проверки недоступен в истории.';
export const recurringHistoryRetentionMs=15*60*1000;
export const recurringHistoryWithinReplayWindow=(recorded:number,current:number,limit=recurringHistoryRetentionMs)=>
 Number.isSafeInteger(limit)&&limit>=1&&limit<=recurringHistoryRetentionMs&&
 Number.isFinite(recorded)&&Number.isFinite(current)&&current>=recorded&&current-recorded<=limit;
const hex=/^[0-9a-f]{64}$/u,positive=/^[1-9][0-9]{0,62}$/u;
const object=(o:JsonValue|undefined):o is JsonObject=>!!o&&typeof o==='object'&&!Array.isArray(o);
const hash=(v:unknown):v is string=>typeof v==='string'&&v.length===64&&hex.test(v);
const text='История по известным операциям; повтор не доказывает подписку, план, следующий платёж или экономию.';
const count=(n:unknown):n is number=>Number.isSafeInteger(n)&&Number(n)>0&&Number(n)<=512;
const money=(n:unknown):n is string=>typeof n==='string'&&n.length<=63&&positive.test(n);
const label=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v===v.trim()&&safeText(v,160)===v&&
 !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(v)&&!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(v);
const format=(n:bigint)=> (n/100n).toLocaleString('ru-RU')+(n%100n?','+String(n%100n).padStart(2,'0'):'')+' ₽';

export function validSyntheticRecurringExpected(e:Expected){
 return e.recurringHistoryAdapter===recurringHistoryAdapterVersion&&e.recognitionScopeVersion===1&&pgRevision(e.erasureRevision)&&pgRevision(e.dataRevision)&&pgRevision(e.accessRevision)&&
  typeof e.globalRevision==='number'&&Number.isSafeInteger(e.globalRevision)&&e.globalRevision>=0&&typeof e.timezone==='string'&&
  e.timezone.length>0&&e.timezone.length<=64&&
  e.checkpointHead===null&&e.checkpointMac===null&&
  Object.keys(e).length===9&&Object.keys(e).every(k=>['recurringHistoryAdapter','checkpointHead','checkpointMac','recognitionScopeVersion','erasureRevision',
   'globalRevision','dataRevision','accessRevision','timezone'].includes(k));
}

export function historicalRecurringDisplay(stage:NextRecognitionStaged,grant:HistoricalRecurringGrant,expected?:HistoricalRecurringObservation):
 Readonly<{answer:Answer;lineageDigest:string}>|null{
 const e=stage.execution,root=e?.outputs[0],entry=root?.outputs[0],fact=entry?.fact,n=grant.node;
 const {basisDigest,sourceDigest}=grant.source.frame;
 if(!e||!root||!entry||!fact||e.status!=='partial'||root.status!=='partial'||root.id!==n.id||entry.key!==recognitionResultKey||
  e.outputs.length!==1||root.outputs.length!==1||!same(e.nodeStates,[[n.id,'partial']])||
  e.metrics.invocations!==1||e.metrics.materializations!==0||!hash(stage.planDigest)||
  !same(stage.outcomes,[{id:n.id,status:'semantic_ready',nodes:[n]}])||
  fact.quality!=='partial'||fact.type!=='display_result'||fact.role!=='display'||fact.referenceEligible!==false||
  !('producer'in fact)||fact.producer!==n.id||!('output'in fact)||fact.output!==recognitionResultKey||
  !('basisDigest'in fact)||fact.basisDigest!==basisDigest||!object(fact.value))return null;
 const {lineageDigest}=fact.provenance;
 if(!hash(lineageDigest)||!same(fact.provenance,{locator:historicalRecurringLocator,source:'observed_ledger_only',unit:'RUB',
   basisDigest,planDigest:stage.planDigest,sourceDigest,lineageDigest})||
  expected&&(!ownsHistoricalRecurringObservation(expected,grant)||expected.lineageDigest!==lineageDigest||!same(expected.value,fact.value)))return null;
 const answer=historicalRecurringBody(fact.value,grant);
 return answer?{answer,lineageDigest}:null;
}

export function historicalRecurringBody(v:JsonObject,grant:HistoricalRecurringGrant):Answer|null{
 const p=grant.recipe.period;
 const {query,analysis}=v;
 if(!object(analysis)||!same(query,grant.recipe.query)||!same(v,{query,analysis,coverage:'observed_only',meaning:text}))return null;
 const {value,count:totalCount,recurring}=analysis;
 if(!money(value)||!count(totalCount)||!Array.isArray(recurring)||recurring.length>50||
  !same(analysis,{value,count:totalCount,recurring}))return null;
 const seen=new Set<string>(),lines:string[]=[];
 let grouped=0,sum=0n,prior:Readonly<{n:bigint;merchant:string}>|undefined;
 for(const row of recurring){
  if(!object(row))return null;
  const {merchant,count:n,totalMinor}=row;
  if(!label(merchant)||!count(n)||n<2||!money(totalMinor)||seen.has(merchant)||!same(row,{merchant,count:n,totalMinor}))return null;
  const minor=BigInt(totalMinor);
  if(prior&&(minor>prior.n||minor===prior.n&&merchant.localeCompare(prior.merchant,'ru')<0))return null;
  prior={n:minor,merchant};seen.add(merchant);grouped+=n;sum+=minor;
  lines.push(`• «${merchant}»: ${n} списаний, ${format(minor)}`);
 }
 if(grouped>totalCount||sum>BigInt(value))return null;
 const through=grant.recipe.query.filter.through;
 if(grant.recipe.query.filter.from!==p.start||typeof through!=='string')return null;
 return {registryVersion,mode:'deterministic',
  text:[`Повторные списания за ${p.start} – ${through}. Учтено списаний: ${totalCount}, всего ${format(BigInt(value))}.`,
   ...lines,...(!lines.length?['Среди учтённых списаний не найдено повторов по названию продавца.']:[]),
   text,'Полнота данных не подтверждена.'].join('\n')};
}

export type HistoricalRecurringAdmission=Readonly<{grant:HistoricalRecurringGrant;observed:HistoricalRecurringObservation}>;
export async function publishHistoricalRecurringFixture(context:NextRecognitionPublicationContext,before?:()=>Promise<void>){
 const admitted=context.recurringHistoryProof;
 if(!admitted)throw new TypeError('HISTORY_PROOF_REQUIRED');
 const {grant,observed}=admitted;
 let receipt:ReturnType<typeof historicalRecurringReceipt>|undefined;
 const live=()=>historicalRecurringGrantCurrent(grant,context.basis);
 await publishRecognitionSingleLedger(context,performance.now()+7000,grant.source,grant.node,live,{
  async invoke(_s,_d,_l,p){if(!live()||receipt)throw new TypeError('HISTORY_PROOF_REQUIRED');receipt=historicalRecurringReceipt(observed,p);return receipt;},
  async verifyResult(result){return live()&&!!receipt&&same(result,receipt);},
  async verifyOutput(fact,descriptor,result){return live()&&!!receipt&&same(result,receipt)&&descriptor.reference===false&&
    same(fact,receipt.outputs[recognitionResultKey]);},
  async readVerifiedRootLineages(p,roots){
   if(!live()||!receipt||p.basisDigest!==grant.source.frame.basisDigest||!same(roots,[grant.node.id]))return null;
   return new Map([[grant.node.id,{transactions:observed.transactions,statements:observed.statements}]]);
  },
 },stage=>historicalRecurringDisplay(stage,grant,observed)?.answer??null,before);
}
