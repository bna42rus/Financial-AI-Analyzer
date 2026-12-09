/** Independent, dated S-A oracle. Do not import runtime period or
 * finance calculators; the table below is transcribed from the agreed
 * standard-baseline specification. User timezone for the sealed fixture
 * is Europe/Moscow. Modern Moscow has a fixed UTC+3 offset. */
export const acceptanceCalendarKinds=['today','yesterday','current_week','previous_month','previous_year','last_three_complete_months','last_three_months','last_90_days','matched_current_month'] as const;
export type CalendarOracle={period:typeof acceptanceCalendarKinds[number];metric:'expenses'|'income'|'gross_expenses';analysis?:'savings'|'savings_without_cafe'|'recurring'};
export function validCalendarOracle(spec:Record<string,unknown>):boolean{
 if(!acceptanceCalendarKinds.includes(spec.period as CalendarOracle['period']))return false;
 if(spec.analysis===undefined)return spec.metric==='expenses'||spec.metric==='income';
 return spec.period==='last_three_complete_months'&&(spec.analysis==='recurring'?spec.metric==='gross_expenses':(spec.analysis==='savings'||spec.analysis==='savings_without_cafe')&&spec.metric==='expenses');
}
export const acceptanceClockDay=(now=new Date())=>new Date(now.getTime()+3*3600000).toISOString().slice(0,10);
export function validOracleDay(v:unknown):v is string{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/u.test(v))return false;
 const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
}
const entries:readonly (readonly [number,string,number,number])[]=[
 [1,'2026-10-02',2400,0],[2,'2026-10-05',600,0],[3,'2026-10-08',1600,0],[4,'2026-10-11',1000,0],
 [5,'2026-10-15',0,45000],[8,'2026-10-22',500,0],[9,'2026-10-28',0,300],
 [10,'2026-11-02',3000,0],[11,'2026-11-04',900,0],[12,'2026-11-06',2000,0],[13,'2026-11-10',-400,0],
 [14,'2026-11-15',0,47000],[15,'2026-11-20',500,0],[16,'2026-11-23',1200,0],[17,'2026-11-29',200,0],
 [18,'2026-12-01',800,0],[19,'2026-12-02',300,0]
];
const iso=(d:Date)=>d.toISOString().slice(0,10),DAY=86400000;
export function calendarExpected(spec:CalendarOracle,anchor:string){
 if(!validOracleDay(anchor)||!validCalendarOracle(spec))throw Error('ACCEPTANCE_CALENDAR_ORACLE_INVALID');
 const today=new Date(anchor+'T00:00:00Z'),y=today.getUTCFullYear(),m=today.getUTCMonth(),d=today.getUTCDate();
 let from=anchor,through=anchor,comparison:{from:string;through:string;value:string}|undefined;
 const shift=(days:number)=>iso(new Date(today.getTime()+days*DAY));
 switch(spec.period){
  case 'today':break;
  case 'yesterday':from=through=shift(-1);break;
  case 'current_week':from=shift(-((today.getUTCDay()+6)%7));break;
  case 'previous_month':from=iso(new Date(Date.UTC(y,m-1,1)));through=iso(new Date(Date.UTC(y,m,0)));break;
  case 'previous_year':from=iso(new Date(Date.UTC(y-1,0,1)));through=iso(new Date(Date.UTC(y-1,11,31)));break;
  case 'last_three_complete_months':from=iso(new Date(Date.UTC(y,m-3,1)));through=iso(new Date(Date.UTC(y,m,0)));break;
  case 'last_three_months':{
   const end=new Date(Date.UTC(y,m-2,0)).getUTCDate();
   from=iso(new Date(Date.UTC(y,m-3,Math.min(d,end))));break;
  }
  case 'last_90_days':from=shift(-89);break;
  case 'matched_current_month':{
   const last=new Date(Date.UTC(y,m,0)),days=Math.min(d,last.getUTCDate());
   from=iso(new Date(Date.UTC(y,m,1)));through=iso(new Date(Date.UTC(y,m,days)));
   const baseFrom=iso(new Date(Date.UTC(y,m-1,1))),baseThrough=iso(new Date(Date.UTC(y,m-1,days)));
   const col=spec.metric==='income'?3:2;
   comparison={from:baseFrom,through:baseThrough,value:String(entries.filter(row=>row[1]>=baseFrom&&row[1]<=baseThrough).reduce((n,row)=>n+BigInt(row[col])*100n,0n))};break;
  }
 }
 const col=spec.metric==='income'?3:2,rows=entries.filter(row=>row[1]>=from&&row[1]<=through&&row[col]!==0&&(spec.metric!=='gross_expenses'||row[col]>0)&&(spec.analysis!=='savings_without_cafe'||![4,16].includes(row[0])));
 return {from,through,value:String(rows.reduce((n,row)=>n+BigInt(row[col])*100n,0n)),labels:rows.map(row=>row[0]),...(comparison?{comparison}:{})};
}

