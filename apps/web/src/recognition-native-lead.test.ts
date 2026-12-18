import {describe,expect,it} from 'vitest';
import {calculateFinancial,calculatorText} from '../../../packages/analyzer/src/calculators';
import type {Answer} from '../../../packages/analyzer/src/types';
import {recognitionNativeLead} from './recognition-native-lead';

const goal=calculateFinancial({kind:'goal_term',targetRubles:'500',initialRubles:'100',annualRatePercent:'0',monthlyAdditionRubles:'100'});
const loan=calculateFinancial({kind:'loan',principalRubles:'120000',annualRatePercent:'0',months:12,payment:'annuity'});
const deposit=calculateFinancial({kind:'deposit',principalRubles:'500',annualRatePercent:'12',months:2,capitalization:false});
const answer=(value:typeof goal, text=calculatorText(value)):Answer=>({mode:'deterministic',text,calculation:value,registryVersion:'test'});

describe('exact native presentation lead',()=>{
 it('keeps canonical scenario cautions prominent without repeating the metric grid',()=>{
  const assumptions=goal.assumptions.join(' '),original=answer(goal,calculatorText(goal)+' '+assumptions);
  expect(recognitionNativeLead(original)).toEqual({text:assumptions,showAssumptionsInDetails:false});
  expect(original.text).toContain('Итог накоплений');
 });
 it('does not suppress extra disclosures or explicitly requested presentation',()=>{
  const defaultText=calculatorText(goal)+' '+goal.assumptions.join(' ');
  expect(recognitionNativeLead(answer(goal,defaultText+' Ещё одно важное ограничение.'))).toBeNull();
  expect(recognitionNativeLead({...answer(goal,defaultText),presentation:{format:'table',detail:'normal'}})).toBeNull();
 });
 it('preserves loan method/term/nonofficial wording and leaves deposit totals intact',()=>{
  expect(recognitionNativeLead(answer(loan))?.text).toBe('Расчётная модель кредита. Аннуитетный платёж, срок 12 мес. Это не официальный график банка.');
  expect(recognitionNativeLead(answer(deposit))).toBeNull();
 });
});
