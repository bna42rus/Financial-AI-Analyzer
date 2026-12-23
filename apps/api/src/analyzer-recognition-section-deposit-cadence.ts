import type {NextRecognitionStaged} from './analyzer-next-store.ts';

// Only the bounded natural deposit grammar at the start of a numbered
// graph used to give a bare capitalization clause a positive monthly rate.
// The same root grammar is used by C04 and the authenticated historical veto.
const root=String.raw`(?:(?:рассчитай(?:те)?|посчитай(?:те)?)\s+)?вклад\s+(?<amount>.+?)\s+под\s+(?<rate>.+?)\s+на\s+(?<term>.+?)\s+(?<cap>без\s+капитализации|с\s+(?:ежемесячной\s+)?капитализацией)`;
export const naturalSectionDeposit=new RegExp('^'+root+'$','diu');
const opening=new RegExp('^\\s*'+root+'\\s*[.;]','iu');
export const unspecifiedSectionDepositMode=(clause:string)=>/^с\s+капитализацией$/iu.test(clause);
export function unspecifiedArchivedSectionDeposit(text:string){
 if(text.length>4096)return false;
 const clause=opening.exec(text)?.groups?.cap;
 return !!clause&&unspecifiedSectionDepositMode(clause);
}
// A zero rate is the only supported numeric result independent of how often
// amounts are added. This is not a transferable monthly-compounding premise.
export const cadenceInvariantDepositRate=(rate:unknown)=>rate==='0';
export function stagedSectionDeposit(staged:NextRecognitionStaged){
 const o=staged.outcomes[0],node=o?.nodes?.[0];
 if(staged.outcomes.length<2||o?.id!=='t1'||o.nodes?.length!==1||node?.id!=='t1'||
    node.operation!=='deposit'||node.variant!=='registered'||node.parameters?.['deposit.capitalization']!==true)return null;
 return node.parameters;
}
