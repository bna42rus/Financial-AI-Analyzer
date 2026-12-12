import {assertClosedSchema} from '../closed-schema.ts';
import {parseAssistantChange} from '../assistant-changes.ts';
import type {AssistantChange} from '../assistant-changes.ts';
import {safeText} from '../../../privacy/src/text.ts';
import type {BudgetLimitChange} from './budget-decisions.ts';

const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const kind=(value:string)=>({type:'string',enum:[value]});
const name={type:'string',minLength:1,maxLength:160};
const minor={type:'string',pattern:'^[1-9][0-9]{0,15}$'};
/** One executable inventory for local proposal schema, selection and model guidance.
 * Object insertion order preserves the previous exact runtime schema. */
export const localChangeCapabilities={
 split_purchase:{schema:closed({kind:kind('split_purchase'),parts:{type:'array',minItems:2,maxItems:20,items:closed({category:name,amountMinor:minor})}}),needsSelection:true,guide:'Разделить одну выбранную покупку: parts, категория или Родитель / Подкатегория, сумма каждой части в копейках строкой; не угадывай доли.'},
 link_refund:{schema:closed({kind:kind('link_refund'),amountMinor:{anyOf:[minor,{type:'null'}]}}),needsSelection:true,guide:'Связать выбранную покупку и возврат: amountMinor в копейках строкой, null только для полной суммы возврата.'},
 undo_chat_change:{schema:closed({kind:kind('undo_chat_change')}),needsSelection:false,guide:'Отменить последнее обратимое подтверждённое изменение именно этого чата, только по явной просьбе.'},
 undo_chat_counterparty_merge:{schema:closed({kind:kind('undo_chat_counterparty_merge')}),needsSelection:false,guide:'Отменить последнее объединение контрагентов именно этого чата, только по явной просьбе.'},
 revise_rule_merchant:{schema:closed({kind:kind('revise_rule_merchant'),name,merchant:name}),needsSelection:false,guide:'Изменить точное совпадение магазина у названного правила; остальные условия и назначения сохранить.'},
 selected_shop_rule:{schema:closed({kind:kind('selected_shop_rule'),category:name}),needsSelection:true,guide:'Создать будущее правило категории для единственного магазина выбранных покупок; не применять задним числом.'},
 categorize_purchases:{schema:closed({kind:kind('categorize_purchases'),category:name,subcategory:{anyOf:[name,{type:'null'}]}}),needsSelection:true,guide:'Категория выбранных покупок, subcategory=null если не задана; не включать переводы, доходы и возвраты.'},
 similar_purchase_category:{schema:closed({kind:kind('similar_purchase_category')}),needsSelection:true,guide:'Предпросмотр категории подтверждённого образца для похожих выбранных покупок, без создания правила и без расширения выборки.'},
 register_selected_counterparty:{schema:closed({kind:kind('register_selected_counterparty'),name}),needsSelection:true,guide:'Связанный предпросмотр новой карточки, привязки выбранных переводов и правила по банковскому соответствию.',localOnly:true},
 reduce_budget_limit:{schema:closed({kind:kind('reduce_budget_limit'),name,amountMinor:{type:'string',pattern:'^(?:0|[1-9][0-9]{0,15})$'},applyFrom:{type:'string',enum:['current','next']}}),needsSelection:false,guide:'Уменьшить конкретный лимит до явно заданной суммы; текущий или следующий период.'},
 transfer_budget_limit:{schema:closed({kind:kind('transfer_budget_limit'),fromName:name,toName:name,amountMinor:minor,applyFrom:{type:'string',enum:['current','next']}}),needsSelection:false,guide:'Перенести указанную сумму между двумя названными бюджетами в одном периоде, только связанный предпросмотр.'},
} satisfies Record<LocalChange['kind'],{schema:ReturnType<typeof closed>;needsSelection:boolean;guide:string;localOnly?:true}>;
export const localChangeSchema={anyOf:Object.values(localChangeCapabilities).map(c=>c.schema)};
/** Frozen wire preceding N12; runtime acceptance remains the complete schema. */
export const legacyLocalChangeSchema={anyOf:Object.entries(localChangeCapabilities).filter(([k,c])=>k!=='similar_purchase_category'&&!('localOnly'in c)).map(([,c])=>c.schema)};
function isLocalChangeKind(value:string):value is LocalChange['kind']{
 return Object.hasOwn(localChangeCapabilities,value);
}
export type LocalChange=
 |{kind:'split_purchase';parts:{category:string;amountMinor:string}[]}
 |{kind:'link_refund';amountMinor:string|null}
 |{kind:'undo_chat_change'}
 |{kind:'undo_chat_counterparty_merge'}
 |{kind:'revise_rule_merchant';name:string;merchant:string}
 |{kind:'selected_shop_rule';category:string}
 |{kind:'categorize_purchases';category:string;subcategory:string|null}
 |{kind:'similar_purchase_category'}
 |{kind:'register_selected_counterparty';name:string}
 |BudgetLimitChange;
export type NextChange=AssistantChange|LocalChange;

export function parseNextChange(raw:NextChange):NextChange{
 if(!isLocalChangeKind(raw.kind))return parseAssistantChange(raw);
 assertClosedSchema(raw,localChangeSchema);
 const change=structuredClone(raw);
 if(change.kind==='split_purchase')for(const part of change.parts)safeText(part.category,160);
 if(change.kind==='revise_rule_merchant'){safeText(change.name,160);safeText(change.merchant,160);}
 if(change.kind==='selected_shop_rule'||change.kind==='categorize_purchases')safeText(change.category,160);
 if(change.kind==='categorize_purchases'&&change.subcategory!==null)safeText(change.subcategory,160);
 if(change.kind==='register_selected_counterparty')safeText(change.name,120);
 if(change.kind==='reduce_budget_limit')safeText(change.name,160);
 if(change.kind==='transfer_budget_limit'){safeText(change.fromName,160);safeText(change.toName,160);}
 return change;
}

export function changeNeedsSelection(kind:NextChange['kind']):boolean{
 return isLocalChangeKind(kind)?localChangeCapabilities[kind].needsSelection:['answer_operations','apply_rule','remember_answer'].includes(kind);
}
