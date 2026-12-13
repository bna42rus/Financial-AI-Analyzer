/** Classify a model stub observation without treating a wrong server route
 * as a legitimate pending live-model test. Transport faults have a separate
 * receipt oracle in the isolated executor. */
export function privateOfflineModelDisposition(expectedRoute:string,observedCalls:number,code:unknown,transportFault=false):'continue'|'model_required'|'route_violation'{
 if(!Number.isSafeInteger(observedCalls)||observedCalls<0)return 'route_violation';
 if(transportFault)return 'continue';
 if(observedCalls===0&&code!=='ASSISTANT_MODEL_UNAVAILABLE')return 'continue';
 return expectedRoute==='server'?'route_violation':'model_required';
}
