import {structuredBodyStart,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {validateRecognitionHypotheticalTaxInputs} from './analyzer-recognition-calculators.ts';
import type {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {foldRecognitionText} from './analyzer-recognition-extraction.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {freezeRecognitionValue} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

const id='calculator',owner='tax_by_rules',executionKey='exec:compute:tax:tax_by_rules';
const income='tax.income',exemption='tax.exemption',rounding='tax.rounding',bands='tax.bands';
const upper='tax.bands.upTo',taxRate='tax.bands.rate';
const headings=/^(?:(?<verb>рассчитай(?:те)?|посчитай(?:те)?|вычисли(?:те)?) )?(?<title>налог по заданным (?:правилам|ставкам)|расчет налога по ступеням) *: */du;
const roleNames={
 // gross only: a tax base or already taxable income must not lose exemption twice.
 [income]:['доход до вычета','доход'],
 [exemption]:['необлагаемая сумма','налоговое освобождение'],
 [rounding]:['округление налога','округление'],
 [bands]:['налоговые ступени','пороговые ставки','шкала налога','ступени'],
} as const;
type Field=keyof typeof roleNames;
const fields=Object.entries(roleNames).flatMap(([role,labels])=>labels.map(label=>({role:role as Field,label}))).sort((a,b)=>b.label.length-a.label.length);
const fieldBoundary=/^(?: *[:=] *| +)/u;
const bracket=/^до +/u;
const openBracket=/^(?:остальное|остаток базы|сверх последнего порога)(?=$|[ :—–-])/u;
// The post-parser representation must recognize exactly the original grammar,
 // not treat any string at a nullable slot as an unbounded interval.
export function isTerminalOpenTaxBand(raw:string,index:number,total:number){
 const value=foldRecognitionText(raw).value,match=openBracket.exec(value);
 return match?.[0]===value&&index===total-1&&(value!=='сверх последнего порога'||index>0);
}
// A tightly attached "-" is part of a number, not a row delimiter.
const rateSeparator=/^(?: *: *| +[—–-] +| +)(?:(?:ставка налоговой ступени|ставка)(?: *[:=] *| +))?/u;
const roundOptions=new Map<string,'kopeck'|'ruble'>([['до копеек','kopeck'],['до копейки','kopeck'],
 ['до рубля','ruble'],['до целого рубля','ruble']]);
type Span=Readonly<{start:number;end:number}>;
type Item=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
type Literal=Extract<ReturnType<typeof proposeRecognitionScalarAt>,{status:'scalar_proposal'}>;
type TaxRow=Readonly<{cap:Literal|null;capSpan:Span;rate:Literal}>;

/** One explicitly hypothetical source in the current request. Original fields
 * and each ordered band are completely consumed; no data, laws, tax year,
 * rates, exemption, null or rounding can be guessed. This makes no receipt,
 * database authority, calculation or financial effect. */
export function proveRecognitionHypotheticalTaxSource(source:RecognitionExtractionSource,budget:RecognitionWorkBudget,frame?:FlatTermsFrame){
 if(!isIssuedRecognitionExtractionSource(source))return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 if(text.length>4096||syntax.length||incomplete.length||/[\p{Cf}\p{Cs}\x00-\x08\x0a-\x1f\x7f\u2028\u2029]/u.test(text))return null;
 try{
  budget.tick(lexical.length);
  if(!lexical.some(x=>x.kind==='operation'&&x.key===owner&&x.start<64&&!x.quoted))return null;
  budget.tick(text.length);
  if(lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined))return null;
  const {value,spans}=foldRecognitionText(text),head=headings.exec(value);
  const bodyAt=frame?structuredBodyStart(source,frame,owner,spans):head?.[0].length??-1;
  if(bodyAt<0||!frame&&!head?.indices?.groups)return null;
  const physical=(a:number,b:number):Span=>({start:spans[a]!.start,end:spans[b-1]!.end});
  const title=frame?.operation??physical(...head!.indices!.groups!.title!);
  const marked=(span:Span,kind:string,key:string)=>lexical.some(x=>x.start===span.start&&x.end===span.end&&x.kind===kind&&x.key===key);
  if(!marked(title,'operation',owner))return null;
  const verb=frame?.intent??(head?.indices?.groups?.verb?physical(...head.indices.groups.verb):undefined);
  if(verb&&!marked(verb,'action','compute'))return null;
  const trim=(start:number,end:number):Span=>{
   while(start<end&&value[start]===' ')start++;
   while(start<end&&value[end-1]===' ')end--;
   return {start,end};
  };
  let end=value.length;
  if(/[!?]$/u.test(value)||value.endsWith('.')&&!lexical.some(x=>x.kind==='unit'&&x.end===spans[end-1]!.end))end=trim(0,end-1).end;
  if(end<=bodyAt)return null;
  const parts=new Map<Field,{label:Span;rhs:Span}>();
  function assign(a:number,b:number){
   const {start,end}=trim(a,b),raw=value.slice(start,end);
   const name=fields.find(x=>raw.startsWith(x.label)&&fieldBoundary.test(raw.slice(x.label.length)));
   if(!name||parts.has(name.role))return false;
   const at=name.label.length+fieldBoundary.exec(raw.slice(name.label.length))![0].length;
   if(start+at>=end)return false;
   parts.set(name.role,{label:physical(start,start+name.label.length),rhs:{start:start+at,end}});return true;
  }
  let at=bodyAt;
  for(const d of value.slice(at,end).matchAll(/;|, +/gu)){
   const cut=bodyAt+d.index!;
   if(!assign(at,cut))return null;
   at=cut+d[0].length;
  }
  if(!assign(at,end)||parts.size!==4)return null;
  const scalar=(path:readonly(string|number)[],span:Span)=>proposeRecognitionScalarAt(source,{frame:source.frame,executionKey,
   variant:'registered',mode:'hypothesis',path,allowAbbreviatedMoneyScale:true},budget,span);
  const i=parts.get(income)!,e=parts.get(exemption)!,r=parts.get(rounding)!,b=parts.get(bands)!;
  const gross=scalar([income],physical(i.rhs.start,i.rhs.end)),excluded=scalar([exemption],physical(e.rhs.start,e.rhs.end));
  const choice=roundOptions.get(value.slice(r.rhs.start,r.rhs.end));
  if(gross.status!=='scalar_proposal'||gross.sourceUnit!=='RUB'||excluded.status!=='scalar_proposal'||excluded.sourceUnit!=='RUB'||!choice)return null;
  const rows:TaxRow[]=[];
  at=b.rhs.start;
  function readRow(a:number,b:number){
   budget.tick();
   const {start,end}=trim(a,b),raw=value.slice(start,end);
   if(rows.length>=20)return false;
   const open=openBracket.exec(raw);
   const index=rows.length;
   function readRate(from:number){
    const delimiter=rateSeparator.exec(value.slice(from,end));
    if(!delimiter)return null;
    const rateStart=from+delimiter[0].length;
    if(rateStart>=end)return null;
    const proposal=scalar([bands,index,taxRate],physical(rateStart,end));
    return proposal.status==='scalar_proposal'&&proposal.sourceUnit==='percent'?proposal:null;
   }
   if(open){
    // The relational label needs a literal finite predecessor; it cannot mean the entire base alone.
    if(open[0]==='сверх последнего порога'&&!rows.at(-1)?.cap)return false;
    const rate=readRate(start+open[0].length);
    if(!rate)return false;
    rows.push({cap:null,capSpan:physical(start,start+open[0].length),rate});return true;
   }
   const finite=bracket.exec(raw);if(!finite||start+finite[0].length>=end)return false;
   const capAt=start+finite[0].length,startOriginal=physical(capAt,end).start,endOriginal=physical(start,end).end;
   const scopedRubles=lexical.filter(x=>x.kind==='unit'&&x.key==='RUB'&&x.start>=startOriginal&&x.end<endOriginal);
   budget.tick(lexical.length+scopedRubles.length);
   const best=scopedRubles.reduce<typeof scopedRubles[number]|null>((a,x)=>!a||x.end-x.start>a.end-a.start?x:a,null);
   if(!best||scopedRubles.some(x=>x.start<best.start||x.end>best.end))return false;
   let capEnd=capAt;
   while(capEnd<end&&spans[capEnd]!.end<=best.end){budget.tick();capEnd++;}
   if(capEnd<=capAt||capEnd>=end||spans[capEnd-1]!.end!==best.end)return false;
   const cap=scalar([bands,index,upper],physical(capAt,capEnd)),rate=readRate(capEnd);
   if(cap.status!=='scalar_proposal'||cap.sourceUnit!=='RUB'||!rate)return false;
   rows.push({cap,capSpan:physical(start,capEnd),rate});return true;
  }
  for(const d of value.slice(at,b.rhs.end).matchAll(/\//gu)){
   const cut=b.rhs.start+d.index!;
   if(!readRow(at,cut))return null;
   at=cut+1;
  }
  if(!readRow(at,b.rhs.end))return null;
  const parameters:JsonObject={[income]:gross.normalizedValue,[exemption]:excluded.normalizedValue,[rounding]:choice,
   [bands]:rows.map(row=>({[upper]:row.cap?.normalizedValue??null,[taxRate]:row.rate.normalizedValue}))};
  // Every band is conserved in physical order; the native rule also checks
  // whether the last finite threshold fully covers the post-exemption base.
  validateRecognitionHypotheticalTaxInputs(parameters,budget);
  // Semantic/9 carries explicit absence as its source words; only the
  // typed native Plan projects a proved open bracket to a structural null.
  const semanticBands=rows.map(row=>({[upper]:row.cap?.normalizedValue??text.slice(row.capSpan.start,row.capSpan.end),
    [taxRate]:row.rate.normalizedValue}));
  const semanticParameters:JsonObject={...parameters,[bands]:semanticBands};
  const obligations:Item[]=[];
  function note(path:Item['atom']['path'],v:JsonValue,span:Span,role:string,unit:string|null,kind:Item['atom']['kind']='parameter'){
   budget.tick();obligations.push({id:id+':tax:'+obligations.length,...span,atom:{branch:id,owner,kind,path,normalized:v,role,unit,
    polarity:'positive',scope:'hypothetical'}});
  }
  note(['action'],'compute',verb??title,'complete_hypothetical_tax_rules',null,'intent');
  note(['subject'],'tax',title,'typed_subject',null,'subject');
  note(['operation'],owner,title,'registry_operation',null,'operation');
  for(const [role,o,lit] of [[income,i,gross],[exemption,e,excluded]] as const)
   for(const span of [o.label,lit.spans.value,lit.spans.unit])note(['parameters',role],lit.normalizedValue,span,role,'RUB');
  for(const span of [r.label,physical(r.rhs.start,r.rhs.end)])note(['parameters',rounding],choice,span,rounding,null);
  note(['parameters',bands],semanticBands,b.label,'ordered_hypothetical_tax_bands',null);
  for(const [index,row] of rows.entries()){
   note(['parameters',bands,index,upper],semanticBands[index]![upper],row.capSpan,row.cap?upper:'explicit_open_final_band',row.cap?'RUB':null);
   for(const span of [row.rate.spans.value,row.rate.spans.unit])
    note(['parameters',bands,index,taxRate],row.rate.normalizedValue,span,taxRate,'percent');
  }
  return freezeRecognitionValue({parameters,semanticParameters,obligations});
 }catch(error){
  if(error instanceof RecognitionWorkLimit||error instanceof TypeError&&[
   'CALCULATOR_INPUT_INVALID','CALCULATOR_TAX_BANDS_INVALID','CALCULATOR_TAX_BANDS_INCOMPLETE','ANALYZER_CALCULATOR_CODEC_INVALID',
   'TASK_WIRE_INVALID',
  ].includes(error.message))return null;
  throw error;
 }
}
