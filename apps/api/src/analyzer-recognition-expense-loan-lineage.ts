import { isDeepStrictEqual as same } from 'node:util';
import { connectedDependencies } from '../../../packages/analyzer/src/dependencies.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { createOperationSelector } from '../../../packages/finance-core/src/operations.ts';
import type { DayRange } from '../../../packages/finance-core/src/statement-coverage.ts';
import type { operationsDataset } from './operations.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonValue } from './analyzer-recognition-wire.ts';

type Dataset = Awaited<ReturnType<typeof operationsDataset>>;

/** Existing sum reads the effective selector and every connected dependency.
 * Recompute that precise ID closure from the currently locked database view,
 * then hash types/amounts/allocations/import linkage, never labels or raw rows.
 * The digest is evidence of equality, not a way to authorize a data source. */
export function recognitionExpenseLoanContributorDigest(
  dataset:Dataset, range:DayRange, ids:readonly string[], budget:RecognitionWorkBudget,
):string|null{
  budget.tick(ids.length+dataset.operations.length+dataset.links.length+1);
  const remaining=new Set(ids);
  if(!remaining.size||remaining.size!==ids.length)return null;
  const selection=createOperationSelector(dataset.operations,dataset.state)(range).map(row=>row.id);
  if(!same([...remaining].sort(),connectedDependencies(selection,dataset.links).sort()))return null;
  const rows:JsonValue[][]=[];
  for(const operation of dataset.operations){
    if(!remaining.delete(operation.id))continue;
    const imports=operation.imports??[],parts=operation.parts;
    budget.tick(1+parts.length+imports.length*Math.max(1,Math.ceil(Math.log2(imports.length))));
    const trace=imports.map(r=>[r.fileId,r.batchId]).sort(([a,x],[b,y])=>a!.localeCompare(b!)||x!.localeCompare(y!));
    rows.push([operation.id,operation.accountId,operation.date,operation.postedDate??null,operation.amountMinor,
      operation.analyticsRole,operation.decompositionActive,operation.unresolvedMinor,operation.neutralMinor,operation.excludedMinor,
      operation.financialContract??null,parts,operation.componentTypes??{},operation.allocationKinds??{},trace]);
  }
  if(remaining.size)return null;
  budget.tick(rows.length*Math.max(1,Math.ceil(Math.log2(rows.length))));
  return recognitionDigest(rows.sort(([a],[b])=>String(a).localeCompare(String(b))));
}
