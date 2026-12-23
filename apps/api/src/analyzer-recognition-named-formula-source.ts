import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionIndependentExtent,type RecognitionIndependentSegment} from './analyzer-recognition-branch-isolation.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {validateRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import type {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

type S=Readonly<{start:number;end:number}>;
type Item=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
type Owner='custom_formula_money'|'custom_formula_count'|'custom_formula_duration';
const fold=(s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/[ \t\u00a0\u202f]+/gu,' ').trim();
const trim=(t:string,a:number,b:number):S=>{while(a<b&&/\s/u.test(t[a]!))a++;while(a<b&&/\s/u.test(t[b-1]!))b--;return {start:a,end:b};};
const head=/^(?:(?:объясни и )?(?:посчитай(?:те)?|рассчитай(?:те)?|вычисли(?:те)?)|что означает и чему равен) (?:мой |пользовательский )?(?:коэффициент|показатель|срок покрытия)$/u;
const operations:Readonly<Record<string,string>>={'a+b':'sum','a-b':'difference','a/b':'ratio','a/b*100%':'percent'};
const keys=['A','B'] as const;
type Key=typeof keys[number];
const sub=(s:string)=>/^(?:операци(?:я|и|й))$/iu.test(s)?'operations':/^(?:штук(?:а|и)?|шт\.?)$/iu.test(s)?'items':null;

/** Source grammar: a quoted display name, an explicit bounded operation and
 * two independent, fully labeled operands. Name contents cannot provide
 * operators, financial values, currency or a lookup key. */
export function proveRecognitionNamedFormula(source:RecognitionExtractionSource,budget:RecognitionWorkBudget,segment?:RecognitionIndependentSegment){
 if(!isIssuedRecognitionExtractionSource(source))return null;
 const view=segment?readRecognitionIndependentExtent(source,segment,budget):source.evidence;
 if(!view)return null;
 const {text:t,incomplete}=source.evidence,{lexical,syntax}=view,extent=segment??{start:0,end:t.length,id:'calculator'};
 if(t.length>2000||incomplete.length||syntax.length!==1||/[\p{Cf}\p{Cs}\x00-\x08\x0a-\x1f\x7f\u2028\u2029]/u.test(t.slice(extent.start,extent.end)))return null;
 const q=syntax[0]!;if(q.kind!=='quote'||q.end-q.start<3||q.end-q.start>122||!head.test(fold(t.slice(extent.start,q.start))))return null;
 const name=t.slice(q.start+1,q.end-1);
 if(!name.trim()||name.trim()!==name||/[«»"<>]/u.test(name))return null;
 const intent=trim(t,extent.start,q.start);let pos=q.end;while(pos<extent.end&&/\s/u.test(t[pos]!))pos++;
 if(t[pos++]!==':')return null;
 // A catalog homonym strictly inside a quoted label is literal presentation
 // text. A value, unquoted term, extra name or external reference fails closed.
 if(lexical.some(x=>x.kind==='entity'&&!(x.quoted&&x.start>q.start&&x.end<q.end)))return null;
 try{
  budget.tick(t.length+lexical.length);
  const fields:S[]=[];let end=trim(t,pos,extent.end).end;
  if(t[end-1]==='.'&&!lexical.some(x=>x.kind==='unit'&&x.end===end))end--;
  for(let i=pos;i<end;i++)if(t[i]===';'){if(fields.length===2)return null;fields.push(trim(t,pos,i));pos=i+1;}
  fields.push(trim(t,pos,end));if(fields.length!==3||fields.some(f=>f.start===f.end))return null;
  let definition:{expr:string;span:S}|undefined;const args=new Map<Key,{rhs:S;label:S;duration:boolean}>();
  for(const f of fields){
   const text=t.slice(f.start,f.end),def=/^формула(?:\s*[:=]\s*|\s+)(.+)$/iu.exec(text);
   if(def){if(definition)return null;definition={expr:fold(def[1]!).replace(/\s/gu,'').replaceAll('×','*').replaceAll('−','-'),span:f};continue;}
   const m=/^(a|b|капитал|ежемесячные расходы)\s*(?:[:=]\s*|\s+)(.+)$/diu.exec(text);
   if(!m?.indices)return null;
   const label=fold(m[1]!),key:Key=label==='a'||label==='капитал'?'A':'B';
   if(args.has(key))return null;
   args.set(key,{label:{start:f.start+m.indices[1]![0],end:f.start+m.indices[1]![1]},rhs:trim(t,f.start+m.indices[2]![0],f.start+m.indices[2]![1]),
    duration:label==='капитал'||label==='ежемесячные расходы'});
  }
  if(!definition||args.size!==2)return null;
  const duration=definition.expr==='капитал/ежемесячныерасходы',op=Object.hasOwn(operations,definition.expr)?operations[definition.expr]:null;
  if(!duration&&!op||[...args.values()].some(a=>a.duration!==duration))return null;
  // Try the registered dimensions independently. A financial label can never
  // select the unit; only both complete original RHS units do.
  const owners:Owner[]=duration?['custom_formula_duration']:['custom_formula_money','custom_formula_count'];
  const candidates=[];
  for(const owner of owners){
   const cap=recognitionNativeCalculator(owner);if(!cap||!cap.displayOnly||cap.surface.subject!=='financial_concept')continue;
   const parameters:JsonObject={'formula.name':name,...(duration?{}:{'formula.operation':op!})},obligations:Item[]=[];
   const add=(path:(string|number)[],v:JsonValue,span:S,role:string,unit:string|null,kind:Item['atom']['kind']='parameter')=>{
     budget.tick();obligations.push({id:extent.id+':named-formula:'+obligations.length,...span,atom:{branch:extent.id,owner,
      kind,path,normalized:v,role,unit,polarity:'positive',scope:'hypothetical'}});};
   add(['action'],'compute',intent,'explicit_named_calculation',null,'intent');add(['subject'],'financial_concept',intent,'typed_subject',null,'subject');
   add(['operation'],owner,definition.span,'registry_operation',null,'operation');
   add(['parameters','formula.name'],name,q,'display_name_only',null);if(op)add(['parameters','formula.operation'],op,definition.span,'formula.operation',null);
   let countSubtype:string|null=null,complete=true;
   for(const k of keys){
    const a=args.get(k)!,role=duration?(k==='A'?'savings.initialCapital':'budget.monthlyExpenses'):'formula.operand'+k;
    const value=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant:'registered',path:[role],mode:'hypothesis'},budget,a.rhs);
    const unit=duration&&k==='B'?'money_per_month':owner==='custom_formula_count'?'count':'RUB';
    if(value.status!=='scalar_proposal'||value.sourceUnit!==unit||typeof value.normalizedValue!=='string'){complete=false;break;}
    if(owner==='custom_formula_count'){
     const type=sub(t.slice(value.spans.unit.start,value.spans.unit.end));if(!type||countSubtype&&countSubtype!==type){complete=false;break;}countSubtype=type;
    }
    parameters[role]=value.normalizedValue;
    for(const s of [a.label,value.spans.value,value.spans.unit])add(['parameters',role],value.normalizedValue,s,role,unit);
   }
   if(!complete)continue;
   validateRecognitionStandaloneCalculatorInput(cap.key,'registered',parameters,budget);
   candidates.push({owner,parameters,obligations});
  }
  return candidates.length===1?candidates[0]!:null;
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError&&
  ['CALCULATOR_INPUT_INVALID','ANALYZER_CALCULATOR_CODEC_INVALID','CUSTOM_FORMULA_ZERO_DENOMINATOR','TASK_WIRE_INVALID'].includes(e.message))return null;throw e;}
}
