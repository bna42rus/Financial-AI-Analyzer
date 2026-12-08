/** Privileged preparation only: no provider, paid calls or HTTP. This
 * function is also exercised against an isolated PostgreSQL by CI. */
import type {PoolClient} from 'pg';
import {starterCategories} from '../../../packages/finance-core/src/starter.ts';
import {prepareFinance,financeView} from './finance.ts';
import {financeProfile} from './finance-profile.ts';
import {seedAnalyzerStandardLedger,seedAnalyzerStandardBudgets,seedAnalyzerGoalHistory,seedAnalyzerCreditLedger} from './analyzer-standard-ledger.ts';
import {makeAcceptanceSeal,makeGoalHistoryAcceptanceSeal,makeCreditAcceptanceSeal} from './analyzer-acceptance-seal.ts';
import type {SealedDataSet} from './analyzer-acceptance-seal.ts';

export async function prepareStandardAcceptance(db:PoolClient,userId:string,sourceSha256:string,dataSet:SealedDataSet='standard_ledger',now=new Date()){
 if(dataSet!=='standard_ledger'&&dataSet!=='goal_history'&&dataSet!=='credit_ledger')throw Error('ACCEPTANCE_DATASET_INVALID');
 const workspace=await prepareFinance(db,userId);
 // Refuse existing history, even if a user deleted their financial records.
 const existing=(await db.query(`SELECT 1 WHERE EXISTS(SELECT 1 FROM finance.transaction WHERE user_id=$1)
  OR EXISTS(SELECT 1 FROM finance.account WHERE user_id=$1)
  OR EXISTS(SELECT 1 FROM finance.counterparty WHERE user_id=$1)
  OR EXISTS(SELECT 1 FROM finance.rule WHERE user_id=$1)
  OR EXISTS(SELECT 1 FROM finance.budget WHERE user_id=$1)
  OR EXISTS(SELECT 1 FROM finance.obligation WHERE user_id=$1)
  OR EXISTS(SELECT 1 FROM finance.ingestion_batch WHERE user_id=$1)
  OR EXISTS(SELECT 1 FROM finance.action WHERE user_id=$1)
  OR EXISTS(SELECT 1 FROM finance.analyzer_chat WHERE user_id=$1)`,[userId])).rowCount;
 if(existing||workspace.revision!=='0')throw Error('ACCEPTANCE_FRESH_DEDICATED_WORKSPACE_REQUIRED');
 const first=await financeView(db,userId);
 const rootNames=new Map(first.categories.filter(c=>c.parentId===null).map(c=>[c.id,c.name]));
 const actual=first.categories.map(c=>[c.role,c.parentId===null?'':rootNames.get(c.parentId),c.name].join('\0')).sort();
 const expected=(['expense','income'] as const).flatMap(role=>starterCategories[role].flatMap(([root,...children])=>[
  [role,'',root].join('\0'),...children.map(child=>[role,root,child].join('\0')),
 ])).sort();
 if(first.categories.some(c=>c.hidden)||JSON.stringify(actual)!==JSON.stringify(expected)||Object.keys(first.categoryBindings??{}).length)
  throw Error('ACCEPTANCE_STARTER_CATEGORIES_REQUIRED');
 await financeProfile(db,userId,{timezone:'Europe/Moscow',followsDevice:false});
 if(dataSet==='goal_history')return makeGoalHistoryAcceptanceSeal(db,userId,sourceSha256,await seedAnalyzerGoalHistory(db,userId,now),now);
 if(dataSet==='credit_ledger')return makeCreditAcceptanceSeal(db,userId,sourceSha256,[...(await seedAnalyzerCreditLedger(db,userId)).values()],now);
 const labels=await seedAnalyzerStandardLedger(db,userId);
 await seedAnalyzerStandardBudgets(db,userId);
 return makeAcceptanceSeal(db,userId,sourceSha256,[...labels.values()]);
}
