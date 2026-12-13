import {createHash} from 'node:crypto';
import {approvedBankPdfs,approvedPdfTerms,approvedPdfSourceMatches} from '../../../packages/analyzer/src/bank-pdf-approval.ts';
import type {ApprovedBankPdf} from '../../../packages/analyzer/src/bank-pdf-approval.ts';
import {applyPublicBankScenario} from '../../../packages/analyzer/src/next/public-bank-scenario.ts';
import type {PublicBankScenario} from '../../../packages/analyzer/src/next/public-bank-scenario.ts';
import type {FinancialSourcesResult} from '../../../packages/analyzer/src/financial-sources.ts';
import {verifyApprovedBankPdf,resolvePinnedBankPdf} from '../src/approved-bank-pdf.ts';
import {parseBankOfferPage} from '../src/bank-offers.ts';
import assert from 'node:assert/strict';
import {reconcileReviewedBankTerms,prepareReviewedBankPdfDraft} from '../../../scripts/reviewed-bank-terms.ts';
import {test} from 'node:test';
import {mkdtemp,readFile,rm,writeFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {collectBankMatrix,bankMatrixSummary,replayBankReview,inspectCapturedBankFacts,collectBankTariffDocuments,captureReviewedBankPdf} from '../../../scripts/analyzer-bank-acceptance.ts';
import {bankOfferPage,bankOfferBanks,bankOfferProducts,bankPageByteLimit} from '../../../packages/analyzer/src/bank-offer-directory.ts';

test('bank matrix covers every registry pair, captures only bounded public responses and replays reviewed evidence',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bank-matrix-test-'));
 try{
  const revision='a'.repeat(40),clock=()=>new Date('2026-01-15T12:00:00Z');
  const chosen=bankOfferPage('tbank','deposit')!.url;
  const cells=(tag:string,values:string[])=>'<tr>'+values.map(value=>'<'+tag+'>'+value+'</'+tag+'>').join('')+'</tr>';
  const html='<h1>Т-Вклад</h1><table><caption>Действующие тарифы</caption>'+cells('th',['Сумма, ₽','Срок, мес.','Ставка, % годовых','Капитализация','Условия','Действует с','Действует по'])+
   cells('td',['От 100000 до 200000','3','12','Нет','Для всех клиентов; без комиссий, пополнения и частичного снятия','2026-01-01','2026-01-31'])+'</table>';
  let requests=0,active=0,peak=0;
  const {manifest,manifestSha256}=await collectBankMatrix(dir,revision,async(url,init)=>{
   requests++;active++;peak=Math.max(peak,active);
   try{
    assert.equal(init?.redirect,'error');assert.equal(init?.body,undefined);
    assert.ok(bankOfferBanks.some(b=>bankOfferProducts.some(p=>bankOfferPage(b,p)?.url===String(url))));
    await Promise.resolve();
    if(String(url)===chosen)return new Response(html,{headers:{'content-type':'text/html'}});
    if(String(url)===bankOfferPage('sber','deposit')!.url)return new Response('denied',{status:403});
    if(String(url)===bankOfferPage('vtb','deposit')!.url)throw Object.assign(new Error('dns'),{code:'EAI_AGAIN'});
    if(String(url)===bankOfferPage('alfa','deposit')!.url)return new Response('x'.repeat(2_000_001));
    return new Response('<h1>Недоступно</h1>');
   }finally{active--;}
  },clock,'synthetic_test');
  const summary=bankMatrixSummary(manifest);
  assert.equal(summary.combinations,112);assert.equal(requests,summary.registered);assert.ok(peak<=4);
  assert.equal(summary.status,'BLOCKED_PENDING_INDEPENDENT_REVIEW');
  const find=(bank:string,product='deposit')=>manifest.rows.find(r=>r.bank===bank&&r.product===product)!;
  assert.equal(find('raiff').status,'NOT_LISTED');assert.equal(find('vtb').networkCode,'EAI_AGAIN');
  assert.equal(find('sber').status,'HTTP_FAILURE');assert.equal(find('alfa').status,'BODY_FAILURE');
  const target=find('tbank');
  assert.equal(target.status,'CURRENT_TERMS_EXTRACTED');
  assert.equal((await stat(join(dir,'tbank--deposit.bin'))).mode&0o777,0o600);
  assert.equal(await readFile(join(dir,'tbank--deposit.bin'),'utf8'),html);
  // This expected row is separately declared, not copied from the extraction.
  const expected={product:'deposit',fromMinor:'10000000',throughMinor:'20000000',months:3,annualRatePercent:'12',validFrom:'2026-01-01',validThrough:'2026-01-31',
   capitalization:'none',termsQuote:'для всех клиентов; без комиссий, пополнения и частичного снятия'};
  const review={version:'cashneuro-bank-review/1',manifestSha256,reviewer:'synthetic test reviewer',rows:[{bank:'tbank',product:'deposit',bodySha256:target.bodySha256,expectedTerms:[expected],notes:'fixture row reviewed'}]};
  const pass=await replayBankReview(dir,review,revision);
  assert.equal(pass.matchedTerms,1);assert.equal(pass.authorship,'NOT_VERIFIED');assert.equal(pass.status,'BLOCKED_PENDING_ADMISSION');
  assert.equal((await replayBankReview(dir,{...review,rows:[{...review.rows[0],expectedTerms:[{...expected,annualRatePercent:'99'}]}]},revision)).mismatches,1);
  await assert.rejects(replayBankReview(dir,{...review,manifestSha256:'0'.repeat(64)},revision));
  await assert.rejects(replayBankReview(dir,{...review,rows:[...review.rows,...review.rows]},revision));
  const inspect=await inspectCapturedBankFacts(dir,manifestSha256,'b'.repeat(40));
  assert.equal(inspect.captureRevision,revision);assert.equal(inspect.currentRevision,'b'.repeat(40));
  assert.equal(inspect.results.find(r=>r.bank==='tbank'&&r.product==='deposit')?.exactTerms,1);
  assert.equal(inspect.status,'BLOCKED_PENDING_INDEPENDENT_REVIEW');
  await assert.rejects(inspectCapturedBankFacts(dir,'0'.repeat(64),revision));
  await writeFile(join(dir,'tbank--deposit.bin'),html+'changed');
  await assert.rejects(inspectCapturedBankFacts(dir,manifestSha256,revision));
  await assert.rejects(replayBankReview(dir,review,revision));
 }finally{await rm(dir,{recursive:true,force:true});}
});

