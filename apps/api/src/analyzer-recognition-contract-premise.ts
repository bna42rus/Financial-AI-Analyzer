/** One unknown contractual premise, never a request to infer an interest rate,
 * ownership, limits or a bank tariff. Known operands stay tied to their
 * original source. Replies cannot modify an operand or select another family. */
import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource,type RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {validateRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {isRecognitionCatalogExpenseLabel} from './analyzer-recognition-entity-source.ts';
import {ownsScalarFinanceTerms,recognitionScalarFinancePolicy} from './analyzer-recognition-scalar-finance-policy.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {recognitionDigest,freezeRecognitionValue,type JsonObject} from './analyzer-recognition-wire.ts';
import {financialPremiseClarificationVersion} from './analyzer-recognition-read-contract.ts';
type Obligation=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
const specs={loan_capacity:'annuity',loan_term:'annuity',refinance:'two_annuities',fee_tariff:'one_unbounded_fee',fee_tariff_bounded:'one_bounded_fee',cash_runway:'no_income'} as const;
export type ContractOwner=keyof typeof specs;
export const contractOwner=(v:unknown):v is ContractOwner=>typeof v==='string'&&Object.hasOwn(specs,v);
const words={
 annuity:['Модель погашения аннуитетная','Аннуитетный график'],
 two_annuities:['Оба кредита аннуитетные','Оба графика аннуитетные'],
 one_unbounded_fee:['Для одной операции без минимума и максимума комиссии','Комиссия за одну операцию без нижнего и верхнего ограничений'],
 one_bounded_fee:['Для одной операции с указанными минимумом и максимумом комиссии'],
 no_income:['В этом сценарии доходов нет','Сценарий без доходов'],
} as const;
const questions={annuity:'Считать по аннуитетному графику?',two_annuities:'Для обоих кредитов задан аннуитетный график?',
 one_unbounded_fee:'Комиссия относится к одной операции, без минимальной и максимальной суммы?',one_bounded_fee:'Применить указанные минимум и максимум комиссии к одной операции?',no_income:'В этом сценарии не учитывать дальнейшие доходы?'} as const;
const fold=(v:string)=>v.trim().toLocaleLowerCase('ru').replaceAll('ё','е').replace(/\s+/gu,' ').replace(/\.$/u,'');
export function contractPremisePrompt(o:ContractOwner){const k=specs[o];return questions[k]+' Если это так, подтвердите: «'+words[k][0]+'». Если условия другие, начните новый расчёт с этими условиями.';}
export function contractPremiseReply(o:ContractOwner,s:RecognitionExtractionSource,b:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(s)||s.evidence.incomplete.length||s.evidence.syntax.length||s.evidence.text.length>140||
  s.evidence.lexical.some(x=>x.quoted)||/[\p{Cf}\p{Cs}\x00-\x1f\x7f]/u.test(s.evidence.text)||
  !words[specs[o]].some(w=>fold(w)===fold(s.evidence.text)))return false;
 // In an already exact public contractual confirmation the word «комиссии»
 // can coincide with an authorized expense category label. This is not a
 // category selector or a grant to read its operations. Private/duplicate
 // labels (including an identically named account) cannot attest the premise.
 const shadows=s.evidence.lexical.filter(x=>x.kind==='entity');
 return !shadows.length||shadows.length===1&&(o==='fee_tariff'||o==='fee_tariff_bounded')&&
  /^комисси(?:я|и)$/iu.test(s.evidence.text.slice(shadows[0]!.start,shadows[0]!.end))&&isRecognitionCatalogExpenseLabel(s,shadows[0]!,b);
}
const descriptor=(owner:ContractOwner)=>{const cap=recognitionNativeCalculator(owner),p=recognitionScalarFinancePolicy(owner);
 return cap?.displayOnly&&cap.variant==='registered'&&p?.premise===specs[owner]&&!p.proofs?{cap,p}:null;};
export type ContractPremiseGap=Readonly<{version:typeof financialPremiseClarificationVersion;frame:RecognitionSourceFrame;owner:ContractOwner;
 executionKey:string;variant:'registered';path:readonly ['contract.premise'];unit:'confirmation';premise:typeof specs[ContractOwner];
 descriptorDigest:string;draft:JsonObject;obligations:readonly Obligation[]}>;
