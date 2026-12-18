import assert from 'node:assert/strict';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { isIssuedRecognitionLoanScheduleViewSource, proveRecognitionLoanScheduleViewSource } from '../src/analyzer-recognition-loan-schedule-view-source.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const question='Покажи график платежей и процентов';
const basis:JsonObject={ownerId:'owner',chatId:'chat',chatEpoch:'chat-epoch',generation:'gen',dataRevision:'7',
  accessRevision:'3',erasureRevision:'0',globalRevision:2,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
  registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const allowance=(count=65536)=>recognitionWorkBudget(1000,()=>0,count);
function source(text:string,override:JsonObject=basis,entities:{name:string;role:string;id:string}[]=[]){
  const basisDigest=recognitionDigest(override);
  const x=issueRecognitionExtractionSource({requestId:'synthetic-view',sourceDigest:recognitionDigest(text),basisDigest},text,
    {basisDigest,complete:true,entities},allowance());
  assert.equal(x.status,'issued',text);
  return x.source;
}

test('schedule requests keep original chart, payment and interest spans without issuing a result or a plan',()=>{
  for(const text of [question,'Покажите график платежей и процентов.',
    'Отобрази график платежей и процентов без пересчёта',
    '  ПОКАЖИ ГРАФИК\u202fПЛАТЕЖЕЙ И ПРОЦЕНТОВ  ']){
    const s=source(text),r=proveRecognitionLoanScheduleViewSource(s,basis,allowance());
    assert.equal(r.status,'candidate',text+' '+JSON.stringify(r));
    const {candidate:c}=r;
    assert.equal(isIssuedRecognitionLoanScheduleViewSource(c,s,basis),true);
    assert.deepEqual(c.frame,s.frame);
    assert.deepEqual(c.presentation,{format:'chart',detail:'normal'});
    assert.equal(c.requires,'unique_current_verified_native_loan');
    assert.deepEqual(c.display,{
      owner:'loan',executionKey:'exec:compute:loan:loan',variant:'registered',sourceOutput:'result.display',
      lexicalOutput:'loan.payment_schedule',rowLocator:'rows',axis:{field:'month',unit:'relative_month'},
      series:[{field:'paymentMinor',unit:'RUB_minor'},{field:'interestMinor',unit:'RUB_minor'}],referenceEligible:false,
    });
    const read=(id:keyof typeof c.spans)=>{
      const span=c.spans[id];return span&&text.slice(span.start,span.end);
    };
    assert.deepEqual(['chart','payment','interest'].map(key=>read(key as keyof typeof c.spans)?.toLowerCase()),['график','платежей','процентов']);
    assert.equal(read('explicitView'),text.includes('без пересчёта')?'без пересчёта':undefined);
    assert.deepEqual(Object.keys(c).sort(),['display','frame','kind','presentation','requires','spans']);
    assert.ok(Object.isFrozen(c.spans.payment)&&Object.isFrozen(c.display.series));
  }
});

test('missing, broader, effect-bearing or dimensionally ambiguous utterances have no issued chart candidate',()=>{
  for(const text of [
    'Покажи график платежей','Покажи график процентов','Покажи график процентов и платежей',
    'Покажи график платежей или процентов','Покажи график платежей и процентной ставки',
    'Покажи график платежей и процентов с января','Покажи график платежей и процентов по этому кредиту',
    'Покажи график платежей и процентов за 18 месяцев','Покажи график платежей и 12 процентов',
    'Рассчитай график платежей и процентов','Не покажи график платежей и процентов',
    'Проверь график платежей и процентов','Покажи «график платежей и процентов»',
    'Покажи график платежей и процентов, затем заплати','Покажи график платежей и процентов без пересчёта комиссии',
    'Покажи график платежей и процентов в таблице','Покажи график платежей и процентов; отчёт по счету',
    'Покажи график платежей\nи процентов','Покажи: график платежей и процентов',
  ]){
    assert.equal(proveRecognitionLoanScheduleViewSource(source(text),basis,allowance()).status,'unresolved',text);
  }
  for(const name of ['график','Платежей','процентов']){
    assert.equal(proveRecognitionLoanScheduleViewSource(source(question,basis,[{name,role:'account',id:'entity'}]),basis,allowance()).status,'unresolved',name);
  }
});

test('wrong basis, copied source or proof, retirement and work exhaustion never become chart authority',()=>{
  const s=source(question),r=proveRecognitionLoanScheduleViewSource(s,basis,allowance());
  assert.equal(r.status,'candidate');
  assert.equal(isIssuedRecognitionLoanScheduleViewSource(structuredClone(r.candidate),s,basis),false);
  assert.equal(isIssuedRecognitionLoanScheduleViewSource(r.candidate,source(question),basis),false);
  assert.equal(proveRecognitionLoanScheduleViewSource(structuredClone(s),basis,allowance()).status,'unresolved');
  assert.equal(proveRecognitionLoanScheduleViewSource(s,{...basis,chatId:'other'},allowance()).status,'unresolved');
  assert.equal(isIssuedRecognitionLoanScheduleViewSource(r.candidate,s,{...basis,erasureRevision:'1'}),false);
  assert.deepEqual(proveRecognitionLoanScheduleViewSource(s,basis,allowance(1)),{status:'unresolved',reason:'work_limit'});
  for(const bad of [{...basis,globalScope:'restricted'}, {...basis,registryHash:'b'.repeat(64)}]){
    assert.equal(proveRecognitionLoanScheduleViewSource(source(question,bad),bad,allowance()).status,'unresolved');
  }
  retireRecognitionExtractionSource(s);
  assert.equal(isIssuedRecognitionLoanScheduleViewSource(r.candidate,s,basis),false);
});