import {bankOfferDirectory} from '../../../packages/analyzer/src/bank-offer-directory.ts';
import {bankOfferQuestion,localSourceIntent,resolveFinancialSource} from '../../../packages/analyzer/src/next/local-source.ts';
import {emptyState,prepareTask,executeTask,finishTask} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {BankOfferRequest} from '../../../packages/analyzer/src/financial-sources.ts';
import {readFinancialSources} from '../src/financial-sources.ts';
import {id,scope,catalog} from '../../../packages/analyzer/test/fixtures/next-finances.ts';

const subject:Record<BankOfferRequest['product'],string>={deposit:'вкладам',cash_credit:'кредитам наличными',secondary_mortgage:'ипотеке на вторичное жильё',savings_account:'накопительным счетам',credit_refinance:'рефинансированию кредитов',mortgage_refinance:'рефинансированию ипотеки',family_mortgage:'семейной ипотеке',it_mortgage:'ИТ-ипотеке'};
const alias=(bank:BankOfferRequest['banks'][number])=>bankOfferDirectory[bank].aliases[0]!;
const expected=(bank:BankOfferRequest['banks'][number],product:BankOfferRequest['product']):BankOfferRequest=>({kind:'bank_offers',banks:[bank],product});
const phrase=(bank:BankOfferRequest['banks'][number],product:BankOfferRequest['product'])=>'Покажи предложения по '+subject[product]+' в '+alias(bank);

test('336 generated bank-product phrasings resolve to the exact source contract; 224 unsafe variants fail closed',()=>{
 let valid=0,rejected=0;
 for(const bank of bankOfferBanks)for(const product of bankOfferProducts){
  const req=expected(bank,product);
  for(const question of [phrase(bank,product),'Найди актуальные ставки по '+subject[product]+' у '+alias(bank),
   'Сравни условия банков по '+subject[product]+' в '+alias(bank)+' на сегодня']){
   assert.deepEqual(bankOfferQuestion(question),req,question);
   assert.deepEqual(resolveFinancialSource(req,question),req,question);
   valid++;
  }
  // An unknown bank or a personal amount must not be silently removed
  // from a simple public-information request.
  for(const question of [phrase(bank,product)+' и неизвестном банке',phrase(bank,product)+' на 500000 рублей']){
   assert.equal(bankOfferQuestion(question),null,question);
   assert.equal(resolveFinancialSource(req,question),null,question);
   rejected++;
  }
 }
 assert.equal(valid,336);assert.equal(rejected,224);
});

test('56 four-turn server source dialogues preserve product, change explicit bank and refresh source date without models',async()=>{
 const date='2026-01-15';let sequence=200,dialogues=0,turns=0,reads=0;
 const knownHeadings=['СберВклад','ВТБ-Вклад в рублях','Т-Вклад','Альфа-Вклад','Вклады','Кредит наличными','Кредиты','Ипотека на вторичное жильё','Ипотека','Накопительный счёт','Рефинансирование кредитов','Рефинансирование ипотеки','Семейная ипотека','ИТ-ипотека'];
 for(const product of bankOfferProducts)for(let pair=0;pair<7;pair++){
  let state=emptyState(scope);
  const first=bankOfferBanks[pair]!,second=bankOfferBanks[pair+7]!;
  for(const [question,bank] of [[phrase(first,product),first],['На какую дату эти данные?',first],[phrase(second,product),second],['На какую дату эти данные?',second]] as const){
   const env:Environment={scope,requestId:id(++sequence),question,date,global:{revision:0,filter:{},touched:{}},dataRevision:'r1',accessRevision:'a1',catalog};
   const intent=localSourceIntent(question,state);
   assert.ok(intent,question);
   const preparation=prepareTask(state,env,intent);
   assert.equal(preparation.status,'ready',question);
   if(preparation.status!=='ready')throw Error('not ready');
   assert.equal(preparation.task.kind,'source');
   const req=expected(bank,product);
   const result=await executeTask(preparation.task,{
    async guard(){},async read(){assert.fail('unexpected private ledger read');},
    async source(raw){
     reads++;assert.deepEqual(raw,req);
     const page=bankOfferPage(bank,product);
     return readFinancialSources(raw,date,async(url,init)=>{
      assert.equal(String(url),page?.url);assert.equal(init?.body,undefined);
      const heading=knownHeadings.find(h=>page?.heading.test(h));
      assert.ok(heading,'missing synthetic heading for '+bank+' '+product);
      return new Response('<h1>'+heading+'</h1>');
     },()=>new Date(date+'T12:00:00Z'),true);
    }
   });
   assert.equal(result.kind,'source');
   if(result.kind==='source'){
    assert.deepEqual(result.result.request,req);
    assert.equal(result.result.sources.length,1);
    // Title-only and absent products are not executable tariff evidence.
    assert.equal(result.result.sources[0]!.publishedBankTerms,undefined);
   }
   const finished=finishTask(preparation.state,env,preparation.task,result);
   assert.equal(finished.applied,true);
   state=finished.state;assert.deepEqual(state.lastSource?.request,req);
   turns++;
  }
  dialogues++;
 }
 assert.equal(dialogues,56);assert.equal(turns,224);assert.equal(reads,224);
});

