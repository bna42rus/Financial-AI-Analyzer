/** Versioned scope derived from the intersection of two registries:
 * native executable shapes AND independently declared source-role policies.
 * Codec-only owners, indexed/opaque objects and unknown unit unions never
 * enter a proposal. A change to this manifest closes this opt-in rather
 * than widening a grant or changing what a historical receipt meant. */
import {recognitionNativeCalculators} from './analyzer-recognition-native-calculators.ts';
import {recognitionScalarFinancePolicy} from './analyzer-recognition-scalar-finance-policy.ts';
import {recognitionSlotLayout,type RegistrySlot} from './analyzer-recognition-slots.ts';
import {projectRecognition} from './analyzer-recognition-catalogue.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {proposalPublicFragment,isScopedSyntheticProposalSource} from './analyzer-recognition-proposal-scope.ts';
type Units=string|readonly string[]|null;
type Descriptor={owner:string;key:string;surface:Readonly<{action:string;subject:string;operation?:string}>;roleKeys:readonly string[];outputBound:number};
const ceiling='2eca98ee36de7e53d8d1351280e84454016c0107375d53ed31e3da2b789d7c7f';
const fmt='cashneuro-source-registry-admission/1';
function scalar(s:RegistrySlot,role:string,unit:Units){
 if(s.anyOf){
  // The only compound leaf the existing scalar binder separately witnesses:
  // a RUB upper bound OR an explicitly declared absence of an upper bound.
  const [m,e]=s.anyOf;return s.anyOf.length===2&&!!m&&!!e&&m.role===role&&m.type==='money'&&m.unit==='RUB'&&e.role===role&&e.type==='enum'&&
   e.values?.length===1&&e.values[0]==='none'&&Array.isArray(unit)&&unit.length===2&&unit.includes('RUB')&&unit.includes('open_ceiling');
 }
 if(s.role!==role||s.items||s.fields||s.unitFromSibling)return false;
 switch(s.type){
  case 'money':return s.unit==='RUB'&&(s.cadence==='month'?unit==='money_per_month':s.cadence==='specified_by_slot'&&unit==='RUB');
  case 'percentage':return unit==='percent_per_year'&&(s.unit==='percent_per_year'||s.unit==='percent')||unit==='percent'&&s.unit==='percent';
  case 'integer':return typeof unit==='string'&&['month','day','count'].includes(unit)&&s.unit===unit;
  case 'local_date':return unit===null&&s.runtimeConstraints?.pattern==='^\\d{4}-\\d{2}-\\d{2}$';
  case 'enum':return (unit===null||unit==='day')&&!!s.values?.length&&s.values.length<=24&&s.values.every(v=>typeof v==='string'&&Buffer.byteLength(JSON.stringify(v))<=66);
  case 'boolean':return unit===null&&(role==='deposit.capitalization'||role==='deposit.closeCapitalization');
  default:return false;
 }
}
const entries:Descriptor[]=[],blocked:Record<string,string>={},stamp:object[]=[];
for(const cap of recognitionNativeCalculators){
 const owner=cap.owner,p=recognitionScalarFinancePolicy(owner);
 if(!cap.displayOnly||cap.variant!=='registered'||!p){blocked[owner]='NO_GENERAL_DECLARATIVE_SOURCE_POLICY';continue;}
 if(p.proofs&&Object.values(p.proofs).some(w=>!w.length||w.every(x=>!proposalPublicFragment(x)))){blocked[owner]='REQUIRED_SOURCE_PREMISE_OUTSIDE_DISCLOSURE_SCOPE';continue;}
 const terms=[...p.terms,...(p.optional??[])],slots=recognitionSlotLayout(cap.input);
 const keys=terms.map(([k])=>k);
 if(new Set(keys).size!==keys.length||slots.length!==terms.length||slots.some(l=>l.indexed||l.members.length!==1||!keys.includes(l.key)||
    !scalar(l.members[0]!.schema,l.key,terms.find(([k])=>k===l.key)![1])||l.required!==p.terms.some(([k])=>k===l.key))){
  blocked[owner]='SOURCE_SLOT_OR_RECURSIVE_WITNESS_NOT_COVERED';continue;
 }
 // Bound replies independently of a presupposed owner or extracted values.
 // Each proposed scalar value is capped by the wire policy AND must later
 // equal a native, independently reconstructed value, not just fit this bound.
 const largest=Object.fromEntries(keys.map(k=>[k,'x'.repeat(64)]));
 const outputBound=Buffer.byteLength(JSON.stringify({tasks:[{id:'calculator',...cap.surface,parameters:largest}]}))+32;
 if(outputBound>2048){blocked[owner]='BOUNDED_REPLY_NOT_PROVED';continue;}
 // A payment-scheme label may be an explicit contractual premise, not
 // a second, missing numeric parameter. Both representations stay viable.
 const sourceRoles=[...new Set([...keys,...(p.premise==='annuity'||p.premise==='two_annuities'?['loan.payment']:[])])].sort();
 entries.push(Object.freeze({owner,key:cap.key,surface:cap.surface,roleKeys:Object.freeze(sourceRoles),outputBound}));
 stamp.push({owner,key:cap.key,surface:cap.surface,input:cap.input,policy:p,sourceRoles,outputBound});
}
entries.sort((a,b)=>a.owner<b.owner?-1:1);stamp.sort((a,b)=>(a as {owner:string}).owner<(b as {owner:string}).owner?-1:1);
export const computedProposalRegistryDigest=recognitionDigest({version:fmt,registry:recognitionWire.registryHash,entries:stamp});
export const proposalRegistryPinnedDigest=ceiling;
const active=computedProposalRegistryDigest===ceiling;
const byOwner=new Map(entries.map(x=>[x.owner,x]));
const roleKeys=new Set(entries.flatMap(r=>r.roleKeys));
export const proposalRegistryOwner=(owner:unknown):owner is string=>active&&typeof owner==='string'&&byOwner.has(owner);
export function proposalRegistryInventory(){return {pinned:active,total:recognitionNativeCalculators.length,eligible:active?entries.map(x=>x.owner):[],blocked:{...blocked},digest:computedProposalRegistryDigest};}
/** A label used as a parameter must begin its own stated cell. Preserve all
 * meanings sharing that span. No numeric value, oracle, inferred family or
 * guessed top-N determines which families survive this cheaper projection. */
