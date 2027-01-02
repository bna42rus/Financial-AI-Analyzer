/** Public argument source modes; permissions and bindings are checked at execution. */
export type ScalarUnit='months'|'days'|'RUB'|'percent'|'count'|'boolean'|'enum';
type Spec={type?:string;enum?:unknown[];anyOf?:Spec[]};
export const percentageField=(k:string)=>k.endsWith('Percent')||/^percent(?:[ABC])?$/u.test(k);
export const nullableScalar=(s:Spec)=>s.anyOf?.length===2&&s.anyOf.some(x=>x.type==='null')?s.anyOf.find(x=>x.type!=='null'&&['integer','string','boolean'].includes(x.type??'')):undefined;
export const scalarUnit=(field:string,s:Spec):ScalarUnit|undefined=>field==='months'||field.endsWith('Months')?'months':field==='days'||field.endsWith('Days')||['daysBefore','daysAfter','daysLate'].includes(field)?'days':field.endsWith('Rubles')?'RUB':percentageField(field)?'percent':s.type==='boolean'?'boolean':s.enum&&s.type==='string'?'enum':s.type==='integer'?'count':undefined;
export const referenceSlot=(k:string)=>k==='months'||k.endsWith('Months')||k.endsWith('Rubles')||percentageField(k);
export const citationFields=(s:{properties:Record<string,unknown>})=>Object.entries(s.properties).filter(([k,v])=>k!=='kind'&&k!=='formulaOutput'&&scalarUnit(k,v as Spec)!==undefined&&!!v&&['string','integer','boolean'].includes(((nullableScalar(v as Spec)??v) as Spec).type??'')).map(([k])=>k);
export const quotedSlot=(value:unknown)=>({type:'object',additionalProperties:false,properties:{value,quote:{type:'string',minLength:1,maxLength:180},conditional:{type:'boolean'}},required:['value','quote']});
export function sourcesFor(s:{properties:Record<string,unknown>}){
 const names=citationFields(s);return {type:'array',minItems:1,maxItems:Math.min(16,names.length),items:{type:'object',properties:{field:{type:'string',enum:names},quote:{type:'string',minLength:1,maxLength:180},conditional:{type:'boolean'}},required:['field','quote'],additionalProperties:false}};
}
