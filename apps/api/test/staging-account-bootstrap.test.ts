import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { digest, envelope, verifyPassword } from '../src/crypto.ts';
import { register } from '../src/registration.ts';
import { createServer } from '../src/server.ts';
import { postgresFixture } from './postgres.ts';

const directory = '../../../scripts/staging-account-bootstrap/';
const { registerAccount } = createRequire(import.meta.url)(directory + 'register.cjs');
const sql = await readFile(new URL(directory + 'prepare.sql', import.meta.url), 'utf8');

test('staging bootstrap activates three distinct Test accounts through server registration, safely resumes, and sends no mail', async () => {
  const pg = await postgresFixture({ name: 'finance_staging' });
  const owner = await pg.owner.connect();
  const client = await pg.finance.connect();
  const origin = 'https://app.example.test';
  const server = await createServer({ profile: 'finance', pool: pg.finance, origin,
    baseURL: 'https://api.example.test', authSecret: randomBytes(32).toString('hex'),
    wrappingKey: randomBytes(32), environment: 'test' });
  const seal = envelope(randomBytes(32));
  const random = (bytes: number) => randomBytes(bytes).toString('hex');
  const input = (dataset: string) => ({
    dataset, email: dataset.replaceAll('_', '-') + '-' + random(16) + '@cashneuro.invalid',
    grant: 'manual:bootstrap:' + random(16), invite: 'bootstrap:' + random(16),
    password: 'Aa1!' + random(32), invitationToken: random(32), proofToken: random(32),
  });
  async function prepare(value: ReturnType<typeof input>) {
    const { dataset, email, grant, invite, invitationToken, proofToken } = value;
    await owner.query('BEGIN');
    try {
      await owner.query("SELECT set_config('cashneuro.bootstrap_input',$1,true)", [JSON.stringify({
        dataset, email, grant, invite, invitationDigest: digest(invitationToken), proofDigest: digest(proofToken),
      })]);
      const results = await owner.query(sql) as unknown as { rows: { current_setting: string }[] }[];
      const evidence = results.at(-1)?.rows[0];
      assert.ok(evidence);
      await owner.query('COMMIT');
      return evidence.current_setting;
    } catch (error) {
      await owner.query('ROLLBACK');
      throw error;
    }
  }

  try {
    await assert.rejects(prepare(input('standard_ledger')), { message: 'STAGING_BOOTSTRAP_SCOPE_DENIED' });
    await assert.rejects(prepare({ ...input('goal_history'), email: 'person@example.test' }),
      { message: 'STAGING_BOOTSTRAP_SCOPE_DENIED' });
    for (const dataset of ['goal_history', 'credit_ledger', 'empty_workspace']) {
      const account = input(dataset);
      assert.equal(await prepare(account), 'pending');
      // Resume a pending journal even if its first proof and invitation expired.
      await owner.query("UPDATE commerce.invitation SET expires_at=now()-interval '1 minute',state='expired' WHERE id=$1", [account.invite]);
      await owner.query("UPDATE access.registration_proof SET expires_at=now()-interval '1 minute' WHERE invitation_id=$1", [account.invite]);
      assert.equal(await prepare(account), 'pending');
      await assert.rejects(registerAccount(client, { ...account, proofToken: random(32) }, register, seal),
        { code: 'INVALID_REGISTRATION_PROOF' });
      await assert.rejects(registerAccount(owner, account, register, seal),
        { message: 'STAGING_BOOTSTRAP_SCOPE_DENIED' });
      await registerAccount(client, account, register, seal);
      assert.equal(await prepare(account), 'registered');
      assert.equal(await prepare(account), 'registered');
      await assert.rejects(prepare({ ...input(dataset), email: account.email }),
        { message: 'STAGING_BOOTSTRAP_IDENTITY_CONFLICT' });
      const { rows: [user] } = await owner.query(`
        SELECT u.email_verified, a.password, g.access_type, g.state, s.status, c.quota_policy,
               i.state AS invitation, p.consumed_at IS NOT NULL AS proof_consumed
        FROM identity.auth_user u
        JOIN identity.auth_account a ON a.user_id=u.id AND a.provider_id='credential'
        JOIN identity.security_state s ON s.user_id=u.id
        JOIN commerce.access_cycle c ON c.user_id=u.id
        JOIN commerce.manual_grant g ON g.user_id=u.id
        JOIN commerce.invitation i ON i.manual_grant_id=g.id
        JOIN access.registration_proof p ON p.invitation_id=i.id
        WHERE u.email=$1 AND g.id=$2
      `, [account.email, account.grant]);
      assert.equal(user.email_verified, true);
      assert.equal(await verifyPassword(account.password, user.password), true);
      assert.equal(user.access_type, 'Test');
      assert.equal(user.state, 'active');
      assert.equal(user.status, 'active');
      assert.deepEqual(user.quota_policy, { source: 'override', limit: 10000 });
      assert.equal(user.invitation, 'used');
      assert.equal(user.proof_consumed, true);
      const login = await server.fastify.inject({ method: 'POST', url: '/auth/sign-in/email',
        headers: { origin }, payload: { email: account.email, password: account.password } });
      assert.equal(login.statusCode, 200);
    }
    const { rows: [counts] } = await owner.query(`SELECT
      (SELECT count(*)::int FROM identity.auth_user) AS users,
      (SELECT count(*)::int FROM commerce.manual_grant) AS grants,
      (SELECT count(*)::int FROM identity.outbox) AS identity_mail,
      (SELECT count(*)::int FROM access.outbox) AS access_mail,
      (SELECT count(*)::int FROM control.outbox) AS control_mail`);
    assert.deepEqual(counts, { users: 3, grants: 3, identity_mail: 0, access_mail: 0, control_mail: 0 });
    const normalMail = await owner.query(`INSERT INTO identity.outbox
      (id,kind,sealed_payload,source_scope,subject_id,recipient)
      VALUES(gen_random_uuid(),'security_login','fixture','finance','other-user',$1)`,
      [input('goal_history').email]);
    assert.equal(normalMail.rowCount, 1, 'a matching address alone cannot suppress notification');
  } finally {
    await server.close();
    client.release();
    owner.release();
    await pg.close();
  }
});