function roleClauses(s:RecognitionExtractionSource,b:RecognitionWorkBudget){
 const t=s.evidence.text,cells=new Map<number,Set<string>>();
 for(const x of s.evidence.lexical){
  b.tick();if(x.kind!=='parameter'||x.quoted)continue;
  const left=t.slice(0,x.start),right=t.slice(x.end);
  if(left.trim()&&!/(?:[;:,]\s*|\n[ \t]*)$/u.test(left)||!/^\s*(?:[:=—–]|[0-9])/u.test(right))continue;
  if(!roleKeys.has(x.key))continue;
  const set=cells.get(x.start)??new Set<string>();set.add(x.key);cells.set(x.start,set);
 }
 return [...cells.values()];
}
export type RegistrySelection=Readonly<{owners:readonly string[];candidates:readonly string[];bound:number;policyDigest:string}>;
export function registryProposalSelection(s:RecognitionExtractionSource,basis:JsonObject,b:RecognitionWorkBudget):RegistrySelection|null{
 if(!active||!isIssuedRecognitionExtractionSource(s)||!isScopedSyntheticProposalSource(s,basis,proposalRegistryOwner,true))return null;
 const groups=roleClauses(s,b),prefix=s.evidence.text.indexOf(':'),head=s.evidence.lexical
  .filter(x=>x.kind==='operation'&&!x.quoted&&x.start<prefix&&x.end<=prefix&&byOwner.has(x.key)).map(x=>x.key);
 const subjects=new Set(head.map(k=>byOwner.get(k)!.surface.subject));
 // A proved heading narrows the subject class, not the winning owner.
 // Otherwise use only witnessed role constraints; lack of them is not proof.
 const live=entries.filter(d=>(!subjects.size||subjects.has(d.surface.subject))&&groups.every(g=>[...g].some(k=>d.roleKeys.includes(k))));
 if(!live.length)return null;
 const candidates=live.map(x=>'calc:'+x.owner).sort();
 const r=projectRecognition({candidates,complete:true},{...s.frame,contextDigest:recognitionDigest([])},[],recognitionWire.bytePolicy.semanticMaxRequestBytes);
 if(r.status!=='projection_ready'||r.projection.leafCandidates.length!==candidates.length||!r.projection.leafCandidates.every((k,i)=>k===candidates[i])||
   Buffer.byteLength(r.projection.payload)>11500)return null; // hold oversized union; never drop candidates to force a call.
 return Object.freeze({owners:Object.freeze(live.map(x=>x.owner)),candidates:Object.freeze(candidates),bound:Math.max(...live.map(x=>x.outputBound)),policyDigest:ceiling});
}
