import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {nativeExactOwner,syntheticConsumersDigest,syntheticConsumersPurpose} from './analyzer-recognition-exact-output-registry.ts';
import {currentTypedExactGrant,typedEdgeVersion,type SyntheticExactRefGrant} from './analyzer-recognition-exact-grant.ts';
import {readExactRoot} from './analyzer-recognition-percentage-reference.ts';
import {explicitExpressionVariableValue} from '../../../packages/analyzer/src/next/financial-expression.ts';
import {isDeepStrictEqual} from 'node:util';
import {foldRecognitionText} from './analyzer-recognition-extraction.ts';
import {parseRecognitionSavingsScheduleAdditions} from './analyzer-recognition-savings-schedule-source.ts';
import {cadenceInvariantDepositRate,naturalSectionDeposit,unspecifiedSectionDepositMode} from './analyzer-recognition-section-deposit-cadence.ts';
import {recognitionSlotEnum} from './analyzer-recognition-slot-enum.ts';
import {calculatorMoneyInputMaximumMinor,calculatorRateBasisPoints} from '../../../packages/analyzer/src/calculators.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {bindRecognitionCalculatorQuery,verifyRecognitionCalculatorCandidate} from './analyzer-recognition-calculator-binding.ts';
import {recognitionCalculatorSlot} from './analyzer-recognition-calculators.ts';
import {bindRecognitionFormula} from './analyzer-recognition-formula.ts';
import {recognitionExecutionKey,recognitionLeafSignature,recognitionFamilyForOwner} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {proposeRecognitionFiniteRubleAmountAt,proposeRecognitionScalarAt,proposeRecognitionScheduleMonthIndexAt} from './analyzer-recognition-literal.ts';
import {isStrictRecognitionMoneyOutputAnnotation} from './analyzer-recognition-native-money-outputs.ts';
import {isRecognitionCheckpoint,recognitionHasUnfilteredLedgerScope,recognitionSectionChainEditVersion,recognitionSectionChainRestoreVersion} from './analyzer-recognition-read-contract.ts';
import type {RecognitionSectionReportLabel} from './analyzer-recognition-section-report-label.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {inheritRecognitionSectionLink,proveRecognitionSectionLink,isIssuedRecognitionSectionLink} from './analyzer-recognition-section-links.ts';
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
// Not an issued historical/edit/restore section chain. A new exact graph has
// a terminal-only consumer and must be reconstructed in its own artifact scope.
const typed=new WeakMap<RecognitionSectionChain,{grant:SyntheticExactRefGrant;original:NonNullable<ReturnType<typeof readExactRoot>>['original']}>();
export function liveExactConsumerChain(p:RecognitionSectionChain){
 const g=typed.get(p);return !!g&&currentTypedExactGrant(g.grant,g.grant.ownerId)&&isIssuedRecognitionExtractionSource(p.source)&&p.nodes.length===2&&p.links.length===1&&
   p.links.every(l=>isIssuedRecognitionSectionLink(l,p.source)&&l.binding.proof.version===typedEdgeVersion(g.grant)&&l.binding.proof.authority===g.grant.scope);
}
export function exactChainSelection(c:RecognitionSectionChain,plan:import('./analyzer-recognition-plan.ts').SealedRecognitionPlan,
 step:JsonObject,selected:ReadonlySet<string>,nSources:number){
 if(!liveExactConsumerChain(c)||c.source.frame.requestId!==plan.requestId||c.source.frame.basisDigest!==plan.basisDigest||
  c.source.frame.sourceDigest!==plan.sourceDigest||!isDeepStrictEqual(c.nodes,plan.nodes)||!isDeepStrictEqual(c.links.map(l=>l.binding),plan.bindings)||
  step.id!=='t1'||nSources||selected.size!==2||!selected.has(recognitionResultKey)||!selected.has(c.links[0]!.output.wire)||
  !isDeepStrictEqual(step,plan.plan.steps[0])||!isDeepStrictEqual(step.inputs,c.nodes[0]?.parameters))return null;
 const x=c.links[0]!.output;return {product:{output:x.wire,locator:x.locator},authority:typed.get(c)!.grant.scope,manifest:syntheticConsumersDigest,staged:typedEdgeVersion(typed.get(c)!.grant)==='staged-exact-output-consumer/1'};
}
export function recheckExactChainRoot(c:RecognitionSectionChain,b:RecognitionWorkBudget){
 const x=typed.get(c);return !!x&&liveExactConsumerChain(c)&&verifyRecognitionCalculatorCandidate(x.original,x.original.expectedTask,b);
}
export function exactChainAuthority(c:RecognitionSectionChain){return liveExactConsumerChain(c)?typed.get(c)!.grant.scope:null;}

