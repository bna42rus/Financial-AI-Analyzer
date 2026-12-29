/** Closed client-side export projection. Unknown properties are never displayed
 * or written to a diagnostic file, even if a future API sends extra data. */
export const diagnosticStatuses:Record<string,string>={completed:'Выполнен',explanation:'Объяснение',recorded_view:'Записан просмотр',waiting:'Нужны данные',failed:'Ошибка',ambiguous:'Уточнение',unrelated:'Вне финансов',unsupported:'Недоступная задача',pending:'В обработке',cancelled:'Отменён',discarded:'Результат отменён',unknown:'Статус неизвестен'};
export const diagnosticRoutes:Record<string,string>={server:'Сервер без модели',primary:'Основная модель',strong_direct:'Сильная модель',strong_escalated:'Переключение на сильную модель',unknown:'Маршрут не подтверждён'};
export const diagnosticCauses:Record<string,string>={invalid_wire:'Некорректный формат',missing_evidence:'Не хватает подтверждения',confirmed_truncation:'Ответ модели обрезан',semantic_contradiction:'Противоречие условиям',review_invalid:'Некорректная проверка',review_reject:'Проверка отклонила ответ',invalid_interpretation:'Ошибка разбора запроса',invalid_review:'Ошибка проверки',delivery_unknown:'Доставка не подтверждена',provider_failure:'Ошибка провайдера'};
const codes=new Set(['MEANING_UNCLEAR','FINANCE_ONLY','PROVIDER_REPLY_INVALID','INTENT_PROTOTYPE_INVALID','TASK_EVIDENCE_MISSING','TASK_COMPARISON_SCOPE_MISMATCH','SEMANTIC_REVIEW_FAILED','SEMANTIC_REVIEW_REJECTED','ASSISTANT_MODEL_UNAVAILABLE','ASSISTANT_MODEL_ERROR','ASSISTANT_TURN_DEADLINE','ASSISTANT_DELIVERY_UNKNOWN','ASSISTANT_RECONCILIATION_REQUIRED','ASSISTANT_COST_RESERVED','AI_USER_COST_EXHAUSTED','AI_PROJECT_COST_EXHAUSTED','ASSISTANT_DISPATCH_BUSY','AI_COST_RECONCILIATION_REQUIRED','AI_STATE_CHANGED','AI_CONTEXT_CHANGED','AI_REQUEST_CHANGED','AI_REQUEST_CANCELLED','AI_QUOTA_PERIOD_CHANGED','ASSISTANT_PROVIDER_CHANGED','ASSISTANT_MODEL_CHANGED','ASSISTANT_RESPONSE_INVALID','ASSISTANT_JOURNAL_INVALID','ASSISTANT_CALL_LIMIT','TASK_RESULT_STALE','TASK_COMPOSITION_CONTEXT_CHANGED','OTHER']);
const models=new Set(['openai/gpt-oss-120b','deepseek-ai/DeepSeek-V4.1-Flash-1214','deepseek-ai/DeepSeek-V4-Pro','other']);
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('INVALID_DIAGNOSTICS');return v as Record<string,unknown>};
const count=(v:unknown):number=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0)throw Error('INVALID_DIAGNOSTICS');return v};
const atoms=(v:unknown):string=>{if(typeof v!=='string'||!/^(0|[1-9]\d{0,39})$/.test(v))throw Error('INVALID_DIAGNOSTICS');return v};
const date=(v:unknown):string=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T[0-9:.+-]+Z?$/.test(v)||!Number.isFinite(Date.parse(v)))throw Error('INVALID_DIAGNOSTICS');return v};
const bool=(v:unknown):boolean=>{if(typeof v!=='boolean')throw Error('INVALID_DIAGNOSTICS');return v};
const duration=(v:unknown)=>v===null?null:count(v);
const known=(v:unknown,labels:Record<string,string>,fallback:string)=>typeof v==='string'&&Object.hasOwn(labels,v)?v:fallback;
export function parseAnalyzerDiagnostics(input:unknown){
 try{
  const v=object(input);if(v.version!=='cashneuro-analyzer-diagnostics/1'||!Array.isArray(v.records)||v.records.length>250)return null;
  const s=object(v.summary);
  const summary={requests:count(s.requests),errors:count(s.errors),completed:count(s.completed),limited:count(s.limited),calls:count(s.calls),unknown:count(s.unknown),paid_atoms:atoms(s.paid_atoms),held_atoms:atoms(s.held_atoms),timing_samples:count(s.timing_samples),avg_server_ms:duration(s.avg_server_ms),
   ...(s.pending!==undefined?{pending:count(s.pending)}:{}),...(s.dispatching!==undefined?{dispatching:count(s.dispatching)}:{}),
   ...(s.cancelled!==undefined?{cancelled:count(s.cancelled)}:{}),...(s.unrelated!==undefined?{unrelated:count(s.unrelated)}:{}),...(s.recovered!==undefined?{recovered:count(s.recovered)}:{}),
   ...(s.p50_server_ms!==undefined?{p50_server_ms:duration(s.p50_server_ms)}:{}),...(s.p95_server_ms!==undefined?{p95_server_ms:duration(s.p95_server_ms)}:{})};
  const records=v.records.map(raw=>{
   const r=object(raw);if(!Array.isArray(r.models)||r.models.length>3)throw Error('INVALID_DIAGNOSTICS');
   const recorded=r.status==='recorded_view'&&r.route===null&&r.cause===null&&r.code===null&&r.server_ms===null&&
    r.calls===0&&r.unknown===0&&r.paid_atoms==='0'&&r.held_atoms==='0'&&!r.models.length&&(r.dispatching===undefined||r.dispatching===0);
   return {bucket:date(r.bucket),status:r.status==='recorded_view'&&!recorded?'unknown':known(r.status,diagnosticStatuses,'unknown'),route:r.route===null?null:known(r.route,diagnosticRoutes,'unknown'),
    cause:r.cause===null?null:known(r.cause,diagnosticCauses,'provider_failure'),code:r.code===null?null:typeof r.code==='string'&&codes.has(r.code)?r.code:'OTHER',
    server_ms:duration(r.server_ms),calls:count(r.calls),unknown:count(r.unknown),paid_atoms:atoms(r.paid_atoms),held_atoms:atoms(r.held_atoms),
    models:[...new Set(r.models.map(m=>typeof m==='string'&&models.has(m)?m:'other'))],
    ...(r.release!==undefined?{release:typeof r.release==='string'&&/^[a-f0-9]{64}$/.test(r.release)?r.release:null}:{}),
    ...(r.dispatching!==undefined?{dispatching:count(r.dispatching)}:{})};
  });
  const routes=v.routeCounts===undefined?undefined:object(v.routeCounts);
  const routeCounts=routes?Object.fromEntries(Object.keys(diagnosticRoutes).filter(k=>Object.hasOwn(routes,k)).map(k=>[k,count(routes[k])])):undefined;
  let monetary;
  if(v.monetary!==undefined){const m=object(v.monetary);monetary={calls:count(m.calls),paid_atoms:atoms(m.paid_atoms),held_atoms:atoms(m.held_atoms),detached_calls:count(m.detached_calls),detached_paid_atoms:atoms(m.detached_paid_atoms),detached_held_atoms:atoms(m.detached_held_atoms),outstanding_unknown:count(m.outstanding_unknown),outstanding_active:count(m.outstanding_active),outstanding_held_atoms:atoms(m.outstanding_held_atoms)};}
  return {version:v.version,generatedAt:date(v.generatedAt),sampleLimited:bool(v.sampleLimited),omitted:count(v.omitted),summary,records,
   ...(v.from!==undefined?{from:date(v.from)}:{}),...(v.through!==undefined?{through:date(v.through)}:{}),...(v.errorsOnly!==undefined?{errorsOnly:bool(v.errorsOnly)}:{}),
   ...(v.financialAgent?{financialAgent:(()=>{const a=object(v.financialAgent);return {runs:count(a.runs),complete:count(a.complete),partial:count(a.partial),clarify:count(a.clarify),unavailable:count(a.unavailable),finishedTools:count(a.finishedTools),sourceProblems:count(a.sourceProblems),truncated:bool(a.truncated)};})()}:{}),
   ...(routeCounts?{routeCounts}:{}),...(monetary?{monetary}:{})};
 }catch{return null;}
}
