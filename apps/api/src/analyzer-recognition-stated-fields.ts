/** Physical offsets in an explicit fielded hypothetical request. The delimiter has no implicit financial meaning. */
export type S=Readonly<{start:number;end:number}>;
export const trim=(t:string,a:number,b:number):S=>{while(a<b&&/\s/u.test(t[a]!))a++;while(a<b&&/\s/u.test(t[b-1]!))b--;return {start:a,end:b};};
export const fold=(s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
export function split(t:string,s:S,d:string,max:number):S[]|null{
 const a:S[]=[];let start=s.start;for(let i=start;i<s.end;i++)if(t[i]===d){if(a.length+1>=max)return null;a.push(trim(t,start,i));start=i+1;}
 a.push(trim(t,start,s.end));return a.every(x=>x.end>x.start)?a:null;
}
export function pair(t:string,span:S){const c=t.indexOf(':',span.start);if(c<=span.start||c>=span.end)return null;
 const label=trim(t,span.start,c),value=trim(t,c+1,span.end);return value.end>value.start?{label,value}:null;
}
