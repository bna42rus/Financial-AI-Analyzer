export const rowSelectionConditions=['categories','accounts','bank','counterparties','merchant','amount','kind','role'] as const;
type RowSelectionCondition=typeof rowSelectionConditions[number];
type RowSelectionClause={field:RowSelectionCondition;expression:string;quote:string;negated:boolean};
export type RowSelectionEdit={operation:'set';anyOf:RowSelectionClause[][]}|{operation:'clear';quote:string};

const text={type:'string',minLength:1,maxLength:160};
const array=(items:unknown)=>({type:'array',minItems:1,maxItems:4,items});
const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const enumeration=(values:readonly string[])=>({type:'string',enum:values});
export const rowSelectionEditSchema={anyOf:[
 closed({operation:enumeration(['set']),anyOf:array(array(closed({
  field:enumeration(rowSelectionConditions),expression:text,quote:text,negated:{type:'boolean'},
 })))}),
 closed({operation:enumeration(['clear']),quote:text}),
]};
