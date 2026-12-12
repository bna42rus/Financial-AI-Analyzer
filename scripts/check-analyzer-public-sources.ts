/** Optional, read-only source preflight. It uses the production extractors
 * on public data. It never authenticates, sends user data or calls a model. */
import { readFinancialSources } from '../apps/api/src/financial-sources.ts';
import { bankOfferBanks, bankOfferProducts } from '../packages/analyzer/src/financial-sources.ts';
import type { FinancialSourceRequest } from '../packages/analyzer/src/financial-sources.ts';

if (process.argv.length !== 2) throw new Error('PUBLIC_SOURCE_PREFLIGHT_ARGUMENTS');
const now = new Date();
const date = now.toISOString().slice(0,10);
const requests: FinancialSourceRequest[] = [
  ...bankOfferProducts.map(product => ({kind:'bank_offers' as const, product, banks:[...bankOfferBanks]})),
  {kind:'key_rate'}, {kind:'currency', currency:'USD'},
];
const observations = [];
for (const request of requests) {
  const responses = new Map<string,number>();
  const fetcher: typeof fetch = async (url,input) => {
    const host = new URL(url.toString()).hostname;
    const response = await fetch(url,input);
    responses.set(host,response.status);
    return response;
  };
  try {
    const result = await readFinancialSources(request,date,fetcher,() => now,true);
    for (const source of result.sources) {
      const host = new URL(source.url).hostname;
      const bank = request.kind === 'bank_offers';
      const exactTariffs = source.publishedBankTerms?.length ?? 0;
      // The CBR extractors return only after validating their respective date and numeric values.
      const publicFactVerified = bank ? source.facts.some(fact => fact.label === 'Проверенный заголовок продукта') : Boolean(source.publishedDate);
      const needsExactTariffs = bank && request.product !== 'secondary_mortgage';
      observations.push({
        source:request.kind, host, ...(bank ? {product:request.product, exactTariffs} : {}),
        response:responses.get(host) ?? 'NO_RESPONSE', publicFactVerified,
        status:!publicFactVerified ? 'UNVERIFIED' : needsExactTariffs && !exactTariffs ? 'EXACT_TERMS_UNVERIFIED' : 'VERIFIED',
      });
    }
  } catch (error) {
    const code = error instanceof Error && /^FINANCIAL_SOURCE_[A-Z_]+$/u.test(error.message) ? error.message : 'PUBLIC_SOURCE_CHECK_FAILED';
    observations.push({source:request.kind, host:'www.cbr.ru', response:responses.get('www.cbr.ru') ?? 'NO_RESPONSE', status:'UNVERIFIED', code});
  }
}
const ready = observations.length === bankOfferBanks.length * bankOfferProducts.length + 2 && observations.every(source => source.status === 'VERIFIED');
console.log(JSON.stringify({version:'cashneuro-public-source-preflight/1', checkedAt:now.toISOString(), paidCalls:0, status:ready ? 'VERIFIED' : 'BLOCKED', observations},null,2));
if (!ready) process.exitCode = 2;
