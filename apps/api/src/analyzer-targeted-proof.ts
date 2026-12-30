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
export function checkTargetedProof(raw:Buffer,corpus:Buffer,a:TargetedPermit,now:number){
 if(nativeHash(raw)!==a.targetedSha256||nativeHash(corpus)!==a.manifestSha256)return denyNative();
 const p=JSON.parse(raw.toString()),broad=p.version==='cashneuro-advice-targeted-proof/6';
 const scopeIds=new Set(['risk-horizon','six-million-no-history','year-vs-quarter','deposit-capitalization','deadline-gap','loan-principal-interest']);
 const sets=JSON.parse(corpus.toString())[broad?'broad':'datasets'];
 if(broad&&(a.webPolicySha256!==null||a.requests.some(r=>r.publicResearch)||!/^\d{1,2}(?:\.\d{1,2})?$/u.test(a.campaignCapRub)||rubAmount(a.campaignCapRub)!==23300000000n||a.policy.maxModelCalls!==2))return denyNative();
 const keys='completedAt formalAcceptance manifestSha256 method paidProviderCalls releaseSha rows sourceSha256 testLogSha256 tests version';
 if(Object.keys(p).sort().join(' ')!==keys||(!broad&&p.version!==targetGate)||p.method!=='isolated-loopback-pg18-synthetic'||
 p.formalAcceptance!==false||p.paidProviderCalls!==0||p.releaseSha!==a.releaseSha||p.sourceSha256!==a.sourceSha256||p.manifestSha256!==a.manifestSha256||
 !/^[0-9a-f]{64}$/u.test(p.testLogSha256)||p.tests!==(broad?23:5)||!Array.isArray(p.rows)||p.rows.length!==(broad?28:14))return denyNative();
 const when=Date.parse(p.completedAt);if(!Number.isFinite(when)||new Date(when).toISOString()!==p.completedAt||when>now||now-when>=86400000)return denyNative();
 const expected=dataSets.flatMap(ds=>sets[ds].flatMap((c:{id:string;turns:{text:string}[]})=>c.turns.map((t,i)=>[ds,c.id,i+1,nativeHash(t.text)])));
 if(JSON.stringify(p.rows)!==JSON.stringify(expected))return denyNative();
 const allowed=new Set(expected.filter(x=>x[0]===a.dataset&&(!broad||scopeIds.has(x[1]))).map(x=>x[3]));if(!a.requests.every(r=>allowed.has(r.questionSha256))||new Set(a.requests.map(r=>r.questionSha256)).size!==a.requests.length)return denyNative();
}
export async function verifyTargetedFile(a:TargetedPermit){
 for(const d of ['/etc',dir]){const s=await lstat(d);if(s.uid!==0||!s.isDirectory()||s.mode&0o022)return denyNative();}
 const f=await open(dir+'/agent-targeted-proof-'+a.targetedSha256+'.json',constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{const s=await f.stat();if(s.uid!==0||!s.isFile()||s.nlink!==1||s.mode&0o022||s.size>16384||s.size<1)return denyNative();
 const raw=await f.readFile();if(raw.length!==s.size)return denyNative();checkTargetedProof(raw,await readFile(corpusURL),a,Date.now());}finally{await f.close();}
}
