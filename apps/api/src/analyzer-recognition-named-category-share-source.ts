/** Nonactive C04 proof for one explicitly identified expense category. */
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCatalogNames,isRecognitionCatalogExpenseRoot} from './analyzer-recognition-entity-source.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {hasRecognitionRestatementPeriod,readRecognitionQuotedCategorySharePeriod} from './analyzer-recognition-ledger-binding.ts';
import {pgRevision,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

export const namedCategoryShareScopeVersion='cashneuro-proposal-named-expense-category-share-scope/1' as const;
type Span=Readonly<{start:number;end:number}>;
export type NamedCategoryShareScope=Readonly<{
 version:typeof namedCategoryShareScopeVersion;frame:RecognitionSourceFrame;metric:'expenses';grouping:'category';
 denominator:'all_in_same_scope';source:'workspace_ledger';unit:'RUB';period:Readonly<{start:string;end:string}>;
 category:Readonly<{id:string;name:string}>;spans:Readonly<{intent:Span;role:Span;quote:Span;base:Span;period:Span}>;
}>;
const minted=new WeakMap<NamedCategoryShareScope,RecognitionExtractionSource>();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const space=String.raw`[ \t\u00a0\u202f]+`;
const base=String.raw`(?<base>(?:всех|общих|совокупных)${space}(?:чистых${space})?расходов)`;
const expressions=[
 String.raw`(?<intent>какую${space}долю|какой${space}процент)${space}${base}${space}(?:занимает|составляет)${space}(?<role>категория)`,
 String.raw`(?<intent>какая${space}доля|какой${space}процент)${space}${base}${space}(?:приходится${space}на${space}(?<role1>категорию)|относится${space}к${space}(?<role2>категории))`,
 String.raw`(?<intent>(?:покажи(?:те)?|посчитай(?:те)?|рассчитай(?:те)?|вычисли(?:те)?)${space}(?:долю|процент))${space}${base}${space}(?<governedRole>(?:по|в)${space}(?<role>категории))`,
].map(body=>new RegExp('^'+space.replace('+','*')+body+space+'$','diu'));
// No lookup or substitution of the quoted label: even an exact category
// match cannot exclude a merchant recorded only on imported transactions.
const openingEnd:Record<string,string>={'«':'»','“':'”','„':'“','"':'"'};
const roleGapPrefixes=[
 String.raw`(?:какую${space}долю|какой${space}процент)${space}${base}${space}(?:занимает|составляет)`,
 String.raw`(?:какая${space}доля|какой${space}процент)${space}${base}${space}(?:приходится${space}на|относится${space}к)`,
].map(x=>new RegExp('^'+x+space+'$','iu'));
/** Only a stateless corrective message. Never bind a category, create a
 * clarification target, read finance, or use a bare reply as authority. */
export function needsRecognitionNamedShareRestatement(text:string,today:string,zone:string,budget:RecognitionWorkBudget){
 if(!text||text.length>512||/[\p{Cf}\p{Cc}]/u.test(text))return false;
 const marks=[...text.matchAll(/[«»„“”"]/gu)];
 if(marks.length!==2)return false;
 const [opening,closing]=marks;
 if(!opening||!closing||openingEnd[opening[0]]!==closing[0]||!roleGapPrefixes.some(x=>x.test(text.slice(0,opening.index))))return false;
 const label=text.slice(opening.index+1,closing.index);
 if(!label||label.length>120||label.trim()!==label||/[()]/u.test(label))return false;
 const tail=text.slice(closing.index+1),gap=new RegExp('^'+space,'u').exec(tail);
 if(!gap)return false;
 const period=tail.slice(gap[0].length).trimEnd().replace(/[.?!]$/u,'');
 return hasRecognitionRestatementPeriod(period,today,zone,budget);
}
/** Use the same intent and role grammar before selecting the protected view. */
export function possibleRecognitionNamedCategoryShare(text:string){
 if(text.length>512)return false;
 const quote=text.search(/[«„“"]/u);
 return quote>0&&expressions.some(expression=>expression.test(text.slice(0,quote)));
}
const cashBasis=(s:RecognitionExtractionSource,b:JsonObject)=>isIssuedRecognitionExtractionSource(s)&&s.frame.basisDigest===recognitionDigest(b)&&
 typeof b.ownerId==='string'&&typeof b.generation==='string'&&pgRevision(b.dataRevision)&&pgRevision(b.accessRevision)&&pgRevision(b.erasureRevision)&&
 b.certificate===recognitionDigest(null)&&b.checkpointHead===null&&b.checkpointMac===null&&b.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(b);

export function bindRecognitionNamedCategoryShare(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):NamedCategoryShareScope|null{
 if(!cashBasis(source,basis))return null;
 try{
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>512||syntax.length!==1||syntax[0]?.kind!=='quote'||incomplete.length||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
  budget.tick(text.length+lexical.length);
  const quote={start:syntax[0].start,end:syntax[0].end};
  const shapes=expressions.flatMap(x=>{const m=x.exec(text.slice(0,quote.start));return m?.indices?.groups?[m.indices.groups]:[];});
  if(shapes.length!==1)return null;
  const shape=shapes[0]!,role=shape.role??shape.role1??shape.role2;
  const sameSpan=(a:Span,b:Span)=>a.start===b.start&&a.end===b.end;
  const span=(pair:[number,number])=>({start:pair[0],end:pair[1]});
  const mention=bindRecognitionCatalogNames(source,source.frame,budget),target=mention.mentions[0];
  if(!role||!mention.scanComplete||mention.mentions.length!==1||target?.status!=='bound_name'||target.role!=='category'||target.parentId!==undefined||
    (!sameSpan(span(role),target.anchor)&&!(shape.governedRole&&sameSpan(span(shape.governedRole),target.anchor)))||!sameSpan(quote,target.quote)||!uuid.test(target.entityId))return null;
  const entities=lexical.filter(x=>x.kind==='entity');
  if(entities.some(x=>!x.quoted||x.start<target.name.start||x.end>target.name.end))return null;
  const full=entities.filter(x=>sameSpan(target.name,x)),hit=full[0];
  if(full.length!==1||!hit||hit.entityRef!==target.entityId||!isRecognitionCatalogExpenseRoot(source,hit,budget))return null;
  const label=text.slice(target.name.start,target.name.end);
  if(!label||label.length>120||label.trim()!==label||uuid.test(label)||/[\p{Cc}\p{Cf}]/u.test(label))return null;
  const tail=text.slice(quote.end),gap=new RegExp('^'+space,'u').exec(tail);
  if(!gap)return null;
  const bounds={start:quote.end+gap[0].length,end:quote.end+tail.trimEnd().replace(/[.?!]$/u,'').length};
  const window=readRecognitionQuotedCategorySharePeriod(source,basis,{id:'named-category-share-window',...bounds},quote,budget);
  if(window.status!=='proved_period'||!sameSpan(window.span,bounds))return null;
  const proved=freezeRecognitionValue({version:namedCategoryShareScopeVersion,frame:source.frame,metric:'expenses',grouping:'category',
   denominator:'all_in_same_scope',source:'workspace_ledger',unit:'RUB',period:window.period,category:{id:target.entityId,name:label},
   spans:{intent:span(shape.intent!),base:span(shape.base!),role:target.anchor,quote,period:bounds}} as const);
  minted.set(proved,source);return proved;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function currentRecognitionNamedCategoryShare(scope:NamedCategoryShareScope,source:RecognitionExtractionSource,basis:JsonObject){
 return minted.get(scope)===source&&cashBasis(source,basis)&&scope.frame===source.frame;
}
