export const bankOfferCoreProducts = ['deposit', 'cash_credit', 'secondary_mortgage'] as const;
export const bankOfferProducts = [...bankOfferCoreProducts, 'savings_account', 'credit_refinance', 'mortgage_refinance', 'family_mortgage', 'it_mortgage'] as const;
type Product = typeof bankOfferProducts[number];
type Page = {url: string; heading: RegExp; kind: 'product' | 'catalog'; depositHeading?: RegExp};
type Bank = {name: string; aliases: readonly string[]; site: string; pages: Partial<Record<Product, Page>>};

const deposits = /^(?:Вклады|Банковские вклады|Вклады для физических лиц)(?:\s|$)/iu;
const credits = /^(?:Потребительские кредиты|Кредиты наличными|Кредиты)(?:\s|$)/iu;
const mortgages = /^(?:Ипотека|Ипотечные программы)(?:\s|$)/iu;
const cash = /^(?:Кредит наличными|Потребительский кредит)(?:\s|$)/iu;
const secondary = /^Ипотека на (?:вторич(?:ное жиль[её]|ку)|готовое жиль[её])(?:\s|$)/iu;
const savings = /^(?:Накопительный (?:сч[её]т|Альфа[-–—]Сч[её]т|ВТБ\s*[-–—]?\s*Сч[её]т)|Альфа[-–—]Сч[её]т|ВТБ[-–—]Сч[её]т)(?:\s|$)/iu;
const creditRefinance = /^Рефинансирование (?:потребительских )?кредит(?:а|ов)(?:\s|$)/iu;
const mortgageRefinance = /^Рефинансирование ипотек[иу](?:\s|$)/iu;
const familyMortgage = /^Семейная ипотека(?:\s|$)/iu;
const itMortgage = /^(?:ИТ[-–— ]ипотека|IT[-–— ]ипотека|Ипотека для (?:ИТ|IT)[-–— ]специалистов)(?:\s|$)/iu;
const catalog = (url: string, heading: RegExp): Page => ({ url, heading, kind: 'catalog' });
const product = (url: string, heading: RegExp, depositHeading?: RegExp): Page =>
  ({ url, heading, kind: 'product', ...(depositHeading ? {depositHeading} : {}) });

