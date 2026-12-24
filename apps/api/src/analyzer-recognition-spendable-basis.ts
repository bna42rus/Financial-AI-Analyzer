/** A single remaining fact: whether a fully stated hypothetical income is
 * spendable after tax. No balance lookup, assumed rate, executable node,
 * provider or environment switch. Physically re-read the original on replay. */
import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {proposeRecognitionScalarAt,recognitionIssuedRubleThreshold} from './analyzer-recognition-literal.ts';
import {recognitionCalculatorSlot,validateRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {isRecognitionCatalogTypedLabel} from './analyzer-recognition-entity-source.ts';
import {ownsScalarFinanceTerms,recognitionScalarFinancePolicy} from './analyzer-recognition-scalar-finance-policy.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {recognitionDigest,freezeRecognitionValue,type JsonObject,type JsonValue} from './analyzer-recognition-wire.ts';
import {spendableIncomeClarificationVersion} from './analyzer-recognition-read-contract.ts';
type Obligation=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];type Span={start:number;end:number};
export const spendOwner=(s:unknown):s is 'income_stress'|'affordability'=>s==='income_stress'||s==='affordability';
type Owner='income_stress'|'affordability';
const income='budget.monthlyIncome' as const;
const monthly= new Set([income as string,'budget.monthlyExpenses']);
const labels:Record<string,readonly string[]>={
 [income]:['ежемесячные доходы','ежемесячный доход','доход в месяц','месячный доход'],
 'budget.monthlyExpenses':['ежемесячные расходы','траты в месяц','месячные расходы'],
 'scenario.incomeDrop':['снижение дохода','падение дохода'],
 'scenario.months':['срок','горизонт','срок сценария','горизонт сценария'],
 'savings.initialCapital':['начальная сумма','уже накоплено','начальный капитал'],
 'scenario.price':['цена','цена покупки','стоимость покупки'],
 'budget.available':['доступная сумма','свободная сумма','доступно'],
 'budget.reserve':['неприкосновенный резерв','резерв'],
};
const fold=(s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const title:Record<Owner,readonly string[]>={income_stress:['сценарий снижения дохода','снижение дохода'],affordability:['доступность покупки','доступность покупки с резервом']};
const none=(s:string,r:Span)=>{while(r.start<r.end&&/\s/u.test(s[r.start]!))r.start++;while(r.start<r.end&&/\s/u.test(s[r.end-1]!))r.end--;return r};
function prove(s:RecognitionExtractionSource,b:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(s))return null;
 const {text,lexical,syntax,incomplete}=s.evidence;
 if(!text||text.length>700||syntax.length||incomplete.length||/[\p{Cf}\u0000-\u0008\u000b-\u001f]/u.test(text))return null;
 b.tick(text.length+lexical.length);if(lexical.some(x=>x.quoted))return null;
 const typedHeaders:{start:number;end:number;role:'income'|'expense'}[]=[];
 const colon=text.indexOf(':');if(colon<1||colon>85)return null;
 const h=none(text,{start:0,end:colon}),name=fold(text.slice(h.start,h.end)).replace(/^(?:рассчитай(?:те)?|посчитай(?:те)?|вычисли(?:те)?) /u,'');
 const owner=(Object.keys(title) as Owner[]).find(k=>title[k].includes(name));if(!owner)return null;
 const cap=recognitionNativeCalculator(owner),policy=recognitionScalarFinancePolicy(owner);
 if(!cap?.displayOnly||cap.variant!=='registered'||policy?.premise!=='none'||policy.proofs||policy.optional)return null;
 const parameters:JsonObject={},obs:Obligation[]=[],seen=new Set<string>();
 const add=(kind:Obligation['atom']['kind'],path:readonly string[],normalized:JsonValue,role:string,unit:string|null,span:Span)=>{
  obs.push({id:'budget-source:'+obs.length,atom:{branch:'calculator',owner,kind,path,normalized,role,unit,polarity:'positive',scope:'hypothetical'},...span});
 };
 add('intent',['action'],cap.surface.action,'registered_budget_scenario',null,h);
 add('subject',['subject'],cap.surface.subject,'typed_subject',null,h);add('operation',['operation'],cap.surface.operation!,'registry_operation',null,h);
 const bound:{key:string;sourceUnit:string;normalized:string}[]=[];
 let unknown:{minor:string;basis:'unspecified';unit:'money_per_month';spans:{role:Span;value:Span;unit:Span}}|undefined;
 let from=colon+1,end=text.trimEnd().length;if(text[end-1]==='.'&&!lexical.some(x=>x.kind==='unit'&&x.end===end))end--;
 while(from<end){
  let to=text.indexOf(';',from);if(to<0||to>end)to=end;
  const seg=none(text,{start:from,end:to});if(seg.start>=seg.end||seen.size>=policy.terms.length)return null;
  const segText=text.slice(seg.start,seg.end),startNum=segText.search(/[0-9]/u);
  if(startNum<1)return null;
  const header=none(text,{start:seg.start,end:seg.start+startNum});
  if(text[header.end-1]===':')header.end=none(text,{start:header.start,end:header.end-1}).end;
  const name=fold(text.slice(header.start,header.end)),matched=policy.terms.filter(([role])=>labels[role]?.includes(name));
  if(matched.length!==1)return null;
  const [role,unit]=matched[0]!;if(typeof unit!=='string'||seen.has(role))return null;seen.add(role);
  if(monthly.has(role))typedHeaders.push({...header,role:role===income?'income':'expense'});
  const rhs={start:seg.start+startNum,end:seg.end};
  const v=proposeRecognitionScalarAt(s,{frame:s.frame,executionKey:cap.key,variant:'registered',path:[role],mode:'hypothesis'},b,rhs);
  let normalized:string|undefined,valueSpan:Span|undefined,unitSpan:Span|undefined;
  if(v.status==='scalar_proposal'&&v.sourceUnit===unit&&typeof v.normalizedValue==='string'&&!v.normalization){
   normalized=v.normalizedValue;valueSpan=v.spans.value;unitSpan=v.spans.unit;
  }else if(monthly.has(role)&&unit==='money_per_month'){
   // An exact monthly role header plus an explicit RUB amount owns both
   // units. No other fee/amount or unqualified salary has this privilege.
   const rub=recognitionIssuedRubleThreshold(s,rhs,b);if(!rub||rub.scale)return null;
   normalized=rub.minor;valueSpan=rub.value;unitSpan=rub.unit;
  }
  if(normalized===undefined||!valueSpan||!unitSpan||!/^\d+$/u.test(normalized))return null;
  const descriptor=recognitionCalculatorSlot(cap.key,'registered',[role],b);if(!descriptor)return null;
  descriptor.decode(normalized);bound.push({key:role,sourceUnit:unit,normalized});
  if(role===income)unknown={minor:normalized,basis:'unspecified',unit:'money_per_month',spans:{role:header,value:valueSpan,unit:unitSpan}};
  else{parameters[role]=normalized;for(const span of [header,valueSpan,unitSpan])add('parameter',['parameters',role],normalized,role,unit,span);}
  from=to+1;if(from===end)return null;
 }
 if(lexical.some(x=>x.kind==='entity'&&!typedHeaders.some(h=>x.start>=h.start&&x.end<=h.end&&isRecognitionCatalogTypedLabel(s,x,b,h.role))))return null;
 if(!ownsScalarFinanceTerms(policy,bound)||!unknown||seen.size!==policy.terms.length||!policy.terms.every(([k])=>seen.has(k)))return null;
 // Validate the domain prospectively, but do not assign an unconfirmed
 // income to the draft, execute a calculation or publish a financial fact.
 validateRecognitionStandaloneCalculatorInput(cap.key,'registered',{...parameters,[income]:unknown.minor},b);
 if(owner==='income_stress'&&BigInt(String(parameters['scenario.incomeDrop']))>100n)return null;
 const descriptor=recognitionCalculatorSlot(cap.key,'registered',[income],b)?.slot;
 if(descriptor?.role!==income||descriptor.type!=='money'||descriptor.cadence!=='month'||descriptor.unit!=='RUB')return null;
 return freezeRecognitionValue({version:spendableIncomeClarificationVersion,frame:s.frame,owner,executionKey:cap.key,variant:'registered' as const,
  path:[income] as const,unit:'money_per_month' as const,draft:{...cap.surface,parameters} as JsonObject,obligations:obs,unknown,descriptorDigest:recognitionDigest(descriptor)});
}
export function isSpendableScenarioTitle(text:string){const i=text.indexOf(':');if(i<1||i>85)return false;
 const h=fold(text.slice(0,i)).replace(/^(?:рассчитай(?:те)?|посчитай(?:те)?|вычисли(?:те)?) /u,'');
 return Object.values(title).some(g=>g.includes(h));}