test('only a complete response with a consistent encoding and visible tariff can drive exact bank terms',async()=>{
 const date='2026-01-15',clock=()=>new Date(date+'T12:00:00Z');
 const req={kind:'bank_offers',banks:['tbank'],product:'deposit'} as const;
 const row=(tag:string,values:string[])=>'<tr>'+values.map(value=>'<'+tag+'>'+value+'</'+tag+'>').join('')+'</tr>';
 const heading='<h1>Т-Вклад</h1>';
 const table='<table><caption>Действующие тарифы</caption>'+row('th',['Сумма, ₽','Срок, мес.','Ставка, % годовых','Капитализация','Условия','Действует с','Действует по'])+
  row('td',['От 100000 до 200000','3','12','Нет','Для всех клиентов; без комиссий, пополнения и частичного снятия','2026-01-01','2026-01-31'])+'</table>';
 const read=(response:Response)=>readFinancialSources(req,date,async()=>response,clock,true).then(r=>r.sources[0]!);
 assert.equal((await read(new Response(heading+table))).publishedBankTerms?.length,1);
 for(const wrap of ['<div hidden>','<section aria-hidden="true">','<div style="display: none !important">','<div style="visibility:hidden">','<details>','<dialog>']){
  const close='</'+wrap.match(/^<([a-z]+)/u)![1]+'>';
  assert.equal((await read(new Response(heading+wrap+table+close))).publishedBankTerms,undefined,wrap);
  assert.equal((await read(new Response(wrap+heading+table+close))).publishedBankTerms,undefined,wrap);
 }
 assert.equal((await read(new Response(heading+table.replace('>12<','><span hidden>0</span>12<')))).publishedBankTerms,undefined);
 assert.equal((await read(new Response(heading+table,{status:206}))).publishedBankTerms,undefined);
 assert.equal((await read(new Response('<meta charset="windows-1251">'+heading+table,{headers:{'content-type':'text/html; charset=UTF-8'}}))).publishedBankTerms,undefined);
 const cp1251=new Uint8Array([...heading].map(ch=>ch.charCodeAt(0)>=0x410&&ch.charCodeAt(0)<=0x44f?ch.charCodeAt(0)-0x410+0xc0:ch.charCodeAt(0)));
 assert.equal((await read(new Response(cp1251,{headers:{'content-type':'text/html; charset=windows-1251'}}))).facts[0]?.value,'Т-Вклад');
 assert.equal((await read(new Response(cp1251,{headers:{'content-type':'text/html; charset=utf-8'}}))).publishedBankTerms,undefined);
});

test('expanded official directory preserves distinct product identities and exact HTTPS URLs',()=>{
 const expected=[
 ['vtb','credit_refinance','https://www.vtb.ru/personal/kredit/refinansirovanie/'],
 ['vtb','family_mortgage','https://www.vtb.ru/personal/ipoteka/dlya-semej-s-detmi/'],
 ['vtb','it_mortgage','https://www.vtb.ru/personal/ipoteka/it/'],
 ['tbank','credit_refinance','https://www.tbank.ru/loans/refinance/consumer-credit/'],
 ['tbank','mortgage_refinance','https://www.tbank.ru/mortgage/refinance/'],
 ['alfa','credit_refinance','https://alfabank.ru/get-money/credit/refinancing/'],
 ['alfa','mortgage_refinance','https://alfabank.ru/get-money/mortgage/refin/'],
 ['alfa','it_mortgage','https://alfabank.ru/get-money/mortgage/lgotnaya-ipoteka-dlya-it-specialistov/'],
 ['psb','savings_account','https://www.psbank.ru/personal/savingsaccount'],
 ['psb','family_mortgage','https://www.psbank.ru/personal/mortgage/familymortgage'],
 ['psb','deposit','https://www.psbank.ru/personal/saving'],
 ['psb','cash_credit','https://www.psbank.ru/personal/loans'],
 ['psb','secondary_mortgage','https://www.psbank.ru/personal/mortgage'],
 ] as const;
 for(const [bank,product,url] of expected){assert.equal(bankOfferPage(bank,product)?.url,url);assert.equal(new URL(url).protocol,'https:');}
 assert.equal(bankOfferBanks.flatMap(b=>bankOfferProducts.filter(p=>bankOfferPage(b,p))).length,60);
});

