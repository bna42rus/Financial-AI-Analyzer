/** In an existing authenticated transaction: PostgreSQL role, scoped GUC,
 * all three real exclusive advisory locks, and an enforced fixed claim. */
export const recognitionFixedClaimTrigger=`EXISTS(SELECT 1 FROM pg_catalog.pg_trigger tr
 WHERE tr.tgrelid='finance.analyzer_task_request'::regclass
  AND tr.tgname='fixed_claim' AND tr.tgtype=19 AND NOT tr.tgisinternal AND tr.tgenabled IN ('O','A')
  AND tr.tgfoid=pg_catalog.to_regprocedure('finance.fixed_task_claim()'))`;
export const recognitionPendingLockedScope=`current_user='finance_api' AND current_setting('app.user_id',true)=$1 AND NOT EXISTS (
 SELECT 1 FROM (VALUES (hashtextextended('access-cycle:'||$1,0)),(hashtextextended('finance-workspace:'||$1,0)),
  (hashtextextended('analyzer-chat:'||$1||':'||$2::uuid::text,0))) AS wanted(k)
 WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_locks l
  WHERE l.locktype='advisory' AND l.pid=pg_backend_pid() AND l.granted AND l.mode='ExclusiveLock' AND l.objsubid=1
   AND l.classid::bigint=((wanted.k >> 32) & 4294967295::bigint) AND l.objid::bigint=(wanted.k & 4294967295::bigint))
)`;
