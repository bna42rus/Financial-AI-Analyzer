import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {inspectRecognitionCandidate} from './check-recognition-release-preflight.mjs';

// This script is an offline dossier checker. App code does not import it. It
// checks attribution/binding of claimed references, not signatures or truth.
// No admitted runtime type, setter, credential, provider or private adapter.
const version='cashneuro-recognition-operational-draft/1';
const digest=(v,n)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/u.test(v);
const hash=v=>createHash('sha256').update(JSON.stringify(v),'utf8').digest('hex');
const time=v=>Number.isSafeInteger(v)&&v>=0;
const read=(value,keys)=>{
  if(value===null||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length)return null;
  const fields={};
  for(const key of keys){
    const d=Object.getOwnPropertyDescriptor(value,key);
    if(!d?.enumerable||!Object.hasOwn(d,'value'))return null;
    fields[key]=d.value;
  }
  return fields;
};
const plainList=(value,max)=>{
  if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype)return null;
  const length=Object.getOwnPropertyDescriptor(value,'length')?.value;
  if(!Number.isSafeInteger(length)||length<0||length>max||Reflect.ownKeys(value).length!==length+1)return null;
  const copy=[];
  for(let i=0;i<length;i++){
    const d=Object.getOwnPropertyDescriptor(value,String(i));
    if(!d?.enumerable||!Object.hasOwn(d,'value'))return null;
    copy.push(d.value);
  }
  return copy;
};
// Different sources must vouch for different boundaries; no bool called
// approved/ready can substitute for independently verified evidence.
const evidence=Object.freeze({
  application_boundary:'application_release_reviewer',
  statement_window:'authorized_statement_source_owner',
  erasure_restore:'database_restore_operator',
  public_10a:'public_acceptance_operator',
  independent_10b:'independent_acceptance_operator',
  provider_profile:'trusted_provider_profile_custodian',
  quality_cost:'authorized_model_usage_reviewer',
  owner_deployment:'project_owner',
});
const configKeys=['profile','environment','mode','sourcePolicy','lanes','modelCount','fallback','maxMonthlyRub','operationalPolicySha256','providerProfileSha256'];
const releaseKeys=['revision','tree','packageSha256'];
const recordKeys=['kind','authorityClass','binding','statementSha256','observedAtMs','validUntilMs'];
const lanes=['public_glossary_term','optional_ledger_style'];
const pins=(rows,count)=>Array.isArray(rows)&&rows.length===count&&
  new Set(rows.map(r=>r?.file)).size===count&&rows.every(r=>typeof r?.file==='string'&&r.matches===true);
const outcomes=Object.freeze({decision:'BLOCKED',ordinaryStartup:'UNCHANGED_DEFAULT_DISABLED',
  deploymentAuthorized:false,runtimeIssued:false,paidCalls:0,privateCorpusAccessed:false,attestationVerified:false});

/** Manifest describes a possible separately approved configuration—not settings. */
export function recognitionOperationalDraftTemplate(candidate){
  const git=candidate?.git;
  if(git?.clean!==true||git.expectedMatch!==true||!digest(git.revision,40)||!digest(git.tree,40)||
     candidate?.package?.status!=='match'||!digest(candidate.package.approvedSha256,64)||!pins(candidate.contractPins,6)||!pins(candidate.bootPins,6))return null;
  return {version,release:{revision:git.revision,tree:git.tree,packageSha256:candidate.package.approvedSha256},
    configuration:{profile:'finance',environment:'staging',mode:'one_model_candidate',sourcePolicy:'synthetic_accounts_only',
      lanes:[...lanes],modelCount:1,fallback:'none',maxMonthlyRub:'100',operationalPolicySha256:null,providerProfileSha256:null},
    evidence:Object.entries(evidence).map(([kind,authorityClass])=>({kind,authorityClass,binding:null,statementSha256:null,observedAtMs:null,validUntilMs:null}))};
}

