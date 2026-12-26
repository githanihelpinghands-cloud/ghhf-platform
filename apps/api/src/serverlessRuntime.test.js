import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyManagedRuntime } from './serverlessRuntime.js';

const baseEnv = {
  DATABASE_URL: 'postgresql://app_role:pw@localhost/ghhf_live',
  EXPECTED_DATABASE: 'ghhf_live',
  EXPECTED_RUNTIME_ROLE: 'app_role',
  JWT_SECRET: '01234567890123456789012345678901',
  VERCEL: '1',
};

function mockQuery(state) {
  return async () => ({ rows: [state] });
}

const validState = {
  database_name: 'ghhf_live',
  effective_role: 'app_role',
  login_role: 'app_role',
  rolsuper: false,
  rolcreaterole: false,
  rolcreatedb: false,
  rolreplication: false,
  rolbypassrls: false,
  has_memberships: false,
  fresh_installation: true,
  finance_ready: true,
  flags_locked: true,
};

test('verifyManagedRuntime accepts internal and live finance enabled with payment gateway locked', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const result = await verifyManagedRuntime(mockQuery(validState), env);
  assert.deepStrictEqual(result, validState);
});

test('RUNTIME_ENV_INCOMPLETE: missing DATABASE_URL', async (t) => {
  const env = { ...baseEnv, DATABASE_URL: undefined, CLIENT_ORIGINS: 'https://example.com' };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(validState), env),
    (err) => err.code === 'RUNTIME_ENV_INCOMPLETE'
  );
});

test('RUNTIME_ENV_INCOMPLETE: wrong EXPECTED_DATABASE', async (t) => {
  const env = { ...baseEnv, EXPECTED_DATABASE: 'ghhf_wrong', CLIENT_ORIGINS: 'https://example.com' };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(validState), env),
    (err) => err.code === 'RUNTIME_ENV_INCOMPLETE'
  );
});

test('RUNTIME_ENV_INCOMPLETE: wrong EXPECTED_RUNTIME_ROLE', async (t) => {
  const env = { ...baseEnv, EXPECTED_RUNTIME_ROLE: 'wrong_role', CLIENT_ORIGINS: 'https://example.com' };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(validState), env),
    (err) => err.code === 'RUNTIME_ENV_INCOMPLETE'
  );
});

test('RUNTIME_ENV_INCOMPLETE: missing JWT_SECRET', async (t) => {
  const env = { ...baseEnv, JWT_SECRET: undefined, CLIENT_ORIGINS: 'https://example.com' };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(validState), env),
    (err) => err.code === 'RUNTIME_ENV_INCOMPLETE'
  );
});

test('RUNTIME_ENV_INCOMPLETE: JWT_SECRET too short', async (t) => {
  const env = { ...baseEnv, JWT_SECRET: 'short', CLIENT_ORIGINS: 'https://example.com' };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(validState), env),
    (err) => err.code === 'RUNTIME_ENV_INCOMPLETE'
  );
});

test('RUNTIME_ENV_INCOMPLETE: configuredBrowserOrigins throws', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'not-a-url' };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(validState), env),
    (err) => err.code === 'RUNTIME_ENV_INCOMPLETE'
  );
});

test('RUNTIME_ENV_INCOMPLETE: no configured browser origins', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: '' };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(validState), env),
    (err) => err.code === 'RUNTIME_ENV_INCOMPLETE'
  );
});

test('DATABASE_CONNECTION_FAILED: query throws', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const failingQuery = async () => { throw new Error('connection refused'); };
  await assert.rejects(
    verifyManagedRuntime(failingQuery, env),
    (err) => err.code === 'DATABASE_CONNECTION_FAILED'
  );
});

test('DATABASE_CONNECTION_FAILED: no state returned', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  await assert.rejects(
    verifyManagedRuntime(async () => ({ rows: [] }), env),
    (err) => err.code === 'DATABASE_CONNECTION_FAILED'
  );
});

test('DATABASE_IDENTITY_MISMATCH: wrong database_name', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, database_name: 'ghhf_wrong' };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'DATABASE_IDENTITY_MISMATCH'
  );
});

test('DATABASE_IDENTITY_MISMATCH: wrong effective_role', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, effective_role: 'wrong_role' };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'DATABASE_IDENTITY_MISMATCH'
  );
});

test('DATABASE_IDENTITY_MISMATCH: wrong login_role', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, login_role: 'wrong_role' };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'DATABASE_IDENTITY_MISMATCH'
  );
});

test('DATABASE_ROLE_PRIVILEGE_MISMATCH: rolsuper true', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, rolsuper: true };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'DATABASE_ROLE_PRIVILEGE_MISMATCH'
  );
});

test('DATABASE_ROLE_PRIVILEGE_MISMATCH: rolcreaterole true', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, rolcreaterole: true };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'DATABASE_ROLE_PRIVILEGE_MISMATCH'
  );
});

test('DATABASE_ROLE_PRIVILEGE_MISMATCH: rolcreatedb true', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, rolcreatedb: true };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'DATABASE_ROLE_PRIVILEGE_MISMATCH'
  );
});

test('DATABASE_ROLE_PRIVILEGE_MISMATCH: rolreplication true', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, rolreplication: true };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'DATABASE_ROLE_PRIVILEGE_MISMATCH'
  );
});

test('DATABASE_ROLE_PRIVILEGE_MISMATCH: rolbypassrls true', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, rolbypassrls: true };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'DATABASE_ROLE_PRIVILEGE_MISMATCH'
  );
});

test('DATABASE_ROLE_PRIVILEGE_MISMATCH: has_memberships true', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, has_memberships: true };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'DATABASE_ROLE_PRIVILEGE_MISMATCH'
  );
});

test('INSTALLATION_MARKER_MISMATCH: fresh_installation false', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, fresh_installation: false };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'INSTALLATION_MARKER_MISMATCH'
  );
});

test('FINANCIAL_LOCK_MISMATCH: internal finance configuration rejected', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, finance_ready: false };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'FINANCIAL_LOCK_MISMATCH'
  );
});

for (const value of [undefined, null, 1, 'true']) {
  test(`FINANCIAL_LOCK_MISMATCH: readiness must be a database boolean (${String(value)})`, async () => {
    const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
    await assert.rejects(
      verifyManagedRuntime(mockQuery({ ...validState, finance_ready: value }), env),
      (err) => err.code === 'FINANCIAL_LOCK_MISMATCH'
    );
  });
}

test('FEATURE_FLAGS_NOT_LOCKED: flags_locked false', async (t) => {
  const env = { ...baseEnv, CLIENT_ORIGINS: 'https://example.com' };
  const state = { ...validState, flags_locked: false };
  await assert.rejects(
    verifyManagedRuntime(mockQuery(state), env),
    (err) => err.code === 'FEATURE_FLAGS_NOT_LOCKED'
  );
});
