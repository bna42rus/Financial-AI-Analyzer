import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {civilDayWindow,civilDayWindowSurfaces} from '../../../packages/analyzer/src/civil-day-window.ts';
import {resolveLexeme} from '../../../packages/analyzer/src/next/lexicon.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';

export const explicitRelativeCivilPolicy='explicit_closed_relative/1' as const;
export const explicitRelativeCivilRoot='explicit-relative-civil-periods' as const;
export const explicitRelativeCivilLocator='ledger.explicit_relative_civil_periods/1' as const;
export type CivilRange=Readonly<{from:string;through:string}>;
export type CivilSpan=Readonly<{start:number;end:number}>;
export type ExplicitRelativeCivilGrain='month'|'days';
export type ExplicitRelativeCivilInput=Readonly<{
 metric:'income'|'expenses';grain:ExplicitRelativeCivilGrain;target:CivilRange;base:CivilRange;
 spans:Readonly<{action:CivilSpan;metric:CivilSpan;target:CivilSpan;operator:CivilSpan;base:CivilSpan}>;
}>;
const h='[ \\t\\u00a0\\u202f]';
const speech='на'+h+'+сколько'+h+'+процентов'+h+'+изменились|как'+h+'+изменились'+h+'+в'+h+'+процентах|'+
 '(?:(?:покажи(?:те)?|рассчитай(?:те)?|каково)'+h+'+)?(?:относительное|процентное)'+h+'+изменение';
// Direction is lexical, not inferred from array order, chronological order,
// the sign of a value, or a previous turn. Both operands exhaust the source.
const sentence=new RegExp('^'+h+'*(?<op>'+speech+')'+h+'+(?<metric>расходы|расходов|траты|трат|доходы|доходов)'+h+
 '+(?<target>.+?)'+h+'+(?<relation>относительно|по'+h+'+сравнению'+h+'+с)'+h+'+(?<base>.+?)'+h+'*[?!]?'+h+'*$','diu');
const monthField=new RegExp('^(?:за'+h+'+)?(?<month>[\\p{L}\\p{M}]+)(?:\\.)?'+h+
 '+(?<year>[0-9]{4})(?:'+h+'+(?:года|год|г\\.))?\\.?$','iu');
const date='(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}';
const isoField=new RegExp('^(?:с|со)'+h+'+(?<start>'+date+')'+h+'+по'+h+
 '+(?<end>'+date+')(?:'+h+'+включительно)?$','iu');
const monthKeys='january february march april may june july august september october november december'.split(' ');
const dayMs=86_400_000;
const normalized=(t:string)=>t.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/[ \t\u00a0\u202f]+/gu,' ');
const toSpan=([start,end]:[number,number]):CivilSpan=>({start,end});
const fullMonth=(y:number,m:number)=>{
 if(y<1||y>9998||m<1||m>12)return null;
 const prefix=String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-';
 const d=new Date(0);d.setUTCFullYear(y,m,0);
 return {from:prefix+'01',through:prefix+String(d.getUTCDate()).padStart(2,'0')};
};
export function explicitRelativeCivilRangeDays(range:CivilRange):number|null{
 try{
  if(range.from>range.through||range.from<'0001-01-01'||range.through>'9998-12-31')return null;
  dateFact({precision:'day',date:range.from});dateFact({precision:'day',date:range.through});
  const days=(Date.parse(range.through)-Date.parse(range.from))/dayMs+1;
  return Number.isSafeInteger(days)&&days>0&&days<=3660?days:null;
 }catch(error){if(error instanceof TypeError)return null;throw error;}
}
function readLiteral(text:string):Readonly<{range:CivilRange;grain:ExplicitRelativeCivilGrain}>|null{
 const iso=isoField.exec(text)?.groups;
 if(iso){
  const range={from:iso.start!,through:iso.end!};
  return explicitRelativeCivilRangeDays(range)?{range,grain:'days'}:null;
 }
 const month=monthField.exec(text)?.groups;
 if(month){
  const raw=normalized(month.month!);
  // «с сентябрём» and its registered place/month forms share one exact
  // civil month. This only handles the instrumental on a dated operand.
  const lemma=raw.replace(/^(январ|феврал|апрел|июн|июл|сентябр|октябр|ноябр|декабр)ем$/u,'$1ь')
   .replace(/^(март|август)ом$/u,'$1').replace(/^маем$/u,'май');
  const term=resolveLexeme('calendar_month',lemma,false);
  const range=term.status==='known'?fullMonth(Number(month.year),monthKeys.indexOf(term.key)+1):null;
  return range?{range,grain:'month'}:null;
 }
 const matches=civilDayWindowSurfaces(text).filter(v=>v.start===0&&v.end===text.length&&v.valid&&v.exactMonth&&
  !v.prefixContext&&!v.yearRel&&v.year!==undefined&&v.year>0&&v.year<=9998);
 if(matches.length!==1)return null;
 const m=matches[0]!;
 try{
  const {from,through}=civilDayWindow('2000-01-01',m.first,m.last,m.month,m.year);
  return from&&through?{range:{from,through},grain:'days'}:null;
 }catch(error){if(error instanceof TypeError)return null;throw error;}
}

/** Raw structural direction for C04's independent civil parser and C10's
 * comparison against the same signed text. Not source/account authorization. */
export function readExplicitRelativeCivilInput(text:string):ExplicitRelativeCivilInput|null{
 if(text.length>512||/[\p{Cc}\p{Cf}]/u.test(text))return null;
 const m=sentence.exec(text),g=m?.groups,s=m?.indices?.groups;
 if(!g||!s?.op||!s.metric||!s.target||!s.relation||!s.base)return null;
 const targetText=g.target!,baseText=g.base!;
 // A final dot may belong to a dated year abbreviation; a separate period
 // is accepted only at the whole utterance boundary, never within an operand.
 const target=readLiteral(targetText),base=readLiteral(baseText)??(baseText.endsWith('.')?readLiteral(baseText.slice(0,-1)):null);
 if(!target||!base||target.grain!==base.grain)return null;
 const metric=normalized(g.metric!).startsWith('доход')?'income':'expenses';
 return {metric,grain:target.grain,target:target.range,base:base.range,
  spans:{action:toSpan(s.op),metric:toSpan(s.metric),target:toSpan(s.target),operator:toSpan(s.relation),base:toSpan(s.base)}};
}

/** Same-grain policy. Different lengths are disclosed for two entire
 * calendar months; arbitrary custom day intervals must have equal lengths. */
export function explicitRelativeCivilCalendar(input:Pick<ExplicitRelativeCivilInput,'target'|'base'|'grain'>,
 asOf:string,timezone:string){
 const {target,base,grain}=input,clock=new Date(asOf);
 if(!Number.isFinite(+clock)||clock.toISOString()!==asOf||!(target.through<base.from||base.through<target.from))return null;
 const targetDays=explicitRelativeCivilRangeDays(target),baseDays=explicitRelativeCivilRangeDays(base);
 if(targetDays===null||baseDays===null)return null;
 if(grain==='days'){
  if(targetDays!==baseDays)return null;
 }else if(grain==='month'){
  for(const period of [target,base]){
   const expected=fullMonth(Number(period.from.slice(0,4)),Number(period.from.slice(5,7)));
   if(!expected||expected.from!==period.from||expected.through!==period.through)return null;
  }
 }else return null;
 try{
  const {currentDate:today}=profileCalendar(clock,timezone);
  if(target.through>=today||base.through>=today)return null;
  return {today,days:targetDays,baseDays,current:target,base};
 }catch(error){if(error instanceof TypeError)return null;throw error;}
}