test('observed DOM.RF labelled card layouts expose only partial public bounds without exact terms',async()=>{
 const date='2026-12-13',clock=()=>new Date(date+'T12:00:00Z');
 for(const [product,heading,max] of [['secondary_mortgage','Ипотека на готовое жилье','50'],['family_mortgage','Семейная ипотека','18'],['it_mortgage','Ипотека для ИТ-специалистов','9']] as const){
  const request={kind:'bank_offers',banks:['domrf'],product} as const;
  const group='<div>Сумма кредита</div><div>до '+max+' млн ₽</div><div>Срок кредитования</div><div>до 30 лет</div><div>Первоначальный взнос</div><div>от 20,01%</div>';
  const before='<nav>Ставка 99% годовых Сумма кредита до 100 млн ₽</nav><h1>'+heading+'</h1><p>Описание программы</p><button>Рассчитать условия</button>';
  const after='<h2>О программе</h2><p>Ставка зависит от региона. Сумма кредита до 100 млн ₽</p>';
  const read=(html:string)=>readFinancialSources(request,date,async()=>new Response(html),clock,true).then(r=>r.sources[0]!);
  const good=await read(before+group+after);
  assert.equal(good.facts.find(f=>f.label==='Рекламный максимальный размер кредита')?.value,'до '+max+' млн ₽');
  assert.equal(good.facts.find(f=>f.label==='Рекламный максимальный срок кредита')?.value,'до 30 лет');
  assert.equal(good.facts.find(f=>f.label==='Рекламный минимальный первоначальный взнос')?.value,'от 20.01%');
  assert.equal(good.publishedBankTerms,undefined);
  assert.equal(good.facts.some(f=>f.unit==='percent'),false);
  for(const body of [group+group,group.replace('до 30 лет','до 90 лет'),group.replace('до 30 лет','<span hidden>до 30 лет</span>'),group.replace('от 20,01%','от 101%')]){
   const bad=await read(before+body+after);
   assert.equal(bad.facts.some(f=>f.label==='Рекламный максимальный размер кредита'),false);
   assert.equal(bad.publishedBankTerms,undefined);
  }
 }
});
test('observed Sber error page and T-Bank nested product heading are classified separately',async()=>{
 const date='2026-12-13',clock=()=>new Date(date+'T12:00:00Z');
 const sber=await readFinancialSources({kind:'bank_offers',banks:['sber'],product:'deposit'},date,async()=>new Response('<title>sberbank.ru</title><p>Возникла проблема при открытии сайта Сбербанка в этом браузере. Возможно у Вас не установлены сертификаты Национального УЦ Минцифры России.</p>'),clock,true);
 assert.match(sber.sources[0]!.facts[0]!.value,/ошибки доступа/u);
 assert.equal(sber.sources[0]!.publishedBankTerms,undefined);
 const tbank=await readFinancialSources({kind:'bank_offers',banks:['tbank'],product:'cash_credit'},date,async()=>new Response('<nav>Вклад до 20% годовых</nav><h1><p>Оформите кредит наличными онлайн</p></h1><p>Рассчитайте условия</p>'),clock,true);
 assert.equal(tbank.sources[0]!.facts[0]!.label,'Проверенный заголовок продукта');
 assert.equal(tbank.sources[0]!.publishedBankTerms,undefined);
});

test('only two observed T-Bank pages receive an increased bounded byte budget',async()=>{
 const url=bankOfferPage('tbank','deposit')!.url;
 assert.equal(bankPageByteLimit(url),4_000_000);
 assert.equal(bankPageByteLimit(bankOfferPage('tbank','savings_account')!.url),4_000_000);
 assert.equal(bankPageByteLimit(url+'?other=1'),2_000_000);
 assert.equal(bankPageByteLimit(bankOfferPage('tbank','cash_credit')!.url),2_000_000);
 const req={kind:'bank_offers',banks:['tbank'],product:'deposit'} as const,date='2026-12-13',clock=()=>new Date(date+'T12:00:00Z');
 const read=(n:number)=>readFinancialSources(req,date,async()=>new Response('<h1>Т-Вклад</h1><script>'+ 'x'.repeat(n)+'</script>'),clock,true).then(r=>r.sources[0]!);
 assert.equal((await read(2_100_000)).facts[0]!.label,'Проверенный заголовок продукта');
 assert.equal((await read(4_000_000)).facts[0]!.label,'Статус проверки');
});

import {parseBankTariffReference,bankPdfCandidates} from '../src/bank-tariff-documents.ts';
import {bankTariffReference} from '../../../packages/analyzer/src/bank-offer-directory.ts';
test('official tariff reference keeps PСК and nominal rates separate and never authorizes a calculation',async()=>{
 const credit='<h2>Условия по кредиту без залога</h2><div>Деньги на дебетовой карте</div><div>Полная стоимость кредита</div><div>19,878% — 39,001% годовых</div><div>Процентная ставка</div><div>19,9% — 38,9% годовых</div><div>Максимальная сумма кредита</div><div>5 000 000 ₽</div><h2>Использование кредита</h2>';
 const date='2026-12-13',clock=()=>new Date(date+'T12:00:00Z'),time=clock().toISOString();
 const parsed=parseBankTariffReference('tbank','cash_credit',credit,time)!;
 assert.equal(parsed.facts.find(f=>f.label==='Публичный диапазон номинальной ставки')?.value,'19.9–38.9% годовых');
 assert.equal(parsed.facts.find(f=>f.label.includes('ПСК'))?.value,'19.878–39.001% годовых');
 assert.equal(parsed.publishedBankTerms,undefined);
 assert.ok(parsed.facts.every(f=>f.unit==='text'));
 assert.equal(parseBankTariffReference('tbank','cash_credit',credit.replace('19,9% — 38,9% годовых','<span hidden>19,9% — 38,9% годовых</span>'),time),undefined);
 assert.equal(parseBankTariffReference('sber','cash_credit',credit,time),undefined);
 const duplicate=credit.replace('Максимальная сумма кредита','Процентная ставка 1% — 2% годовых Максимальная сумма кредита');
 assert.equal(parseBankTariffReference('tbank','cash_credit',duplicate,time)?.facts.some(f=>f.label==='Публичный диапазон номинальной ставки'),false);
 const deposit='<div>Тип вклада</div><div>Пополняемый вклад с ежемесячной капитализацией</div><div>Частичное изъятие вклада</div><div>Допускается не ранее чем через 60 дней после открытия вклада</div><div>Минимальная сумма вклада</div><div>50 000 ₽</div><h2>Дополнительные документы</h2>';
 const saved=parseBankTariffReference('tbank','deposit',deposit,time)!;
 assert.equal(saved.facts.find(f=>f.label==='Публичная минимальная сумма вклада')?.value,'50 000 ₽');
 assert.equal(saved.publishedBankTerms,undefined);
 const request={kind:'bank_offers',banks:['tbank'],product:'cash_credit'} as const,urls:string[]=[];
 const result=await readFinancialSources(request,date,async(url,init)=>{
  urls.push(String(url));assert.equal(init?.redirect,'error');assert.equal(init?.body,undefined);
  return String(url)===bankOfferPage('tbank','cash_credit')!.url?new Response('unavailable',{status:403}):new Response(credit);
 },clock,true,true);
 assert.deepEqual(urls,[bankOfferPage('tbank','cash_credit')!.url,bankTariffReference('tbank','cash_credit')!.url]);
 assert.equal(result.sources.length,1);
 assert.equal(result.sources[0]!.url,bankTariffReference('tbank','cash_credit')!.url);
 assert.equal(result.sources[0]!.publishedBankTerms,undefined);
});
test('PDF candidates are inert, same-origin, bounded and do not accept redirects or hidden links',()=>{
 const source=bankTariffReference('tbank','cash_credit')!.url;
 const html='<a href="/docs/tariff.pdf">Тариф по кредиту</a><a href="/docs/tariff.pdf">Тариф дубль</a>'+
  '<a href="https://elsewhere.test/terms.pdf">Условия</a><a href="/docs/terms.pdf?redirect=1">Условия</a>'+
  '<a href="/docs/hidden.pdf" hidden>Тариф</a><a href="/docs/other.pdf">Картинка</a><a href="http://www.tbank.ru/docs/tariff.pdf">Тариф</a>';
 assert.deepEqual(bankPdfCandidates(html,source),[{url:'https://www.tbank.ru/docs/tariff.pdf',label:'Тариф по кредиту'}]);
});

