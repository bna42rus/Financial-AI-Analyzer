import {expenseCategoryAdapterVersion,pgRevision,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

// The legacy fixture name in the persistence stamp is retained. It grants no
// ordinary route or data; each ledger subject still needs a scoped proof.
export function pinnedLedgerSubjectBasis(basis:JsonObject){
 return basis.expenseCategoryAdapter===expenseCategoryAdapterVersion&&basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
  basis.certificate===recognitionDigest(null)&&basis.checkpointHead===null&&basis.checkpointMac===null&&
  [basis.dataRevision,basis.accessRevision,basis.erasureRevision].every(pgRevision)&&
  [basis.ownerId,basis.generation,basis.chatId,basis.chatEpoch].every(id=>typeof id==='string'&&id.length>0);
}
