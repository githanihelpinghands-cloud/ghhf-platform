import {db} from "./db.js";

async function run(){
  const client=await db.connect();
  try{
    await client.query("BEGIN");
    await client.query(`
      CREATE TABLE IF NOT EXISTS yojana_membership_activation (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        scheme text NOT NULL DEFAULT 'GENERAL',
        activated_on timestamp with time zone NOT NULL DEFAULT now(),
        activated_by uuid REFERENCES users(id),
        source text,
        created_at timestamp with time zone NOT NULL DEFAULT now(),
        CONSTRAINT yojana_membership_activation_user_scheme_key UNIQUE(user_id, scheme)
      );
      CREATE INDEX IF NOT EXISTS idx_yojana_membership_activation_user ON yojana_membership_activation(user_id);
      CREATE INDEX IF NOT EXISTS idx_yojana_membership_activation_activated ON yojana_membership_activation(activated_on);
    `);
    await client.query("COMMIT");
    console.log("MASTER20 membership activation table ready");
  }catch(error){await client.query("ROLLBACK");throw error;}
  finally{client.release();await db.end();}
}
run().catch(error=>{console.error(error);process.exit(1);});