export function contractPremiseGap(owner:ContractOwner,source:RecognitionExtractionSource,draft:JsonObject,obligations:readonly Obligation[],b:RecognitionWorkBudget):ContractPremiseGap|null{
 const d=descriptor(owner);if(!d||!isIssuedRecognitionExtractionSource(source))return null;
 const gap=freezeRecognitionValue({version:financialPremiseClarificationVersion,frame:source.frame,owner,executionKey:d.cap.key,variant:'registered' as const,
  path:['contract.premise'] as const,unit:'confirmation' as const,premise:specs[owner],descriptorDigest:recognitionDigest([d.cap.key,d.p]),draft,obligations});
 return validContractPremiseGap(gap,b,source.evidence.text.length)?gap:null;
}
export function validContractPremiseGap(raw:unknown,b:RecognitionWorkBudget,length:number):raw is ContractPremiseGap{
 if(!raw||typeof raw!=='object'||!Number.isSafeInteger(length)||length<1||length>4096)return false;
 const g=raw as ContractPremiseGap;if(g.version!==financialPremiseClarificationVersion||!contractOwner(g.owner))return false;
 const d=descriptor(g.owner);if(!d||!same(Object.keys(g).sort(),['version','frame','owner','executionKey','variant','path','unit','premise','descriptorDigest','draft','obligations'].sort())||
  g.executionKey!==d.cap.key||g.variant!=='registered'||g.premise!==d.p.premise||g.unit!=='confirmation'||!same(g.path,['contract.premise'])||g.descriptorDigest!==recognitionDigest([d.cap.key,d.p])||
  !g.frame||typeof g.frame.requestId!=='string'||!g.frame.requestId||![g.frame.sourceDigest,g.frame.basisDigest].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x))||
  !g.draft||!same(g.draft,{...d.cap.surface,parameters:g.draft.parameters})||!g.draft.parameters||typeof g.draft.parameters!=='object'||Array.isArray(g.draft.parameters)||
  !same(Object.keys(g.draft.parameters).sort(),[...d.p.terms,...(d.p.optional??[])].map(([k])=>k).sort())||!Array.isArray(g.obligations)||!g.obligations.length||g.obligations.length>64)return false;
 if(g.owner==='fee_tariff_bounded'&&!/^\d+$/u.test(String(g.draft.parameters['scenario.maximumFee'])))return false;
 try{return g.obligations.every(o=>o&&o.atom?.owner===g.owner&&o.atom.scope==='hypothetical'&&o.atom.polarity==='positive'&&Number.isInteger(o.start)&&o.start>=0&&Number.isInteger(o.end)&&o.end>o.start&&o.end<=length)&&
  (validateRecognitionStandaloneCalculatorInput(d.cap.key,'registered',g.draft.parameters,b),true);
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return false;throw e;}
}
/** Four source roles in one authored fee comparison. The declared transaction,
 * actual fee, and two addends may be stated in different orders. Every symbol
 * must belong to a supported clause; no bank data or bounds are inferred. */
