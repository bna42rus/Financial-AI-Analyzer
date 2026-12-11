import type {SpecializedMode} from './specialized-read.ts';

export const fieldsByMode={
 expense_union:['scopeOperation'],
 merchant_profile:['merchant'],
 counterparty_transfer:['party','direction'],
 disabled_account:['account'],
 latest_communication:[],
 approximate_purchase:['range'],
 other_transfer_frequency:[],
 merchant_threshold:['sumAbove','purchaseAtMost'],
 daily_without_largest:[],
 party_rename_history:['party'],
 category_structure:[],
 budget_compare:['category','budget'],
 spending_partition:['firstGroup','secondGroup'],
 spending_target:['target','categories'],
 spending_alternatives:['firstGroup','secondGroup','firstPercent','secondPercent'],
 spending_comparison:['previous','category'],
} as const satisfies Record<SpecializedMode,readonly string[]>;
const publicBankFields=['amount','term'] as const;
export type Field='period'|typeof fieldsByMode[SpecializedMode][number]|typeof publicBankFields[number];
export type SpecializedEditSubject={kind:'specialized_edit';edits:{field:Field;quotes:string[]}[]};

const quote={type:'string',minLength:1,maxLength:220};
const en=(...values:string[])=>({type:'string',enum:values});
const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
export function specializedEditSchema(mode?:SpecializedMode|'public_bank_scenario'){
 const fields=mode==='public_bank_scenario'?publicBankFields:mode?fieldsByMode[mode]:[...new Set([...Object.values(fieldsByMode).flat(),...publicBankFields])];
 return closed({kind:en('specialized_edit'),edits:{type:'array',minItems:1,maxItems:5,items:closed({
  field:en(...(mode==='public_bank_scenario'?[]:['period']),...fields),quotes:{type:'array',minItems:1,maxItems:5,items:quote},
 })}});
}