/** Exact values are derived from the dated public ledger, never from the
 * production analyzer. All recurring candidates in this ledger are variable
 * amounts or have fewer than three observations; none proves a fixed bill. */
export function calendarAnalysisChecks(spec:CalendarOracle,gold:ReturnType<typeof calendarExpected>){
 const eq=(id:string,path:string,value:unknown)=>({id,path,op:'eq' as const,value});
 const len=(id:string,path:string,value:number)=>({id,path,op:'length' as const,value});
 const absent=(id:string,path:string)=>({id,path,op:'absent' as const});
 if(gold.comparison)return [eq('calendar-base-from','answer.result.comparisonFilter.from',gold.comparison.from),eq('calendar-base-through','answer.result.comparisonFilter.through',gold.comparison.through),eq('calendar-base-total','answer.analysis.comparison.previousValue',gold.comparison.value),eq('calendar-difference','answer.analysis.comparison.difference',String(BigInt(gold.value)-BigInt(gold.comparison.value)))];
 const selected=entries.filter(r=>gold.labels.includes(r[0]));
 if(spec.analysis==='savings'||spec.analysis==='savings_without_cafe'){
  const cafe=selected.filter(r=>r[0]===4||r[0]===16),base=cafe.reduce((n,r)=>n+BigInt(r[2])*100n,0n);
  const p='answer.analysis.savings';
  return [len('calendar-savings-count',p,base>0n?1:0),...(base>0n?[
   eq('calendar-savings-label',p+'.0.label','Еда вне дома'),eq('calendar-savings-base',p+'.0.baseMinor',String(base)),
   eq('calendar-savings-soft',p+'.0.savingMinor',String(base/10n)),eq('calendar-savings-strict',p+'.0.strictSavingMinor',String(base/5n))
  ]:[])];
 }
 if(spec.analysis==='recurring'){
  const merchants:readonly (readonly [string,readonly number[]])[]=[['Магазин A',[1,10,18]],['Магазин B',[3,12]],['Кафе D',[4,16]],['Такси C',[2,11,19]],['Связь E',[8,15]],['Учебная покупка',[17]]];
  const repeated=merchants.map(([merchant,ids])=>{const rows=selected.filter(r=>ids.includes(r[0]));return {merchant,rows,total:rows.reduce((n,r)=>n+r[2]*100,0)};}).filter(r=>r.rows.length>=2).sort((a,b)=>b.total-a.total||a.merchant.localeCompare(b.merchant,'ru'));
  const p='answer.analysis.recurring';
  return [len('calendar-recurring-count',p,repeated.length),absent('calendar-no-unproven-estimate','answer.analysis.recurringEstimate'),...repeated.flatMap((r,i)=>[
   eq('calendar-merchant-'+i,p+'.'+i+'.merchant',r.merchant),eq('calendar-count-'+i,p+'.'+i+'.count',r.rows.length),
   eq('calendar-sum-'+i,p+'.'+i+'.totalMinor',String(r.total)),eq('calendar-regular-'+i,p+'.'+i+'.regular',r.rows.length===3),
   absent('calendar-estimate-'+i,p+'.'+i+'.estimate'),absent('calendar-increase-'+i,p+'.'+i+'.increase')
  ])];
 }
 return [];
}
