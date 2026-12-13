'use strict';

const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');

const profiles = ['goal_history', 'credit_ledger', 'empty_workspace'];
const activationMail = 'INSERT INTO identity.outbox(id,kind,sealed_payload,source_scope,subject_id,expires_at,dedupe_key,recipient) VALUES($7,$1,$2,$3,$4,$5,$6,$8) ON CONFLICT DO NOTHING';
const api = '/srv/cashneuro/staging/backend-releases/6fd082a62bfa70b32d5bafba9daee322e27fcef4/apps/api';

async function registerAccount(client, input, register, seal) {
  const { dataset, email, password, invitationToken, proofToken } = input;
  if (!profiles.includes(dataset) ||
      !new RegExp('^' + dataset.replaceAll('_', '-') + '-[a-f0-9]{32}@cashneuro[.]invalid$').test(email) ||
      !/^Aa1![a-f0-9]{64}$/.test(password) || !/^[a-f0-9]{64}$/.test(invitationToken) ||
      !/^[a-f0-9]{64}$/.test(proofToken)) {
    throw Error('STAGING_BOOTSTRAP_SCOPE_DENIED');
  }

  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL statement_timeout='15s'");
    const { rows: [scope] } = await client.query('SELECT current_database() AS database, current_user AS role');
    if (scope.database !== 'finance_staging' || scope.role !== 'finance_api') {
      throw Error('STAGING_BOOTSTRAP_SCOPE_DENIED');
    }
    let suppressed = false;
    const db = {
      async query(sql, values) {
        if (sql === activationMail) {
          if (suppressed || values[0] !== 'access_activated' || values[2] !== 'finance' || values[7] !== email) {
            throw Error('STAGING_BOOTSTRAP_MAIL_SCOPE_DENIED');
          }
          suppressed = true;
          return { rowCount: 0, rows: [] };
        }
        // Fail closed on changes to the pinned registration's mail SQL.
        if (/\boutbox\b/i.test(sql)) throw Error('STAGING_BOOTSTRAP_MAIL_SCOPE_DENIED');
        return client.query(sql, values);
      },
    };
    const result = await register(db, {
      body: { invitationToken, proofToken, password, name: 'CashNeuro synthetic ' + dataset },
    }, seal);
    if (result.status !== 'registered' || !suppressed) throw Error('STAGING_BOOTSTRAP_REGISTRATION_INCOMPLETE');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function main() {
  if (process.getuid() === 0 || process.cwd() !== api) throw Error('STAGING_BOOTSTRAP_SCOPE_DENIED');
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const url = new URL(input.databaseUrl);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['127.0.0.1', 'localhost'].includes(url.hostname) ||
      url.port !== '5411' || url.pathname !== '/finance_staging' || url.username !== 'finance_api' ||
      url.search || url.hash) throw Error('STAGING_BOOTSTRAP_SCOPE_DENIED');

  const { Client } = createRequire(join(api, 'package.json'))('pg');
  const { register } = await import(pathToFileURL(join(api, 'src/registration.ts')).href);
  const { envelope } = await import(pathToFileURL(join(api, 'src/crypto.ts')).href);
  const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await registerAccount(client, input, register, envelope(randomBytes(32)));
  } finally {
    await client.end();
  }
  console.log('STAGING_BOOTSTRAP_IDENTITY_REGISTERED');
}

module.exports = { registerAccount };
if (require.main === module) main().catch(() => {
  console.error('STAGING_BOOTSTRAP_IDENTITY_FAILED');
  process.exitCode = 1;
});
