import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import { verifiesRecognitionDisplayMetadata } from '../src/analyzer-recognition-display-policy.ts';
import { recognitionLedgerTotalMetadata } from '../src/analyzer-recognition-ledger-display.ts';
import { ledgerRefreshKeepsRecipe,ledgerRefreshRoot,recognitionLedgerRefreshAnswer } from '../src/analyzer-recognition-ledger-refresh.ts';
import type { NextRecognitionStaged } from '../src/analyzer-next-store.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';

test('publication allows only exact native total compatibility metadata, never old controls or new claims', () => {
  const query=readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric:'expenses',
    filter:{from:'2026-10-01',through:'2026-10-31'}});
  const f={ id:'sum',status:'partial',outputs:[{key:'report.total',fact:{quality:'partial' as const,value:'610000',
    type:'money',role:'money',referenceEligible:false,basisDigest:'synthetic-basis',producer:'sum',output:'report.total',
    provenance:{owner:'ledger',scope:'known_workspace_accounts',source:'workspace_ledger',flow:'period_total',unit:'RUB',
      encoding:'minor_integer_string',metric:'expenses',period:{start:'2026-10-01',end:'2026-11-01'},queryDigest:recognitionDigest(query),
      totalAnalysis:{statistic:'sum',unit:'money',sum:'610000',count:5}}}}]};
  const execution={status:'partial',outputs:[f],nodeStates:[],metrics:{invocations:1,materializations:0}};
  const metadata=recognitionLedgerTotalMetadata(f.outputs[0]!);
  assert.ok(metadata);
  const a:Answer={registryVersion:'test',mode:'deterministic',text:'Известные операции',...metadata};
  assert.equal(verifiesRecognitionDisplayMetadata(a,execution),true);
  assert.equal(a.analysis?.minimum,null);
  assert.equal(a.analysis?.mean,null);
  for(const candidate of [
    {...a, analysis:undefined}, {...a, query:undefined}, {...a, query:{...metadata.query,grouping:'category' as const}},
    {...a, analysis:{...metadata.analysis,value:'6'}}, {...a, analysis:{...metadata.analysis,maximum:'1000'}},
    {...a, proposal:{} as never}, {...a, widget:{} as never}, {...a, result:{} as never},
  ])assert.equal(verifiesRecognitionDisplayMetadata(candidate,execution),false);
  assert.equal(verifiesRecognitionDisplayMetadata(a,null),false);
  assert.equal(verifiesRecognitionDisplayMetadata(a,{...execution,outputs:[f,f]}),false);
  assert.equal(verifiesRecognitionDisplayMetadata(a,{...execution,status:'ok'}),false);
  assert.equal(verifiesRecognitionDisplayMetadata(a,{...execution,outputs:[{...f,outputs:[{...f.outputs[0]!,key:'comparison.delta'}]}]}),false);
});


test('a report may contain plain read-only sections, never nested legacy metadata or controls', () => {
  const section: Answer = { registryVersion:'test', mode:'deterministic', text:'Результат раздела' };
  const make = (child:Answer):Answer=>({...section,report:{version:'cashneuro-report/1',sections:[{
    index:1,label:'Раздел',answer:child}],facts:[],narrative:[]}});
  assert.equal(verifiesRecognitionDisplayMetadata(make(section),null),true);
  for(const key of ['query','analysis','widget','result','proposal','report'] as const) {
    assert.equal(verifiesRecognitionDisplayMetadata(make({...section,[key]:{}}),null),false,key);
  }
  assert.equal(verifiesRecognitionDisplayMetadata({...section,report:{...make(section).report!,sections:[]}},null),false);
});

