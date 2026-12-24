import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
import {monthlyContract,dailyContract} from './recognition-stated-deposit-contract-examples.ts';
import {debtComparison} from './recognition-debt-strategies-examples.ts';
import {issueFlatTermsFrame} from '../src/analyzer-recognition-flat-terms-frame.ts';
import {structuredSourceTerms} from '../src/analyzer-recognition-structured-terms.ts';
import {issueRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionWire,recognitionDigest,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {bindRecognitionCalculatorQuery} from '../src/analyzer-recognition-calculator-binding.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
const approved=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url),'utf8')).scenarios as {id:string;turns:{text:string}[]}[];
const text=(id:string)=>approved.find(s=>s.id===id)!.turns[0]!.text;
const rehead=(s:string,title:string)=>'Подсчитай '+title+s.slice(s.indexOf(':'));
const bond=rehead(text('bond-cashflows'),'денежный поток облигации'),portfolio=rehead(text('portfolio-cashflows'),'прогноз портфеля');
const alternatives='Подсчитай варианты экономии: сумма 10000 рублей; первый процент 10%; второй процент 20%; третий процент 30%';
const debts=rehead(debtComparison,'очередность погашения долгов'),month=rehead(monthlyContract,'досрочное закрытие по месяцам'),day=rehead(dailyContract,'досрочное закрытие по дням');
const rows=[
 [alternatives,'savings_alternatives','saving_3','300000'],[debts,'debt_strategies','label:Сначала дорогие · проценты','2759'],
 [month,'deposit_contract_monthly','ending','1330000'],[day,'deposit_contract_daily','ending','3981680'],
 [portfolio,'portfolio_cashflow','ending','6690000'],[bond,'bond_cashflow','net_result','39000'],
] as const;
registerStockFinancialScenarios('source-bound structure: fixed indices, ordered rows, nested schedules and explicit relations',rows,[
 alternatives.replace('второй процент 20%; ',''),debts.replace('долг 2','долг 1'),
 month.replace('месяц 2 →','месяц 1 →'),day.replace('движения перед начислением со дня открытия до дня закрытия не включительно; ',''),
 portfolio.replace('2: -10%','2: 10 рублей'),bond+'; затем возьми доход из предыдущего расчёта',
],39769);
test('registry structural witnesses conserve source leaves, units, row order and intervals (including equal money values)',()=>{
 const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'b'.repeat(64),checkpointHead:null,checkpointMac:null};
 const b=()=>recognitionWorkBudget(1000,()=>0,65536);
 for(const [q,owner] of [...rows,[bond.replace('2026-01-01 40 рублей','2026-01-01 50 рублей'),'bond_cashflow'] as const]){
  const frame={requestId:owner,sourceDigest:recognitionDigest(q),basisDigest:recognitionDigest(basis)},s=issueRecognitionExtractionSource(frame,q,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());
  assert.equal(s.status,'issued');const h=issueFlatTermsFrame(s.source,basis,b(),'current_local');assert.ok(h,owner);
  const p=bindRecognitionCalculatorQuery(s.source,basis,b());assert.equal(p.status,'proven',owner+' '+JSON.stringify(p));
  const pars=p.node.parameters!,wire=p.expectedTask.parameters as JsonObject,obs=p.obligations;
  const check=(o:typeof obs)=>structuredSourceTerms(s.source,h,pars,wire,o,b());
  const tree=check(obs);assert.ok(tree,owner);assert.ok(tree.roots.length);
  const leaf=obs.find(v=>v.atom.path.includes(0)&&typeof v.atom.normalized==='string'&&v.atom.unit!==null)!;
  assert.ok(leaf);const key=(x:typeof leaf)=>JSON.stringify(x.atom.path),path=key(leaf);
  assert.equal(check(obs.filter(o=>key(o)!==path)),null,'parent summaries cannot fill an absent leaf');
  assert.equal(check(obs.map(o=>key(o)===path?{...o,atom:{...o.atom,unit:'unregistered_unit'}}:o)),null);
  if(owner==='bond_cashflow'&&q.includes('2026-01-01 50 рублей')){
   const rowsFor=(i:number)=>obs.filter(o=>o.atom.path.join('|')===['parameters','bond.coupons',i,'bond.coupons.amount'].join('|'));
   const a=rowsFor(0),d=rowsFor(1);assert.ok(a.length&&a.length===d.length);assert.equal(a[0]!.atom.normalized,d[0]!.atom.normalized);
   assert.equal(check(obs.map(o=>{const ix=d.indexOf(o);return ix<0?o:{...o,start:a[ix]!.start,end:a[ix]!.end};})),null);
  }
  if(owner==='savings_alternatives'){
   const by=(idx:number)=>obs.filter(o=>o.atom.path.at(-1)===idx),one=by(0),two=by(1);
   const shift=(o:typeof leaf,from:typeof one,to:typeof one)=>{const j=from.indexOf(o);return j<0?o:{...o,start:to[j]!.start,end:to[j]!.end};};
   assert.equal(check(obs.map(o=>shift(o,two,one))),null,'a second index cannot spend the same source spans');
   assert.equal(check(obs.map(o=>one.includes(o)?shift(o,one,two):shift(o,two,one))),null,'reordered physical witnesses');
  }
 }
});
