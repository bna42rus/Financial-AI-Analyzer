import test from 'node:test';
import assert from 'node:assert/strict';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { compareRecognitionCoverage } from '../src/analyzer-recognition-coverage.ts';
import { resolveRecognitionHardRoleLattice } from '../src/analyzer-recognition-role-lattice.ts';
import type { RecognitionHardRole, RecognitionHardRoleOccurrence } from '../src/analyzer-recognition-role-lattice.ts';

const budget = (limit=65536) => recognitionWorkBudget(1, () => 0, limit);
const role = (role: string, unit: string, owner = 'deposit'): RecognitionHardRole => ({
  branch:'t1',owner,kind:'parameter',path:['parameters',role],role,unit,polarity:'positive',scope:'whole_hypothetical',
});
const rate=role('deposit.annualRate','percent_per_year'),term=role('deposit.months','month');
const hard = {schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',
  dependencies:'pass',presentation:'pass',effects:'pass'} as const;

test('a greedy dead-end does not hide a unique role assignment of distinct original occurrences', () => {
  const resolved=resolveRecognitionHardRoleLattice({original:'12 и 12', completion:'complete_independent_roles',
    roles:[rate,term],occurrences:[
      {id:'right',start:5,end:7,alternatives:[{destination:rate,normalized:'12'}]},
      {id:'left',start:0,end:2,alternatives:[{destination:rate,normalized:'12'},{destination:term,normalized:'12'}]},
    ]},budget());
  assert.equal(resolved.status,'unique');
  if (resolved.status!=='unique') return;
  assert.deepEqual(resolved.obligations.map(x=>[x.id,x.start,x.atom.role,x.atom.unit]),[
    ['left',0,'deposit.months','month'],['right',5,'deposit.annualRate','percent_per_year'],
  ]);
  assert.equal(Object.isFrozen(resolved.obligations[0]!.atom.path),true);
});

test('same normalized literal does not resolve a rate vs term or a distinct owner', () => {
  for (const other of [term,{...role('deposit.annualRate','percent_per_year','second-deposit'),path:['parameters','scenarios',1,'deposit.annualRate']}]) {
    const roles=[rate,other];
    const alternatives=roles.map(destination=>({destination,normalized:'12'}));
    assert.deepEqual(resolveRecognitionHardRoleLattice({original:'12 и 12', completion:'complete_independent_roles',roles,
      occurrences:[{id:'p1',start:0,end:2,alternatives},{id:'p2',start:5,end:7,alternatives}]},budget()),
      {status:'unresolved',reason:'material_alternative'});
  }
});

test('parallel edges with a distinct native canonical value or provenance cannot be hidden behind a duplicate edge', () => {
  const one={destination:term,normalized:'12'};
  const base={original:'год',completion:'complete_independent_roles' as const,roles:[term]};
  const run=(alternatives:RecognitionHardRoleOccurrence['alternatives'])=>
    resolveRecognitionHardRoleLattice({...base,occurrences:[{id:'period',start:0,end:3,alternatives}]},budget());
  assert.equal(run([one,one]).status,'unique');
  for(const alternative of [{...one,normalized:'18'},{...one,normalization:'whole_year_term_to_months' as const}]) {
    assert.deepEqual(run([one,one,alternative]),{status:'unresolved',reason:'material_alternative'});
  }
});

