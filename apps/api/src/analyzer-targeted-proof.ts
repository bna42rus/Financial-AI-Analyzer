/** This evidence is public synthetic diagnostics only; never a v1 offline
 * receipt, grant to a normal/production request, or independent acceptance. */
import {rubAmount} from '../../../packages/analyzer/src/cost.ts';
import {constants} from 'node:fs';
import {lstat,open,readFile} from 'node:fs/promises';
import {nativeHash,denyNative,type TargetedPermit} from '../../../packages/analyzer/src/agent/native-permit.ts';
import {acceptanceSealDirectory as dir} from './analyzer-acceptance-seal.ts';
export const targetGate='cashneuro-agent-targeted-proof/1';
const dataSets=['empty_workspace','standard_ledger','goal_history','credit_ledger'] as const;
const corpusURL=new URL('../../../tools/financial-agent-native/suites.json',import.meta.url);
export function checkTargetedProof(raw:Buffer,corpus:Buffer,a:TargetedPermit,now:number,extra?:Buffer){
 if(nativeHash(raw)!==a.targetedSha256||nativeHash(corpus)!==a.manifestSha256)return denyNative();
 const p=JSON.parse(raw.toString()),broad=p.version==='cashneuro-advice-targeted-proof/6';
 const scopeIds=new Set(['risk-horizon','six-million-no-history','year-vs-quarter','deposit-capitalization','deadline-gap','loan-principal-interest']);
 const sets=JSON.parse(corpus.toString())[broad?'broad':'datasets'];
 if(broad&&(a.webPolicySha256!==null||a.requests.some(r=>r.publicResearch)||!/^\d{1,2}(?:\.\d{1,2})?$/u.test(a.campaignCapRub)||rubAmount(a.campaignCapRub)!==23300000000n||a.policy.maxModelCalls!==2))return denyNative();
 const memory13=p.version==='cashneuro-advice-memory-proof/1',context12=p.version==='cashneuro-advice-context-proof/1',independent=p.version==='cashneuro-advice-independent-proof/1',evidence=p.version==='cashneuro-advice-evidence-proof/1',authority=p.version==='cashneuro-advice-authority-proof/1',route=memory13||context12||independent||evidence||authority||p.version==='cashneuro-advice-route-proof/1';if(route&&(!extra||nativeHash(extra)!==(memory13?'18fc253d8be14774b9c16af4cdd8b661a1147b67751097d285f4a60a6509accc':context12?'bf828cdb60d0a83224479d6470566216e43b4f4a851a3d47466ec0f8d5b5fad3':independent?'529b1cb2ce0b2c7fae080f6b9ec6148cb4eb5fadabfe7cc86cfc89085a968e1c':evidence?'9d61b2d6293ebbc7e678a99ce3321f3028d6515d03b07412d21e061d969b161f':authority?'505214ffeda86e7719239620586e9b9b845e2d1ae8af64de54dafae202e75e01':'471d9340a18db352fe0f855dc865bf8ae62c4a1420ceb53607381ff8bdcadb86')||p.questionCorpusSha256!==nativeHash(extra)||a.policy.maxModelCalls!==3||a.campaignCapRub!==(memory13?'90.00':context12?'45.00':evidence?'42.00':'60.00')||a.webPolicySha256!==null||a.requests.length>(memory13?7:3)||a.requests.some(r=>r.publicResearch)||(a.dataset==='empty_workspace'||(memory13||context12||independent)&&a.dataset==='goal_history')))return denyNative();
 const field=p.version==='cashneuro-advice-field-proof/1';if(field&&(!extra||nativeHash(extra)!=='9ad9a2e0e29e0c11dba647db499803bf269cbf73ced590239f30330747faf3a5'||p.questionCorpusSha256!==nativeHash(extra)||a.policy.maxModelCalls!==2||a.campaignCapRub!=='18.35'||a.webPolicySha256!==null||a.requests.length>2||a.requests.some(r=>r.publicResearch)||a.dataset==='empty_workspace'))return denyNative();
 const keys='completedAt formalAcceptance manifestSha256 method paidProviderCalls releaseSha rows sourceSha256 testLogSha256 tests version';
 if(Object.keys(p).sort().join(' ')!==((field||route)?keys.replace('releaseSha','questionCorpusSha256 releaseSha'):keys)||(!route&&!field&&!broad&&p.version!==targetGate)||p.method!=='isolated-loopback-pg18-synthetic'||
 p.formalAcceptance!==false||p.paidProviderCalls!==0||p.releaseSha!==a.releaseSha||p.sourceSha256!==a.sourceSha256||p.manifestSha256!==a.manifestSha256||
 !/^[0-9a-f]{64}$/u.test(p.testLogSha256)||p.tests!==(memory13?3:context12?3:independent?3:evidence?3:authority?9:route?5:field?4:broad?23:5)||!Array.isArray(p.rows)||p.rows.length!==(memory13?20:context12?14:independent?24:evidence?8:authority?11:route?21:field?8:broad?28:14))return denyNative();
 const when=Date.parse(p.completedAt);if(!Number.isFinite(when)||new Date(when).toISOString()!==p.completedAt||when>now||now-when>=86400000)return denyNative();
 const active=(field||route)?JSON.parse(extra!.toString()).datasets:sets;const expected=dataSets.flatMap(ds=>active[ds].flatMap((c:{id:string;turns:{text:string}[]})=>c.turns.map((t,i)=>[ds,c.id,i+1,nativeHash(t.text)])));
 if(JSON.stringify(p.rows)!==JSON.stringify(expected))return denyNative();
 const allowed=new Set(expected.filter(x=>x[0]===a.dataset&&(!broad||scopeIds.has(x[1]))).map(x=>x[3]));if(!a.requests.every(r=>allowed.has(r.questionSha256))||new Set(a.requests.map(r=>r.questionSha256)).size!==a.requests.length)return denyNative();
}
export async function verifyTargetedFile(a:TargetedPermit){
 for(const d of ['/etc',dir]){const s=await lstat(d);if(s.uid!==0||!s.isDirectory()||s.mode&0o022)return denyNative();}
 const f=await open(dir+'/agent-targeted-proof-'+a.targetedSha256+'.json',constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{const s=await f.stat();if(s.uid!==0||!s.isFile()||s.nlink!==1||s.mode&0o022||s.size>16384||s.size<1)return denyNative();
 const raw=await f.readFile();if(raw.length!==s.size)return denyNative();checkTargetedProof(raw,await readFile(corpusURL),a,Date.now(),JSON.parse(raw.toString()).version==='cashneuro-advice-memory-proof/1'?await readFile(new URL('../../../tools/financial-agent-native/memory13.json',import.meta.url)):JSON.parse(raw.toString()).version==='cashneuro-advice-context-proof/1'?await readFile(new URL('../../../tools/financial-agent-native/context12.json',import.meta.url)):JSON.parse(raw.toString()).version==='cashneuro-advice-independent-proof/1'?await readFile(new URL('../../../tools/financial-agent-native/independent11.json',import.meta.url)):JSON.parse(raw.toString()).version==='cashneuro-advice-evidence-proof/1'?await readFile(new URL('../../../tools/financial-agent-native/reason10.json',import.meta.url)):JSON.parse(raw.toString()).version==='cashneuro-advice-authority-proof/1'?await readFile(new URL('../../../tools/financial-agent-native/authority09.json',import.meta.url)):JSON.parse(raw.toString()).version==='cashneuro-advice-route-proof/1'?await readFile(new URL('../../../tools/financial-agent-native/route08.json',import.meta.url)):JSON.parse(raw.toString()).version==='cashneuro-advice-field-proof/1'?await readFile(new URL('../../../tools/financial-agent-native/field07.json',import.meta.url)):undefined);}finally{await f.close();}
}
