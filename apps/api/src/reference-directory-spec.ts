// Fixed public publishers only. An alternate route is not an independent publisher.
import {familyRuleReserve,nisReserve} from '../../../packages/analyzer/src/next/goal-mortgage.ts';
import type {FinancialSourceRequest} from '../../../packages/analyzer/src/financial-sources.ts';
export const dom='https://xn--h1alcedd.xn--d1aqf.xn--p1ai',explainer='https://xn--90aivcdt6dxbc.xn--p1ai';
import {repaymentRule} from './reference-rule.ts';
const cbr='https://www.cbr.ru';
export const periodIndex=cbr+'/statistics/bank_sector/int_rat/';
const military='https://rosvoenipoteka.ru/kontakti_new/tipovie_voprosi_otveti/priobretenie_kvartiri/?fullsite=1';
const militaryReserve=explainer+'/articles/military_service/sluzhba_po_kontraktu/obespechenie_zhilem/chto_takoe_nakopitelno_ipotechnaya_sistema_voennaya_ipoteka_/';
export const nis='https://rosvoenipoteka.ru/rp/lichnaya_informaciya/ejegodnie_vznosi';
// Scope: federal new contracts, not individual offers or regional successor programs.
export const itFiscalBulletin='https://xn--80apaohbc3aw9e.xn--p1ai/article/federalnaya-it-ipoteka-zavershitsya-v-2027-godu/';
export const itFederalWindow={published:'2026-12-16',through:'2026-12-31'} as const;
export const programs={
 mortgage_it:{title:'ИТ-ипотека',primary:'https://xn--d1aqf.xn--p1ai/mortgage/it-mortgage/',reserve:dom+'/instructions/usloviya-programmy-lgotnoy-ipoteki-dlya-it-spetsialistov/',marker:/(?:ИТ|IT)[ -]ипотек|ипотек.{0,28}(?:ИТ|IT)[ -]специалист/iu},
 mortgage_rural:{title:'Сельская ипотека',primary:'https://xn--j1amde.xn--p1ai/home/mortgage/',reserve:dom+'/instructions/selskaya-ipoteka/',marker:/сельск.{0,10}ипотек/iu},
 mortgage_military:{title:'Военная ипотека',primary:military,reserve:militaryReserve,marker:/накопительно[ -]ипотечн|целев.{0,15}жилищн.{0,15}за[йеё]м/iu},
 mortgage_military_family:{title:'Семейная военная ипотека',primary:military,reserve:militaryReserve,marker:/накопительно[ -]ипотечн|целев.{0,15}жилищн.{0,15}за[йеё]м/iu},
 mortgage_far_east_arctic:{title:'Дальневосточная и арктическая ипотека',primary:'https://xn--2030-43dmm7ajlhyqa8bq7n.xn--p1ai/support-measures/programma-dalnevostocnaia-i-arkticeskaia-ipoteka',reserve:dom+'/services/check-city-for-dva-mortgage/',marker:/дальневосточн.{0,45}ипотек/iu}
} as const;
export type Program=keyof typeof programs;
export const official={
 tax_deposits:['Налогообложение вкладов','https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/'],
 tax_deductions:['Налоговые вычеты','https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/nalog_vichet/'],
 deposit_insurance:['Страхование вкладов','https://www.asv.org.ru/insurance/'],
 credit_insurance:['Страхование кредитов',cbr+'/insurance/'],
 investment_risks:['Защита инвесторов',cbr+'/protection_rights/']
} as const;
export const guidanceReserves={
 tax_deposits:'https://www.nalog.gov.ru/rn69/ifns/imns69_07/info/16652781/',
 tax_deductions:'https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/',
 deposit_insurance:'https://www.cbr.ru/faq/bank_s/',
 credit_insurance:'https://fincult.info/article/strakhovki-pri-poluchenii-kreditov-pokupat-ili-otkazyvatsya/',
 investment_risks:'https://www.cbr.ru/securities_market/faq/'
} as const;
export type SourceSpec={id:string;title:string;request:FinancialSourceRequest;primary:string;reserve?:string;independent?:string;numericThrough?:string;wanted:'values'|'guidance';maxAgeDays:number};
const market=(id:Extract<FinancialSourceRequest,{kind:'market_reference'}>['product'],title:string,primary:string,reserve?:string,wanted:SourceSpec['wanted']='values'):SourceSpec=>({id,title,request:{kind:'market_reference',product:id},primary,reserve,wanted,maxAgeDays:7});
export const directory:SourceSpec[]=[
 {id:'key_rate',title:'Ключевая ставка',request:{kind:'key_rate'},primary:cbr+'/DailyInfoWebServ/DailyInfo.asmx',reserve:cbr+'/hd_base/KeyRate/',wanted:'values',maxAgeDays:1},
 {id:'currency',title:'Курсы валют',request:{kind:'currency',currency:'USD'},primary:cbr+'/scripts/XML_daily.asp',reserve:cbr+'/currency_base/daily/',wanted:'values',maxAgeDays:1},
 market('deposit','Средние ставки по вкладам',periodIndex,periodIndex+'{MMYY}/'),market('retail_credit','Средние ставки по розничным кредитам',periodIndex,periodIndex+'{MMYY}/'),market('mortgage_market','Средняя ставка по рыночной ипотеке',periodIndex,periodIndex+'{MMYY}/'),
 market('mortgage_family','Семейная ипотека',explainer+'/articles/news/v-programmu-semeynaya-ipoteka-vneseny-izmeneniya/',familyRuleReserve),
 market('nis_contribution','Ежегодный взнос НИС',nis,nisReserve),
 ...Object.entries(programs).map(([id,p])=>({...market(id as Program,p.title,p.primary,p.reserve,['mortgage_it','mortgage_rural'].includes(id)?'values':'guidance'),...(id==='mortgage_it'?{independent:itFiscalBulletin,numericThrough:itFederalWindow.through}:{})})),
 {id:repaymentRule.topic,title:repaymentRule.title,request:{kind:'official_guidance',topic:repaymentRule.topic},primary:repaymentRule.url,maxAgeDays:7,wanted:'guidance'},
 ...Object.entries(official).map(([topic,[title,primary]]):SourceSpec=>({id:topic,title,primary,reserve:guidanceReserves[topic as keyof typeof guidanceReserves],request:{kind:'official_guidance',topic:topic as keyof typeof official},wanted:'guidance',maxAgeDays:7}))
];
export const approvedReferencePages=new Set<string>([repaymentRule.url,itFiscalBulletin,familyRuleReserve,...Object.values(guidanceReserves),...Object.values(programs).flatMap(p=>[p.primary,p.reserve])]);
