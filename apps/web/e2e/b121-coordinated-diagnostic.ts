/** Disposable compiled browser diagnostic; the ordinary app doesn't import it.
 * Store only the exact synthetic prompt for replay, never an answer. */
import type {TaskReply} from '../src/analyzer-task-reply';

const p=new URLSearchParams(location.hash.slice(1)),target=new URL(p.get('api')??'');
if(location.hostname!=='127.0.0.1'||location.protocol!=='http:'||target.hostname!==location.hostname||
   target.protocol!==location.protocol||target.origin!==p.get('api')||Number(target.port)<1024||target.origin===location.origin)
 throw Error('B121_TEST_ADDRESS_DENIED');
const ids=Object.fromEntries(['id','chatId','chatEpoch','generation'].map(k=>[k,p.get(k)]));
if(!Object.values(ids).every(x=>x&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(x)))throw Error('B121_TEST_SCOPE_DENIED');
const view=p.get('view');
if(view!==null&&view!=='category-comparison'&&view!=='category-growth'&&view!=='expense-operand-comparison')throw Error('SIGNED_TEST_VIEW_DENIED');
const comparison=view!==null,growth=view==='category-growth',operand=view==='expense-operand-comparison';
const key=(view??'synthetic-b121')+'/'+JSON.stringify(ids),form=document.querySelector('form')!,prompt=document.querySelector('textarea')!;
const article=document.querySelector('article')!,alert=document.querySelector<HTMLElement>('[role="alert"]')!;
if(comparison)article.setAttribute('aria-label','Подписанное сравнение');
function denied(code:number){article.hidden=true;alert.dataset.denial=String(code);alert.hidden=false;}
async function ask(text:string,replay:boolean){
 form.hidden=true;article.hidden=true;alert.hidden=true;
 try{
  const res=await fetch(target.origin+'/finance/analyzer-task',{method:'POST',credentials:'include',cache:'no-store',
   headers:{'content-type':'application/json'},body:JSON.stringify({...ids,globalRevision:0,text})});
  const v=await res.json() as TaskReply;
  if(!res.ok)return denied(res.status);
  const fields=v.result as {version?:unknown;status?:unknown;planDigest?:unknown;replayed?:unknown;historical?:unknown;understandingCalls?:unknown};
  if(v.id!==ids.id||v.answer?.generation!==ids.generation||typeof v.answer?.text!=='string'||
     (comparison?v.answer.mode!=='deterministic'||v.answer.notice!==undefined||
       !(growth?v.answer.text.startsWith('Категории с ростом чистых расходов по двум последним сверенным отчётам.\n'):
        operand?/^Чистые расходы по двум (?:счетам|категориям) за /u.test(v.answer.text):
        v.answer.text.startsWith('Чистые расходы по категориям по двум сверенным периодам.\n')):
      v.answer.mode!=='clarification'||v.answer.notice?.code!=='ANALYZER_LEDGER_OUTPUT_CHOICE_WITH_DEFINITION_REQUIRED')||
     !fields||fields.version!=='cashneuro-recognition-checkpoint/1'||fields.status!=='planless'||fields.planDigest!==null||
     fields.replayed!==replay||fields.historical!==false||fields.understandingCalls!==0||
     ['query','analysis','operationList','purchaseList','report','result','widget','calculation','proposal'].some(k=>Object.hasOwn(v.answer,k)))
    return denied(422);
  if(!replay){sessionStorage.setItem(key,text);p.set('mode','read');history.replaceState(null,'','#'+p.toString());}
  article.querySelector('h2')!.textContent=(replay?'Сохранённое ':'Новое ')+(comparison?'сравнение':'уточнение');
  article.querySelector('p')!.textContent=v.answer.text;article.hidden=false;
 }catch{denied(503);}
}
if(p.get('mode')==='read'){
 form.hidden=true;const original=sessionStorage.getItem(key);if(original)void ask(original,true);else denied(404);
}else form.addEventListener('submit',e=>{e.preventDefault();if(!form.hidden&&prompt.value.trim())void ask(prompt.value,false);});
