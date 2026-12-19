import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
import {isIssuedRecognitionPurchaseAmount} from './analyzer-recognition-purchase-amount.ts';
import {purchaseAmountAnswer} from './analyzer-recognition-purchase-amount-display.ts';
import {recognitionLedgerExecutionPorts} from './analyzer-recognition-ledger-execution.ts';
import {HttpError} from './types.ts';

import {publishRecognitionSingleLedger} from './analyzer-recognition-single-ledger-publication.ts';

/** Explicit one-request capability, never a production resolver or generic fallback. */
export async function executeRecognitionPurchaseAmount(context:NextRecognitionPublicationContext,deadline:number,before?:()=>Promise<void>){
 const a=context.purchaseAmountProof;if(!a)throw new HttpError(409,'AI_STATE_CHANGED');
 const {source,proof}=a,live=()=>isIssuedRecognitionPurchaseAmount(proof,source,context.basis);
 return publishRecognitionSingleLedger(context,deadline,source,proof.node,live,
  recognitionLedgerExecutionPorts(context,false,false,()=>live()?a:null),s=>purchaseAmountAnswer(s,proof.node,proof.view),before);
}
