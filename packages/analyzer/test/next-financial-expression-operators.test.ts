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
