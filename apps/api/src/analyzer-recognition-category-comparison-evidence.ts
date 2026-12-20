import type {RecognitionCategoryIdentityRow} from './analyzer-recognition-ledger-category.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';

type Scope=Readonly<{from:string;through:string}>;
type Partition=Readonly<{metric:'expenses'|'income';window:Scope;totalMinor:string;rows:readonly RecognitionCategoryIdentityRow[]}>;
const integer=/^(?:0|-?[1-9][0-9]{0,62})$(?![\s\S])/u;
const category=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const nameKey=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const day=/^\d{4}-\d{2}-\d{2}$(?![\s\S])/u;
const validDate=(s:string)=>day.test(s)&&s>='0001-01-01'&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString().slice(0,10)===s;
const bound=(s:Scope)=>validDate(s.from)&&validDate(s.through)&&s.from<=s.through;
function decode(p:Partition,budget:RecognitionWorkBudget){
  if(!bound(p.window)||!integer.test(p.totalMinor)||p.rows.length>50)return null;
  const byKey=new Map<string,RecognitionCategoryIdentityRow>(),captions=new Set<string>();
  let total=0n;
  for(const row of p.rows){
    budget.tick();
    const label=row.label.trim(),caption=nameKey(label);
    if(!(row.key==='uncategorized'?label==='Без категории':category.test(row.key))||
      label!==row.label||!caption||row.label.length>120||/[\p{Cc}\p{Cf}]/u.test(label)||
      byKey.has(row.key)||captions.has(caption)||!integer.test(row.amountMinor))return null;
    byKey.set(row.key,row);captions.add(caption);
    total+=BigInt(row.amountMinor);
  }
  return total.toString()===p.totalMinor?byKey:null;
}

/** Pure arithmetic on two *already verified complete* partitions. The caller
 * must prove completeness and current authorization before calling: these
 * numbers do not provide evidence by their shape. No derived value is a Ref. */
export function compareCompleteRecognitionCategoryPartitions(base:Partition,current:Partition,budget:RecognitionWorkBudget){
  if((base.metric!=='income'&&base.metric!=='expenses')||base.metric!==current.metric||
    !(base.window.through<current.window.from||current.window.through<base.window.from))return null;
  const first=decode(base,budget),second=decode(current,budget);
  if(!first||!second)return null;
  const captions=new Set<string>();
  const rows:{label:string;baseMinor:string;currentMinor:string;differenceMinor:string}[]=[];
  for(const key of new Set([...first.keys(),...second.keys()])){
    budget.tick();
    const a=first.get(key),b=second.get(key),label=(b??a)!.label,caption=nameKey(label);
    // Compare IDs internally, but never silently collapse equal captions.
    // Two inconsistent labels for one current key cannot pick a winner.
    if(a&&b&&a.label!==b.label||captions.has(caption))return null;
    captions.add(caption);
    const baseMinor=a?.amountMinor??'0',currentMinor=b?.amountMinor??'0';
    if(baseMinor!=='0'||currentMinor!=='0')rows.push({label,baseMinor,currentMinor,
      differenceMinor:(BigInt(currentMinor)-BigInt(baseMinor)).toString()});
  }
  budget.tick(rows.length*Math.max(1,Math.ceil(Math.log2(rows.length))));
  rows.sort((a,b)=>a.label.localeCompare(b.label,'ru'));
  const totalDifferenceMinor=(BigInt(current.totalMinor)-BigInt(base.totalMinor)).toString();
  return Object.freeze({metric:base.metric,unit:'RUB' as const,base:Object.freeze({...base.window}),current:Object.freeze({...current.window}),
    baseTotalMinor:base.totalMinor,currentTotalMinor:current.totalMinor,totalDifferenceMinor,
    rows:Object.freeze(rows.map(r=>Object.freeze(r)))});
}