test('unknown correlation, reuse, broken UTF-16, wrong scope and exhausted work fail closed', () => {
  const roles=[rate,term],original='12 📆12';
  const p1={id:'p1',start:0,end:2,alternatives:[{destination:rate,normalized:'12'}]};
  const p2={id:'p2',start:5,end:7,alternatives:[{destination:term,normalized:'12'}]};
  const input={original,completion:'complete_independent_roles' as const,roles,occurrences:[p1,p2]};
  assert.equal(resolveRecognitionHardRoleLattice(input,budget()).status,'unique');
  assert.deepEqual(resolveRecognitionHardRoleLattice({...input,completion:'incomplete_or_correlated'},budget()),
    {status:'unresolved',reason:'incomplete'});
  assert.deepEqual(resolveRecognitionHardRoleLattice({...input,occurrences:[p1]},budget()),
    {status:'unresolved',reason:'incomplete'});
  for(const changed of [{...p2,id:p1.id},{...p2,start:4},{...p2,start:1},
    {...p2,alternatives:[{destination:{...term,scope:'charged_to_real_account'},normalized:'12'}]}]) {
    assert.deepEqual(resolveRecognitionHardRoleLattice({...input,occurrences:[p1,changed]},budget()),
      {status:'unresolved',reason:'invalid_witness'});
  }
  assert.deepEqual(resolveRecognitionHardRoleLattice({...input,occurrences:[p1,{...p2,alternatives:p1.alternatives}]},budget()),
    {status:'unresolved',reason:'no_bijection'});
  assert.deepEqual(resolveRecognitionHardRoleLattice({...input,roles:[rate,{...term,path:rate.path}]},budget()),
    {status:'unresolved',reason:'invalid_witness'});
  assert.deepEqual(resolveRecognitionHardRoleLattice({...input,roles:[rate,{...term,path:[...rate.path,'value']}]},budget()),
    {status:'unresolved',reason:'invalid_witness'});
  assert.deepEqual(resolveRecognitionHardRoleLattice({...input,roles:[{...rate,path:['slots',0]},{...term,path:['slots','0']}]},budget()),
    {status:'unresolved',reason:'invalid_witness'});
  assert.deepEqual(resolveRecognitionHardRoleLattice(input,budget(3)),{status:'unresolved',reason:'work_limit'});
});

test('independent brute force oracle: all 512 three-by-three graphs, with distinct and identical amounts', () => {
  const slots=[role('role.0','RUB'),role('role.1','RUB'),role('role.2','RUB')];
  const permutations=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  for(let mask=0;mask<512;mask++) {
    const has=(from:number,to:number)=>!!(mask & (1<<(from*3+to)));
    const independentlyPossible=permutations.filter(p=>p.every((slot,i)=>has(i,slot))).length;
    for(const same of [true,false]) {
      const occurrences=slots.map((_,i)=>({id:'s'+i,start:i*2,end:i*2+1,
        alternatives:slots.flatMap((destination,j)=>has(i,j)?[{destination,normalized:same?'1':String(i+1)}]:[])}));
      const proof=resolveRecognitionHardRoleLattice({original:same?'1 1 1':'1 2 3',
        completion:'complete_independent_roles',roles:slots,occurrences},budget());
      assert.equal(proof.status==='unique'?'unique':proof.reason,
        independentlyPossible===1?'unique':independentlyPossible===0?'no_bijection':'material_alternative',
        'mask '+mask+' same='+same);
    }
  }
});

test('resolved O is useful to existing two-way R33 coverage, not candidate authority for role, value or effects', () => {
  const original='12% и 24';
  const resolved=resolveRecognitionHardRoleLattice({original,completion:'complete_independent_roles',roles:[rate,term],
    occurrences:[{id:'annual',start:0,end:3,alternatives:[{destination:rate,normalized:'12'}]},
      {id:'term',start:6,end:8,alternatives:[{destination:term,normalized:'24'}]}]},budget());
  assert.equal(resolved.status,'unique');
  if(resolved.status!=='unique') return;
  const clauses = resolved.obligations.map(o=>({occurrence:o.id,atom:o.atom,sourceObligations:[o.id]}));
  const interpret = {occurrence:'intent',atom:{...resolved.obligations[0]!.atom,kind:'intent' as const,path:['action'],
    role:'inquiry_only', unit:null, normalized:'compute'}};
  const common={original,obligations:resolved.obligations,origins:[],issues:[],hard,grammarComplete:false,
    model:true,readOnlyInterpretation:true,materialAlternative:false};
  const good=compareRecognitionCoverage({...common,claims:[...clauses,interpret]},budget());
  assert.equal(good.proof,'model_only');
  assert.deepEqual(good.modelOnly,['intent']);
  assert.equal(compareRecognitionCoverage({...common,claims:[clauses[0]!,interpret]},budget()).proof,'unknown');
  assert.equal(compareRecognitionCoverage({...common,claims:[...clauses,{...interpret,
    atom:{...interpret.atom,kind:'effect'}}]},budget()).proof,'unknown');
  assert.equal(compareRecognitionCoverage({...common,claims:[{...clauses[0]!,atom:{...clauses[0]!.atom,
    normalized:'120'}},clauses[1]!,interpret]},budget()).proof,'false');
  assert.equal(compareRecognitionCoverage({...common,hard:{...hard,access:'unknown'},
    claims:[...clauses,interpret]},budget()).proof,'unknown');
});
