/** Offline 10A only. Gives an actual empty synthetic workspace its own
 * attested dataset. Never used to authorize a deployed/paid acceptance. */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { financeView } from '../src/finance.ts';
import { stableJSON } from '../src/finance-history.ts';
import { financialTimezonePreference } from '../src/finance-profile.ts';
import { starterCategories } from '../../../packages/finance-core/src/starter.ts';

/** The caller must be the verified disposable fixture actor in a guarded
 * workspace transaction. Check the same full emptiness again after each turn. */
export async function inspectPublic10aEmpty(db:PoolClient,actor:string,sourceSha256:string){
  const found=(await db.query(`SELECT
    EXISTS(SELECT 1 FROM finance.transaction WHERE user_id=$1) OR
    EXISTS(SELECT 1 FROM finance.source_observation WHERE user_id=$1) OR
    EXISTS(SELECT 1 FROM finance.component WHERE user_id=$1) OR
    EXISTS(SELECT 1 FROM finance.link WHERE user_id=$1) OR
    EXISTS(SELECT 1 FROM finance.account WHERE user_id=$1) OR
    EXISTS(SELECT 1 FROM finance.counterparty WHERE user_id=$1) OR
    EXISTS(SELECT 1 FROM finance.rule WHERE user_id=$1) OR
    EXISTS(SELECT 1 FROM finance.budget WHERE user_id=$1) OR
    EXISTS(SELECT 1 FROM finance.obligation WHERE user_id=$1) OR
    EXISTS(SELECT 1 FROM finance.ingestion_batch WHERE user_id=$1) OR
    EXISTS(SELECT 1 FROM finance.ingestion_file WHERE user_id=$1) OR
    EXISTS(SELECT 1 FROM finance.action WHERE user_id=$1) AS occupied`,[actor])).rows[0];
  const view=await financeView(db,actor),profile=await financialTimezonePreference(db,actor);
  if(!found || found.occupied || profile.timezone!=='Europe/Moscow' || profile.followsDevice ||
      view.revision!=='0' || Object.keys(view.categoryBindings??{}).length)return null;
  const parents=new Map(view.categories.filter(c=>c.parentId===null).map(c=>[c.id,c.name]));
  const actual=view.categories.map(c=>[c.role,c.parentId===null?'':parents.get(c.parentId),c.name].join('\0')).sort();
  const expected=(['expense','income'] as const).flatMap(role=>starterCategories[role].flatMap(([root,...children])=>[
    [role,'',root].join('\0'),...children.map(child=>[role,root,child].join('\0')),
  ])).sort();
  if(view.categories.some(c=>c.hidden) || stableJSON(actual)!==stableJSON(expected))return null;
  const snapshot={version:'cashneuro-public-10a-empty-fixture/1',sourceSha256, actor, generation:view.generation,
    revision:view.revision, timezone:profile.timezone, categoryTopology:actual};
  return {dataSet:'empty_workspace',workspaceTotal:0,generation:view.generation,revision:view.revision,
    sealSha256:createHash('sha256').update(stableJSON(snapshot)).digest('hex')} as const;
}