export function inspectOperationalDraft(value,candidate,nowMs){
  const base=(draftStatus,details={})=>({...outcomes,version,draftStatus,...details});
  if(value===undefined)return base('NO_DRAFT');
  const template=recognitionOperationalDraftTemplate(candidate);
  if(!template||!time(nowMs))return base('CANDIDATE_NOT_LOCALLY_PINNED');
  const root=read(value,['version','release','configuration','evidence']);
  const release=read(root?.release,releaseKeys),raw=read(root?.configuration,configKeys);
  if(!root||root.version!==version||!release||!raw)return base('DRAFT_FIELDS_INVALID');
  if(releaseKeys.some(k=>release[k]!==template.release[k]))return base('RELEASE_IDENTITY_MISMATCH');
  const {operationalPolicySha256,providerProfileSha256}=raw;
  const requested=plainList(raw.lanes,lanes.length);
  const allowed=requested?.length>0&&lanes.filter(lane=>requested.includes(lane)).length===requested.length;
  if(!allowed||!digest(operationalPolicySha256,64)||!digest(providerProfileSha256,64)||
     configKeys.filter(k=>!['lanes','operationalPolicySha256','providerProfileSha256'].includes(k))
       .some(k=>raw[k]!==template.configuration[k]))return base('CONFIGURATION_INCOMPATIBLE');
  // Normalize only known keys/leaves. Order of submitted properties or scopes
  // is not part of a different target; values of source and profile are.
  const configuration={...raw,lanes:lanes.filter(lane=>requested.includes(lane))};
  const binding=hash({version,release,configuration});
  const records=plainList(root.evidence,Object.keys(evidence).length);
  if(!records)return base('EVIDENCE_FIELDS_INVALID',{binding});
  const byKind=new Map(),statements=new Set();
  for(const entry of records){
    const row=read(entry,recordKeys);
    if(!row||typeof row.kind!=='string'||!Object.hasOwn(evidence,row.kind)||row.authorityClass!==evidence[row.kind]||
       byKind.has(row.kind)||!digest(row.binding,64)||!digest(row.statementSha256,64)||statements.has(row.statementSha256)||
       !time(row.observedAtMs)||!time(row.validUntilMs)||row.validUntilMs<=row.observedAtMs)
      return base('EVIDENCE_FIELDS_INVALID',{binding});
    byKind.set(row.kind,row);statements.add(row.statementSha256);
  }
  const issues=[];
  for(const kind of Object.keys(evidence)){
    const row=byKind.get(kind);
    if(!row)issues.push({kind,reason:'MISSING'});
    else if(row.binding!==binding)issues.push({kind,reason:'TARGET_MISMATCH'});
    else if(row.observedAtMs>nowMs||row.validUntilMs<=nowMs)issues.push({kind,reason:'OUTSIDE_VALIDITY_WINDOW'});
  }
  // Even a complete compatible set is untrusted manifest input. A separate
  // verifier with pre-established authorities is explicitly NOT staged here.
  return base(issues.length?'REFERENCE_INCOMPLETE_OR_STALE':'REFERENCES_COMPATIBLE_UNATTESTED',{binding,issues});
}

async function main(args){
  if(args.length!==5||args[1]!=='--sha'||!digest(args[2],40)||args[3]!=='--package'||!['--template','--check-stdin'].includes(args[0]))throw Error();
  let input;
  if(args[0]==='--check-stdin'){
    const chunks=[];let size=0;
    for await(const part of process.stdin){const buf=Buffer.from(part);size+=buf.length;if(size>32768)throw Error();chunks.push(buf);}
    input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
  }
  // Inspect *after* reading stdin so a caller cannot delay input and then
  // reuse an earlier clean-worktree observation against changed sources.
  const candidate=await inspectRecognitionCandidate({expectedSha:args[2],approvedPackage:args[4]});
  const result=args[0]==='--template'?
    recognitionOperationalDraftTemplate(candidate)??{...outcomes,version,draftStatus:'CANDIDATE_NOT_LOCALLY_PINNED'}:
    inspectOperationalDraft(input,candidate,Date.now());
  console.log(JSON.stringify(result,null,2));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{await main(process.argv.slice(2));}catch{console.error(JSON.stringify({...outcomes,version,draftStatus:'INVALID_OR_UNAVAILABLE'}));}
  process.exitCode=2; // The script never authorizes or gates production on a positive code.
}
