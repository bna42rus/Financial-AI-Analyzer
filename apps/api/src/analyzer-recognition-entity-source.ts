import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { YandexCatalogNameEvidence } from './yandex-runtime.ts';
import { isIssuedRecognitionExtractionSource, issueRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { freezeRecognitionValue } from './analyzer-recognition-wire.ts';

type Role = 'account' | 'category' | 'subcategory' | 'counterparty';
type Span = Readonly<{ start: number; end: number }>;
type Entity = { id: string; name: string; role: Role; exactName: boolean; parentId?: string;
  financeRole?: 'income' | 'expense' };

type Mention = Readonly<{ role: Role; anchor: Span; name: Span; quote: Span }> & (
  | Readonly<{ status: 'bound_name'; entityId: string; parentId?: string }>
  | Readonly<{ status: 'unresolved_name' | 'ambiguous_name' }>
);
const roles = new Set<string>(['account', 'category', 'subcategory', 'counterparty']);

type EntityTable = Map<string, Map<string, Entity>>;
const authorizedNames = new WeakMap<RecognitionExtractionSource, EntityTable>();
const unresolvedSource = (reason: string) => ({ status: 'unresolved' as const, reason });
const nameFrame = (frame: RecognitionSourceFrame) => ({
  sourceDigest: frame.sourceDigest, basisDigest: frame.basisDigest, domain: 'canonical_catalog_name' as const,
});
export const unresolvedRecognitionNames = (frame: RecognitionSourceFrame, reason: string) =>
  freezeRecognitionValue({ ...nameFrame(frame), scanComplete: false as const, reason, mentions: [] as readonly Mention[] });

/** Server-only adapter for the store-owned, revision-guarded name catalog. The
 * exactness index and extractor are bound to one original handle, not to an
 * independently supplied copy of a catalog or text. */
export function issueRecognitionCatalogSource(frame: RecognitionSourceFrame, original: string,
  source: YandexCatalogNameEvidence, budget: RecognitionWorkBudget) {
  const { catalog, exactNames } = source;
  try {
    const entities: Entity[] = [];
    const rows: EntityTable = new Map();
    function add(role: Role, id: string, name: string, exactName: boolean, parentId?: string, categoryRole?: string) {
      budget.tick(1 + name.length);
      let names = rows.get(role);
      if (!names) { names = new Map(); rows.set(role, names); }
      if (!id || !name || names.has(id)) return false;
      const financeRole = categoryRole === 'income' || categoryRole === 'expense' ? categoryRole : undefined;
      const entity: Entity = { role, id, name, exactName, ...(parentId ? { parentId } : {}), ...(financeRole ? { financeRole } : {}) };
      entities.push(entity); names.set(id, entity); return true;
    }
    for (const row of catalog.accounts) if (!add('account', row.id, row.name, exactNames.accounts.has(row.id))) return unresolvedSource('catalog_invalid');
    for (const row of catalog.counterparties) if (!add('counterparty', row.id, row.name, exactNames.counterparties.has(row.id))) return unresolvedSource('catalog_invalid');
    for (const row of catalog.categories) if (!add(row.parentId === null ? 'category' : 'subcategory',
      row.id, row.name, exactNames.categories.has(row.id), row.parentId ?? undefined, row.role)) return unresolvedSource('catalog_invalid');

    const issued = issueRecognitionExtractionSource(frame, original, { basisDigest: frame.basisDigest, entities, complete: true }, budget);
    if (issued.status === 'issued') authorizedNames.set(issued.source, rows);
    return issued;
  } catch (error) {
    if (error instanceof RecognitionWorkLimit) return unresolvedSource('work_limit');
    throw error;
  }
}

/** Complete server-held catalog evidence, not a financial read or lease grant. */
export function isIssuedRecognitionCatalogSource(source:RecognitionExtractionSource):boolean{
  return isIssuedRecognitionExtractionSource(source)&&authorizedNames.has(source);
}

/** Only a property of the catalog occurrence, not an authorization or a
 * binding. The scope-specific binder must independently discharge the
 * occurrence using grammar and may not transfer its ID into a Plan. */
export function isRecognitionCatalogFlowCategory(source: RecognitionExtractionSource,
  occurrence: RecognitionExtractionSource['evidence']['lexical'][number], budget: RecognitionWorkBudget, requiredRole?:'income'|'expense') {
  if (!isIssuedRecognitionExtractionSource(source) || occurrence.kind !== 'entity' ||
      occurrence.key !== 'category' || occurrence.quoted || !occurrence.entityRef) return false;
  const row = authorizedNames.get(source)?.get('category')?.get(occurrence.entityRef);
  if (!row?.exactName || !row.financeRole || requiredRole&&row.financeRole!==requiredRole || row.parentId) return false;
  budget.tick(source.evidence.lexical.length);
  return source.evidence.lexical.includes(occurrence);
}

/** Exact expense category occurrences can shadow a registered scalar
 * parameter label. This establishes only the type of the shadow: it does
 * not authorize its entity ID, reading a transaction, or deriving a value. */
export function isRecognitionCatalogTypedLabel(source:RecognitionExtractionSource,
  occurrence:RecognitionExtractionSource['evidence']['lexical'][number],budget:RecognitionWorkBudget,role:'income'|'expense'){
  if(!isIssuedRecognitionExtractionSource(source)||occurrence.kind!=='entity'||occurrence.quoted||
     (occurrence.key!=='category'&&occurrence.key!=='subcategory')||!occurrence.entityRef)return false;
  const rows=authorizedNames.get(source),row=rows?.get(occurrence.key)?.get(occurrence.entityRef);
  if(!row?.exactName||row.financeRole!==role||row.parentId&&rows?.get('category')?.get(row.parentId)?.financeRole!==role)return false;
  budget.tick(source.evidence.lexical.length);
  return source.evidence.lexical.includes(occurrence);
}
export const isRecognitionCatalogExpenseLabel=(source:RecognitionExtractionSource,
 occurrence:RecognitionExtractionSource['evidence']['lexical'][number],budget:RecognitionWorkBudget)=>
 isRecognitionCatalogTypedLabel(source,occurrence,budget,'expense');

/** The private role-field parser needs the original surface, not a
 * normalization-only match. This remains a source-side type check. */
export function isRecognitionCatalogExpenseRootSurface(source:RecognitionExtractionSource,
 occurrence:RecognitionExtractionSource['evidence']['lexical'][number],budget:RecognitionWorkBudget){
 return occurrence.key==='category'&&!!occurrence.entityRef&&isRecognitionCatalogExpenseLabel(source,occurrence,budget)&&
  authorizedNames.get(source)?.get('category')?.get(occurrence.entityRef)?.name===source.evidence.text.slice(occurrence.start,occurrence.end);
}

/** Exact owned expense root candidate for a quoted category filter. The
 * caller must still prove the role/grammar and recheck the current category
 * at execution; this cannot grant a finance read or select a parent by text. */
export function isRecognitionCatalogExpenseRoot(source: RecognitionExtractionSource,
  occurrence: RecognitionExtractionSource['evidence']['lexical'][number], budget: RecognitionWorkBudget) {
  if (!isIssuedRecognitionExtractionSource(source) || occurrence.kind !== 'entity' ||
      occurrence.key !== 'category' || !occurrence.quoted || !occurrence.entityRef) return false;
  const row=authorizedNames.get(source)?.get('category')?.get(occurrence.entityRef);
  if (!row?.exactName || row.parentId || row.financeRole!=='expense') return false;
  budget.tick(source.evidence.lexical.length);
  return source.evidence.lexical.includes(occurrence);
}

/** Exact canonical name and role of a single physically quoted category.
 * No selection authority: the whole scoped-list grammar owns that. */
export function recognitionCatalogQuotedRoot(source:RecognitionExtractionSource,occurrence:RecognitionExtractionSource['evidence']['lexical'][number],role:'income'|'expense',budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionCatalogSource(source)||occurrence.kind!=='entity'||occurrence.key!=='category'||!occurrence.quoted||!occurrence.entityRef)return false;
 const row=authorizedNames.get(source)?.get('category')?.get(occurrence.entityRef);
 budget.tick(source.evidence.lexical.length+1);
 return !!row?.exactName&&!row.parentId&&row.financeRole===role&&row.name===source.evidence.text.slice(occurrence.start,occurrence.end)&&source.evidence.lexical.includes(occurrence);
}

