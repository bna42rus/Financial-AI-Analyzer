/** Public batch planning only; never invokes the runner. Whole dialogues are
 * retained and no cost estimate is invented before actual provider usage. */
import {fileURLToPath} from 'node:url';
import {loadPublicAcceptanceFixtures} from './analyzer-v2-coverage.mjs';
export function acceptanceBatches(fixtures,{maxScenarios=12,maxTurns=25}={}){
 if(!Number.isSafeInteger(maxScenarios)||maxScenarios<1||maxScenarios>80||!Number.isSafeInteger(maxTurns)||maxTurns<1||maxTurns>128)throw Error('ACCEPTANCE_BATCH_LIMIT_INVALID');
 const batches=[],seen=new Set(),isolated=[];
 for(const f of fixtures){
  if(f.corpus!=='public_dev'||seen.has(f.id))throw Error('ACCEPTANCE_BATCH_FIXTURE_INVALID');seen.add(f.id);
  if(f.execution==='isolated_proposal'){isolated.push({fixture:f.id,fixtureSha:f.sha256,scenarios:f.scenarios.length,turns:f.scenarios.reduce((n,s)=>n+s.turns.length,0),execution:f.execution});continue;}
  for(const family of ['server','weak','strong','mixed']){
   const category=s=>s.turns.every(t=>t.route==='server')?'server':s.turns.every(t=>t.route==='server'||t.route.startsWith('weak'))?'weak':s.turns.every(t=>t.route==='server'||t.route.startsWith('strong')||t.route.startsWith('recovery'))?'strong':'mixed';
   let current=[],turns=0;
   const flush=()=>{if(!current.length)return;
    const ids=current.map(s=>s.id),modelTurns=current.flatMap(s=>s.turns).filter(t=>t.route!=='server').length;
    batches.push({id:f.id+'-'+family+'-'+String(batches.length+1).padStart(3,'0'),fixture:f.id,fixtureSha:f.sha256,dataset:f.dataSet,routeFamily:family,
     scenarios:ids,turns,modelTurns,conservativeMaxModelCalls:modelTurns*3,actualCost:null,selector:['--acceptance-fixture=builtin:'+f.id,'--acceptance-scenarios='+ids.join(',')]});
    current=[];turns=0;};
   for(const s of f.scenarios.filter(s=>category(s)===family)){
    if(s.turns.length>maxTurns)throw Error('ACCEPTANCE_DIALOGUE_EXCEEDS_BATCH_LIMIT');
    if(current.length>=maxScenarios||turns+s.turns.length>maxTurns)flush();
    current.push(s);turns+=s.turns.length;
   }
   flush();
  }
 }
 const ordered=batches.sort((a,b)=>['server','weak','strong','mixed'].indexOf(a.routeFamily)-['server','weak','strong','mixed'].indexOf(b.routeFamily));
 return {version:'cashneuro-public-acceptance-batches/1',status:'PLAN_NOT_EXECUTED',paidCalls:0,plannedScenarios:ordered.reduce((n,b)=>n+b.scenarios.length,0),plannedTurns:ordered.reduce((n,b)=>n+b.turns,0),
 plannedModelTurns:ordered.reduce((n,b)=>n+b.modelTurns,0),isolatedProposalFixtures:isolated,batches:ordered};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(process.argv.length!==2)throw Error('ACCEPTANCE_BATCH_ARGUMENTS');
 console.log(JSON.stringify(acceptanceBatches(await loadPublicAcceptanceFixtures()),null,2));
}
