import {calculatorRateBasisPoints} from '../../../packages/analyzer/src/calculators.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {bindRecognitionCalculatorQuery} from './analyzer-recognition-calculator-binding.ts';
import {recognitionExecutionKey,recognitionLeafSignature,recognitionFamilyForOwner} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {proposeRecognitionScalarAt,proposeRecognitionScheduleMonthIndexAt} from './analyzer-recognition-literal.ts';
import {recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {proveRecognitionSectionLink,isIssuedRecognitionSectionLink} from './analyzer-recognition-section-links.ts';
import type {RecognitionSectionLink,RecognitionCalculatorSection} from './analyzer-recognition-section-links.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

type S=Readonly<{start:number;end:number}>;
type Item=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
type Owner=RecognitionCalculatorSection['owner'];
export type RecognitionSectionChain=Readonly<{source:RecognitionExtractionSource;nodes:readonly VerifiedRecognitionNode[];
 links:readonly RecognitionSectionLink[];obligations:readonly Item[];semantic:ReturnType<typeof decodeRecognitionSemantic>}>;
const issued=new WeakSet<RecognitionSectionChain>();
export const isIssuedRecognitionSectionChain=(p:RecognitionSectionChain)=>issued.has(p)&&isIssuedRecognitionExtractionSource(p.source)&&
 p.links.every(l=>isIssuedRecognitionSectionLink(l,p.source));
const signature=(s:Owner)=>recognitionLeafSignature(s);
const semanticSignature=(o:Owner)=>recognitionFamilyForOwner(o)?.signature??signature(o);
const months='savings.months',rate='savings.annualRate',adds='savings.additions',target='savings.target',pr='scenario.percent';
const scalarLabels:ReadonlyMap<string,string>=new Map([['срок',months],['срок накопления',months],['горизонт накопления',months],
 ['ставка',rate],['ставка накоплений',rate],['доходность накоплений',rate],['номинальная ставка',rate],
 ['цель',target],['целевая сумма',target],['цель накопления',target],['процент',pr],['процент от суммы',pr]]);
const addHead=/^(?:пополнения|взносы)\s+в\s+конце\s+месяц(?:а|ев)(?:\s*[:=]\s*|\s+)/iu;

/** No rewritten questions, fabricated placeholders, parent/history lookup or
 * model output. Each source character belongs to a verified field, section
 * delimiter or heading. Closed supported nodes can form chains and fan-out. */
export function proveRecognitionSectionChain(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):RecognitionSectionChain|null{
 if(!isIssuedRecognitionExtractionSource(source)||basis.registryVersion!==recognitionWire.registry.version||
  basis.registryHash!==recognitionWire.registryHash||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
  typeof basis.accessRevision!=='string'||!basis.accessRevision||typeof basis.dataRevision!=='string'||!basis.dataRevision||
  recognitionDigest(basis)!==source.frame.basisDigest)return null;
 try{
  const {text,lexical,syntax}=source.evidence;
  budget.tick(text.length+2*lexical.length+syntax.length);
  if(text.length>4096||/[\p{Cf}\p{Cs}\x00-\x1f\x7f\u2028\u2029]/u.test(text)||lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined)||
     syntax.some(x=>x.kind!=='group_open'&&x.kind!=='group_close'))return null;
  const trim=(start:number,end:number):S=>{while(start<end&&/\s/u.test(text[start]!))start++;while(end>start&&/\s/u.test(text[end-1]!))end--;return {start,end};};
  const sourcePart=(s:S)=>text.slice(s.start,s.end);
  const ts=trim(0,text.length);
  const syntaxAt=(s:S)=>syntax.filter(x=>x.start<s.end&&x.end>s.start);
  const sections:RecognitionCalculatorSection[]=[],heads:S[]=[];
  let start=ts.start,lastOwner:Owner='deposit';
  // A decimal point/comma or field separator does not create a new section.
  for(const x of lexical){
   if(x.kind!=='operation'||x.key!=='percentage'&&x.key!=='savings_schedule')continue;
   let before=x.start,after=x.end;while(before>start&&/\s/u.test(text[before-1]!))before--;while(after<ts.end&&/\s/u.test(text[after]!))after++;
   if(!['.',';'].includes(text[before-1]??'')||text[after]!==':')continue;
   if(sections.length>=4)return null;
   const section=trim(start,before-1);if(section.start===section.end)return null;
   sections.push({...section,owner:lastOwner});heads.push({start:x.start,end:after+1});start=x.start;lastOwner=x.key;
  }
  if(sections.length<2)return null;
  const end=/[.!?]/u.test(text[ts.end-1]!)?trim(start,ts.end-1).end:ts.end;
  sections.push({...trim(start,end),owner:lastOwner});
  const links:RecognitionSectionLink[]=[],nodes:VerifiedRecognitionNode[]=[],obligations:Item[]=[];
  function note(branch:string,owner:Owner,path:readonly(string|number)[],normalized:JsonValue,span:S,role:string,unit:string|null=null,
   kind:Item['atom']['kind']='parameter'){
   budget.tick();obligations.push({id:branch+':chain:'+obligations.length,...span,atom:{branch,owner,path,normalized,role,unit,kind,polarity:'positive',scope:'hypothetical'}});
  }
  function head(id:string,owner:Owner,span:S){
   const sig=semanticSignature(owner);for(const [field,kind] of [['action','intent'],['subject','subject'],['operation','operation']] as const)
    note(id,owner,[field],sig[field]!,span,field,null,kind);
  }
  const literal=(owner:Owner,path:readonly(string|number)[],span:S)=>proposeRecognitionScalarAt(source,{frame:source.frame,
   executionKey:recognitionExecutionKey(signature(owner)),variant:'registered',mode:'hypothesis',path,
   ...(path[0]===rate?{normalizationScope:'complete_nominal_fixed_product' as const}:{})},budget,span);
  const p1=sections[0]!;
  if(syntaxAt(p1).length)return null;
  const bound=bindRecognitionCalculatorQuery(source,basis,budget,{...p1,id:'t1'});
  let p:JsonObject;
  if(bound.status==='proven'&&bound.node.operation==='deposit'){p=bound.node.parameters!;
   obligations.push(...bound.obligations);}
  else{
   // Bounded natural fixed deposit, full product wording (no rate-period
   // default). For bare zero only, nominal interest is zero in every cadence.
   const m=/^(?:(?:рассчитай(?:те)?|посчитай(?:те)?)\s+)?вклад\s+(?<amount>.+?)\s+под\s+(?<rate>.+?)\s+на\s+(?<term>.+?)\s+(?<cap>без\s+капитализации|с\s+(?:ежемесячной\s+)?капитализацией)$/diu.exec(sourcePart(p1));
   if(!m?.indices?.groups)return null;
   head('t1','deposit',{start:p1.start,end:p1.start+m[0].indexOf(m.groups!.amount!)});
   const rg=(name:string)=>{const [a,b]=m.indices!.groups![name]!;return {start:p1.start+a,end:p1.start+b};};
   const a=literal('deposit',['deposit.principal'],rg('amount')),n=literal('deposit',['deposit.months'],rg('term'));
   const r=literal('deposit',['deposit.annualRate'],rg('rate'));
   const bare=r.status!=='scalar_proposal'?literal('percentage',[pr],rg('rate')):undefined;
   if(a.status!=='scalar_proposal'||a.sourceUnit!=='RUB'||typeof a.normalizedValue!=='string'||!/^([1-9][0-9]{0,15})$/u.test(a.normalizedValue)||n.status!=='scalar_proposal'||
    r.status!=='scalar_proposal'&&!(bare?.status==='scalar_proposal'&&bare.sourceUnit==='percent'&&bare.normalizedValue==='0'))return null;
   const annual=r.status==='scalar_proposal'?r.normalizedValue:'0';calculatorRateBasisPoints(annual);
   p={'deposit.principal':a.normalizedValue,'deposit.months':n.normalizedValue,'deposit.annualRate':annual,'deposit.capitalization':!/^без/iu.test(m.groups!.cap!)};
   for(const [role,key,unit] of [['deposit.principal','amount','RUB'],['deposit.annualRate','rate',r.status==='scalar_proposal'?r.sourceUnit:'percent'],
     ['deposit.months','term',n.sourceUnit],['deposit.capitalization','cap',null]] as const)
    note('t1','deposit',['parameters',role],p[role]!,rg(key),role,unit);
  }
  const addNode=(owner:Owner,parameters:JsonObject)=>nodes.push({id:'t'+(nodes.length+1),...signature(owner),parameters,visible:true,variant:'registered',proof:'true'});
  addNode('deposit',p);
  for(let i=1;i<sections.length;i++){
   const s=sections[i]!,owner=s.owner;
   if(owner==='deposit')return null;const id='t'+(i+1);head(id,owner,heads[i-1]!);
   const from=heads[i-1]!.end,body=text.slice(from,s.end);
   const fields:S[]=[],params:JsonObject={};let at=from;
   for(const delim of body.matchAll(/;|,\s+/gu)){const cut=from+delim.index!;fields.push(trim(at,cut));at=cut+delim[0].length;}
   fields.push(trim(at,s.end));if(fields.length>5)return null;
   let linkCount=0;
   for(const f of fields){
    budget.tick(f.end-f.start);
    const raw=sourcePart(f);
    if(syntaxAt(f).length){
     const link=proveRecognitionSectionLink(source,sections,i,f,budget);
     if(!link||Object.hasOwn(params,link.destination))return null;
     params[link.destination]={ref:link.binding.producer,output:link.binding.output};
     note(id,owner,['parameters',link.destination],params[link.destination]!,link.occurrence,link.destination,'RUB','reference');links.push(link);linkCount++;continue;
    }
    const add=owner==='savings_schedule'&&addHead.exec(raw);
    if(add){
     if(Object.hasOwn(params,adds))return null;
     const rows:JsonValue[]=[],seen=new Set<number>();let cursor=f.start+add[0].length;
     for(const row of text.slice(cursor,f.end).split('/')){
      const cell=trim(cursor,cursor+row.length);cursor+=row.length+1;
      const mo=/^(?<index>[1-9][0-9]{0,2})\s*:\s*(?<amount>.+)$/du.exec(sourcePart(cell));
      if(!mo?.indices?.groups||rows.length>=120)return null;
      const sp=(key:string)=>{const [a,b]=mo.indices!.groups![key]!;return {start:cell.start+a,end:cell.start+b};};
      const index=proposeRecognitionScheduleMonthIndexAt(source,rows.length,budget,sp('index'));
      const value=literal(owner,[adds,rows.length,'savings.additions.amount'],sp('amount'));
      if(!index||seen.has(index.month)||value.status!=='scalar_proposal'||value.sourceUnit!=='RUB')return null;
      const indexPath=['parameters',adds,rows.length,'savings.additions.month'];
      note(id,owner,indexPath,index.v,sp('index'),'savings.additions.month','schedule_month_index');
      note(id,owner,['parameters',adds,rows.length,'savings.additions.amount'],value.normalizedValue,sp('amount'),'savings.additions.amount','RUB');
      seen.add(index.month);rows.push({'savings.additions.month':index.v,'savings.additions.amount':value.normalizedValue});
     }
     params[adds]=rows;note(id,owner,['parameters',adds],rows,{start:f.start,end:f.start+add[0].length},'end_of_model_month');continue;
    }
    // Match the longest registered label at this physical position; its scalar
    // must occupy the rest of the same field. Decimal commas remain numeric.
    const labels=[...scalarLabels.keys()].sort((a,b)=>b.length-a.length);
    let parsed=false;
    for(const label of labels){
     const m=new RegExp('^'+label.replaceAll(' ','\\s+')+'(?:\\s*[:=]\\s*|\\s+)(?<value>.+)$','diu').exec(raw);
     if(!m?.indices?.groups)continue;
     const role=scalarLabels.get(label)!;
     if(owner==='percentage'&&role!==pr||owner==='savings_schedule'&&role===pr||Object.hasOwn(params,role))return null;
     const [a,b]=m.indices.groups.value!,v=literal(owner,[role],{start:f.start+a,end:f.start+b});if(v.status!=='scalar_proposal')return null;
     if(role===rate||role===pr)calculatorRateBasisPoints(v.normalizedValue);
     params[role]=v.normalizedValue;note(id,owner,['parameters',role],v.normalizedValue,f,role,v.sourceUnit);parsed=true;break;
    }
    if(!parsed)return null;
   }
   if(linkCount!==1)return null;
   if(owner==='percentage'&&!Object.hasOwn(params,pr))return null;
   if(owner==='savings_schedule'){
    if(!Object.hasOwn(params,months)||!Object.hasOwn(params,rate)||!Array.isArray(params[adds]))return null;
    if((params[adds] as JsonObject[]).some(row=>Number(row['savings.additions.month'])>Number(params[months])))return null;
   }
   addNode(owner,params);
  }
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:nodes.map((n,i)=>({id:n.id,...semanticSignature(sections[i]!.owner),parameters:n.parameters}))}));
  const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',presentation:'pass',effects:'pass'} as const;
  const claims=obligations.map(o=>{
   let v:JsonValue|undefined=semantic.tasks.find(n=>n.id===o.atom.branch);
   for(const k of o.atom.path)v=v&&typeof v==='object'?(v as JsonObject)[k]:undefined;
   return {occurrence:o.id,atom:{...o.atom,normalized:v!},sourceObligations:[o.id]};
  });
  if(compareRecognitionCoverage({original:text,obligations,claims,origins:[],issues:[],hard,grammarComplete:true,model:false,
   readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')return null;
  const proof=freezeRecognitionValue({source,nodes,links,obligations,semantic});issued.add(proof);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