test('separate document capture binds exact supplemental source URLs and bytes without following PDF links',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bank-tariff-capture-'));
 try{
  const time='2026-12-13T12:00:00Z',urls:string[]=[];
  const html='<h2>Условия по кредиту без залога</h2>Процентная ставка 10% — 20% годовых <h2>Использование кредита</h2><a href="/docs/tariff.pdf">Тариф по кредиту</a>';
  const report=await collectBankTariffDocuments(dir,'a'.repeat(40),async(url,init)=>{
   urls.push(String(url));assert.equal(init?.redirect,'error');assert.equal(init?.credentials,'omit');assert.equal(init?.body,undefined);
   if(String(url)===bankTariffReference('tbank','cash_credit')!.url)return new Response(html);
   return new Response('unavailable',{status:403});
  },()=>new Date(time),'synthetic_test');
  assert.equal(urls.length,2);
  assert.ok(urls.every(u=>!u.endsWith('.pdf')));
  assert.equal(report.rows[0]!.status,'PARTIAL_PUBLIC_FACTS');
  assert.equal(report.rows[0]!.pdfCandidates?.length,1);
  assert.equal(report.rows[1]!.status,'HTTP_FAILURE');
  assert.equal(report.status,'BLOCKED_PENDING_INDEPENDENT_REVIEW');
  assert.equal(await readFile(join(dir,'tariff--tbank--cash_credit.bin'),'utf8'),html);
  assert.equal((await stat(join(dir,'tariff--tbank--cash_credit.bin'))).mode&0o777,0o600);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('PDF download requires an exact candidate from unchanged source bytes, validates response and preserves provenance',async()=>{
 const source=await mkdtemp(join(tmpdir(),'bank-pdf-source-')),target=await mkdtemp(join(tmpdir(),'bank-pdf-target-'));
 try{
  const time='2026-12-13T12:00:00Z',revision='a'.repeat(40),clock=()=>new Date(time);
  const html='<h2>Условия по кредиту без залога</h2>Процентная ставка 10% — 20% годовых <h2>Использование кредита</h2><a href="/docs/tariff.pdf">Тариф по кредиту</a>';
  const report=await collectBankTariffDocuments(source,revision,async(url)=>String(url)===bankTariffReference('tbank','cash_credit')!.url?new Response(html):new Response('denied',{status:403}),clock,'synthetic_test');
  const approved='https://www.tbank.ru/docs/tariff.pdf',bytes='%PDF-1.4\n%%EOF\n';let requests=0;
  const transport:typeof fetch=async(url,init)=>{
   requests++;assert.equal(String(url),approved);assert.equal(init?.credentials,'omit');assert.equal(init?.redirect,'error');
   return new Response(bytes,{headers:{'content-type':'application/pdf'}});
  };
  const capture=(url:string,hash=report.manifestSha256,fetcher=transport)=>captureReviewedBankPdf(source,hash,'tbank','cash_credit',url,target,fetcher,clock,revision);
  await assert.rejects(capture('https://www.tbank.ru/docs/not-linked.pdf'));
  await assert.rejects(capture(approved,'0'.repeat(64)));
  assert.equal(requests,0);
  await assert.rejects(capture(approved,report.manifestSha256,async()=>new Response('access error',{headers:{'content-type':'text/html'}})));
  const pdf=await capture(approved);
  assert.equal(requests,1);assert.equal(pdf.status,'BLOCKED_PENDING_INDEPENDENT_REVIEW');assert.equal(pdf.sourceManifestSha256,report.manifestSha256);
  assert.equal(await readFile(join(target,'document.pdf'),'utf8'),bytes);
  assert.equal((await stat(join(target,'document.pdf'))).mode&0o777,0o600);
  await writeFile(join(source,'tariff--tbank--cash_credit.bin'),html+'changed');
  await assert.rejects(capture(approved));
  assert.equal(requests,1);
 }finally{await rm(source,{recursive:true,force:true});await rm(target,{recursive:true,force:true});}
});



// Normalized PDF candidates are diagnostic, never source facts for the API.
function pdfReviewCandidate(rate='10',body='a',from='2026-01-01',through='2026-12-31'){
 const sourceUrl=bankOfferPage('tbank','cash_credit')!.url;
 const headings=['сумма, ₽','срок, мес.','ставка, % годовых','тип платежа','условия','действует с','действует по'];
 const fields=['product_identity','effective_dates','nominal_rate','total_cost_rate','amount_limits','term_limits','eligibility','fees_and_services','interest_and_payment_rules','rate_changes','footnotes_and_exceptions'];
 return {version:'cashneuro-bank-pdf-review-result/1',status:'BLOCKED_PENDING_INDEPENDENT_REVIEW',
  paidCalls:0,extractionReplayed:true,authorship:'NOT_VERIFIED',semanticCorrectness:'NOT_VERIFIED',
  sourceOriginVerified:false,provenance:'synthetic_test',bodySha256:body.repeat(64),reviewSha256:'b'.repeat(64),
  captureManifestSha256:'c'.repeat(64),evidenceManifestSha256:'d'.repeat(64),captureRevision:'e'.repeat(40),
  capturedAt:'2026-12-13T00:00:00.000Z',bank:'tbank',product:'cash_credit',
  sourceUrl,documentUrl:new URL('/tariffs/example.pdf',sourceUrl).href,
  unresolvedFields:[] as string[],blankPages:[] as number[],pageCount:2,claimedReviewedPages:2,
  fields:fields.map(field=>({field,state:'documented',citations:1})),
  candidateTable:{headings,rows:[['от 100000 до 500000','12',rate,'аннуитетный','фиксированная ставка на весь срок; без комиссий, страхования и обязательных услуг',from,through]]}};
}
test('reviewed PDF candidates use strict shared tariff contracts and never admit a paid run',()=>{
 const date='2026-12-13',a=pdfReviewCandidate();
 const result=reconcileReviewedBankTerms([a],date);
 assert.equal(result.disposition,'STRUCTURALLY_COMPATIBLE');
 assert.equal(result.documents[0]!.currentRows,1);
 assert.equal(result.status,'BLOCKED_PENDING_INDEPENDENT_REVIEW');
 assert.equal(result.sourceOriginVerified,false);
 assert.equal(result.paidCalls,0);
 const unsupported=pdfReviewCandidate('до 10');
 assert.equal(reconcileReviewedBankTerms([unsupported],date).disposition,'UNSUPPORTED_CONTRACT');
 const expired=pdfReviewCandidate('10','a','2025-01-01','2025-12-31');
 assert.equal(reconcileReviewedBankTerms([expired],date).disposition,'NO_CURRENT_TERMS');
 const foreign={...a,documentUrl:'https://example.org/tariff.pdf'};
 assert.throws(()=>reconcileReviewedBankTerms([foreign],date),/BANK_PDF_CANDIDATE_INVALID/);
 const incomplete={...a,claimedReviewedPages:1};
 assert.throws(()=>reconcileReviewedBankTerms([incomplete],date),/BANK_PDF_CANDIDATE_INVALID/);
 const blank={...a,blankPages:[2]};
 assert.throws(()=>reconcileReviewedBankTerms([blank],date),/BANK_PDF_CANDIDATE_INVALID/);
 const unresolved={...a,unresolvedFields:['nominal_rate']};
 assert.throws(()=>reconcileReviewedBankTerms([unresolved],date),/BANK_PDF_CANDIDATE_INVALID/);
 const future={...a,capturedAt:'2026-12-14T00:00:00Z'};
 assert.throws(()=>reconcileReviewedBankTerms([future],date),/BANK_PDF_CANDIDATE_INVALID/);
 assert.throws(()=>reconcileReviewedBankTerms([a,a],date),/BANK_PDF_CANDIDATE_INVALID/);
});
test('reviewed PDF conflicts use inclusive amount and date ranges, not document order',()=>{
 const date='2026-12-13',a=pdfReviewCandidate(),b=pdfReviewCandidate('11','f');
 assert.equal(reconcileReviewedBankTerms([a,b],date).disposition,'CONFLICT');
 assert.equal(reconcileReviewedBankTerms([b,a],date).conflictCount,1);
 const equivalent=pdfReviewCandidate('10.00','f');
 const overlap=reconcileReviewedBankTerms([a,equivalent],date);
 assert.equal(overlap.conflictCount,0);
 assert.equal(overlap.ambiguousOverlapCount,1);
 assert.equal(overlap.disposition,'AMBIGUOUS_OVERLAP');
 b.candidateTable.rows[0]![0]='от 500000 до 600000';
 assert.equal(reconcileReviewedBankTerms([a,b],date).conflictCount,1);
 b.candidateTable.rows[0]![0]='от 500001 до 600000';
 assert.equal(reconcileReviewedBankTerms([a,b],date).conflictCount,0);
 const historic=pdfReviewCandidate('11','f','2025-01-01','2025-12-31');
 assert.equal(reconcileReviewedBankTerms([a,historic],date).conflictCount,0);
 const sameDocument=pdfReviewCandidate();
 sameDocument.candidateTable.rows.push(pdfReviewCandidate('11').candidateTable.rows[0]!);
 assert.equal(reconcileReviewedBankTerms([sameDocument],date).conflictCount,1);
});

const pdfDate='2026-12-13',pdfAt=pdfDate+'T12:00:00.000Z';
// Synthetic inert bytes: this test exercises network hash verification,
// not Poppler's PDF parsing (covered separately by the Python suite).
const syntheticPdf=Buffer.from('%PDF-1.4\n%%EOF\n');
function approvalFixture(product:ApprovedBankPdf['product']){
 const bank='vtb',page=bankOfferPage(bank,product)!;
 const documentUrl=new URL('/test-only/tariff.pdf',page.url).href;
 const title:Record<ApprovedBankPdf['product'],string>={
  deposit:'ВТБ-Вклад в рублях',cash_credit:'Кредит наличными',secondary_mortgage:'Ипотека на вторичное жильё',
  savings_account:'ВТБ-Счёт',credit_refinance:'Рефинансирование кредитов',mortgage_refinance:'Рефинансирование ипотеки',
  family_mortgage:'Семейная ипотека',it_mortgage:'ИТ-ипотека'};
 const mortgage=['secondary_mortgage','mortgage_refinance','family_mortgage','it_mortgage'].includes(product);
 const refinance=product==='credit_refinance'||product==='mortgage_refinance';
 const savings=product==='savings_account',deposit=product==='deposit';
 const headings=['сумма, ₽','срок, мес.','ставка, % годовых',deposit||savings?'капитализация':'тип платежа','условия','действует с','действует по'];
 const conditions=deposit?'для всех клиентов; без комиссий, пополнения и частичного снятия':
  savings?'для всех клиентов; без комиссий и иных ограничений; пополнение и снятие разрешены; день открытия включен, день закрытия исключен; движения до начисления; неполный месяц пропорционально дням':
  'фиксированная ставка на весь срок; без комиссий, страхования и обязательных услуг'+(mortgage||refinance?'; при соответствии '+(product==='family_mortgage'||product==='it_mortgage'?'условиям программы':'требованиям банка'):'');
 const row=['от 100000 до 500000',savings?'1':'12',deposit?'12':savings?'36.5':'0',deposit||savings?'нет':'аннуитетный',conditions,'2026-12-01','2027-02-01'];
 if(mortgage){headings.push('максимальная доля кредита в стоимости залога, %');row.push('80');}
 if(savings){
  headings.push('остаток','база дней','округление','выплата','лимит начисления, ₽','ставка сверх лимита, % годовых','повышенная ставка, % годовых','повышенный период, дней');
  row.push('ежедневный','act/365','при выплате','ежемесячно','без лимита','нет','нет','0');
 }
 const approval:ApprovedBankPdf={bank,product,sourceUrl:page.url,documentUrl,
  documentSha256:createHash('sha256').update(syntheticPdf).digest('hex'),
  captureManifestSha256:'a'.repeat(64),evidenceManifestSha256:'b'.repeat(64),reviewSha256:'c'.repeat(64),
  approvedFrom:'2026-12-01',approvedThrough:'2026-12-31',headings,rows:[row]};
 const html='<h1>'+title[product]+'</h1><a href="'+documentUrl+'">Тариф по продукту</a>';
 const source=parseBankOfferPage(bank,product,html,pdfAt,0);
 const selection:PublicBankScenario={request:{kind:'bank_offers',banks:[bank],product},amountMinor:'12000000',months:savings?1:12,
  constraints:{...(mortgage||refinance?{eligibilityAssumed:true,rolePrincipalMinor:'12000000'}:{}),
    ...(mortgage?{mortgageValueMinor:'20000000'}:{}),
    ...(refinance?{oldRatePercent:'0',oldMonths:12,newMonths:12,oldPayment:'annuity',oldMonthlyCostsMinor:'0',upfrontFeesMinor:'100000'}:{}),
    ...(savings?{savingsMovements:{contributions:[],withdrawals:[]}}:{})}};
 return {approval,html,source,selection};
}
test('exact reviewed PDF adapter and calculation boundary cover all eight product types without activating real tariffs',async()=>{
 assert.equal(approvedBankPdfs.length,0);
 for(const product of bankOfferProducts){
  const {approval,html,source,selection}=approvalFixture(product);let calls=0;
  const verified=await verifyApprovedBankPdf(approval,pdfDate,pdfAt,html,source,async(url,init)=>{
   calls++;assert.equal(String(url),approval.documentUrl);assert.equal(init?.credentials,'omit');
   assert.equal(init?.redirect,'error');assert.equal(init?.body,undefined);
   return new Response(new Uint8Array(syntheticPdf),{headers:{'content-type':'application/pdf'}});
  });
  assert.equal(calls,1,product);assert.ok(verified,product);
  assert.equal(approvedPdfSourceMatches(verified,'vtb',product,pdfDate,[approval]),true,product);
  const result:FinancialSourcesResult={version:'cashneuro-financial-sources/1',request:selection.request,sources:[verified]};
  // The actual default release registry remains empty.
  assert.equal(applyPublicBankScenario(selection,result,pdfDate).kind,'missing',product);
  const app=applyPublicBankScenario(selection,result,pdfDate,[approval]);
  assert.equal(app.kind,'calculation',product);
  if(app.kind!=='calculation')throw Error(product);
  const r=app.result;
  if(product==='deposit'){
   assert.equal(r.kind,'deposit');if(r.kind==='deposit')assert.equal(r.endingMinor,'13440000');
  }else if(product==='savings_account'){
   assert.equal(r.kind,'savings_account_contract');assert.ok('metrics'in r);
   if('metrics'in r)assert.equal(r.metrics.find(m=>m.metricId==='interest')?.value,'372000');
  }else if(product==='credit_refinance'||product==='mortgage_refinance'){
   assert.equal(r.kind,'refinance_contract');assert.ok('metrics'in r);
   if('metrics'in r)assert.equal(r.metrics.find(m=>m.metricId==='net_result')?.value,'-100000');
  }else{
   assert.equal(r.kind,'loan');if(r.kind==='loan')assert.equal(r.totalPaidMinor,'12000000');
  }
  assert.equal(applyPublicBankScenario({...selection,amountMinor:'9999999'},result,pdfDate,[approval]).kind,'missing');
  assert.equal(applyPublicBankScenario(selection,result,pdfDate,[approval,approval]).kind,'missing');
  assert.equal(applyPublicBankScenario(selection,{...result,sources:[{...verified,bankPdfEvidence:undefined}]},pdfDate,[approval]).kind,'missing');
  assert.equal(applyPublicBankScenario(selection,{...result,sources:[{...verified,publishedBankTerms:[]}]},pdfDate,[approval]).kind,'missing');
 }
});
test('approved PDF verifier rejects expired, changed, inaccessible, unlinked or conflicting evidence',async()=>{
 const {approval,html,source,selection}=approvalFixture('cash_credit');let calls=0;
 const valid:typeof fetch=async()=>{calls++;return new Response(new Uint8Array(syntheticPdf),{headers:{'content-type':'application/pdf'}});};
 const expired={...approval,approvedThrough:'2026-12-12'};
 const external={...approval,documentUrl:'https://example.org/tariff.pdf'};
 const unproven={...approval,rows:[approval.rows[0]!.map((x,i)=>i===4?'без комиссий, страхования и обязательных услуг':x)]};
 for(const a of [expired,external,unproven,{...approval,rows:[approval.rows[0]!,approval.rows[0]!]}]){
  assert.equal(approvedPdfTerms(a,pdfDate).length,0);
  assert.equal(await verifyApprovedBankPdf(a,pdfDate,pdfAt,html,source,valid),undefined);
 }
 assert.equal(await verifyApprovedBankPdf(approval,pdfDate,pdfAt,'<h1>Кредит наличными</h1>',source,valid),undefined);
 assert.equal(await verifyApprovedBankPdf(approval,pdfDate,pdfAt,html,{...source,url:'https://example.org/'},valid),undefined);
 const changed={...source,publishedBankTerms:approvedPdfTerms(approval,pdfDate).map(t=>({...t,annualRatePercent:'5'}))};
 assert.equal(await verifyApprovedBankPdf(approval,pdfDate,pdfAt,html,changed,valid),undefined);
 assert.equal(calls,0);
 for(const response of [
  ()=>new Response('%PDF-1.4\nchanged\n%%EOF\n',{headers:{'content-type':'application/pdf'}}),
  ()=>new Response(new Uint8Array(syntheticPdf),{headers:{'content-type':'text/html'}}),
  ()=>new Response(null,{status:403}),
  ()=>new Response(new Uint8Array(syntheticPdf),{status:206,headers:{'content-type':'application/pdf'}}),
 ])assert.equal(await verifyApprovedBankPdf(approval,pdfDate,pdfAt,html,source,async()=>response()),undefined);
 const htmlOnly:FinancialSourcesResult={version:'cashneuro-financial-sources/1',request:selection.request,
  sources:[{...source,publishedBankTerms:approvedPdfTerms(approval,pdfDate)}]};
 assert.equal(applyPublicBankScenario(selection,htmlOnly,pdfDate,[approval]).kind,'missing');
});

test('configured PDF source is fresh-only and has no HTML-rate fallback',async()=>{
 const {approval,html,source}=approvalFixture('cash_credit');let requests=0,extraHtml=0;
 const product={...source,publishedBankTerms:approvedPdfTerms(approval,pdfDate)};
 const transport:typeof fetch=async()=>{requests++;return new Response(new Uint8Array(syntheticPdf),{headers:{'content-type':'application/pdf'}});};
 const readHtml=async()=>{extraHtml++;throw Error('unexpected additional source');};
 const resolve=(exact:boolean,approvals:readonly ApprovedBankPdf[],markup=html)=>resolvePinnedBankPdf('vtb','cash_credit',pdfDate,pdfAt,markup,product,exact,readHtml,transport,approvals);
 assert.equal(await resolve(true,[]),undefined);
 const info=await resolve(false,[approval]);assert.ok(info);assert.equal(info.publishedBankTerms,undefined);
 const duplicate=await resolve(true,[approval,approval]);assert.ok(duplicate);assert.equal(duplicate.publishedBankTerms,undefined);
 const unlinked=await resolve(true,[approval],'<h1>Кредит наличными</h1>');assert.ok(unlinked);assert.equal(unlinked.publishedBankTerms,undefined);
 assert.equal(requests,0);
 const fresh=await resolve(true,[approval]);assert.ok(fresh?.bankPdfEvidence);assert.equal(fresh.url,approval.documentUrl);
 assert.equal(requests,1);assert.equal(extraHtml,0);
 assert.ok(product.publishedBankTerms.length); // original immutable observation
});

test('release approval draft rejects synthetic and stale inputs and never approves itself',()=>{
 const raw=pdfReviewCandidate();
 assert.throws(()=>prepareReviewedBankPdfDraft(raw,pdfDate,'2026-12-31'),/BANK_PDF_CANDIDATE_INVALID/);
 // A structural test of the claimed live report shape, NOT real evidence.
 const liveShape={...raw,provenance:'live_public_http'};
 const draft=prepareReviewedBankPdfDraft(liveShape,pdfDate,'2026-12-31');
 assert.equal(draft.ownerApproved,false);
 assert.equal(draft.sourceOriginVerified,false);
 assert.equal(draft.status,'BLOCKED_PENDING_INDEPENDENT_REVIEW');
 assert.equal(draft.candidate.documentSha256,raw.bodySha256);
 assert.equal(approvedPdfTerms(draft.candidate,pdfDate).length,1);
 assert.throws(()=>prepareReviewedBankPdfDraft({...liveShape,capturedAt:'2026-12-10T00:00:00Z'},pdfDate,'2026-12-31'),/BANK_PDF_CANDIDATE_INVALID/);
 assert.throws(()=>prepareReviewedBankPdfDraft(liveShape,pdfDate,'2027-02-01'),/BANK_PDF_CANDIDATE_INVALID/);
});
