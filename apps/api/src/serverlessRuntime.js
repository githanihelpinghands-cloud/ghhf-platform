export const vercelRuntime = process.env.VERCEL === '1';

export function deferredWorkload(name) {
  return Object.assign(new Error(`${name} is deferred pending serverless qualification`), {
    status: 501, code: 'WORKLOAD_DEFERRED'
  });
}

export function configuredBrowserOrigins(env = process.env) {
  const values = (env.CLIENT_ORIGINS || env.CLIENT_ORIGIN || '').split(',').map(x => x.trim()).filter(Boolean);
  return new Set(values.map(value => {
    let url;
    try { url = new URL(value); } catch { throw new Error('Invalid browser origin configuration'); }
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
        (url.protocol !== 'https:' && !(env.VERCEL !== '1' && url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname)))) {
      throw new Error('Exact HTTPS browser origins required');
    }
    return url.origin;
  }));
}

export function poolOptions(env = process.env) {
  const serverless = env.VERCEL === '1';
  let connectionString = env.DATABASE_URL;
  if (serverless && connectionString) {
    let url;
    try { url = new URL(connectionString); } catch { throw new Error('Invalid database connection configuration'); }
    if (!['postgres:','postgresql:'].includes(url.protocol) || url.pathname !== '/ghhf_live') throw new Error('Fresh database target required');
    // Do not allow URL SSL options to replace the verified TLS configuration.
    for (const key of ['ssl','sslmode','sslcert','sslkey','sslrootcert','sslnegotiation','uselibpqcompat']) url.searchParams.delete(key);
    connectionString = url.toString();
  }
  return {
    connectionString, max: serverless ? 2 : 10, connectionTimeoutMillis: 5000,
    ...(serverless ? {ssl: {rejectUnauthorized: true}, idleTimeoutMillis: 10000, allowExitOnIdle: true} : {})
  };
}

export const MANAGED_READINESS_SQL = `
    SELECT current_database() AS database_name,current_user AS effective_role,session_user AS login_role,
      r.rolsuper,r.rolcreaterole,r.rolcreatedb,r.rolreplication,r.rolbypassrls,
      EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid) AS has_memberships,
      EXISTS(SELECT FROM ghhf_deployment.installation WHERE singleton AND release='fresh-20261223'
        AND NOT historical_records_imported) AS fresh_installation,
      EXISTS(SELECT FROM public.financial_settings WHERE id=1 AND internal_finance_enabled
        AND live_finance_enabled) AS finance_ready,
      EXISTS(SELECT FROM public.feature_flags WHERE code='LIVE_FINANCE' AND enabled)
        AND EXISTS(SELECT FROM public.feature_flags WHERE code='PAYMENT_GATEWAY' AND NOT enabled)
        AND NOT EXISTS(SELECT FROM public.feature_flags WHERE code<>'LIVE_FINANCE' AND enabled) AS flags_locked
    FROM pg_roles r WHERE r.rolname=current_user`;

export async function verifyManagedRuntime(query, env = process.env) {
  if (!env.DATABASE_URL || env.EXPECTED_DATABASE !== 'ghhf_live' || env.EXPECTED_RUNTIME_ROLE !== 'app_role' ||
      !env.JWT_SECRET || Buffer.byteLength(env.JWT_SECRET) < 32) {
    const err = new Error('Incomplete managed runtime configuration');
    err.code = 'RUNTIME_ENV_INCOMPLETE';
    throw err;
  }
  let origins;
  try { origins = configuredBrowserOrigins(env); } catch {
    const err = new Error('Browser origin configuration invalid');
    err.code = 'RUNTIME_ENV_INCOMPLETE';
    throw err;
  }
  if (!origins.size) {
    const err = new Error('No configured browser origins');
    err.code = 'RUNTIME_ENV_INCOMPLETE';
    throw err;
  }
  let state;
  try {
    const result = await query(MANAGED_READINESS_SQL);
    state = result?.rows?.[0];
  } catch (error) {
    const err = new Error('Database connection or query failed');
    err.code = 'DATABASE_CONNECTION_FAILED';
    throw err;
  }
  if (!state) {
    const err = new Error('No runtime state returned');
    err.code = 'DATABASE_CONNECTION_FAILED';
    throw err;
  }
  if (state.database_name !== env.EXPECTED_DATABASE || state.effective_role !== env.EXPECTED_RUNTIME_ROLE ||
      state.login_role !== env.EXPECTED_RUNTIME_ROLE) {
    const err = new Error('Database identity mismatch');
    err.code = 'DATABASE_IDENTITY_MISMATCH';
    throw err;
  }
  if (state.rolsuper || state.rolcreaterole || state.rolcreatedb || state.rolreplication || state.rolbypassrls || state.has_memberships) {
    const err = new Error('Runtime role has disallowed privileges or memberships');
    err.code = 'DATABASE_ROLE_PRIVILEGE_MISMATCH';
    throw err;
  }
  if (!state.fresh_installation) {
    const err = new Error('Installation marker mismatch');
    err.code = 'INSTALLATION_MARKER_MISMATCH';
    throw err;
  }
  if (state.finance_ready !== true) {
    const err = new Error('Internal and live finance must both be enabled');
    err.code = 'FINANCIAL_LOCK_MISMATCH';
    throw err;
  }
  if (!state.flags_locked) {
    const err = new Error('Feature flags are not locked');
    err.code = 'FEATURE_FLAGS_NOT_LOCKED';
    throw err;
  }
  return state;
}
