import {currentSyntheticExactGrant,type SyntheticExactRefGrant} from './analyzer-recognition-deterministic-runtime.ts';
import {currentStagedExactGrant} from './analyzer-recognition-staging-exact-serving.ts';
export type {SyntheticExactRefGrant} from './analyzer-recognition-deterministic-runtime.ts';
export const currentTypedExactGrant=(g:SyntheticExactRefGrant|undefined,owner:unknown)=>currentSyntheticExactGrant(g,owner)||currentStagedExactGrant(g,owner);
export const typedEdgeVersion=(g:SyntheticExactRefGrant)=>currentStagedExactGrant(g,g.ownerId)?'staged-exact-output-consumer/1':'synthetic-exact-output-consumer/2';
