import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {csvTable,parseBankTable,tableDate,localBankAdapter} from '../src/bank-table.ts';
import {merchantSourceSanitizer,localSourceSanitizer,extractSafeSource,parseSafeSource,sourceFields} from '../src/safe-source.ts';
import {createLocalPreparation} from '../src/local.ts';
import {validatePreparedBatch} from '../src/contract.ts';
import {reconcilesStatementRows,statementPeriodVersion,statementPeriodVersion2} from '../src/statement-period.ts';
import {declaredStatementTotals,reconcilesStatementTotals,statementTotalsVersion} from '../src/statement-totals.ts';

const text='Банк;Т-Банк\nНомер счета;00000000000000000001\nДата операции;Сумма операции;Валюта;Описание;Дата обработки\n01.09.2026;-10.01;RUB;Покупка OZON Private-Terminal;02.09.2026\n2026-09-02;20,5;RUB;Возврат покупки OZON;';
const parse=(s=text)=>parseBankTable(randomUUID(),new TextEncoder().encode(s),csvTable(s));
async function prepare(file=parse()){
 const local=await createLocalPreparation({contextId:randomUUID(),generation:randomUUID(),keyVersion:randomUUID(),key:Buffer.alloc(32,17).toString('base64url'),expiresAt:new Date(Date.now()+60000).toISOString()},undefined,localBankAdapter,localSourceSanitizer);
 try{return await local.prepare(randomUUID(),[file]);}finally{local.dispose();}
}
test('CSV retains exact amounts, dates, issuer account, safe source and parser without identifiers',async()=>{
 const b=await prepare(),rows=b.files[0]!.rows;assert.deepEqual(rows.map(r=>r.amountMinor),['-1001','2050']);assert.equal(rows[0]!.parser,'tbank-table/1');assert.deepEqual(rows[0]!.safeSource,{event:'purchase',merchant:'ozon'});assert.equal(rows[0]!.postedDate?.precision,'day');
 assert.equal(validatePreparedBatch(b).report.counts.validRows,2);for(const secret of ['Private','00000000000000000001','Номер счета'])assert.equal(JSON.stringify(b).includes(secret),false);
});
test('four-column CSV accepts explicit bank and account metadata above the required header',async()=>{
 for(const delimiter of [';',',','\t']){
  const s=['Банк;Т-Банк','Номер счета;00000000000000000001','Дата операции;Сумма операции;Валюта;Описание','2026-09-01;-10.01;RUB;Снятие наличных Private ATM'].join('\n').replaceAll(';',delimiter);
  const b=await prepare(parse(s));assert.equal(b.files[0]!.rows.length,1);assert.equal(b.files[0]!.rows[0]!.amountMinor,'-1001');assert.deepEqual(b.files[0]!.rows[0]!.safeSource,{event:'cash_withdrawal',merchant:null});
 }
});
test('quoted CSV delimiters, escaped quotes and multiline descriptions never split operations',async()=>{
 const s=text.replace('Покупка OZON Private-Terminal','"Покупка OZON; terminal ""private""\nline"');assert.equal((await prepare(parse(s))).files[0]!.rowsFound,2);
 for(const malformed of [text.replace('Покупка OZON Private-Terminal','"unterminated'),text.replace('Покупка OZON Private-Terminal','"purchase"extra')])assert.throws(()=>parse(malformed),/UNSUPPORTED_LAYOUT/);
 const comma=text.replaceAll(';',',').replace('20,5','20.50');assert.equal(parse(comma).rows.length,2);
});
test('a long valid CSV row is not rejected by an oversized wrong-delimiter candidate',async()=>{
 for(const delimiter of [';',',','\t']){
  const extra=Array.from({length:20},(_,i)=>'Дополнительное поле '+i),values=extra.map(()=>'x'.repeat(100));
  const rows=[['Банк','Т-Банк'],['Номер счета','00000000000000000001'],['Дата операции','Сумма операции','Валюта','Описание',...extra],['2026-09-01','-10.01','RUB','Покупка OZON '+'x'.repeat(3800),...values]];
  const parsed=await prepare(parse(rows.map(r=>r.join(delimiter)).join('\n')));
  assert.equal(parsed.files[0]!.rows.length,1);assert.equal(parsed.files[0]!.rows[0]!.amountMinor,'-1001');
 }
 assert.throws(()=>csvTable('Дата операции;Сумма операции;Валюта;Описание\n2026-09-01;-1.00;RUB;'+'x'.repeat(4001)),/LOCAL_LIMIT/);
});
test('bad bank facts are counted per-row issues while another valid row survives',async()=>{
 for(const [bad,code] of [['30.02.2026','INVALID_DATE'],['=1+1','INVALID_AMOUNT'],['USD','INVALID_CURRENCY']] as const){
  const s=code==='INVALID_DATE'?text.replace('01.09.2026',bad):code==='INVALID_AMOUNT'?text.replace('-10.01',bad):text.replace('RUB',bad),b=await prepare(parse(s));assert.equal(b.files[0]!.rowsFound,2);assert.deepEqual(b.files[0]!.issues,[{ordinal:1,code}]);assert.equal(b.files[0]!.rows.length,1);
 }
});
test('no bank, account, duplicate header or inconsistent issuer is inferred from descriptions',()=>{
 for(const s of [text.replace('Банк;Т-Банк\n',''),text.replace('Номер счета;00000000000000000001\n',''),text.replace('Дата обработки','Описание'),text.replace('Банк;Т-Банк','Банк;Unknown Private bank')])assert.throws(()=>parse(s));
 const perRow='Дата операции;Сумма операции;Валюта;Описание;Банк;Номер счета\n2026-09-01;-1.00;RUB;Покупка OZON;Т-Банк;00000000000000000001\n2026-09-01;-1.00;RUB;Покупка OZON;Сбербанк;00000000000000000001';assert.throws(()=>parse(perRow),/AMBIGUOUS_FORMAT/);
});
test('timezone and precision are explicit, impossible calendars and naive instants are rejected',()=>{
 assert.deepEqual(tableDate('2026-09-01T23:30:01+03:00'),{precision:'instant',instant:'2026-09-01T20:30:01.000Z',sourceOffsetMinutes:180});
 for(const s of ['30.02.2026','2026-02-30T12:00:00Z','2026-09-01T24:00:00Z','2026-09-01 10:00','46200','1e3'])assert.throws(()=>tableDate(s));
});
test('the server closes parser metadata and prevents OCR signals from becoming strict evidence',async()=>{
 const b=await prepare();for(const parser of ['sber-table/1','private parser raw text']){const altered=structuredClone(b);altered.files[0]!.rows[0]!.parser=parser as any;assert.throws(()=>validatePreparedBatch(altered));}
 const ocr=parse();for(const r of ocr.rows){r.parser='tbank-ocr/1';r.localDescription=undefined;r.safeSource=null;}
 const prepared=await prepare(ocr);assert.equal(prepared.files[0]!.rows[0]!.descriptionHmac,null);assert.equal(prepared.files[0]!.rows[0]!.safeSource,null);
 prepared.files[0]!.rows[0]!.safeSource={event:'purchase',merchant:'ozon'};assert.throws(()=>validatePreparedBatch(prepared));
});
test('executable, shifted and numeric-overflow values never become automatic bank facts',async()=>{
 const huge=await prepare(parse(text.replace('-10.01','-92233720368547758.09')));assert.equal(huge.files[0]!.issues[0]!.code,'INVALID_AMOUNT');
 const shifted=await prepare(parse(text.replace('01.09.2026;-10.01;RUB','01.09.2026;unexpected;-10.01;RUB')));assert.equal(shifted.files[0]!.issues.length,1);
 assert.throws(()=>csvTable(text+'a'.repeat(2_000_001)),/LOCAL_LIMIT/);
});

