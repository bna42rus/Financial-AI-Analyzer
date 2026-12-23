/** Cheap untrusted marker only. Every marked data row must still pass the
 * C10 source grant and original authenticated receipt checks. */
import type {NextRecognitionStaged} from './analyzer-next-store.ts';
export const marketProfileRuntimes=new WeakSet<object>();
export const marketPrefix='Учебный снимок официального источника на ';
export function isRecognitionMarketStage(s:NextRecognitionStaged,text:string){
 return (typeof text==='string'&&text.startsWith(marketPrefix))||s.outcomes.some(o=>o.nodes?.some(n=>typeof n.id==='string'&&/^m_[a-zA-Z0-9_-]{43}$/u.test(n.id)&&
  ((n.subject==='market_rate'&&(n.operation==='market_reference'||n.operation==='key_rate'))||
   (n.subject==='currency'&&n.operation==='currency')||(n.subject==='financial_concept'&&n.operation==='official_guidance'))));
}
