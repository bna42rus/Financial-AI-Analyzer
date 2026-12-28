/** Pure upper-bound inventory. No permit creation, model, SQL, HTTP, SSH or credentials. */
import {createCloudAssistantModel} from '../../apps/api/src/assistant-transport.ts';
import {candidates} from '../../apps/api/src/benchmark-transport.ts';
import {rubAtoms,rubAmount,tokenCost} from '../../packages/analyzer/src/cost.ts';
const [turnsArg,callArg,capArg,...extra]=process.argv.slice(2);
if(extra.length||!turnsArg||!callArg||!capArg||!/^\d{1,4}$/.test(turnsArg)||!/^[1-8]$/.test(callArg)||!/^\d{1,5}(?:\.\d{1,2})?$/.test(capArg)||Number(turnsArg)<1||Number(turnsArg)>1000)throw Error('Usage: quote.ts TURN_COUNT MAX_CALLS_PER_TURN RUB_CAP');
const model=createCloudAssistantModel({apiKey:'synthetic-local-quote-no-transport'},async()=>{throw Error('QUOTE_CANNOT_DISPATCH');});
const tariff=candidates['cloud-oss'].price,each=tokenCost(tariff,model.bound.inputTokens,model.bound.outputTokens);
const single=each*BigInt(callArg),total=BigInt(turnsArg)*single,cap=rubAmount(capArg);
const rub=(n:bigint)=>(n/rubAtoms)+'.'+(n%rubAtoms).toString().padStart(9,'0');
console.log(JSON.stringify({kind:'offline_quote_not_authorization',turns:Number(turnsArg),maxPerTurn:Number(callArg),model:model.bound.modelVersion,tariff:tariff.version,
 quoteInputTokens:model.bound.inputTokens,quoteOutputTokens:model.bound.outputTokens,oneDispatchMaxRub:rub(each),oneTurnMaxRub:rub(single),allMaxRub:rub(total),ownerCapRub:rub(cap),
 fitsWorstCase:total<=cap,maximumWholeTurnsAtOnce:Number(cap/single),providerCalls:0,payable:false,formalAcceptance:false}));
