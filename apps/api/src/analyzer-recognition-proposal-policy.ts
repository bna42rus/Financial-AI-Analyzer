import {changeNeedsSelection,type NextChange} from '../../../packages/analyzer/src/next/change.ts';
import {recognitionWire} from './analyzer-recognition-wire.ts';

// A frozen registry flag is not an authorization ceiling. Some inherited
// AssistantChange kinds carry selection semantics in the native compiler.
const families=recognitionWire.registry.canonicalFamilies as Record<string,unknown>;
const rules=['full_independent_proof','authorized_preview_only','existing_selection_and_confirmation_required'];
const nativeKinds=new Set<string>(Object.keys(families).filter(k=>k.startsWith('proposal:')).map(k=>k.slice(9)));
export function recognitionProposalPolicy(kind:string){
 if(!nativeKinds.has(kind))return null;
 const f=families['proposal:'+kind] as {signatures?:{action:string;subject:string;operation:string}[];runtimeAdapter?:string;
  runtimeKind?:string;rules?:string[];needsSelection?:boolean;runtimeSchema?:{properties?:{kind?:{enum?:string[]}}}};
 const s=f.signatures?.[0],k=f.runtimeSchema?.properties?.kind?.enum;
 if(f.signatures?.length!==1||s?.action!=='propose_change'||s.subject!=='change'||s.operation!==kind||f.runtimeAdapter!=='proposal'||f.runtimeKind!==kind||
  k?.length!==1||k[0]!==kind||typeof f.needsSelection!=='boolean'||f.rules?.length!==rules.length||!rules.every(rule=>f.rules!.includes(rule)))return null;
 const nativeSelection=changeNeedsSelection(kind as NextChange['kind']);
 return Object.freeze({registrySelection:f.needsSelection,nativeSelection,fixedSelectionRequired:f.needsSelection||nativeSelection,
  mode:'preview_only' as const,confirmationRequired:true as const});
}
