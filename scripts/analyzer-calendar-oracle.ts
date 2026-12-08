/** Independent, dated S-A oracle. Do not import runtime period or
 * finance calculators; the table below is transcribed from the agreed
 * standard-baseline specification. User timezone for the sealed fixture
 * is Europe/Moscow. Modern Moscow has a fixed UTC+3 offset. */
export const acceptanceCalendarKinds=['today','yesterday','current_week','previous_month','last_three_complete_months','last_three_months','last_90_days'] as const;
export type CalendarOracle={period:typeof acceptanceCalendarKinds[number];metric:'expenses'|'income'};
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
 if(!validOracleDay(anchor)||!acceptanceCalendarKinds.includes(spec.period)||!['expenses','income'].includes(spec.metric))throw Error('ACCEPTANCE_CALENDAR_ORACLE_INVALID');
 const today=new Date(anchor+'T00:00:00Z'),y=today.getUTCFullYear(),m=today.getUTCMonth(),d=today.getUTCDate();
 let from=anchor,through=anchor;
 const shift=(days:number)=>iso(new Date(today.getTime()+days*DAY));
 switch(spec.period){
  case 'today':break;
  case 'yesterday':from=through=shift(-1);break;
  case 'current_week':from=shift(-((today.getUTCDay()+6)%7));break;
  case 'previous_month':from=iso(new Date(Date.UTC(y,m-1,1)));through=iso(new Date(Date.UTC(y,m,0)));break;
  case 'last_three_complete_months':from=iso(new Date(Date.UTC(y,m-3,1)));through=iso(new Date(Date.UTC(y,m,0)));break;
  case 'last_three_months':{
   const end=new Date(Date.UTC(y,m-2,0)).getUTCDate();
   from=iso(new Date(Date.UTC(y,m-3,Math.min(d,end))));break;
  }
  case 'last_90_days':from=shift(-89);break;
 }
 const col=spec.metric==='expenses'?2:3,rows=entries.filter(row=>row[1]>=from&&row[1]<=through&&row[col]!==0);
 return {from,through,value:String(rows.reduce((n,row)=>n+BigInt(row[col])*100n,0n)),labels:rows.map(row=>row[0])};
}