test('explicit cash, cashback and transfer signals preserve signs and never infer ownership or a recipient',()=>{
 const cases=[['Снятие наличных ATM Private','-100','cash_withdrawal'],['Внесение наличных ATM Private','100','cash_deposit'],['Кешбэк за покупки Private','100','cashback'],['Входящий перевод Private Person','100','transfer_in'],['Исходящий перевод Private Person','-100','transfer_out']] as const;
 for(const [description,amount,event] of cases){const signal=extractSafeSource(description,amount,localSourceSanitizer);assert.deepEqual(signal,{event,merchant:null});assert.equal(sourceFields(signal).sourceKind,event);assert.equal(sourceFields(signal).description.includes('Private'),false);assert.throws(()=>parseSafeSource(signal,amount,'bank-source/2'));assert.equal(extractSafeSource(description,(-BigInt(amount)).toString(),localSourceSanitizer),null);}
 assert.equal(extractSafeSource('Перевод между моими счетами Private','-100',localSourceSanitizer),null);assert.equal(extractSafeSource('Снятие наличных комиссия банка','-100',localSourceSanitizer),null);
});

test('v2 empty and posted statements preserve explicit identity and date basis without raw account data',async()=>{
 const head='Банк;Т-Банк\nНомер счета;00000000000000000001\n';
 const columns='Дата операции;Сумма операции;Валюта;Описание;Дата обработки\n';
 const empty=parse(head+'Период выписки (по дате операции);с 01.09.2026 по 30.09.2026\nКоличество операций;0\n'+columns);
 const posted=parse(head+'Период выписки (по дате проводки);с 01.09.2026 по 30.09.2026\nКоличество операций;1\n'+columns+'31.08.2026;-100;RUB;Покупка;01.09.2026');
 const unknown=parse(head+'Период выписки;с 01.09.2026 по 30.09.2026\nКоличество операций;0\n'+columns);
 assert.equal(empty.rows.length,0);assert.equal(empty.statementPeriod?.version,statementPeriodVersion2);
 assert.equal(posted.statementPeriod?.basis,'posted');assert.equal(unknown.statementPeriod?.basis,'unspecified');
 const session=await createLocalPreparation({contextId:randomUUID(),generation:randomUUID(),keyVersion:randomUUID(),key:Buffer.alloc(32,17).toString('base64url'),expiresAt:new Date(Date.now()+60000).toISOString(),statementPeriodVersion,statementPeriodVersions:[statementPeriodVersion,statementPeriodVersion2]},undefined,localBankAdapter,localSourceSanitizer);
 try{
  const b=await session.prepare(randomUUID(),[empty,posted,unknown]),[e,p,u]=b.files;
  assert.ok(e?.statementAccount);assert.equal(e.statementAccount.hmac,p?.rows[0]?.account.hmac);
  assert.ok(reconcilesStatementRows(e.statementPeriod!,0,[],0,e.statementAccount));
  assert.equal(reconcilesStatementRows(e.statementPeriod!,0,[],0),false);
  assert.ok(reconcilesStatementRows(p!.statementPeriod!,1,p!.rows,0));
  assert.equal(reconcilesStatementRows({...p!.statementPeriod!,basis:'operation'},1,p!.rows,0),false);
  assert.equal(reconcilesStatementRows(p!.statementPeriod!,1,[{...p!.rows[0]!,postedDate:null}],0),false);
  assert.equal(u?.statementAccount,undefined);assert.equal(JSON.stringify(b).includes('00000000000000000001'),false);
  const bad=structuredClone(b);delete bad.files[0]!.statementAccount;assert.throws(()=>validatePreparedBatch(bad),/INVALID_IMPORT_PAYLOAD/);
  const forged=structuredClone(b);forged.files[1]!.statementAccount=e.statementAccount;assert.throws(()=>validatePreparedBatch(forged),/INVALID_IMPORT_PAYLOAD/);
  assert.equal((await prepare(empty)).files[0]!.statementPeriod,undefined);
 }finally{session.dispose();}
});

