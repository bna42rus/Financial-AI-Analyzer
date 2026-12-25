import {bankLabel} from '../../../packages/finance-core/src/bank-directory';
import {FilteredEmpty} from './FilteredEmpty';
import {reviewStatus} from '../../../packages/finance-core/src/review';
import {OperationRule} from './OperationRule';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {KeyboardEvent,CSSProperties,ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {defaultOperationsView,searchExpressionError} from '../../../packages/finance-core/src/operations';
import type {OperationsFilter} from '../../../packages/finance-core/src/operations';
import type {FinanceState} from './finance-client';
import {displayBankDate,displayRole,kindNames,reviewStatusNames} from './finance-client';
import {formatMoney} from './demo/overview';
import {api,ApiError} from './server-client';
import {rangeSelection} from './bulk-edit';
import {OperationDialog} from './OperationDialog';
import {OperationChoice} from './OperationChoice';
import {advancedOperationFilters,invalidAdvancedFilter,OperationsFilters} from './OperationsFilters';
import {columnNames,sourceNames} from './operations-client';
import type {OperationRow,OperationsPage,OperationsQuery,OperationsView,Column} from './operations-client';
import type {CommandState,WorkspaceCommand} from './workspace-command';
import common from './App.module.css';
import workspace from './Workspace.module.css';
import styles from './OperationsTable.module.css';
import overviewStyles from './Overview.module.css';
import {validDateRange} from './DateInput';
import {OverviewDialog} from './OverviewDialogs';
import {useOperationsViews} from './useOperationsViews';
import {OperationListSettings,OperationTableHeader,operationColumnWidth,operationPageSize} from './OperationListSettings';
import {maskedOperationText} from './operation-display';

export function ServerOperations({visible=true,state,filter={},navigationFilter,overviewContext,onClearNavigationFilters,rememberedFilter,onRememberFilters,disabled,timezone,command,commandState,onOpen,onImport,onDelete,onHistory,onAccessError,headerActions,filtersControl,onNavigationGuard,scoped=false}:{visible?:boolean;scoped?:boolean;headerActions?:HTMLElement|null;filtersControl?:ReactNode;onNavigationGuard?:(guard:((action:()=>void)=>boolean)|null)=>void;state:FinanceState;filter?:OperationsFilter;navigationFilter?:OperationsFilter;overviewContext?:boolean;onClearNavigationFilters?:(keys:(keyof OperationsFilter)[])=>void;rememberedFilter?:OperationsFilter;onRememberFilters?:(v:OperationsFilter)=>void;disabled:boolean;timezone:string;command:WorkspaceCommand|null;commandState:CommandState;onOpen:(id:string)=>void;onImport:()=>void;onDelete:(ids:string[])=>void;onHistory:(id:string)=>void;onAccessError:(e:unknown)=>boolean}){
 const [loadedQueryKey,setLoadedQueryKey]=useState('');
 const [reload,setReload]=useState(0),[pageRequest,setPageRequest]=useState<{key:string;number:number}|null>(null);
 const [config,setConfig]=useState<OperationsView>(()=>({...defaultOperationsView(),filter:rememberedFilter??{}})),[page,setPage]=useState<OperationsPage|null>(null),[rows,setRows]=useState<OperationRow[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[selected,setSelected]=useState<string[]>([]),[editing,setEditing]=useState(false),[editRows,setEditRows]=useState<OperationRow[]>([]),[editRevision,setEditRevision]=useState(state.revision),[formVersion,setFormVersion]=useState(0),[ruleRow,setRuleRow]=useState<OperationRow|null>(null),[menu,setMenu]=useState<string|null>(null);
 const list=useRef<HTMLUListElement>(null),anchor=useRef<string|null>(null),live=useRef(true),turn=useRef(0),previousRevision=useRef(state.revision);
 const [numericInvalid,setNumericInvalid]=useState(false),[filterVersion,setFilterVersion]=useState(0);
 const navAdvanced=advancedOperationFilters(navigationFilter??{}),remainingNavigation={...navigationFilter};
 for(const k of Object.keys(navAdvanced))delete remainingNavigation[k as keyof OperationsFilter];
 for(const k of ['kind','role','reason','status','facet','source','ruleId','refund','transfer'] as const)delete remainingNavigation[k];
 const advanced={...advancedOperationFilters(config.filter),...navAdvanced};
 if(navAdvanced.attention===true&&advanced.statuses?.some(status=>status==='none'||status==='verified')){
  advanced.statuses=advanced.statuses.filter(status=>status==='required'||status==='recommended');
  if(!advanced.statuses.length)delete advanced.statuses;
 }
 function updateAdvanced(value:OperationsFilter){
  const next={...advancedOperationFilters(config.filter)};
  const changed=(Object.keys({...advanced,...value}) as (keyof OperationsFilter)[]).filter(k=>JSON.stringify(advanced[k])!==JSON.stringify(value[k]));
  for(const k of changed){if(value[k]===undefined)delete next[k];else Object.assign(next,{[k]:value[k]});}
  if(changed.some(k=>k in navAdvanced))onClearNavigationFilters?.(changed);
  setConfig(v=>({...v,filter:next}));onRememberFilters?.(next);
 }
 const invalid=numericInvalid||invalidAdvancedFilter(advanced)||!!searchExpressionError(filter.search)||!validDateRange(filter.from??'',filter.through??''),freeze=disabled||editing||!!ruleRow;
 const manager=useOperationsViews({state,config,onConfig:(v,replaceFilters)=>{setConfig(v);if(replaceFilters){onRememberFilters?.(v.filter);setNumericInvalid(false);setFilterVersion(n=>n+1);}},disabled:freeze,invalid,command,commandState,onAccessError,onNavigationGuard,applyDefaultFilters:(!scoped||!!overviewContext)&&!rememberedFilter});
 const displayLimit=operationPageSize(config.pageSize);
 const mergedFilter={...remainingNavigation,...filter,...advanced},query:OperationsQuery={filter:mergedFilter,sort:config.sort,direction:config.direction,group:config.group},queryKey=JSON.stringify([query,displayLimit]),queryRef=useRef(query);queryRef.current=query;


 const requestedPage=pageRequest?.key===queryKey?pageRequest.number:1,loadKey=JSON.stringify([queryKey,requestedPage]);
 const selectedSet=useMemo(()=>new Set(selected),[selected]),ids=rows.map(o=>o.id),accounts=new Map(state.accounts.map(a=>[a.id,a])),categories=new Map(state.categories.map(c=>[c.id,c.name])),parties=new Map(state.counterparties.map(p=>[p.id,p.name])),queryReady=loadedQueryKey===loadKey,shown=queryReady?rows:[],context={...state,operations:[...new Map([...state.operations,...rows,...editRows].map(o=>[o.id,o])).values()]},viewNeedsSetup=manager.needsSetup,locked=disabled||invalid||viewNeedsSetup||busy||!queryReady||page?.revision!==state.revision;
 useEffect(()=>{live.current=true;return()=>{live.current=false;++turn.current;};},[]);
 function failed(e:unknown){if(!live.current||onAccessError(e))return;setError(e instanceof ApiError&&e.code==='FINANCE_CHANGED'?'Данные изменились. Обновите список и заново проверьте выборку.':e instanceof Error?e.message:'Не удалось загрузить операции.');}
 useEffect(()=>{const current=++turn.current;let cancelled=false;const timer=setTimeout(()=>{if(cancelled||disabled||invalid){setBusy(false);return;}setBusy(true);setError('');const changed=previousRevision.current!==state.revision;void api<OperationsPage>('/finance/operations-page',{query:queryRef.current,displayLimit,...(displayLimit==='all'?{}:{page:requestedPage})}).then(p=>{if(cancelled||!live.current||current!==turn.current)return;if(p.generation!==state.generation)throw new ApiError('GENERATION_CHANGED','Данные сброшены.');setPage(p);setRows(p.operations);setLoadedQueryKey(loadKey);if(changed&&!editing){setSelected([]);anchor.current=null;if(selected.length)setNotice('Данные обновились. Выбор сброшен.');}previousRevision.current=state.revision;}).catch(e=>{if(!cancelled&&current===turn.current)failed(e);}).finally(()=>{if(!cancelled&&live.current&&current===turn.current)setBusy(false);});},150);return()=>{cancelled=true;clearTimeout(timer);};},[loadKey,state.generation,state.revision,disabled,reload,invalid]);
 useEffect(()=>{setSelected([]);setPageRequest(null);anchor.current=null;setMenu(null);},[queryKey]);
 useEffect(()=>{if(commandState.message==='Изменение сохранено.'){setEditing(false);setSelected([]);setEditRows([]);setRuleRow(null);}},[commandState.phase,commandState.message,commandState.undoActionId]);
 function goToPage(number:number){if(locked||editing)return;anchor.current=null;setMenu(null);setPageRequest({key:queryKey,number});}
 async function all(){if(locked||editing||!page)return;const current=turn.current;setBusy(true);setError('');try{const s=await api<{operationIds:string[]}>('/finance/operations-selection',{query:queryRef.current,generation:page.generation,revision:page.revision});if(live.current&&current===turn.current)setSelected(s.operationIds);}catch(e){failed(e);}finally{if(live.current&&current===turn.current)setBusy(false);}}
 async function edit(){if(locked||!page||!selected.length||selected.length>1000)return;const snapshot=[...selected],current=turn.current;setBusy(true);try{const s=await api<{operations:OperationRow[]}>('/finance/operations-selection',{query:queryRef.current,generation:page.generation,revision:page.revision,ids:snapshot});if(live.current&&current===turn.current){setEditRows(s.operations);setEditRevision(page.revision);setFormVersion(n=>n+1);setEditing(true);}}catch(e){failed(e);}finally{if(live.current&&current===turn.current)setBusy(false);}}
 function toggle(id:string,range=false){if(locked||editing)return;setSelected(old=>{if(range)return [...new Set([...old,...rangeSelection(ids,[],anchor.current,id,true)])];return old.includes(id)?old.filter(v=>v!==id):[...old,id];});if(!range)anchor.current=id;}
 useEffect(()=>{
  if(!visible)return;
  function selectPage(e:globalThis.KeyboardEvent){
   const target=e.target instanceof HTMLElement?e.target:null;
   if(e.defaultPrevented||e.isComposing||target?.closest('input:not([type=checkbox]),textarea,[data-select-trigger],[role=textbox]')||target?.isContentEditable||document.querySelector('[role=dialog][data-state=open]'))return;
   if(e.shiftKey&&e.key==='F10'){e.preventDefault();return;}
   if(!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey||!(e.code==='KeyA'||e.key.toLowerCase()==='a'))return;
   e.preventDefault();if(!locked&&!editing&&shown.length){anchor.current=null;setSelected(shown.map(o=>o.id));}
  }
  document.addEventListener('keydown',selectPage,true);
  return()=>document.removeEventListener('keydown',selectPage,true);
 },[visible,locked,editing,shown]);
 function keys(e:KeyboardEvent<HTMLUListElement>){if(locked||editing)return;const target=e.target as HTMLElement;if(['SELECT','TEXTAREA'].includes(target.tagName)||target.tagName==='INPUT'&&(target as HTMLInputElement).type!=='checkbox')return;const buttons=Array.from(list.current?.querySelectorAll<HTMLButtonElement>('button[data-operation]')??[]),index=buttons.findIndex(b=>b===document.activeElement||b.closest('li')===document.activeElement?.closest('li'));if(e.key==='Escape'){setSelected([]);anchor.current=null;setMenu(null);return;}if(index<0)return;if(e.key===' '){e.preventDefault();toggle(ids[index]!,e.shiftKey);}if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();const next=Math.max(0,Math.min(buttons.length-1,index+(e.key==='ArrowDown'?1:-1)));if(e.shiftKey){anchor.current??=ids[index]!;toggle(ids[next]!,true);}buttons[next]?.focus();}if(e.key==='ContextMenu'){e.preventDefault();setMenu(ids[index]!);}}
 const widths=config.columns.map(c=>operationColumnWidth(config,c)+'px').join(' '),grid={'--operation-columns':widths} as CSSProperties;
 function cell(o:OperationRow,c:Column){const s=o.classification;switch(c){case'date':return displayBankDate(o.date,timezone);case'merchant':return o.displayName?.compositeLabel||s.merchant.value||kindNames[s.kind.value];case'amount':return formatMoney(o.amountMinor);case'account':return accounts.get(o.accountId)?.name??'Счёт';case'kind':return kindNames[s.kind.value];case'role':return displayRole(o.analyticsRole,o.amountMinor);case'category':return [...new Set(o.parts.map(p=>categories.get(p.categoryId??'')??'Без категории'))].join(' / ');case'status':return reviewStatusNames[o.reviewStatus??reviewStatus(o.reviewReasons,o.classification)];case'bank':return bankLabel(accounts.get(o.accountId)?.bankId??'other');case'subcategory':return [...new Set(o.parts.map(p=>categories.get(p.subcategoryId??'')??'Без подкатегории'))].join(' / ');case'counterparty':return parties.get(s.counterparty.value??'')??'Без контрагента';case'comment':return o.comment||'—';case'confidence':return `${s[config.filter.facet??'category'].confidence}%`;case'source':return sourceNames[s[config.filter.facet??'category'].source];case'rule':return [...new Set(Object.values(s).flatMap(f=>f.ruleId?[state.rules.find(r=>r.id===f.ruleId)?.name??'Удалённое правило']:[]))].join(', ')||'—';case'postedDate':return o.postedDate?displayBankDate(o.postedDate,timezone):'—';case'inclusion':return o.parts.every(p=>p.included)?'Включено':o.parts.every(p=>!p.included)?'Исключено':'Частично';case'import':return o.imports?.length?`Источников: ${o.imports.length}`:'—';case'bankCategory':return o.bankCategory||'—';case'id':return o.id;}}

 useEffect(()=>{if(!editing||disabled||editRevision===state.revision)return;let cancelled=false;void api<{operations:OperationRow[]}>('/finance/operations-selection',{query:queryRef.current,generation:state.generation,revision:state.revision,ids:selected}).then(s=>{if(!cancelled&&live.current){setEditRows(s.operations);setEditRevision(state.revision);}}).catch(e=>{if(!cancelled){setEditRows([]);failed(e);}});return()=>{cancelled=true;};},[editing,disabled,state.revision]);
 const pageCount=displayLimit==='all'?1:Math.max(1,Math.ceil((page?.total??0)/displayLimit)),currentPage=displayLimit==='all'?1:Math.floor((page?.offset??0)/displayLimit)+1;
 const pageNumbers=[...new Set([1,...(currentPage>1?[currentPage-1]:[]),currentPage,...(currentPage<pageCount?[currentPage+1]:[]),pageCount])].sort((a,b)=>a-b);
 const menuRow=rows.find(o=>o.id===menu),summary=queryReady?page?.summary:undefined;
 return <section aria-label="Проверка и выбор операций">
 {headerActions?createPortal(<div className={overviewStyles.viewActions}>{manager.menu}</div>,headerActions):manager.menu}
 {manager.toolbar}{visible&&manager.dialogs}
 <div className={styles.filterLayout}><div className={styles.global}>{filtersControl}</div>
 <OperationsFilters key={filterVersion} state={context} value={advanced} contextFilter={{...(overviewContext?{}:remainingNavigation),...(filter.batchId?{batchId:filter.batchId,fileId:filter.fileId}:{})}} onChange={updateAdvanced} disabled={freeze} onInvalid={setNumericInvalid}/>
 <OperationListSettings key={manager.viewId} config={config} disabled={freeze} onChange={patch=>setConfig(v=>({...v,...patch}))}/></div>
 {viewNeedsSetup&&<p role="alert">Представление требует обновления зависимостей. Исправьте фильтры, затем сохраните настройки заново.</p>}
 {error&&<p role="alert" className={common.error}>{error}<button className={common.button} disabled={disabled} onClick={()=>{setReload(v=>v+1);}}>Проверить обновление</button></p>}
 {queryReady&&<p role="status">Найдено операций: {page?.total??0}. Показано: {shown.length} из {page?.total??0}. Выбрано: {selected.length}.</p>}{summary&&<p>Расходы: <strong>{formatMoney(summary.netExpensesMinor)}</strong> · Доходы: <strong>{formatMoney(summary.incomeMinor)}</strong></p>}
 {notice&&<p role="status">{notice}</p>}
 <div className={workspace.actions}><button className={common.button} disabled={locked||editing||!page?.total} onClick={()=>void all()}>Выбрать все</button>{selected.length>0&&<><button className={common.button} disabled={disabled||editing||!selected.length} onClick={()=>{setSelected([]);anchor.current=null;}}>Снять выбор</button><button className={common.primaryButton} disabled={locked||editing||selected.length>1000} onClick={()=>void edit()}>Изменить выбранные</button><button className={common.button+' '+styles.dangerButton} disabled={locked||editing||selected.length>1000} onClick={()=>onDelete([...selected])}>Удалить выбранные</button></>}<button className={common.button+' '+styles.attentionFilter} disabled={freeze} aria-pressed={advanced.attention===true} onClick={()=>{const next={...advanced};if(next.attention===true)delete next.attention;else{next.attention=true;if(next.statuses?.some(status=>status==='none'||status==='verified')){next.statuses=next.statuses.filter(status=>status==='required'||status==='recommended');if(!next.statuses.length)delete next.statuses;}}updateAdvanced(next);}}>Показать требующие внимания</button></div>{selected.length>1000&&<p role="alert">Выбраны все {selected.length} операции, включая незагруженные страницы. Одним действием можно изменить до 1000 операций. Сузьте выборку; выбранные записи не сокращаются автоматически.</p>}
 {visible&&ruleRow&&<OperationRule key={formVersion} state={state} operation={ruleRow} command={command} commandState={commandState} disabled={disabled} onClose={()=>setRuleRow(null)}/>}
 {visible&&editing&&<OperationDialog title="Правка выбранных операций" compact onClose={()=>{if(!disabled){setEditing(false);setEditRows([]);}}} footer={<button type="submit" form="selected-operation-edit" className={common.primaryButton} disabled={disabled||editRevision!==state.revision}>Применить</button>}>
 <OperationChoice key={formVersion} formId="selected-operation-edit" serverError={commandState.title==='Подтвердить правку операций'?commandState.error:undefined} state={context} ids={selected} allowRebase={!busy&&page?.revision===state.revision&&editRevision===state.revision} disabled={disabled} onCancel={()=>{setEditing(false);setEditRows([]);}} onSubmit={(intent,epoch)=>void command?.begin(intent,'Подтвердить правку операций',true,epoch)}/>
 </OperationDialog>}
 {shown.length?<div className={styles.scroll} style={grid} data-density={config.density}><OperationTableHeader config={config} disabled={freeze} onChange={patch=>setConfig(v=>({...v,...patch}))}/><ul ref={list} className={styles.rows} aria-label="Сохранённые операции" onKeyDown={keys}>{shown.map((o,index)=><li key={o.id} data-group={o.groupKey} data-selected={selectedSet.has(o.id)} className={styles.row}>
 {config.group!=='none'&&(index===0||rows[index-1]?.groupKey!==o.groupKey)&&<h3 className={styles.group}>{config.group==='kind'?kindNames[o.groupKey??'']??o.groupKey:config.group==='merchant'?(o.displayName?.title||o.groupKey||'Без значения'):(o.groupKey||'Без значения')}</h3>}
 <label className={styles.checkbox}><input type="checkbox" aria-label={`Выбрать операцию ${index+1}`} disabled={locked||editing} checked={selectedSet.has(o.id)} onChange={e=>toggle(o.id,(e.nativeEvent as MouseEvent).shiftKey===true)}/></label><button data-operation={o.id} className={styles.mainRow} disabled={disabled||editing} aria-disabled={locked||editing} onClick={e=>{if(locked||editing)return;if(e.shiftKey||e.ctrlKey||e.metaKey)toggle(o.id,e.shiftKey);else onOpen(o.id);}} onContextMenu={e=>{e.preventDefault();if(!locked&&!editing)setMenu(o.id);}}>{config.columns.map(c=><span key={c} className={c==='amount'?styles.amount:undefined} data-column={c} title={c==='merchant'?maskedOperationText(o.displayName?.compositeLabel??''):undefined} ><small className={styles.mobileLabel}>{columnNames[c]}</small>{maskedOperationText(String(cell(o,c)))}{c==='merchant'&&<small className={styles.bankDescription}>Из банка: {maskedOperationText(o.description||'Описание отсутствует в этой загрузке')}</small>}</span>)}</button>
 </li>)}</ul></div>:queryReady&&!busy&&!error&&((page?.workspaceTotal??state.operationCount??state.operations.length)>0?<FilteredEmpty onPeriod={scoped?()=>document.querySelector<HTMLInputElement>('[role="dialog"] input[aria-label="С даты"]')?.focus():undefined}/>:<section className={common.empty}><h2>Здесь будут ваши операции</h2><p>Загрузите поддерживаемую выписку.</p><button className={common.primaryButton} onClick={onImport}>Загрузить первую выписку</button></section>)}
 {pageCount>1&&page&&<nav className={styles.pagination} aria-label="Страницы операций">
 <button className={common.button} aria-label="Предыдущая страница" disabled={locked||editing||currentPage<=1} onClick={()=>goToPage(currentPage-1)}>‹</button>
 {pageNumbers.map((number,i)=><span key={number}>{i>0&&number-pageNumbers[i-1]!>1&&<span aria-hidden="true">…</span>}<button className={common.button} aria-label={'Страница '+number} aria-current={number===currentPage?'page':undefined} disabled={locked||editing} onClick={()=>goToPage(number)}>{number}</button></span>)}
 <button className={common.button} aria-label="Следующая страница" disabled={locked||editing||currentPage>=pageCount} onClick={()=>goToPage(currentPage+1)}>›</button>
 </nav>}
 {visible&&menuRow&&<OverviewDialog compact className={styles.contextDialog} title="Действия операции" description={maskedOperationText(String(cell(menuRow,'merchant')))} onClose={()=>setMenu(null)}> <div className={styles.contextActions}><button className={common.button} disabled={locked||editing} onClick={()=>void navigator.clipboard.writeText(menuRow.id).then(()=>{setMenu(null);setNotice('ID скопирован.');}).catch(failed)}>Копировать ID</button><button className={common.button} disabled={locked||editing} onClick={()=>{setMenu(null);onHistory(menuRow.id);}}>История операции</button><button className={common.button} disabled={locked||editing} onClick={()=>{setRuleRow(menuRow);setFormVersion(n=>n+1);setMenu(null);}}>Создать правило</button><button className={common.dangerButton} disabled={locked||editing} onClick={()=>{setMenu(null);onDelete([menuRow.id]);}}>Удалить операцию</button></div></OverviewDialog>}
 </section>;
}
