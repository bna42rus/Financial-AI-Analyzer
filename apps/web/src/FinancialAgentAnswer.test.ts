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
