import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateExpression,expressionDraft,expressionPatch,expressionResultText} from '../src/next/financial-expression.ts';
import type {ExpressionInput,FormulaVariable} from '../src/next/financial-expression.ts';
const v=(key:string,unit:FormulaVariable['unit'],value:string):FormulaVariable=>({key,label:key,unit,value});
const calc=(formulaExpression:string,formulaVariables:FormulaVariable[],formulaOutput?:ExpressionInput['formulaOutput'])=>calculateExpression({kind:'financial_expression',formulaName:'Проверка',formulaExpression,formulaVariables,...(formulaOutput?{formulaOutput}:{})});
test('exact power, precedence, signed exponent and money rounding',()=>{
 const compound=calc('a*(1+r)^n',[v('a','money','10000'),v('r','percent','1'),v('n','number','12')]);
 // 10000 * (101/100)^12 = 11268.250301319697... rubles.
 assert.equal(compound.metrics[0]?.value,'1126825');
 assert.equal(calc('-a^2',[v('a','number','3')]).metrics[0]?.value,'-90000');
 assert.equal(calc('a^2^3',[v('a','number','2')]).metrics[0]?.value,'2560000');
 assert.equal(calc('a^-2',[v('a','number','2')]).metrics[0]?.value,'2500');
 assert.equal(calc('a^2/b',[v('a','money','10'),v('b','money','5')]).metrics[0]?.value,'2000');
 assert.throws(()=>calc('a^n',[v('a','money','10'),v('n','number','2')]),/CUSTOM_FORMULA_DIMENSION_MISMATCH/);
 assert.throws(()=>calc('a^n',[v('a','number','2'),v('n','number','61')]),/CALCULATOR_INPUT_INVALID/);
 assert.throws(()=>calc('a^n',[v('a','number','2'),v('n','number','0.5')]),/CALCULATOR_INPUT_INVALID/);
 assert.throws(()=>calc('a^-1',[v('a','number','0')]),/CUSTOM_FORMULA_ZERO_DENOMINATOR/);
});
test('conditional banking thresholds and guarded division are exact and dimensional',()=>{
 const inputs=(amount:string)=>[v('a','money',amount),v('b','money','10000'),v('c','money','0'),v('r','percent','2')];
 for(const [amount,fee] of [['9999.99','0'],['10000','0'],['10000.01','20000'],['15000','30000']])
  assert.equal(calc('if(a<=b,c,a*r)',inputs(amount)).metrics[0]?.value,fee);
 assert.equal(calc('abs(a-b)',[v('a','money','20'),v('b','money','30')]).metrics[0]?.value,'1000');
 const quotient=calc('if(b==z,0,a/b)',[v('a','money','100'),v('b','money','0'),v('z','money','0')]);
 assert.equal(quotient.metrics[0]?.value,'0');
});
test('conditional rejects mismatched branches even if inactive and code execution',()=>{
 assert.throws(()=>calc('if(a<b,a,r)',[v('a','money','10'),v('b','money','20'),v('r','number','2')]),/CUSTOM_FORMULA_DIMENSION_MISMATCH/);
 assert.throws(()=>calc('if(a<1,a,a)',[v('a','money','10')]),/CUSTOM_FORMULA_DIMENSION_MISMATCH/);
 assert.throws(()=>calc('a**2',[v('a','number','2')]),/CALCULATOR_INPUT_INVALID/);
 assert.throws(()=>calc('eval(a)',[v('a','number','2')]),/CALCULATOR_INPUT_INVALID/);
 const draft=expressionDraft('Пользовательская формула «Комиссия»: формула if(a<=b,c,a*r); переменные A (сумма, рубли) = 15000 | B (порог, рубли) = 10000 | C (нулевая комиссия, рубли) = 0 | R (ставка, %) = 2');
 assert.ok(draft);assert.equal(draft.values.formulaExpression,'if(a<=b,c,a*r)');
 const x=calculateExpression({kind:'financial_expression',...draft.values});
 assert.match(expressionResultText(x),/300,00 ₽/u);
 const edited=expressionPatch('Теперь сумма 5000 рублей',draft.values);
 assert.equal(edited.kind,'resolved');
});

