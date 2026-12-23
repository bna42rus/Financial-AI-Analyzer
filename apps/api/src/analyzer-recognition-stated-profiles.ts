/** Immutable local C07 authorities. A later descriptor may never change an older
 * model grant, quote revision or signed publication. Narrowest grant wins for
 * new requests; replay uses the original profile digest, never this ordering. */
export const statedProfiles={
 single:{purpose:'cashneuro-application-stated-calculator-offline/1',profile:'application-stated-calculator-offline',template:'stated-source-terms/1'},
 declared_single:{purpose:'cashneuro-application-stated-calculator-offline/2',profile:'application-declared-finance-single-offline',template:'stated-single-finance-roles/2'},
 pair:{purpose:'cashneuro-application-independent-calc-offline/1',profile:'application-independent-calc-offline',template:'stated-scoped-pair/1',policy:'original',version:'cashneuro-stated-independent-calculation/1'},
 registered_pair:{purpose:'cashneuro-application-independent-calc-offline/2',profile:'application-registered-scalar-pair-offline',template:'stated-scoped-registered-roles/2',policy:'registered_scalar',version:'cashneuro-stated-independent-calculation/2'},
 declared_pair:{purpose:'cashneuro-application-independent-calc-offline/3',profile:'application-declared-finance-pair-offline',template:'stated-scoped-finance-roles/3',policy:'declared_finance',version:'cashneuro-stated-independent-calculation/3'},
} as const;
for(const profile of Object.values(statedProfiles))Object.freeze(profile);Object.freeze(statedProfiles);
export type StatedLane=keyof typeof statedProfiles;
export type SingleLane='single'|'declared_single';
export type PairLane=Exclude<StatedLane,SingleLane>;
export type StatedPairPolicy=typeof statedProfiles[PairLane]['policy'];
export const singleLanes=Object.freeze(['single','declared_single'] as const);
export const pairLanes=Object.freeze(['pair','registered_pair','declared_pair'] as const);
export const declaredOutputLimit=2048;
export function isStatedPairLane(lane:StatedLane):lane is PairLane{return (pairLanes as readonly StatedLane[]).includes(lane);}
export function declaredStatedLane(lane:StatedLane){return lane==='declared_pair'||lane==='declared_single';}
export function declaredStatedPurpose(purpose:unknown){return purpose===statedProfiles.declared_pair.purpose||purpose===statedProfiles.declared_single.purpose;}
// Explicitly a local synthetic byte-count envelope, not a live tokenizer claim.
export function declaredRowsOutputBound(rows:readonly object[]){return Buffer.byteLength(JSON.stringify({tasks:rows}))+32;}
export function pairProfileForPurpose(purpose:unknown){return pairLanes.map(k=>statedProfiles[k]).find(x=>x.purpose===purpose);}
export function pairProfileForPolicy(policy:StatedPairPolicy){return pairLanes.map(k=>statedProfiles[k]).find(x=>x.policy===policy);}