export function collectSpendableIncomeGap(s:RecognitionExtractionSource,b:RecognitionWorkBudget){
 try{return prove(s,b);}catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return null;throw e;}
}
export type SpendableGap=NonNullable<ReturnType<typeof collectSpendableIncomeGap>>;
export function validSpendableGap(raw:unknown,b:RecognitionWorkBudget,length:number):raw is SpendableGap{
 if(!raw||typeof raw!=='object'||!Number.isSafeInteger(length)||length<1||length>700)return false;
 const q=raw as SpendableGap;if(q.version!==spendableIncomeClarificationVersion||!spendOwner(q.owner))return false;
 const cap=recognitionNativeCalculator(q.owner)!,p=recognitionScalarFinancePolicy(q.owner)!;
 if(!same(Object.keys(q).sort(),['version','frame','owner','executionKey','variant','path','unit','draft','obligations','unknown','descriptorDigest'].sort())||
  q.executionKey!==cap.key||q.variant!=='registered'||!same(q.path,[income])||q.unit!=='money_per_month'||q.unknown?.basis!=='unspecified'||
  q.unknown?.unit!=='money_per_month'||typeof q.unknown.minor!=='string'||!/^(?:0|[1-9]\d{0,15})$/u.test(q.unknown.minor)||
  !q.frame||!Number.isSafeInteger(length)||length<1||length>700||typeof q.frame.requestId!=='string'||!q.frame.requestId||![q.frame.basisDigest,q.frame.sourceDigest].every(h=>typeof h==='string'&&/^[a-f0-9]{64}$/u.test(h))||
  !q.draft||!same(q.draft,{...cap.surface,parameters:q.draft.parameters})||!q.draft.parameters||typeof q.draft.parameters!=='object'||Array.isArray(q.draft.parameters)||
  !same(Object.keys(q.draft.parameters).sort(),p.terms.map(([k])=>k).filter(k=>k!==income).sort())||!Array.isArray(q.obligations)||q.obligations.length!==3+3*(p.terms.length-1))return false;
 const span=(x:Span)=>!!x&&Number.isInteger(x.start)&&Number.isInteger(x.end)&&x.start>=0&&x.end>x.start&&x.end<=length;
 try{const desc=recognitionCalculatorSlot(cap.key,'registered',[income],b)?.slot;
  return !!desc&&recognitionDigest(desc)===q.descriptorDigest&&!!q.unknown.spans&&same(Object.keys(q.unknown.spans).sort(),['role','unit','value'])&&
   Object.values(q.unknown.spans).every(span)&&q.obligations.every(o=>span(o)&&o.atom?.owner===q.owner&&o.atom.role!==income)&&
   (validateRecognitionStandaloneCalculatorInput(cap.key,'registered',{...q.draft.parameters,[income]:q.unknown.minor},b),true);
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return false;throw e;}
}
