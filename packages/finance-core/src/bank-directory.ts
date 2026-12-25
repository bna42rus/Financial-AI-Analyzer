/** Public institution labels only. Payment parties, operation descriptions, filenames and
 * arbitrary model output are never sources of issuer identity. A name match is not attestation. */
export const legacyBankIds=['tbank','ozon','sber','other'] as const;
export type KnownAdapterBank='tbank'|'ozon'|'sber';
export type NamedBank=`named:${string}`;
export type ImportBank=typeof legacyBankIds[number]|NamedBank;
const fold=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/ё/gu,'е').replace(/[‐‑‒–—]/gu,'-').replace(/\s+/gu,' ').trim();
const forms=[
 ['tbank','Т-Банк','тбанк','т банк','тинькофф','t-bank','tbank','ао т-банк'],
 ['sber','Сбербанк','сбер','sberbank','sber','пао сбербанк'],
 ['ozon','Ozon Банк','ozon','озон банк','озон','ozon-bank','ооо озон банк','озон-банк','ozonбанк','озонбанк'],
 ['named:втб','ВТБ','vtb','банк втб','банк втб (пао)','пао банк втб'],
 ['named:альфа-банк','Альфа-Банк','альфабанк','альфа банк','alfa-bank','alfa bank','alfabank','alfa','ао альфа-банк'],
 ['named:райффайзенбанк','Райффайзенбанк','райффайзен','raiffeisenbank','raiffeisen'],
] as const;
export const bankLabels:Record<string,string>=Object.freeze(Object.fromEntries([...forms.map(r=>[r[0],r[1]]),['other','Банк не определён']]));
const lookup=new Map<string,ImportBank>();
for(const [id,label,...aliases] of forms)for(const value of [label,...aliases])lookup.set(fold(value),id);
const placeholder=/^(?:другой(?: банк)?|прочий(?: банк)?|неизвестный(?: банк)?|банк не определен|банк|other|unknown|bank|null|undefined|unidentified)$/u;
const publicName=(s:string)=>s.length>=2&&s.length<=54&&/^[a-zа-я][a-zа-я0-9]*(?:[ -][a-zа-я0-9]+)*$/u.test(s)&&!/[0-9]{4}|(?:^|[ -])(?:счет|карт[аы]|номер|телефон|пароль|password|token|account|card|инн|снилс|паспорт)(?:$|[ -])/u.test(s)&&(s.match(/[0-9]/gu)?.length??0)<=3&&!placeholder.test(s);
export function declaredBank(input:unknown):ImportBank|null{
 if(typeof input!=='string'||input.length>110||/[\p{Cc}\p{Cf}]/u.test(input))return null;
 let n=fold(input);
 const legal=/^(пао|ао|ооо|акб)\s+(?:«([^«»]+)»|"([^"]+)")$/u.exec(n);
 if(legal)n=legal[1]+' '+(legal[2]??legal[3]);
 // Legal prefixes remain part of a custom issuer's identity; shorthand is only
 // compared among the owner's existing banks, never used to merge two issuers.
 return lookup.get(n)??(publicName(n)?`named:${n}`:null);
}
export function namedBank(id:unknown):id is NamedBank{return typeof id==='string'&&id.startsWith('named:')&&publicName(id.slice(6))&&declaredBank(id.slice(6))===id;}
export function validImportBank(id:unknown):id is ImportBank{return legacyBankIds.some(k=>k===id)||namedBank(id);}
export function bankLabel(id:string):string{return Object.hasOwn(bankLabels,id)?bankLabels[id]!:namedBank(id)?id[6]!.toUpperCase()+id.slice(7):id;}
function aliases(s:string){
 const n=fold(s),out=[n];
 if(n==='сбер')out.push('сбера','сберу','сбере','сбером');
 if(/банк$/u.test(n))for(const [ending,hard,soft] of [['а','ого','его'],['у','ому','ему'],['е','ом','ем'],['ом','ым','им']] as const){
  out.push(n+ending,n.split(' ').map(w=>w.replace(/(?:ый|ой)$/u,hard).replace(/ий$/u,soft)).join(' ')+ending);
 }
 return out;
}
/** Consult these aliases only against a candidate actually present in the caller's
 * owner-scoped account directory. Exact multiple candidates still require a human choice. */
export function ownerBankAliases(id:string):string[]{
 if(id==='other')return [];
 const row=forms.find(([key,...names])=>key===id||names.some(n=>fold(n)===fold(id)));
 const label=bankLabel(id),short=label.replace(/^(?:пао|ао|ооо|акб)\s+/iu,'');
 const terms=row?[row[1],...row.slice(2),...(namedBank(id)?[]:[id])]:[label,...(short!==label&&publicName(fold(short))?[short]:[])];
 return [...new Set(terms.flatMap(aliases))];
}
/** Only the historical three closed literal IDs are allowed outside owner-scoped
 * resolution. An invented or foreign bank must never silently become an empty query. */
export function legacyBankLiteral(text:string):KnownAdapterBank|null{
 for(const id of ['tbank','sber','ozon'] as const)if(ownerBankAliases(id).includes(fold(text)))return id;return null;
}

/** Full exact unique owner-scoped resolution (including oblique public labels). */
export function ownerBankLiteral(text:string,ids:readonly string[],legacyIfAbsent=false):string|null{
 const target=fold(text),hits=ids.filter(id=>ownerBankAliases(id).includes(target));return hits.length===1?hits[0]!:hits.length===0&&legacyIfAbsent?legacyBankLiteral(text):null;
}
