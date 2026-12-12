import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {parseAcceptanceFixture} from './analyzer-acceptance-fixture.ts';

const root = new URL('../',import.meta.url);
export const coverageUrl = new URL('docs/architecture/analyzer-v2/coverage.json',root);
export const sourceUrl = new URL('docs/product/analyzer-capabilities-20261117.md',root);
const fail = message => {throw new Error('ANALYZER_COVERAGE_INVALID: '+message);};
export async function validateCoverage(matrix,source) {
  if(matrix.version!=='cashneuro-analyzer-coverage/1'||matrix.runtimeIntegrated!==false||matrix.paidCalls!==0||matrix.measurement!=='not_executed') fail('unsupported acceptance/measurement');
  const questions = new Map([...source.matchAll(/^- \*\*(A\d\d-\d\d)\*\* — (.+)$/gm)].map(m=>[m[1],m[2]]));
  const groups = [...source.matchAll(/^### (A\d\d)\. (.+) — (P\d)$/gm)];
  if(questions.size!==240||matrix.tasks?.length!==240||matrix.groups?.length!==24) fail('240 tasks / 24 groups required');
  const unique = (items,label) => {if(new Set(items).size!==items.length) fail('duplicate '+label);};
  unique(matrix.tasks.map(t=>t.id),'task'); unique(matrix.groups.map(g=>g.id),'group');
  for(const m of groups) {
    const g=matrix.groups.find(g=>g.id===m[1]);
    if(!g||g.title!==m[2]||g.priority!==m[3]||!g.inputs||!g.outcome||matrix.tasks.filter(t=>t.group===g.id).length!==10) fail('group '+m[1]);
  }
  for(const [key,t] of Object.entries(matrix.tools)) {
    if(t.inspection==='missing') {if(t.path!==null||t.symbol!==null) fail('unfounded missing evidence '+key);continue;}
    if(t.inspection!=='candidate'||typeof t.path!=='string'||!t.path.match(/^(packages|apps)\/[a-z0-9_./-]+$/i)||t.path.includes('..')) fail('tool reference '+key);
    const bytes=await readFile(new URL(t.path,root),'utf8');
    if(t.symbol&&!new RegExp('export\\s+(?:async\\s+)?(?:function|const|type|class|interface)\\s+'+t.symbol+'\\b').test(bytes)) fail('missing export '+key+': '+t.symbol);
  }
  for(const t of matrix.tasks) {
    if(questions.get(t.id)!==t.question||t.group!==t.id.slice(0,3)||t.status!=='mapped_not_accepted'||!t.criterion||t.criterion.length<20) fail('task '+t.id);
    if(!t.tools?.length||t.tools.some(k=>!matrix.tools[k])||!t.gaps?.length||t.gaps.some(k=>!matrix.gaps[k])) fail('unmapped tool/gap '+t.id);
    if(!t.requiredChecks?.length||t.requiredChecks.some(k=>!matrix.checks[k])) fail('checks '+t.id);
    if(t.tools.some(k=>matrix.tools[k].inspection==='missing')&&!t.gaps.includes('missing_tool_or_contract')) fail('hidden gap '+t.id);
  }
  // Parse blocks by offsets rather than relying on a multiline end-of-file anchor.
  const headings=[...source.matchAll(/^### (D\d\d)\. (.+)$/gm)];
  if(headings.length!==12||matrix.dialogs?.length!==12) fail('12 dialogs required');
  unique(matrix.dialogs.map(d=>d.id),'dialog');
  for(let i=0;i<headings.length;i++) {
    const h=headings[i],d=matrix.dialogs.find(d=>d.id===h[1]);
    const block=source.slice(h.index,headings[i+1]?.index??source.indexOf('\n## ',h.index+1));
    const steps=[...block.matchAll(/^\d+\. (.+)$/gm)].map(m=>m[1]);
    if(!d||d.title!==h[2]||JSON.stringify(d.steps)!==JSON.stringify(steps)||steps.length!==4||d.status!=='mapped_not_accepted'||d.criteria.length<3||d.requiredChecks.some(k=>!matrix.checks[k])) fail('dialog '+h[1]);
  }
  const prior=JSON.parse(await readFile(new URL(matrix.relatedCatalog,root),'utf8'));
  if(prior.cases.length!==337) fail('existing 337-question catalog lost');
  return {tasks:matrix.tasks.length,dialogs:matrix.dialogs.length,candidates:Object.values(matrix.tools).filter(t=>t.inspection==='candidate').length,missing:Object.values(matrix.tools).filter(t=>t.inspection==='missing').length};
}
export async function loadPublicAcceptanceFixtures(){
 const directory=new URL('docs/architecture/analyzer-v2/fixtures/',root);
 return Promise.all(['standard-ledger-variants.json','empty-calculators-and-routes.json','standard-ledger-model-routes.json','empty-advanced-dialogues.json','empty-goal-advice.json','goal-history-advice.json','empty-financial-variants.json','standard-ledger-followups.json','credit-ledger-variants.json','standard-ledger-calendar.json','standard-ledger-functional-variants.json','empty-finance-deep-variants.json','empty-planning-deep-variants.json','standard-ledger-deep-analytics.json','empty-context-and-explanations.json','standard-ledger-dialogues.json','standard-ledger-scoped-conditions.json','empty-financial-decision-variants.json','standard-ledger-analytical-comparison.json','standard-ledger-isolated-operation-proposals.json','standard-ledger-isolated-entity-proposals.json','standard-ledger-isolated-linked-proposals.json','empty-bank-information.json','standard-ledger-additional-reconciliation.json','standard-ledger-evidence-and-transfer-scope.json','standard-ledger-debit-bridge.json','standard-ledger-top-category-share.json','empty-deposit-capitalization-comparison.json','standard-ledger-recurring-selection.json','standard-ledger-isolated-budget-history.json','standard-ledger-purchase-analysis.json','standard-ledger-isolated-purchase-analysis.json','standard-ledger-purchase-context.json','standard-ledger-extended-analytics.json','standard-ledger-isolated-extended-analytics.json','standard-ledger-advanced-history.json','standard-ledger-isolated-advanced-history.json','credit-ledger-accounting-modes.json','empty-budget-scenario-adapters.json','empty-budget-natural-scenarios.json','standard-ledger-isolated-review-quality.json','standard-ledger-isolated-upcoming-payments.json','standard-ledger-isolated-recurring-audit.json','standard-ledger-isolated-scoped-union.json','standard-ledger-isolated-exact-search.json','empty-decision-scenario-adapters.json','standard-ledger-isolated-classification.json','standard-ledger-transport-ownership.json','standard-ledger-isolated-read-refresh.json','standard-ledger-isolated-spending-plans.json','standard-ledger-isolated-budget-decisions.json','standard-ledger-isolated-catalog-analysis.json','empty-explicit-financial-decisions.json','standard-ledger-isolated-context-selection.json','standard-ledger-isolated-savings-followup.json','standard-ledger-isolated-similar-category.json','standard-ledger-isolated-monthly-report.json','standard-ledger-isolated-personal-debts.json','empty-advanced-deposit-close.json',"standard-ledger-open-dialogues.json","standard-ledger-isolated-aggregate-reads.json","empty-open-dialogues.json","credit-ledger-open-dialogues.json","standard-ledger-open-classification.json","standard-ledger-open-context-selection.json","standard-ledger-open-scoped-union.json","standard-ledger-open-purchase-analysis.json","standard-ledger-open-extended-analytics.json","standard-ledger-open-spending-plans.json","standard-ledger-open-revision.json"].map(async name=>parseAcceptanceFixture(await readFile(new URL(name,directory),'utf8'))));
}
/** Export developer-visible obligations from the approved sources. Fixture
 * authors still supply frozen executable oracles and authored utterances. */
export async function r11AcceptanceManifest(matrix){
 const architecture=new URL('docs/architecture/analyzer-v2/',root);
 const execution=await readFile(new URL('task-execution-and-open-scope-20261203.md',architecture),'utf8');
 const standard=await readFile(new URL('standard-baseline-acceptance-20261203.md',architecture),'utf8');
 const rows=(text,id)=>[...text.matchAll(/^\| (\S+) \| (.+) \|$/gm)]
  .filter(row=>id.test(row[1])).map(([,id,content])=>({id,cells:content.split(' | ')}));
 const inventory=new Map(matrix.groups.map(g=>[g.id,g.priority]));
 const tasks=[...rows(execution,/^A\d{2}-\d{2}$/u).map(row=>({...row,priority:inventory.get(row.id.slice(0,3))})),
  ...rows(execution,/^N\d{2}$/u).map(row=>({...row,priority:row.cells[1]}))];
 const linked=new Map();
 for(const entry of matrix.localHttpEvidence.cases)for(const id of entry.tasks)linked.set(id,[...(linked.get(id)??[]),entry.test]);
 const active=tasks.filter(t=>t.priority==='P0'||t.priority==='P1');
 const headings=[...execution.matchAll(/^### (D\d{2}) — .+$/gm)];
 const dialogueBodies=new Map(headings.map((heading,i)=>[heading[1],execution.slice(heading.index,(headings[i+1]?.index??execution.indexOf('\n## ',heading.index+1)))]));
 const dialogs=[...matrix.dialogs.map(d=>({id:d.id,title:d.title,steps:d.steps,criteria:d.criteria})),
  ...headings.map(([header,id])=>({id,title:header.slice(header.indexOf(' — ')+3),excerpt:dialogueBodies.get(id).trim()}))];
 const standardQuestions=rows(standard.split(/^## 3\. /m)[1]?.split(/^## 4\. /m)[0]??'',/^S\d{2}$/u);
 const standardDialogs=rows(standard,/^SD\d{2}$/u);
 const independent=await readFile(new URL('independent-acceptance-20261203.md',architecture),'utf8');
 const openExamples=rows(independent,/^X\d{2}$/u);
 if(openExamples.length!==60||new Set(openExamples.map(x=>x.id)).size!==60)fail('open-scope inventory mismatch');
 if(active.length!==279||dialogs.length!==30||standardQuestions.length!==60||standardDialogs.length!==8||
  new Set(tasks.map(t=>t.id)).size!==299||new Set(dialogs.map(t=>t.id)).size!==30)fail('R11 source inventory does not reconcile');
 const status='NOT_RUN';
 const publicFixtures=await loadPublicAcceptanceFixtures();
 const known=new Set([...tasks.map(t=>t.id),...dialogs.map(d=>d.id),...standardQuestions.map(q=>q.id),...standardDialogs.map(d=>d.id),...openExamples.map(x=>x.id)]);
 const fixtureLinks=new Map();
 for(const fixture of publicFixtures)for(const scenario of fixture.scenarios)for(const id of scenario.links){
  if(!known.has(id)&&!/^O\d{3}$/u.test(id))fail('unknown fixture link '+id);
  fixtureLinks.set(id,[...(fixtureLinks.get(id)??[]),{fixture:fixture.id,sha256:fixture.sha256,scenario:scenario.id,variant:scenario.variant,turns:scenario.turns.length}]);
 }
 const evidence=JSON.parse(await readFile(new URL('acceptance-technical-evidence.json',architecture),'utf8'));
 if(evidence.version!=='cashneuro-technical-evidence/1'||!Array.isArray(evidence.entries)||new Set(evidence.entries.map(e=>e.id)).size!==evidence.entries.length)fail('technical evidence inventory');
 const isolated=await readFile(new URL('.github/workflows/analyzer-r11-offline.yml',root),'utf8'),full=await readFile(new URL('.github/workflows/analyzer-r11-full-regression.yml',root),'utf8'),api=JSON.parse(await readFile(new URL('apps/api/package.json',root),'utf8'));
 for(const e of evidence.entries){
  if(!/^apps\/api\/test\/[a-z0-9-]+\.test\.ts$/u.test(e.path))fail('invalid technical reference');
  const code=await readFile(new URL(e.path,root),'utf8'),relative=e.path.replace('apps/api/',''),suite=relative.replace('test/','').replace('.test.ts','');
  if(!code.includes("test('"+e.test+"'"))fail('missing test '+e.id);
  if(!(e.suite==='isolated'&&isolated.includes(relative)||e.suite==='api'&&api.scripts.check.includes(relative)||e.suite==='full'&&full.includes('- '+suite+'\n')||e.suite==='load'&&isolated.includes(e.test)))fail('test not wired '+e.id);
  if(e.obligations!==undefined){
   if(!Array.isArray(e.obligations)||!e.obligations.length||new Set(e.obligations.map(item=>item.id)).size!==e.obligations.length||
      e.obligations.some(item=>!/^([DX])\d{2}$/u.test(item.id)||!known.has(item.id)||!['complete','partial'].includes(item.coverage)||typeof item.proof!=='string'||item.proof.trim().length<24))
    fail('invalid technical obligation '+e.id);
  }
 }
 const variants=id=>fixtureLinks.get(id)??[];
 const technical=id=>evidence.entries.flatMap(e=>(e.obligations??[]).filter(o=>o.id===id).map(o=>({evidence:e.id,coverage:o.coverage,proof:o.proof})));
 const mapped=id=>variants(id).length?'PARTIALLY_MAPPED':'NOT_MAPPED';
 const slots=['baseline','conversational','structural','boundary'];
 const taskSlots=active.flatMap(t=>slots.map(variant=>({id:t.id+'/'+variant,task:t.id,variant,fixtures:variants(t.id).filter(v=>v.variant===variant),status:variants(t.id).some(v=>v.variant===variant)?'PARTIAL_ORACLE_NOT_ACCEPTED':'NOT_AUTHORED'})));
 const missingTaskSlots=taskSlots.filter(s=>s.status==='NOT_AUTHORED').length;
 return {version:'cashneuro-analyzer-r11-acceptance/1',paidCalls:0,
  minimumVariants:{task:4,dialogue:2,independentOpen:120},status,taskSlots,authoringProgress:{requiredTaskSlots:taskSlots.length,missingTaskSlots,partiallyMappedTaskSlots:taskSlots.length-missingTaskSlots,independentOpenAuthored:0,independentOpenRequired:120,dialoguesAccepted:0},
  requiredVariants:['baseline','conversational','structural','boundary'],requiredLayers:['static','finance','local','model','compiler','synthetic_http','fresh_live','browser','resource_security'],
  publicOpenScenarios:[...fixtureLinks].filter(([id])=>/^O\d{3}$/u.test(id)).map(([id,fixtures])=>({id,fixtures,independent:false,live:status})),technicalEvidence:evidence.entries.map(e=>({...e,status:'MAPPED_NOT_EXECUTED_IN_MANIFEST'})),publicFixtures:publicFixtures.map(f=>({id:f.id,sha256:f.sha256,dataSet:f.dataSet,corpus:f.corpus,...(f.execution?{execution:f.execution}:{}),scenarios:f.scenarios.length,turns:f.scenarios.reduce((n,s)=>n+s.turns.length,0)})),openExamples:openExamples.map(x=>({...x,fixtures:variants(x.id),technical:technical(x.id),live:status})),
  active:active.map(({id,cells,priority})=>({id,priority,question:cells[0],sourceEvidence:cells.slice(1),
   localEvidence:linked.get(id)??[],executableOracle:mapped(id),authoredVariants:variants(id).length,fixtures:variants(id),live:status})),
  deferred:tasks.filter(row=>row.priority==='P2').map(t=>t.id),
  dialogs:dialogs.map(d=>({...d,executableOracle:mapped(d.id),authoredVariants:variants(d.id).length,fixtures:variants(d.id),technical:technical(d.id),live:status})),
  standardQuestions:standardQuestions.map(q=>({...q,fixtures:variants(q.id),live:status})),standardDialogs:standardDialogs.map(d=>({...d,fixtures:variants(d.id),live:status}))};
}

if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const r11=process.argv.length===3&&process.argv[2]==='--r11-manifest';
  if(process.argv.length!==2&&!r11) throw new Error('ANALYZER_COVERAGE_OFFLINE_ONLY');
  const matrix=JSON.parse(await readFile(coverageUrl,'utf8'));
  const result=await validateCoverage(matrix,await readFile(sourceUrl,'utf8'));
  if(r11)console.log(JSON.stringify(await r11AcceptanceManifest(matrix)));
  else console.log(`Analyzer V2 inventory: ${result.tasks} tasks, ${result.dialogs} dialogs; ${result.candidates} source candidates, ${result.missing} explicit gaps; no model calls, no acceptance claim`);
}
