/** Immutable local C07 authorities. A later descriptor may never change an older
 * model grant, quote revision or signed publication. Narrowest grant wins for
 * new requests; replay uses the original profile digest, never this ordering. */
export const statedProfiles={
 minimized_single:{purpose:'cashneuro-operator-minimized-proposal/1',profile:'operator-minimized-stated-proposal/1',template:'closed-redacted-role-links/1',intentVersion:'cashneuro-fresh-minimized/1',policy:'operator_minimized'},
 registry_proposal_single:{purpose:'cashneuro-application-synthetic-proposal-only/2',profile:'application-synthetic-registry-proposal-only',template:'synthetic-source-registry-proposal/2',intentVersion:'cashneuro-fresh-proposal/2',policy:'synthetic_registry_proposal'},
 proposal_single:{purpose:'cashneuro-application-synthetic-proposal-only/1',profile:'application-synthetic-proposal-only',template:'synthetic-typed-proposal/1',intentVersion:'cashneuro-fresh-proposal/1',policy:'synthetic_proposal'},
 single:{purpose:'cashneuro-application-stated-calculator-offline/1',profile:'application-stated-calculator-offline',template:'stated-source-terms/1',intentVersion:'cashneuro-stated-calculator-intent/1',policy:'original'},
 declared_single:{purpose:'cashneuro-application-stated-calculator-offline/2',profile:'application-declared-finance-single-offline',template:'stated-single-finance-roles/2',intentVersion:'cashneuro-stated-calculator-intent/2',policy:'declared_finance'},
 alternative_single:{purpose:'cashneuro-application-stated-calculator-offline/3',profile:'application-alternative-finance-single-offline',template:'stated-single-finance-roles/3',intentVersion:'cashneuro-stated-calculator-intent/3',policy:'alternative_finance'},
 pair:{purpose:'cashneuro-application-independent-calc-offline/1',profile:'application-independent-calc-offline',template:'stated-scoped-pair/1',policy:'original',version:'cashneuro-stated-independent-calculation/1'},
 registered_pair:{purpose:'cashneuro-application-independent-calc-offline/2',profile:'application-registered-scalar-pair-offline',template:'stated-scoped-registered-roles/2',policy:'registered_scalar',version:'cashneuro-stated-independent-calculation/2'},
 declared_pair:{purpose:'cashneuro-application-independent-calc-offline/3',profile:'application-declared-finance-pair-offline',template:'stated-scoped-finance-roles/3',policy:'declared_finance',version:'cashneuro-stated-independent-calculation/3'},
 alternative_pair:{purpose:'cashneuro-application-independent-calc-offline/4',profile:'application-alternative-finance-pair-offline',template:'stated-scoped-finance-roles/4',policy:'alternative_finance',version:'cashneuro-stated-independent-calculation/4'},
 private_pair:{purpose:'cashneuro-application-independent-calc-offline/5',profile:'application-private-native-pair-offline',template:'stated-scoped-finance-roles/5',policy:'private_native',version:'cashneuro-stated-independent-calculation/5'},
} as const;
for(const profile of Object.values(statedProfiles))Object.freeze(profile);Object.freeze(statedProfiles);
export type StatedLane=keyof typeof statedProfiles;
export type SingleLane='minimized_single'|'registry_proposal_single'|'proposal_single'|'single'|'declared_single'|'alternative_single';
export type PairLane=Exclude<StatedLane,SingleLane>;
export type StatedSinglePolicy=typeof statedProfiles[SingleLane]['policy'];
export type StatedSingleVersion=typeof statedProfiles[SingleLane]['intentVersion'];
export type StatedPairPolicy=typeof statedProfiles[PairLane]['policy'];
export const singleLanes=Object.freeze(['single','declared_single','alternative_single','proposal_single','registry_proposal_single','minimized_single'] as const);
export const pairLanes=Object.freeze(['pair','registered_pair','declared_pair','alternative_pair','private_pair'] as const);
export const declaredOutputLimit=2048;
export function isStatedPairLane(lane:StatedLane):lane is PairLane{return (pairLanes as readonly StatedLane[]).includes(lane);}
export function declaredStatedLane(lane:StatedLane){return lane==='minimized_single'||lane==='registry_proposal_single'||lane==='proposal_single'||statedProfiles[lane].policy==='declared_finance'||statedProfiles[lane].policy==='alternative_finance'||statedProfiles[lane].policy==='private_native';}
export function declaredStatedPurpose(purpose:unknown){return ([...singleLanes,...pairLanes] as StatedLane[]).some(l=>declaredStatedLane(l)&&statedProfiles[l].purpose===purpose);}
// Explicitly a local synthetic byte-count envelope, not a live tokenizer claim.
export function declaredRowsOutputBound(rows:readonly object[]){return Buffer.byteLength(JSON.stringify({tasks:rows}))+32;}
export function singleProfileForPurpose(purpose:unknown){return singleLanes.map(k=>statedProfiles[k]).find(x=>x.purpose===purpose);}
export function singleProfileForPolicy(policy:StatedSinglePolicy){return singleLanes.map(k=>statedProfiles[k]).find(x=>x.policy===policy);}
export function declaredPairVersion(version:typeof statedProfiles[PairLane]['version']){return pairLanes.some(l=>declaredStatedLane(l)&&statedProfiles[l].version===version);}
export function pairProfileForPurpose(purpose:unknown){return pairLanes.map(k=>statedProfiles[k]).find(x=>x.purpose===purpose);}
export function pairProfileForPolicy(policy:StatedPairPolicy){return pairLanes.map(k=>statedProfiles[k]).find(x=>x.policy===policy);}
