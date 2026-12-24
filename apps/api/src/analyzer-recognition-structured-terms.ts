import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isTerminalOpenTaxBand} from './analyzer-recognition-tax-by-rules-source.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionSlotLayout,type RegistrySlot} from './analyzer-recognition-slots.ts';
import {hasFlatTermsFrame,structuredTermsOwner,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {freezeRecognitionValue,type JsonValue,type JsonObject} from './analyzer-recognition-wire.ts';
type Oblig=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
type Path=readonly(string|number)[];
type Span=Readonly<{start:number;end:number}>;
type Leaf=Readonly<{kind:'leaf'|'empty';path:Path;role:string;unit:string|null;spans:readonly Span[]}>;
type Tree=Leaf|Readonly<{kind:'object'|'ordered'|'indexed';path:Path;children:readonly Tree[]}>;
export type StructuredSourceTerms=Readonly<{owner:string;sourceDigest:string;roots:readonly Tree[]}>;
const record=(v:JsonValue|undefined):v is JsonObject=>!!v&&typeof v==='object'&&!Array.isArray(v);
const object=(s:RegistrySlot)=>s.type==='object'&&!!s.fields;
const fail=Symbol('structured source incomplete');
/** Only an extra conservation check on an independently parsed complete source.
 * Never a grammar, semantic authority, execution grant, graph binding or source
 * permit. Receipts rebuild this ephemeral tree from the original on replay. */
export function structuredSourceTerms(s:RecognitionExtractionSource,f:FlatTermsFrame,native:JsonObject,wire:JsonObject,
 obligations:readonly Oblig[],b:RecognitionWorkBudget):StructuredSourceTerms|null{
 const cap=recognitionNativeCalculator(f.owner);
 if(!hasFlatTermsFrame(s,f)||!structuredTermsOwner(f.owner)||!cap?.displayOnly||cap.variant!=='registered'||obligations.length>512)return null;
 const text=s.evidence.text,by=new Map<string,Oblig[]>(),used=new Set<string>(),all:{start:number;end:number;leaf:number}[]=[];
 const groups=recognitionSlotLayout(cap.input).filter(g=>g.indexed||g.members.some(m=>m.schema.items||m.schema.fields||m.schema.anyOf?.some(object)));
 const scope=new Set(groups.map(x=>x.key));let nodes=0;
 for(const o of obligations){
  b.tick();const a=o.atom;if(a.kind!=='parameter'||a.path[0]!=='parameters'||!scope.has(String(a.path[1])))continue;
  if(a.owner!==f.owner||a.branch!=='calculator'||a.scope!=='hypothetical'||a.polarity!=='positive'||o.start<=f.colon||o.end>text.length||
    !Number.isSafeInteger(o.start)||!Number.isSafeInteger(o.end)||o.end<=o.start)return null;
  const k=JSON.stringify(a.path.slice(1));const got=by.get(k)??[];got.push(o);by.set(k,got);
 }
 const ext=new WeakMap<Tree,Span>(),labels=new Set<string>();
 function visit(slot:RegistrySlot,n:JsonValue,w:JsonValue,path:Path,fixed?:readonly RegistrySlot[]):Tree{
  b.tick();if(++nodes>192||path.length>12)throw fail;
  const key=JSON.stringify(path),obs=by.get(key)??[];used.add(key);
  if(obs.some(o=>!same(o.atom.normalized,w)))throw fail;
  // Object branches require one disjoint, registry-defined singleton enum
  // discriminator, actually named by the source at the matching leaf. Neither
  // optional-field presence nor a model-selected branch is a discriminator.
  if(slot.anyOf){
   const choices=slot.anyOf;
   if(choices.length>=2&&choices.length<=8&&choices.every(object)&&record(n)&&record(w)){
    const layouts=choices.map(recognitionSlotLayout),pivots=layouts[0]!.filter(g=>layouts.every(l=>{
     const x=l.find(h=>h.key===g.key);return x?.required&&!x.indexed&&x.members[0]?.schema.type==='enum'&&x.members[0].schema.values?.length===1;}))
     .map(g=>g.key).filter(k=>new Set(layouts.map(l=>l.find(g=>g.key===k)!.members[0]!.schema.values![0])).size===choices.length);
    if(pivots.length!==1)throw fail;const k=pivots[0]!,v=n[k];if(typeof v!=='string'||w[k]!==v)throw fail;
    const i=layouts.findIndex(l=>l.find(g=>g.key===k)!.members[0]!.schema.values![0]===v);
    if(i<0||!(by.get(JSON.stringify([...path,k]))??[]).some(o=>o.atom.role===k&&o.atom.normalized===v&&
     s.evidence.lexical.some(x=>x.kind==='enum'&&!x.quoted&&x.key===k+'.'+v&&x.start===o.start&&x.end===o.end)))throw fail;
    return visit(choices[i]!,n,w,path);
   }
   const band=f.owner==='tax_by_rules'&&path[0]==='tax.bands'&&path.length===3&&path[2]==='tax.bands.upTo';
   const finite=band?'money':'percentage';
   if(choices.length!==2||!choices.every(x=>x.role===path.at(-1))||!choices.some(x=>x.type==='explicit_null')||!choices.some(x=>x.type===finite))throw fail;
   const choice=choices.find(x=>x.type===(n===null?'explicit_null':finite))!;return visit(choice,n,w,path);
  }
  let kind:'object'|'ordered'|'indexed'|null=null;const children:Tree[]=[];
  if(Array.isArray(n)&&(fixed||slot.type==='list'&&slot.items)){
   kind=fixed?'indexed':'ordered';if(!Array.isArray(w)||n.length!==w.length||fixed&&fixed.length!==n.length||n.length>120)throw fail;
   for(let i=0;i<n.length;i++){if(!Object.hasOwn(n,i)||!Object.hasOwn(w,i))throw fail;children.push(visit(fixed?.[i]??slot.items!,n[i]!,w[i]!,[...path,i]));}
  }else if(!fixed&&object(slot)&&record(n)&&record(w)){
   kind='object';if(Object.keys(w).length!==Object.keys(n).length)throw fail;
   const layout=recognitionSlotLayout(slot),names=new Set(layout.map(g=>g.key));
   if(Object.keys(n).some(k=>!names.has(k)||!Object.hasOwn(w,k)))throw fail;
   for(const g of layout){if(!Object.hasOwn(n,g.key)){if(g.required)throw fail;continue;}
    children.push(visit(g.members[0]!.schema,n[g.key]!,w[g.key]!,[...path,g.key],g.indexed?g.members.map(m=>m.schema):undefined));}
  }
  if(children.length&&kind){
   const parts=children.map(c=>ext.get(c)!);if(kind!=='object'&&parts.some((p,i)=>i>0&&parts[i-1]!.end>p.start))throw fail;
   const t={kind,path,children};ext.set(t,{start:Math.min(...parts.map(p=>p.start)),end:Math.max(...parts.map(p=>p.end))});return t;
  }
  const role=slot.role;if(!role||!obs.length||fixed||kind==='object'||kind==='indexed')throw fail;
  const empty=kind==='ordered',numeric=['integer','percentage','money'].includes(slot.type??'');
  let unit=slot.unit??null;if(slot.type==='money'&&slot.cadence==='month')unit='money_per_month';
  if(slot.type==='local_date')unit='local_date';if(empty)unit=null;
  const localLabel=slot.type==='text'&&((f.owner==='cashflow_calendar'&&role==='calendar.entries.label')||
    (f.owner==='priority_allocation'&&role==='budget.allocationTargets.label'));
  const bandNull=slot.type==='explicit_null'&&f.owner==='tax_by_rules'&&role==='tax.bands.upTo';
  const emptyBonus=empty&&f.owner==='bonus_goal'&&role==='savings.additions';
  if(!empty&&!(localLabel||numeric||slot.type==='local_date'||slot.type==='enum'||slot.type==='explicit_null'))throw fail;
  const typed=obs.filter(o=>(o.atom.role===role||bandNull&&o.atom.role==='explicit_open_final_band'||
    emptyBonus&&o.atom.role==='explicit_no_bonuses'||localLabel&&role==='budget.allocationTargets.label'&&o.atom.role==='stated_allocation_label')&&o.atom.unit===unit);
  if(!typed.length)throw fail;
  if(empty){if(!typed.some(o=>['нет','без выплат','без изменений'].includes(text.slice(o.start,o.end).toLocaleLowerCase('ru').trim())))throw fail;}
  else if(slot.type==='explicit_null'){
   if(n!==null||typeof w!=='string'||!typed.some(o=>text.slice(o.start,o.end)===w))throw fail;
   if(bandNull){const rows=native['tax.bands'];
    if(!Array.isArray(rows)||typeof path[1]!=='number'||!isTerminalOpenTaxBand(w,path[1],rows.length))throw fail;
   }else if(w.toLocaleLowerCase('ru')!=='не учитывать')throw fail;
  }else if(!same(n,w)||typeof w!=='string'||slot.type==='enum'&&!slot.values?.includes(w))throw fail;
  if(localLabel){const q=typed.filter(o=>s.evidence.syntax.some(x=>x.kind==='quote'&&x.start===o.start&&x.end===o.end)&&
    text[o.start]==='«'&&text[o.end-1]==='»'&&text.slice(o.start+1,o.end-1)===w);
   if(q.length!==1)throw fail;labels.add(q[0]!.start+':'+q[0]!.end);
  }
  // Each scalar's source binder already interpreted its exact original
  // spelling. Require an actual value occurrence, not just its column label.
  if(numeric&&!typed.some(o=>{const numbers=[...s.evidence.numbers,...s.evidence.wordNumbers];b.tick(numbers.length);return numbers.some(q=>!q.quoted&&q.start<o.end&&q.end>o.start);}))throw fail;
  const spans=typed.map(o=>({start:o.start,end:o.end}));for(const p of spans)all.push({...p,leaf:nodes});
  const t:Leaf={kind:empty?'empty':'leaf',path,role,unit,spans};ext.set(t,{start:Math.min(...spans.map(p=>p.start)),end:Math.max(...spans.map(p=>p.end))});return t;
 }
 try{
  const roots:Tree[]=[];for(const g of groups){
   if(Object.hasOwn(native,g.key)!==Object.hasOwn(wire,g.key)||g.required&&!Object.hasOwn(native,g.key))throw fail;
   if(Object.hasOwn(native,g.key))roots.push(visit(g.members[0]!.schema,native[g.key]!,wire[g.key]!,[g.key],g.indexed?g.members.map(m=>m.schema):undefined));
  }
  if(!roots.length||[...by.keys()].some(k=>!used.has(k))||s.evidence.syntax.some(q=>q.kind!=='quote'||!labels.has(q.start+':'+q.end)))throw fail;
  b.tick(all.length*(1+Math.ceil(Math.log2(all.length+1))));
  all.sort((a,c)=>a.start-c.start||c.end-a.end);let prior:{start:number;end:number;leaf:number}|undefined;
  for(const p of all){if(prior&&prior.end>p.start&&prior.leaf!==p.leaf)throw fail;if(!prior||p.end>prior.end)prior=p;}
  return freezeRecognitionValue({owner:f.owner,sourceDigest:s.frame.sourceDigest,roots});
 }catch(e){if(e===fail)return null;throw e;}
}
