import { parseMoneyLiteral } from '../../../packages/analyzer/src/money-literals.ts';
import { cashScheduleLexical } from '../../../packages/analyzer/src/next/cash-schedule-lexical.ts';
import { recognitionExplicitCivilCandidates } from './analyzer-recognition-civil-range.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';

type Span = Readonly<{ start:number; end:number }>;
type Value<V extends string = string> = Readonly<Span & { value:V }>;
type Assigned<V extends string = string> = Readonly<{ label:Span; value:Value<V> }>;
type Money = Readonly<Value & { unit:Span }>;
type Field = keyof typeof cashScheduleLexical.fields;
type Event = Readonly<{ date:Value; kind:Value<'income'|'expense'>; amount:Money }>;
const initialTask = /^(?:(посчитай|рассчитай|покажи) )?([^:]+): */du;
const explicitTitles=new Set<string>([...cashScheduleLexical.titles,'прогноз по введенному плану','ручной план поступлений и списаний']);
const savedTitles=new Set(['прогноз по сохраненному плану платежей','кассовый сценарий по сохраненному плану платежей','по сохраненному плану платежей']);
const fieldLabels:Readonly<Record<Field,readonly string[]>>={
 initialRubles:['остаток на начало плана','стартовый остаток',cashScheduleLexical.fields.initialRubles],
 asOf:['с даты','начало плана',cashScheduleLexical.fields.asOf],
 through:['по дату включительно','до даты включительно','конец плана',cashScheduleLexical.fields.through],
 events:['плановые поступления и списания','введенные платежи','заданные события',cashScheduleLexical.fields.events],
};
const directions={...cashScheduleLexical.eventKinds,'поступление':'income','списание':'expense'} as const;
// The date prefix scopes exactly one physical row. The civil-date parser
// must prove the whole original literal independently of this partition.
const eventRow = /^(\d{4}-\d{2}-\d{2}|\d{1,2} [а-я]+ \d{4}(?: года| год| г\.)?)(?: *[:—–] *| - | )(доход|расход|поступление|списание) (.+)$/du;
const maxText = 1000, maxEvents = 64;
const rubles = /^(?:руб(?:ль|ля|лей)?\.?|р\.?|₽)$/u;

/** Each explicit scalar retains its original UTF-16 span. Manual events
 * must be separately stated; the saved-only heading proves selection without
 * claiming the request contains or proves any saved events. No clock defaults. */
