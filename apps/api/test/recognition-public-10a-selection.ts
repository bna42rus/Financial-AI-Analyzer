import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { readAcceptanceBytes } from '../../../scripts/analyzer-acceptance-input.ts';
import { loadRecognitionRegression } from '../../../scripts/analyzer-recognition-regression.ts';
import type { SealedDataSet } from '../src/analyzer-acceptance-seal.ts';

export type Public10aDataset=SealedDataSet|'empty_workspace';
export function public10aSealedDataset(value:unknown):value is Public10aDataset{
  return value==='standard_ledger'||value==='goal_history'||value==='credit_ledger'||value==='empty_workspace';
}

const digest=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
// Pins are the approved public attachment bytes, not local fixture edits or
// proofs made by the runner. The grader independently repeats these checks.
export const public10aMigration='970485b86214b3143ec292667de35138b2f34d8a8571ef9697941de4ca86a061';
export const public10aCandidates='94ccd2cc79370b88289fce0a1e77af30daced1206df527b5a443adce7f268319';
type Turn=ReturnType<typeof loadRecognitionRegression>[number];
type Admission=Readonly<{caseId:string;turns:readonly Turn[];blocked:string|null}>;
const validCase=/^[a-z0-9][a-z0-9-]{0,59}\/[a-z0-9][a-z0-9-]{0,59}$/u;
// The API has a 100-chat limit and a 60-turn/minute per-route IP limit.
// One disposable actor keeps a bounded set of fresh case chats (25 turns
// max per fixture scenario); every case gets an isolated synthetic address.
export const public10aMaxCases=64,public10aMaxSelectedTurns=240;
export const public10aSignInAddress='192.0.2.1';
export function public10aCaseAddress(ordinal:number){
  if(!Number.isSafeInteger(ordinal)||ordinal<0||ordinal>=public10aMaxCases)throw Error('PUBLIC_10A_CASE_ADDRESS_INVALID');
  // RFC 5737 TEST-NET-1. Only used in-process by Fastify inject; these
  // are not egress targets, proxies, or user-supplied forwarding headers.
  return '192.0.2.'+(ordinal+2);
}

export function selectPublic10ALedgerCases(loaded:readonly Turn[],ids:readonly string[],dataSet:Public10aDataset='standard_ledger'):Admission[]{
  if(!public10aSealedDataset(dataSet))throw Error('PUBLIC_10A_DATASET_INVALID');
  if(!ids.length||ids.length>public10aMaxCases||ids.some(id=>!validCase.test(id))||new Set(ids).size!==ids.length)
    throw Error('PUBLIC_10A_CASE_SELECTION_INVALID');
  const selected=new Set(ids),ordered=new Map<string,Turn[]>();
  for(const row of loaded)if(selected.has(row.caseId)){
    if(!ordered.has(row.caseId))ordered.set(row.caseId,[]);
    ordered.get(row.caseId)!.push(row);
  }
  if(ordered.size!==selected.size)throw Error('PUBLIC_10A_CASE_UNKNOWN');
  if([...ordered.values()].reduce((total,rows)=>total+rows.length,0)>public10aMaxSelectedTurns)
    throw Error('PUBLIC_10A_TURN_BUDGET_EXCEEDED');
  return [...ordered].map(([caseId,turns])=>{
    if(turns.length!==turns[0]!.scenario.turns.length||turns.some((t,i)=>t.turn!==i+1||t.fixture!==turns[0]!.fixture||
      t.scenario!==turns[0]!.scenario||t.expected!==t.scenario.turns[i]))
      throw Error('PUBLIC_10A_CASE_SEQUENCE_INVALID');
    let blocked:string|null=null;
    if(turns.some(t=>t.fixture.corpus!=='public_dev'))throw Error('PUBLIC_10A_PUBLIC_ONLY');
    if(turns.some(t=>t.fixture.dataSet!==dataSet))
      blocked=public10aSealedDataset(turns[0]!.fixture.dataSet)?'DATASET_NOT_SELECTED':'DATASET_NOT_SUPPORTED';
    else if(turns.some(t=>t.fixture.execution!==undefined||t.expected.revisionMutation||t.expected.revisionQuery||
      t.expected.transportFault||t.expected.replayFault||t.expected.proposalOracle))blocked='SPECIAL_EXECUTION_NOT_SUPPORTED';
    else if(turns.some(t=>t.expected.route!=='server'))blocked='LOCAL_ROUTE_NOT_DECLARED';
    return {caseId,turns,blocked};
  });
}
export function loadPinnedPublic10ARegression(directory:string){
  const root=realpathSync(directory),migrationPath=join(root,'migration-index.json'),candidatesPath=join(root,'public-candidate-corpus.json');
  const migration=readAcceptanceBytes(migrationPath,4_000_000,'PUBLIC_10A_INDEX_REQUIRED');
  const candidates=readAcceptanceBytes(candidatesPath,500_000,'PUBLIC_10A_CANDIDATES_REQUIRED');
  if(migration.canonical!==migrationPath||candidates.canonical!==candidatesPath||digest(migration.bytes)!==public10aMigration||
    digest(candidates.bytes)!==public10aCandidates)throw Error('PUBLIC_10A_PIN_MISMATCH');
  const loaded=loadRecognitionRegression(root,migration.text);
  // Even unused rows must stay public; this tool must never grade 10B.
  if(loaded.some(row=>row.fixture.corpus!=='public_dev'))throw Error('PUBLIC_10A_PUBLIC_ONLY');
  return loaded;
}
export function loadPublic10ALedgerCases(directory:string,ids:readonly string[],dataSet:Public10aDataset='standard_ledger'){
  const loaded=loadPinnedPublic10ARegression(directory);
  const inventoryFor=(dataset:Public10aDataset)=>{
    const rows=loaded.filter(row=>row.fixture.dataSet===dataset);
    return {cases:new Set(rows.map(row=>row.caseId)).size,turns:rows.length,
      oldChecks:rows.reduce((count,row)=>count+row.expected.checks.length,0)};
  };
  return {cases:selectPublic10ALedgerCases(loaded,ids,dataSet),standardInventory:inventoryFor('standard_ledger'),
    selectedDatasetInventory:inventoryFor(dataSet)};
}
