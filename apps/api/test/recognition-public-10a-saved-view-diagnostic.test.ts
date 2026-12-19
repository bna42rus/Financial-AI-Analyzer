import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {compareSavedViewOverlay} from './recognition-saved-view-diagnostic.ts';
import {recognitionSavedLoanViewPlaceholder} from '../src/analyzer-recognition-saved-view-receipt.ts';
import type {NextRecognitionPublicationReply as Reply} from '../src/analyzer-next-store.ts';

const payload={kind:'loan',principalMinor:'120000',rows:[{month:1,paymentMinor:'61200'}]};
const stored={id:'child',quota:{available:false},result:{status:'planless',planDigest:null,historical:false,replayed:false,understandingCalls:0},
 answer:{text:recognitionSavedLoanViewPlaceholder,mode:'deterministic',generation:'workspace',computedAt:'recorded',registryVersion:'registry',revision:'4'}} as Reply;
const displayed={...stored,answer:{...stored.answer,calculation:payload,presentation:{format:'chart',detail:'normal'},text:'График по сохранённому расчёту.'}} as Reply;
const parent={...displayed,id:'parent',result:{...stored.result,status:'ok',planDigest:'a'.repeat(64)}} as Reply;
test('public overlay must equal the signed native calculation, even when both result modes look valid',()=>{
 const verify=(r:Reply=displayed,s:Reply=stored,p:Reply=parent)=>compareSavedViewOverlay(s,r,p,'loan_payment_interest_chart');
 assert.ok(verify());
 const altered=structuredClone(displayed);
 Reflect.set(altered.answer.calculation!,'principalMinor','120001');
 assert.equal(verify(altered),false);
 assert.equal(verify({...displayed,result:{...displayed.result,understandingCalls:1}}),false);
 assert.equal(verify({...displayed,result:{...displayed.result,planDigest:'b'.repeat(64)}}),false);
 assert.equal(verify({...displayed,answer:{...displayed.answer,revision:'5'}}),false);
 assert.equal(verify({...displayed,answer:{...displayed.answer,presentation:{format:'table',detail:'normal'}}}),false);
 assert.equal(verify({...displayed,answer:{...displayed.answer,referenceEligible:true}} as Reply),false);
 assert.equal(verify(displayed,{...stored,answer:displayed.answer}),false);
 assert.equal(verify(displayed,stored,{...parent,result:{...parent.result,status:'planless'}}),false);
});
