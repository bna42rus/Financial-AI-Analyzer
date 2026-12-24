/** A title is evidence of a requested calculation only for a complete fresh
 * hypothetical table. The caller supplies its closed owner allowlist; this
 * helper neither guesses an owner from its values nor resolves an account.
 * All coordinates refer to the unchanged user text. */
type Span=Readonly<{start:number;end:number}>;
type Token=Span&Readonly<{kind:string;key:string}>;
export function declaredFinanceTableHeader(text:string,body:Span,lex:readonly Token[],eligible:(key:string)=>boolean){
 const hits=lex.filter(x=>x.kind==='operation'&&x.start===body.start&&x.end<body.end&&eligible(x.key)&&
  /^[ \t\u00a0\u202f]*:/u.test(text.slice(x.end,body.end)));
 if(!hits.length||hits.some(x=>x.key!==hits[0]!.key||x.end!==hits[0]!.end))return null;
 return hits[0]!;
}
/** Only the first assignment separator, not a string normalizer. The complete
 * left side must still match exactly one registered role and the complete
 * right side must still pass that role's scalar and source-unit proof. */
export function declaredFinanceFieldSeparator(text:string,span:Span){
 const field=text.slice(span.start,span.end);
 return field.search(/[:=]|(?<=\s)[—–](?=\s)/u);
}
