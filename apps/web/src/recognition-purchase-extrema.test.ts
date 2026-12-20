import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,test} from 'vitest';
import {recognitionCategoryMessage} from '../test/recognition-category-message';
import {RecognitionPurchaseExtrema} from './RecognitionPurchaseExtrema';
const w={generation:'test-workspace',revision:'2'};
test('authenticated matching extrema are plain text; stale or unsigned messages never expose the actual purchases',()=>{
 const m=recognitionCategoryMessage(w),text='Самая большая покупка: 72,50 ₽. Совпадений: 2. Продукты; Продукты.';
 delete m.answer.categoryGroups;m.answer.purchaseExtrema={version:'cashneuro-purchase-extrema/1',statistic:'max',matchCount:2,
 rows:[1,2].map(()=>({day:'2023-10-15',label:'Продукты',amountMinor:'7250'}))};m.answer.text=text;
 const render=(m0:import('../../../packages/analyzer/src/types').Message,w0=w)=>renderToStaticMarkup(createElement(RecognitionPurchaseExtrema,{message:m0,workspace:w0}));
 expect(render(m)).toContain(text);expect(render(m)).not.toMatch(/<button|<a[ >]|<svg/u);
 const {recognitionDisplay:_,...unsigned}=m;expect(render(unsigned)).not.toContain('Продукты');
 expect(render(m,{...w,generation:'other'})).not.toContain('72,50');
});
