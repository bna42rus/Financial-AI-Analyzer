import {calculatorRublesMinor} from '../calculators.ts';
import {assertClosedSchema} from '../closed-schema.ts';
import {financialSourceSchema,regulatedGuidanceSchema,marketReferenceSchema,parseFinancialSourceRequest,sourceEvidenceChronology,uniqueSourceFact,type VerifiedSource,type FinancialSourceRequest,type FinancialSourcesResult} from '../financial-sources.ts';
import {canonicalFinancial} from '../next/financial-equality.ts';
import {assertSameAgentBasis,type AgentBasis,type NewFact} from './facts.ts';
import {resultSummary,type ToolAdapter} from './registry.ts';

type Citation={ref:string;url:string;title:string;retrievedAt:string;publishedDate?:string};
export class SourceBook{
 readonly #basis:AgentBasis;readonly #day:string;readonly #entries=new Map<string,Citation>();
 constructor(b:AgentBasis,asOf:string){this.#basis=Object.freeze({...b});this.#day=asOf;}
 add(b:AgentBasis,s:VerifiedSource):string{
  assertSameAgentBasis(this.#basis,b);
  const u=new URL(s.url);
  // Only for links already verified by the corresponding server adapter; not
  // a network permission. External access checks live in the public reader.
  if(u.protocol!=='https:'||u.username||u.password||s.url.length>1500||s.title.length>256||!sourceEvidenceChronology(this.#day,s.retrievedAt,s.publishedDate))throw new TypeError('AGENT_SOURCE_INVALID');
  const data={url:u.href,title:s.title,retrievedAt:s.retrievedAt,...(s.publishedDate?{publishedDate:s.publishedDate}:{})};
  for(const [id,v] of this.#entries)if(v.url===data.url&&v.retrievedAt===data.retrievedAt&&v.title===data.title&&v.publishedDate===data.publishedDate)return id;
  if(this.#entries.size>=40)throw new TypeError('AGENT_SOURCE_LIMIT');
  const ref='src'+(this.#entries.size+1);this.#entries.set(ref,{ref,...data});return ref;
 }
 get(b:AgentBasis,r:string){assertSameAgentBasis(this.#basis,b);const s=this.#entries.get(r);if(!s)throw new TypeError('AGENT_SOURCE_UNKNOWN');return {...s};}
 has(b:AgentBasis,r:string){assertSameAgentBasis(this.#basis,b);return this.#entries.has(r);}
}
/** Static semantics of an already accepted public query, not a quotation or
 * privately selected bank contract. Applicability is explicit in the wire. */
export function publishedReferenceScope(args:Record<string,unknown>|undefined){
 if(args?.kind!=='market_reference')return;
 return {basis:'published_market_observation',individualOffer:false,
  limitation:'Проверен рыночный ориентир, а не условия конкретного договора. Индивидуальные условия не подтверждены.',
  next:args.product==='deposit'?'Перед открытием сверьте в тарифе банка ставку, срок, правила и срок пополнения, капитализацию и проценты при досрочном снятии.':'Сверьте дату и вид показателя с условиями конкретного договора.'};
}
export function referenceAdapter(basis:AgentBasis,sources:SourceBook,read:(request:FinancialSourceRequest)=>Promise<FinancialSourcesResult>):ToolAdapter{
 // readReference does not implement bank_offers. Do not expose that schema here.
 const input={anyOf:[...financialSourceSchema.anyOf,regulatedGuidanceSchema,marketReferenceSchema]};
 return {descriptor:{id:'sources.reference',version:'1',effect:'read',title:'Проверенные справочные данные',description:'Датированная официальная справка: consumer_credit_repayment — применимость платы за досрочный возврат потребительского кредита в РФ. market_reference возвращает опубликованный рыночный ориентир, не тариф конкретного договора. Для общего объяснения без таких утверждений не требуется.',inputSchema:input,outputSchema:resultSummary},
  parse(c,x){assertSameAgentBasis(basis,x.basis);if(c.bindings.length)throw new TypeError('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,input);return parseFinancialSourceRequest(c.args);},
  async execute(raw,x){
   const request=raw as FinancialSourceRequest;let result:FinancialSourcesResult;
   try{result=await read(request);}catch(e){const code=e instanceof Error?e.message:'';
    if(['FINANCIAL_SOURCE_UNAVAILABLE','FINANCIAL_SOURCE_HISTORY_NOT_CACHED','FINANCIAL_SOURCE_STALE','FINANCIAL_SOURCE_CURRENCY_UNKNOWN','FINANCIAL_SOURCE_PROGRAM_INACTIVE','FINANCIAL_SOURCE_RULE_NOT_VERIFIED'].includes(code))return {status:'unavailable',facts:[],warnings:[code]};throw e;}
   if(result.version!=='cashneuro-financial-sources/1'||canonicalFinancial(request)!==canonicalFinancial(result.request))throw new TypeError('AGENT_SOURCE_RESULT_MISMATCH');
   if(result.sources.length>8)throw new TypeError('AGENT_SOURCE_LIMIT');
   const facts:NewFact[]=[];let material=false;
   for(const s of result.sources){
    if(s.facts.length>32)throw new TypeError('AGENT_SOURCE_LIMIT');
    const source=sources.add(x.basis,s);
    for(const f of s.facts){
     if(!uniqueSourceFact(s,f.label,f.unit)||!f.value.trim())continue;
     // Keep the published qualifier in the text: e.g. “до 12%” is not a
     // confirmed individual rate and must not become an arithmetic operand.
     // These fixed labels were issued by older trusted snapshot producers; page text
     // never classifies itself. New snapshots carry an explicit discriminator.
     const indexOnly=s.evidenceClass==='directory'||['Проверенный официальный раздел','Проверенная страница источника','Проверенная официальная страница','Проверенная справочная страница','Официальная справка'].includes(f.label);if(!indexOnly)material=true;
     const money=f.unit==='money'&&typeof f.minor==='string'&&/^-?(0|[1-9]\d{0,31})$/.test(f.minor);
     const rate=f.unit==='percent'&&request.kind==='market_reference'&&request.product==='deposit'&&/(?:ставк|годов)/iu.test(f.label)
      ?/^(\d{1,2}(?:[.,]\d{1,2})?)\s*%(?: годовых)?$/iu.exec(f.value.trim()):null;
     facts.push({...(indexOnly?{outputKey:'official_section_link'}:{}),...(request.kind==='official_guidance'?{meaning:'observation' as const}:{}),label:f.label,value:rate?calculatorRublesMinor(rate[1]!):money?f.minor!:f.value,unit:rate?'percent':money?'money':'text',coverage:rate?'conditional':'exact',sourceKind:'public',dependencies:[],sourceRefs:[source],...(rate?{bindFields:['annualRatePercent']}:{})});
    }
   }
   return {status:facts.length?(material?'ok':'partial'):'unavailable',facts,warnings:!facts.length?['AGENT_SOURCE_UNAVAILABLE']:material?[]:['AGENT_REFERENCE_DIRECTORY_ONLY']};
  }};
}