type ComparisonPairRole='account'|'category';
type ComparisonEntity=Readonly<{id:string;name:string;quote:Span}>;
export type RecognitionCatalogExactExpenseComparisonPair=Readonly<{
 role:ComparisonPairRole;operands:readonly[ComparisonEntity,ComparisonEntity];
}>;
const expenseComparisonPairs=new WeakMap<RecognitionCatalogExactExpenseComparisonPair,RecognitionExtractionSource>();
const comparisonUuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;

/** Exact label metadata for both physically quoted operands only. The caller
 * separately proves the shared/repeated role in the enclosing request. A
 * unique hit of a different role, a full-span folded collision, a child,
 * an income category, a short alias or any unquoted entity is not a match. */
export function bindRecognitionCatalogExactExpenseComparisonPair(source:RecognitionExtractionSource,role:ComparisonPairRole,
 budget:RecognitionWorkBudget):RecognitionCatalogExactExpenseComparisonPair|null{
 const table=authorizedNames.get(source),{syntax,lexical,text}=source.evidence;
 if(!table||!isIssuedRecognitionCatalogSource(source)||syntax.length!==2)return null;
 const [first,second]=syntax;
 if(first?.kind!=='quote'||second?.kind!=='quote'||first.end>=second.start)return null;
 try{
  const subjects=[new Map<string,Entity>(),new Map<string,Entity>()] as const;
  const quotes=[first,second] as const;
  for(const hit of lexical){
   budget.tick();
   if(hit.kind!=='entity')continue;
   const i=quotes.findIndex(q=>hit.start>q.start&&hit.end<q.end);
   if(!hit.quoted||!hit.entityRef||i<0)return null;
   const q=quotes[i]!;
   if(hit.start!==q.start+1||hit.end!==q.end-1)continue;
   if(hit.key!==role)return null;
   const item=table.get(role)?.get(hit.entityRef);
   if(!item)return null;
   subjects[i]!.set(item.id,item);
  }
  function exact(i:0|1):ComparisonEntity|null{
   const q=quotes[i],hits=subjects[i],item=hits.size===1?hits.values().next().value!:null;
   const name=text.slice(q.start+1,q.end-1);
   if(!item?.exactName||item.name!==name||!comparisonUuid.test(item.id)||
      role==='category'&&(item.parentId||item.financeRole!=='expense')||!name||name!==name.trim()||name.length>120||
      comparisonUuid.test(name)||/[\p{Cc}\p{Cf}]/u.test(name))return null;
   return {id:item.id,name,quote:{start:q.start,end:q.end}};
  }
  const a=exact(0),b=exact(1);
  if(!a||!b||a.id===b.id)return null;
  const pair=freezeRecognitionValue({role,operands:[a,b] as const});
  expenseComparisonPairs.set(pair,source);
  return pair;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function isIssuedRecognitionCatalogExactExpenseComparisonPair(pair:RecognitionCatalogExactExpenseComparisonPair,source:RecognitionExtractionSource){
 return expenseComparisonPairs.get(pair)===source&&isIssuedRecognitionCatalogSource(source);
}

/** Source-side witness for a registered role followed by an exact quoted
 * canonical name. Not a task, positive filter, or permit. The authorization
 * and source fences must still hold when an ID is materialized by C04. */
export function bindRecognitionCatalogNames(source: RecognitionExtractionSource, frame: RecognitionSourceFrame,
  budget: RecognitionWorkBudget) {
  const rows = authorizedNames.get(source);
  if (!rows || !isIssuedRecognitionExtractionSource(source) ||
      source.frame.requestId !== frame.requestId || source.frame.sourceDigest !== frame.sourceDigest ||
      source.frame.basisDigest !== frame.basisDigest) return unresolvedRecognitionNames(frame, 'unissued_catalog_source');
  const extraction = source.evidence;
  const original = extraction.text;
  try {
    const labels = new Map<number, Map<string, Span>>();
    const names = new Map<number, typeof extraction.lexical[number][]>();
    // A role word overlapping an authorized, unquoted name can itself be
    // part of that name. Coverage must not promote it to a role anchor.
    const occupied = new Int32Array(original.length + 1);
    for (const hit of extraction.lexical) {
      budget.tick();
      if (hit.kind === 'entity' && hit.quoted) {
        const bucket = names.get(hit.start);
        if (bucket) bucket.push(hit); else names.set(hit.start, [hit]);
      } else if (hit.kind === 'entity' && !hit.quoted) {
        occupied[hit.start]!++; occupied[hit.end]!--;
      } else if (!hit.quoted && (hit.kind === 'role' || hit.kind === 'field')) {
        let group = labels.get(hit.end);
        if (!group) { group = new Map(); labels.set(hit.end, group); }
        const previous = group.get(hit.key);
        if (!previous || hit.start < previous.start) group.set(hit.key, { start: hit.start, end: hit.end });
      }
    }
    let depth = 0, count = 0;
    for (let i = 0; i < original.length; i++) {
      budget.tick(); depth += occupied[i]!; count += Number(depth > 0); occupied[i] = count;
    }
    const mentions: Mention[] = [];
    let outerEnd = 0;
    for (const token of extraction.syntax) {
      budget.tick();
      if (token.kind !== 'quote' || token.start < outerEnd) continue;
      outerEnd = token.end;
      let boundary = token.start;
      while (boundary && /[ \t\u00a0\u202f]/u.test(original[boundary - 1]!)) { budget.tick(); boundary--; }
      if (boundary === token.start) continue;
      const label = labels.get(boundary);
      // A raw dictionary collision is not independent proof of a role.
      if (label?.size !== 1) continue;
      const [key, anchor] = label.entries().next().value!;
      if (!roles.has(key) || occupied[anchor.end - 1]! !== (anchor.start ? occupied[anchor.start - 1]! : 0)) continue;
      const role = key as Role, name = { start: token.start + 1, end: token.end - 1 };
      const quote = { start: token.start, end: token.end };
      const targets = new Set<string>();
      for (const hit of names.get(name.start) ?? []) {
        budget.tick();
        if (hit.end === name.end && hit.key === role && hit.entityRef) targets.add(hit.entityRef);
      }
      const rawName = original.slice(name.start, name.end);
      const unique = targets.size === 1 ? rows.get(role)?.get(targets.values().next().value!) : undefined;
      // Normalization is for searching. A folded near-match alone cannot bind
      // an ID. Do not select the exact-spelling row out of a folded collision.
      if (unique?.exactName && unique.name === rawName && (!unique.parentId || rows.get('category')?.has(unique.parentId))) {
        mentions.push({ role, anchor, quote, name, status: 'bound_name', entityId: unique.id,
          ...(unique.parentId ? { parentId: unique.parentId } : {}) });
      } else mentions.push({ role, anchor, quote, name, status: targets.size > 1 ? 'ambiguous_name' : 'unresolved_name' });
    }
    return freezeRecognitionValue({ ...nameFrame(frame), scanComplete: true as const, mentions });
  } catch (error) {
    if (error instanceof RecognitionWorkLimit) return unresolvedRecognitionNames(frame, 'work_limit');
    throw error;
  }
}

/** Closed metadata pair only. A matching subcategory name under another
 * parent can never fill this operand. No changes to unqualified name binding. */
export function bindRecognitionCatalogExpenseSubcategoryPair(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
  const rows=authorizedNames.get(source);
  if(!rows||!isIssuedRecognitionExtractionSource(source))return null;
  const names=bindRecognitionCatalogNames(source,source.frame,budget);
  const [child,parent]=names.mentions;
  if(!names.scanComplete||names.mentions.length!==2||child?.role!=='subcategory'||parent?.role!=='category'||
     parent.status!=='bound_name'||parent.parentId!==undefined)return null;
  const root=rows.get('category')?.get(parent.entityId);
  if(!root?.exactName||root.financeRole!=='expense'||root.parentId)return null;
  const subjects=new Map<string,Entity>();
  const exactParent=new Set<string>();
  for(const hit of source.evidence.lexical){
    budget.tick();
    if(hit.kind!=='entity')continue;
    if(!hit.quoted||!hit.entityRef)return null;
    if(hit.start>=child.name.start&&hit.end<=child.name.end){
      if(hit.start!==child.name.start||hit.end!==child.name.end)continue;
      if(hit.key!=='subcategory')return null;
      const entry=rows.get('subcategory')?.get(hit.entityRef);
      if(entry?.parentId===root.id)subjects.set(entry.id,entry);
    }else if(hit.start>=parent.name.start&&hit.end<=parent.name.end){
      if(hit.start===parent.name.start&&hit.end===parent.name.end){
        if(hit.key!=='category')return null;
        exactParent.add(hit.entityRef);
      }
    }else return null;
  }
  if(subjects.size!==1||exactParent.size!==1||!exactParent.has(root.id))return null;
  const leaf=subjects.values().next().value!;
  if(!leaf.exactName||leaf.financeRole!=='expense'||source.evidence.text.slice(child.name.start,child.name.end)!==leaf.name)return null;
  return freezeRecognitionValue({parent:{id:root.id,name:root.name,anchor:parent.anchor,quote:parent.quote},
    child:{id:leaf.id,name:leaf.name,anchor:child.anchor,quote:child.quote}});
}

/** A generic metadata request for a category may also name a leaf. It does
 * not select financial rows. A full-span collision across these roles (or
 * with another entity role) stays unresolved, even if one spelling is exact. */
export function bindRecognitionCategoryChildrenTarget(source:RecognitionExtractionSource,quote:Span,budget:RecognitionWorkBudget){
 return bindRecognitionCatalogMetadataTarget(source,quote,budget);
}

/** A surrounding bound merchant literal may be detached from category name
 * lookup but cannot introduce a second category operand. It is not a trusted
 * catalog role and must subsequently match the current stored merchant exactly. */
export function bindRecognitionCategoryOriginTarget(source:RecognitionExtractionSource,merchant:Span,quote:Span,budget:RecognitionWorkBudget){
 return bindRecognitionCatalogMetadataTarget(source,quote,budget,merchant);
}
function bindRecognitionCatalogMetadataTarget(source:RecognitionExtractionSource,quote:Span,budget:RecognitionWorkBudget,merchant?:Span){
 const table=authorizedNames.get(source);
 if(!table||!isIssuedRecognitionExtractionSource(source)||source.evidence.syntax.length!==(merchant?2:1))return null;
 const syntax=source.evidence.syntax[merchant?1:0],first=source.evidence.syntax[0];
 if(syntax?.kind!=='quote'||syntax.start!==quote.start||syntax.end!==quote.end||merchant&&
    (first?.kind!=='quote'||first.start!==merchant.start||first.end!==merchant.end||merchant.end>=quote.start))return null;
 const start=quote.start+1,end=quote.end-1,original=source.evidence.text.slice(start,end);
 const hits=new Map<string,Entity>();
 for(const row of source.evidence.lexical){
  budget.tick();
  if(row.kind!=='entity')continue;
  if(merchant&&row.quoted&&row.start>merchant.start&&row.end<merchant.end)continue;
  if(!row.quoted||row.start<start||row.end>end||!row.entityRef)return null;
  if(row.start!==start||row.end!==end)continue;
  if(row.key!=='category'&&row.key!=='subcategory')return null;
  const entity=table.get(row.key)?.get(row.entityRef);
  if(!entity)return null;
  hits.set(row.key+'|'+entity.id,entity);
 }
 if(hits.size!==1)return null;
 const item=hits.values().next().value!;
 if(!item.exactName||item.name!==original||item.role==='subcategory'&&(!item.parentId||!table.get('category')?.has(item.parentId))||
  item.role==='category'&&item.parentId)return null;
 return freezeRecognitionValue({id:item.id,name:item.name,parentId:item.parentId??null});
}

/** One closed quarter-report subject, bound to the current catalog. Exact
 * quoted spelling is used verbatim; bare dative plural may map to a single
 * canonical one-word plural name. No fuzzy alias or ID from the source. */
export function bindRecognitionQuarterExpenseRoot(source:RecognitionExtractionSource,name:Span,quoted:boolean,budget:RecognitionWorkBudget){
 const table=authorizedNames.get(source);
 if(!table||!isIssuedRecognitionExtractionSource(source)||name.start<0||name.end<=name.start||name.end>source.evidence.text.length)return null;
 const raw=source.evidence.text.slice(name.start,name.end);
 const fold=(s:string)=>s.normalize('NFC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/[ \t\u00a0\u202f]+/gu,' ').trim();
 const request=fold(raw),candidates:Entity[]=[];
 for(const rows of table.values())for(const row of rows.values()){
  budget.tick();const canonical=fold(row.name);
  const stem=canonical.slice(0,-1),suffix=canonical.endsWith('ы')||/[гкхжчшщ]$/u.test(stem)?'ам':'ям';
  const dative=!quoted&&row.role==='category'&&/^[а-я]{3,}[ыи]$/u.test(canonical)&&stem+suffix===request;
  if(quoted?row.name===raw||canonical===request:canonical===request||dative)candidates.push(row);
 }
 const row=candidates.length===1?candidates[0]:undefined;
 if(!row||row.role!=='category'||row.parentId||!row.exactName||row.financeRole!=='expense'||quoted&&row.name!==raw)return null;
 return freezeRecognitionValue({id:row.id,label:row.name});
}