test('structural formula revision keeps old values, admits explicitly typed new variables and rejects unknown ones',()=>{
 const known={formulaName:'комиссия',formulaExpression:'a*r',formulaVariables:[{key:'a',label:'сумма',unit:'money',value:'15000.00'},{key:'r',label:'ставка',unit:'percent',value:'2'}]};
 const revised=expressionPatch('Теперь формула a*r/2',known);
 assert.equal(revised.kind,'resolved');
 if(revised.kind!=='resolved')return;
 assert.deepEqual(revised.edits.map(e=>[e.field,e.value]),[['formulaExpression','a*r/2']]);
 assert.equal(expressionPatch('Измени формулу на a*r+c',known).kind,'conflict');
 const addition=expressionPatch('Замени формулу на a*r+c; переменные C (надбавка, рубли) = 100',known);
 assert.equal(addition.kind,'resolved');
 if(addition.kind!=='resolved')return;
 const input={kind:'financial_expression',...known,...Object.fromEntries(addition.edits.map(e=>[e.field,e.value]))};
 assert.equal(calculateExpression(input).metrics[0]?.value,'40000');
 assert.deepEqual((input as ExpressionInput).formulaVariables.slice(0,2),known.formulaVariables);
 assert.equal(expressionPatch('Теперь формула a*r; переменные A (сумма, число) = 15000',known).kind,'conflict');
 assert.equal(expressionPatch('Теперь формула a*r+c; переменные C (надбавка, число) = 100',known).kind,'conflict');
 assert.equal(expressionPatch('Теперь формула a*r и удали операции',known).kind,'conflict');
 const removed=expressionPatch('Пересчитай по формуле a',known);
 assert.equal(removed.kind,'resolved');
 if(removed.kind==='resolved')assert.deepEqual(removed.edits.find(e=>e.field==='formulaVariables')?.value,[known.formulaVariables[0]]);
 const noValue=expressionPatch('Измени формулу на a*r+c; новые переменные C (надбавка, рубли)',known);
 assert.equal(noValue.kind,'resolved');
 if(noValue.kind==='resolved')assert.deepEqual((noValue.edits.find(e=>e.field==='formulaVariables')?.value as FormulaVariable[]).at(-1),{key:'c',label:'надбавка',unit:'money'});
 assert.equal(expressionPatch('Теперь формула a*r; результат в процентах',known).kind,'conflict');
});
test('alternate explicit expression declarations are parsed as complete source',()=>{
 const draft=expressionDraft('Вычисли показатель «Комиссия»: формула a*r; где A (сумма, рубли) = 15000 руб. | R (ставка, %) = 2');
 assert.ok(draft);assert.equal(calculateExpression({kind:'financial_expression',...draft.values}).metrics[0]?.value,'30000');
 assert.equal(expressionDraft('Вычисли показатель «Комиссия»: формула a*r; где A (сумма, рубли) = 15000 | R (ставка, %) = 2 и удали операции'),null);
});

import {sourceGroundedExpressionEdits,semanticExpressionSignal} from '../src/next/financial-expression.ts';
import {calculatorDraft} from '../src/next/calculation.ts';
import type {CalculationParameters} from '../src/next/intent.ts';
test('semantic translation admits only source-grounded typed literals, never an invented fee or threshold',()=>{
 const source='Рассчитай комиссию. Сумма операции 15 000 рублей; порог 10 000 рублей; ставка 2%. Если сумма не больше порога, комиссия нулевая; иначе процент берётся со всей суммы.';
 const formula='if(a<=b,a*0,a*r)';
 const variables=[{key:'a',label:'сумма операции',unit:'money',value:'15000'},{key:'b',label:'порог',unit:'money',value:'10000'},{key:'r',label:'ставка',unit:'percent',value:'2'}];
 const edits=(vars:unknown=variables,expression=formula,quote=source)=>[{field:'formulaName',op:'set',value:'комиссию',quote:source},{field:'formulaExpression',op:'set',value:expression,quote},{field:'formulaVariables',op:'set',value:vars,quote:source}];
 assert.equal(semanticExpressionSignal(source),true);
 assert.equal(expressionDraft(source),null);
 assert.equal(sourceGroundedExpressionEdits(source,{},edits()),true);
 const plan=calculatorDraft({calculator:'financial_expression',edits:edits()} as CalculationParameters,source);
 assert.ok(plan.input);assert.equal(calculateExpression(plan.input).metrics[0]?.value,'30000');
 assert.equal(sourceGroundedExpressionEdits(source,{},edits(variables.map(v=>v.key==='b'?{...v,value:'12000'}:v))),false);
 assert.equal(sourceGroundedExpressionEdits(source,{},edits(variables.map(v=>v.key==='a'?{...v,value:'10000'}:v))),false);
 assert.equal(sourceGroundedExpressionEdits(source,{},edits(variables.map(v=>v.key==='r'?{...v,unit:'number'}:v))),false);
 assert.equal(sourceGroundedExpressionEdits(source,{},edits(variables,'if(a<=b,a*0,a*r*7)')),false);
 assert.equal(sourceGroundedExpressionEdits(source,{},edits(variables,formula,'Если сумма не больше порога')),false);
 assert.equal(sourceGroundedExpressionEdits(source+' Удали операции.',{},edits()),false);
 assert.throws(()=>calculatorDraft({calculator:'financial_expression',edits:edits(variables.map(v=>v.key==='r'?{...v,value:'9'}:v))} as CalculationParameters,source),/TASK_EVIDENCE_MISSING/);
 // Literal checks do not prove tariff semantics: both mathematically valid
 // alternative conditions require the independent reviewer to decide.
 assert.equal(sourceGroundedExpressionEdits(source,{},edits(variables,'if(a<b,a*0,a*r)')),true);
});

test('semantic signed evidence never turns Unicode minus into a positive balance',()=>{
 const source='Рассчитай показатель: начальный баланс −100 рублей; изменение 20 рублей; сложи баланс и изменение.';
 const edits=[{field:'formulaName',op:'set',value:'показатель',quote:source},{field:'formulaExpression',op:'set',value:'a+b',quote:source},{field:'formulaVariables',op:'set',value:[{key:'a',label:'начальный баланс',unit:'money',value:'-100'},{key:'b',label:'изменение',unit:'money',value:'20'}],quote:source}];
 assert.equal(sourceGroundedExpressionEdits(source,{},edits),true);
 const wrong=structuredClone(edits);(wrong[2]!.value as FormulaVariable[])[0]!.value='100';
 assert.equal(sourceGroundedExpressionEdits(source,{},wrong),false);
});
