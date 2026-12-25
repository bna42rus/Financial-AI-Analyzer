/** Resolve authenticated selection targets independently of routing and state. */
import {foldSource,sourceNameIndex} from './source-literals.ts';
import {literalReadFilter} from './read-filters.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {recognizeCatalogEvidence,canonicalCatalogName} from '../../../finance-core/src/catalog-evidence.ts';
import type {Environment} from './tasks.ts';

type ScopeClause={categoryId:string;bankId?:string};
export type Period={from?:string;through?:string};
type DirectRequest=
 |{mode:'expense_union';groups:ScopeClause[];excludedIds:string[];excludeDelivery:boolean;grouping?:'merchant'}
 |{mode:'merchant_profile';profile:string}
 |{mode:'counterparty_transfer';counterpartyId:string;direction:'in'|'out'}
 |{mode:'disabled_account';accountId:string}
 |{mode:'latest_communication';categoryId:string}
 |{mode:'approximate_purchase';amountFrom?:string;amountThrough?:string}
;
export type DirectScopedRead={kind:'scoped_selection';period:Period}&DirectRequest;
export const directScopedModes=['expense_union','merchant_profile','counterparty_transfer','disabled_account','latest_communication','approximate_purchase'] as const;
export type ParsedDirectScopedRead=
 |{mode:'expense_union';groups:{category:string;bank?:string}[];exclude?:string;excludeDelivery:boolean;period?:string}
 |{mode:'merchant_profile';merchant:string;period?:string}
 |{mode:'counterparty_transfer';party:string;direction:'in'|'out';period?:string}
 |{mode:'disabled_account';account:string;period?:string}
 |{mode:'latest_communication';period?:string}
 |{mode:'approximate_purchase';range?:[string,string];period?:string}
;

export function resolveDirectScopedRead(parsed:ParsedDirectScopedRead,env:Environment,period:Period):DirectScopedRead{
 const category=(label:string,implicit=false)=>resolveOwnedCategory(label,env,implicit);
 const base={kind:'scoped_selection' as const,period};
 if(parsed.mode==='expense_union'){
  const groups=parsed.groups.map(g=>{
   const categoryId=category(g.category),bankId=g.bank?literalReadFilter('bank',g.bank,env.ownedBankIds)?.bankId:undefined;
   if(g.bank&&!bankId)throw new TypeError('TASK_ENTITY_MISSING');
   return {categoryId,...(bankId?{bankId}:{})};
  });
  const excludedIds=parsed.exclude?[category(parsed.exclude)]:[];
  if(parsed.excludeDelivery){
   // The canonical category labels come from the approved category tree.
   // Preserve the actual owner's IDs; ambiguous duplicates require selection.
   for(const label of ['доставка продуктов','доставка готовой еды']){
    const matches=env.catalog.categories.filter(c=>foldSource(c.name)===label&&['expense','both'].includes(c.role));
    if(matches.length>1)throw new TypeError('TASK_ENTITY_AMBIGUOUS');
    if(matches[0])excludedIds.push(matches[0].id);
   }
  }
  return {...base,mode:parsed.mode,groups,excludedIds,excludeDelivery:parsed.excludeDelivery};
 }
 if(parsed.mode==='merchant_profile'){
  const e=recognizeCatalogEvidence({merchantText:parsed.merchant,description:''});
  if(e.status!=='recognized'||e.provisional)throw new TypeError('TASK_ENTITY_MISSING');
  return {...base,mode:parsed.mode,profile:canonicalCatalogName(e.entry.name)};
 }
 if(parsed.mode==='counterparty_transfer'){
  const names=env.catalog.counterparties.map(c=>c.name);
  // An employer is an actual named counterparty, not a guessed source of income.
  const label=parsed.party==='работодателя'?'работодатель':parsed.party;
  const candidates=names.flatMap((n,i)=>foldSource(n)===foldSource(label)?[i]:[]);
  const i=candidates.length===1?candidates[0]!:sourceNameIndex('counterparties',parsed.party,env.question,names);
  return {...base,mode:parsed.mode,counterpartyId:env.catalog.counterparties[i]!.id,direction:parsed.direction};
 }
 if(parsed.mode==='disabled_account'){
  const a=env.catalog.accounts[sourceNameIndex('accounts',parsed.account,env.question,env.catalog.accounts.map(x=>x.name))]!;
  return {...base,mode:parsed.mode,accountId:a.id};
 }
 if(parsed.mode==='latest_communication')return {...base,mode:parsed.mode,categoryId:category('Связь и интернет',true)};
 if(!parsed.range)return {...base,mode:parsed.mode};
 const amountFrom=calculatorRublesMinor(parsed.range[0].replace(/\s/gu,'')),amountThrough=calculatorRublesMinor(parsed.range[1].replace(/\s/gu,''));
 if(BigInt(amountFrom)>BigInt(amountThrough))throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
 return {...base,mode:parsed.mode,amountFrom,amountThrough};
}

export function resolveOwnedCategory(label:string,env:Environment,implicit=false){
  const categories=env.catalog.categories;
  const names=label.includes('/')?categories.map(c=>c.parentId?(categories.find(p=>p.id===c.parentId)?.name??'')+' / '+c.name:c.name):categories.map(c=>c.name);
  const index=implicit?names.map(foldSource).flatMap((n,i)=>n===foldSource(label)?[i]:[]):[sourceNameIndex('categories',label,env.question,names)];
  if(index.length!==1)throw new TypeError(index.length?'TASK_ENTITY_AMBIGUOUS':'TASK_ENTITY_MISSING');
  const c=categories[index[0]!]!;
  if(!['expense','both'].includes(c.role)||('hidden'in c&&c.hidden===true))throw new TypeError('TASK_ENTITY_MISSING');
  return c.id;
}
