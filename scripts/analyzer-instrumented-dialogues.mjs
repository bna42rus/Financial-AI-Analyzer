import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

// Public mechanism checks used to qualify the offline stand. Passing them
// says nothing about the unseen wording or oracle of a private dialogue.
const protocols={
 D01:['R11 public D01 protects a category through a monthly and annual savings scenario and budget preview'],
 D04:['R11 N13 actual future-only rule confirmations preserve historical operations, reject forgery and replay safely','R11 remaining isolated budget, rule history and category overlap preserve financial data'],
 D05:['R11 public D05 previews a counterparty, selected transfer and future rule as one atomic change'],
 D06:['R11 open corpus revision identity and context'],
 D07:['R11 open corpus standard-ledger-open-context-selection'],
 D08:['R11 stale bulk analyzer proposals cannot commit or expand, fresh confirmation applies atomically and replay is idempotent'],
 D09:['R11 public D09 compares only paired statement dates after disclosing the coverage gap'],
 D11:['scoped chat proposals require review and explicit preview, commit and undo'],
 D13:['R11 open corpus standard-ledger-open-classification'],
 D14:['R11 public D14 keeps the original expense result until a single unresolved debit is confirmed'],
 D15:['R11 public D15 keeps manual provenance and simulates a future rule without editing history'],
 D17:['R11 open corpus standard-ledger-open-scoped-union'],
 D18:['R11 public D18 ranks the same merchant matches by growth and explains the selected rows'],
 D20:['R11 open corpus standard-ledger-open-dialogues'],
 D21:['R11 open corpus credit-ledger-open-dialogues'],
 D24:['R11 public D24 independently recovers an omitted category and preserves exact follow-up scope'],
 D25:['R11 provider outage preserves the last result and allows deterministic work in the same chat','all-Staging mode serves two isolated accounts and preserves ordinary access, ownership and quota gates'],
 D26:['R11 stale bulk analyzer proposals cannot commit or expand, fresh confirmation applies atomically and replay is idempotent','R11 revision read refresh full isolated mutation acceptance'],
 D27:['R11 public D27 separates covered zero days from unknown dates in a paired quarter comparison'],
 D29:['HTTP unknown delivery keeps its reserve and cached error; another request cannot send'],
 D30:['R11 open corpus empty-open-dialogues']
};
const testNames=[...new Set(Object.values(protocols).flat())];
const escape=name=>name.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
const suite=new URL('../apps/api/test/analyzer-next-http.test.ts',import.meta.url);

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [option]=process.argv.slice(2);
 if(process.argv.length!==3||!['--pattern','--summary'].includes(option))throw Error('INSTRUMENTED_DIALOGUE_ARGUMENTS');
 const source=await readFile(suite,'utf8');
 const registered=[...source.matchAll(/^test\('([^'\r\n]+)',async/gmu)].map(match=>match[1]);
 if(testNames.some(name=>registered.filter(n=>n===name).length!==1))throw Error('INSTRUMENTED_DIALOGUE_TEST_MISSING');
 if(option==='--pattern'){
  console.log('^(?:'+testNames.map(escape).join('|')+')$');
 }else{
  let tap='';
  for await(const chunk of process.stdin.setEncoding('utf8'))tap+=chunk;
  const outcomes=new Map();
  for(const [,status,name] of tap.matchAll(/^(ok|not ok) \d+ - ([^\r\n]+)\r?$/gmu)){
   if(!testNames.includes(name))continue;
   outcomes.set(name,status==='ok'&&!outcomes.has(name));
  }
  const qualified=Object.entries(protocols).filter(([,names])=>names.every(name=>outcomes.get(name)===true)).map(([id])=>id);
  console.log(JSON.stringify({kind:'public_mechanism_checks',requiredProtocols:Object.keys(protocols).length,qualified,requiredTests:testNames.length,observedTests:outcomes.size,privateDialoguesExecuted:0,paidCalls:0}));
  if(qualified.length!==Object.keys(protocols).length)process.exitCode=1;
 }
}
