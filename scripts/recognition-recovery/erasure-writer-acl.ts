/** Shared readback policy from the private pre-archive fixture. No privilege changes. */
type Rows = { rows: { valid?: boolean }[] };
type Catalog = { query(sql: string): Promise<Rows> };
export async function erasureWriterAclIntact(db: Catalog): Promise<boolean> {
 const {rows:[r]}=await db.query(`SELECT
  NOT (r.rolcanlogin OR r.rolbypassrls OR r.rolsuper OR r.rolinherit OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
   AND p.prosecdef AND p.proowner=r.oid
   AND NOT has_any_column_privilege(r.rolname,'finance.analyzer_message','SELECT')
   AND NOT has_column_privilege('finance_api','finance.analyzer_chat','erasure_revision','INSERT')
   AND NOT has_column_privilege('finance_api','finance.analyzer_chat','erasure_revision','UPDATE')
   AND NOT has_function_privilege('finance_api',p.oid,'EXECUTE')
   AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
   AND EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid='finance.analyzer_message'::regclass
    AND t.tgname='after_erased_messages' AND t.tgenabled IN ('O','A') AND NOT t.tgisinternal
    AND t.tgtype=8 AND t.tgoldtable='removed_analyzer_messages' AND t.tgfoid=p.oid) AS valid
  FROM pg_roles r CROSS JOIN pg_proc p
  WHERE r.rolname='analyzer_erasure_writer' AND p.oid=to_regprocedure('finance.advance_analyzer_chat_erasure_revision()')`);
 return r?.valid===true;
}
