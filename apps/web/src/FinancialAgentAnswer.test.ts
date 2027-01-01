import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {FinancialAgentAnswer} from './FinancialAgentAnswer';
import {agentVersion} from '../../../packages/analyzer/src/agent/contracts';
it('keeps each variant with its facts, assumptions visible, routine basis collapsed',()=>{
 const html=renderToStaticMarkup(createElement(FinancialAgentAnswer,{disabled:false,onStep:()=>{},advice:{version:agentVersion,status:'complete',sources:[],nextSteps:[],unresolved:[],basisNotes:['История неполна'],blocks:[
 {kind:'conclusion',text:'Первый пример'},{kind:'explanation',text:'Вариант 1 · Итог: 12 600 ₽.'},{kind:'conclusion',text:'Второй пример'},{kind:'explanation',text:'Вариант 2 · Итог: 15 600 ₽.'},{kind:'limitation',text:'Условия сценария: ставка 8%.'}]}}));
 expect(html.indexOf('Первый пример')).toBeLessThan(html.indexOf('12 600'));
 expect(html.indexOf('12 600')).toBeLessThan(html.indexOf('Второй пример'));expect(html.indexOf('Второй пример')).toBeLessThan(html.indexOf('15 600'));
 expect(html.match(/Условия сценария/g)).toHaveLength(1);expect(html.indexOf('Условия сценария')).toBeLessThan(html.indexOf('<details>'));expect(html).toContain('<details><summary>На чём основан вывод</summary>');
});
it('separates an official directory from cited findings and never activates unsafe links',()=>{
 const html=renderToStaticMarkup(createElement(FinancialAgentAnswer,{disabled:false,onStep:()=>{},advice:{version:agentVersion,status:'partial',sources:[],furtherReading:[{title:'Официальный раздел',url:'https://www.cbr.ru/faq/bank_s/',retrievedAt:'2027-01-01T00:00:00Z'},{title:'Небезопасный адрес',url:'javascript:x',retrievedAt:'2027-01-01T00:00:00Z'}],nextSteps:[],unresolved:[],blocks:[{kind:'conclusion',text:'Числовое правило не подтверждено.'}]}}));
 expect(html).toContain('<details><summary>Где проверить</summary>');expect(html).toContain('href="https://www.cbr.ru/faq/bank_s/"');expect(html).not.toContain('href="javascript:');expect(html).not.toContain('Источники (');expect(html).toContain('noopener noreferrer');
});
