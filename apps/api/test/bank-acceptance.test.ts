import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,readFile,rm,writeFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {collectBankMatrix,bankMatrixSummary,replayBankReview} from '../../../scripts/analyzer-bank-acceptance.ts';
import {bankOfferPage,bankOfferBanks,bankOfferProducts} from '../../../packages/analyzer/src/bank-offer-directory.ts';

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
  await writeFile(join(dir,'tbank--deposit.bin'),html+'changed');
  await assert.rejects(replayBankReview(dir,review,revision));
 }finally{await rm(dir,{recursive:true,force:true});}
});
