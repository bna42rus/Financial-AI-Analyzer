/** A bank-independent positive table grammar. The issuer is an explicitly labelled
 * field, never an inferred merchant or filename. Ambiguous signs/columns stop the file. */
import {declaredBank} from '../../finance-core/src/bank-directory.ts';
import {parsePersistedMinor} from '../../finance-core/src/money.ts';
import {BankPdfError,pdfMoney} from './bank-pdf.ts';
import type {ExtractedFile,ExtractedRow} from './local.ts';
import {declaredStatementTotals,reconcilesStatementTotals} from './statement-totals.ts';
import {declaredStatementPeriod} from './statement-period.ts';
import {tableDate} from './bank-table.ts';
const fold=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/\s+/gu,' ').trim();
const names={
 date:['дата','дата операции','operation date','transaction date','date'],
 issuer:['банк','банк выписки','банк счета','банк-эмитент','банк владельца счета','bank','issuing bank','account bank'],
 account:['номер счета','номер лицевого счета','номер собственного счета','номер счета владельца','account number','own account number'],
 currency:['валюта','валюта счета','валюта списания','account currency','currency'],
 text:['описание','назначение','описание операции','назначение платежа','description','transaction description'],
 signed:['сумма со знаком','signed amount','сумма в рублях','сумма операции','сумма','amount'],
 outgoing:['списание','списания','расход','расходы','withdrawal','withdrawals','money out'],
 incoming:['зачисление','зачисления','поступление','приход','депозит на счет','deposit','deposits','money in'],
} as const;
type Field=keyof typeof names;
const cols=(row:readonly string[],k:Field)=>row.flatMap((v,i)=>(names[k] as readonly string[]).includes(fold(v))?[i]:[]);
const block=():never=>{throw new BankPdfError('UNSUPPORTED_LAYOUT');};
const ambiguity=():never=>{throw new BankPdfError('AMBIGUOUS_FORMAT');};
export function tableHeader(row:readonly string[]){return cols(row,'date').length>0&&(cols(row,'signed').length>0||cols(row,'outgoing').length>0||cols(row,'incoming').length>0);}
export function generalStatement(fileId:string,bytes:Uint8Array,table:string[][]):ExtractedFile{
 const hs=table.flatMap((row,i)=>tableHeader(row)?[i]:[]);if(hs.length!==1)return block();
 const h=hs[0]!,header=table[h]!,pre=table.slice(0,h).filter(row=>row.some(v=>v.trim()));
 // Do not skip unrecognized non-empty sheets, repeated headers, or hidden data blocks.
 const declaredMeta=new Set<string>([...names.issuer,...names.account,...names.currency,'валюта выписки','количество операций','всего операций','период выписки','период операций','период выписки (по дате операции)','период выписки (по дате проводки)','период выписки (по дате обработки)','входящий остаток','начальный остаток','остаток на начало периода','исходящий остаток','конечный остаток','остаток на конец периода','всего поступлений','оборот по поступлениям','сумма поступлений','всего списаний','оборот по списаниям','сумма списаний']);
 if(pre.some(r=>r.length!==2||!declaredMeta.has(fold(r[0]!))))return block();
 const pos=(k:Field)=>{const a=cols(header,k);if(a.length>1)return ambiguity();return a[0]??-1;};
 const metadata=(k:Field)=>{const hits=pre.filter(r=>(names[k] as readonly string[]).includes(fold(r[0]!))||k==='currency'&&fold(r[0]!)==='валюта выписки');if(hits.length>1)return ambiguity();return hits[0]?.[1];};
 const column=Object.fromEntries((Object.keys(names) as Field[]).map(k=>[k,pos(k)])) as Record<Field,number>;
 const meta={issuer:metadata('issuer'),account:metadata('account'),currency:metadata('currency')};
 for(const k of ['issuer','account','currency'] as const)if(column[k]<0&&!meta[k])return block();
 // Within transaction rows, bare "bank"/"account" can be the payer or payee.
 // Unlike a file-level declaration they cannot identify the owner's account.
 if(meta.issuer===undefined&&['банк','bank'].includes(fold(header[column.issuer]!)))return ambiguity();
 if(meta.account===undefined&&!['номер собственного счета','номер счета владельца','own account number'].includes(fold(header[column.account]!)))return ambiguity();
 const split=column.outgoing>=0||column.incoming>=0;
 if(column.date<0||column.text<0||(split?(column.outgoing<0||column.incoming<0||column.signed>=0):column.signed<0))return block();
 if(new Set(header.map(fold)).size!==header.length||header.some(v=>/валют[аеуы] операции|original currency|foreign currency/iu.test(v)))return ambiguity();
 const source=table.slice(h+1).filter(row=>row.some(v=>v.trim()));if(!source.length||source.length>1000||source.some(r=>r.length!==header.length))return block();
 const money=(text:string)=>{const v=text.trim().replace(/−/gu,'-');return pdfMoney(/^[+-]?\d+$/.test(v)?v+'.00':/^[+-]?\d+[.,]\d$/.test(v)?v+'0':v).amountMinor;};
 const account=(v:string)=>{const s=v.trim().replace(/[ -]/gu,'');return /^[0-9]{20}$/.test(s)?s:null;};
 const currency=(v:string)=>/^(?:rub|rur|643|₽|руб\.?)$/u.test(fold(v))?'RUB':null;
 const fact=<T>(row:string[],k:keyof typeof meta,read:(value:string)=>T|null):T=>{
  const a=meta[k]===undefined?undefined:read(meta[k]!);const b=column[k]<0?undefined:read(row[column[k]]!);
  if(a===null||b===null||a!==undefined&&b!==undefined&&a!==b)return ambiguity();
  return b??a??block();
 };
 const bank=fact(source[0]!,'issuer',declaredBank),number=fact(source[0]!,'account',account);
 if(bank==='other')return block();
 const rows:ExtractedRow[]=source.map(r=>{
  if(r.length!==header.length||fact(r,'issuer',declaredBank)!==bank||fact(r,'account',account)!==number||fact(r,'currency',currency)!=='RUB')return block();
  try{
   let n:bigint;
   if(split){
    const raw=[r[column.incoming]!.trim(),r[column.outgoing]!.trim()];
    if(raw.every(v=>!v)||raw.some(v=>/^[−-]/u.test(v)))return block();
    const [credit,debit]=raw.map(v=>v?BigInt(money(v)):0n);
    if(credit===undefined||debit===undefined||credit<0n||debit<0n||credit>0n&&debit>0n)return block();n=credit-debit;
   }else{
    const v=r[column.signed]!.trim();n=BigInt(money(v));
    if(n>0n&&!/^\+/u.test(v)&&!['сумма со знаком','signed amount'].includes(fold(header[column.signed]!)))return block();
   }
   const amountMinor=parsePersistedMinor(n.toString()).toString();
   return {parser:'generic-table/1',operationDate:tableDate(r[column.date]!),postedDate:null,amountMinor,direction:n<0n?'debit':n>0n?'credit':'unknown',currency:'RUB',account:{kind:'bank_account',value:number},localDescription:r[column.text]};
  }catch{return block();}
 });
 const count=pre.filter(r=>['количество операций','всего операций'].includes(fold(r[0]!)));
 if(count.length>1||count.length&&(!/^\d{1,4}$/.test(count[0]![1]!.trim())||Number(count[0]![1])!==rows.length))return block();
 const lines=pre.map(r=>r[0]+': '+r[1]),totals=declaredStatementTotals(lines),period=declaredStatementPeriod(lines);
 if(totals&&!reconcilesStatementTotals(totals,rows.map(r=>({amountMinor:String(r.amountMinor)}))))return block();
 if(pre.some(r=>/^период /u.test(fold(r[0]!)))&&!period)return block();
 if(period?.basis==='operation'&&rows.some(r=>{const d=r.operationDate as ReturnType<typeof tableDate>;return d.precision!=='day'||d.date<period.from||d.date>period.through;}))return block();
 // A manually reviewed table is evidence of its rows only. Never grant coverage,
 // an opening balance, attestation, or a full-statement claim through this adapter.
 return {fileId,bytes,bank,rows};
}
