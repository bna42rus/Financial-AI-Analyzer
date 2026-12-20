import {createHash} from 'node:crypto';
import {realpathSync} from 'node:fs';
import {join} from 'node:path';
import {readAcceptanceBytes} from '../../../scripts/analyzer-acceptance-input.ts';
import {public10aCandidates} from './recognition-public-10a-selection.ts';
import {literalZeroBaseDiagnosticLane,publicCandidateLiteralZeroBase} from './recognition-public-10a-candidate-zero-base.ts';
import {publicCandidateArchiveClosedExpense} from './recognition-public-10a-closed-window.ts';
import {literalPercentDiagnosticLane,publicCandidateLiteralPercent,freshTopicPercentDiagnosticLane,publicCandidateFreshTopicPercent} from './recognition-public-10a-candidate-percent.ts';

export const publicCandidatesDatasetPin='7cf38884f4e751c6f0ec6ac3cace9984312ccf8a4de3e9b3c17f4bcfee6693b2';
export const publicCandidatesFactsPin='27f9f3fab4fd0173c9c2a93be11037ab73c9b0b731fdcada26920d8d6ae7b5f5';
export const candidateDataset=(value:unknown):value is CandidateDataset=>value==='candidate-1'||value==='candidate-2';
export type CandidateDataset='candidate-1'|'candidate-2';
type Bank='T'|'S';
type Category='food'|'transport'|'delivery'|'own'|'salary';
export type CandidateRow=Readonly<{id:string;day:string;bank:Bank;category:Category;signedRubles:number;role:'expense'|'income'|'transfer'|'refund'}>;
export type CandidateInput=Readonly<{clock:string;timezone:'Europe/Moscow';currency:'RUB';coverage:readonly [string];accounts:Readonly<Record<Bank,string>>;
 initialBalance:'unknown';rows:readonly CandidateRow[];links:{transfer:readonly [string,string];refund:Readonly<Record<string,string>>};
 otherOwnerRows:readonly CandidateRow[]}>;
type Candidate=Readonly<{id:string;family:number;dataset:CandidateDataset;turns:readonly {text:string;expect:{facts:{period?:unknown};sideEffects?:unknown}}[]}>;
type OriginalCalendarCase=Readonly<{id:string;dataset:CandidateDataset;text:string;clock:string;timezone:'Europe/Moscow';period:readonly [string,string]|null}>;
const approvedDatasets=new WeakMap<CandidateInput,CandidateDataset>();
export const isPinnedPublicCandidateDataset=(value:CandidateInput,dataset:CandidateDataset)=>approvedDatasets.get(value)===dataset;
function deepFreeze<T>(value:T):T{
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  Object.values(value).forEach(deepFreeze);Object.freeze(value);
 }
 return value;
}
export const publicCandidateDialogueLane='LOCAL_READ_CONTINUITY_HTTP_DIAGNOSTIC_ONLY';
export const candidateReadDialogueSupported=(id:string)=>/^CAN-D(?:07-0[1-3]|05-03)-[12]$/u.test(id);
const verifiedZeroBaseSource=new WeakMap<object,ReadonlySet<string>>();
const verifiedFreshTopicSource=new WeakMap<object,ReadonlySet<string>>();
const verifiedDialogueSource=new WeakMap<object,ReadonlySet<string>>();
const verifiedClosedExpenseOpenings=new WeakMap<object,ReadonlySet<string>>();
const verifiedClockCases=new WeakMap<object,ReadonlyMap<string,OriginalCalendarCase>>();
const day=/^\d{4}-\d{2}-\d{2}$/u;
export function originalArchiveCalendarCase(source:object,dataset:CandidateDataset,id:string):OriginalCalendarCase|null{
 const row=verifiedClockCases.get(source)?.get(id);
 return row?.dataset===dataset?row:null;
}
type Corpus=Readonly<{version:string;corpus:string;independent:false;cases:readonly Candidate[];dialogues:readonly Candidate[]}>;
const invalid=():never=>{throw Error('PUBLIC_10A_CANDIDATE_INPUT_CHANGED');};
const hash=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const isId=/^CAN-[OD][0-9]{2}-[0-9]{2}-[12]$/u;
export const candidateFreshTopicPercentSupported=(kind:string,c:Candidate)=>kind==='cases'&&c.turns.length===1&&
 isId.test(c.id)&&c.id.startsWith('CAN-O')&&Array.isArray(c.turns[0]?.expect?.sideEffects)&&c.turns[0].expect.sideEffects.length===0&&
 typeof c.turns[0].text==='string'&&!!publicCandidateFreshTopicPercent(c.turns[0].text);