function proveCashScheduleSource(source:RecognitionExtractionSource,budget:RecognitionWorkBudget,mode:'manual'|'saved') {
  const titles=mode==='manual'?explicitTitles:savedTitles;
  if(!isIssuedRecognitionExtractionSource(source))return null;
  const {text,syntax,lexical,incomplete}=source.evidence;
  const colon=text.indexOf(':');
  if(text.length>maxText||syntax.length||incomplete.length||colon<1||colon>70)return null;
  budget.tick(colon+1);
  const heading=initialTask.exec(foldRecognitionText(text.slice(0,colon+1)).value);
  if(!heading||!titles.has(heading[2]!.trimEnd()))return null;
  budget.tick(text.length+lexical.length);
  const {value,spans}=foldRecognitionText(text);
  const head=initialTask.exec(value);
  if(!head||!titles.has(head[2]!.trimEnd())||
     lexical.some(x=>x.kind==='entity'))return null;
  const sourceSpan=(a:number,b:number):Span=>({start:spans[a]!.start,end:spans[b-1]!.end});
  const trim=(a:number,b:number):Span=>{
    while(a<b&&value[a]===' ')a++;
    while(a<b&&value[b-1]===' ')b--;
    return {start:a,end:b};
  };
  const date=(a:number,b:number):Value|null=>{
    const token=value.slice(a,b),span=sourceSpan(a,b);
    if(/^\d{4}-\d{2}-\d{2}$/u.test(token)){
      if(token.startsWith('0000-')||text.slice(span.start,span.end)!==token)return null;
      try{dateFact({precision:'day',date:token});}catch{return null;}
      return {...span,value:token};
    }
    // A named day owns its separate day, month and year tokens. A range,
    // a relative day, a date missing its year, or a request-clock default
    // cannot supply either boundary or an event's date.
    if(!/^\d{1,2} [а-я]+ \d{4}(?: года| год| г\.)?$/u.test(token))return null;
    const rows=recognitionExplicitCivilCandidates(source.evidence,budget,span.start,span.end,true);
    const chosen=rows[0];
    return rows.length===1&&chosen?.start===span.start&&chosen.end===span.end?
      {...span,value:chosen.period.start}:null;
  };
  const money=(a:number,b:number):Money|null=>{
    const span=sourceSpan(a,b);
    budget.tick(lexical.length);
    const literal=text.slice(span.start,span.end);
    // Preserve original numeric glyphs even when the proof is used outside
    // HTTP. Ordinary and protected grouping spaces express the same value.
    const original=literal.replace(/[\u00a0\u202f]/gu,' ');
    if(original.normalize('NFKC')!==original)return null;
    // The existing amount parser verifies the entire raw literal. Additionally
    // require a physical RUB token, so native default units never add currency.
    const units=lexical.filter(x=>x.kind==='unit'&&x.key==='RUB'&&!x.quoted&&x.start>=span.start&&x.end<=span.end&&
      rubles.test(text.slice(x.start,x.end).toLocaleLowerCase('ru')));
    const unit=units.find(x=>!units.some(y=>y.start===x.start&&y.end>x.end));
    if(!unit||units.some(x=>x.start!==unit.start))return null;
    try{
      const normalized=parseMoneyLiteral(literal), minor=BigInt(normalized);
      return minor>=0n&&minor<=1_000_000_000_000_000n?{...span,value:normalized,unit:{start:unit.start,end:unit.end}}:null;
    }catch{return null;}
  };
  const headStart=head.indices![2]![0], headEnd=trim(headStart,head.indices![2]![1]).end;
  const operation=sourceSpan(headStart,headEnd);
  const verb=head.indices![1];
  const intent=verb?sourceSpan(...verb):operation;
  let end=value.length;
  // Do not crop a final stop if it belongs to a ruble abbreviation.
  if(/[!?]/u.test(value[end-1]!)||(value[end-1]==='.'&&!lexical.some(x=>x.kind==='unit'&&x.end===spans[end-1]!.end)))
    end=trim(0,end-1).end;
  const tail=value.slice(head[0].length,end);
  if(!tail)return null;
  const fields=new Map<Field, {label:Span; rhs:Span}>();
  let cursor=head[0].length;
  function assignment(left:number,right:number) {
    const field=trim(left,right), raw=value.slice(field.start,field.end);
    const found=(Object.keys(fieldLabels) as Field[]).flatMap(key=>{
      const label=fieldLabels[key].find(name=>raw.startsWith(name)&&/[ :=]/u.test(raw[name.length]??''));
      return label?[{key,label}]:[];
    });
    if(found.length!==1||fields.has(found[0]!.key))return false;
    const {key,label}=found[0]!;
    const stop=field.start+label.length, gap=/^ *(?:[:=] *)?/u.exec(value.slice(stop,field.end))![0];
    const rhs={start:stop+gap.length,end:field.end};
    if(rhs.start>=rhs.end)return false;
    fields.set(key,{label:sourceSpan(field.start,stop),rhs});
    return true;
  }
  for(const separator of tail.matchAll(/;|, +/gu)){
    const index=head[0].length+separator.index;
    if(!assignment(cursor,index))return null;
    cursor=index+separator[0].length;
  }
  const explicitFields:readonly Field[]=mode==='manual'?['initialRubles','asOf','through','events']:['initialRubles','asOf','through'];
  if(!assignment(cursor,end)||fields.size!==explicitFields.length||explicitFields.some(key=>!fields.has(key)))return null;
  const starting=fields.get('initialRubles')!, from=fields.get('asOf')!, through=fields.get('through')!;
  const opening=money(starting.rhs.start,starting.rhs.end), first=date(from.rhs.start,from.rhs.end), last=date(through.rhs.start,through.rhs.end);
  if(!opening||!first||!last)return null;
  const closed={operation,intent,verb:!!verb,starting:{label:starting.label,value:opening},
    from:{label:from.label,value:first} satisfies Assigned,through:{label:through.label,value:last} satisfies Assigned};
  if(mode==='saved')return {...closed,scope:'saved_payment_plan' as const};
  const schedule=fields.get('events')!;
  const rows:Event[]=[];
  cursor=schedule.rhs.start;
  function addEvent(left:number,right:number) {
    if(rows.length>=maxEvents)return false;
    const row=trim(left,right), m=eventRow.exec(value.slice(row.start,row.end));
    if(!m||!Object.hasOwn(directions,m[2]!))return false;
    const range=(i:number)=>m.indices![i]!.map(n=>n+row.start) as [number,number];
    const day=date(...range(1)), amount=money(...range(3));
    if(!day||!amount)return false;
    const kind=directions[m[2] as keyof typeof directions];
    rows.push({date:day,kind:{...sourceSpan(...range(2)),value:kind},amount});
    return true;
  }
  for(const separator of value.slice(cursor,schedule.rhs.end).matchAll(/\//gu)){
    const index=schedule.rhs.start+separator.index;
    if(!addEvent(cursor,index))return null;
    cursor=index+1;
  }
  if(!addEvent(cursor,schedule.rhs.end))return null;
  return {...closed,events:{label:schedule.label,rows}};
}

export function proveExplicitCashScheduleSource(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
  const proof=proveCashScheduleSource(source,budget,'manual');
  return proof&&'events' in proof?proof:null;
}
// Only a candidate source selection and scalar literals. Unlike the native
// manual C04 proof, this cannot claim saved events were written in the turn.
export function proveSelectedSavedPaymentPlanScenarioSource(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
  const proof=proveCashScheduleSource(source,budget,'saved');
  if(!proof||!('scope' in proof)||proof.scope!=='saved_payment_plan')return null;
  const from=proof.from.value.value,through=proof.through.value.value;
  return through>=from&&Date.parse(through)-Date.parse(from)<42*86_400_000?proof:null;
}
