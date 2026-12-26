/** A certificate covers the original, folded source, not a reconstruction from
 * a model's JSON. Do not ignore numbers, units, negation, extra clauses or
 * conflicting roles. Safe question fragments are not authority to execute. */
import {foldSource} from './source-literals.ts';
export type SourceSpan={start:number;end:number};
export function uncoveredSource(question:string,spans:readonly SourceSpan[]){
 const text=foldSource(question);let at=0;const parts:string[]=[];
 for(const s of [...spans].sort((a,b)=>a.start-b.start||b.end-a.end)){
  if(!Number.isInteger(s.start)||!Number.isInteger(s.end)||s.start<0||s.end<=s.start||s.end>text.length)return null;
  if(s.start<at){if(s.end<=at)continue;return null;}
  parts.push(text.slice(at,s.start));at=s.end;
 }
 return [...parts,text.slice(at)].map(s=>s.trim()).filter(Boolean);
}
export function normalizedClause(s:string){return s.replace(/^[\s,.:;!?]+|[\s,.:;!?]+$/gu,'').trim();}
/** “Preserve X, Y and Z” is only glue for a single verified change when ALL
 * explicitly retained field roles belong to the same parent and none is edited. */
export function stripRetainedFields(text:string,roles:Readonly<Record<string,string>>,edit:string){
 const literal='(?:оставь(?:те)?|сохрани(?:те)?|сохраняй(?:те)?)';
 const fields='([^.;!?]{1,140}?)';
 const prefix=new RegExp('^'+literal+' (?:прежние |те же |без изменений )?'+fields+'(?: прежними| без изменений)?[,;.]\\s*(?:но |а )?','u');
 const m=prefix.exec(text);
 if(!m)return text;
 // A comma can separate nouns or clauses. Select a delimiter only when the
 // whole list is a set of known nouns AND the following text is an action.
 for(const d of text.matchAll(/[,;.]\s*(?:но |а )?/gu)){
  const end=d.index!,left=text.slice(0,end).replace(new RegExp('^'+literal+' (?:прежние |те же |без изменений )?','u'),'').replace(/ (?:прежними|без изменений)$/u,'');
  const list=left.split(/(?:\s*,\s*(?:и )?|\s+и\s+)/u),keys=list.map(k=>Object.hasOwn(roles,k)?roles[k]:undefined);
  const rest=text.slice(end+d[0].length);
  if(keys.every(Boolean)&&!keys.includes(edit)&&new Set(keys).size===keys.length&&rest&&!Object.keys(roles).some(k=>rest===k||rest.startsWith(k+' ')||rest.startsWith(k+',')))return rest;
 }
 return null;
}
