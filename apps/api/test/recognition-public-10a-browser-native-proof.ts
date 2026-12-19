/** Browser-through admission consumes the same approved public structural and
 * terminal reviewers as the offline replay join. A rendered result and an
 * HTTP 200 do not establish calibrated economics, even if they agree. */
import {join} from 'node:path';
import {isDeepStrictEqual as same} from 'node:util';
import {readAcceptanceBytes} from '../../../scripts/analyzer-acceptance-input.ts';
import {grade10AStructures,public10aStructureValidators} from './recognition-public-10a-structures.ts';
import {grade10ATerminal} from './recognition-public-10a-terminal.ts';
import type {Native10AExpected} from './recognition-public-10a-native.ts';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';

type NativeKind='deposit'|'loan'|'savings_goal'|'goal_term'|'cash_schedule';
// ScenarioResult uses one broad kind field; an Extract would wrongly remove
// both scenarios. The independent closed kind guard above the renderer narrows it.
type NativeDisplay=CalculatorResult&{kind:NativeKind;rows:readonly unknown[]};
type BrowserExpectation=Native10AExpected;
type BrowserEvidence=Parameters<typeof grade10AStructures>[0];
const nativeKinds=new Set<NativeKind>(['deposit','loan','savings_goal','goal_term','cash_schedule']);

export function public10aBrowserConfirmableOracle(expected:BrowserExpectation){
 return expected.status==='completed'&&expected.checks.length>1&&
 new Set(expected.checks.map(c=>c.id)).size===expected.checks.length&&
 expected.checks.filter(c=>c.path==='answer.proposal'&&c.op==='absent').length===1&&
 expected.checks.every(c=>c.path.startsWith('answer.calculation.')||c.path==='answer.proposal'&&c.op==='absent');
}

export function readPublic10aBrowserSchemas(publicDir:string){
 const read=(name:string)=>{
  const path=join(publicDir,'architecture',name+'.schema.json');
  const data=readAcceptanceBytes(path,65_536,'PUBLIC_10A_SCHEMA_SOURCE_MISMATCH');
  if(data.canonical!==path)throw Error('PUBLIC_10A_SCHEMA_SOURCE_MISMATCH');
  return data.bytes;
 };
 return public10aStructureValidators({semantic:read('semantic'),plan:read('plan')});
}

/** Select the UI renderer from the independently tied, actual typed native
 * result. The public scenario ID is an admission aid only, not a calculator
 * dispatch or an alternate source of financial amounts. */
export function verifiedPublic10aBrowserCalculation(evidence:BrowserEvidence,validators:ReturnType<typeof readPublic10aBrowserSchemas>,
    expected:BrowserExpectation):NativeDisplay|null {
 if(!public10aBrowserConfirmableOracle(expected))return null;
 const shape=grade10AStructures(evidence,validators,expected);
 if(shape.semantic_schema!=='PASS'||shape.plan_types_graph!=='PASS'||shape.execution_facts!=='PASS'||
    grade10ATerminal(expected,evidence,true).status!=='PASS')return null;
 // Only after the independent same-publication validators accept the
 // registered source, native input, Plan graph and exact execution output.
 const answer=(evidence.visibleResponse as {body:{answer:{calculation?:NativeDisplay}}}).body.answer;
 const value=answer.calculation;
 if(!value||!nativeKinds.has(value.kind)||value.input?.kind!==value.kind||!Array.isArray(value.rows))return null;
 if(value.kind==='cash_schedule'&&(!('metrics'in value)||value.rows.length!==0||!value.days?.length||
   value.days.length>64||value.calendar!==undefined))return null;
 return value;
}

type ObservedCustomerTurn=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;text:string}>;
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;

/** This fixture has exactly one durable chat/turn. After a new document loads
 * and fetches its own authorized state, no detached placeholder or substitute
 * financial result may satisfy the persistence check. */
export function verifiedPublic10aBrowserReload(raw:unknown,request:ObservedCustomerTurn,answer:unknown,revision:string){
 if(!object(raw)||!Array.isArray(raw.chats)||raw.chats.length!==1||!object(answer))return false;
 const chat=raw.chats[0];
 if(!object(chat)||chat.id!==request.chatId||chat.chatEpoch!==request.chatEpoch||
    !Array.isArray(chat.messages)||chat.messages.length!==1)return false;
 const message=chat.messages[0];
 if(!object(message)||message.id!==request.id||message.question!==request.text||message.actionId!==null||
    !same(Object.keys(message).sort(),['actionId','answer','createdAt','id','question','recognitionDisplay'])||
    typeof message.createdAt!=='string'||!Number.isFinite(Date.parse(message.createdAt)))return false;
 return same(message.recognitionDisplay,{version:'cashneuro-recognition-transcript/1',kind:'current_verified',
    generation:request.generation,observedRevision:revision})&&
    answer.generation===request.generation&&answer.revision===revision&&same(message.answer,answer);
}
