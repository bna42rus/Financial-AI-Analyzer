import {foldSource} from './source-literals.ts';

/** Explicit program identity, not proof of eligibility or a numeric rate. */
export const mortgagePrograms=['market','family','military','it','rural','far_east_arctic','military_family'] as const;
export type MortgageProgram=typeof mortgagePrograms[number];
export const mortgageProgramLabels:Record<MortgageProgram,string>={
 market:'Рыночная ипотека',family:'Семейная ипотека',military:'Военная ипотека',it:'ИТ-ипотека',rural:'Сельская ипотека',far_east_arctic:'Дальневосточная и арктическая ипотека',military_family:'Семейная военная ипотека'
};
const names:readonly [MortgageProgram,RegExp][]=[
 ['military_family',/^(?:семейн(?:ая|ую|ой) военн(?:ая|ую|ой)|военн(?:ая|ую|ой) семейн(?:ая|ую|ой)) ипотек(?:а|у|е|и)$/u],
 ['family',/^семейн(?:ая|ую|ой) ипотек(?:а|у|е|и)$/u],
 ['military',/^военн(?:ая|ую|ой) ипотек(?:а|у|е|и)$/u],
 ['it',/^(?:(?:ит|it)[ -]ипотек(?:а|у|е|и)|ипотек(?:а|у|е|и) для (?:ит|it)[ -]специалистов)$/u],
 ['rural',/^сельск(?:ая|ую|ой) ипотек(?:а|у|е|и)$/u],
 ['far_east_arctic',/^(?:(?:дальневосточн(?:ая|ую|ой)(?: и арктическ(?:ая|ую|ой))?|арктическ(?:ая|ую|ой)) ипотек(?:а|у|е|и))$/u],
 ['market',/^(?:рыночн(?:ая|ую|ой)|обычн(?:ая|ую|ой)) ипотек(?:а|у|е|и)$/u]
];
export function mortgageProgramName(value:string):MortgageProgram|null{
 const q=foldSource(value).replace(/[.!?]+$/u,'').replace(/[–—]/gu,'-').trim();
 return names.find(([,pattern])=>pattern.test(q))?.[0]??null;
}
/** Only complete single-action answers; mixed/negated commands stay outside local routing. */
export function mortgageProgramChoice(question:string):MortgageProgram|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'').replace(/^(?:(?:а )?теперь |(?:у меня|это|выбираю|давай|давайте) )?/u,'').replace(/^(?:рассчитай|рассчитайте|посчитай|посчитайте|возьми|возьмите) /u,'');
 return mortgageProgramName(q);
}
export function mortgageProgramRateQuestion(question:string):MortgageProgram|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'').replace(/^(?:покажи |найди |посмотри |какая (?:сейчас )?|какие (?:сейчас )?|возьми |возьмите )/u,'').replace(/ (?:сейчас|на сегодня|в россии)$/u,'');
 const match=/^(?:средневзвешенная ставка|средняя ставка|средние ставки|актуальная ставка|ставка) (?:по |для )?(.+)$/u.exec(q);
 return match?mortgageProgramName(match[1]!):null;
}
export const programMarketProducts=['mortgage_family','mortgage_military','mortgage_it','mortgage_rural','mortgage_far_east_arctic','mortgage_military_family'] as const;
export type ProgramMarketProduct=typeof programMarketProducts[number];
export function mortgageMarketProduct(program:MortgageProgram):'mortgage_market'|ProgramMarketProduct{
 return program==='market'?'mortgage_market':('mortgage_'+program) as ProgramMarketProduct;
}
/** Weighted nominal reference in basis points. Every observation must share
 * the explicitly selected program, scenario and observation period. Weights
 * must be actual comparable issuance volumes/shares on a common scale. */
export type MortgageObservation={program:MortgageProgram;scenario:string;period:string;bankId:string;nominalBasisPoints:number;weight:bigint};
export function weightedMortgageRate(rows:readonly MortgageObservation[],program:MortgageProgram,scenario:string,period:string):number|null{
 if(rows.length<2||!scenario||!/^\d{4}-(?:0[1-9]|1[0-2])$/u.test(period))return null;
 const banks=new Set<string>();let total=0n,sum=0n;
 for(const row of rows){
  if(row.program!==program||row.scenario!==scenario||row.period!==period||!row.bankId||banks.has(row.bankId)||!Number.isInteger(row.nominalBasisPoints)||row.nominalBasisPoints<0||row.nominalBasisPoints>10000||typeof row.weight!=='bigint'||row.weight<=0n)return null;
  banks.add(row.bankId);total+=row.weight;sum+=BigInt(row.nominalBasisPoints)*row.weight;
 }
 return Number((sum+total/2n)/total);
}