test('statement totals are exact, directionally reconciled, currency-scoped and negotiated independently',async()=>{
 const labels=['Входящий остаток: 1 000,00 RUB','Исходящий остаток: 1 050,00 RUB','Всего поступлений: 150,00 RUB','Всего списаний: 100,00 RUB'];
 const t=declaredStatementTotals(labels)!;
 assert.deepEqual(t,{version:statementTotalsVersion,status:'declared',openingMinor:'100000',closingMinor:'105000',creditMinor:'15000',debitMinor:'10000'});
 assert.ok(reconcilesStatementTotals(t,[{amountMinor:'15000'},{amountMinor:'-10000'}]));
 assert.equal(reconcilesStatementTotals(t,[{amountMinor:'5000'}]),false);
 assert.equal(reconcilesStatementTotals(t,[{amountMinor:'16000'},{amountMinor:'-11000'}]),false);
 for(const lines of [labels.slice(0,3),[...labels,labels[0]!],labels.map(x=>x.replace('RUB','USD')),[...labels,'Валюта счета: USD'],labels.map(x=>x.replace('RUB',''))]){
  const t=declaredStatementTotals(lines);assert.equal(t?.status,'unusable');assert.equal(reconcilesStatementTotals(t!,[]),false);
 }
 assert.equal(declaredStatementTotals(['Дата договора: 01.01.2026']),undefined);
 const csv='Банк;Т-Банк\nНомер счета;00000000000000000001\nПериод выписки (по дате операции);с 01.09.2026 по 30.09.2026\nКоличество операций;2\n'+labels.map(l=>l.replace(': ',';')).join('\n')+'\nДата операции;Сумма операции;Валюта;Описание\n01.09.2026;150;RUB;Пополнение\n02.09.2026;-100;RUB;Покупка';
 const f=parse(csv);
 assert.deepEqual(f.statementTotals,t);
 const session=await createLocalPreparation({contextId:randomUUID(),generation:randomUUID(),keyVersion:randomUUID(),key:Buffer.alloc(32,17).toString('base64url'),expiresAt:new Date(Date.now()+60000).toISOString(),statementPeriodVersion,statementTotalsVersion},undefined,localBankAdapter,localSourceSanitizer);
 try{
  const b=await session.prepare(randomUUID(),[f]);assert.deepEqual(b.files[0]!.statementTotals,t);assert.equal(JSON.stringify(b).includes('Входящий остаток'),false);
  const bad=structuredClone(b);Object.assign(bad.files[0]!.statementTotals!,{raw:'private'});assert.throws(()=>validatePreparedBatch(bad),/INVALID_IMPORT_PAYLOAD/);
  const negative=structuredClone(b);Object.assign(negative.files[0]!.statementTotals!,{debitMinor:'-100'});assert.throws(()=>validatePreparedBatch(negative),/INVALID_IMPORT_PAYLOAD/);
 }finally{session.dispose();}
 assert.equal((await prepare(f)).files[0]!.statementTotals,undefined);
});

