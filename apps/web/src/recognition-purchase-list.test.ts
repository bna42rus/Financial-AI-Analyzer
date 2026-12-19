import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,test} from 'vitest';
import type {Message} from '../../../packages/analyzer/src/types';
import {recognitionPurchaseMessage} from '../test/recognition-purchase-message';
import {RecognitionPurchaseList} from './RecognitionPurchaseList';

const workspace={generation:'synthetic',revision:'1'};
const render=(message:Message,basis=workspace)=>renderToStaticMarkup(createElement(RecognitionPurchaseList,{message,workspace:basis}));
const unavailable='Полный список покупок не подтверждён.';
test('explicit typed list: date, whole and expense columns, shares, negative kopecks, zero and no identifiers or controls',()=>{
 const html=render(recognitionPurchaseMessage(workspace));
 expect(html).toContain('<caption>Покупки, учтённые в расходах</caption>');
 expect(html).toContain('<th scope="col">Полная сумма покупки</th><th scope="col">Учтено в расходах</th>');
 expect(html).toContain('<time dateTime="2024-01-25">25.01.2024</time>');
 expect(html).toMatch(/154,99 ₽<\/td><td>39,99 ₽/u);
 expect(html).toMatch(/154,99 ₽<\/td><td>0,00 ₽/u);
 expect(html).toMatch(/120,00 ₽<\/td><td>−0,25 ₽/u);
 expect(html.match(/Расходы: 39,74 ₽/gu)).toHaveLength(1);
 expect(html).not.toMatch(/<button|<a[ >]|data-operation|00000000-|cashneuro-recognition/u);
});
test('all 50 distinct purchases with identical public values remain separate; exact magnitude of min bigint survives presentation',()=>{
 const m=recognitionPurchaseMessage(workspace),row={day:'2024-02-29',purchaseMinor:'9223372036854775808',expenseMinor:'0'};
 Object.assign(m.answer.purchaseList,{rows:Array(50).fill(row),count:50,totalMinor:'0'});
 const html=render(m);
 expect(html.match(/<time /gu)).toHaveLength(50);
 expect(html.match(/92\s233\s720\s368\s547\s758,08 ₽/gu)).toHaveLength(50);
});
test('only an explicitly complete empty list means no matching purchases',()=>{
 const m=recognitionPurchaseMessage(workspace);
 Object.assign(m.answer,{text:'Покупок: 0.',purchaseList:{version:m.answer.purchaseList.version,rows:[],count:0,totalMinor:'0'}});
 expect(render(m)).toContain('нет покупок, подходящих под условие');
 expect(render(m)).not.toContain('<table');
 Object.assign(m.answer,{mode:'unavailable'});
 const html=render(m);expect(html).toContain(unavailable);expect(html).not.toMatch(/нет покупок|Покупок: 0/);
});
test('withhold rows and amounts from stale, unmarked, action-bearing or malformed/partial envelopes',()=>{
 const m=recognitionPurchaseMessage(workspace),list=m.answer.purchaseList,{recognitionDisplay:_,...legacy}=m;
 const row=list.rows[0]!,bad=(purchaseList:unknown)=>({...m,answer:{...m.answer,purchaseList}} as Message);
 const outputs=[
  render(m,{...workspace,revision:'2'}),render(legacy),render({...m,actionId:'private-id'}),
  render({...m,answer:{...m.answer,text:'  '}}),render({...m,answer:{...m.answer,accountCount:1}}),render(bad({...list,version:'future'})),
  render(bad({...list,selectionDigest:'private'})),render(bad({...list,count:1})),render(bad({...list,totalMinor:'0'})),
  render(bad({...list,rows:[...list.rows].reverse()})),
  ...[{day:'2024-02-30'},{day:'2024-01-15\n'},{purchaseMinor:'-1'},{purchaseMinor:'9223372036854775809'},
    {expenseMinor:'-0'},{expenseMinor:'0.25'},{expenseMinor:'1'.repeat(25)},{sourceId:'private'}]
   .map(patch=>render(bad({...list,rows:[{...row,...patch},...list.rows.slice(1)]}))),
  render(bad({...list,count:51,rows:Array(51).fill(row),totalMinor:String(3999*51)})),
 ];
 for(const html of outputs){
  expect(html).toContain(unavailable);
  expect(html).not.toMatch(/<table|₽|Покупок:|private|нет покупок/u);
 }
});
