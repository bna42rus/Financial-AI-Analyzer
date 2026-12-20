import {describe,expect,it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {ReportResult,ReportSection} from '../../../packages/analyzer/src/report';
import {AnalyzerReport,verifiedReportLead} from './AnalyzerReport';
import type {FinanceState} from './finance-client';

const workspace={generation:'current-generation',revision:'7'} as FinanceState;
const answer=(text:string)=>({text,mode:'deterministic' as const,registryVersion:'analyzer/5'});
const report=(sections:ReportSection[]):ReportResult=>({version:'cashneuro-report/1',sections,facts:[],narrative:[]});
const base=report([{index:1,label:'Секция 1',answer:answer('Наблюдалось 120 ₽. Покрытие не полное.')},
 {index:2,label:'Секция 2',answer:answer('Сверен источник. Наблюдалось 150 ₽.')}]);
const joined='Секция 1: Наблюдалось 120 ₽. Покрытие не полное.\nСекция 2: Сверен источник. Наблюдалось 150 ₽.';
const limit='Без подтверждённых значений за оба периода разница недоступна.';
const render=(value=base,verifiedSections=true,historical=false)=>renderToStaticMarkup(createElement(AnalyzerReport,
 {id:'synthetic-report',state:workspace,value,verifiedSections,historical,onOpen:()=>{throw Error('not actionable');}}));

describe('current signed plain report sections',()=>{
 it('renders authoritative section text without any legacy controls or chart',()=>{
  const html=render();expect(html).toContain('aria-label="Секция 1"');expect(html).toContain('Наблюдалось 120 ₽. Покрытие не полное.');
  expect(html).toContain('Сверен источник. Наблюдалось 150 ₽.');expect(html).not.toMatch(/<button|<a |<svg|<table|Как рассчитано|Открыть в Операциях/u);
 });
 it('strips only a literally repeated full prefix and preserves whichever caveat does not belong to a section',()=>{
  expect(verifiedReportLead(joined+'\n'+limit,base,workspace)).toBe(limit);
  expect(verifiedReportLead(joined,base,workspace)).toBe('');
  expect(verifiedReportLead(limit+'\n'+joined,base,workspace)).toBe(limit+'\n'+joined);
  expect(verifiedReportLead(joined.replace('120','125')+'\n'+limit,base,workspace)).toBe(joined.replace('120','125')+'\n'+limit);
  const missing=report([base.sections[0]!,{index:2,label:'Секция 2',error:{code:'UNAVAILABLE',text:'Источник не подтверждён.'}}]);
  expect(verifiedReportLead('Секция 1: Наблюдалось 120 ₽. Покрытие не полное.\nСекция 2: Источник не подтверждён.\n'+limit,missing,workspace)).toBe(limit);
  expect(render(missing)).toContain('role="alert">Источник не подтверждён.');
 });
 it('cannot add plain text from legacy, obsolete, historical or non-display section fields',()=>{
  expect(render(base,false)).not.toContain('120 ₽');expect(render(base,true,true)).not.toContain('120 ₽');
  const expired=report([{...base.sections[0]!,answer:{...base.sections[0]!.answer!,generation:'other',revision:'6'}}]);
  expect(render(expired)).not.toContain('120 ₽');
  const expiredLead=joined.split('\n')[0]!+'\n'+limit;
  expect(verifiedReportLead(expiredLead,expired,workspace)).toBe(expiredLead);
  const changed=report([{...base.sections[0]!,answer:{...base.sections[0]!.answer!,proposal:{} as NonNullable<ReportSection['answer']>['proposal']}}]);
  expect(render(changed)).not.toContain('120 ₽');expect(verifiedReportLead(joined,changed,workspace)).toBe(joined);
 });
});
