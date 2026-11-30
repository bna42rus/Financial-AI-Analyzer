import type {PoolClient} from 'pg';
import type {BudgetReadRequest,BudgetReadExecution,BudgetView} from '../../../packages/analyzer/src/budget-read.ts';
import {evaluateBudgetRead} from '../../../packages/analyzer/src/budget-evaluation.ts';
import {connectedDependencies} from '../../../packages/analyzer/src/dependencies.ts';
import {operationsDataset} from './operations.ts';
import {budgetRows} from './budgets.ts';

export async function readAnalyzerBudgets(db:PoolClient,userId:string,request:BudgetReadRequest,now:Date,view:BudgetView='actual'):Promise<BudgetReadExecution>{
 const data=await operationsDataset(db,userId),all=await budgetRows(db,userId);
 const result=evaluateBudgetRead(data,all,request,now,view);
 return {...result,dependencyIds:connectedDependencies(result.dependencyIds,data.links)};
}
