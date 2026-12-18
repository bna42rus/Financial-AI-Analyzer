import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import { verifiesRecognitionDisplayMetadata } from '../src/analyzer-recognition-display-policy.ts';
import { recognitionLedgerTotalMetadata } from '../src/analyzer-recognition-ledger-display.ts';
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
