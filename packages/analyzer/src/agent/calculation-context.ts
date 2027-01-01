/** A calculation's editable inputs are not totals, balances or a grant to read
 * operations. Only the last published, single native calculation may be
 * expressly linked. The caller never chooses a chat, revision or history id. */
import {calculatorRublesMinor,parseCalculatorInput} from '../calculators.ts';
import {calculatorFieldLabel} from '../next/local-calculators.ts';
import {conversationPolicy} from './conversation-policy.ts';
import type {State,Environment} from '../next/tasks.ts';
import type {NewFact} from './facts.ts';
export function selectedCalculationInputs(s:State,e:Environment):NewFact[]{
 const t=s.localUserTopic,a=s.history.find(h=>h.handle===s.active&&h.requestId===t?.requestId),policy=conversationPolicy(e.question);
 if(!t?.nativeCalculatorInputs||!a||s.agentLast||s.pending||s.failure||s.running||policy.reset||policy.deny||t.privateReadsDeclined||
  s.scope.ownerId!==e.scope.ownerId||s.scope.chatId!==e.scope.chatId||s.scope.chatEpoch!==e.scope.chatEpoch||s.scope.generation!==e.scope.generation||
  e.accessRevision!==t.accessRevision||e.global.revision!==t.globalRevision||e.dataRevision!==t.dataRevision||a.dataRevision!==e.dataRevision||e.date!==t.date||
  a.kind!=='calculation'&&a.kind!=='loan'||a.goal||a.unresolvedFields?.length||
  a.kind==='loan'&&(a.comparison||a.results.length!==1)||a.kind==='calculation'&&(a.obligationSource||a.input.registrySelection!==undefined))return [];
 // A bare topic hint is not authority to transfer former numbers.
 if(!/(?:^|[^\p{L}])(?:(?:те же|та же|тот же|то же|тому же|при тех же) (?:услови|параметр|сумм|ставк|срок|вклад|кредит|расч[её]т|\d)|прежн[а-яё]+ условия|предыдущ[а-яё]+ (?:расч[её]т|услови)|остальн[а-яё]+ (?:услови|параметр)[а-яё]* (?:остав|сохран|без изменен))/iu.test(e.question))return [];
 const kind=a.kind==='loan'?'loan':a.calculator;
 let verified:ReturnType<typeof parseCalculatorInput>;
 try{verified=parseCalculatorInput({...a.input,kind});}catch{return [];}
 // Do not expose nested schedules, source ids, custom formula variables or
 // free-form text. The native editor owns these; never offer half their state.
 const facts:NewFact[]=[];
 for(const [field,v] of Object.entries(verified)){
  if(field==='kind'||v===undefined||v===null||!Object.hasOwn(a.input,field))continue;
  const label=calculatorFieldLabel(kind,field)??({months:'Срок в месяцах',principalRubles:'Начальная сумма',annualRatePercent:'Годовая ставка',capitalization:'Капитализация',payment:'Вид платежа'} as Record<string,string>)[field];
  if(!label||facts.length>=16)return [];
  const unit=field.endsWith('Rubles')?'money':field.endsWith('Percent')?'percent':field==='months'||field.endsWith('Months')?'months':null;
  const base={method:'input' as const,meaning:'input' as const,sourceKind:'user' as const,coverage:'exact' as const,dependencies:[],sourceRefs:[],label};
  if(unit&&(typeof v==='number'||typeof v==='string')){
   try{facts.push({...base,unit,value:unit==='months'?String(v):calculatorRublesMinor(String(v)),bindKind:kind,bindFields:[field]});}catch{return [];}
  }else if(typeof v==='boolean')facts.push({...base,unit:'text',value:v?'Да':'Нет',outputKey:field.replace(/[A-Z]/gu,c=>'_'+c.toLowerCase())});
  else if(typeof v==='string'&&/^[a-z][a-z_]{0,40}$/u.test(v))facts.push({...base,unit:'text',value:v,outputKey:field.replace(/[A-Z]/gu,c=>'_'+c.toLowerCase())});
  else if(typeof v==='number'&&Number.isSafeInteger(v))facts.push({...base,unit:'count',value:String(v)});
  else return [];
 }
 return facts;
}

/** A labelled replacement of a single native duration. Do not revive the old
 * duration as an alternative operand. Advice/hypotheses, ranges and quotes
 * are not a confirmed edit. Other units use their ordinary typed readers. */
export function durationReplacement(q:string,facts:readonly NewFact[]){
 const dst=facts.filter(f=>f.unit==='months'&&f.bindFields?.length===1);
 if(dst.length!==1||dst[0]!.bindFields![0]!=='months'||/«|"|(?:^|\s)(?:или|либо|если бы|не|через|позже|раньше)(?=\s)/iu.test(q))return;
 const terms=[...q.matchAll(/(?<![\p{L}\d])([1-9]\d{0,2})\s+(месяц(?:а|ев)?|года?|лет)(?!\p{L})/giu)];
 if(terms.length!==1)return;
 const m=terms[0]!,prefix=q.slice(0,m.index).trimEnd();
 if(!/(?:^|[\s,;])(?:на|срок(?:ом)?(?:\s+(?:на|теперь|составит|равен))?)$/iu.test(prefix))return;
 const n=Number(m[1])*(m[2]!.toLowerCase().startsWith('месяц')?1:12);
 return n<=600?{field:'months',unit:'months',value:String(n),quote:m[0]}:undefined;
}

/** Never reissue the only usable *old* value when a current amount or rate
 * conflicts but cannot be assigned to a slot. Equal values are not themselves
 * proof of a role. A known assignment in this turn always takes precedence. */
export function compatiblePreviousInputs(q:string,facts:readonly NewFact[],now:readonly {value:string;unit:string;field:string}[]){
 const unknownMoney=now.filter(i=>i.field==='unassignedMoney'&&i.unit==='money').map(i=>i.value);
 const percentages=[...q.matchAll(/(?<![\p{L}\p{N}.,+-])(\d{1,3}(?:[.,]\d{1,2})?)\s*%/gu)].map(m=>calculatorRublesMinor(m[1]!.replace(',','.')));
 const mismatch=(values:string[],unit:NewFact['unit'])=>values.some(v=>!facts.some(f=>f.unit===unit&&f.value===v)&&!now.some(k=>k.unit===unit&&k.field!=='unassignedMoney'&&k.value===v));
 const noMoney=mismatch(unknownMoney,'money'),noRate=mismatch(percentages,'percent');
 return facts.filter(f=>(f.unit!=='money'||!noMoney)&&(f.unit!=='percent'||!noRate)&&!f.bindFields?.some(field=>now.some(k=>k.field===field||k.field==='input:'+f.bindKind+':'+field)));
}
