import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const directory=new URL('../docs/architecture/analyzer-v2/casebook/',import.meta.url);
const files=['a01-a06','a07-a12','a13-a18','a19-a22','n-active'];
const variants=['baseline','conversational','structural','boundary'];
const normalize=s=>s.normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/\s+/gu,' ').trim().replace(/[.!?]+$/u,'');
const fail=s=>{throw Error('PUBLIC_CASEBOOK_INVALID: '+s);};
export function parseRows(bytes,header){
 const [first,...lines]=bytes.replace(/\r\n/g,'\n').trimEnd().split('\n');
 if(first!==header.join('\t'))fail('header');
 return lines.map(line=>{const cells=line.split('\t');if(cells.length!==header.length||cells.some(c=>!c.trim()||/[\x00-\x1f\x7f]/u.test(c)))fail('row '+cells[0]);return Object.fromEntries(header.map((k,i)=>[k,cells[i]]));});
}
function exactIndex(rows,expected){
 const index=new Map();
 for(const row of rows){if(index.has(row.id))fail('duplicate '+row.id);index.set(row.id,row);}
 if(index.size!==expected.length||expected.some(id=>!index.has(id)))fail('ID coverage');
 return index;
}
export function buildCasebook(manifest,taskRows,dialogueRows){
 if(manifest.active.length!==279||manifest.dialogs.length!==30)fail('source counts');
 const ti=exactIndex(taskRows,manifest.active.map(t=>t.id)),di=exactIndex(dialogueRows,manifest.dialogs.map(d=>d.id));
 const taskCases=manifest.active.flatMap(t=>{
  const row=ti.get(t.id),utterances=[t.question,row.conversational,row.structural,row.boundary];
  if(new Set(utterances.map(normalize)).size!==4)fail('duplicate variant '+t.id);
  return variants.map((variant,i)=>({id:t.id+'/'+variant,task:t.id,priority:t.priority,variant,setup:row.setup,utterance:utterances[i],criteria:i===3?[row.boundaryOracle]:t.sourceEvidence,fixtureLinks:manifest.taskSlots.find(s=>s.id===t.id+'/'+variant)?.fixtures??[],status:'NOT_RUN',oracleStatus:'REQUIRES_CASE_SPECIFIC_EXECUTABLE_GOLD'}));
 });
 const dialogues=manifest.dialogs.flatMap(d=>{
  const row=di.get(d.id),steps=d.steps??[...d.excerpt.matchAll(/^\| [1-4] \| (.+) \|$/gm)].map(m=>m[1].split(' → ')[0]);
  const criteria=d.criteria??[...d.excerpt.matchAll(/^\| [1-4] \| (.+) \|$/gm)].map(m=>m[1].split(' → ').slice(1).join(' → '));
  const alternative=[row.turn1,row.turn2,row.turn3,row.turn4];
  if(steps.length!==4||criteria.some(x=>!x)||!criteria.length||new Set(alternative.map(normalize)).size!==4||JSON.stringify(steps.map(normalize))===JSON.stringify(alternative.map(normalize)))fail('dialogue '+d.id);
  return [steps,alternative].map((turns,i)=>({id:d.id+'/'+(i?'alternative':'baseline'),dialogue:d.id,setup:row.setup,turns,sourceCriteria:criteria,sourceExcerpt:d.excerpt??null,status:'NOT_RUN',oracleStatus:'REQUIRES_CASE_SPECIFIC_EXECUTABLE_GOLD'}));
 });
 return {version:'cashneuro-public-casebook/1',corpus:'public_dev',paidCalls:0,status:'AUTHORED_NOT_ACCEPTED',taskCases,dialogues,standardQuestions:manifest.standardQuestions,standardDialogs:manifest.standardDialogs,openExamples:manifest.openExamples};
}
export function summarizeCasebook(book){
 return {status:book.status,paidCalls:0,taskCases:book.taskCases.length,dialogues:book.dialogues.length,dialogueTurns:book.dialogues.reduce((n,d)=>n+d.turns.length,0),standardQuestions:book.standardQuestions.length,standardDialogs:book.standardDialogs.length,openExamples:book.openExamples.length,taskSlotsWithFixtureLinks:book.taskCases.filter(c=>c.fixtureLinks.length).length,independentHoldout:0};
}
export async function loadPublicCasebook(manifest){
 const names=[...files,'dialogues'];
 const bytes=await Promise.all(names.map(n=>readFile(new URL(n+'.tsv',directory),'utf8')));
 const tasks=bytes.slice(0,-1).flatMap(s=>parseRows(s,['id','setup','conversational','structural','boundary','boundaryOracle']));
 const dialogs=parseRows(bytes.at(-1),['id','setup','turn1','turn2','turn3','turn4']);
 return {...buildCasebook(manifest,tasks,dialogs),sourceHashes:Object.fromEntries(names.map((n,i)=>[n+'.tsv',createHash('sha256').update(bytes[i]).digest('hex')]))};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(process.argv.length!==3||!['--report','--manifest'].includes(process.argv[2]))fail('arguments');
 const {coverageUrl,sourceUrl,validateCoverage,r11AcceptanceManifest}=await import('./analyzer-v2-coverage.mjs');
 const matrix=JSON.parse(await readFile(coverageUrl,'utf8'));
 await validateCoverage(matrix,await readFile(sourceUrl,'utf8'));
 const book=await loadPublicCasebook(await r11AcceptanceManifest(matrix));
 console.log(JSON.stringify(process.argv[2]==='--report'?summarizeCasebook(book):book,null,2));
}