const bounded=new Set(['CAN-O01-02','CAN-O02-01','CAN-O04-01','CAN-O06-01','CAN-O06-02','CAN-O06-03','CAN-O07-01']);
export const candidateDiagnosticSupported=(id:string)=>isId.test(id)&&bounded.has(id.slice(0,-2));
export const candidateArchiveCalendarSupported=(id:string)=>/^CAN-O03-0[1-6]-[12]$/u.test(id);
export function candidateClosedExpenseOpeningSupported(c:Candidate,fixture:CandidateInput){
 const first=c.turns[0];
 return c.family===3&&/^CAN-[OD]03-0[1-6]-[12]$/u.test(c.id)&&c.turns.length===(c.id.startsWith('CAN-O')?1:4)&&
  !!first&&Array.isArray(first.expect?.sideEffects)&&first.expect.sideEffects.length===0&&
  !!publicCandidateArchiveClosedExpense(first.text,fixture);
}

export function readPublicCandidateInputs(directory:string){
 const base=realpathSync(directory);
 const read=<T>(name:string,pin:string,max:number):T=>{
  const path=join(base,name),file=readAcceptanceBytes(path,max,'PUBLIC_10A_CANDIDATE_INPUT_CHANGED');
  if(file.canonical!==path||hash(file.bytes)!==pin)return invalid();
  return JSON.parse(file.text) as T;
 };
 const corpus=read<Corpus>('public-candidate-corpus.json',public10aCandidates,500000);
 const datasets=read<Record<CandidateDataset,CandidateInput>>('candidate-datasets.json',publicCandidatesDatasetPin,16000);
 const factMap=read<{version:string;facts:Record<string,{source:string}>}>('candidate-fact-map.json',publicCandidatesFactsPin,65536);
 if(corpus.version!=='cashneuro-acceptance-candidate/1'||corpus.corpus!=='public_dev'||corpus.independent!==false||
  corpus.cases.length!==120||corpus.dialogues.length!==60||factMap.version!=='candidate-observation-map/1'||
  Object.keys(datasets).sort().join(',')!=='candidate-1,candidate-2')return invalid();
 const all=[...corpus.cases,...corpus.dialogues];
 if(new Set(all.map(c=>c.id)).size!==180||all.some(c=>!isId.test(c.id)||!candidateDataset(c.dataset)||
  Number(c.id.slice(-1))!==Number(c.dataset.slice(-1))||c.family<1||c.family>10||
  c.turns.length!==(c.id.startsWith('CAN-O')?1:4)))return invalid();
 // Export utterances and archived metadata only. Expectations never cross
 // into the runner's HTTP input or its asserted observation artefact.
 const dialogueCandidates=corpus.dialogues.filter(c=>[5,7].includes(c.family)&&candidateReadDialogueSupported(c.id));
 if(dialogueCandidates.length!==8||dialogueCandidates.some(c=>c.turns.some(t=>!t.text||t.text.length>2000||
    !Array.isArray(t.expect.sideEffects)||t.expect.sideEffects.length!==0)))return invalid();
 const eligibleDialogues=new Set(dialogueCandidates.map(c=>c.id));
 const cases=all.map(c=>({id:c.id,dataset:c.dataset,family:c.family,turns:c.turns.map(t=>t.text),
  lane:candidateDiagnosticSupported(c.id)?'LOCAL_HTTP_DIAGNOSTIC_ONLY':
    c.id.startsWith('CAN-O')&&c.turns.length===1&&publicCandidateLiteralPercent(c.turns[0]!.text)?literalPercentDiagnosticLane:
    c.id.startsWith('CAN-O')&&c.turns.length===1&&Array.isArray(c.turns[0]!.expect.sideEffects)&&c.turns[0]!.expect.sideEffects.length===0&&
      publicCandidateLiteralZeroBase(c.turns[0]!.text)?literalZeroBaseDiagnosticLane:
    candidateFreshTopicPercentSupported(c.id.startsWith('CAN-O')?'cases':'dialogues',c)?freshTopicPercentDiagnosticLane:
    eligibleDialogues.has(c.id)?publicCandidateDialogueLane:
    c.id.startsWith('CAN-D')?'HOLD_DIALOGUE_DRIVER':c.family===10?'HOLD_ADVERSARIAL_FAULT_DRIVER':
    c.family===3?'HOLD_FROZEN_CLOCK_AND_SOURCE': 'HOLD_OUTCOME_FACT_AND_EFFECT_ORACLE'}));
 const archiveCases=new Map<string,OriginalCalendarCase>();
 for(const c of corpus.cases.filter(c=>c.family===3&&candidateArchiveCalendarSupported(c.id))){
  const t=c.turns[0]!,dataset=datasets[c.dataset],raw=t.expect.facts.period;
  if(!t.text||t.text.length>2000||dataset.clock!=='2026-12-17T12:00:00+03:00'||dataset.timezone!=='Europe/Moscow'||
    (raw!==undefined&&(!Array.isArray(raw)||raw.length!==2||raw.some(x=>typeof x!=='string'||!day.test(x))||raw[0]>raw[1])))return invalid();
  const period=raw===undefined?null:Object.freeze([...(raw as [string,string])] as const);
  archiveCases.set(c.id,Object.freeze({id:c.id,dataset:c.dataset,text:t.text,clock:dataset.clock,timezone:dataset.timezone,period}));
 }
 if(archiveCases.size!==12)return invalid();
 for(const d of ['candidate-1','candidate-2'] as const)approvedDatasets.set(deepFreeze(datasets[d]),d);
 const source={datasets:Object.freeze(datasets),cases:deepFreeze(cases),factSources:Object.fromEntries(Object.entries(factMap.facts).map(([field,x])=>[field,x.source]))};
 verifiedClockCases.set(source,archiveCases);verifiedDialogueSource.set(source,eligibleDialogues);
 verifiedClosedExpenseOpenings.set(source,new Set(all.filter(c=>candidateClosedExpenseOpeningSupported(c,datasets[c.dataset])).map(c=>c.id)));
 verifiedFreshTopicSource.set(source,new Set(cases.filter(c=>c.lane===freshTopicPercentDiagnosticLane).map(c=>c.id)));
 verifiedZeroBaseSource.set(source,new Set(cases.filter(c=>c.lane===literalZeroBaseDiagnosticLane).map(c=>c.id)));
 Object.freeze(source);
 return source;
}
export function selectedPublicCandidates(input:ReturnType<typeof readPublicCandidateInputs>,dataset:CandidateDataset,ids:readonly string[]){
 if(!candidateDataset(dataset)||ids.length===0||ids.length>7||new Set(ids).size!==ids.length||
  ids.some(id=>!isId.test(id)||!id.startsWith('CAN-O')))return invalid();
 const selected=input.cases.filter(c=>c.dataset===dataset&&ids.includes(c.id)&&c.turns.length===1&&
  (c.lane==='LOCAL_HTTP_DIAGNOSTIC_ONLY'&&candidateDiagnosticSupported(c.id)||
   c.lane===literalPercentDiagnosticLane&&!!publicCandidateLiteralPercent(c.turns[0]!)||
   c.lane===literalZeroBaseDiagnosticLane&&verifiedZeroBaseSource.get(input)?.has(c.id)&&!!publicCandidateLiteralZeroBase(c.turns[0]!)||
   c.lane===freshTopicPercentDiagnosticLane&&verifiedFreshTopicSource.get(input)?.has(c.id)&&!!publicCandidateFreshTopicPercent(c.turns[0]!)));
 if(selected.length!==ids.length)return invalid();
 // Switching transport would also change login/setup and the legacy cases'
 // per-case address. Refuse mixed batches before creating a synthetic actor.
 if(selected.some(c=>c.lane!==selected[0]!.lane))throw Error('MIXED_TRANSPORT');
 return selected;
}

