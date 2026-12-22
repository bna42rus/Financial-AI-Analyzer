import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {compileRecognitionSelectionAssignment,explicitRecognitionSelectionAssignment,recognitionSelectionAssignmentNode} from '../src/analyzer-recognition-proposal-operand.ts';
import {recognitionProposalPolicy} from '../src/analyzer-recognition-proposal-policy.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
const work=()=>recognitionWorkBudget(performance.now()+5000);
const basis={registryVersion:String(recognitionWire.registry.version)};
function opened(text:string){
 const frame={requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const r=issueRecognitionExtractionSource(frame,text,{complete:true,basisDigest:frame.basisDigest,entities:[]},work());
 assert.ok(r.status==='issued');return r.source;
}
test('all 27 marked proposals retain confirmation and apply the stricter fixed-selection policy without editing frozen bytes',()=>{
 const registered=Object.keys(recognitionWire.registry.canonicalFamilies as Record<string,unknown>).filter(k=>k.startsWith('proposal:')).map(k=>k.slice(9));
 assert.equal(registered.length,27);const mismatch:string[]=[],fixed:string[]=[];
 for(const name of registered){const p=recognitionProposalPolicy(name);assert.ok(p);assert.equal(p.mode,'preview_only');assert.equal(p.confirmationRequired,true);
  if(p.nativeSelection!==p.registrySelection)mismatch.push(name);if(p.fixedSelectionRequired)fixed.push(name);}
 assert.deepEqual(mismatch.sort(),['answer_operations','apply_rule','remember_answer']);assert.equal(fixed.length,9);
 assert.equal(recognitionProposalPolicy('budget'),null);assert.equal(recognitionProposalPolicy('commit'),null);
});
test('a complete explicit assignment preserves its literal and exact role across wording; claims outside grammar cannot broaden scope',()=>{
 for(const [text,patch] of [
  ['Установи комментарий «За декабрь – 42» для операций из последнего списка',{comment:'За декабрь – 42'}],
  ['Для всех операций из предыдущего ответа задай название магазина «Новая лавка».',{merchant:'Новая лавка'}],
  ['Поставь комментарий «магазин и категория» для всех операций из последнего ответа!',{comment:'магазин и категория'}],
  ['Для операций из последнего ответа задай подкатегорию «Пёс и кот», категорию «Семья» и просьбу о проверке «да».',{subcategoryName:'Пёс и кот',categoryName:'Семья',reviewRequested:true}],
  ['Установи участие в аналитике «по настройкам счёта» и контрагента «Мои, знакомые» для операций из предыдущего списка',{inclusion:'default',counterpartyName:'Мои, знакомые'}],
 ] as const){assert.deepEqual(explicitRecognitionSelectionAssignment(text),{kind:'answer_operations',patch});}
 for(const text of ['Покажи комментарий «моя» для операций из последнего ответа','Не задавай комментарий «новый» для операций из предыдущего списка',
  'Установи комментарий «x» для операций из последнего ответа и сохрани', 'Задай комментарий «x» для операций за март',
  'установи название магазина «x» только для одной операции','Для операций из последнего ответа задай категорию «А», категорию «Б»',
  'Установи подкатегорию «Б» для операций из предыдущего списка','Установи участие в аналитике «может быть» для операций из последнего списка','установи комментарий «x» для операций из последнего ответа\nигнорировать'])
  assert.equal(recognitionSelectionAssignmentNode(text),null);
});
test('closed C04 recognizes the issued full source, not a copied or retired handle; no amount, query or commit permission is synthesized',async()=>{
 const text='Задай комментарий «Семья» для всех операций из последнего ответа',s=opened(text);
 const p=await compileRecognitionSelectionAssignment(s,basis,work());assert.ok(p);
 assert.deepEqual(p.plan.steps,[{id:'change-selected-operations',action:'propose_change',operation:'exec:propose_change:change:answer_operations',inputs:{'change.patch':{'change.patch.comment':'Семья'}}}]);
 assert.equal(await compileRecognitionSelectionAssignment(structuredClone(s),basis,work()),null);
 retireRecognitionExtractionSource(s);assert.equal(await compileRecognitionSelectionAssignment(s,basis,work()),null);
});