export const bankOfferDirectory = {
  sber: {name:'Сбербанк', aliases:['сбер','сбере','сбера','сберу','сбером','сбербанк','сбербанке','сбербанка','сбербанку','сбербанком'], site:'https://www.sberbank.ru/', pages:{
    deposit:product('https://www.sberbank.ru/ru/person/contributions/deposits/vklad',/^СберВклад(?:\s|$)/iu,/^СберВклад\s+до\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s+годовых(?=\s|$)/iu),
    cash_credit:product('https://www.sberbank.ru/ru/person/credits/money/consumer_unsecured',cash),
    secondary_mortgage:product('https://www.sberbank.ru/ru/person/credits/home/buying_complete_house?id=199',secondary),
  }},
  vtb: {name:'ВТБ', aliases:['втб'], site:'https://www.vtb.ru/', pages:{
    deposit:product('https://www.vtb.ru/personal/vklady-i-scheta/vtb-vklad-r/',/^ВТБ[-–—]Вклад в рублях(?:\s|$)/iu,/^ВТБ[-–—]Вклад в рублях\s+до\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s+годовых(?=\s|$)/iu),
    cash_credit:product('https://www.vtb.ru/personal/kredit/nalichnymi/',cash),
    secondary_mortgage:product('https://www.vtb.ru/personal/ipoteka/vtorichnoe-zhile/',secondary),
    savings_account:product('https://www.vtb.ru/personal/vklady-i-scheta/vtb-schet/',savings),
    mortgage_refinance:product('https://www.vtb.ru/personal/ipoteka/refinansirovanie/',mortgageRefinance),
    credit_refinance:product('https://www.vtb.ru/personal/kredit/refinansirovanie/',creditRefinance),
    family_mortgage:product('https://www.vtb.ru/personal/ipoteka/dlya-semej-s-detmi/',familyMortgage),
    it_mortgage:product('https://www.vtb.ru/personal/ipoteka/it/',itMortgage),
  }},
  domrf: {name:'Банк ДОМ.РФ', aliases:['дом.рф','дом рф','банк дом.рф','банке дом.рф','банка дом.рф'], site:'https://domrfbank.ru/', pages:{
    deposit:catalog('https://domrfbank.ru/deposits/',deposits),
    cash_credit:product('https://domrfbank.ru/loans/credit/',cash),
    secondary_mortgage:product('https://domrfbank.ru/mortgage/programs/gotovoe-zhile/',secondary),
    savings_account:product('https://domrfbank.ru/deposits/savings-account/',savings),
    credit_refinance:product('https://domrfbank.ru/loans/refin/',creditRefinance),
    family_mortgage:product('https://domrfbank.ru/mortgage/programs/family-mortgage/',familyMortgage),
    it_mortgage:product('https://domrfbank.ru/mortgage/programs/mortgage-it/',itMortgage),
  }},
  tbank: {name:'Т-Банк', aliases:['т-банк','т-банке','т-банка','т-банку','т банк','т банке','тбанк','тбанке','тинькофф'], site:'https://www.tbank.ru/', pages:{
    deposit:product('https://www.tbank.ru/savings/deposit/',/^Т[-–—]Вклад(?:\s|$)|^Вклад(?:\s|$)/iu),
    cash_credit:product('https://www.tbank.ru/loans/cash-loan/',/^(?:Кредит наличными|Потребительский кредит|Оформите кредит наличными онлайн)(?:\s|$)/iu),
    secondary_mortgage:catalog('https://www.tbank.ru/loans/mortgage/',mortgages),
    savings_account:product('https://www.tbank.ru/savings/saving-account/',savings),
    credit_refinance:product('https://www.tbank.ru/loans/refinance/consumer-credit/',creditRefinance),
    mortgage_refinance:product('https://www.tbank.ru/mortgage/refinance/',mortgageRefinance),
  }},
  alfa: {name:'Альфа-Банк', aliases:['альфа-банк','альфа-банке','альфа-банка','альфа-банку','альфа банк','альфа банке','альфа банка'], site:'https://alfabank.ru/', pages:{
    deposit:product('https://alfabank.ru/make-money/deposits/alfa-vklad/',/^Альфа[-–—]Вклад(?:\s|$)/iu),
    cash_credit:product('https://alfabank.ru/get-money/credit/credit-cash/',cash),
    secondary_mortgage:product('https://alfabank.ru/get-money/mortgage/vtorichnoe-jilyo/',secondary),
    savings_account:product('https://alfabank.ru/make-money/savings-account/alfa/',savings),
    family_mortgage:product('https://alfabank.ru/get-money/mortgage/family/',familyMortgage),
    credit_refinance:product('https://alfabank.ru/get-money/credit/refinancing/',creditRefinance),
    mortgage_refinance:product('https://alfabank.ru/get-money/mortgage/refin/',mortgageRefinance),
    it_mortgage:product('https://alfabank.ru/get-money/mortgage/lgotnaya-ipoteka-dlya-it-specialistov/',itMortgage),
  }},
  gpb: {name:'Газпромбанк', aliases:['газпромбанк','газпромбанке','газпромбанка','газпромбанку','гпб'], site:'https://www.gazprombank.ru/', pages:{
    deposit:catalog('https://www.gazprombank.ru/personal/increase/deposits/',deposits),
    cash_credit:catalog('https://www.gazprombank.ru/personal/loans/',credits),
    secondary_mortgage:catalog('https://www.gazprombank.ru/personal/mortgage/',mortgages),
  }},
  sovcom: {name:'Совкомбанк', aliases:['совкомбанк','совкомбанке','совкомбанка','совкомбанку'], site:'https://sovcombank.ru/', pages:{
    deposit:catalog('https://sovcombank.ru/deposits',deposits),
    cash_credit:catalog('https://sovcombank.ru/credits',credits),
    secondary_mortgage:product('https://sovcombank.ru/ipoteka/vtorichnoe-zhile',secondary),
  }},
  rshb: {name:'Россельхозбанк', aliases:['россельхозбанк','россельхозбанке','россельхозбанка','россельхозбанку','рсхб'], site:'https://www.rshb.ru/', pages:{
    deposit:catalog('https://www.rshb.ru/natural/deposits/',deposits),
    cash_credit:catalog('https://www.rshb.ru/natural/loans/',credits),
    secondary_mortgage:catalog('https://www.rshb.ru/natural/mortgage/',mortgages),
  }},
  psb: {name:'ПСБ', aliases:['псб','промсвязьбанк','промсвязьбанке','промсвязьбанка'], site:'https://www.psbank.ru/', pages:{
    deposit:catalog('https://www.psbank.ru/personal/saving',deposits),
    cash_credit:catalog('https://www.psbank.ru/personal/loans',credits),
    secondary_mortgage:catalog('https://www.psbank.ru/personal/mortgage',mortgages),
    savings_account:product('https://www.psbank.ru/personal/savingsaccount',savings),
    family_mortgage:product('https://www.psbank.ru/personal/mortgage/familymortgage',familyMortgage),
  }},
  mkb: {name:'МКБ', aliases:['мкб','московский кредитный банк','московском кредитном банке','московского кредитного банка'], site:'https://mkb.ru/', pages:{
    deposit:catalog('https://mkb.ru/personal/deposits',deposits),
    cash_credit:catalog('https://mkb.ru/personal/credits',credits),
    secondary_mortgage:catalog('https://mkb.ru/personal/mortgage',mortgages),
  }},
  // The official loan page describes repayment of existing loans.
  raiff: {name:'Райффайзенбанк', aliases:['райффайзенбанк','райффайзенбанке','райффайзенбанка','райффайзенбанку','райффайзен'], site:'https://www.raiffeisen.ru/', pages:{}},
  bspb: {name:'Банк Санкт-Петербург', aliases:['банк санкт-петербург','банке санкт-петербург','банка санкт-петербург','банк «санкт-петербург»','бспб'], site:'https://www.bspb.ru/', pages:{
    deposit:catalog('https://www.bspb.ru/retail/deposits',deposits),
    cash_credit:catalog('https://www.bspb.ru/retail/credits',credits),
    secondary_mortgage:catalog('https://www.bspb.ru/retail/mortgage',mortgages),
    family_mortgage:product('https://www.bspb.ru/retail/mortgage/family',familyMortgage),
    savings_account:product('https://www.bspb.ru/retail/deposits/savings',/^(?:Накопительные счета|Накопительный сч[её]т)(?:\s|$)/iu),
  }},
  uralsib: {name:'Уралсиб', aliases:['уралсиб','уралсибе','уралсиба','уралсибу','банке уралсиб'], site:'https://www.uralsib.ru/', pages:{
    deposit:catalog('https://www.uralsib.ru/vklady/',deposits),
    cash_credit:catalog('https://www.uralsib.ru/kredity/',credits),
    secondary_mortgage:catalog('https://www.uralsib.ru/ipoteka/',mortgages),
  }},
  mts: {name:'МТС Банк', aliases:['мтс банк','мтс банке','мтс банка','мтс-банк','мтс-банке','мтс-банка'], site:'https://www.mtsbank.ru/', pages:{
    deposit:catalog('https://www.mtsbank.ru/chastnim-licam/vkladi/',deposits),
    cash_credit:catalog('https://www.mtsbank.ru/chastnim-licam/krediti/',credits),
    secondary_mortgage:catalog('https://www.mtsbank.ru/chastnim-licam/ipoteka/',mortgages),
  }},
} as const satisfies Record<string,Bank>;

