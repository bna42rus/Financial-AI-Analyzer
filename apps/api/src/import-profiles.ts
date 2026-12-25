import type {PoolClient} from 'pg';
import {merchantSourceSanitizer,sourceProfiles} from '../../../packages/imports/src/safe-source.ts';

export async function genericTableStorageAvailable(db:PoolClient):Promise<boolean>{
 return (await db.query("SELECT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('finance.ingestion_file') AND conname='ingestion_named_bank_v1' AND contype='c' AND convalidated AND position('named:' in pg_get_constraintdef(oid))>0) AND NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('finance.ingestion_file') AND conname='ingestion_file_bank_check') AS ok")).rows[0].ok===true;
}
/** Code support alone is insufficient: a partially updated database must not
 * advertise a profile whose closed evidence constraint cannot persist it. */
export async function merchantSourceStorageAvailable(db:PoolClient):Promise<boolean>{
 const r=await db.query<{supported:boolean}>("SELECT position('textEvidence' IN pg_get_constraintdef(oid))>0 AS supported FROM pg_constraint WHERE conrelid=to_regclass('finance.ingestion_row') AND conname='finite_source_evidence'");
 return r.rows[0]?.supported===true;
}
export async function availableSourceProfiles(db:PoolClient){
 return await merchantSourceStorageAvailable(db)?[...sourceProfiles]:sourceProfiles.filter(p=>p!==merchantSourceSanitizer);
}

export async function statementPeriodStorageAvailable(db:PoolClient):Promise<boolean>{
 const r=await db.query<{supported:boolean}>("SELECT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('finance.ingestion_file') AND conname='ingestion_statement_period') AS supported");
 return r.rows[0]?.supported===true;
}

export async function statementPeriodV2StorageAvailable(db:PoolClient):Promise<boolean>{
 const r=await db.query<{supported:boolean}>("SELECT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('finance.ingestion_file') AND conname='ingestion_statement_period_v2') AS supported");
 return r.rows[0]?.supported===true;
}

export async function statementTotalsStorageAvailable(db:PoolClient):Promise<boolean>{
 const r=await db.query<{supported:boolean}>("SELECT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('finance.ingestion_file') AND conname='ingestion_statement_totals') AS supported");
 return r.rows[0]?.supported===true;
}

/** Read all flags from one fresh catalog snapshot. They choose the available
 * columns only; no capability flag is evidence of period coverage. */
export async function statementCoverageCapabilities(db:PoolClient){
 const {rows:[row]}=await db.query<{period:boolean;assigned_account:boolean;totals:boolean}>(`
  SELECT COALESCE(bool_or(conname='ingestion_statement_period'),false) AS period,
         COALESCE(bool_or(conname='ingestion_statement_period_v2'),false) AS assigned_account,
         COALESCE(bool_or(conname='ingestion_statement_totals'),false) AS totals
  FROM pg_catalog.pg_constraint
  WHERE conrelid=to_regclass('finance.ingestion_file')
    AND conname IN ('ingestion_statement_period','ingestion_statement_period_v2','ingestion_statement_totals')`);
 return {period:row?.period===true,extended:row?.assigned_account===true,totals:row?.totals===true};
}