const zeroRateOnly=new WeakSet<RecognitionSectionChain>();
const editOrigins=new WeakMap<RecognitionSectionChain,RecognitionSectionChain>();
const editCounts=new WeakMap<RecognitionSectionChain,number>();
export const recognitionSectionChainEditLimit=5;
export const isIssuedRecognitionSectionChain=(p:RecognitionSectionChain):boolean=>issued.has(p)&&isIssuedRecognitionExtractionSource(p.source)&&
 p.links.every(l=>isIssuedRecognitionSectionLink(l,p.source))&&(!editOrigins.has(p)||isIssuedRecognitionSectionChain(editOrigins.get(p)!));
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
export function proveRecognitionSectionChain(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,grant?:SyntheticExactRefGrant):RecognitionSectionChain|null{
 if(!isIssuedRecognitionExtractionSource(source)||basis.registryVersion!==recognitionWire.registry.version||
  basis.registryHash!==recognitionWire.registryHash||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
  typeof basis.accessRevision!=='string'||!basis.accessRevision||typeof basis.dataRevision!=='string'||!basis.dataRevision||
  recognitionDigest(basis)!==source.frame.basisDigest)return null;
 try{
  if(grant&&(grant.purpose!==syntheticConsumersPurpose||!currentTypedExactGrant(grant,basis.ownerId)||basis.checkpointHead!==null||basis.checkpointMac!==null||
   Object.keys(basis).some(k=>k.startsWith('clarification'))))return null;
  const {text,lexical,syntax,incomplete}=source.evidence;
  budget.tick(text.length+2*lexical.length+syntax.length);
  if(text.length>4096||incomplete.length||/[\p{Cf}\p{Cs}\x00-\x1f\x7f\u2028\u2029]/u.test(text))return null;
  const trim=(start:number,end:number):S=>{while(start<end&&/\s/u.test(text[start]!))start++;while(end>start&&/\s/u.test(text[end-1]!))end--;return {start,end};};
  const sourcePart=(s:S)=>text.slice(s.start,s.end);
  const ts=trim(0,text.length);
  const syntaxAt=(s:S)=>syntax.filter(x=>x.start<s.end&&x.end>s.start);
  const sections:RecognitionCalculatorSection[]=[],heads:S[]=[];
  const starts=new Map<number,{owner:Owner;end:number}>();
  const quotes=syntax.filter(item=>item.kind==='quote');
  // A decimal point/comma or field separator does not create a new section.
  for(const x of lexical){
   budget.tick();
   if(x.quoted)continue;
   const native=x.kind==='operation'&&(x.key==='percentage'||x.key==='savings_schedule');
   const namedFormula=x.kind==='action'&&x.key==='compute'&&quotes.some(q=>q.start>x.end&&q.start-x.end<=64&&
    /^\s+[\p{L}]+(?: +[\p{L}]+)*\s+$/u.test(text.slice(x.end,q.start)));
   if(!native&&!namedFormula)continue;
   let before=x.start,after=x.end;while(before>ts.start&&/\s/u.test(text[before-1]!))before--;while(after<ts.end&&/\s/u.test(text[after]!))after++;
   if(!['.',';'].includes(text[before-1]??'')||native&&text[after]!==':')continue;
   starts.set(x.start,{owner:namedFormula?'financial_expression':x.key as Owner,end:namedFormula?after:after+1});
  }
  let start=ts.start,lastOwner:Owner='deposit';
  for(const [at,next] of [...starts].sort(([a],[b])=>a-b)){
   const before=trim(start,at).end;
   if(sections.length>=4)return null;
   const section=trim(start,before-1);if(section.start===section.end)return null;
   sections.push({...section,owner:lastOwner});heads.push({start:at,end:next.end});start=at;lastOwner=next.owner;
  }
  if(!sections.length)return null;
  const end=/[.!?]/u.test(text[ts.end-1]!)?trim(start,ts.end-1).end:ts.end;
  sections.push({...trim(start,end),owner:lastOwner});
  const links:RecognitionSectionLink[]=[],nodes:VerifiedRecognitionNode[]=[],obligations:Item[]=[];
  function note(branch:string,owner:Owner,path:readonly(string|number)[],normalized:JsonValue,span:S,role:string,unit:string|null=null,
   kind:Item['atom']['kind']='parameter',normalization?:Item['atom']['normalization']){
   budget.tick();obligations.push({id:branch+':chain:'+obligations.length,...span,atom:{branch,owner,path,normalized,role,unit,kind,polarity:'positive',scope:'hypothetical',...(normalization?{normalization}:{})}});
  }
  function head(id:string,owner:Owner,span:S){
   const sig=semanticSignature(owner);for(const [field,kind] of [['action','intent'],['subject','subject'],['operation','operation']] as const)
    note(id,owner,[field],sig[field]!,span,field,null,kind);
  }
  const literal=(owner:Owner,path:readonly(string|number)[],span:S)=>proposeRecognitionScalarAt(source,{frame:source.frame,
   executionKey:recognitionExecutionKey(signature(owner)),variant:'registered',mode:'hypothesis',path,
   ...(path[0]===rate?{normalizationScope:'complete_nominal_fixed_product' as const}:{})},budget,span);
  const amount=(owner:Owner,path:readonly(string|number)[],span:S)=>proposeRecognitionFiniteRubleAmountAt(source,{path,
   executionKey:recognitionExecutionKey(signature(owner))},budget,span);
  const noteScale=(id:string,owner:Owner,path:readonly(string|number)[],v:NonNullable<ReturnType<typeof amount>>)=>{
   if(v.spans.scale)note(id,owner,path,v.normalizedValue,v.spans.scale,v.role,'RUB','parameter',v.normalization);
  };
  const p1=sections[0]!;
  if(grant&&sections.length!==2)return null;const fresh=grant?readExactRoot(source,basis,p1,budget,grant):null;
  if(grant&&(!fresh||!nativeExactOwner(fresh.view.node.operation)))return null;
  const formula=syntaxAt(p1).length?bindRecognitionFormula(source,basis,budget,{...p1,id:'t1'}):null;
  // The existing two-section native calculator path keeps its own proof.
  if(!grant&&sections.length===2&&formula?.status!=='proven'&&sections[1]?.owner!=='financial_expression')return null;
  if(formula&&formula.status!=='proven')return null;
  const bound=fresh?.view??(formula?null:bindRecognitionCalculatorQuery(source,basis,budget,{...p1,id:'t1'}));
  let p:JsonObject,rootOwner:Owner='deposit',unprovedCompounding=false;
  if(formula?.status==='proven'){
   rootOwner='financial_expression';p=formula.node.parameters!;sections[0]={...p1,owner:rootOwner};
   obligations.push(...formula.obligations);
  }else if(bound?.status==='proven'&&bound.node.variant==='registered'&&(bound.node.operation==='deposit'||bound.node.operation==='loan'||!!grant&&nativeExactOwner(bound.node.operation))){
   rootOwner=bound.node.operation;p=bound.node.parameters!;sections[0]={...p1,owner:rootOwner};
   obligations.push(...bound.obligations);}
  else{
   // Bounded natural fixed deposit, full product wording (no rate-period
   // default). For bare zero only, nominal interest is zero in every cadence.
   const m=naturalSectionDeposit.exec(sourcePart(p1));
   if(!m?.indices?.groups)return null;
   head('t1','deposit',{start:p1.start,end:p1.start+m[0].indexOf(m.groups!.amount!)});
   const rg=(name:string)=>{const [a,b]=m.indices!.groups![name]!;return {start:p1.start+a,end:p1.start+b};};
   const a=amount('deposit',['deposit.principal'],rg('amount')),n=literal('deposit',['deposit.months'],rg('term'));
   const r=literal('deposit',['deposit.annualRate'],rg('rate'));
   const bare=r.status!=='scalar_proposal'?literal('percentage',[pr],rg('rate')):undefined;
   if(!a||!/^([1-9][0-9]{0,15})$/u.test(a.normalizedValue)||n.status!=='scalar_proposal'||
    r.status!=='scalar_proposal'&&!(bare?.status==='scalar_proposal'&&bare.sourceUnit==='percent'&&bare.normalizedValue==='0'))return null;
   const annual=r.status==='scalar_proposal'?r.normalizedValue:'0';calculatorRateBasisPoints(annual);
   unprovedCompounding=unspecifiedSectionDepositMode(m.groups!.cap!);
   if(unprovedCompounding&&!cadenceInvariantDepositRate(annual))return null;
   p={'deposit.principal':a.normalizedValue,'deposit.months':n.normalizedValue,'deposit.annualRate':annual,'deposit.capitalization':!/^без/iu.test(m.groups!.cap!)};
   for(const [role,key,unit] of [['deposit.principal','amount','RUB'],['deposit.annualRate','rate',r.status==='scalar_proposal'?r.sourceUnit:'percent'],
     ['deposit.months','term',n.sourceUnit],['deposit.capitalization','cap',null]] as const)
    note('t1','deposit',['parameters',role],p[role]!,rg(key),role,unit);
   noteScale('t1','deposit',['parameters','deposit.principal'],a);
  }
  const addNode=(owner:Owner,parameters:JsonObject)=>nodes.push({id:'t'+(nodes.length+1),...signature(owner),parameters,visible:true,variant:'registered',proof:'true'});
  addNode(rootOwner,p);
  for(let i=1;i<sections.length;i++){
   const s=sections[i]!,owner=s.owner;
   if(owner==='financial_expression'){
    const pending:RecognitionSectionLink[]=[];
    const proof=bindRecognitionFormula(source,basis,budget,{...s,id:'t'+(i+1)},(span,unit,index)=>{
     const link=proveRecognitionSectionLink(source,sections,i,span,budget,{unit,index},grant);
     if(!link)return null;
     pending.push(link);
     return {ref:link.binding.producer,output:link.binding.output};
    });
    if(proof.status!=='proven'||!pending.length||grant&&pending.length!==1)return null;
    obligations.push(...proof.obligations);links.push(...pending);
    addNode(owner,proof.node.parameters!);
    continue;
   }
   if(owner!=='savings_schedule'&&owner!=='percentage')return null;const id='t'+(i+1);head(id,owner,heads[i-1]!);
   const from=heads[i-1]!.end,body=text.slice(from,s.end);
   const fields:S[]=[],params:JsonObject={};let at=from;
   for(const delim of body.matchAll(/;|,\s+/gu)){const cut=from+delim.index!;fields.push(trim(at,cut));at=cut+delim[0].length;}
   fields.push(trim(at,s.end));if(fields.length>5)return null;
   let linkCount=0;
   for(const f of fields){
    budget.tick(f.end-f.start);
    const raw=sourcePart(f);
    if(syntaxAt(f).length){
     const link=proveRecognitionSectionLink(source,sections,i,f,budget,undefined,grant);
     if(!link||Object.hasOwn(params,link.destination))return null;
     params[link.destination]={ref:link.binding.producer,output:link.binding.output};
     note(id,owner,['parameters',link.destination],params[link.destination]!,link.occurrence,link.destination,'RUB','reference');links.push(link);linkCount++;continue;
    }
    const add=owner==='savings_schedule'&&addHead.exec(raw);
    if(add){
     if(Object.hasOwn(params,adds))return null;
     const rows:JsonValue[]=[],seen=new Set<number>();let cursor=f.start+add[0].length;
     if(grant){if(sourcePart(trim(cursor,f.end)).toLocaleLowerCase('ru')!=='нет')return null;
      params[adds]=rows;note(id,owner,['parameters',adds],rows,f,'explicit_no_further_additions');continue;}

     for(const row of text.slice(cursor,f.end).split('/')){
      const cell=trim(cursor,cursor+row.length);cursor+=row.length+1;
      const mo=/^(?<index>[1-9][0-9]{0,2})\s*:\s*(?<amount>.+)$/du.exec(sourcePart(cell));
      if(!mo?.indices?.groups||rows.length>=120)return null;
      const sp=(key:string)=>{const [a,b]=mo.indices!.groups![key]!;return {start:cell.start+a,end:cell.start+b};};
      const index=proposeRecognitionScheduleMonthIndexAt(source,rows.length,budget,sp('index'));
      const value=amount(owner,[adds,rows.length,'savings.additions.amount'],sp('amount'));
      if(!index||seen.has(index.month)||!value)return null;
      const indexPath=['parameters',adds,rows.length,'savings.additions.month'];
      note(id,owner,indexPath,index.v,sp('index'),'savings.additions.month','schedule_month_index');
      note(id,owner,['parameters',adds,rows.length,'savings.additions.amount'],value.normalizedValue,sp('amount'),'savings.additions.amount','RUB');
      noteScale(id,owner,['parameters',adds,rows.length,'savings.additions.amount'],value);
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
     const [a,b]=m.indices.groups.value!,rhs={start:f.start+a,end:f.start+b};
     const finite=role===target?amount(owner,[role],rhs):null;
     const v=role===target?finite:literal(owner,[role],rhs);
     if(v?.status!=='scalar_proposal')return null;
     if(role===rate||role===pr)calculatorRateBasisPoints(v.normalizedValue);
     if(finite)noteScale(id,owner,['parameters',role],finite);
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
  const insideFormula=(x:S)=>sections.some(section=>section.owner==='financial_expression'&&x.start>=section.start&&x.end<=section.end);
  if(lexical.some(x=>x.quoted&&!insideFormula(x))||syntax.some(x=>x.kind==='quote'&&!insideFormula(x))||
   lexical.some(x=>(x.kind==='entity'||x.entityRef!==undefined)&&
   !links.some(l=>isStrictRecognitionMoneyOutputAnnotation(x,l.outputOccurrence))))return null;
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:nodes.map((n,i)=>i===0&&fresh?fresh.view.expectedTask:{id:n.id,...semanticSignature(sections[i]!.owner),parameters:n.parameters})}));
  const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',presentation:'pass',effects:'pass'} as const;
  const claims=obligations.map(o=>{
   let v:JsonValue|undefined=semantic.tasks.find(n=>n.id===o.atom.branch);
   for(const k of o.atom.path)v=v&&typeof v==='object'?(v as JsonObject)[k]:undefined;
   return {occurrence:o.id,atom:{...o.atom,normalized:v!},sourceObligations:[o.id]};
  });
  if(compareRecognitionCoverage({original:text,obligations,claims,origins:[],issues:[],hard,grammarComplete:true,model:false,
   readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')return null;
  if(grant&&(links.length!==1||links[0]!.binding.producer!=='t1'||links[0]!.binding.consumer!=='t2'||!fresh))return null;
  const proof=freezeRecognitionValue({source,nodes,links,obligations,semantic});
  if(grant&&fresh)typed.set(proof,{grant,original:fresh.original});else issued.add(proof);
  if(unprovedCompounding)zeroRateOnly.add(proof);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

// A selector may be inherited only across a fully consumed, delimited edit
// in the same message. A following explicit selector starts a new section.
const selector=/^\s*(?<selector>в\s+разделе\s+(?<index>[1-5]))\s*:\s*/diu;
export const recognitionSectionEditTextLimit=1536;
export const potentialRecognitionSectionChainEdit=(text:string)=>text.length<=recognitionSectionEditTextLimit&&/^\s*в\s+разделе\s+[0-9]/iu.test(text);
const maxFields=12;
function editFields(text:string){
 const spans:{start:number;end:number;ordered:boolean}[]=[];let start=0,ordered=false;
 // A comma in a number or "и" inside a numeral is not a separator.
 const delimiters=/;\s*(?:(затем)\s+)?|,\s*(затем)\s+|\s+и\s+(?=в\s+разделе\s+[1-5]\s*:)/giu;
 for(const d of text.matchAll(delimiters)){
  if(spans.length>=maxFields-1)return null;
  spans.push({start,end:d.index!,ordered});start=d.index!+d[0].length;ordered=!!(d[1]||d[2]);
 }
 spans.push({start,end:text.length,ordered});return spans;
}

/** All fields are interpreted against the same issued graph and only a fully
 * proved final patch is returned. Never claim or publish an intermediate DAG. */
export function extendRecognitionSectionChainEdit(source:RecognitionExtractionSource,basis:JsonObject,original:RecognitionSectionChain,
 parent:RecognitionCheckpoint,parentPlanDigest:string,budget:RecognitionWorkBudget):RecognitionSectionChain|null{
 try{
  const edits=editCounts.get(original)??0;
  if(!isIssuedRecognitionExtractionSource(source)||!isIssuedRecognitionSectionChain(original)||edits>=recognitionSectionChainEditLimit||
   basis.sectionChainEdit!==recognitionSectionChainEditVersion||!recognitionHasUnfilteredLedgerScope(basis)||
   source.frame.basisDigest!==recognitionDigest(basis)||!isRecognitionCheckpoint(parent)||parent.head!==original.source.frame.requestId||
   basis.checkpointHead!==parent.head||basis.checkpointMac!==parent.mac||!(/^[a-f0-9]{64}$/u).test(parentPlanDigest)||
   source.frame.requestId===parent.head||original.nodes[0]?.id!=='t1')return null;
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>recognitionSectionEditTextLimit||syntax.length||incomplete.length||/[\p{Cf}\p{Cs}\x00-\x1f\x7f\u2028\u2029]/u.test(text)||
   lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined))return null;
  budget.tick(text.length+lexical.length);
  const fields=editFields(text);if(!fields)return null;
  const obligations:Item[]=[],patches=new Map<number,JsonObject>(),seen=new Set<string>();
  let index=-1;
  for(const [i,field] of fields.entries()){
   let {start,end}=field;
   while(start<end&&/\s/u.test(text[start]!))start++;
   while(start<end&&/\s/u.test(text[end-1]!))end--;
   const match=selector.exec(text.slice(start,end));
   const selectorSpan=match?.indices?.groups?.selector;
   const selected=selectorSpan?{start:start+selectorSpan[0],end:start+selectorSpan[1]}:null;
   if(match){index=Number(match.groups!.index)-1;start+=match[0].length;}
   const node=original.nodes[index],originalParameters=node?.parameters;
   if(start>=end||!node||node.id!=='t'+(index+1)||node.variant!=='registered'||!originalParameters)return null;
   const parameters=patches.get(index)??{...originalParameters},executionKey=recognitionExecutionKey(node),variant=node.variant;
   const prefix=fields.length===1?'chain-edit:':'chain-edit:'+i+':';
   let key:string,value:JsonValue;
   const list=addHead.exec(text.slice(start,end));
   let identity:string|undefined;
   if(node.operation==='financial_expression'){
    const variable=/^(?:переменная\s+)?(?<key>[a-zA-Z])\s*[:=]\s*(?<rhs>.+)$(?![\s\S])/diu.exec(text.slice(start,end)),idx=variable?.indices?.groups;
    if(!variable?.groups||!idx||!/^[a-zA-Z]$/u.test(variable.groups.key!))return null;
    key='formula.variables';const values=parameters[key],keyField='formula.variables.key',unitField='formula.variables.unit',valueField='formula.variables.value';
    const code=variable.groups.key!.toLowerCase();if(!Array.isArray(values)||values.length>16)return null;
    const matching=values.flatMap((row,pos)=>row&&typeof row==='object'&&!Array.isArray(row)&&row[keyField]===code?[{row,pos}]:[]);
    if(matching.length!==1)return null;
    const {row,pos}=matching[0]!,path=['parameters',key,pos,valueField];
    if(typeof row[valueField]!=='string'||original.links.some(l=>l.binding.consumer===node.id&&isDeepStrictEqual(l.binding.path,['inputs',key,pos,valueField])))return null;
    const typed=explicitExpressionVariableValue(variable.groups.rhs!,row[unitField]);if(!typed||typed.value===row[valueField])return null;
    identity=key+':'+pos;value=values.map((entry,j)=>j===pos?{...row,[valueField]:typed.value}:entry);
    const atom={branch:node.id,owner:node.operation,path,normalized:typed.value,role:valueField,unit:typed.unit,kind:'parameter',polarity:'positive',scope:'hypothetical'} as const;
    if(selected)obligations.push({id:prefix+'selector',...selected,atom});
    const right=start+idx.rhs![0];
    obligations.push({id:prefix+'key',start:start+idx.key![0],end:start+idx.key![1],atom:{...atom,path:['parameters',key,pos,keyField],normalized:code,role:keyField,unit:null}},
     {id:prefix+'value',start:right+typed.number.start,end:right+typed.number.end,atom},
     {id:prefix+'unit',start:right+typed.unitSpan.start,end:right+typed.unitSpan.end,atom:{...atom,path:['parameters',key,pos,unitField],role:unitField,normalized:typed.unit}});
   }else if(list&&node.operation==='savings_schedule'&&Array.isArray(parameters[adds])){
    key=adds;
    const valueStart=start+list[0].length;if(valueStart>=end)return null;
    const raw=foldRecognitionText(text.slice(valueStart,end));
    const folded={value:raw.value,spans:raw.spans.map(s=>({start:s.start+valueStart,end:s.end+valueStart}))};
    // The final horizon is validated after all edits. No implicit truncation.
    const parsed=parseRecognitionSavingsScheduleAdditions(source,folded,{start:0,end:folded.value.length},600,budget);
    if(!parsed)return null;
    value=parsed.additions;
    const atom={branch:node.id,owner:node.operation,path:['parameters',key],normalized:value,role:key,unit:null,
     kind:'parameter',polarity:'positive',scope:'hypothetical'} as const;
    if(selected)obligations.push({id:prefix+'selector',...selected,atom});
    obligations.push({id:prefix+'role',start,end:valueStart,atom});
    for(const [j,row] of parsed.rows.entries()){
     const m=row.month,a=row.amount;
     obligations.push({id:prefix+j+':month',...m.span,atom:{...atom,path:['parameters',...m.path],role:'savings.additions.month',unit:'schedule_month_index',normalized:m.value}});
     const scale='scale' in a.spans?a.spans.scale:undefined;
     for(const [k,span] of [a.spans.value,...(scale?[scale]:[]),a.spans.unit].entries())
      obligations.push({id:prefix+j+':amount:'+k,...span,atom:{...atom,path:['parameters',...a.path],role:'savings.additions.amount',unit:'RUB',normalized:a.normalizedValue,
       ...('normalization'in a?{normalization:a.normalization}:{})}});
    }
   }else{
    const roles=lexical.flatMap(role=>{
     budget.tick();
     if(role.start!==start||role.end>=end||role.kind!=='parameter'||typeof parameters[role.key]!=='string'||
      original.links.some(link=>link.binding.consumer===node.id&&link.destination===role.key))return [];
     const slot=(recognitionCalculatorSlot(executionKey,variant,[role.key],budget)??
      recognitionCalculatorSlot(executionKey,variant,[role.key],budget,'explicit_named_graph_enum'))?.slot;
     return slot?.role===role.key?[{role,slot}]:[];
    });
    if(!roles.length)return null;
    const max=Math.max(...roles.map(x=>x.role.end)),long=roles.filter(x=>x.role.end===max);
    if(long.length!==1)return null;
    const {role,slot}=long[0]!;key=role.key;
    const tail=text.slice(role.end,end),delim=/^(?:\s*[:=]\s*|\s+)/u.exec(tail);
    if(!delim||delim[0].length===tail.length)return null;
    const valueSpan={start:role.end+delim[0].length,end};
    let unit:string|null=null,scale:S|undefined,normalization:Item['atom']['normalization'];
    if(slot.type==='enum'&&slot.runtimeType==='string'){
     const hits=lexical.flatMap(hit=>{
      budget.tick();if(hit.start!==valueSpan.start||hit.end!==valueSpan.end)return [];
      const choice=recognitionSlotEnum(slot,key,hit,text);return typeof choice==='string'?[choice]:[];
     });
     if(hits.length!==1)return null;value=hits[0]!;
    }else{
     const literal=slot.type==='money'&&slot.cadence==='specified_by_slot'?
      proposeRecognitionFiniteRubleAmountAt(source,{executionKey,path:[key]},budget,valueSpan):
      proposeRecognitionScalarAt(source,{frame:source.frame,executionKey,variant,mode:'hypothesis',path:[key],
       ...(slot.type==='integer'&&slot.unit==='month'?{normalizationScope:'complete_nominal_fixed_product' as const}:{})},budget,valueSpan);
     if(literal?.status!=='scalar_proposal'||typeof literal.normalizedValue!=='string')return null;
     value=literal.normalizedValue;
     if(slot.type==='money'&&BigInt(value)>calculatorMoneyInputMaximumMinor||
       (key==='loan.principal'||key==='deposit.principal')&&value==='0'||
       slot.type==='integer'&&slot.unit==='month'&&(Number(value)<1||Number(value)>600)||
       slot.type==='percentage'&&literal.sourceUnit!==slot.unit)return null;
     if(slot.type==='percentage')calculatorRateBasisPoints(value);
     unit=literal.sourceUnit;scale=literal.spans.scale;normalization=literal.normalization;
    }
    const atom={branch:node.id,owner:node.operation!,path:['parameters',key],normalized:value,role:key,unit,
     kind:'parameter',polarity:'positive',scope:'hypothetical'} as const;
    if(selected)obligations.push({id:prefix+'selector',...selected,atom});
    obligations.push({id:prefix+'role',start:role.start,end:role.end,atom},{id:prefix+'value',...valueSpan,atom},
     ...(scale?[{id:prefix+'scale',...scale,atom:{...atom,normalization}}]:[]));
   }
   const id=index+':'+(identity??key);
   if(isDeepStrictEqual(parameters[key],value)||seen.has(id)&&!field.ordered)return null;
   seen.add(id);parameters[key]=value;patches.set(index,parameters);
  }
  for(const [index,parameters] of patches){
   if(isDeepStrictEqual(parameters,original.nodes[index]!.parameters))return null;
   if(Array.isArray(parameters[adds])&&(parameters[adds] as JsonObject[]).some(row=>Number(row['savings.additions.month'])>Number(parameters[months])))return null;
  }
  const nodes=original.nodes.map((node,i)=>patches.has(i)?{...node,parameters:patches.get(i)!}:node);
  if(zeroRateOnly.has(original)&&!cadenceInvariantDepositRate(nodes[0]?.parameters?.['deposit.annualRate']))return null;
  const linked=original.links.map(l=>inheritRecognitionSectionLink(l,original.source,source,parent,parentPlanDigest));
  if(linked.some(l=>l===null))return null;
  const links=linked as RecognitionSectionLink[];
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:original.semantic.tasks.map((task,i)=>patches.has(i)?{...task,parameters:patches.get(i)!}:task)}));
  const proof=freezeRecognitionValue({source,nodes,links,semantic,obligations});
  issued.add(proof);editOrigins.set(proof,original);editCounts.set(proof,edits+1);
  if(zeroRateOnly.has(original))zeroRateOnly.add(proof);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

const restore=/^\s*(?<action>вернись|возвращайся|верни\s+меня)\s+к\s+(?:(?:сохран[её]нному|прежнему|предыдущему)\s+)?(?:составному\s+)?(?:отч[её]ту|плану)\s+(?<label>t[1-9][0-9]{0,3})[.!?]?\s*$/diu;
export const requestedRecognitionSectionReportLabel=(text:string)=>text.length<=144?restore.exec(text)?.groups?.label?.toLowerCase():undefined;
export const potentialRecognitionSectionReportReturn=(text:string)=>requestedRecognitionSectionReportLabel(text)!==undefined;

/** Use a label issued only by the signed, currently active edit. It is an
 * address, never an old result. A new Plan materializes each amount afresh. */
export function restoreRecognitionSectionChain(source:RecognitionExtractionSource,basis:JsonObject,original:RecognitionSectionChain,
 active:RecognitionCheckpoint,descriptor:RecognitionSectionReportLabel,
 root:Readonly<{checkpoint:RecognitionCheckpoint;planDigest:string}>,budget:RecognitionWorkBudget,activeChain?:RecognitionSectionChain):RecognitionSectionChain|null{
 try{
  if(!isIssuedRecognitionExtractionSource(source)||!isIssuedRecognitionSectionChain(original)||editOrigins.has(original)||
   basis.sectionChainRestore!==recognitionSectionChainRestoreVersion||!recognitionHasUnfilteredLedgerScope(basis)||
   source.frame.basisDigest!==recognitionDigest(basis)||!isRecognitionCheckpoint(active)||
   active.head!==descriptor.authorizedBy||active.head!==basis.checkpointHead||active.mac!==basis.checkpointMac||
   !isRecognitionCheckpoint(root.checkpoint)||!(/^[a-f0-9]{64}$/u).test(root.planDigest)||
   root.checkpoint.head!==original.source.frame.requestId||source.frame.requestId===root.checkpoint.head||
   source.frame.requestId===active.head)return null;
  if(activeChain&&(!isIssuedRecognitionSectionChain(activeChain)||activeChain.source.frame.requestId!==active.head))return null;
  const {text,lexical,syntax}=source.evidence;
  if(text.length>144||syntax.length||/[\p{Cf}\p{Cs}\x00-\x1f\x7f\u2028\u2029]/u.test(text)||
   lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined))return null;
  budget.tick(text.length+lexical.length);
  const match=restore.exec(text);if(!match?.indices?.groups||match.groups?.label?.toLowerCase()!==descriptor.label)return null;
  const links=original.links.map(l=>inheritRecognitionSectionLink(l,original.source,source,root.checkpoint,root.planDigest,descriptor));
  if(links.some(l=>l===null))return null;
  // Only the actual label occupies the new document; all old role/value
  // occurrences belong to the independently authenticated source frame.
  const [start,end]=match.indices.groups.label!;
  const obligations:Item[]=[{id:'chain-return:label',start,end,atom:{branch:'t1',owner:original.nodes[0]!.operation!,path:['operation'],
   normalized:descriptor.label,role:'signed_current_report_label',unit:null,kind:'reference',polarity:'positive',scope:'hypothetical'}}];
  const proof=freezeRecognitionValue({source,nodes:original.nodes,links:links as RecognitionSectionLink[],semantic:original.semantic,obligations});
  issued.add(proof);editOrigins.set(proof,activeChain??original);
  if(zeroRateOnly.has(original))zeroRateOnly.add(proof);
  editCounts.set(proof,activeChain?(editCounts.get(activeChain)??0)+1:recognitionSectionChainEditLimit);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

export function isOperatorExactChain(c:RecognitionSectionChain){const x=typed.get(c);return !!x&&typedEdgeVersion(x.grant)==='staged-exact-output-consumer/1'&&liveExactConsumerChain(c);}