export function selectedPublicReadDialogues(input:ReturnType<typeof readPublicCandidateInputs>,dataset:CandidateDataset,ids:readonly string[]){
 const authorized=verifiedDialogueSource.get(input);
 if(!authorized||!candidateDataset(dataset)||ids.length===0||ids.length>4||new Set(ids).size!==ids.length||
   ids.some(id=>!candidateReadDialogueSupported(id)||!authorized.has(id)))return invalid();
 const selected=input.cases.filter(c=>c.dataset===dataset&&ids.includes(c.id)&&c.turns.length===4&&c.lane===publicCandidateDialogueLane);
 if(selected.length!==ids.length)return invalid();
 return selected;
}

/** First-turn evidence only, explicitly separate from the existing frozen
 * clock and full-dialogue plan holds. Not a new runnable acceptance cohort. */
export function publicCandidateClosedExpenseIds(input:ReturnType<typeof readPublicCandidateInputs>){
 return [...(verifiedClosedExpenseOpenings.get(input)??[])];
}
export function selectedPublicClosedExpenseOpenings(input:ReturnType<typeof readPublicCandidateInputs>,dataset:CandidateDataset,ids:readonly string[]){
 const allowed=verifiedClosedExpenseOpenings.get(input);
 if(!allowed||!candidateDataset(dataset)||ids.length===0||ids.length>6||new Set(ids).size!==ids.length||
  ids.some(id=>!allowed.has(id)))return invalid();
 const selected=input.cases.filter(c=>c.dataset===dataset&&ids.includes(c.id)&&
  (c.lane==='HOLD_FROZEN_CLOCK_AND_SOURCE'||c.lane==='HOLD_DIALOGUE_DRIVER')&&
  !!publicCandidateArchiveClosedExpense(c.turns[0]!,input.datasets[dataset]));
 if(selected.length!==ids.length)return invalid();
 return selected;
}