test('explicit original currency survives only the current structured table contract, without changing booked RUB',async()=>{
 const csv='Банк;Т-Банк\nНомер счета;00000000000000000001\nДата операции;Сумма в валюте операции;Валюта операции;Сумма в рублях;Валюта списания;Описание\n01.09.2026;12.34;USD;-1000;RUB;Покупка OZON\n02.09.2026;1234;JPY;-650;RUB;Покупка OZON\n03.09.2026;bad;EUR;-200;RUB;Покупка OZON\n04.09.2026;+12;USD;-300;RUB;Покупка OZON\n05.09.2026;15;XXX;-400;RUB;Покупка OZON';
 const file=parse(csv),session=await createLocalPreparation({contextId:randomUUID(),generation:randomUUID(),keyVersion:randomUUID(),key:Buffer.alloc(32,17).toString('base64url'),expiresAt:new Date(Date.now()+60000).toISOString(),normalizers:['strict-source/3']},undefined,localBankAdapter,merchantSourceSanitizer);
 try{
  const b=await session.prepare(randomUUID(),[file]),rows=b.files[0]!.rows;
  assert.deepEqual(rows.map(x=>[x.amountMinor,x.operationCurrency??null,x.operationAmountMinor??null]),[['-100000','USD','-1234'],['-65000','JPY','-1234'],['-20000',null,null],['-30000',null,null],['-40000',null,null]]);
  assert.equal(validatePreparedBatch(b).report.counts.validRows,5);
  for(const alter of [(r:any)=>delete r.operationCurrency,(r:any)=>r.operationAmountMinor='1234',(r:any)=>r.operationCurrency='XXX',(r:any)=>r.parser='tbank-ocr/1']){
   const forged=structuredClone(b);alter(forged.files[0]!.rows[0]);assert.throws(()=>validatePreparedBatch(forged),/INVALID_IMPORT_PAYLOAD/);
  }
  const old=await prepare(file);assert.equal(old.files[0]!.rows[0]!.operationCurrency,undefined);
 }finally{session.dispose();}
});

