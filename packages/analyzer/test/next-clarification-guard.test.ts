import {test} from 'node:test';
import assert from 'node:assert/strict';
import {courtesyText} from '../src/next/courtesy.ts';
import {preservesClarification} from '../src/next/clarification-guard.ts';
test('social replies match the whole utterance, not commands or consent',()=>{
 for(const q of ['Спасибо!','Большое спасибо.','Отлично, спасибо','Привет','Доброе утро','До свидания'])assert.ok(courtesyText(q),q);
 for(const q of ['Да','Нет','Ок','Продолжай','Спасибо, а теперь за сентябрь','Привет, рассчитай вклад','Что значит «спасибо»?','Не спасибо','Спасибо за кредит 200000'])assert.equal(courtesyText(q),null,q);
});
test('a pending answer protects known monetary roles, including zero and false',()=>{
 const input={targetRubles:'3500000',initialRubles:'0',capitalization:false};
 const missing=['annualRatePercent','months'];
 assert.ok(preservesClarification(input,missing,[{field:'annualRatePercent',op:'set',value:'10',quote:'10%'}]));
 assert.ok(preservesClarification(input,missing,[{field:'targetRubles',op:'set',value:'3500000.00',quote:'3500000'}]));
 assert.ok(!preservesClarification(input,missing,[{field:'targetRubles',op:'set',value:'50000',quote:'50 тысяч'}]));
 assert.ok(!preservesClarification(input,missing,[{field:'initialRubles',op:'clear'}]));
 assert.ok(!preservesClarification(input,missing,[{field:'capitalization',op:'set',value:true,quote:'да'}]));
});