export type BankOfferBank = keyof typeof bankOfferDirectory;
export const bankOfferBanks = Object.keys(bankOfferDirectory) as BankOfferBank[];
export const bankOfferAlias: ReadonlyMap<string,BankOfferBank> = new Map(
  bankOfferBanks.flatMap(bank => bankOfferDirectory[bank].aliases.map(alias => [alias,bank] as const)));
const bankPatterns = bankOfferBanks.map(bank => [bank, new RegExp(
  '(?<![\\p{L}\\p{N}])(?:'+bankOfferDirectory[bank].aliases.map(alias=>alias.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&')).join('|')+')(?![\\p{L}\\p{N}])','u')] as const);
export function namedOfferBanks(folded: string) {
  const text=folded.replace(/[‐‑–—]/gu,'-');
  return bankPatterns.filter(([,pattern])=>pattern.test(text)).map(([bank])=>bank);
}
export function bankOfferPage(bank: BankOfferBank, product: Product): Page|undefined {
  const descriptor: Bank = bankOfferDirectory[bank];
  return descriptor.pages[product];
}
/** Supplemental official tariff pages are not product pages and never
 * implicitly establish an individual rate. Exact HTTPS addresses only. */
export const bankTariffReferences=[
 {bank:'tbank',product:'cash_credit',url:'https://www.tbank.ru/loans/cash-loan/nopledge/tariffs/'},
 {bank:'tbank',product:'deposit',url:'https://www.tbank.ru/savings/deposit/tariffs/'},
] as const satisfies readonly {bank:BankOfferBank;product:Product;url:string}[];
export function bankTariffReference(bank:BankOfferBank,product:Product){
 return bankTariffReferences.find(r=>r.bank===bank&&r.product===product);
}
export const bankTariffUrls:ReadonlySet<string>=new Set(bankTariffReferences.map(r=>r.url));
export const bankOfferUrls: ReadonlySet<string> = new Set(
  bankOfferBanks.flatMap(bank => bankOfferProducts.flatMap(product => bankOfferPage(bank,product)?.url??[])));

/** Larger HTML shells observed on two T-Bank product pages. Exact URLs only;
 * the same decoded-byte budget is shared by transport, extractor and replay. */
export function bankPageByteLimit(url:string):number{
 return url===bankOfferPage('tbank','deposit')?.url||url===bankOfferPage('tbank','savings_account')?.url?4_000_000:2_000_000;
}
