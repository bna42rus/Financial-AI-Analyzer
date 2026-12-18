import {createHash,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {object,uuid} from '../../../packages/finance-core/src/model.ts';
import type {Graph} from '../../../packages/finance-core/src/model.ts';
import {parseOperationsQuery,parseOperationsView,queryOperations,standardOperationsViewId,standardOperationsViewName,defaultOperationsView} from '../../../packages/finance-core/src/operations.ts';
import type {OperationsView,OperationRow} from '../../../packages/finance-core/src/operations.ts';
import {safeText} from '../../../packages/privacy/src/text.ts';
import {financeView,withFinanceViewGraph} from './finance.ts';
import {stableJSON} from './finance-history.ts';
import {HttpError} from './types.ts';
export type ViewIntent={kind:'reorder_operations_views';id:string;viewIds:string[]}|{kind:'save_operations_view';id:string;name:string;definition:OperationsView;isDefault:boolean;create:boolean;preserveStandard?:boolean}|{kind:'delete_operations_view';id:string;replacementId?:string};
export function parseViewIntent(value:unknown):ViewIntent{const r=object(value,['kind','id','name','definition','isDefault','create','viewIds','preserveStandard']),id=r.id===undefined?randomUUID():uuid(r.id);
 if(r.kind==='reorder_operations_views'){object(value,['kind','viewIds']);if(!Array.isArray(r.viewIds)||r.viewIds.length>100||!r.viewIds.length)throw new TypeError('INVALID_VIEWS');const viewIds=r.viewIds.map(uuid);if(new Set(viewIds).size!==viewIds.length)throw new TypeError('DUPLICATE_VIEWS');return {kind:r.kind,id,viewIds};}
 if(r.kind==='delete_operations_view'){object(value,['kind','id']);if(r.id===undefined)throw new TypeError('MISSING_ID');return {kind:r.kind,id,replacementId:randomUUID()};}
 object(value,['kind','id','name','definition','isDefault','create','preserveStandard']);
 if(r.preserveStandard!==undefined&&(r.preserveStandard!==true||r.create!==true||id===standardOperationsViewId))throw new TypeError('INVALID_STANDARD_VIEW');if(r.kind!=='save_operations_view'||typeof r.isDefault!=='boolean'||typeof r.create!=='boolean'||!r.create&&r.id===undefined)throw new TypeError('INVALID_VIEW');const name=safeText(r.name,160).trim();if(!name)throw new TypeError('EMPTY_NAME');return {kind:r.kind,id,name,definition:parseOperationsView(r.definition),isDefault:r.isDefault,create:r.create,...(r.preserveStandard===true?{preserveStandard:true}:{})};}
const revision=(v:unknown)=>{if(typeof v!=='string'||!/^(0|[1-9]\d*)$/.test(v))throw new TypeError('INVALID_REVISION');return v;};
export async function operationsDataset(db:PoolClient,userId:string){
 return attachOperationsMetadata(db,userId,await financeView(db,userId));
}
/** Internal owner-scoped counterfactuals use the identical live appendix but
 * derive alternate projections from the same raw graph, not a second load. */
export async function withOperationsDatasetGraph<T>(db:PoolClient,userId:string,
 use:(dataset:Awaited<ReturnType<typeof attachOperationsMetadata>>,graph:Graph)=>T|Promise<T>):Promise<T>{
 return withFinanceViewGraph(db,userId,async (view,graph)=>use(await attachOperationsMetadata(db,userId,view),graph));
}
async function attachOperationsMetadata(db:PoolClient,userId:string,state:Awaited<ReturnType<typeof financeView>>){
 const imports=(await db.query<{transaction_id:string;batch_id:string;file_id:string}>(`SELECT DISTINCT finance.canonical_operation(o.user_id,o.transaction_id) AS transaction_id,f.batch_id,r.file_id FROM finance.ingestion_row r JOIN finance.ingestion_file f ON (f.user_id,f.id)=(r.user_id,r.file_id) JOIN finance.source_observation o ON (o.user_id,o.id)=(r.user_id,r.observation_id) WHERE r.user_id=$1 AND r.status='imported' AND f.cancelled_at IS NULL`,[userId])).rows,byOperation=new Map<string,{batchId:string;fileId:string}[]>();
 for(const i of imports){const own=byOperation.get(i.transaction_id)??[];own.push({batchId:i.batch_id,fileId:i.file_id});byOperation.set(i.transaction_id,own);}
 const types=Object.fromEntries((await db.query('SELECT id,type FROM finance.component WHERE user_id=$1',[userId])).rows.map(r=>[r.id,r.type]));
 const links=(await db.query<{id:string;kind:string;source_id:string;target_id:string}>('SELECT id,kind,source_id,target_id FROM finance.link WHERE user_id=$1',[userId])).rows;
 const active=new Set(state.links.filter(l=>l.active).map(l=>l.id)),linked=new Set<string>(),allocationKinds:Record<string,string>={};
 for(const l of links)if(active.has(l.id)){allocationKinds[l.id]=l.kind;linked.add(l.source_id);linked.add(l.target_id);}
 return {state,links,operations:state.operations.map(o=>({...o,componentTypes:Object.fromEntries(o.parts.filter(p=>p.componentId).map(p=>[p.componentId!,types[p.componentId!]])),allocationKinds:Object.fromEntries(o.parts.flatMap(p=>p.basis).filter(id=>allocationKinds[id]).map(id=>[id,allocationKinds[id]])),imports:byOperation.get(o.id)??[],linked:linked.has(o.id)})) as OperationRow[]};}
export async function operationsPage(db:PoolClient,userId:string,value:unknown){const r=object(value,['query','cursor','limit','displayLimit','page']),q=parseOperationsQuery(r.query??{}),limit=r.limit??50,displayLimit=r.displayLimit;
 if(displayLimit!==undefined&&displayLimit!=='all'&&(typeof displayLimit!=='number'||!Number.isSafeInteger(displayLimit)||displayLimit<10))throw new TypeError('INVALID_DISPLAY_LIMIT');if(typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>100)throw new TypeError('INVALID_LIMIT');
 if(r.page!==undefined&&(r.cursor!=null||typeof r.page!=='number'||!Number.isSafeInteger(r.page)||r.page<1||displayLimit==='all'))throw new TypeError('INVALID_PAGE');
 if(q.filter.rowSelection)await assertReferences(db,userId,q.filter);
 const {state,operations}=await operationsDataset(db,userId),hash=createHash('sha256').update(stableJSON(q)).digest('hex');let offset=0;
 if(r.cursor!==undefined&&r.cursor!==null){const c=object(r.cursor,['generation','revision','queryHash','offset']);uuid(c.generation);revision(c.revision);if(typeof c.queryHash!=='string'||!/^[a-f0-9]{64}$/.test(c.queryHash)||typeof c.offset!=='number'||!Number.isSafeInteger(c.offset)||c.offset<0)throw new TypeError('INVALID_CURSOR');if(c.generation!==state.generation||c.revision!==state.revision||c.queryHash!==hash)throw new HttpError(409,'FINANCE_CHANGED');offset=c.offset;}
 const result=queryOperations(operations,state,q);if(typeof r.page==='number'){const size=Number(displayLimit??limit);offset=(Math.min(r.page,Math.max(1,Math.ceil(result.total/size)))-1)*size;}if(offset>result.total)throw new HttpError(409,'FINANCE_CHANGED');const page=result.operations.slice(offset,displayLimit==='all'?undefined:offset+Number(displayLimit??limit)),nextOffset=offset+page.length;
 return {generation:state.generation,revision:state.revision,operations:page,total:result.total,workspaceTotal:state.operationCount,offset,summary:{...result.summary,operationIds:[],attentionIds:[],operationCount:result.total,attentionCount:result.summary.attentionIds.length},nextCursor:nextOffset<result.total?{generation:state.generation,revision:state.revision,queryHash:hash,offset:nextOffset}:null};}
export async function operationsSelection(db:PoolClient,userId:string,value:unknown){const r=object(value,['query','generation','revision','ids']),q=parseOperationsQuery(r.query??{});uuid(r.generation);revision(r.revision);const {state,operations}=await operationsDataset(db,userId);if(r.generation!==state.generation||r.revision!==state.revision)throw new HttpError(409,'FINANCE_CHANGED');
 if(q.filter.rowSelection)await assertReferences(db,userId,q.filter);
 const result=queryOperations(operations,state,q);if(r.ids!==undefined){if(!Array.isArray(r.ids)||r.ids.length<1||r.ids.length>1000)throw new TypeError('INVALID_SELECTION');const ids=r.ids.map(uuid),owned=new Map(operations.map(o=>[o.id,o]));if(new Set(ids).size!==ids.length)throw new TypeError('DUPLICATE_SELECTION');if(ids.some(id=>!owned.has(id)))throw new HttpError(404,'NOT_FOUND');return {generation:state.generation,revision:state.revision,operations:ids.map(id=>owned.get(id)),operationIds:ids};}
 return {generation:state.generation,revision:state.revision,operationIds:result.operations.map(o=>o.id),reviewIds:result.operations.filter(o=>o.reviewReasons.length).map(o=>o.id),total:result.total};}
export async function operationsViews(db:PoolClient,userId:string){return {views:(await db.query('SELECT id,name,definition,is_default AS "isDefault",dependency_status AS "dependencyStatus",revision,position,modified_at AS "modifiedAt" FROM finance.operations_view WHERE user_id=$1 ORDER BY position,name,id',[userId])).rows};}
export async function applyViewIntent(db:PoolClient,userId:string,intent:ViewIntent){
 if(intent.kind==='reorder_operations_views'){const views=await operationsViews(db,userId);if(views.views.length!==intent.viewIds.length||views.views.some(v=>!intent.viewIds.includes(v.id)))throw new HttpError(409,'VIEW_DEPENDENCY_CHANGED');await db.query('UPDATE finance.operations_view v SET position=o.position-1 FROM unnest($2::uuid[]) WITH ORDINALITY AS o(id,position) WHERE v.user_id=$1 AND v.id=o.id',[userId,intent.viewIds]);return {table:'batch' as const,id:intent.id,before:null,details:{kind:intent.kind,views:intent.viewIds.length,operationsChanged:0}};}
 await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['operations-name:'+userId]);
 const ensureDefault=()=>db.query(`UPDATE finance.operations_view SET is_default=true WHERE user_id=$1 AND id=(SELECT id FROM finance.operations_view WHERE user_id=$1 AND NOT EXISTS(SELECT 1 FROM finance.operations_view WHERE user_id=$1 AND is_default) ORDER BY (dependency_status='ready') DESC,position,name,id LIMIT 1)`,[userId]);
 if(intent.kind==='delete_operations_view'){
  const deleted=await db.query('DELETE FROM finance.operations_view WHERE user_id=$1 AND id=$2 RETURNING id',[userId,intent.id]);
  const {views}=await operationsViews(db,userId);
  if(!deleted.rowCount&&(intent.id!==standardOperationsViewId||views.length))throw new HttpError(404,'NOT_FOUND');
  if(!views.length)await db.query('INSERT INTO finance.operations_view(user_id,id,name,definition,is_default,position) VALUES($1,$2,$3,$4,true,0)',[userId,intent.replacementId??intent.id,'Новое представление',JSON.stringify(defaultOperationsView())]);
  await ensureDefault();return {table:'batch' as const,id:intent.id,before:null,details:{kind:intent.kind,viewId:intent.id,operationsDeleted:0}};
 }
 if(intent.preserveStandard)await db.query('INSERT INTO finance.operations_view(user_id,id,name,definition,is_default,position) SELECT $1,$2,$3,$4,true,0 WHERE NOT EXISTS(SELECT 1 FROM finance.operations_view WHERE user_id=$1)',[userId,standardOperationsViewId,standardOperationsViewName,JSON.stringify(defaultOperationsView())]);
 const folded=(n:string)=>n.normalize('NFKC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('ru');
 const names=await db.query<{id:string;name:string}>('SELECT id,name FROM finance.operations_view WHERE user_id=$1',[userId]);
 if((intent.create||names.rows.find(v=>v.id===intent.id)?.name!==intent.name)&&names.rows.some(v=>v.id!==intent.id&&folded(v.name)===folded(intent.name)))throw new HttpError(409,'OVERVIEW_VIEW_NAME_EXISTS');
 if(intent.create&&Number((await db.query('SELECT count(*) AS n FROM finance.operations_view WHERE user_id=$1',[userId])).rows[0].n)>=100)throw new HttpError(409,'VIEW_LIMIT');
 const definition=parseOperationsView(intent.definition),f=definition.filter;await assertReferences(db,userId,f);
 if(intent.isDefault)await db.query('UPDATE finance.operations_view SET is_default=false WHERE user_id=$1 AND is_default AND id<>$2',[userId,intent.id]);
 if(intent.create)await db.query('INSERT INTO finance.operations_view(user_id,id,name,definition,is_default,position) VALUES($1,$2,$3,$4,$5,(SELECT count(*) FROM finance.operations_view WHERE user_id=$1))',[userId,intent.id,intent.name,JSON.stringify(definition),intent.isDefault]);
 else if(!(await db.query("UPDATE finance.operations_view SET name=$3,definition=$4,is_default=$5,dependency_status='ready' WHERE user_id=$1 AND id=$2 RETURNING id",[userId,intent.id,intent.name,JSON.stringify(definition),intent.isDefault])).rowCount)throw new HttpError(404,'NOT_FOUND');
 await ensureDefault();
 return {table:'batch' as const,id:intent.id,before:null,details:{kind:intent.kind,viewId:intent.id,name:intent.name,isDefault:intent.isDefault,operationsChanged:0}};
}
function referencedFilters(f:OperationsView['filter']):OperationsView['filter'][]{return [f,...(f.rowSelection??[]).flatMap(alternative=>alternative.map(clause=>clause.filter))];}
export async function assertReferences(db:PoolClient,userId:string,f:OperationsView['filter']){
 const filters=referencedFilters(f);
 const idsFor=(...values:(string[]|undefined)[])=>[...new Set(values.flatMap(value=>value??[]))];
 const accountIds=idsFor(...filters.map(filter=>filter.accountIds)),partyIds=idsFor(...filters.map(filter=>filter.counterpartyIds));
 const categoryIds=idsFor(...filters.flatMap(filter=>[filter.categoryIds,filter.subcategoryIds,filter.excludedCategoryIds]));
 for(const [table,ids] of [['account',accountIds],['category',categoryIds],['counterparty',partyIds],['rule',idsFor(f.ruleId?[f.ruleId]:[],f.ruleIds)],['ingestion_batch',f.batchId?[f.batchId]:[]],['ingestion_file',f.fileId?[f.fileId]:[]],['transaction',f.operationIds]] as const){
  if(!ids?.length)continue;
  const found=await db.query(`SELECT id FROM finance.${table} WHERE user_id=$1 AND id=ANY($2::uuid[])${['account','counterparty','transaction'].includes(table)?' AND merged_into_id IS NULL':''}`,[userId,ids]);
  if(found.rowCount!==ids.length)throw new HttpError(409,'VIEW_DEPENDENCY_CHANGED');
 }
}
/** Rebind merges; keep deleted references as a visibly disabled filter instead of
 * silently widening an expense view to every account/category. Included in History. */
export async function repairOperationsViews(db:PoolClient,userId:string,intent:{kind:string;id?:string;sourceIds?:string[]}){const configs=[...(await db.query('SELECT id,definition,dependency_status AS "dependencyStatus" FROM finance.overview_view WHERE user_id=$1',[userId])).rows.map(v=>({...v,table:'overview_view'})),...(await operationsViews(db,userId)).views.map(v=>({...v,table:'operations_view'})),...(await db.query('SELECT id,definition,dependency_status AS \"dependencyStatus\" FROM finance.budget WHERE user_id=$1',[userId])).rows.map(v=>({...v,table:'budget'}))];for(const view of configs){const definition=structuredClone(view.definition) as OperationsView&{widgets?:{filter:OperationsView['filter'];excludedCategoryIds:string[];budgetIds:string[]}[]};let changed=false,needsSetup=view.dependencyStatus==='needs_setup';
 for(const f of [definition.filter,...(definition.widgets??[]).map(w=>w.filter)].flatMap(referencedFilters)){
 for(const [key,table] of [['accountIds','account'],['counterpartyIds','counterparty'],['operationIds','transaction']] as const){if(!f[key])continue;const mapping=new Map((await db.query(`SELECT id,merged_into_id FROM finance.${table} WHERE user_id=$1`,[userId])).rows.map(r=>[r.id,r.merged_into_id as string|null]));const mapped=f[key]!.map(id=>{let current=id;const seen=new Set<string>();while(mapping.get(current)){if(seen.has(current))throw new HttpError(409,'VIEW_DEPENDENCY_CHANGED');seen.add(current);current=mapping.get(current)!;}if(!mapping.has(current))needsSetup=true;return current;});if(stableJSON(mapped)!==stableJSON(f[key])){f[key]=[...new Set(mapped)];changed=true;}}
 if(intent.kind==='merge_categories'&&intent.id&&intent.sourceIds)for(const key of ['categoryIds','subcategoryIds','excludedCategoryIds'] as const)if(f[key]){const mapped=[...new Set(f[key]!.map(id=>intent.sourceIds!.includes(id)?intent.id!:id))];if(stableJSON(mapped)!==stableJSON(f[key])){f[key]=mapped;changed=true;}}
 if(['split_account','split_counterparty'].includes(intent.kind)&&intent.id&&([...f.accountIds??[],...f.counterpartyIds??[]]).includes(intent.id))needsSetup=true;
 try{await assertReferences(db,userId,f);}catch(e){if(!(e instanceof HttpError))throw e;needsSetup=true;}
 }
 for(const w of definition.widgets??[]){if(intent.kind==='merge_categories'&&intent.id&&intent.sourceIds){const mapped=[...new Set(w.excludedCategoryIds.map(id=>intent.sourceIds!.includes(id)?intent.id!:id))];if(stableJSON(mapped)!==stableJSON(w.excludedCategoryIds)){w.excludedCategoryIds=mapped;changed=true;}}try{await assertReferences(db,userId,{excludedCategoryIds:w.excludedCategoryIds});}catch{needsSetup=true;}if(w.budgetIds.length&&(await db.query('SELECT id FROM finance.budget WHERE user_id=$1 AND id=ANY($2::uuid[])',[userId,w.budgetIds])).rowCount!==w.budgetIds.length)needsSetup=true;}
 if(changed||needsSetup&&view.dependencyStatus!=='needs_setup')await db.query(`UPDATE finance.${view.table} SET definition=$3,dependency_status=$4 WHERE user_id=$1 AND id=$2`,[userId,view.id,JSON.stringify(definition),needsSetup?'needs_setup':'ready']);
 }}
