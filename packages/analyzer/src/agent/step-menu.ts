/** Public product inventory: no owners, IDs, available balances or capability
 * grants. An integration assertion compares this map with all actual registry effects. */
export const publicToolDirectory={calculator:'describe run',catalog:'describe',ledger:'query details select',analytics:'cashflow planbasis read',obligations:'window read',history:'list read inputs disclosed revise',scenario:'assume compare compose portion',sources:'reference search read',proposal:'prepare'} as const;
// Discovery is useful exactly until a schema is provided. Filter its actual
// input enum, not only its catalogue description. All other capabilities and
// their server authorization are unchanged. Never expand a ledger scope.
type Entry={tool:string;schema:unknown;kind?:string};
export function methodQuestion(s:string){
 const t=s.toLowerCase().replace(/ё/gu,'е');
 // A conservative hint for explicit method questions. Mixed/personal or
 // quantitative requests retain calculator discovery, including follow-ups.
 return /(?:как (?:правильно )?(?:сравн(?:ить|ивать)|отличить|сопоставить)|(?:объясни|поясни)(?:те)? (?:сам )?(?:принцип|разниц)|в чем (?:смысл|разница)|что (?:такое|значит|означает))/u.test(t)&&!/(?:\d|посчита|рассчита|вычисл|сколько|на сколько|на мо[еиё]|в мо[еиё]|по мо[еиё]|мои|моим|моей|какой (?:выгоднее|выбрать)|что (?:выгоднее|выбрать)|(?:и|затем) (?:сравни|покажи|найди)|рубл|тысяч|миллион)/u.test(t);
}
export function discoveryMenu(entries:readonly Entry[],methodOnly:boolean):Entry[]{
 const present=(t:string,k?:string)=>entries.some(e=>e.tool===t&&e.kind===k);
 return entries.flatMap(e=>{
  if(methodOnly&&(e.tool==='calculator.run'||e.tool==='calculator.describe'))return [];
  if(e.tool!=='calculator.describe'&&e.tool!=='catalog.describe')return [e];
  if(e.tool==='catalog.describe'&&Array.isArray((e.schema as {anyOf?:unknown[]}).anyOf)){
   // All offered non-calculator schemas are already in this wire. Calculator
   // discovery has its dedicated, capability-bound command; don't offer
   // a second alias for the same operation. Legacy clients retain its registry.
   return [];
  }
  const s=e.schema as {properties?:Record<string,{enum?:string[]}>},key=e.tool==='calculator.describe'?'kind':'id',values=s.properties?.[key]?.enum;
  if(!Array.isArray(values))return [e]; // legacy narrow schemas
  const allowed=values.filter(v=>key==='kind'?!present('calculator.run',v):v!=='calculator.run'&&!present(v));
  return allowed.length?[{...e,schema:{...s,properties:{...s.properties,[key]:{...s.properties![key],enum:allowed}}}}]:[];
 });
}
