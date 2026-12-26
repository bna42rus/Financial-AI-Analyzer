import {foldSource} from './source-literals.ts';
import {goalEvidence,goalRequestSignal,moneyFields,simpleGoalOpening,foreignGoalUnit} from './goal-context.ts';
import type {GoalParameters} from './goal-context.ts';
import {uncoveredSource,normalizedClause} from './condition-coverage.ts';

const schedule=/^(?:(?:подскажи(?:те)?|посчитай(?:те)?|рассчитай(?:те)?)[,:]?\s+)?(?:сколько (?:мне |нам )?(?:(?:нужно|можно|надо|могу) )?(?:откладывать|откладывать в месяц|откладывать ежемесячно|отложить в месяц)|(?:какой|посчитай) ежемесячный взнос|(?:через сколько|когда) (?:я |мы )?(?:накоплю|накопим|достигну цели))$/u;
export function goalConditions(question:string){
 const q=foldSource(question);
 if(q.length>1000||foreignGoalUnit(q)||!goalRequestSignal(question))return null;
 const facts=goalEvidence(question),fields=new Set<string>();
 if(!facts.length)return null;for(const fact of facts){if(fields.has(fact.field))return null;fields.add(fact.field);}
 // Reject a numeric literal assigned to two different money roles.
 const sorted=facts.filter(f=>(moneyFields as readonly string[]).includes(f.field)).sort((a,b)=>a.start-b.start);
 if(sorted.some((f,i)=>i>0&&f.start<sorted[i-1]!.end))return null;
 const spans=facts.map(f=>({start:f.start,end:f.end}));
 const heading=/^(?:хочу|хотим|планирую|нужно) накопить на [^,;.!?]+(?=[,;.!?])/u.exec(q);
 const named=heading?simpleGoalOpening(heading[0])?.purpose:null;
 if(heading&&(!named||/(?:рубл|процент|инфляц|кредит|валют|комисси|ежегодн|налог)/iu.test(named)))return null;
 if(heading&&named)spans.push({start:0,end:heading[0].length});
 const fragments=uncoveredSource(q,spans);if(!fragments)return null;
 const rest=fragments.flatMap(v=>v.split(/[;.!?,]+/u)).map(normalizedClause).filter(Boolean);
 const hasAim=!!named||fields.has('targetRubles')&&facts.some(f=>f.field==='targetRubles'&&/накопить (?:\d|на первоначальный взнос \d)/u.test(f.quote));
 const residual=rest.filter(v=>!schedule.test(v)&&v!=='и');
 return {facts,fields,rest,residual,hasAim,named,explicitSchedule:rest.some(v=>schedule.test(v))};
}
export function provedGoalOpening(question:string):GoalParameters|null{
 const c=goalConditions(question);if(!c||!c.fields.has('targetRubles')||!c.fields.has('monthlyIncomeRubles')||!c.hasAim||!c.explicitSchedule&&!c.named||c.residual.length)return null;
 return {purpose:c.named??null,edits:c.facts.map(({start:_s,end:_e,...edit})=>edit)};
}
/** Reuse the server's literal role proofs even when NL routing needed a model
 * to identify a free-form goal name. Only a named purpose in the source and a
 * single standard saving goal is admissible. Other words are never ignored. */
export function independentlyBoundGoal(question:string,params:GoalParameters){
 const c=goalConditions(question);if(!c||!c.fields.has('targetRubles')||!c.fields.has('monthlyIncomeRubles'))return false;
 const local=provedGoalOpening(question);if(local)return local.purpose===params.purpose;
 if(!params.purpose)return false;const p=foldSource(params.purpose);if(!/^[\p{L}][\p{L} -]{0,62}$/u.test(p)||/(?:^| )(если|или|без|не|кроме|и|вместо|под|за|после|до|пока|сначала)(?: |$)/u.test(p))return false;
 return c.residual.length===1&&['хочу накопить на ','нужно накопить на ','планирую накопить на ','откладываю на ','коплю на '].some(prefix=>c.residual[0]===prefix+p);
}
