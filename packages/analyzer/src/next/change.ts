import {assertClosedSchema} from '../closed-schema.ts';
import {parseAssistantChange} from '../assistant-changes.ts';
import type {AssistantChange} from '../assistant-changes.ts';
import {safeText} from '../../../privacy/src/text.ts';

const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const kind=(value:string)=>({type:'string',enum:[value]});
const name={type:'string',minLength:1,maxLength:160};
const minor={type:'string',pattern:'^[1-9][0-9]{0,15}$'};
export const localChangeSchema={anyOf:[
 closed({kind:kind('split_purchase'),parts:{type:'array',minItems:2,maxItems:20,items:closed({category:name,amountMinor:minor})}}),
 closed({kind:kind('link_refund'),amountMinor:{anyOf:[minor,{type:'null'}]}}),
 closed({kind:kind('undo_chat_change')}),
 closed({kind:kind('undo_chat_counterparty_merge')}),
 closed({kind:kind('revise_rule_merchant'),name,merchant:name}),
 closed({kind:kind('selected_shop_rule'),category:name}),
 closed({kind:kind('categorize_purchases'),category:name,subcategory:{anyOf:[name,{type:'null'}]}}),
]};
export type LocalChange=
 |{kind:'split_purchase';parts:{category:string;amountMinor:string}[]}
 |{kind:'link_refund';amountMinor:string|null}
 |{kind:'undo_chat_change'}
 |{kind:'undo_chat_counterparty_merge'}
 |{kind:'revise_rule_merchant';name:string;merchant:string}
 |{kind:'selected_shop_rule';category:string}
 |{kind:'categorize_purchases';category:string;subcategory:string|null};
export type NextChange=AssistantChange|LocalChange;

export function parseNextChange(raw:NextChange):NextChange{
 if(!['split_purchase','link_refund','undo_chat_change','undo_chat_counterparty_merge','revise_rule_merchant','selected_shop_rule','categorize_purchases'].includes(raw.kind))return parseAssistantChange(raw);
 assertClosedSchema(raw,localChangeSchema);
 const change=structuredClone(raw);
 if(change.kind==='split_purchase')for(const part of change.parts)safeText(part.category,160);
 if(change.kind==='revise_rule_merchant'){safeText(change.name,160);safeText(change.merchant,160);}
 if(change.kind==='selected_shop_rule'||change.kind==='categorize_purchases')safeText(change.category,160);
 if(change.kind==='categorize_purchases'&&change.subcategory!==null)safeText(change.subcategory,160);
 return change;
}

export function changeNeedsSelection(kind:NextChange['kind']):boolean{
 return ['answer_operations','apply_rule','remember_answer','split_purchase','link_refund','selected_shop_rule','categorize_purchases'].includes(kind);
}
