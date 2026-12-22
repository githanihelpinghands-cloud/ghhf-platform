import "dotenv/config";
import pg from "pg";

const { BROADCAST_WORKER_DATABASE_URL: connectionString, EXPECTED_BROADCAST_WORKER_ROLE: workerRole,
  EXPECTED_DATABASE: database } = process.env;
if (!connectionString || !workerRole || !database || workerRole === process.env.EXPECTED_RUNTIME_ROLE) {
  throw new Error("A separately configured restricted broadcast worker is required");
}
const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000 });

async function cycle() {
  const client = await pool.connect();
  try {
    const { rows: [identity] } = await client.query(`
      SELECT current_database() AS database, current_user AS role, session_user AS login,
        r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls OR
        EXISTS(SELECT FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid) AS elevated
      FROM pg_catalog.pg_roles r WHERE r.rolname=current_user
    `);
    if (identity.database !== database || identity.role !== workerRole ||
        identity.login !== workerRole || identity.elevated) {
      throw new Error("Broadcast worker database identity mismatch");
    }
    await client.query("SELECT ghhf_broadcast.tick_in_app()");
  } finally {
    client.release();
  }
}

try {
  await cycle();
  const timer = setInterval(() => {
    cycle().catch(() => console.error("Internal broadcast worker cycle failed"));
  }, 60_000);
  async function stop() {
    clearInterval(timer);
    await pool.end();
  }
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
} catch {
  console.error("Internal broadcast worker startup failed");
  await pool.end();
  process.exitCode = 1;
}
