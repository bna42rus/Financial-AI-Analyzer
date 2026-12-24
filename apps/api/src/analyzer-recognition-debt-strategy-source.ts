import {hasFlatTermsFrame,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import {trim,fold,split,type S} from './analyzer-recognition-stated-fields.ts';
import {isRecognitionCatalogExpenseLabel} from './analyzer-recognition-entity-source.ts';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {validateRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import type {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';
type Item=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
const terms={balance:['остаток','остаток долга','непогашенная сумма кредита','остаток конкретного долга'],
 rate:['ставка','ставка долга','ставка конкретного долга'],minimum:['минимум','минимальный платеж','минимальный платеж конкретного долга']} as const;
const shape={balance:['loan.debtBalance','RUB'],rate:['loan.debtRate','percent_per_year'],minimum:['loan.minimumPayment','money_per_month']} as const;
const rules={
 fixed:['ставки постоянны и проценты начисляются до платежа','постоянные ставки с начислением перед ежемесячным платежом'],
 budget:['сначала все минимальные платежи затем остаток по выбранной очереди','минимальные платежи по всем долгам затем весь остаток бюджета по приоритету'],
 costs:['без новых долгов и комиссий','комиссий и новых заимствований нет'],
} as const;
/** Two to twelve explicitly enumerated hypothetical debts. Names/ledger selectors
 * never identify debts here. All three cash/rate/payment roles stay in their row;
 * the only shared value is the monthly budget stated for the whole comparison. */
export function proveRecognitionDebtStrategies(source:RecognitionExtractionSource,budget:RecognitionWorkBudget,frame?:FlatTermsFrame){
 if(!isIssuedRecognitionExtractionSource(source))return null;
 const {text:t,lexical,syntax,incomplete}=source.evidence,owner='debt_strategies' as const;
 if(t.length>8000||syntax.length||incomplete.length||!lexical.some(x=>x.kind==='operation'&&x.key===owner))return null;
 const colon=t.indexOf(':'),head=trim(t,0,colon);if(colon<1||head.end<=head.start||/[\p{Cf}\p{Cs}\x00-\x1f]/u.test(t))return null;
 const title=frame&&hasFlatTermsFrame(source,frame)&&frame.colon===colon&&frame.owner===owner?frame.operation:lexical.find(x=>x.kind==='operation'&&x.key===owner&&!x.quoted&&x.end===head.end&&x.start>=head.start&&
  /^(?:посчитай(?:те)?|рассчитай(?:те)?|вычисли(?:те)?|сравни(?:те)?)?$/u.test(fold(t.slice(head.start,x.start))));
 if(!title||lexical.some(x=>x.quoted))return null;
 const shadows=lexical.filter(x=>x.kind==='entity');
 try{
  budget.tick(t.length+lexical.length);const cap=recognitionNativeCalculator(owner);
  if(!cap?.displayOnly||cap.surface.operation!==owner)return null;
  let end=trim(t,colon+1,t.length).end;if(t[end-1]==='.'&&!lexical.some(x=>x.kind==='unit'&&x.end===end))end--;
  const parts=split(t,trim(t,colon+1,end),';',16);if(!parts)return null;
  const parameters:JsonObject={},obs:Item[]=[],debts:JsonObject[]=[],seen=new Set<string>();
  const rowNotes:{index:number;span:S}[]=[],premises=new Map<string,S>();
  const note=(path:(string|number)[],v:JsonValue,s:S,role:string,unit:string|null,kind:Item['atom']['kind']='parameter')=>{
   budget.tick();obs.push({id:'calculator:debt:'+obs.length,...s,atom:{branch:'calculator',owner,kind,path,normalized:v,role,unit,polarity:'positive',scope:'hypothetical'}});};
  note(['action'],'compute',head,'explicit_debt_strategy_comparison',null,'intent');note(['subject'],'loan',head,'typed_subject',null,'subject');
  note(['operation'],owner,head,'registry_operation',null,'operation');
  const scalar=(p:(string|number)[],rhs:S,l:S,role:string,unit:string)=>{
   const x=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant:'registered',path:p,mode:'hypothesis'},budget,rhs);
   if(x.status!=='scalar_proposal'||x.sourceUnit!==unit||typeof x.normalizedValue!=='string')return null;
   for(const s of [l,x.spans.value,x.spans.unit])note(['parameters',...p],x.normalizedValue,s,role,unit);
   return x.normalizedValue;
  };
  for(const field of parts){const text=t.slice(field.start,field.end),f=fold(text);
   const prem=Object.entries(rules).find(([,arr])=>(arr as readonly string[]).includes(f))?.[0];
   if(prem){if(seen.has(prem))return null;seen.add(prem);premises.set(prem,field);note(['action'],'compute',field,prem,null,'intent');continue;}
   const c=t.indexOf(':',field.start);if(c<=field.start||c>=field.end)return null;
   const label=trim(t,field.start,c),rhs=trim(t,c+1,field.end),l=fold(t.slice(label.start,label.end));
   if(['месячный бюджет погашения','сколько выделять на долги','общий бюджет в месяц'].includes(l)){
    if(parameters['loan.monthlyBudget']!==undefined)return null;const v=scalar(['loan.monthlyBudget'],rhs,label,'loan.monthlyBudget','money_per_month');
    if(!v||v==='0')return null;parameters['loan.monthlyBudget']=v;continue;
   }
   const id=/^долг (?:№\s*)?([1-9]|1[0-2])$/u.exec(l);if(!id)return null;
   const position=Number(id[1])-1;if(debts[position])return null;const row:JsonObject={},entries=split(t,rhs,'|',3);
   if(entries?.length!==3)return null;
   for(const e of entries){const sep=t.indexOf(':',e.start);if(sep<=e.start||sep>=e.end)return null;
    const lab=trim(t,e.start,sep),val=trim(t,sep+1,e.end),lbl=fold(t.slice(lab.start,lab.end));
    const k=(Object.keys(terms) as (keyof typeof terms)[]).find(k=>(terms[k] as readonly string[]).includes(lbl));if(!k)return null;
    const [role,unit]=shape[k];if(row[role]!==undefined)return null;const v=scalar(['loan.debts',position,role],val,lab,role,unit);
    if(v===null||role==='loan.debtBalance'&&v==='0')return null;row[role]=v;
   }
   debts[position]=row;rowNotes.push({index:position,span:label});
  }
  if(seen.size!==3||parameters['loan.monthlyBudget']===undefined||debts.length<2||rowNotes.length!==debts.length)return null;
  // A homonymous catalog name is not a source of balances or rates. Only the
  // typed word in a completely proved generic premise can be discharged.
  if(shadows.length>2||new Set(shadows.map(x=>x.start+':'+x.end)).size!==shadows.length||shadows.some(x=>{
   const name=fold(t.slice(x.start,x.end)),p=name==='проценты'?premises.get('fixed'):
     name==='комиссий'?premises.get('costs'):undefined;
   return !p||x.start<p.start||x.end>p.end||!isRecognitionCatalogExpenseLabel(source,x,budget);
  }))return null;
  parameters['loan.debts']=debts;for(const {index,span} of rowNotes)note(['parameters','loan.debts',index],debts[index]!,span,'explicit_ordered_debt',null);
  validateRecognitionStandaloneCalculatorInput(cap.key,'registered',parameters,budget);
  return {owner,parameters,obligations:obs};
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError&&['CALCULATOR_INPUT_INVALID','ANALYZER_CALCULATOR_CODEC_INVALID','TASK_WIRE_INVALID'].includes(e.message))return null;throw e;}
}