test('a saved refresh displays exactly its signed current bank total, or no money when unavailable',()=>{
 const period={start:'2025-03-01',end:'2025-04-01'};
 const query=readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric:'expenses',
  filter:{from:'2025-03-01',through:'2025-03-31',bankId:'tbank'}});
 function run(status:'ok'|'partial',value:string,count:number){
  const quality=status==='ok'?'exact' as const:'partial' as const;
  const root={id:ledgerRefreshRoot,status,outputs:[{key:'report.total',fact:{quality,value,type:'money',role:'money',
   referenceEligible:false,basisDigest:'synthetic-basis',producer:ledgerRefreshRoot,output:'report.total',
   provenance:{owner:'ledger',scope:'known_workspace_accounts',source:'workspace_ledger',flow:'period_total',unit:'RUB',
    encoding:'minor_integer_string',metric:'expenses',bankId:'tbank',period,queryDigest:recognitionDigest(query),
    totalAnalysis:{statistic:'sum',unit:'money',sum:value,count}}}}]};
  return {status,outputs:[root],nodeStates:[[root.id,status] as [string,string]],metrics:{invocations:1,materializations:0}};
 }
 const partial=run('partial','290000',2),answer=recognitionLedgerRefreshAnswer(partial);
 assert.ok(answer?.analysis&&answer.query);
 assert.equal(answer.followUp,true);assert.deepEqual(answer.query,query);
 assert.equal(answer.analysis.value,'290000');assert.match(answer.text,/2\s900,00 ₽.*Полнота выписок не подтверждена/u);
 assert.equal(verifiesRecognitionDisplayMetadata(answer,partial),true);
 const recipe={metric:'expenses',bankId:'tbank',period} as const;
 const [root]=partial.outputs,[output]=root!.outputs;
 const staged:NextRecognitionStaged={planDigest:'test-plan',execution:partial,outcomes:[{id:'proof',status:'semantic_ready',nodes:[{
  id:ledgerRefreshRoot,action:'compute',subject:'report',operation:'sum',visible:true,proof:'true',requestedOutputs:['report.total'],
  parameters:{'analysis.metric':recipe.metric},conditions:{rows:{and:[{field:'period',op:'eq',value:period},{field:'bank',op:'eq',value:'tbank'}]}},
 }]}]};
 assert.equal(ledgerRefreshKeepsRecipe(staged,recipe),true);
 for(const changed of [{bankId:null},{bankId:'sber'},{metric:'income'},{period:{...period,end:'2025-03-30'}}]){
  const provenance={...output!.fact.provenance,...changed};
  assert.equal(ledgerRefreshKeepsRecipe({...staged,execution:{...partial,outputs:[{...root!,outputs:[{
   ...output!,fact:{...output!.fact,provenance}}]}]}},recipe),false);
 }
 assert.equal(recognitionLedgerRefreshAnswer({...partial,status:'ok'}),null);
 assert.equal(recognitionLedgerRefreshAnswer({...partial,outputs:[...partial.outputs,...partial.outputs]}),null);
 const {query:_,analysis:__,...noVerifiedMetadata}=answer;
 const widened={...query,filter:{from:query.filter.from,through:query.filter.through}};
 for(const candidate of [noVerifiedMetadata,{...answer,query:widened},{...answer,text:answer.text.replace('900,00','500,00')},
  {...answer,text:answer.text+' Причина изменения подтверждена.'},{...answer,followUp:false},
  {...answer,report:{} as never},{...answer,analysis:{...answer.analysis,count:3}}]){
  assert.equal(verifiesRecognitionDisplayMetadata(candidate,partial),false);
 }
 const exact=run('ok','0',0),zero=recognitionLedgerRefreshAnswer(exact);
 assert.equal(zero?.analysis?.value,'0');assert.match(zero?.text??'',/0,00 ₽.*Сверено/u);
 const unavailable='unavailable' as const;
 const {metrics}=partial;
 const noData={status:unavailable,outputs:[{id:ledgerRefreshRoot,status:unavailable,
  outputs:[{key:'report.total',fact:{quality:unavailable,reason:'ledger_statement_window_unverified'}}]}],nodeStates:[],metrics};
 const explanation=recognitionLedgerRefreshAnswer(noData);
 assert.ok(explanation);assert.equal(explanation.mode,'unavailable');
 assert.deepEqual(Object.keys(explanation).sort(),['mode','registryVersion','text']);
 assert.doesNotMatch(explanation.text,/₽|сверено/iu);
 assert.equal(verifiesRecognitionDisplayMetadata(explanation,noData),true);
 assert.equal(verifiesRecognitionDisplayMetadata(zero!,noData),false);
});