export function feeFormulaCandidate(text:string){return text.length<=1000&&/тариф/iu.test(text)&&/комисси/iu.test(text)&&/(?:плюс|\+)/iu.test(text);}
export function readFeeFormulaPremiseGap(s:RecognitionExtractionSource,b:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(s)||!feeFormulaCandidate(s.evidence.text)||s.evidence.incomplete.length||s.evidence.syntax.length||
  s.evidence.lexical.some(x=>x.quoted)||/[\p{Cf}\p{Cs}\x00-\x1f\x7f]/u.test(s.evidence.text))return null;
 const t=s.evidence.text,cap=recognitionNativeCalculator('fee_tariff')!,p=recognitionScalarFinancePolicy('fee_tariff')!;
 if(p.premise!=='one_unbounded_fee')return null;
 const parameters:JsonObject={},obs:Obligation[]=[],bound:{key:string;sourceUnit:string;normalized:string}[]=[],publicSpans:{start:number;end:number}[]=[];
 const done=new Set<string>();let pos=0,asked=false;
 type S={start:number;end:number};const take=(re:RegExp):S|null=>{const m=re.exec(t.slice(pos));if(!m||m.index!==0)return null;const start=pos;pos+=m[0].length;return {start,end:pos};};
 const sep=()=>{take(/^[\s,;.]+/u);};
 const val=()=>take(/^[0-9]{1,16}(?:[.,][0-9]{1,4})?\s*(?:%|₽|руб(?:лей|ль|ля)?\.?)(?![\p{L}\p{N}])/iu);
 const add=(kind:Obligation['atom']['kind'],path:readonly string[],normalized:string,role:string,unit:string|null,span:S)=>{
  obs.push({id:'contract-source:'+obs.length,atom:{branch:'calculator',owner:'fee_tariff',kind,path,normalized,role,unit,polarity:'positive',scope:'hypothetical'},...span});
 };
 const slot=(key:string,unit:string,label:S,x:S)=>{
  if(Object.hasOwn(parameters,key))return false;
  const r=proposeRecognitionScalarAt(s,{frame:s.frame,executionKey:cap.key,variant:'registered',path:[key],mode:'hypothesis'},b,x);
  if(r.status!=='scalar_proposal'||r.sourceUnit!==unit||typeof r.normalizedValue!=='string'||r.normalization)return false;
  parameters[key]=r.normalizedValue;bound.push({key,sourceUnit:unit,normalized:r.normalizedValue});
  for(const z of [label,r.spans.value,r.spans.unit])add('parameter',['parameters',key],r.normalizedValue,key,unit,z);return true;
 };
 try{
  take(/^\s+/u);
  for(let n=0;n<4&&pos<t.length;n++){
   b.tick(t.length);let q:S|null;
   const start=pos;
   if((q=take(/^(?:с (?:одной )?операции на(?: сумму)?|(?:для одной операции на(?: сумму)?|сумма одной операции)\s*[:=]?)\s+/iu))){
    const x=val();if(done.has('base')||!x||!slot('scenario.base','RUB',q,x))return null;done.add('base');
   }else if((q=take(/^(?:по (?:указанному )?тарифу(?:\s+(?:берут|взимают|удерживают|начисляют))?|формула тарифа)\s*[:=]?\s+/iu))){
    const a=val(),plus=a&&take(/^\s*(?:плюс|\+)\s*/iu),z=plus&&val();if(done.has('formula')||!a||!plus||!z)return null;
    const percent=(s:S)=>t.slice(s.start,s.end).endsWith('%');if(percent(a)===percent(z))return null;
    // The shared lexer can own «плюс 50» as one positive word-number.
    // Reuse that exact issued span only when its prefix IS this consumed
    // addition operator; never remove a sign or normalize another expression.
    const wn=s.evidence.numbers.find(n=>n.start===z.start)?.wordNumberSpan;
    const unary=s.evidence.numbers.find(n=>n.start>=plus.start&&n.start<z.start&&n.end<=z.end&&/^\+\s*$/u.test(t.slice(n.start,z.start)));
    const second=unary?{start:unary.start,end:z.end}:wn&&wn.start>=plus.start&&wn.start<z.start&&wn.end<=z.end&&/^плюс\s+$/iu.test(t.slice(wn.start,z.start))?{start:wn.start,end:z.end}:z;
    if(!slot('scenario.percent','percent',q,percent(a)?a:second)||!slot('scenario.fixedFee','RUB',plus,percent(a)?second:a))return null;done.add('formula');
   }else if((q=take(/^(?:фактически\s+(?:списали|списано|удержали|удержано)|(?:фактическая|списанная) комиссия)\s*[:=]?\s+/iu))){
    const x=val();if(done.has('actual')||!x||!slot('scenario.actualFee','RUB',q,x))return null;
    publicSpans.push(q);const label=take(/^\s+комиссии(?!\p{L})/iu);if(label)publicSpans.push(label);done.add('actual');
   }else if((q=take(/^(?:(?:совпадает|совпала) ли (?:фактическая )?комиссия с тарифом|соответствует ли (?:фактическая )?комиссия тарифу|(?:сверь|сравни|сопоставь) (?:фактическую )?комиссию с тарифом)[?.!]?(?!\p{L})/iu))){
    if(asked)return null;asked=true;publicSpans.push(q);
    add('intent',['action'],String(cap.surface.action),'compare_stated_fee_to_formula',null,q);add('subject',['subject'],String(cap.surface.subject),'typed_subject',null,q);add('operation',['operation'],String(cap.surface.operation),'registry_operation',null,q);
   }else return null;
   if(pos<=start||pos<t.length&&!/^[\s,;.]/u.test(t.slice(pos)))return null;sep();
  }
  const labels=s.evidence.lexical.filter(e=>e.kind==='entity');
  if(new Set(labels.map(e=>e.start+':'+e.end)).size!==labels.length)return null;
  if(pos!==t.length||!asked||done.size!==3||!ownsScalarFinanceTerms(p,bound)||labels.some(e=>
   !publicSpans.some(z=>e.start>=z.start&&e.end<=z.end&&/^комисси(?:и|я|ю)$/iu.test(t.slice(e.start,e.end))&&isRecognitionCatalogExpenseLabel(s,e,b))))return null;
  return contractPremiseGap('fee_tariff',s,{...cap.surface,parameters},obs,b);
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return null;throw e;}
}