test('general statement accepts arbitrary declared issuers and signed or split RUB minor units only; no completeness claim',async()=>{
 const csv=(bank:string)=>'Банк;'+bank+'\nНомер счета;00000000000000000001\nКоличество операций;2\nДата;Списание;Поступление;Валюта;Описание\n01.10.2026;100,01;;RUB;Учебная покупка\n02.10.2026;;20,02;RUB;Учебный возврат';
 for(const [label,id] of [['ВТБ','named:втб'],['Alfa-Bank','named:альфа-банк'],['Raiffeisen','named:райффайзенбанк'],['Северный Учебный Банк','named:северный учебный банк']]){
  const f=parse(csv(label!));assert.equal(f.bank,id);assert.deepEqual(f.rows.map(r=>r.amountMinor),['-10001','2002']);assert.ok(f.rows.every(r=>r.parser==='generic-table/1'));assert.equal(f.statementPeriod,undefined);
 }
 const ownedColumns='Банк счета;Номер собственного счета;Дата;Сумма со знаком;Валюта;Описание\nГородской банк;00000000000000000001;01.10.2026;-12.25;RUB;Учебная операция';
 assert.equal(parse(ownedColumns).bank,'named:городской банк');
 assert.throws(()=>parse(ownedColumns.replace('Банк счета;','Банк;')));
 assert.throws(()=>parse(ownedColumns.replace('Номер собственного счета;','Номер счета;')));
 const signed='Issuing bank;New Example Bank\nAccount number;00000000000000000001\nDate;Signed Amount;Currency;Description\n2026-10-01;-2.50;RUB;Example\n2026-10-02;100;RUB;Example';
 assert.deepEqual(parse(signed).rows.map(r=>r.amountMinor),['-250','10000']);
 for(const v of [csv('Неизвестный банк'),csv('00000000000000000001'),csv('ПАРОЛЬ SECRET'),csv('Учебный Банк').replace(';100,01;;',';100,01;50;'),csv('Учебный Банк').replace(';100,01;;',';;;'),csv('Учебный Банк').replace('01.10.2026','31.02.2026'),csv('Учебный Банк').replace('100,01','10x,01'),csv('Учебный Банк').replace('RUB;Учебная','USD;Учебная'),csv('Учебный Банк').replace('операций;2','операций;3'),csv('Учебный Банк').replace('Количество операций;2','Всего списаний;200,05 RUB'),signed.replace('Signed Amount','Amount'),signed.replace('Currency;Description','Currency;Currency'),signed+'\n2026-10-03;-2.5;RUB',signed.replace('Account number;','Account number;123****')])assert.throws(()=>parse(v));
 const f=parse(csv('Учебный Банк'));
 const session=await createLocalPreparation({contextId:randomUUID(),generation:randomUUID(),keyVersion:randomUUID(),key:Buffer.alloc(32,17).toString('base64url'),expiresAt:new Date(Date.now()+60000).toISOString(),normalizers:['strict-source/3'],genericTableVersion:'generic-table/1'},undefined,localBankAdapter,merchantSourceSanitizer);
 try{
  const b=await session.prepare(randomUUID(),[f]);assert.equal(validatePreparedBatch(b).report.counts.validRows,2);assert.ok(!JSON.stringify(b).includes('00000000000000000001'));
  for(const mutate of [(f:any)=>f.bank='named:Ложный', (f:any)=>f.rows[1].parser='tbank-table/1',(f:any)=>f.rows[0].parser='generic-pdf/1',(f:any)=>f.statementPeriod={version:'statement-period/1',basis:'operation',declaredRows:2,from:'2026-10-01',through:'2026-10-31'},(f:any)=>f.rows[0].direction='unknown',(f:any)=>f.rows[0].account.hmac='a'.repeat(64),(f:any)=>f.rows[0].bankRefHmac='a'.repeat(64)]){
   const bad=structuredClone(b);mutate(bad.files[0]);assert.throws(()=>validatePreparedBatch(bad));
  }
 }finally{session.dispose();}
});
